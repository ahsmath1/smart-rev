import {
  AVATAR_COLORS,
  DEFAULT_DAILY_BUDGET_MINUTES,
  DEFAULT_LESSON_DURATION_MINUTES,
  DEFAULT_REVISION_INTERVALS,
  type ChildProfile,
} from '../../shared/types/domain';
import { createId } from '../../shared/utils/id';
import {
  isNonEmptyString,
  normalizeHexColor,
  validateDailyBudgetMinutes,
  validateDurationMinutes,
  validateIntervals,
} from '../../shared/utils/validation';
import { getDatabase, type SmartRevisionDB } from '../database';

export interface CreateChildInput {
  name: string;
  avatarColor?: string;
  dailyBudgetMinutes?: number;
  defaultLessonDurationMinutes?: number;
  revisionIntervals?: number[];
}

export interface UpdateChildInput {
  name?: string;
  avatarColor?: string;
  dailyBudgetMinutes?: number;
  defaultLessonDurationMinutes?: number;
  revisionIntervals?: number[];
}

export async function listChildren(
  db: SmartRevisionDB = getDatabase(),
  includeArchived = true,
): Promise<ChildProfile[]> {
  const all = await db.children.orderBy('createdAt').toArray();
  return includeArchived ? all : all.filter((c) => !c.archived);
}

export async function createChild(
  input: CreateChildInput,
  db: SmartRevisionDB = getDatabase(),
): Promise<ChildProfile> {
  if (!isNonEmptyString(input.name)) {
    throw new Error('CHILD_NAME_REQUIRED');
  }
  const dailyBudgetMinutes = input.dailyBudgetMinutes ?? DEFAULT_DAILY_BUDGET_MINUTES;
  if (!validateDailyBudgetMinutes(dailyBudgetMinutes)) {
    throw new Error('INVALID_DAILY_BUDGET');
  }
  const defaultLessonDurationMinutes =
    input.defaultLessonDurationMinutes ?? DEFAULT_LESSON_DURATION_MINUTES;
  if (!validateDurationMinutes(defaultLessonDurationMinutes)) {
    throw new Error('INVALID_DEFAULT_DURATION');
  }
  const revisionIntervals = input.revisionIntervals ?? [...DEFAULT_REVISION_INTERVALS];
  if (!validateIntervals(revisionIntervals)) {
    throw new Error('INVALID_INTERVALS');
  }

  const now = new Date().toISOString();
  const child: ChildProfile = {
    id: createId('child'),
    name: input.name.trim(),
    avatarColor: normalizeHexColor(input.avatarColor, AVATAR_COLORS[0] ?? '#0F766E'),
    dailyBudgetMinutes: Math.trunc(dailyBudgetMinutes),
    defaultLessonDurationMinutes: Math.trunc(defaultLessonDurationMinutes),
    revisionIntervals: revisionIntervals.map((d) => Math.trunc(d)),
    archived: false,
    createdAt: now,
    updatedAt: now,
  };

  await db.children.add(child);
  return child;
}

export async function updateChild(
  id: string,
  patch: UpdateChildInput,
  db: SmartRevisionDB = getDatabase(),
): Promise<ChildProfile> {
  return db.transaction('rw', db.children, async () => {
    const existing = await db.children.get(id);
    if (!existing) throw new Error('CHILD_NOT_FOUND');

    if (patch.name !== undefined && !isNonEmptyString(patch.name)) {
      throw new Error('CHILD_NAME_REQUIRED');
    }
    if (
      patch.dailyBudgetMinutes !== undefined &&
      !validateDailyBudgetMinutes(patch.dailyBudgetMinutes)
    ) {
      throw new Error('INVALID_DAILY_BUDGET');
    }
    if (
      patch.defaultLessonDurationMinutes !== undefined &&
      !validateDurationMinutes(patch.defaultLessonDurationMinutes)
    ) {
      throw new Error('INVALID_DEFAULT_DURATION');
    }
    if (patch.revisionIntervals !== undefined && !validateIntervals(patch.revisionIntervals)) {
      throw new Error('INVALID_INTERVALS');
    }

    const updated: ChildProfile = {
      ...existing,
      name: patch.name !== undefined ? patch.name.trim() : existing.name,
      avatarColor:
        patch.avatarColor !== undefined
          ? normalizeHexColor(patch.avatarColor, existing.avatarColor)
          : existing.avatarColor,
      dailyBudgetMinutes:
        patch.dailyBudgetMinutes !== undefined
          ? Math.trunc(patch.dailyBudgetMinutes)
          : existing.dailyBudgetMinutes,
      defaultLessonDurationMinutes:
        patch.defaultLessonDurationMinutes !== undefined
          ? Math.trunc(patch.defaultLessonDurationMinutes)
          : existing.defaultLessonDurationMinutes,
      revisionIntervals:
        patch.revisionIntervals !== undefined
          ? patch.revisionIntervals.map((d) => Math.trunc(d))
          : existing.revisionIntervals,
      updatedAt: new Date().toISOString(),
    };

    await db.children.put(updated);
    return updated;
  });
}

export async function setChildArchived(
  id: string,
  archived: boolean,
  db: SmartRevisionDB = getDatabase(),
): Promise<ChildProfile> {
  return db.transaction('rw', db.children, async () => {
    const existing = await db.children.get(id);
    if (!existing) throw new Error('CHILD_NOT_FOUND');
    const updated: ChildProfile = {
      ...existing,
      archived,
      updatedAt: new Date().toISOString(),
    };
    await db.children.put(updated);
    return updated;
  });
}
