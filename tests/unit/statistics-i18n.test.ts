import { describe, expect, it } from 'vitest';
import { getDictionary, translate } from '../../src/modules/i18n';
import { getDirectionForLanguage } from '../../src/modules/settings';
import { computeChildStatistics } from '../../src/modules/statistics';
import { buildDailyPlan } from '../../src/modules/daily-planner';
import type { Lesson, RevisionLog, Subject } from '../../src/shared/types/domain';

describe('i18n completeness and RTL/LTR direction', () => {
  it('defines the exact same translation keys in fr, ar, and en', () => {
    const frKeys = Object.keys(getDictionary('fr')).sort();
    const arKeys = Object.keys(getDictionary('ar')).sort();
    const enKeys = Object.keys(getDictionary('en')).sort();

    expect(arKeys).toEqual(frKeys);
    expect(enKeys).toEqual(frKeys);
  });

  it('returns RTL for Arabic and LTR for French and English', () => {
    expect(getDirectionForLanguage('ar')).toBe('rtl');
    expect(getDirectionForLanguage('fr')).toBe('ltr');
    expect(getDirectionForLanguage('en')).toBe('ltr');
  });

  it('interpolates variables cleanly in all languages', () => {
    expect(translate('fr', 'overdueDays', { days: 3 })).toContain('3');
    expect(translate('ar', 'overdueDays', { days: 3 })).toContain('3');
    expect(translate('en', 'overdueDays', { days: 3 })).toContain('3');
  });
});

describe('statistics (honest metrics)', () => {
  it('aggregates counts, time spent, ratings and per-subject buckets accurately', () => {
    const subjects: Subject[] = [
      {
        id: 's1',
        childId: 'c1',
        name: 'Maths',
        description: '',
        color: '#0F766E',
        archived: false,
        createdAt: '2026-10-01T00:00:00.000Z',
        updatedAt: '2026-10-01T00:00:00.000Z',
      },
    ];
    const lessons: Lesson[] = [
      {
        id: 'l1',
        childId: 'c1',
        subjectId: 's1',
        title: 'Fractions',
        description: '',
        content: '',
        studyDate: '2026-10-01',
        durationMinutes: 10,
        nextReviewDate: '2026-10-08',
        intervalIndex: 1,
        repetitionCount: 2,
        lastReviewedAt: '2026-10-05T10:00:00.000Z',
        lastRating: 'easy',
        archived: false,
        createdAt: '2026-10-01T00:00:00.000Z',
        updatedAt: '2026-10-05T10:00:00.000Z',
      },
    ];
    const logs: RevisionLog[] = [
      {
        id: 'r1',
        childId: 'c1',
        subjectId: 's1',
        lessonId: 'l1',
        lessonTitleSnapshot: 'Fractions',
        subjectNameSnapshot: 'Maths',
        reviewedAt: '2026-10-02T10:00:00.000Z',
        reviewedDate: '2026-10-02',
        rating: 'hard',
        durationMinutes: 10,
        previousIntervalIndex: 0,
        newIntervalIndex: 0,
        previousNextReviewDate: '2026-10-02',
        newNextReviewDate: '2026-10-03',
        nextIntervalDays: 1,
      },
      {
        id: 'r2',
        childId: 'c1',
        subjectId: 's1',
        lessonId: 'l1',
        lessonTitleSnapshot: 'Fractions',
        subjectNameSnapshot: 'Maths',
        reviewedAt: '2026-10-10T09:00:00.000Z',
        reviewedDate: '2026-10-10',
        rating: 'easy',
        durationMinutes: 10,
        previousIntervalIndex: 0,
        newIntervalIndex: 1,
        previousNextReviewDate: '2026-10-03',
        newNextReviewDate: '2026-10-13',
        nextIntervalDays: 3,
      },
    ];

    const plan = buildDailyPlan({ lessons, dailyBudgetMinutes: 30, today: '2026-10-10' });
    const stats = computeChildStatistics({
      today: '2026-10-10',
      subjects,
      lessons,
      logs,
      intervals: [1, 3, 7, 14, 30],
      dailyPlan: plan,
    });

    expect(stats.overdueCount).toBe(1);
    expect(stats.todayStats.revisionCount).toBe(1);
    expect(stats.allTimeStats.revisionCount).toBe(2);
    expect(stats.allTimeStats.minutesSpent).toBe(20);
    expect(stats.allTimeStats.ratings).toEqual({ easy: 1, hard: 1, forgot: 0, total: 2 });
    expect(stats.subjectStats[0]?.reviewedAtLeastOnceCount).toBe(1);
  });
});
