import { afterEach, describe, expect, it } from 'vitest';
import {
  exportFullBackup,
  importBackup,
  listSafetyBackups,
  restoreSafetyBackup,
  serializeBackup,
  validateBackupJson,
} from '../../src/modules/backup';
import { createChild, listChildren } from '../../src/modules/children';
import { migrateChildRecord, SmartRevisionDB } from '../../src/modules/database';
import { createLesson, listLessonsByChild, setLessonArchived } from '../../src/modules/lessons';
import { listRevisionLogsByChild } from '../../src/modules/revision-history';
import { recordRevisionEvaluation } from '../../src/modules/revision-session';
import { createSubject, setSubjectArchived } from '../../src/modules/subjects';

const createdDbNames: string[] = [];

function createTestDb(): SmartRevisionDB {
  const name = `SmartRevisionTest_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  createdDbNames.push(name);
  return new SmartRevisionDB(name);
}

afterEach(async () => {
  while (createdDbNames.length > 0) {
    const name = createdDbNames.pop();
    if (name) {
      const db = new SmartRevisionDB(name);
      await db.delete();
    }
  }
});

describe('IndexedDB persistence, archiving, backup & migration', () => {
  it('persists data across database close and reopen (simulated restart)', async () => {
    const dbName = `PersistTest_${Date.now()}`;
    createdDbNames.push(dbName);
    const db1 = new SmartRevisionDB(dbName);

    const child = await createChild({ name: 'Lina', dailyBudgetMinutes: 30 }, db1);
    const subj = await createSubject({ childId: child.id, name: 'Maths' }, db1);
    const lesson = await createLesson(
      {
        childId: child.id,
        subjectId: subj.id,
        title: 'Fractions',
        studyDate: '2026-10-01',
        durationMinutes: 10,
      },
      db1,
    );
    await recordRevisionEvaluation({ lessonId: lesson.id, rating: 'easy', reviewDate: '2026-10-02' }, db1);
    db1.close();

    // Reopen fresh instance
    const db2 = new SmartRevisionDB(dbName);
    const children = await listChildren(db2);
    const lessons = await listLessonsByChild(child.id, db2);
    const logs = await listRevisionLogsByChild(child.id, db2);

    expect(children).toHaveLength(1);
    expect(lessons).toHaveLength(1);
    expect(lessons[0]?.nextReviewDate).toBe('2026-10-05'); // J+3 after easy
    expect(logs).toHaveLength(1);
    expect(logs[0]?.lessonTitleSnapshot).toBe('Fractions');
    db2.close();
  });

  it('preserves full revision history even after archiving subject and lesson', async () => {
    const db = createTestDb();
    const child = await createChild({ name: 'Adam' }, db);
    const subj = await createSubject({ childId: child.id, name: 'Histoire' }, db);
    const lesson = await createLesson(
      { childId: child.id, subjectId: subj.id, title: 'Antiquité', studyDate: '2026-10-01' },
      db,
    );
    await recordRevisionEvaluation({ lessonId: lesson.id, rating: 'hard', reviewDate: '2026-10-02' }, db);

    await setLessonArchived(lesson.id, true, db);
    await setSubjectArchived(subj.id, true, db);

    const logs = await listRevisionLogsByChild(child.id, db);
    expect(logs).toHaveLength(1);
    expect(logs[0]?.subjectNameSnapshot).toBe('Histoire');
    expect(logs[0]?.lessonTitleSnapshot).toBe('Antiquité');
    expect(logs[0]?.rating).toBe('hard');
    db.close();
  });

  it('exports, validates, merges without duplicates, and creates safety backup before replace', async () => {
    const db = createTestDb();
    const child = await createChild({ name: 'Sami' }, db);
    const subj = await createSubject({ childId: child.id, name: 'Sciences' }, db);
    const lesson = await createLesson(
      { childId: child.id, subjectId: subj.id, title: 'Le cycle de l’eau', studyDate: '2026-10-01' },
      db,
    );
    await recordRevisionEvaluation({ lessonId: lesson.id, rating: 'easy', reviewDate: '2026-10-02' }, db);

    const backup = await exportFullBackup(db);
    const json = serializeBackup(backup);

    const validation = validateBackupJson(json);
    expect(validation.valid).toBe(true);
    expect(validation.checksumMatched).toBe(true);
    expect(validation.payload).not.toBeNull();

    // Merging the exact same backup must skip all duplicates
    const mergeRes = await importBackup(validation.payload!, 'merge', db);
    expect(mergeRes.inserted).toEqual({ children: 0, subjects: 0, lessons: 0, revisionLogs: 0 });
    expect(mergeRes.skippedDuplicates).toEqual({
      children: 1,
      subjects: 1,
      lessons: 1,
      revisionLogs: 1,
    });

    // Replace mode creates an automatic safety backup in IndexedDB
    const targetDb = createTestDb();
    const oldChild = await createChild({ name: 'Ancien Profil' }, targetDb);
    expect(oldChild.name).toBe('Ancien Profil');

    const replaceRes = await importBackup(validation.payload!, 'replace', targetDb);
    expect(replaceRes.safetyBackupId).not.toBeNull();

    const safetyList = await listSafetyBackups(targetDb);
    expect(safetyList).toHaveLength(1);

    const currentChildren = await listChildren(targetDb);
    expect(currentChildren.map((c) => c.name)).toEqual(['Sami']);

    // Restoring safety backup brings back 'Ancien Profil'
    await restoreSafetyBackup(replaceRes.safetyBackupId!, targetDb);
    const restoredChildren = await listChildren(targetDb);
    expect(restoredChildren.map((c) => c.name)).toEqual(['Ancien Profil']);

    db.close();
    targetDb.close();
  });

  it('rejects corrupt or invalid backup files without touching data', () => {
    expect(validateBackupJson('{not valid json').valid).toBe(false);
    expect(validateBackupJson(JSON.stringify({ format: 'wrong', data: {} })).valid).toBe(false);
    expect(
      validateBackupJson(
        JSON.stringify({
          format: 'smart-revision-backup',
          schemaVersion: 1,
          data: {
            children: [],
            subjects: [{ id: 's1', childId: 'missing', name: 'Bad', archived: false }],
            lessons: [],
            revisionLogs: [],
          },
        }),
      ).valid,
    ).toBe(false);
  });

  it('migrates partial legacy child records safely without dropping fields or inventing reviews', () => {
    const migrated = migrateChildRecord({ id: 'legacy_1', name: '  Youssef  ' });
    expect(migrated.name).toBe('Youssef');
    expect(migrated.dailyBudgetMinutes).toBe(30);
    expect(migrated.defaultLessonDurationMinutes).toBe(5);
    expect(migrated.revisionIntervals).toEqual([1, 3, 7, 14, 30]);
    expect(migrated.archived).toBe(false);
  });
});
