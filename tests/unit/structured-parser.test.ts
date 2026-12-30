import { describe, expect, it } from 'vitest';
import { analyzeLessonContent } from '../../src/modules/quiz/concept-analyzer';
import { gradeQuizAnswer } from '../../src/modules/quiz/grader';
import { generateLocalQuestions } from '../../src/modules/quiz/question-generator';
import { parseStructuredLessonContent } from '../../src/modules/quiz/structured-parser';
import type { QuizQuestion } from '../../src/shared/types/quiz';

const ARABIC_PROPORTIONALITY_SUMMARY = `
A. معلومات الدرس:
- المادة: الرياضيات
- المستوى الدراسي: الخامس ابتدائي
- عنوان الدرس: التناسبية
- المحور أو الوحدة: الحساب والتناسب
- المصطلحات الأساسية: التناسبية، معامل التناسب، جدول التناسبية، النسبة المئوية

B. المفاهيم الأساسية:
- اسم المفهوم: مفهوم التناسبية
- التعريف: علاقة بين مقدارين تتغير فيها القيم بنفس المعامل الثابت.
- الشروط: يجب أن يكون المعامل ثابتاً لجميع الأزواج.
- اسم المفهوم: معامل التناسب
- التعريف: العدد الثابت الذي نضرب فيه السطر الأول للحصول على السطر الثاني.

C. القواعد والخصائص والعلاقات:
- اسم القاعدة: حساب قيمة مجهولة
- نص القاعدة: نضرب القيمة المعلومة في معامل التناسب، مثال: 4 × 5 = 20
- شروط الاستعمال: وجود جدول تناسبية مؤكد.

D. خطوات الإنجاز والتطبيق:
1. نحسب معامل التناسب بقسمة القيمة الثانية على الأولى.
2. نتحقق من ثبات المعامل في جميع الأعمدة.
3. نستعمل المعامل لإيجاد القيمة المجهولة.

E. الأمثلة التطبيقية المحلولة:
- مثال: إذا كان ثمن 2 أقلام هو 10، فإن 5 × 4 = 20

F. المقارنة والتمييز بين المفاهيم:
- التناسبية مقابل العلاقة غير المتناسبة: في التناسبية يبقى المعامل ثابتاً، أما في العلاقة غير المتناسبة فيتغير المعامل.

G. الأخطاء الشائعة وتصحيحها:
- الخطأ: جمع نفس العدد بدلاً من الضرب في معامل التناسب.
- التصحيح: نستعمل الضرب أو القسمة على معامل التناسب الثابت.

I. المفاهيم والمهارات القابلة للتقويم:
- تمييز جدول التناسبية
- حساب معامل التناسب
- حساب قيمة مجهولة

J. الأجوبة المرجعية المختصرة:
- مفهوم التناسبية: علاقة بين مقدارين بمعامل ثابت.
- معامل التناسب: العدد الثابت المضروب فيه.
`;

describe('structured lesson parser (Unified A–J Template)', () => {
  it('parses a full Arabic A–J lesson summary into distinct concepts, skills, and reference answers', () => {
    const parsed = parseStructuredLessonContent({
      lessonId: 'l_prop',
      contentVersionId: 'ver_1',
      content: ARABIC_PROPORTIONALITY_SUMMARY,
      subjectCategory: 'math',
    });

    expect(parsed.metadata.isStructured).toBe(true);
    expect(parsed.metadata.subject).toBe('الرياضيات');
    expect(parsed.metadata.lessonTitle).toBe('التناسبية');
    expect(parsed.metadata.keyTerms.length).toBeGreaterThanOrEqual(3);
    expect(parsed.metadata.detectedSections).toEqual(
      expect.arrayContaining(['A', 'B', 'C', 'D', 'E', 'F', 'G', 'I', 'J']),
    );

    // Distinct concepts are NOT merged together!
    const labels = parsed.concepts.map((c) => c.label);
    expect(labels).toContain('مفهوم التناسبية');
    expect(labels).toContain('معامل التناسب');
    expect(labels).toContain('حساب قيمة مجهولة');
    expect(parsed.skills.length).toBe(3);
    expect(parsed.referenceAnswersMap.size).toBeGreaterThanOrEqual(2);
    expect(parsed.concepts.some((c) => c.kind === 'common_mistake')).toBe(true);
    expect(parsed.concepts.some((c) => c.kind === 'comparison')).toBe(true);
  });

  it('generates rich grounded questions including error_detection, error_correction, comparison and math_problem', () => {
    const analyzed = analyzeLessonContent({
      lessonId: 'l_prop',
      contentVersionId: 'ver_1',
      subjectName: 'الرياضيات',
      content: ARABIC_PROPORTIONALITY_SUMMARY,
    });

    expect(analyzed.structuredMeta.isStructured).toBe(true);
    expect(analyzed.hasSufficientContent).toBe(true);

    const questions = generateLocalQuestions({
      bankId: 'bank_prop',
      lessonId: 'l_prop',
      contentVersionId: 'ver_1',
      concepts: analyzed.concepts,
      skills: analyzed.skills,
      subjectCategory: analyzed.subjectCategory,
      targetCount: 12,
      language: 'ar',
    });

    expect(questions.length).toBeGreaterThanOrEqual(6);
    const types = new Set(questions.map((q) => q.type));
    expect(types.has('math_problem')).toBe(true);
    expect(types.has('error_detection') || types.has('error_correction')).toBe(true);
    expect(questions.every((q) => Boolean(q.conceptId))).toBe(true);
  });

  it('handles incomplete structured content honestly with clear diagnostic warnings', () => {
    const incomplete = `
A. معلومات الدرس:
- المادة: الرياضيات
- عنوان الدرس: القسمة
B. المفاهيم الأساسية:
- المقسوم عليه
`;
    const parsed = parseStructuredLessonContent({
      lessonId: 'l_inc',
      contentVersionId: 'ver_inc',
      content: incomplete,
      subjectCategory: 'math',
    });

    expect(parsed.metadata.warnings).toContain('missing_reference_answers');
    expect(parsed.metadata.warnings).toContain('missing_examples');
  });

  it('keeps unstructured plain text working seamlessly', () => {
    const plain = [
      'Définition : un triangle est un polygone à trois côtés.',
      'Propriété : la somme des angles vaut 180 degrés.',
    ].join('\n');

    const analyzed = analyzeLessonContent({
      lessonId: 'l_plain',
      contentVersionId: 'v1',
      subjectName: 'Mathématiques',
      content: plain,
    });

    expect(analyzed.structuredMeta.isStructured).toBe(false);
    expect(analyzed.concepts).toHaveLength(2);
    expect(analyzed.hasSufficientContent).toBe(true);
  });

  it('grades bare numeric math answer as partial when justification is required', () => {
    const q: QuizQuestion = {
      id: 'q_math_just',
      bankId: 'b1',
      lessonId: 'l1',
      conceptId: 'c1',
      contentVersionId: 'v1',
      type: 'math_problem',
      prompt: 'Calcule en justifiant : 4 × 5 = ?',
      correctAnswer: '20',
      acceptedAnswers: ['20'],
      explanation: '4 × 5 = 20',
      difficulty: 'hard',
      skillTested: 'calcul',
      requiresJustification: true,
      source: 'local',
      active: true,
      createdAt: '2026-10-01T00:00:00.000Z',
    };

    const bare = gradeQuizAnswer(q, '20');
    expect(bare.correctness).toBe('partial');
    expect(bare.partialScore).toBe(0.5);
    expect(bare.needsManualReview).toBe(true);

    const justified = gradeQuizAnswer(q, 'car 4 × 5 = 20');
    expect(justified.correctness).toBe('correct');
    expect(justified.partialScore).toBe(1);
  });
});
