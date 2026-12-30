import type {
  DailyPlan,
  ISODate,
  Lesson,
  RevisionLog,
  RevisionRating,
  Subject,
} from '../../shared/types/domain';
import { addDaysISO } from '../../shared/utils/date';
import { getIntervalDaysAt } from '../revision-engine';

export interface RatingCounts {
  easy: number;
  hard: number;
  forgot: number;
  total: number;
}

export interface PeriodStats {
  revisionCount: number;
  minutesSpent: number;
  ratings: RatingCounts;
}

export interface SubjectStats {
  subjectId: string;
  subjectName: string;
  color: string;
  archived: boolean;
  activeLessonsCount: number;
  archivedLessonsCount: number;
  reviewedAtLeastOnceCount: number;
  dueTodayCount: number;
  overdueCount: number;
  totalRevisions: number;
  totalMinutesSpent: number;
  ratings: RatingCounts;
  /** Distribution of active lessons by interval length (e.g. 1, 3, 7, 14, 30) */
  intervalDistribution: Array<{ days: number; count: number }>;
}

export interface ChildStatistics {
  today: ISODate;
  activeLessonsCount: number;
  archivedLessonsCount: number;
  dueTodayCount: number;
  overdueCount: number;
  deferredTodayCount: number;
  todayStats: PeriodStats;
  last7DaysStats: PeriodStats;
  last30DaysStats: PeriodStats;
  allTimeStats: PeriodStats;
  subjectStats: SubjectStats[];
}

function emptyRatings(): RatingCounts {
  return { easy: 0, hard: 0, forgot: 0, total: 0 };
}

function addRating(counts: RatingCounts, rating: RevisionRating): void {
  counts[rating] += 1;
  counts.total += 1;
}

function computePeriodStats(logs: readonly RevisionLog[], minDate: ISODate | null): PeriodStats {
  const ratings = emptyRatings();
  let revisionCount = 0;
  let minutesSpent = 0;

  for (const log of logs) {
    if (minDate !== null && log.reviewedDate < minDate) continue;
    revisionCount += 1;
    minutesSpent += Math.max(0, log.durationMinutes);
    addRating(ratings, log.rating);
  }

  return { revisionCount, minutesSpent, ratings };
}

/**
 * Pure, honest statistics calculator.
 * Intentionally avoids misleading "mastery %" claims by reporting raw counts,
 * logged time, overdue items, rating distributions, and interval stages.
 */
export function computeChildStatistics(params: {
  today: ISODate;
  subjects: readonly Subject[];
  lessons: readonly Lesson[];
  logs: readonly RevisionLog[];
  intervals: readonly number[];
  dailyPlan: DailyPlan;
}): ChildStatistics {
  const { today, subjects, lessons, logs, intervals, dailyPlan } = params;
  const archivedSubjectIds = new Set(subjects.filter((s) => s.archived).map((s) => s.id));

  const last7Start = addDaysISO(today, -6);
  const last30Start = addDaysISO(today, -29);

  let activeLessonsCount = 0;
  let archivedLessonsCount = 0;
  let dueTodayCount = 0;
  let overdueCount = 0;

  for (const lesson of lessons) {
    if (lesson.archived || archivedSubjectIds.has(lesson.subjectId)) {
      archivedLessonsCount += 1;
      continue;
    }
    activeLessonsCount += 1;
    if (lesson.nextReviewDate < today) {
      overdueCount += 1;
    } else if (lesson.nextReviewDate === today) {
      dueTodayCount += 1;
    }
  }

  // Unique interval buckets from configured cycle
  const uniqueDays: number[] = [];
  for (const d of intervals) {
    const val = Math.max(1, Math.trunc(d));
    if (!uniqueDays.includes(val)) {
      uniqueDays.push(val);
    }
  }
  uniqueDays.sort((a, b) => a - b);

  const subjectStats: SubjectStats[] = subjects.map((subject) => {
    const subLessons = lessons.filter((l) => l.subjectId === subject.id);
    const subLogs = logs.filter((l) => l.subjectId === subject.id);

    const activeLessons = subLessons.filter((l) => !l.archived);
    const archivedLessons = subLessons.filter((l) => l.archived);

    const ratings = emptyRatings();
    let totalMinutesSpent = 0;
    for (const log of subLogs) {
      totalMinutesSpent += Math.max(0, log.durationMinutes);
      addRating(ratings, log.rating);
    }

    const bucketMap = new Map<number, number>();
    for (const day of uniqueDays) {
      bucketMap.set(day, 0);
    }

    let subDueToday = 0;
    let subOverdue = 0;
    let reviewedAtLeastOnce = 0;

    for (const lesson of activeLessons) {
      if (lesson.repetitionCount > 0) reviewedAtLeastOnce += 1;
      if (!subject.archived) {
        if (lesson.nextReviewDate < today) subOverdue += 1;
        else if (lesson.nextReviewDate === today) subDueToday += 1;
      }
      const currentDays = getIntervalDaysAt(lesson.intervalIndex, intervals);
      bucketMap.set(currentDays, (bucketMap.get(currentDays) ?? 0) + 1);
    }

    const intervalDistribution = uniqueDays.map((days) => ({
      days,
      count: bucketMap.get(days) ?? 0,
    }));

    return {
      subjectId: subject.id,
      subjectName: subject.name,
      color: subject.color,
      archived: subject.archived,
      activeLessonsCount: activeLessons.length,
      archivedLessonsCount: archivedLessons.length,
      reviewedAtLeastOnceCount: reviewedAtLeastOnce,
      dueTodayCount: subDueToday,
      overdueCount: subOverdue,
      totalRevisions: subLogs.length,
      totalMinutesSpent,
      ratings,
      intervalDistribution,
    };
  });

  return {
    today,
    activeLessonsCount,
    archivedLessonsCount,
    dueTodayCount,
    overdueCount,
    deferredTodayCount: dailyPlan.deferred.length,
    todayStats: computePeriodStats(logs, today),
    last7DaysStats: computePeriodStats(logs, last7Start),
    last30DaysStats: computePeriodStats(logs, last30Start),
    allTimeStats: computePeriodStats(logs, null),
    subjectStats,
  };
}
