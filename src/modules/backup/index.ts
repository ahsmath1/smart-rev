import type {
  AppMetaEntry,
  BackupCounts,
  BackupPayload,
  ChildProfile,
  Lesson,
  RevisionLog,
  RevisionRating,
  SafetyBackupRecord,
  Subject,
} from '../../shared/types/domain';
import { getTodayISO } from '../../shared/utils/date';
import { computeDeterministicHash, createId } from '../../shared/utils/id';
import {
  isNonEmptyString,
  isNonNegativeInt,
  validateDailyBudgetMinutes,
  validateDateString,
  validateDurationMinutes,
  validateIntervals,
} from '../../shared/utils/validation';
import { CURRENT_SCHEMA_VERSION, getDatabase, type SmartRevisionDB } from '../database';

export const BACKUP_FORMAT = 'smart-revision-backup';
export const APP_VERSION = '1.2.0';
const MAX_SAFETY_BACKUPS = 5;

const VALID_RATINGS: readonly RevisionRating[] = ['easy', 'hard', 'forgot'];

export interface BackupValidationResult {
  valid: boolean;
  errors: string[];
  warnings: string[];
  payload: BackupPayload | null;
  checksumMatched: boolean;
}

export interface BackupImportPreview {
  totalInFile: BackupCounts;
  newRecords: BackupCounts;
  duplicateRecords: BackupCounts;
}

export interface BackupImportResult {
  mode: 'merge' | 'replace';
  inserted: BackupCounts;
  skippedDuplicates: BackupCounts;
  safetyBackupId: string | null;
}

function computeDataChecksum(data: BackupPayload['data']): string {
  return computeDeterministicHash(JSON.stringify(data));
}

function computeCounts(data: BackupPayload['data']): BackupCounts {
  return {
    children: data.children.length,
    subjects: data.subjects.length,
    lessons: data.lessons.length,
    revisionLogs: data.revisionLogs.length,
  };
}

export async function exportFullBackup(
  db: SmartRevisionDB = getDatabase(),
): Promise<BackupPayload> {
  const [
    children,
    subjects,
    lessons,
    revisionLogs,
    meta,
    lessonContentVersions,
    lessonConcepts,
    lessonSkills,
    quizQuestionBanks,
    quizQuestions,
    quizAttempts,
    quizAnswers,
    conceptMastery,
    aiSettings,
  ] = await Promise.all([
    db.children.toArray(),
    db.subjects.toArray(),
    db.lessons.toArray(),
    db.revisionLogs.toArray(),
    db.appMeta.toArray(),
    db.lessonContentVersions.toArray(),
    db.lessonConcepts.toArray(),
    db.lessonSkills.toArray(),
    db.quizQuestionBanks.toArray(),
    db.quizQuestions.toArray(),
    db.quizAttempts.toArray(),
    db.quizAnswers.toArray(),
    db.conceptMastery.toArray(),
    db.aiProviderSettings.toArray(),
  ]);

  const data: BackupPayload['data'] = {
    children,
    subjects,
    lessons,
    revisionLogs,
    meta,
    quiz: {
      lessonContentVersions,
      lessonConcepts,
      lessonSkills,
      quizQuestionBanks,
      quizQuestions,
      quizAttempts,
      quizAnswers,
      conceptMastery,
      // Security: never leak personal API keys in exported backup JSON files
      aiProviderSettings: aiSettings.map((s) => ({ ...s, apiKey: '' })),
    },
  };

  const payload: BackupPayload = {
    format: BACKUP_FORMAT,
    schemaVersion: CURRENT_SCHEMA_VERSION,
    appVersion: APP_VERSION,
    exportedAt: new Date().toISOString(),
    checksum: computeDataChecksum(data),
    counts: computeCounts(data),
    data,
  };

  await db.appMeta.put({ key: 'lastBackupAt', value: payload.exportedAt });
  return payload;
}

export function serializeBackup(payload: BackupPayload): string {
  return JSON.stringify(payload, null, 2);
}

export function downloadBackupFile(payload: BackupPayload): void {
  const blob = new Blob([serializeBackup(payload)], { type: 'application/json;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `smart-revision-backup-${getTodayISO()}.json`;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function validateChild(item: unknown, idx: number, errors: string[]): item is ChildProfile {
  if (!isObject(item)) {
    errors.push(`children[${idx}]: invalid object`);
    return false;
  }
  if (!isNonEmptyString(item.id)) errors.push(`children[${idx}]: missing id`);
  if (!isNonEmptyString(item.name)) errors.push(`children[${idx}]: missing name`);
  if (!validateDailyBudgetMinutes(item.dailyBudgetMinutes)) {
    errors.push(`children[${idx}]: invalid dailyBudgetMinutes`);
  }
  if (!validateDurationMinutes(item.defaultLessonDurationMinutes)) {
    errors.push(`children[${idx}]: invalid defaultLessonDurationMinutes`);
  }
  if (!validateIntervals(item.revisionIntervals)) {
    errors.push(`children[${idx}]: invalid revisionIntervals`);
  }
  if (typeof item.archived !== 'boolean') errors.push(`children[${idx}]: invalid archived flag`);
  return errors.length === 0;
}

function validateSubject(
  item: unknown,
  idx: number,
  childIds: Set<string>,
  errors: string[],
): item is Subject {
  if (!isObject(item)) {
    errors.push(`subjects[${idx}]: invalid object`);
    return false;
  }
  if (!isNonEmptyString(item.id)) errors.push(`subjects[${idx}]: missing id`);
  if (!isNonEmptyString(item.childId) || !childIds.has(item.childId)) {
    errors.push(`subjects[${idx}]: invalid or unknown childId`);
  }
  if (!isNonEmptyString(item.name)) errors.push(`subjects[${idx}]: missing name`);
  if (typeof item.archived !== 'boolean') errors.push(`subjects[${idx}]: invalid archived flag`);
  return true;
}

function validateLesson(
  item: unknown,
  idx: number,
  childIds: Set<string>,
  subjectIds: Set<string>,
  errors: string[],
): item is Lesson {
  if (!isObject(item)) {
    errors.push(`lessons[${idx}]: invalid object`);
    return false;
  }
  if (!isNonEmptyString(item.id)) errors.push(`lessons[${idx}]: missing id`);
  if (!isNonEmptyString(item.childId) || !childIds.has(item.childId)) {
    errors.push(`lessons[${idx}]: invalid or unknown childId`);
  }
  if (!isNonEmptyString(item.subjectId) || !subjectIds.has(item.subjectId)) {
    errors.push(`lessons[${idx}]: invalid or unknown subjectId`);
  }
  if (!isNonEmptyString(item.title)) errors.push(`lessons[${idx}]: missing title`);
  if (!validateDateString(item.studyDate)) errors.push(`lessons[${idx}]: invalid studyDate`);
  if (!validateDateString(item.nextReviewDate)) {
    errors.push(`lessons[${idx}]: invalid nextReviewDate`);
  }
  if (!validateDurationMinutes(item.durationMinutes)) {
    errors.push(`lessons[${idx}]: invalid durationMinutes`);
  }
  if (!isNonNegativeInt(item.intervalIndex)) {
    errors.push(`lessons[${idx}]: invalid intervalIndex`);
  }
  if (!isNonNegativeInt(item.repetitionCount)) {
    errors.push(`lessons[${idx}]: invalid repetitionCount`);
  }
  if (typeof item.archived !== 'boolean') errors.push(`lessons[${idx}]: invalid archived flag`);
  return true;
}

function validateRevisionLog(
  item: unknown,
  idx: number,
  childIds: Set<string>,
  lessonIds: Set<string>,
  errors: string[],
): item is RevisionLog {
  if (!isObject(item)) {
    errors.push(`revisionLogs[${idx}]: invalid object`);
    return false;
  }
  if (!isNonEmptyString(item.id)) errors.push(`revisionLogs[${idx}]: missing id`);
  if (!isNonEmptyString(item.childId) || !childIds.has(item.childId)) {
    errors.push(`revisionLogs[${idx}]: invalid or unknown childId`);
  }
  if (!isNonEmptyString(item.lessonId) || !lessonIds.has(item.lessonId)) {
    errors.push(`revisionLogs[${idx}]: invalid or unknown lessonId`);
  }
  if (!validateDateString(item.reviewedDate)) {
    errors.push(`revisionLogs[${idx}]: invalid reviewedDate`);
  }
  if (!VALID_RATINGS.includes(item.rating as RevisionRating)) {
    errors.push(`revisionLogs[${idx}]: invalid rating`);
  }
  if (!isNonNegativeInt(item.durationMinutes)) {
    errors.push(`revisionLogs[${idx}]: invalid durationMinutes`);
  }
  if (!validateDateString(item.previousNextReviewDate)) {
    errors.push(`revisionLogs[${idx}]: invalid previousNextReviewDate`);
  }
  if (!validateDateString(item.newNextReviewDate)) {
    errors.push(`revisionLogs[${idx}]: invalid newNextReviewDate`);
  }
  return true;
}

export function validateBackupJson(rawJson: string): BackupValidationResult {
  const errors: string[] = [];
  const warnings: string[] = [];

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJson);
  } catch {
    return {
      valid: false,
      errors: ['INVALID_JSON'],
      warnings: [],
      payload: null,
      checksumMatched: false,
    };
  }

  if (!isObject(parsed)) {
    return {
      valid: false,
      errors: ['INVALID_ROOT_OBJECT'],
      warnings: [],
      payload: null,
      checksumMatched: false,
    };
  }

  if (parsed.format !== BACKUP_FORMAT) {
    return {
      valid: false,
      errors: ['INVALID_FORMAT_TAG'],
      warnings: [],
      payload: null,
      checksumMatched: false,
    };
  }

  if (typeof parsed.schemaVersion !== 'number' || parsed.schemaVersion < 1) {
    errors.push('INVALID_SCHEMA_VERSION');
  } else if (parsed.schemaVersion > CURRENT_SCHEMA_VERSION) {
    warnings.push('NEWER_SCHEMA_VERSION');
  }

  if (!isObject(parsed.data)) {
    return {
      valid: false,
      errors: ['MISSING_DATA_SECTION'],
      warnings,
      payload: null,
      checksumMatched: false,
    };
  }

  const rawChildren = parsed.data.children;
  const rawSubjects = parsed.data.subjects;
  const rawLessons = parsed.data.lessons;
  const rawLogs = parsed.data.revisionLogs;
  const rawMeta = Array.isArray(parsed.data.meta) ? parsed.data.meta : [];

  if (!Array.isArray(rawChildren) || !Array.isArray(rawSubjects) || !Array.isArray(rawLessons) || !Array.isArray(rawLogs)) {
    return {
      valid: false,
      errors: ['MISSING_COLLECTION_ARRAYS'],
      warnings,
      payload: null,
      checksumMatched: false,
    };
  }

  const childIds = new Set<string>();
  const subjectIds = new Set<string>();
  const lessonIds = new Set<string>();
  const logIds = new Set<string>();

  for (let i = 0; i < rawChildren.length; i++) {
    const c = rawChildren[i];
    if (isObject(c) && isNonEmptyString(c.id)) {
      if (childIds.has(c.id)) errors.push(`children[${i}]: duplicate id ${c.id}`);
      childIds.add(c.id);
    }
    const prevErrCount = errors.length;
    validateChild(c, i, errors);
    if (errors.length > prevErrCount && errors.length > 20) break;
  }

  for (let i = 0; i < rawSubjects.length; i++) {
    const s = rawSubjects[i];
    if (isObject(s) && isNonEmptyString(s.id)) {
      if (subjectIds.has(s.id)) errors.push(`subjects[${i}]: duplicate id ${s.id}`);
      subjectIds.add(s.id);
    }
    validateSubject(s, i, childIds, errors);
    if (errors.length > 20) break;
  }

  for (let i = 0; i < rawLessons.length; i++) {
    const l = rawLessons[i];
    if (isObject(l) && isNonEmptyString(l.id)) {
      if (lessonIds.has(l.id)) errors.push(`lessons[${i}]: duplicate id ${l.id}`);
      lessonIds.add(l.id);
    }
    validateLesson(l, i, childIds, subjectIds, errors);
    if (errors.length > 20) break;
  }

  for (let i = 0; i < rawLogs.length; i++) {
    const r = rawLogs[i];
    if (isObject(r) && isNonEmptyString(r.id)) {
      if (logIds.has(r.id)) errors.push(`revisionLogs[${i}]: duplicate id ${r.id}`);
      logIds.add(r.id);
    }
    validateRevisionLog(r, i, childIds, lessonIds, errors);
    if (errors.length > 20) break;
  }

  const rawQuiz = isObject(parsed.data.quiz) ? parsed.data.quiz : undefined;

  const normalizedData: BackupPayload['data'] = {
    children: rawChildren as ChildProfile[],
    subjects: rawSubjects as Subject[],
    lessons: rawLessons as Lesson[],
    revisionLogs: rawLogs as RevisionLog[],
    meta: rawMeta.filter(
      (m): m is AppMetaEntry => isObject(m) && isNonEmptyString(m.key) && typeof m.value === 'string',
    ),
    ...(rawQuiz
      ? {
          quiz: {
            lessonContentVersions: Array.isArray(rawQuiz.lessonContentVersions)
              ? (rawQuiz.lessonContentVersions as NonNullable<BackupPayload['data']['quiz']>['lessonContentVersions'])
              : [],
            lessonConcepts: Array.isArray(rawQuiz.lessonConcepts)
              ? (rawQuiz.lessonConcepts as NonNullable<BackupPayload['data']['quiz']>['lessonConcepts'])
              : [],
            lessonSkills: Array.isArray(rawQuiz.lessonSkills)
              ? (rawQuiz.lessonSkills as NonNullable<BackupPayload['data']['quiz']>['lessonSkills'])
              : [],
            quizQuestionBanks: Array.isArray(rawQuiz.quizQuestionBanks)
              ? (rawQuiz.quizQuestionBanks as NonNullable<BackupPayload['data']['quiz']>['quizQuestionBanks'])
              : [],
            quizQuestions: Array.isArray(rawQuiz.quizQuestions)
              ? (rawQuiz.quizQuestions as NonNullable<BackupPayload['data']['quiz']>['quizQuestions'])
              : [],
            quizAttempts: Array.isArray(rawQuiz.quizAttempts)
              ? (rawQuiz.quizAttempts as NonNullable<BackupPayload['data']['quiz']>['quizAttempts'])
              : [],
            quizAnswers: Array.isArray(rawQuiz.quizAnswers)
              ? (rawQuiz.quizAnswers as NonNullable<BackupPayload['data']['quiz']>['quizAnswers'])
              : [],
            conceptMastery: Array.isArray(rawQuiz.conceptMastery)
              ? (rawQuiz.conceptMastery as NonNullable<BackupPayload['data']['quiz']>['conceptMastery'])
              : [],
            aiProviderSettings: Array.isArray(rawQuiz.aiProviderSettings)
              ? (rawQuiz.aiProviderSettings as NonNullable<BackupPayload['data']['quiz']>['aiProviderSettings'])
              : [],
          },
        }
      : {}),
  };

  const expectedChecksum = computeDataChecksum(normalizedData);
  const checksumMatched = typeof parsed.checksum === 'string' && parsed.checksum === expectedChecksum;
  if (!checksumMatched) {
    warnings.push('CHECKSUM_MISMATCH');
  }

  if (errors.length > 0) {
    return {
      valid: false,
      errors,
      warnings,
      payload: null,
      checksumMatched,
    };
  }

  const payload: BackupPayload = {
    format: BACKUP_FORMAT,
    schemaVersion: parsed.schemaVersion as number,
    appVersion: typeof parsed.appVersion === 'string' ? parsed.appVersion : 'unknown',
    exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : new Date().toISOString(),
    checksum: expectedChecksum,
    counts: computeCounts(normalizedData),
    data: normalizedData,
  };

  return {
    valid: true,
    errors: [],
    warnings,
    payload,
    checksumMatched,
  };
}

/**
 * Generates a natural duplicate fingerprint for a revision log so duplicate
 * reviews cannot sneak in even under a regenerated ID.
 */
function logFingerprint(log: RevisionLog): string {
  return `${log.childId}|${log.lessonId}|${log.reviewedAt}|${log.rating}`;
}

export async function previewBackupImport(
  payload: BackupPayload,
  db: SmartRevisionDB = getDatabase(),
): Promise<BackupImportPreview> {
  const [existingChildren, existingSubjects, existingLessons, existingLogs] = await Promise.all([
    db.children.toArray(),
    db.subjects.toArray(),
    db.lessons.toArray(),
    db.revisionLogs.toArray(),
  ]);

  const childIds = new Set(existingChildren.map((c) => c.id));
  const subjectIds = new Set(existingSubjects.map((s) => s.id));
  const lessonIds = new Set(existingLessons.map((l) => l.id));
  const logIds = new Set(existingLogs.map((r) => r.id));
  const logFingerprints = new Set(existingLogs.map(logFingerprint));

  const dupChildren = payload.data.children.filter((c) => childIds.has(c.id)).length;
  const dupSubjects = payload.data.subjects.filter((s) => subjectIds.has(s.id)).length;
  const dupLessons = payload.data.lessons.filter((l) => lessonIds.has(l.id)).length;
  const dupLogs = payload.data.revisionLogs.filter(
    (r) => logIds.has(r.id) || logFingerprints.has(logFingerprint(r)),
  ).length;

  return {
    totalInFile: payload.counts,
    duplicateRecords: {
      children: dupChildren,
      subjects: dupSubjects,
      lessons: dupLessons,
      revisionLogs: dupLogs,
    },
    newRecords: {
      children: payload.data.children.length - dupChildren,
      subjects: payload.data.subjects.length - dupSubjects,
      lessons: payload.data.lessons.length - dupLessons,
      revisionLogs: payload.data.revisionLogs.length - dupLogs,
    },
  };
}

export async function createSafetyBackup(
  reason: SafetyBackupRecord['reason'],
  db: SmartRevisionDB = getDatabase(),
): Promise<SafetyBackupRecord> {
  const snapshot = await exportFullBackup(db);
  const record: SafetyBackupRecord = {
    id: createId('safety'),
    createdAt: new Date().toISOString(),
    reason,
    counts: snapshot.counts,
    payloadJson: serializeBackup(snapshot),
  };

  await db.transaction('rw', db.safetyBackups, async () => {
    await db.safetyBackups.add(record);
    // Keep most recent safety backups to avoid unbounded growth
    const all = await db.safetyBackups.orderBy('createdAt').toArray();
    if (all.length > MAX_SAFETY_BACKUPS) {
      const toDelete = all.slice(0, all.length - MAX_SAFETY_BACKUPS).map((b) => b.id);
      await db.safetyBackups.bulkDelete(toDelete);
    }
  });

  return record;
}

export async function listSafetyBackups(
  db: SmartRevisionDB = getDatabase(),
): Promise<SafetyBackupRecord[]> {
  const all = await db.safetyBackups.orderBy('createdAt').reverse().toArray();
  return all;
}

/**
 * Restores or merges a validated backup transactionally.
 *
 * - `merge` (safe default): inserts only non-existing records (strict duplicate protection)
 *   and preserves all existing histories.
 * - `replace` (destructive restore): ALWAYS creates an automatic safety backup in IndexedDB
 *   BEFORE clearing and restoring inside a single atomic transaction.
 */
export async function importBackup(
  payload: BackupPayload,
  mode: 'merge' | 'replace',
  db: SmartRevisionDB = getDatabase(),
): Promise<BackupImportResult> {
  let safetyBackupId: string | null = null;

  if (mode === 'replace') {
    const existingCount =
      (await db.children.count()) +
      (await db.subjects.count()) +
      (await db.lessons.count()) +
      (await db.revisionLogs.count());
    if (existingCount > 0) {
      const safety = await createSafetyBackup('pre_restore', db);
      safetyBackupId = safety.id;
    }
  }

  return db.transaction(
    'rw',
    [
      db.children,
      db.subjects,
      db.lessons,
      db.revisionLogs,
      db.appMeta,
      db.lessonContentVersions,
      db.lessonConcepts,
      db.lessonSkills,
      db.quizQuestionBanks,
      db.quizQuestions,
      db.quizAttempts,
      db.quizAnswers,
      db.conceptMastery,
      db.aiProviderSettings,
    ],
    async () => {
      const quiz = payload.data.quiz;
      if (mode === 'replace') {
        await Promise.all([
          db.children.clear(),
          db.subjects.clear(),
          db.lessons.clear(),
          db.revisionLogs.clear(),
          db.appMeta.clear(),
          db.lessonContentVersions.clear(),
          db.lessonConcepts.clear(),
          db.lessonSkills.clear(),
          db.quizQuestionBanks.clear(),
          db.quizQuestions.clear(),
          db.quizAttempts.clear(),
          db.quizAnswers.clear(),
          db.conceptMastery.clear(),
        ]);

        if (payload.data.children.length > 0) await db.children.bulkAdd(payload.data.children);
        if (payload.data.subjects.length > 0) await db.subjects.bulkAdd(payload.data.subjects);
        if (payload.data.lessons.length > 0) await db.lessons.bulkAdd(payload.data.lessons);
        if (payload.data.revisionLogs.length > 0) {
          await db.revisionLogs.bulkAdd(payload.data.revisionLogs);
        }
        if (payload.data.meta.length > 0) await db.appMeta.bulkPut(payload.data.meta);

        if (quiz) {
          if (quiz.lessonContentVersions?.length) await db.lessonContentVersions.bulkPut(quiz.lessonContentVersions);
          if (quiz.lessonConcepts?.length) await db.lessonConcepts.bulkPut(quiz.lessonConcepts);
          if (quiz.lessonSkills?.length) await db.lessonSkills.bulkPut(quiz.lessonSkills);
          if (quiz.quizQuestionBanks?.length) await db.quizQuestionBanks.bulkPut(quiz.quizQuestionBanks);
          if (quiz.quizQuestions?.length) await db.quizQuestions.bulkPut(quiz.quizQuestions);
          if (quiz.quizAttempts?.length) await db.quizAttempts.bulkPut(quiz.quizAttempts);
          if (quiz.quizAnswers?.length) await db.quizAnswers.bulkPut(quiz.quizAnswers);
          if (quiz.conceptMastery?.length) await db.conceptMastery.bulkPut(quiz.conceptMastery);
        }

        return {
          mode,
          inserted: { ...payload.counts },
          skippedDuplicates: { children: 0, subjects: 0, lessons: 0, revisionLogs: 0 },
          safetyBackupId,
        };
      }

      // Safe merge mode: never duplicate existing items or overwrite history
      const [existingChildren, existingSubjects, existingLessons, existingLogs] = await Promise.all(
        [
          db.children.toArray(),
          db.subjects.toArray(),
          db.lessons.toArray(),
          db.revisionLogs.toArray(),
        ],
      );

      const childIds = new Set(existingChildren.map((c) => c.id));
      const subjectIds = new Set(existingSubjects.map((s) => s.id));
      const lessonIds = new Set(existingLessons.map((l) => l.id));
      const logIds = new Set(existingLogs.map((r) => r.id));
      const logFingerprints = new Set(existingLogs.map(logFingerprint));

      const newChildren = payload.data.children.filter((c) => !childIds.has(c.id));
      const newSubjects = payload.data.subjects.filter((s) => !subjectIds.has(s.id));
      const newLessons = payload.data.lessons.filter((l) => !lessonIds.has(l.id));
      const newLogs = payload.data.revisionLogs.filter(
        (r) => !logIds.has(r.id) && !logFingerprints.has(logFingerprint(r)),
      );

      if (newChildren.length > 0) await db.children.bulkAdd(newChildren);
      if (newSubjects.length > 0) await db.subjects.bulkAdd(newSubjects);
      if (newLessons.length > 0) await db.lessons.bulkAdd(newLessons);
      if (newLogs.length > 0) await db.revisionLogs.bulkAdd(newLogs);

      // Safe merge for quiz entities by ID (never duplicates or overwrites existing records)
      if (quiz) {
        const mergeById = async <T extends { id: string }>(table: { toArray(): Promise<T[]>; bulkAdd(items: T[]): Promise<unknown> }, items?: T[]) => {
          if (!items || items.length === 0) return;
          const existing = await table.toArray();
          const ids = new Set(existing.map((e) => e.id));
          const fresh = items.filter((item) => !ids.has(item.id));
          if (fresh.length > 0) await table.bulkAdd(fresh);
        };
        await mergeById(db.lessonContentVersions, quiz.lessonContentVersions);
        await mergeById(db.lessonConcepts, quiz.lessonConcepts);
        await mergeById(db.lessonSkills, quiz.lessonSkills);
        await mergeById(db.quizQuestionBanks, quiz.quizQuestionBanks);
        await mergeById(db.quizQuestions, quiz.quizQuestions);
        await mergeById(db.quizAttempts, quiz.quizAttempts);
        await mergeById(db.quizAnswers, quiz.quizAnswers);
        await mergeById(db.conceptMastery, quiz.conceptMastery);
      }

      return {
        mode,
        inserted: {
          children: newChildren.length,
          subjects: newSubjects.length,
          lessons: newLessons.length,
          revisionLogs: newLogs.length,
        },
        skippedDuplicates: {
          children: payload.data.children.length - newChildren.length,
          subjects: payload.data.subjects.length - newSubjects.length,
          lessons: payload.data.lessons.length - newLessons.length,
          revisionLogs: payload.data.revisionLogs.length - newLogs.length,
        },
        safetyBackupId: null,
      };
    },
  );
}

export async function restoreSafetyBackup(
  safetyBackupId: string,
  db: SmartRevisionDB = getDatabase(),
): Promise<BackupImportResult> {
  const record = await db.safetyBackups.get(safetyBackupId);
  if (!record) throw new Error('SAFETY_BACKUP_NOT_FOUND');

  const validated = validateBackupJson(record.payloadJson);
  if (!validated.valid || !validated.payload) {
    throw new Error('SAFETY_BACKUP_INVALID');
  }
  return importBackup(validated.payload, 'replace', db);
}
