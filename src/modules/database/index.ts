import Dexie, { type Table } from 'dexie';
import type {
  AppMetaEntry,
  ChildProfile,
  Lesson,
  RevisionLog,
  SafetyBackupRecord,
  Subject,
} from '../../shared/types/domain';
import {
  DEFAULT_DAILY_BUDGET_MINUTES,
  DEFAULT_LESSON_DURATION_MINUTES,
  DEFAULT_REVISION_INTERVALS,
} from '../../shared/types/domain';
import type {
  AIProviderSettings,
  ConceptMasteryRecord,
  LessonConcept,
  LessonContentVersion,
  LessonSkill,
  QuizAnswer,
  QuizAttempt,
  QuizQuestion,
  QuizQuestionBank,
} from '../../shared/types/quiz';

export const DATABASE_NAME = 'SmartRevisionDB';
export const CURRENT_SCHEMA_VERSION = 3;

export class SmartRevisionDB extends Dexie {
  children!: Table<ChildProfile, string>;
  subjects!: Table<Subject, string>;
  lessons!: Table<Lesson, string>;
  revisionLogs!: Table<RevisionLog, string>;
  appMeta!: Table<AppMetaEntry, string>;
  safetyBackups!: Table<SafetyBackupRecord, string>;

  // Smart Quiz Generator tables (v2)
  lessonContentVersions!: Table<LessonContentVersion, string>;
  lessonConcepts!: Table<LessonConcept, string>;
  quizQuestionBanks!: Table<QuizQuestionBank, string>;
  quizQuestions!: Table<QuizQuestion, string>;
  quizAttempts!: Table<QuizAttempt, string>;
  quizAnswers!: Table<QuizAnswer, string>;
  conceptMastery!: Table<ConceptMasteryRecord, string>;
  aiProviderSettings!: Table<AIProviderSettings, string>;

  // Structured Lesson Skills table (added safely in v3)
  lessonSkills!: Table<LessonSkill, string>;

  constructor(name: string = DATABASE_NAME) {
    super(name);

    // Schema v1 — preserved untouched
    this.version(1).stores({
      children: 'id, archived, createdAt',
      subjects: 'id, childId, archived, createdAt, [childId+archived]',
      lessons:
        'id, childId, subjectId, nextReviewDate, studyDate, archived, createdAt, [childId+archived], [childId+nextReviewDate]',
      revisionLogs:
        'id, childId, subjectId, lessonId, reviewedDate, reviewedAt, rating, [childId+reviewedDate]',
      appMeta: 'key',
      safetyBackups: 'id, createdAt, reason',
    });

    // Schema v2 — preserved untouched
    this.version(2)
      .stores({
        children: 'id, archived, createdAt',
        subjects: 'id, childId, archived, createdAt, [childId+archived]',
        lessons:
          'id, childId, subjectId, nextReviewDate, studyDate, archived, createdAt, [childId+archived], [childId+nextReviewDate]',
        revisionLogs:
          'id, childId, subjectId, lessonId, reviewedDate, reviewedAt, rating, [childId+reviewedDate]',
        appMeta: 'key',
        safetyBackups: 'id, createdAt, reason',
        lessonContentVersions: 'id, lessonId, versionNumber, contentHash, createdAt, [lessonId+versionNumber]',
        lessonConcepts: 'id, lessonId, contentVersionId, orderIndex, active, [lessonId+contentVersionId]',
        quizQuestionBanks:
          'id, lessonId, childId, contentVersionId, status, createdAt, updatedAt, [lessonId+contentVersionId]',
        quizQuestions:
          'id, bankId, lessonId, conceptId, contentVersionId, type, difficulty, source, active, createdAt, [lessonId+conceptId], [bankId+active]',
        quizAttempts:
          'id, childId, subjectId, lessonId, contentVersionId, status, startedAt, completedAt, [childId+lessonId], [lessonId+contentVersionId]',
        quizAnswers: 'id, attemptId, questionId, conceptId, lessonId, contentVersionId, correctness, needsManualReview, answeredAt, [attemptId+questionId]',
        conceptMastery:
          'id, childId, lessonId, conceptId, contentVersionId, status, updatedAt, [childId+lessonId], [childId+conceptId]',
        aiProviderSettings: 'id, provider, enabled, updatedAt',
      })
      .upgrade(async () => {
        // Non-destructive upgrade from v1
      });

    // Schema v3 — adds lessonSkills for Structured Lesson Content & Intelligent Quiz Engine
    this.version(3)
      .stores({
        children: 'id, archived, createdAt',
        subjects: 'id, childId, archived, createdAt, [childId+archived]',
        lessons:
          'id, childId, subjectId, nextReviewDate, studyDate, archived, createdAt, [childId+archived], [childId+nextReviewDate]',
        revisionLogs:
          'id, childId, subjectId, lessonId, reviewedDate, reviewedAt, rating, [childId+reviewedDate]',
        appMeta: 'key',
        safetyBackups: 'id, createdAt, reason',
        lessonContentVersions: 'id, lessonId, versionNumber, contentHash, createdAt, [lessonId+versionNumber]',
        lessonConcepts: 'id, lessonId, contentVersionId, orderIndex, active, [lessonId+contentVersionId]',
        lessonSkills: 'id, lessonId, contentVersionId, conceptId, orderIndex, active, [lessonId+contentVersionId]',
        quizQuestionBanks:
          'id, lessonId, childId, contentVersionId, status, createdAt, updatedAt, [lessonId+contentVersionId]',
        quizQuestions:
          'id, bankId, lessonId, conceptId, contentVersionId, type, difficulty, source, active, createdAt, [lessonId+conceptId], [bankId+active]',
        quizAttempts:
          'id, childId, subjectId, lessonId, contentVersionId, status, startedAt, completedAt, [childId+lessonId], [lessonId+contentVersionId]',
        quizAnswers: 'id, attemptId, questionId, conceptId, lessonId, contentVersionId, correctness, needsManualReview, answeredAt, [attemptId+questionId]',
        conceptMastery:
          'id, childId, lessonId, conceptId, contentVersionId, status, updatedAt, [childId+lessonId], [childId+conceptId]',
        aiProviderSettings: 'id, provider, enabled, updatedAt',
      })
      .upgrade(async () => {
        // Non-destructive upgrade from v1/v2: all previous records and quiz histories stay untouched.
      });
  }
}

/**
 * Pure migration helper that upgrades legacy or partial records safely
 * without ever discarding data or inventing fake revisions.
 */
export function migrateChildRecord(raw: Partial<ChildProfile> & { id: string; name: string }): ChildProfile {
  const now = new Date().toISOString();
  return {
    id: raw.id,
    name: raw.name.trim(),
    avatarColor: raw.avatarColor || '#0F766E',
    dailyBudgetMinutes:
      typeof raw.dailyBudgetMinutes === 'number' && raw.dailyBudgetMinutes >= 1
        ? Math.trunc(raw.dailyBudgetMinutes)
        : DEFAULT_DAILY_BUDGET_MINUTES,
    defaultLessonDurationMinutes:
      typeof raw.defaultLessonDurationMinutes === 'number' && raw.defaultLessonDurationMinutes >= 1
        ? Math.trunc(raw.defaultLessonDurationMinutes)
        : DEFAULT_LESSON_DURATION_MINUTES,
    revisionIntervals:
      Array.isArray(raw.revisionIntervals) && raw.revisionIntervals.length > 0
        ? raw.revisionIntervals.map((d) => Math.max(1, Math.trunc(d)))
        : [...DEFAULT_REVISION_INTERVALS],
    archived: Boolean(raw.archived),
    createdAt: raw.createdAt || now,
    updatedAt: raw.updatedAt || now,
  };
}

let singletonDb: SmartRevisionDB | null = null;

export function getDatabase(): SmartRevisionDB {
  if (!singletonDb) {
    singletonDb = new SmartRevisionDB(DATABASE_NAME);
  }
  return singletonDb;
}

/**
 * Requests persistent browser storage so IndexedDB is protected from eviction.
 */
export async function requestPersistentStorage(): Promise<'granted' | 'denied' | 'unsupported'> {
  if (typeof navigator === 'undefined' || !navigator.storage || !navigator.storage.persist) {
    return 'unsupported';
  }
  try {
    const already = await navigator.storage.persisted();
    if (already) return 'granted';
    const granted = await navigator.storage.persist();
    return granted ? 'granted' : 'denied';
  } catch {
    return 'denied';
  }
}

export async function isStoragePersisted(): Promise<boolean> {
  if (typeof navigator === 'undefined' || !navigator.storage || !navigator.storage.persisted) {
    return false;
  }
  try {
    return await navigator.storage.persisted();
  } catch {
    return false;
  }
}
