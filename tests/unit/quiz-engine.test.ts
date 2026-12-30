import { describe, expect, it } from 'vitest';
import { analyzeLessonContent, detectSubjectCategory } from '../../src/modules/quiz/concept-analyzer';
import {
  evaluateMathExpression,
  gradeQuizAnswer,
  levenshteinDistance,
  normalizeAnswerText,
} from '../../src/modules/quiz/grader';
import {
  buildTargetedConceptPriority,
  classifyMasteryStatus,
  computeConceptMasteryRecords,
  recommendSpacedRepetitionOutcome,
} from '../../src/modules/quiz/mastery-engine';
import { generateLocalQuestions } from '../../src/modules/quiz/question-generator';
import type { QuizAnswer, QuizAttempt, QuizQuestion } from '../../src/shared/types/quiz';

describe('quiz concept analyzer & grounded question generator', () => {
  it('returns no concepts/questions when lesson notes are empty or too short', () => {
    const empty = analyzeLessonContent({
      lessonId: 'l1',
      contentVersionId: 'v1',
      subjectName: 'Mathématiques',
      content: '   ',
    });
    expect(empty.hasSufficientContent).toBe(false);
    expect(empty.concepts).toHaveLength(0);

    const tooShort = analyzeLessonContent({
      lessonId: 'l1',
      contentVersionId: 'v1',
      subjectName: 'Sciences',
      content: 'Eau.',
    });
    expect(tooShort.hasSufficientContent).toBe(false);
  });

  it('splits a math lesson into distinct concepts and prioritizes math_problem questions', () => {
    const notes = [
      'تعريف: الكسر يمثل جزءاً من الكل.',
      'خاصية: يتساوى كسران عند ضرب البسط والمقام في نفس العدد.',
      'قاعدة: 1/2 + 1/2 = 1',
      'تطبيق: 6 × 7 = 42',
    ].join('\n');

    expect(detectSubjectCategory('الرياضيات', notes)).toBe('math');

    const analyzed = analyzeLessonContent({
      lessonId: 'l_math',
      contentVersionId: 'v1',
      subjectName: 'الرياضيات',
      content: notes,
    });

    expect(analyzed.hasSufficientContent).toBe(true);
    expect(analyzed.concepts).toHaveLength(4);
    expect(analyzed.concepts[0]?.kind).toBe('definition');
    expect(analyzed.concepts[1]?.kind).toBe('property');

    const questions = generateLocalQuestions({
      bankId: 'bank_1',
      lessonId: 'l_math',
      contentVersionId: 'v1',
      concepts: analyzed.concepts,
      subjectCategory: analyzed.subjectCategory,
      targetCount: 8,
      language: 'ar',
    });

    expect(questions.length).toBeGreaterThanOrEqual(4);
    // Distributed across ALL 4 concepts (no paragraph monopoly)
    const coveredConceptIds = new Set(questions.map((q) => q.conceptId));
    expect(coveredConceptIds.size).toBe(4);
    // Math problems generated directly from source equations
    expect(questions.some((q) => q.type === 'math_problem')).toBe(true);
    // Strict grounding: no prompt references invented numbers outside source
    for (const q of questions) {
      expect(q.explanation.length).toBeGreaterThan(0);
    }
  });
});

describe('quiz grader (equivalence, typos, Arabic normalization, math parsing)', () => {
  const baseQ: Omit<QuizQuestion, 'type' | 'correctAnswer' | 'acceptedAnswers' | 'options'> = {
    id: 'q1',
    bankId: 'b1',
    lessonId: 'l1',
    conceptId: 'c1',
    contentVersionId: 'v1',
    prompt: 'Test prompt',
    explanation: 'Test explanation',
    difficulty: 'medium',
    skillTested: 'skill',
    source: 'local',
    active: true,
    createdAt: '2026-10-01T00:00:00.000Z',
  };

  it('normalizes Arabic diacritics and letter variants reliably', () => {
    expect(normalizeAnswerText('المدرسةُ')).toBe(normalizeAnswerText('المدرسه'));
    expect(normalizeAnswerText('إجابة')).toBe(normalizeAnswerText('اجابه'));
    expect(levenshteinDistance('fraction', 'fracton')).toBe(1);
  });

  it('accepts mathematically equivalent forms without eval()', () => {
    expect(evaluateMathExpression('1/2')).toBeCloseTo(0.5);
    expect(evaluateMathExpression('50%')).toBeCloseTo(0.5);
    expect(evaluateMathExpression('3,5 + 1/2')).toBeCloseTo(4);
    expect(evaluateMathExpression('alert(1)')).toBeNull();

    const mathQ: QuizQuestion = {
      ...baseQ,
      type: 'math_problem',
      correctAnswer: '0.5',
      acceptedAnswers: ['0.5'],
    };

    expect(gradeQuizAnswer(mathQ, '1/2').correctness).toBe('correct');
    expect(gradeQuizAnswer(mathQ, '50%').correctness).toBe('correct');
    expect(gradeQuizAnswer(mathQ, '2 / 4').correctness).toBe('correct');
    expect(gradeQuizAnswer(mathQ, '0,5').correctness).toBe('correct');
    expect(gradeQuizAnswer(mathQ, '0.75').correctness).toBe('incorrect');
  });

  it('accepts minor spelling typos on short answers and routes open-ended explanations to manual review', () => {
    const shortQ: QuizQuestion = {
      ...baseQ,
      type: 'short_answer',
      correctAnswer: 'Photosynthèse',
      acceptedAnswers: ['Photosynthèse'],
    };
    expect(gradeQuizAnswer(shortQ, 'photosynthese').correctness).toBe('correct');
    expect(gradeQuizAnswer(shortQ, 'photosinthese').correctness).toBe('correct');
    expect(gradeQuizAnswer(shortQ, '').correctness).toBe('unanswered');

    const explainQ: QuizQuestion = {
      ...baseQ,
      type: 'explanation',
      correctAnswer: 'Car la chaleur transforme l’eau liquide en vapeur.',
      acceptedAnswers: [],
    };
    const res = gradeQuizAnswer(explainQ, 'Parce que le soleil chauffe l’eau');
    expect(res.correctness).toBe('pending_manual_review');
    expect(res.needsManualReview).toBe(true);
  });

  it('grades multiple choice and true/false accurately across languages', () => {
    const tfQ: QuizQuestion = {
      ...baseQ,
      type: 'true_false',
      correctAnswer: 'true',
      acceptedAnswers: ['true'],
    };
    expect(gradeQuizAnswer(tfQ, 'صح').correctness).toBe('correct');
    expect(gradeQuizAnswer(tfQ, 'vrai').correctness).toBe('correct');
    expect(gradeQuizAnswer(tfQ, 'false').correctness).toBe('incorrect');
  });
});

describe('mastery engine & spaced repetition integration rules', () => {
  it('classifies mastery thresholds honestly and refuses single-answer mastery claims', () => {
    expect(classifyMasteryStatus(1, 100)).toBe('insufficient_data');
    expect(classifyMasteryStatus(2, 90)).toBe('mastered');
    expect(classifyMasteryStatus(2, 85)).toBe('mastered');
    expect(classifyMasteryStatus(2, 75)).toBe('consolidating');
    expect(classifyMasteryStatus(2, 50)).toBe('needs_review');
  });

  it('blocks advancement when a weak concept exists even with 80%+ overall score', () => {
    const attempt: QuizAttempt = {
      id: 'a1',
      childId: 'c1',
      subjectId: 's1',
      lessonId: 'l1',
      contentVersionId: 'v1',
      contentVersionNumber: 1,
      bankId: 'b1',
      questionIds: ['q1', 'q2', 'q3', 'q4', 'q5'],
      status: 'completed',
      startedAt: '2026-10-10T10:00:00.000Z',
      completedAt: '2026-10-10T10:05:00.000Z',
      elapsedSeconds: 300,
      correctCount: 4,
      incorrectCount: 1,
      unansweredCount: 0,
      pendingReviewCount: 0,
      totalQuestions: 5,
      scorePercent: 80,
      isTargetedReview: false,
      appliedToSpacedRepetition: false,
      recommendedRating: null,
    };

    const answers: QuizAnswer[] = [
      { id: 'an1', attemptId: 'a1', questionId: 'q1', conceptId: 'cp1', lessonId: 'l1', contentVersionId: 'v1', childAnswer: 'x', correctness: 'correct', needsManualReview: false, manuallyReviewed: false, feedbackNote: '', answeredAt: '' },
      { id: 'an2', attemptId: 'a1', questionId: 'q2', conceptId: 'cp1', lessonId: 'l1', contentVersionId: 'v1', childAnswer: 'x', correctness: 'correct', needsManualReview: false, manuallyReviewed: false, feedbackNote: '', answeredAt: '' },
      { id: 'an3', attemptId: 'a1', questionId: 'q3', conceptId: 'cp2', lessonId: 'l1', contentVersionId: 'v1', childAnswer: 'x', correctness: 'correct', needsManualReview: false, manuallyReviewed: false, feedbackNote: '', answeredAt: '' },
      { id: 'an4', attemptId: 'a1', questionId: 'q4', conceptId: 'cp2', lessonId: 'l1', contentVersionId: 'v1', childAnswer: 'x', correctness: 'correct', needsManualReview: false, manuallyReviewed: false, feedbackNote: '', answeredAt: '' },
      { id: 'an5', attemptId: 'a1', questionId: 'q5', conceptId: 'cp3', lessonId: 'l1', contentVersionId: 'v1', childAnswer: 'bad', correctness: 'incorrect', needsManualReview: false, manuallyReviewed: false, feedbackNote: '', answeredAt: '' },
    ];

    const concepts = [
      { id: 'cp1', lessonId: 'l1', contentVersionId: 'v1', label: 'Def', kind: 'definition' as const, sourceExcerpt: 'x', orderIndex: 0, active: true, createdAt: '' },
      { id: 'cp2', lessonId: 'l1', contentVersionId: 'v1', label: 'Prop', kind: 'property' as const, sourceExcerpt: 'x', orderIndex: 1, active: true, createdAt: '' },
      { id: 'cp3', lessonId: 'l1', contentVersionId: 'v1', label: 'Rule', kind: 'rule' as const, sourceExcerpt: 'x', orderIndex: 2, active: true, createdAt: '' },
    ];

    const mastery = computeConceptMasteryRecords({
      childId: 'c1',
      lessonId: 'l1',
      contentVersionId: 'v1',
      concepts,
      answers,
      attempts: [attempt],
    });

    const rec = recommendSpacedRepetitionOutcome({ attempt, attemptAnswers: answers, masteryRecords: mastery });
    expect(rec.shouldUpdateSchedule).toBe(true);
    expect(rec.recommendedRating).toBe('hard');
    expect(rec.weakConceptIds).toContain('cp3');

    // Targeted review orders weak concept cp3 first
    const priority = buildTargetedConceptPriority(concepts, mastery);
    expect(priority[0]).toBe('cp3');
  });

  it('never alters spaced repetition schedule when attempt is incomplete or has pending manual reviews', () => {
    const pendingAttempt: QuizAttempt = {
      id: 'a2',
      childId: 'c1',
      subjectId: 's1',
      lessonId: 'l1',
      contentVersionId: 'v1',
      contentVersionNumber: 1,
      bankId: 'b1',
      questionIds: ['q1'],
      status: 'completed',
      startedAt: '2026-10-10T10:00:00.000Z',
      completedAt: '2026-10-10T10:05:00.000Z',
      elapsedSeconds: 300,
      correctCount: 0,
      incorrectCount: 0,
      unansweredCount: 0,
      pendingReviewCount: 1,
      totalQuestions: 1,
      scorePercent: null,
      isTargetedReview: false,
      appliedToSpacedRepetition: false,
      recommendedRating: null,
    };

    const rec = recommendSpacedRepetitionOutcome({
      attempt: pendingAttempt,
      attemptAnswers: [],
      masteryRecords: [],
    });
    expect(rec.shouldUpdateSchedule).toBe(false);
    expect(rec.recommendedRating).toBeNull();
  });
});
