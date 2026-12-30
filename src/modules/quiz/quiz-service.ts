import type { Language } from '../../shared/types/domain';
import {
  DEFAULT_AI_PROVIDER_SETTINGS,
  type AIProviderSettings,
  type ConceptMasteryRecord,
  type LessonConcept,
  type LessonContentVersion,
  type LessonSkill,
  type QuizAnswer,
  type QuizAttempt,
  type QuizDifficulty,
  type QuizLengthPreset,
  type QuizQuestion,
  type QuizQuestionBank,
  type StructuredLessonMetadata,
} from '../../shared/types/quiz';
import { computeDeterministicHash, createId } from '../../shared/utils/id';
import { getTodayISO } from '../../shared/utils/date';
import { getDatabase, type SmartRevisionDB } from '../database';
import { recordRevisionEvaluation } from '../revision-session';
import { defaultAIQuizProvider, type QuizAIProvider } from './ai-provider';
import { analyzeLessonContent } from './concept-analyzer';
import { gradeQuizAnswer } from './grader';
import {
  buildTargetedConceptPriority,
  computeConceptMasteryRecords,
  recommendSpacedRepetitionOutcome,
  type SpacedRepetitionRecommendation,
} from './mastery-engine';
import { generateLocalQuestions } from './question-generator';

export function computeContentHash(content: string): string {
  return computeDeterministicHash(content.trim().replace(/\r\n/g, '\n'));
}

export async function loadQuizSettings(
  db: SmartRevisionDB = getDatabase(),
): Promise<AIProviderSettings> {
  const existing = await db.aiProviderSettings.get('default');
  if (!existing) {
    return {
      ...DEFAULT_AI_PROVIDER_SETTINGS,
      thresholds: { ...DEFAULT_AI_PROVIDER_SETTINGS.thresholds },
      srRules: { ...DEFAULT_AI_PROVIDER_SETTINGS.srRules },
    };
  }
  return existing;
}

export async function saveQuizSettings(
  patch: Partial<Omit<AIProviderSettings, 'id' | 'updatedAt'>>,
  db: SmartRevisionDB = getDatabase(),
): Promise<AIProviderSettings> {
  const current = await loadQuizSettings(db);
  const updated: AIProviderSettings = {
    ...current,
    ...patch,
    id: 'default',
    thresholds: {
      ...current.thresholds,
      ...(patch.thresholds ?? {}),
    },
    srRules: {
      ...current.srRules,
      ...(patch.srRules ?? {}),
    },
    updatedAt: new Date().toISOString(),
  };
  await db.aiProviderSettings.put(updated);
  return updated;
}

export interface SyncVersionResult {
  changed: boolean;
  version: LessonContentVersion | null;
  previousVersionId: string | null;
}

/**
 * Checks whether a lesson's notes changed since the latest saved content version.
 * When changed:
 * - Creates a NEW version record (incrementing versionNumber).
 * - Marks previous question banks as `outdated` while KEEPING all old attempts, answers, and mastery records untouched!
 * When content is empty: returns `version: null` without destroying historical versions.
 */
export async function syncLessonContentVersion(
  lessonId: string,
  db: SmartRevisionDB = getDatabase(),
): Promise<SyncVersionResult> {
  return db.transaction(
    'rw',
    [db.lessons, db.lessonContentVersions, db.quizQuestionBanks],
    async () => {
      const lesson = await db.lessons.get(lessonId);
      if (!lesson) throw new Error('LESSON_NOT_FOUND');

      const trimmedContent = lesson.content.trim();
      if (!trimmedContent) {
        return { changed: false, version: null, previousVersionId: null };
      }

      const contentHash = computeContentHash(trimmedContent);
      const versions = await db.lessonContentVersions
        .where('lessonId')
        .equals(lessonId)
        .toArray();
      versions.sort((a, b) => b.versionNumber - a.versionNumber);
      const latest = versions[0] ?? null;

      if (latest && latest.contentHash === contentHash) {
        return { changed: false, version: latest, previousVersionId: null };
      }

      // Mark previous active banks as outdated (NEVER delete old questions/attempts!)
      if (latest) {
        const oldBanks = await db.quizQuestionBanks
          .where('lessonId')
          .equals(lessonId)
          .toArray();
        for (const bank of oldBanks) {
          if (bank.status === 'active') {
            await db.quizQuestionBanks.put({
              ...bank,
              status: 'outdated',
              updatedAt: new Date().toISOString(),
            });
          }
        }
      }

      const nextVersion: LessonContentVersion = {
        id: createId('lver'),
        lessonId,
        versionNumber: latest ? latest.versionNumber + 1 : 1,
        contentHash,
        contentSnapshot: trimmedContent,
        descriptionSnapshot: lesson.description,
        titleSnapshot: lesson.title,
        createdAt: new Date().toISOString(),
      };

      await db.lessonContentVersions.add(nextVersion);

      return {
        changed: true,
        version: nextVersion,
        previousVersionId: latest?.id ?? null,
      };
    },
  );
}

export interface GenerateBankResult {
  status: 'ok' | 'insufficient_content' | 'ai_fallback_local';
  bank: QuizQuestionBank | null;
  version: LessonContentVersion | null;
  concepts: LessonConcept[];
  skills: LessonSkill[];
  structuredMeta: StructuredLessonMetadata | null;
  questions: QuizQuestion[];
  aiErrorCode?: string;
}

/**
 * Generates (or refreshes) the question bank for a lesson from its notes ONLY.
 * Uses structured A–J analysis when present, AI provider when enabled + configured + online,
 * and falls back cleanly to the grounded local offline generator.
 */
export async function generateQuestionBankForLesson(params: {
  lessonId: string;
  language: Language;
  targetCount?: QuizLengthPreset;
  useAIIfAvailable?: boolean;
  aiProvider?: QuizAIProvider;
  db?: SmartRevisionDB;
}): Promise<GenerateBankResult> {
  const db = params.db ?? getDatabase();
  const lesson = await db.lessons.get(params.lessonId);
  if (!lesson) throw new Error('LESSON_NOT_FOUND');

  const trimmed = lesson.content.trim();
  if (!trimmed) {
    return {
      status: 'insufficient_content',
      bank: null,
      version: null,
      concepts: [],
      skills: [],
      structuredMeta: null,
      questions: [],
    };
  }

  const subject = await db.subjects.get(lesson.subjectId);
  const subjectName = subject?.name ?? '';
  const settings = await loadQuizSettings(db);
  const targetCount = params.targetCount ?? settings.defaultQuizLength ?? 5;

  const { version } = await syncLessonContentVersion(lesson.id, db);
  if (!version) {
    return {
      status: 'insufficient_content',
      bank: null,
      version: null,
      concepts: [],
      skills: [],
      structuredMeta: null,
      questions: [],
    };
  }

  // Always analyze fresh metadata/skills while reusing existing concepts for this exact version if already edited by parent
  const analyzed = analyzeLessonContent({
    lessonId: lesson.id,
    contentVersionId: version.id,
    subjectName,
    content: version.contentSnapshot,
  });

  let concepts = await db.lessonConcepts
    .where('[lessonId+contentVersionId]')
    .equals([lesson.id, version.id])
    .toArray();
  concepts.sort((a, b) => a.orderIndex - b.orderIndex);

  let skills = await db.lessonSkills
    .where('[lessonId+contentVersionId]')
    .equals([lesson.id, version.id])
    .toArray();
  skills.sort((a, b) => a.orderIndex - b.orderIndex);

  const subjectCategory = analyzed.subjectCategory;
  if (concepts.length === 0) {
    if (!analyzed.hasSufficientContent) {
      return {
        status: 'insufficient_content',
        bank: null,
        version,
        concepts: [],
        skills: [],
        structuredMeta: analyzed.structuredMeta,
        questions: [],
      };
    }
    concepts = analyzed.concepts;
  }
  if (skills.length === 0 && analyzed.skills.length > 0) {
    skills = analyzed.skills;
  }

  const bankId = createId('qbank');
  const now = new Date().toISOString();

  let questions: QuizQuestion[] = [];
  let generatedBy: QuizQuestionBank['generatedBy'] = 'local';
  let status: GenerateBankResult['status'] = 'ok';
  let aiErrorCode: string | undefined;

  const shouldTryAI =
    (params.useAIIfAvailable ?? true) && settings.enabled && settings.provider !== 'disabled';

  if (shouldTryAI) {
    const provider = params.aiProvider ?? defaultAIQuizProvider;
    const aiRes = await provider.generateQuestions(
      {
        bankId,
        lessonId: lesson.id,
        contentVersionId: version.id,
        subjectName,
        subjectCategory,
        lessonTitle: lesson.title,
        concepts,
        targetCount,
        language: params.language,
      },
      settings,
    );

    if (aiRes.ok && aiRes.questions.length > 0) {
      questions = aiRes.questions;
      generatedBy = 'ai';
    } else {
      aiErrorCode = aiRes.errorCode;
      questions = generateLocalQuestions({
        bankId,
        lessonId: lesson.id,
        contentVersionId: version.id,
        concepts,
        skills,
        subjectCategory,
        targetCount,
        language: params.language,
        seed: Date.now() & 0xffff,
      });
      generatedBy = 'local';
      status = 'ai_fallback_local';
    }
  } else {
    questions = generateLocalQuestions({
      bankId,
      lessonId: lesson.id,
      contentVersionId: version.id,
      concepts,
      skills,
      subjectCategory,
      targetCount,
      language: params.language,
      seed: Date.now() & 0xffff,
    });
    generatedBy = 'local';
  }

  if (questions.length === 0) {
    return {
      status: 'insufficient_content',
      bank: null,
      version,
      concepts,
      skills,
      structuredMeta: analyzed.structuredMeta,
      questions: [],
      aiErrorCode,
    };
  }

  const bank: QuizQuestionBank = {
    id: bankId,
    lessonId: lesson.id,
    childId: lesson.childId,
    contentVersionId: version.id,
    subjectCategory,
    status: 'active',
    generatedBy,
    targetQuestionCount: targetCount,
    approvalStatus: 'draft',
    approvedAt: null,
    parsedMeta: analyzed.structuredMeta,
    createdAt: now,
    updatedAt: now,
  };

  await db.transaction(
    'rw',
    [db.lessonContentVersions, db.lessonConcepts, db.lessonSkills, db.quizQuestionBanks, db.quizQuestions],
    async () => {
      await db.lessonContentVersions.put({
        ...version,
        structuredMeta: analyzed.structuredMeta,
      });

      const existingConcepts = await db.lessonConcepts
        .where('[lessonId+contentVersionId]')
        .equals([lesson.id, version.id])
        .count();
      if (existingConcepts === 0) {
        await db.lessonConcepts.bulkAdd(concepts);
      }

      const existingSkills = await db.lessonSkills
        .where('[lessonId+contentVersionId]')
        .equals([lesson.id, version.id])
        .count();
      if (existingSkills === 0 && skills.length > 0) {
        await db.lessonSkills.bulkAdd(skills);
      }

      // Mark previous active banks of this lesson as outdated without deleting history
      const prevBanks = await db.quizQuestionBanks
        .where('lessonId')
        .equals(lesson.id)
        .toArray();
      for (const b of prevBanks) {
        if (b.status === 'active') {
          await db.quizQuestionBanks.put({ ...b, status: 'outdated', updatedAt: now });
        }
      }

      await db.quizQuestionBanks.add(bank);
      await db.quizQuestions.bulkAdd(questions);
    },
  );

  return {
    status,
    bank,
    version: { ...version, structuredMeta: analyzed.structuredMeta },
    concepts,
    skills,
    structuredMeta: analyzed.structuredMeta,
    questions,
    aiErrorCode,
  };
}

export interface LessonQuizOverview {
  hasNotes: boolean;
  latestVersion: LessonContentVersion | null;
  activeBank: QuizQuestionBank | null;
  contentChangedSinceBank: boolean;
  concepts: LessonConcept[];
  skills: LessonSkill[];
  questions: QuizQuestion[];
  mastery: ConceptMasteryRecord[];
  attempts: QuizAttempt[];
}

export async function getLessonQuizOverview(
  childId: string,
  lessonId: string,
  db: SmartRevisionDB = getDatabase(),
): Promise<LessonQuizOverview> {
  const lesson = await db.lessons.get(lessonId);
  if (!lesson) {
    return {
      hasNotes: false,
      latestVersion: null,
      activeBank: null,
      contentChangedSinceBank: false,
      concepts: [],
      skills: [],
      questions: [],
      mastery: [],
      attempts: [],
    };
  }

  const hasNotes = lesson.content.trim().length >= 12;
  const versions = await db.lessonContentVersions.where('lessonId').equals(lessonId).toArray();
  versions.sort((a, b) => b.versionNumber - a.versionNumber);
  const latestVersion = versions[0] ?? null;

  const banks = await db.quizQuestionBanks.where('lessonId').equals(lessonId).toArray();
  banks.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  const latestBank = banks[0] ?? null;
  const activeBank = banks.find((b) => b.status === 'active') ?? null;

  const currentHash = computeContentHash(lesson.content);
  const contentChangedSinceBank =
    latestBank !== null &&
    latestVersion !== null &&
    (activeBank === null ||
      latestVersion.contentHash !== currentHash ||
      activeBank.contentVersionId !== latestVersion.id);

  const concepts = latestVersion
    ? (
        await db.lessonConcepts
          .where('[lessonId+contentVersionId]')
          .equals([lessonId, latestVersion.id])
          .toArray()
      ).sort((a, b) => a.orderIndex - b.orderIndex)
    : [];

  const skills = latestVersion
    ? (
        await db.lessonSkills
          .where('[lessonId+contentVersionId]')
          .equals([lessonId, latestVersion.id])
          .toArray()
      ).sort((a, b) => a.orderIndex - b.orderIndex)
    : [];

  const resolvedQuestions = activeBank
    ? (await db.quizQuestions.where('bankId').equals(activeBank.id).toArray()).filter(
        (q) => q.active,
      )
    : [];

  const mastery = (
    await db.conceptMastery.where('[childId+lessonId]').equals([childId, lessonId]).toArray()
  ).filter((m) => !latestVersion || m.contentVersionId === latestVersion.id);

  const attempts = (
    await db.quizAttempts.where('[childId+lessonId]').equals([childId, lessonId]).toArray()
  ).sort((a, b) => b.startedAt.localeCompare(a.startedAt));

  return {
    hasNotes,
    latestVersion,
    activeBank,
    contentChangedSinceBank,
    concepts,
    skills,
    questions: resolvedQuestions,
    mastery,
    attempts,
  };
}

/** Parent review helpers: edit concepts, edit/remove questions, approve bank */
export async function updateLessonConcept(
  id: string,
  patch: Partial<Pick<LessonConcept, 'label' | 'definition' | 'conditions' | 'exceptions' | 'commonMistake' | 'correction' | 'active'>>,
  db: SmartRevisionDB = getDatabase(),
): Promise<LessonConcept> {
  const existing = await db.lessonConcepts.get(id);
  if (!existing) throw new Error('CONCEPT_NOT_FOUND');
  const updated: LessonConcept = {
    ...existing,
    ...patch,
    label: patch.label !== undefined ? patch.label.trim() : existing.label,
  };
  await db.lessonConcepts.put(updated);
  return updated;
}

export async function updateQuizQuestion(
  id: string,
  patch: Partial<Pick<QuizQuestion, 'prompt' | 'correctAnswer' | 'explanation' | 'difficulty' | 'acceptedAnswers' | 'approved' | 'active'>>,
  db: SmartRevisionDB = getDatabase(),
): Promise<QuizQuestion> {
  const existing = await db.quizQuestions.get(id);
  if (!existing) throw new Error('QUESTION_NOT_FOUND');
  const updated: QuizQuestion = {
    ...existing,
    ...patch,
    prompt: patch.prompt !== undefined ? patch.prompt.trim() : existing.prompt,
    correctAnswer: patch.correctAnswer !== undefined ? patch.correctAnswer.trim() : existing.correctAnswer,
    explanation: patch.explanation !== undefined ? patch.explanation.trim() : existing.explanation,
    difficulty: (patch.difficulty ?? existing.difficulty) as QuizDifficulty,
  };
  await db.quizQuestions.put(updated);
  return updated;
}

export async function deactivateQuizQuestion(
  id: string,
  db: SmartRevisionDB = getDatabase(),
): Promise<void> {
  await updateQuizQuestion(id, { active: false }, db);
}

export async function approveQuizBank(
  bankId: string,
  db: SmartRevisionDB = getDatabase(),
): Promise<QuizQuestionBank> {
  const now = new Date().toISOString();
  return db.transaction('rw', [db.quizQuestionBanks, db.quizQuestions], async () => {
    const bank = await db.quizQuestionBanks.get(bankId);
    if (!bank) throw new Error('QUIZ_BANK_NOT_FOUND');

    const questions = await db.quizQuestions.where('bankId').equals(bankId).toArray();
    for (const q of questions) {
      if (q.active && !q.approved) {
        await db.quizQuestions.put({ ...q, approved: true });
      }
    }

    const updated: QuizQuestionBank = {
      ...bank,
      approvalStatus: 'approved',
      approvedAt: now,
      updatedAt: now,
    };
    await db.quizQuestionBanks.put(updated);
    return updated;
  });
}

export interface StartQuizSessionResult {
  attempt: QuizAttempt;
  questions: QuizQuestion[];
  concepts: LessonConcept[];
  isTargetedReview: boolean;
}

/**
 * Starts a new quiz attempt for a lesson.
 * - Reuses existing bank if up-to-date; otherwise builds/refreshes from notes.
 * - Smart Targeted Review: prioritizes weak/consolidating concepts and generates fresh
 *   question variants where possible instead of repeating identical prompts forever!
 */
export async function startQuizSession(params: {
  childId: string;
  lessonId: string;
  language: Language;
  targetCount?: QuizLengthPreset;
  db?: SmartRevisionDB;
}): Promise<StartQuizSessionResult> {
  const db = params.db ?? getDatabase();
  const lesson = await db.lessons.get(params.lessonId);
  if (!lesson) throw new Error('LESSON_NOT_FOUND');

  const settings = await loadQuizSettings(db);
  const desiredCount = params.targetCount ?? settings.defaultQuizLength ?? 5;

  let overview = await getLessonQuizOverview(params.childId, params.lessonId, db);
  if (!overview.hasNotes) {
    throw new Error('NO_LESSON_NOTES');
  }

  if (!overview.activeBank || overview.contentChangedSinceBank || overview.questions.length === 0) {
    const gen = await generateQuestionBankForLesson({
      lessonId: lesson.id,
      language: params.language,
      targetCount: desiredCount,
      db,
    });
    if (gen.status === 'insufficient_content' || !gen.bank || !gen.version) {
      throw new Error('INSUFFICIENT_LESSON_CONTENT');
    }
    overview = await getLessonQuizOverview(params.childId, params.lessonId, db);
  }

  const bank = overview.activeBank!;
  const version = overview.latestVersion!;
  const concepts = overview.concepts;

  // Identify weak / consolidating concepts for Smart Targeted Review
  const weakOrConsolidating = overview.mastery.filter(
    (m) => m.status === 'needs_review' || m.status === 'consolidating',
  );
  const isTargetedReview = weakOrConsolidating.length > 0;

  let sessionQuestions = overview.questions.slice();

  // If weak concepts exist, generate fresh variants prioritizing them (without repeating previous attempt prompts)
  if (isTargetedReview) {
    const lastAttempt = overview.attempts[0];
    const previousAnswers = lastAttempt
      ? await db.quizAnswers.where('attemptId').equals(lastAttempt.id).toArray()
      : [];
    const askedQuestionIds = new Set(previousAnswers.map((a) => a.questionId));
    const excludePrompts = new Set(
      overview.questions.filter((q) => askedQuestionIds.has(q.id)).map((q) => q.prompt),
    );

    const priorityConceptIds = buildTargetedConceptPriority(concepts, overview.mastery);
    const freshQuestions = generateLocalQuestions({
      bankId: bank.id,
      lessonId: lesson.id,
      contentVersionId: version.id,
      concepts,
      subjectCategory: bank.subjectCategory,
      targetCount: desiredCount,
      language: params.language,
      targetConceptIds: priorityConceptIds,
      excludePrompts,
      seed: (Date.now() + overview.attempts.length * 97) & 0xffff,
    });

    if (freshQuestions.length > 0) {
      await db.quizQuestions.bulkAdd(freshQuestions);
      sessionQuestions = freshQuestions;
    } else {
      // Fall back to ordering existing bank questions by concept weakness
      const rank = new Map(priorityConceptIds.map((id, idx) => [id, idx]));
      sessionQuestions.sort((a, b) => (rank.get(a.conceptId) ?? 99) - (rank.get(b.conceptId) ?? 99));
      sessionQuestions = sessionQuestions.slice(0, desiredCount);
    }
  } else {
    sessionQuestions = sessionQuestions.slice(0, desiredCount);
  }

  const attempt: QuizAttempt = {
    id: createId('qatt'),
    childId: params.childId,
    subjectId: lesson.subjectId,
    lessonId: lesson.id,
    contentVersionId: version.id,
    contentVersionNumber: version.versionNumber,
    bankId: bank.id,
    questionIds: sessionQuestions.map((q) => q.id),
    status: 'in_progress',
    startedAt: new Date().toISOString(),
    completedAt: null,
    elapsedSeconds: 0,
    correctCount: 0,
    incorrectCount: 0,
    unansweredCount: 0,
    pendingReviewCount: 0,
    totalQuestions: sessionQuestions.length,
    scorePercent: null,
    isTargetedReview,
    appliedToSpacedRepetition: false,
    recommendedRating: null,
  };

  await db.quizAttempts.add(attempt);
  return { attempt, questions: sessionQuestions, concepts, isTargetedReview };
}

export interface CompletedQuizSummary {
  attempt: QuizAttempt;
  answers: QuizAnswer[];
  questions: QuizQuestion[];
  concepts: LessonConcept[];
  masteryRecords: ConceptMasteryRecord[];
  recommendation: SpacedRepetitionRecommendation;
}

/**
 * Grades and persists all answers of a quiz attempt transactionally,
 * recomputes per-concept mastery for this content version, and computes the
 * Spaced Repetition recommendation (without altering lesson schedule until confirmed/complete!).
 */
export async function finalizeQuizAttempt(params: {
  attemptId: string;
  rawAnswers: Record<string, string>;
  elapsedSeconds: number;
  db?: SmartRevisionDB;
}): Promise<CompletedQuizSummary> {
  const db = params.db ?? getDatabase();
  const settings = await loadQuizSettings(db);

  return db.transaction(
    'rw',
    [db.quizAttempts, db.quizQuestions, db.quizAnswers, db.lessonConcepts, db.conceptMastery],
    async () => {
      const attempt = await db.quizAttempts.get(params.attemptId);
      if (!attempt) throw new Error('QUIZ_ATTEMPT_NOT_FOUND');

      const questions = (await db.quizQuestions.bulkGet(attempt.questionIds)).filter(
        (q): q is QuizQuestion => Boolean(q),
      );
      const concepts = await db.lessonConcepts
        .where('[lessonId+contentVersionId]')
        .equals([attempt.lessonId, attempt.contentVersionId])
        .toArray();

      const now = new Date().toISOString();
      const gradedAnswers: QuizAnswer[] = [];

      let correctCount = 0;
      let partialCount = 0;
      let incompleteCount = 0;
      let incorrectCount = 0;
      let unansweredCount = 0;
      let pendingReviewCount = 0;
      let creditSum = 0;

      for (const question of questions) {
        const raw = params.rawAnswers[question.id] ?? '';
        const grade = gradeQuizAnswer(question, raw);

        if (grade.correctness === 'correct') {
          correctCount += 1;
          creditSum += 1;
        } else if (grade.correctness === 'partial') {
          partialCount += 1;
          creditSum += grade.partialScore;
          if (grade.needsManualReview) pendingReviewCount += 1;
        } else if (grade.correctness === 'incomplete') {
          incompleteCount += 1;
          if (grade.needsManualReview) pendingReviewCount += 1;
        } else if (grade.correctness === 'incorrect') {
          incorrectCount += 1;
        } else if (grade.correctness === 'unanswered') {
          unansweredCount += 1;
        } else {
          pendingReviewCount += 1;
        }

        gradedAnswers.push({
          id: createId('qans'),
          attemptId: attempt.id,
          questionId: question.id,
          conceptId: question.conceptId,
          lessonId: attempt.lessonId,
          contentVersionId: attempt.contentVersionId,
          childAnswer: raw.trim(),
          correctness: grade.correctness,
          partialScore: grade.partialScore,
          needsManualReview: grade.needsManualReview,
          manuallyReviewed: false,
          feedbackNote: grade.feedbackKey,
          answeredAt: now,
        });
      }

      // Clear any previous answers for this same attempt ID if re-finalizing safely
      const oldAns = await db.quizAnswers.where('attemptId').equals(attempt.id).primaryKeys();
      if (oldAns.length > 0) {
        await db.quizAnswers.bulkDelete(oldAns);
      }
      await db.quizAnswers.bulkAdd(gradedAnswers);

      const gradedTotal = correctCount + partialCount + incompleteCount + incorrectCount + unansweredCount;
      const scorePercent =
        pendingReviewCount === 0 && gradedTotal > 0
          ? Math.round((creditSum / gradedTotal) * 100)
          : null;

      const updatedAttempt: QuizAttempt = {
        ...attempt,
        status: 'completed',
        completedAt: now,
        elapsedSeconds: Math.max(0, Math.round(params.elapsedSeconds)),
        correctCount,
        partialCount,
        incompleteCount,
        incorrectCount,
        unansweredCount,
        pendingReviewCount,
        scorePercent,
      };

      // Recompute mastery strictly from ALL answers of this child + lesson + content version
      const versionAttempts = (
        await db.quizAttempts
          .where('[childId+lessonId]')
          .equals([attempt.childId, attempt.lessonId])
          .toArray()
      )
        .filter((a) => a.contentVersionId === attempt.contentVersionId)
        .map((a) => (a.id === updatedAttempt.id ? updatedAttempt : a));

      const versionAttemptIds = new Set(versionAttempts.map((a) => a.id));
      const allVersionAnswers = (
        await db.quizAnswers.where('lessonId').equals(attempt.lessonId).toArray()
      ).filter(
        (ans) =>
          ans.contentVersionId === attempt.contentVersionId &&
          versionAttemptIds.has(ans.attemptId),
      );

      const masteryRecords = computeConceptMasteryRecords({
        childId: attempt.childId,
        lessonId: attempt.lessonId,
        contentVersionId: attempt.contentVersionId,
        concepts,
        answers: allVersionAnswers,
        attempts: versionAttempts,
        thresholds: settings.thresholds,
      });

      const recommendation = recommendSpacedRepetitionOutcome({
        attempt: updatedAttempt,
        attemptAnswers: gradedAnswers,
        masteryRecords,
        rules: settings.srRules,
      });

      updatedAttempt.recommendedRating = recommendation.recommendedRating;

      await db.quizAttempts.put(updatedAttempt);
      if (masteryRecords.length > 0) {
        await db.conceptMastery.bulkPut(masteryRecords);
      }

      return {
        attempt: updatedAttempt,
        answers: gradedAnswers,
        questions,
        concepts,
        masteryRecords,
        recommendation,
      };
    },
  );
}

/**
 * Allows parent to manually grade an ambiguous answer (Correct / Partial / Incorrect)
 * and atomically recalculates score, concept mastery, and SR recommendation.
 */
export async function applyManualGrade(params: {
  answerId: string;
  isCorrect?: boolean;
  grade?: 'correct' | 'partial' | 'incorrect';
  db?: SmartRevisionDB;
}): Promise<CompletedQuizSummary> {
  const db = params.db ?? getDatabase();
  const settings = await loadQuizSettings(db);
  const resolvedGrade: 'correct' | 'partial' | 'incorrect' =
    params.grade ?? (params.isCorrect ? 'correct' : 'incorrect');

  return db.transaction(
    'rw',
    [db.quizAttempts, db.quizQuestions, db.quizAnswers, db.lessonConcepts, db.conceptMastery],
    async () => {
      const answer = await db.quizAnswers.get(params.answerId);
      if (!answer) throw new Error('QUIZ_ANSWER_NOT_FOUND');

      const updatedAnswer: QuizAnswer = {
        ...answer,
        correctness: resolvedGrade,
        partialScore: resolvedGrade === 'correct' ? 1 : resolvedGrade === 'partial' ? 0.5 : 0,
        needsManualReview: false,
        manuallyReviewed: true,
        feedbackNote:
          resolvedGrade === 'correct'
            ? 'manual_correct'
            : resolvedGrade === 'partial'
              ? 'manual_partial'
              : 'manual_incorrect',
      };
      await db.quizAnswers.put(updatedAnswer);

      const attempt = await db.quizAttempts.get(answer.attemptId);
      if (!attempt) throw new Error('QUIZ_ATTEMPT_NOT_FOUND');

      const attemptAnswers = await db.quizAnswers
        .where('attemptId')
        .equals(attempt.id)
        .toArray();

      let correctCount = 0;
      let partialCount = 0;
      let incompleteCount = 0;
      let incorrectCount = 0;
      let unansweredCount = 0;
      let pendingReviewCount = 0;
      let creditSum = 0;

      for (const a of attemptAnswers) {
        if (a.needsManualReview) pendingReviewCount += 1;
        if (a.correctness === 'correct') {
          correctCount += 1;
          creditSum += 1;
        } else if (a.correctness === 'partial') {
          partialCount += 1;
          creditSum += typeof a.partialScore === 'number' ? a.partialScore : 0.5;
        } else if (a.correctness === 'incomplete') {
          incompleteCount += 1;
        } else if (a.correctness === 'incorrect') {
          incorrectCount += 1;
        } else if (a.correctness === 'unanswered') {
          unansweredCount += 1;
        }
      }

      const gradedTotal = correctCount + partialCount + incompleteCount + incorrectCount + unansweredCount;
      const scorePercent =
        pendingReviewCount === 0 && gradedTotal > 0
          ? Math.round((creditSum / gradedTotal) * 100)
          : null;

      const updatedAttempt: QuizAttempt = {
        ...attempt,
        correctCount,
        partialCount,
        incompleteCount,
        incorrectCount,
        unansweredCount,
        pendingReviewCount,
        scorePercent,
      };

      const concepts = await db.lessonConcepts
        .where('[lessonId+contentVersionId]')
        .equals([attempt.lessonId, attempt.contentVersionId])
        .toArray();

      const versionAttempts = (
        await db.quizAttempts
          .where('[childId+lessonId]')
          .equals([attempt.childId, attempt.lessonId])
          .toArray()
      )
        .filter((a) => a.contentVersionId === attempt.contentVersionId)
        .map((a) => (a.id === updatedAttempt.id ? updatedAttempt : a));

      const versionAttemptIds = new Set(versionAttempts.map((a) => a.id));
      const allVersionAnswers = (
        await db.quizAnswers.where('lessonId').equals(attempt.lessonId).toArray()
      ).filter(
        (ans) =>
          ans.contentVersionId === attempt.contentVersionId &&
          versionAttemptIds.has(ans.attemptId),
      );

      const masteryRecords = computeConceptMasteryRecords({
        childId: attempt.childId,
        lessonId: attempt.lessonId,
        contentVersionId: attempt.contentVersionId,
        concepts,
        answers: allVersionAnswers,
        attempts: versionAttempts,
        thresholds: settings.thresholds,
      });

      const recommendation = recommendSpacedRepetitionOutcome({
        attempt: updatedAttempt,
        attemptAnswers,
        masteryRecords,
        rules: settings.srRules,
      });

      updatedAttempt.recommendedRating = recommendation.recommendedRating;
      await db.quizAttempts.put(updatedAttempt);
      if (masteryRecords.length > 0) {
        await db.conceptMastery.bulkPut(masteryRecords);
      }

      const questions = (await db.quizQuestions.bulkGet(attempt.questionIds)).filter(
        (q): q is QuizQuestion => Boolean(q),
      );

      return {
        attempt: updatedAttempt,
        answers: attemptAnswers,
        questions,
        concepts,
        masteryRecords,
        recommendation,
      };
    },
  );
}

/**
 * Applies a completed & fully graded quiz outcome to the existing spaced repetition engine.
 * Refuses to modify the lesson schedule if the quiz is incomplete or still has pending manual reviews.
 */
export async function applyQuizOutcomeToSpacedRepetition(
  attemptId: string,
  db: SmartRevisionDB = getDatabase(),
): Promise<boolean> {
  const attempt = await db.quizAttempts.get(attemptId);
  if (!attempt || attempt.status !== 'completed') return false;
  if (attempt.pendingReviewCount > 0 || !attempt.recommendedRating) return false;
  if (attempt.appliedToSpacedRepetition) return true;

  await recordRevisionEvaluation(
    {
      lessonId: attempt.lessonId,
      rating: attempt.recommendedRating,
      reviewDate: getTodayISO(),
    },
    db,
  );

  await db.quizAttempts.put({
    ...attempt,
    appliedToSpacedRepetition: true,
  });
  return true;
}

export interface QuizAnalyticsSummary {
  totalCompletedQuizzes: number;
  averageScorePercent: number | null;
  scoreTrend: Array<{
    attemptId: string;
    lessonId: string;
    lessonTitle: string;
    subjectId: string;
    versionNumber: number;
    completedAt: string;
    scorePercent: number;
  }>;
  recurringWeakConcepts: Array<{
    conceptId: string;
    lessonId: string;
    lessonTitle: string;
    label: string;
    successRate: number | null;
    incorrectCount: number;
  }>;
  improvedConcepts: Array<{
    conceptId: string;
    lessonId: string;
    lessonTitle: string;
    label: string;
    firstRate: number;
    latestRate: number;
  }>;
  masteredConceptsCount: number;
  consolidatingConceptsCount: number;
  needsReviewConceptsCount: number;
}

export async function getChildQuizAnalytics(
  childId: string,
  db: SmartRevisionDB = getDatabase(),
): Promise<QuizAnalyticsSummary> {
  const [attempts, mastery, lessons] = await Promise.all([
    db.quizAttempts.where('childId').equals(childId).toArray(),
    db.conceptMastery.where('childId').equals(childId).toArray(),
    db.lessons.where('childId').equals(childId).toArray(),
  ]);

  const lessonMap = new Map(lessons.map((l) => [l.id, l]));
  const completed = attempts
    .filter((a) => a.status === 'completed' && a.scorePercent !== null)
    .sort((a, b) => (a.completedAt ?? a.startedAt).localeCompare(b.completedAt ?? b.startedAt));

  const averageScorePercent =
    completed.length > 0
      ? Math.round(
          completed.reduce((sum, a) => sum + (a.scorePercent ?? 0), 0) / completed.length,
        )
      : null;

  const scoreTrend = completed.map((a) => ({
    attemptId: a.id,
    lessonId: a.lessonId,
    lessonTitle: lessonMap.get(a.lessonId)?.title ?? '—',
    subjectId: a.subjectId,
    versionNumber: a.contentVersionNumber,
    completedAt: a.completedAt ?? a.startedAt,
    scorePercent: a.scorePercent ?? 0,
  }));

  let masteredConceptsCount = 0;
  let consolidatingConceptsCount = 0;
  let needsReviewConceptsCount = 0;

  const recurringWeakConcepts: QuizAnalyticsSummary['recurringWeakConcepts'] = [];
  const improvedConcepts: QuizAnalyticsSummary['improvedConcepts'] = [];

  for (const m of mastery) {
    if (m.status === 'mastered') masteredConceptsCount += 1;
    else if (m.status === 'consolidating') consolidatingConceptsCount += 1;
    else if (m.status === 'needs_review') needsReviewConceptsCount += 1;

    const lessonTitle = lessonMap.get(m.lessonId)?.title ?? '—';

    if (m.status === 'needs_review' || m.incorrectCount >= 2) {
      recurringWeakConcepts.push({
        conceptId: m.conceptId,
        lessonId: m.lessonId,
        lessonTitle,
        label: m.conceptLabelSnapshot,
        successRate: m.successRate,
        incorrectCount: m.incorrectCount,
      });
    }

    if (m.history.length >= 2) {
      const first = m.history[0]!.successRate;
      const latest = m.history[m.history.length - 1]!.successRate;
      if (latest > first) {
        improvedConcepts.push({
          conceptId: m.conceptId,
          lessonId: m.lessonId,
          lessonTitle,
          label: m.conceptLabelSnapshot,
          firstRate: first,
          latestRate: latest,
        });
      }
    }
  }

  recurringWeakConcepts.sort((a, b) => b.incorrectCount - a.incorrectCount);
  improvedConcepts.sort((a, b) => b.latestRate - b.firstRate - (a.latestRate - a.firstRate));

  return {
    totalCompletedQuizzes: completed.length,
    averageScorePercent,
    scoreTrend,
    recurringWeakConcepts,
    improvedConcepts,
    masteredConceptsCount,
    consolidatingConceptsCount,
    needsReviewConceptsCount,
  };
}
