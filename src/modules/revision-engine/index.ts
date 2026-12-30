import {
  DEFAULT_REVISION_INTERVALS,
  type ISODate,
  type Lesson,
  type RevisionRating,
} from '../../shared/types/domain';
import { addDaysISO, diffDaysISO } from '../../shared/utils/date';
import { validateIntervals } from '../../shared/utils/validation';

export interface RevisionScheduleResult {
  nextIntervalIndex: number;
  intervalDays: number;
  nextReviewDate: ISODate;
}

/**
 * Returns a validated interval cycle, falling back to [1, 3, 7, 14, 30] if invalid.
 */
export function normalizeIntervals(intervals: readonly number[]): number[] {
  if (!validateIntervals(intervals)) {
    return [...DEFAULT_REVISION_INTERVALS];
  }
  return intervals.map((d) => Math.trunc(d));
}

/**
 * Returns the interval in days for a given index, repeating the last value indefinitely.
 * Example with [1, 3, 7, 14, 30]:
 * index 0 -> 1, 1 -> 3, 2 -> 7, 3 -> 14, 4 -> 30, 5+ -> 30
 */
export function getIntervalDaysAt(index: number, intervals: readonly number[]): number {
  const safeIntervals = normalizeIntervals(intervals);
  const clamped = Math.max(0, Math.min(index, safeIntervals.length - 1));
  return safeIntervals[clamped] ?? 1;
}

/**
 * Computes the very first revision date when a lesson is created.
 * By specification: initial review is at studyDate + firstInterval (default J+1).
 */
export function computeInitialReviewDate(
  studyDate: ISODate,
  intervals: readonly number[] = DEFAULT_REVISION_INTERVALS,
): ISODate {
  const firstInterval = getIntervalDaysAt(0, intervals);
  return addDaysISO(studyDate, firstInterval);
}

/**
 * Computes the next revision schedule after a review rating.
 *
 * Rules:
 * - Default cycle: 1 -> 3 -> 7 -> 14 -> 30 -> 30 -> 30...
 * - `easy`: advance to the next interval in the cycle (repeating the last indefinitely).
 *           First `easy` after initial J+1 moves from index 0 (1 day) to index 1 (3 days).
 * - `hard`: return the next day (reviewDate + 1) WITHOUT progressing intervalIndex.
 * - `forgot`: return the next day (reviewDate + 1) AND reset intervalIndex to 0.
 */
export function computeNextRevision(
  currentIntervalIndex: number,
  rating: RevisionRating,
  reviewDate: ISODate,
  intervals: readonly number[] = DEFAULT_REVISION_INTERVALS,
): RevisionScheduleResult {
  const safeIntervals = normalizeIntervals(intervals);
  const maxIndex = safeIntervals.length - 1;
  const normalizedIndex = Math.max(0, Math.min(Math.trunc(currentIntervalIndex), maxIndex));

  if (rating === 'easy') {
    const nextIntervalIndex = Math.min(normalizedIndex + 1, maxIndex);
    const intervalDays = safeIntervals[nextIntervalIndex] ?? 30;
    return {
      nextIntervalIndex,
      intervalDays,
      nextReviewDate: addDaysISO(reviewDate, intervalDays),
    };
  }

  if (rating === 'hard') {
    return {
      nextIntervalIndex: normalizedIndex,
      intervalDays: 1,
      nextReviewDate: addDaysISO(reviewDate, 1),
    };
  }

  // rating === 'forgot'
  return {
    nextIntervalIndex: 0,
    intervalDays: 1,
    nextReviewDate: addDaysISO(reviewDate, 1),
  };
}

/**
 * Previews all three possible rating outcomes for the current lesson (useful for UI buttons).
 */
export function previewRevisionOutcomes(
  currentIntervalIndex: number,
  reviewDate: ISODate,
  intervals: readonly number[] = DEFAULT_REVISION_INTERVALS,
): Record<RevisionRating, RevisionScheduleResult> {
  return {
    easy: computeNextRevision(currentIntervalIndex, 'easy', reviewDate, intervals),
    hard: computeNextRevision(currentIntervalIndex, 'hard', reviewDate, intervals),
    forgot: computeNextRevision(currentIntervalIndex, 'forgot', reviewDate, intervals),
  };
}

/**
 * True if a lesson is due on or before `today` (and not archived).
 */
export function isLessonDue(lesson: Pick<Lesson, 'archived' | 'nextReviewDate'>, today: ISODate): boolean {
  if (lesson.archived) return false;
  return lesson.nextReviewDate <= today;
}

/**
 * Number of calendar days a lesson is overdue relative to `today` (0 if due today or future).
 */
export function getOverdueDays(nextReviewDate: ISODate, today: ISODate): number {
  const diff = diffDaysISO(nextReviewDate, today);
  return diff > 0 ? diff : 0;
}

/**
 * Returns a human-readable stage index label (0..N-1) mapped to interval days.
 */
export function describeIntervalCycle(intervals: readonly number[]): string {
  const safe = normalizeIntervals(intervals);
  const last = safe[safe.length - 1] ?? 30;
  return `${safe.join(' → ')} → ${last} → ...`;
}
