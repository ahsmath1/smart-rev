import {
  DEFAULT_LESSON_DURATION_MINUTES,
  type ISODate,
  type Lesson,
} from '../../shared/types/domain';
import { getTodayISO } from '../../shared/utils/date';
import { createId } from '../../shared/utils/id';
import {
  isNonEmptyString,
  validateDateString,
  validateDurationMinutes,
} from '../../shared/utils/validation';
import { getDatabase, type SmartRevisionDB } from '../database';
import { syncLessonContentVersion } from '../quiz/quiz-service';
import { computeInitialReviewDate } from '../revision-engine';

export interface CreateLessonInput {
  childId: string;
  subjectId: string;
  title: string;
  description?: string;
  content?: string;
  studyDate?: ISODate;
  durationMinutes?: number;
}

export interface UpdateLessonInput {
  subjectId?: string;
  title?: string;
  description?: string;
  content?: string;
  studyDate?: ISODate;
  durationMinutes?: number;
}

export async function listLessonsByChild(
  childId: string,
  db: SmartRevisionDB = getDatabase(),
  includeArchived = true,
): Promise<Lesson[]> {
  const all = await db.lessons.where('childId').equals(childId).toArray();
  const sorted = all.sort((a, b) => {
    if (a.nextReviewDate !== b.nextReviewDate) {
      return a.nextReviewDate.localeCompare(b.nextReviewDate);
    }
    return a.createdAt.localeCompare(b.createdAt);
  });
  return includeArchived ? sorted : sorted.filter((l) => !l.archived);
}

/**
 * Manually creates a new lesson for a child.
 * - Title is mandatory.
 * - Description and lesson text are optional.
 * - Study date defaults to today (editable).
 * - Duration defaults to child's defaultLessonDurationMinutes (5 min initial).
 * - Initial review date is automatically set to studyDate + firstInterval (J+1).
 */
export async function createLesson(
  input: CreateLessonInput,
  db: SmartRevisionDB = getDatabase(),
): Promise<Lesson> {
  if (!isNonEmptyString(input.title)) {
    throw new Error('LESSON_TITLE_REQUIRED');
  }

  return db.transaction('rw', [db.children, db.subjects, db.lessons], async () => {
    const child = await db.children.get(input.childId);
    if (!child) throw new Error('CHILD_NOT_FOUND');

    const subject = await db.subjects.get(input.subjectId);
    if (!subject || subject.childId !== input.childId) {
      throw new Error('SUBJECT_NOT_FOUND');
    }

    const studyDate = input.studyDate ?? getTodayISO();
    if (!validateDateString(studyDate)) {
      throw new Error('INVALID_STUDY_DATE');
    }

    const durationMinutes =
      input.durationMinutes ?? child.defaultLessonDurationMinutes ?? DEFAULT_LESSON_DURATION_MINUTES;
    if (!validateDurationMinutes(durationMinutes)) {
      throw new Error('INVALID_LESSON_DURATION');
    }

    const now = new Date().toISOString();
    const lesson: Lesson = {
      id: createId('lesson'),
      childId: input.childId,
      subjectId: input.subjectId,
      title: input.title.trim(),
      description: (input.description ?? '').trim(),
      content: (input.content ?? '').trim(),
      studyDate,
      durationMinutes: Math.trunc(durationMinutes),
      nextReviewDate: computeInitialReviewDate(studyDate, child.revisionIntervals),
      intervalIndex: 0,
      repetitionCount: 0,
      lastReviewedAt: null,
      lastRating: null,
      archived: false,
      createdAt: now,
      updatedAt: now,
    };

    await db.lessons.add(lesson);
    return lesson;
  });
}

/**
 * Updates lesson metadata.
 * If the lesson has never been reviewed yet and studyDate changes, nextReviewDate
 * is recomputed from the new studyDate (J+1). Once reviewed, its schedule is preserved.
 */
export async function updateLesson(
  id: string,
  patch: UpdateLessonInput,
  db: SmartRevisionDB = getDatabase(),
): Promise<Lesson> {
  let contentChanged = false;
  const updatedLesson = await db.transaction('rw', [db.children, db.subjects, db.lessons], async () => {
    const existing = await db.lessons.get(id);
    if (!existing) throw new Error('LESSON_NOT_FOUND');

    const child = await db.children.get(existing.childId);
    if (!child) throw new Error('CHILD_NOT_FOUND');

    if (patch.title !== undefined && !isNonEmptyString(patch.title)) {
      throw new Error('LESSON_TITLE_REQUIRED');
    }
    if (patch.subjectId !== undefined) {
      const targetSubject = await db.subjects.get(patch.subjectId);
      if (!targetSubject || targetSubject.childId !== existing.childId) {
        throw new Error('SUBJECT_NOT_FOUND');
      }
    }
    if (patch.studyDate !== undefined && !validateDateString(patch.studyDate)) {
      throw new Error('INVALID_STUDY_DATE');
    }
    if (patch.durationMinutes !== undefined && !validateDurationMinutes(patch.durationMinutes)) {
      throw new Error('INVALID_LESSON_DURATION');
    }

    const nextStudyDate = patch.studyDate ?? existing.studyDate;
    const shouldRecomputeInitialDue =
      existing.repetitionCount === 0 &&
      patch.studyDate !== undefined &&
      patch.studyDate !== existing.studyDate;

    const nextContent = patch.content !== undefined ? patch.content.trim() : existing.content;
    if (nextContent !== existing.content.trim()) {
      contentChanged = true;
    }

    const updated: Lesson = {
      ...existing,
      subjectId: patch.subjectId ?? existing.subjectId,
      title: patch.title !== undefined ? patch.title.trim() : existing.title,
      description:
        patch.description !== undefined ? patch.description.trim() : existing.description,
      content: nextContent,
      studyDate: nextStudyDate,
      durationMinutes:
        patch.durationMinutes !== undefined
          ? Math.trunc(patch.durationMinutes)
          : existing.durationMinutes,
      nextReviewDate: shouldRecomputeInitialDue
        ? computeInitialReviewDate(nextStudyDate, child.revisionIntervals)
        : existing.nextReviewDate,
      updatedAt: new Date().toISOString(),
    };

    await db.lessons.put(updated);
    return updated;
  });

  // Detect lesson content update and version cleanly without erasing old quiz history
  if (contentChanged) {
    await syncLessonContentVersion(id, db);
  }
  return updatedLesson;
}

/**
 * Soft-archive or restore a lesson. Revision logs are ALWAYS preserved.
 */
export async function setLessonArchived(
  id: string,
  archived: boolean,
  db: SmartRevisionDB = getDatabase(),
): Promise<Lesson> {
  return db.transaction('rw', db.lessons, async () => {
    const existing = await db.lessons.get(id);
    if (!existing) throw new Error('LESSON_NOT_FOUND');

    const updated: Lesson = {
      ...existing,
      archived,
      updatedAt: new Date().toISOString(),
    };

    await db.lessons.put(updated);
    return updated;
  });
}
