import { describe, expect, it } from 'vitest';
import { buildDailyPlan } from '../../src/modules/daily-planner';
import type { Lesson } from '../../src/shared/types/domain';

function makeLesson(overrides: Partial<Lesson> & { id: string }): Lesson {
  return {
    childId: 'child_1',
    subjectId: 'subj_1',
    title: `Lesson ${overrides.id}`,
    description: '',
    content: '',
    studyDate: '2026-10-01',
    durationMinutes: 5,
    nextReviewDate: '2026-10-10',
    intervalIndex: 0,
    repetitionCount: 0,
    lastReviewedAt: null,
    lastRating: null,
    archived: false,
    createdAt: '2026-10-01T10:00:00.000Z',
    updatedAt: '2026-10-01T10:00:00.000Z',
    ...overrides,
  };
}

describe('daily-planner', () => {
  const today = '2026-10-10';

  it('strictly respects daily budget and defers excess lessons', () => {
    const lessons = [
      makeLesson({ id: 'a', durationMinutes: 10, nextReviewDate: '2026-10-08' }),
      makeLesson({ id: 'b', durationMinutes: 12, nextReviewDate: '2026-10-09' }),
      makeLesson({ id: 'c', durationMinutes: 10, nextReviewDate: '2026-10-10' }),
    ];

    const plan = buildDailyPlan({ lessons, dailyBudgetMinutes: 25, today });
    expect(plan.selected.map((l) => l.id)).toEqual(['a', 'b']);
    expect(plan.plannedMinutes).toBe(22);
    expect(plan.remainingMinutesAfterPlan).toBe(3);
    expect(plan.deferred.map((d) => d.lesson.id)).toEqual(['c']);
    expect(plan.deferred[0]?.reason).toBe('exceeds_remaining_budget');
  });

  it('prioritizes oldest due dates first deterministically', () => {
    const lessons = [
      makeLesson({ id: 'new', nextReviewDate: '2026-10-10' }),
      makeLesson({ id: 'oldest', nextReviewDate: '2026-10-03' }),
      makeLesson({ id: 'mid', nextReviewDate: '2026-10-06' }),
    ];

    const plan = buildDailyPlan({ lessons, dailyBudgetMinutes: 30, today });
    expect(plan.selected.map((l) => l.id)).toEqual(['oldest', 'mid', 'new']);
    expect(plan.overdueCount).toBe(2);
  });

  it('handles different durations and fits shorter remaining lessons without exceeding cap', () => {
    const lessons = [
      makeLesson({ id: 'l1', durationMinutes: 15, nextReviewDate: '2026-10-05' }),
      makeLesson({ id: 'l2', durationMinutes: 20, nextReviewDate: '2026-10-06' }),
      makeLesson({ id: 'l3', durationMinutes: 10, nextReviewDate: '2026-10-07' }),
    ];

    const plan = buildDailyPlan({ lessons, dailyBudgetMinutes: 30, today });
    expect(plan.selected.map((l) => l.id)).toEqual(['l1', 'l3']);
    expect(plan.plannedMinutes).toBe(25);
    expect(plan.deferred.map((d) => d.lesson.id)).toEqual(['l2']);
    expect(plan.deferred[0]?.reason).toBe('exceeds_remaining_budget');
  });

  it('never mutates original due dates of deferred lessons', () => {
    const lesson = makeLesson({ id: 'def', durationMinutes: 20, nextReviewDate: '2026-10-04' });
    const plan = buildDailyPlan({ lessons: [lesson], dailyBudgetMinutes: 10, today });
    expect(plan.deferred).toHaveLength(1);
    expect(plan.deferred[0]?.lesson.nextReviewDate).toBe('2026-10-04');
    expect(lesson.nextReviewDate).toBe('2026-10-04');
  });

  it('excludes archived lessons and lessons in archived subjects', () => {
    const lessons = [
      makeLesson({ id: 'active', nextReviewDate: '2026-10-10' }),
      makeLesson({ id: 'archived_lesson', archived: true, nextReviewDate: '2026-10-01' }),
      makeLesson({ id: 'archived_subj', subjectId: 'subj_old', nextReviewDate: '2026-10-01' }),
      makeLesson({ id: 'future', nextReviewDate: '2026-10-12' }),
    ];

    const plan = buildDailyPlan({
      lessons,
      dailyBudgetMinutes: 30,
      today,
      archivedSubjectIds: new Set(['subj_old']),
    });
    expect(plan.selected.map((l) => l.id)).toEqual(['active']);
    expect(plan.totalDueCount).toBe(1);
  });

  it('flags lessons longer than the total daily budget without blocking shorter lessons', () => {
    const lessons = [
      makeLesson({ id: 'huge', durationMinutes: 45, nextReviewDate: '2026-10-02' }),
      makeLesson({ id: 'small', durationMinutes: 5, nextReviewDate: '2026-10-09' }),
    ];

    const plan = buildDailyPlan({ lessons, dailyBudgetMinutes: 30, today });
    expect(plan.tooLongCount).toBe(1);
    expect(plan.deferred[0]?.lesson.id).toBe('huge');
    expect(plan.deferred[0]?.reason).toBe('exceeds_total_budget');
    expect(plan.selected.map((l) => l.id)).toEqual(['small']);
  });

  it('recalculates remaining budget from minutes already spent today', () => {
    const lessons = [
      makeLesson({ id: 'l1', durationMinutes: 10, nextReviewDate: '2026-10-08' }),
      makeLesson({ id: 'l2', durationMinutes: 10, nextReviewDate: '2026-10-09' }),
    ];

    const plan = buildDailyPlan({
      lessons,
      dailyBudgetMinutes: 30,
      today,
      spentTodayMinutes: 20,
    });
    expect(plan.remainingBudgetBeforePlan).toBe(10);
    expect(plan.selected.map((l) => l.id)).toEqual(['l1']);
    expect(plan.deferred.map((d) => d.lesson.id)).toEqual(['l2']);
  });
});
