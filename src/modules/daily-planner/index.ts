import type {
  DailyPlan,
  DeferredLessonItem,
  ISODate,
  Lesson,
  RevisionLog,
} from '../../shared/types/domain';
import { compareISODate } from '../../shared/utils/date';
import { getOverdueDays } from '../revision-engine';

export interface DailyPlannerInput {
  lessons: readonly Lesson[];
  dailyBudgetMinutes: number;
  today: ISODate;
  /** Optional IDs of archived subjects so their lessons are excluded without losing data */
  archivedSubjectIds?: ReadonlySet<string>;
  /** Total minutes already spent on reviews today for this child */
  spentTodayMinutes?: number;
}

/**
 * Deterministic priority ordering for due lessons:
 * 1. Oldest due date (nextReviewDate ascending)
 * 2. Oldest study date (studyDate ascending)
 * 3. Oldest creation timestamp (createdAt ascending)
 * 4. Stable ID tie-breaker
 */
export function sortLessonsByDuePriority(a: Lesson, b: Lesson): number {
  const dueCmp = compareISODate(a.nextReviewDate, b.nextReviewDate);
  if (dueCmp !== 0) return dueCmp;

  const studyCmp = compareISODate(a.studyDate, b.studyDate);
  if (studyCmp !== 0) return studyCmp;

  if (a.createdAt < b.createdAt) return -1;
  if (a.createdAt > b.createdAt) return 1;

  if (a.id < b.id) return -1;
  if (a.id > b.id) return 1;
  return 0;
}

/**
 * Calculates total minutes reviewed today for a child from actual revision logs.
 */
export function computeSpentTodayMinutes(
  logs: readonly RevisionLog[],
  childId: string,
  today: ISODate,
): number {
  let total = 0;
  for (const log of logs) {
    if (log.childId === childId && log.reviewedDate === today) {
      total += Math.max(0, log.durationMinutes);
    }
  }
  return total;
}

/**
 * Pure, UI-independent daily revision planner.
 *
 * Guarantees:
 * - Strictly respects the daily time budget (spentToday + planned <= dailyBudget).
 * - Prioritizes the oldest due lessons first.
 * - Excludes archived lessons and lessons belonging to archived subjects.
 * - Handles lessons longer than the remaining or total budget without ever exceeding the cap.
 * - NEVER mutates input lessons or their original `nextReviewDate`.
 * - Reports all unselected due lessons in `deferred` with clear reasons.
 */
export function buildDailyPlan(input: DailyPlannerInput): DailyPlan {
  const dailyBudgetMinutes = Math.max(0, Math.trunc(input.dailyBudgetMinutes));
  const spentTodayMinutes = Math.max(0, Math.trunc(input.spentTodayMinutes ?? 0));
  const remainingBudgetBeforePlan = Math.max(0, dailyBudgetMinutes - spentTodayMinutes);
  const archivedSubjects = input.archivedSubjectIds ?? new Set<string>();

  const dueLessons = input.lessons
    .filter(
      (lesson) =>
        !lesson.archived &&
        !archivedSubjects.has(lesson.subjectId) &&
        lesson.nextReviewDate <= input.today,
    )
    .slice()
    .sort(sortLessonsByDuePriority);

  const selected: Lesson[] = [];
  const deferred: DeferredLessonItem[] = [];

  let remaining = remainingBudgetBeforePlan;
  let plannedMinutes = 0;
  let overdueCount = 0;
  let tooLongCount = 0;

  for (const lesson of dueLessons) {
    const overdueDays = getOverdueDays(lesson.nextReviewDate, input.today);
    if (overdueDays > 0) {
      overdueCount += 1;
    }

    const duration = Math.max(1, Math.trunc(lesson.durationMinutes));

    if (duration > dailyBudgetMinutes) {
      tooLongCount += 1;
      deferred.push({
        lesson,
        reason: 'exceeds_total_budget',
        overdueDays,
      });
      continue;
    }

    if (duration <= remaining) {
      selected.push(lesson);
      remaining -= duration;
      plannedMinutes += duration;
    } else {
      deferred.push({
        lesson,
        reason: 'exceeds_remaining_budget',
        overdueDays,
      });
    }
  }

  return {
    date: input.today,
    dailyBudgetMinutes,
    spentTodayMinutes,
    remainingBudgetBeforePlan,
    plannedMinutes,
    remainingMinutesAfterPlan: remaining,
    selected,
    deferred,
    totalDueCount: dueLessons.length,
    overdueCount,
    tooLongCount,
  };
}
