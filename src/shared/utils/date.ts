import type { ISODate, Language } from '../types/domain';

const ISO_DATE_REGEX = /^(\d{4})-(\d{2})-(\d{2})$/;

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

/**
 * Returns the local calendar date as YYYY-MM-DD (never UTC-shifted).
 */
export function getTodayISO(reference: Date = new Date()): ISODate {
  return `${reference.getFullYear()}-${pad2(reference.getMonth() + 1)}-${pad2(reference.getDate())}`;
}

/**
 * Validates that a string is a real Gregorian calendar date in YYYY-MM-DD format.
 */
export function isValidISODate(value: string): value is ISODate {
  const match = ISO_DATE_REGEX.exec(value);
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const dt = new Date(Date.UTC(year, month - 1, day));
  return (
    dt.getUTCFullYear() === year &&
    dt.getUTCMonth() === month - 1 &&
    dt.getUTCDate() === day
  );
}

/**
 * Converts a validated YYYY-MM-DD string to UTC midnight epoch days for exact DST-free arithmetic.
 */
function toEpochDays(date: ISODate): number {
  const match = ISO_DATE_REGEX.exec(date);
  if (!match) {
    throw new Error(`Invalid ISO date: ${date}`);
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  return Math.floor(Date.UTC(year, month - 1, day) / 86_400_000);
}

/**
 * Adds integer days to a YYYY-MM-DD date without DST/timezone drift.
 */
export function addDaysISO(date: ISODate, days: number): ISODate {
  if (!isValidISODate(date)) {
    throw new Error(`Invalid ISO date: ${date}`);
  }
  if (!Number.isInteger(days)) {
    throw new Error(`Days must be an integer, received: ${days}`);
  }
  const epochMs = (toEpochDays(date) + days) * 86_400_000;
  const dt = new Date(epochMs);
  return `${dt.getUTCFullYear()}-${pad2(dt.getUTCMonth() + 1)}-${pad2(dt.getUTCDate())}`;
}

/**
 * Signed difference in calendar days: (dateB - dateA).
 * Positive when dateB is after dateA.
 */
export function diffDaysISO(dateA: ISODate, dateB: ISODate): number {
  if (!isValidISODate(dateA) || !isValidISODate(dateB)) {
    throw new Error(`Invalid ISO dates: ${dateA}, ${dateB}`);
  }
  return toEpochDays(dateB) - toEpochDays(dateA);
}

/**
 * Compares two YYYY-MM-DD dates lexicographically (-1, 0, 1).
 */
export function compareISODate(a: ISODate, b: ISODate): number {
  if (a < b) return -1;
  if (a > b) return 1;
  return 0;
}

export function getLocaleTag(language: Language): string {
  switch (language) {
    case 'ar':
      return 'ar-EG-u-nu-latn';
    case 'en':
      return 'en-US';
    case 'fr':
    default:
      return 'fr-FR';
  }
}

export function formatDisplayDate(date: ISODate, language: Language): string {
  if (!isValidISODate(date)) return date;
  const [y, m, d] = date.split('-').map(Number);
  const dt = new Date(Date.UTC(y ?? 2000, (m ?? 1) - 1, d ?? 1, 12, 0, 0));
  return new Intl.DateTimeFormat(getLocaleTag(language), {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  }).format(dt);
}

export function formatDateTime(isoTimestamp: string, language: Language): string {
  const dt = new Date(isoTimestamp);
  if (Number.isNaN(dt.getTime())) return isoTimestamp;
  return new Intl.DateTimeFormat(getLocaleTag(language), {
    year: 'numeric',
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(dt);
}

export function formatNumber(value: number, language: Language): string {
  return new Intl.NumberFormat(getLocaleTag(language)).format(value);
}
