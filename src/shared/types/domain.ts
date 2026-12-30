import type { BackupQuizData } from './quiz';

export type Language = 'fr' | 'ar' | 'en';
export type Direction = 'ltr' | 'rtl';
export type AppSpace = 'parent' | 'child';
export type RevisionRating = 'easy' | 'hard' | 'forgot';

export const DEFAULT_REVISION_INTERVALS: readonly number[] = [1, 3, 7, 14, 30];
export const DEFAULT_DAILY_BUDGET_MINUTES = 30;
export const DEFAULT_LESSON_DURATION_MINUTES = 5;

export const SUBJECT_COLORS: readonly string[] = [
  '#0F766E', // teal
  '#2563EB', // blue
  '#7C3AED', // violet
  '#B45309', // amber
  '#BE123C', // rose
  '#15803D', // green
  '#0369A1', // sky
  '#475569', // slate
];

export const AVATAR_COLORS: readonly string[] = [
  '#0F766E',
  '#2563EB',
  '#6D28D9',
  '#C2410C',
  '#BE123C',
  '#047857',
];

/** Calendar date string in strict local YYYY-MM-DD format */
export type ISODate = string;

export interface ChildProfile {
  id: string;
  name: string;
  avatarColor: string;
  dailyBudgetMinutes: number;
  defaultLessonDurationMinutes: number;
  /** Configurable cycle of interval days, e.g. [1, 3, 7, 14, 30] */
  revisionIntervals: number[];
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Subject {
  id: string;
  childId: string;
  name: string;
  description: string;
  color: string;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface Lesson {
  id: string;
  childId: string;
  subjectId: string;
  title: string;
  /** Optional short summary / description */
  description: string;
  /** Optional full lesson notes for consultation during revision */
  content: string;
  /** Local YYYY-MM-DD date when the lesson was studied */
  studyDate: ISODate;
  /** Estimated revision duration in minutes (default 5) */
  durationMinutes: number;
  /** Next due calendar date (YYYY-MM-DD). Never changed solely by deferral. */
  nextReviewDate: ISODate;
  /** Index inside the child's configurable revisionIntervals array */
  intervalIndex: number;
  /** Total number of recorded revision logs for this lesson */
  repetitionCount: number;
  lastReviewedAt: string | null;
  lastRating: RevisionRating | null;
  archived: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface RevisionLog {
  id: string;
  childId: string;
  subjectId: string;
  lessonId: string;
  /** Snapshots guarantee readable immutable history even after rename/archive */
  lessonTitleSnapshot: string;
  subjectNameSnapshot: string;
  reviewedAt: string;
  reviewedDate: ISODate;
  rating: RevisionRating;
  durationMinutes: number;
  previousIntervalIndex: number;
  newIntervalIndex: number;
  previousNextReviewDate: ISODate;
  newNextReviewDate: ISODate;
  nextIntervalDays: number;
}

export interface AppMetaEntry {
  key: string;
  value: string;
}

export interface SafetyBackupRecord {
  id: string;
  createdAt: string;
  reason: 'pre_restore' | 'manual';
  counts: BackupCounts;
  payloadJson: string;
}

export interface BackupCounts {
  children: number;
  subjects: number;
  lessons: number;
  revisionLogs: number;
}

export interface BackupPayload {
  format: 'smart-revision-backup';
  schemaVersion: number;
  appVersion: string;
  exportedAt: string;
  checksum: string;
  counts: BackupCounts;
  data: {
    children: ChildProfile[];
    subjects: Subject[];
    lessons: Lesson[];
    revisionLogs: RevisionLog[];
    meta: AppMetaEntry[];
    quiz?: Partial<BackupQuizData>;
  };
}

export interface AppSettings {
  language: Language;
  activeChildId: string | null;
  activeSpace: AppSpace;
  parentPinHash: string | null;
  lastBackupAt: string | null;
}

export type DeferredReason = 'exceeds_total_budget' | 'exceeds_remaining_budget';

export interface DeferredLessonItem {
  lesson: Lesson;
  reason: DeferredReason;
  overdueDays: number;
}

export interface DailyPlan {
  date: ISODate;
  dailyBudgetMinutes: number;
  spentTodayMinutes: number;
  remainingBudgetBeforePlan: number;
  plannedMinutes: number;
  remainingMinutesAfterPlan: number;
  selected: Lesson[];
  deferred: DeferredLessonItem[];
  totalDueCount: number;
  overdueCount: number;
  tooLongCount: number;
}
