import type { ISODate, Lesson, RevisionLog, RevisionRating } from '../../shared/types/domain';
import { getTodayISO } from '../../shared/utils/date';
import { createId } from '../../shared/utils/id';
import { getDatabase, type SmartRevisionDB } from '../database';
import { computeNextRevision } from '../revision-engine';

export interface RecordReviewResult {
  updatedLesson: Lesson;
  log: RevisionLog;
}

/**
 * Transactionally records a revision evaluation:
 * 1. Computes next interval and nextReviewDate using the pure revision engine.
 * 2. Appends an immutable RevisionLog entry (with title/subject snapshots).
 * 3. Updates the Lesson's scheduling fields atomically.
 */
export async function recordRevisionEvaluation(
  params: {
    lessonId: string;
    rating: RevisionRating;
    reviewDate?: ISODate;
    durationMinutesOverride?: number;
  },
  db: SmartRevisionDB = getDatabase(),
): Promise<RecordReviewResult> {
  const reviewDate = params.reviewDate ?? getTodayISO();

  return db.transaction('rw', [db.children, db.subjects, db.lessons, db.revisionLogs], async () => {
    const lesson = await db.lessons.get(params.lessonId);
    if (!lesson) throw new Error('LESSON_NOT_FOUND');

    const child = await db.children.get(lesson.childId);
    if (!child) throw new Error('CHILD_NOT_FOUND');

    const subject = await db.subjects.get(lesson.subjectId);
    const subjectNameSnapshot = subject?.name ?? '—';

    const schedule = computeNextRevision(
      lesson.intervalIndex,
      params.rating,
      reviewDate,
      child.revisionIntervals,
    );

    const nowIso = new Date().toISOString();
    const durationMinutes =
      params.durationMinutesOverride !== undefined && params.durationMinutesOverride >= 1
        ? Math.trunc(params.durationMinutesOverride)
        : lesson.durationMinutes;

    const log: RevisionLog = {
      id: createId('rev'),
      childId: lesson.childId,
      subjectId: lesson.subjectId,
      lessonId: lesson.id,
      lessonTitleSnapshot: lesson.title,
      subjectNameSnapshot,
      reviewedAt: nowIso,
      reviewedDate: reviewDate,
      rating: params.rating,
      durationMinutes,
      previousIntervalIndex: lesson.intervalIndex,
      newIntervalIndex: schedule.nextIntervalIndex,
      previousNextReviewDate: lesson.nextReviewDate,
      newNextReviewDate: schedule.nextReviewDate,
      nextIntervalDays: schedule.intervalDays,
    };

    const updatedLesson: Lesson = {
      ...lesson,
      intervalIndex: schedule.nextIntervalIndex,
      nextReviewDate: schedule.nextReviewDate,
      repetitionCount: lesson.repetitionCount + 1,
      lastReviewedAt: nowIso,
      lastRating: params.rating,
      updatedAt: nowIso,
    };

    await db.revisionLogs.add(log);
    await db.lessons.put(updatedLesson);

    return { updatedLesson, log };
  });
}
