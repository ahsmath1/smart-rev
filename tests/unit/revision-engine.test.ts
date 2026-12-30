import { describe, expect, it } from 'vitest';
import {
  computeInitialReviewDate,
  computeNextRevision,
  describeIntervalCycle,
  getOverdueDays,
  isLessonDue,
} from '../../src/modules/revision-engine';
import { addDaysISO, isValidISODate } from '../../src/shared/utils/date';

describe('revision-engine (spaced repetition)', () => {
  it('schedules the initial review at J+1', () => {
    expect(computeInitialReviewDate('2026-10-01')).toBe('2026-10-02');
  });

  it('progresses through the full cycle 1 -> 3 -> 7 -> 14 -> 30 -> 30 -> 30', () => {
    // Initial state: index 0 (J+1 already scheduled)
    const step1 = computeNextRevision(0, 'easy', '2026-10-02');
    expect(step1.intervalDays).toBe(3);
    expect(step1.nextIntervalIndex).toBe(1);
    expect(step1.nextReviewDate).toBe('2026-10-05');

    const step2 = computeNextRevision(step1.nextIntervalIndex, 'easy', step1.nextReviewDate);
    expect(step2.intervalDays).toBe(7);
    expect(step2.nextIntervalIndex).toBe(2);
    expect(step2.nextReviewDate).toBe('2026-10-12');

    const step3 = computeNextRevision(step2.nextIntervalIndex, 'easy', step2.nextReviewDate);
    expect(step3.intervalDays).toBe(14);
    expect(step3.nextIntervalIndex).toBe(3);
    expect(step3.nextReviewDate).toBe('2026-10-26');

    const step4 = computeNextRevision(step3.nextIntervalIndex, 'easy', step3.nextReviewDate);
    expect(step4.intervalDays).toBe(30);
    expect(step4.nextIntervalIndex).toBe(4);
    expect(step4.nextReviewDate).toBe('2026-11-25');

    // Repeats 30 days indefinitely
    const step5 = computeNextRevision(step4.nextIntervalIndex, 'easy', step4.nextReviewDate);
    expect(step5.intervalDays).toBe(30);
    expect(step5.nextIntervalIndex).toBe(4);
    expect(step5.nextReviewDate).toBe('2026-12-25');

    const step6 = computeNextRevision(step5.nextIntervalIndex, 'easy', step5.nextReviewDate);
    expect(step6.intervalDays).toBe(30);
    expect(step6.nextIntervalIndex).toBe(4);
    expect(step6.nextReviewDate).toBe('2027-01-24');
  });

  it('keeps interval index unchanged and schedules J+1 when rating is hard', () => {
    const res = computeNextRevision(2, 'hard', '2026-10-10');
    expect(res.intervalDays).toBe(1);
    expect(res.nextIntervalIndex).toBe(2);
    expect(res.nextReviewDate).toBe('2026-10-11');
  });

  it('resets interval index to 0 and schedules J+1 when rating is forgot', () => {
    const res = computeNextRevision(4, 'forgot', '2026-10-10');
    expect(res.intervalDays).toBe(1);
    expect(res.nextIntervalIndex).toBe(0);
    expect(res.nextReviewDate).toBe('2026-10-11');
  });

  it('supports configurable interval cycles', () => {
    const custom = [1, 2, 5, 10];
    expect(computeInitialReviewDate('2026-10-01', custom)).toBe('2026-10-02');
    const s1 = computeNextRevision(0, 'easy', '2026-10-02', custom);
    expect(s1.intervalDays).toBe(2);
    const s2 = computeNextRevision(s1.nextIntervalIndex, 'easy', s1.nextReviewDate, custom);
    expect(s2.intervalDays).toBe(5);
    const s3 = computeNextRevision(s2.nextIntervalIndex, 'easy', s2.nextReviewDate, custom);
    expect(s3.intervalDays).toBe(10);
    const s4 = computeNextRevision(s3.nextIntervalIndex, 'easy', s3.nextReviewDate, custom);
    expect(s4.intervalDays).toBe(10);
    expect(describeIntervalCycle(custom)).toBe('1 → 2 → 5 → 10 → 10 → ...');
  });

  it('handles calendar boundaries and leap years without drift', () => {
    expect(addDaysISO('2024-02-28', 1)).toBe('2024-02-29');
    expect(addDaysISO('2024-02-29', 1)).toBe('2024-03-01');
    expect(addDaysISO('2026-12-31', 1)).toBe('2027-01-01');
    expect(isValidISODate('2026-02-29')).toBe(false);
    expect(isValidISODate('2024-02-29')).toBe(true);
  });

  it('computes due status and overdue days accurately', () => {
    expect(isLessonDue({ archived: false, nextReviewDate: '2026-10-09' }, '2026-10-10')).toBe(true);
    expect(isLessonDue({ archived: false, nextReviewDate: '2026-10-10' }, '2026-10-10')).toBe(true);
    expect(isLessonDue({ archived: false, nextReviewDate: '2026-10-11' }, '2026-10-10')).toBe(false);
    expect(isLessonDue({ archived: true, nextReviewDate: '2026-10-01' }, '2026-10-10')).toBe(false);
    expect(getOverdueDays('2026-10-07', '2026-10-10')).toBe(3);
    expect(getOverdueDays('2026-10-12', '2026-10-10')).toBe(0);
  });
});
