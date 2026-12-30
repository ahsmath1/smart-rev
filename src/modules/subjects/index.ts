import { SUBJECT_COLORS, type Subject } from '../../shared/types/domain';
import { createId } from '../../shared/utils/id';
import { isNonEmptyString, normalizeHexColor } from '../../shared/utils/validation';
import { getDatabase, type SmartRevisionDB } from '../database';

export interface CreateSubjectInput {
  childId: string;
  name: string;
  description?: string;
  color?: string;
}

export interface UpdateSubjectInput {
  name?: string;
  description?: string;
  color?: string;
}

export async function listSubjectsByChild(
  childId: string,
  db: SmartRevisionDB = getDatabase(),
  includeArchived = true,
): Promise<Subject[]> {
  const all = await db.subjects.where('childId').equals(childId).toArray();
  const sorted = all.sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  return includeArchived ? sorted : sorted.filter((s) => !s.archived);
}

export async function createSubject(
  input: CreateSubjectInput,
  db: SmartRevisionDB = getDatabase(),
): Promise<Subject> {
  if (!isNonEmptyString(input.name)) {
    throw new Error('SUBJECT_NAME_REQUIRED');
  }
  const child = await db.children.get(input.childId);
  if (!child) {
    throw new Error('CHILD_NOT_FOUND');
  }

  const existingCount = await db.subjects.where('childId').equals(input.childId).count();
  const fallbackColor = SUBJECT_COLORS[existingCount % SUBJECT_COLORS.length] ?? '#0F766E';
  const now = new Date().toISOString();

  const subject: Subject = {
    id: createId('subj'),
    childId: input.childId,
    name: input.name.trim(),
    description: (input.description ?? '').trim(),
    color: normalizeHexColor(input.color, fallbackColor),
    archived: false,
    createdAt: now,
    updatedAt: now,
  };

  await db.subjects.add(subject);
  return subject;
}

export async function updateSubject(
  id: string,
  patch: UpdateSubjectInput,
  db: SmartRevisionDB = getDatabase(),
): Promise<Subject> {
  return db.transaction('rw', db.subjects, async () => {
    const existing = await db.subjects.get(id);
    if (!existing) throw new Error('SUBJECT_NOT_FOUND');

    if (patch.name !== undefined && !isNonEmptyString(patch.name)) {
      throw new Error('SUBJECT_NAME_REQUIRED');
    }

    const updated: Subject = {
      ...existing,
      name: patch.name !== undefined ? patch.name.trim() : existing.name,
      description:
        patch.description !== undefined ? patch.description.trim() : existing.description,
      color:
        patch.color !== undefined
          ? normalizeHexColor(patch.color, existing.color)
          : existing.color,
      updatedAt: new Date().toISOString(),
    };

    await db.subjects.put(updated);
    return updated;
  });
}

/**
 * Soft-archive or restore a subject. Historical lessons and revision logs are ALWAYS preserved.
 */
export async function setSubjectArchived(
  id: string,
  archived: boolean,
  db: SmartRevisionDB = getDatabase(),
): Promise<Subject> {
  return db.transaction('rw', db.subjects, async () => {
    const existing = await db.subjects.get(id);
    if (!existing) throw new Error('SUBJECT_NOT_FOUND');

    const updated: Subject = {
      ...existing,
      archived,
      updatedAt: new Date().toISOString(),
    };

    await db.subjects.put(updated);
    return updated;
  });
}
