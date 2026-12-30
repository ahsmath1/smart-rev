import { isValidISODate } from './date';

export function isNonEmptyString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

export function isPositiveInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 1;
}

export function isNonNegativeInt(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0;
}

export function validateIntervals(intervals: unknown): intervals is number[] {
  if (!Array.isArray(intervals) || intervals.length === 0) return false;
  if (intervals.length > 20) return false;
  return intervals.every((n) => isPositiveInt(n) && n <= 365);
}

export function validateDurationMinutes(minutes: unknown): minutes is number {
  return isPositiveInt(minutes) && minutes <= 240;
}

export function validateDailyBudgetMinutes(minutes: unknown): minutes is number {
  return isPositiveInt(minutes) && minutes <= 480;
}

export function validateDateString(value: unknown): value is string {
  return typeof value === 'string' && isValidISODate(value);
}

export function normalizeHexColor(value: unknown, fallback: string): string {
  if (typeof value === 'string' && /^#[0-9a-fA-F]{6}$/.test(value.trim())) {
    return value.trim().toUpperCase();
  }
  return fallback;
}
