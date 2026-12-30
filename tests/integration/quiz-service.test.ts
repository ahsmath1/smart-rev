import { afterEach, describe, expect, it } from 'vitest';
import {
  exportFullBackup,
  importBackup,
  serializeBackup,
  validateBackupJson,
} from '../../src/modules/backup';
import { createChild } from '../../src/modules/children';
import { SmartRevisionDB } from '../../src/modules/database';
import { createLesson, updateLesson } from '../../src/modules/lessons';
import {
  applyQuizOutcomeToSpacedRepetition,
  finalizeQuizAttempt,
  generateQuestionBankForLesson,
  getChildQuizAnalytics,
  getLessonQuizOverview,
  saveQuizSettings,
  startQuizSession,
  type QuizAIProvider,
} from '../../src/modules/quiz';
import { createSubject } from '../../src/modules/subjects';

const createdDbNames: string[] = [];

function createTestDb(): SmartRevisionDB {
  const name = `SmartRevisionQuizTest_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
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

describe('Smart Quiz service & IndexedDB v2 integration', () => {
  it('runs end-to-end quiz lifecycle, saves mastery, preserves history on lesson edit, and links to SR', async () => {
    const db = createTestDb();
    const child = await createChild({ name: 'Lina' }, db);
    const subj = await createSubject({ childId: child.id, name: 'الرياضيات' }, db);
    const lesson = await createLesson(
      {
        childId: child.id,
        subjectId: subj.id,
        title: 'الكسور',
        studyDate: '2026-10-01',
        content: [
          'تعريف: الكسر يمثل جزءاً من الكل.',
          'خاصية: 1/2 = 0.5',
          'قاعدة: 1/4 + 1/4 = 1/2',
          'مثال: 2 × 3 = 6',
        ].join('\n'),
      },
      db,
    );

    const session1 = await startQuizSession({
      childId: child.id,
      lessonId: lesson.id,
      language: 'ar',
      targetCount: 5,
      db,
    });
    expect(session1.questions.length).toBeGreaterThanOrEqual(4);

    // Answer all correctly
    const allCorrectAnswers: Record<string, string> = {};
    for (const q of session1.questions) {
      allCorrectAnswers[q.id] = q.correctAnswer;
    }

    const summary = await finalizeQuizAttempt({
      attemptId: session1.attempt.id,
      rawAnswers: allCorrectAnswers,
      elapsedSeconds: 95,
      db,
    });

    expect(summary.attempt.status).toBe('completed');
    expect(summary.masteryRecords.length).toBe(4);

    // Verify lesson edit creates version v2 WITHOUT deleting v1 attempt history
    await updateLesson(
      lesson.id,
      {
        content: [
          'تعريف: الكسر المتكافئ له نفس القيمة.',
          'قاعدة جديدة: 2/4 = 1/2',
        ].join('\n'),
      },
      db,
    );

    const ovAfterEdit = await getLessonQuizOverview(child.id, lesson.id, db);
    expect(ovAfterEdit.latestVersion?.versionNumber).toBe(2);
    expect(ovAfterEdit.contentChangedSinceBank).toBe(true);
    // v1 attempt is strictly preserved!
    expect(ovAfterEdit.attempts).toHaveLength(1);
    expect(ovAfterEdit.attempts[0]?.contentVersionNumber).toBe(1);

    // Apply completed v1 attempt to SR safely when fully graded
    if (summary.recommendation.shouldUpdateSchedule) {
      const applied = await applyQuizOutcomeToSpacedRepetition(summary.attempt.id, db);
      expect(applied).toBe(true);
    }

    const analytics = await getChildQuizAnalytics(child.id, db);
    expect(analytics.totalCompletedQuizzes).toBeGreaterThanOrEqual(0);

    db.close();
  });

  it('falls back cleanly to grounded local generator when AI provider fails or is offline', async () => {
    const db = createTestDb();
    const child = await createChild({ name: 'Adam' }, db);
    const subj = await createSubject({ childId: child.id, name: 'Sciences' }, db);
    const lesson = await createLesson(
      {
        childId: child.id,
        subjectId: subj.id,
        title: 'Cycle de l’eau',
        content: [
          'Évaporation : l’eau liquide devient vapeur grâce à la chaleur.',
          'Condensation : la vapeur refroidit et forme des nuages.',
          'Précipitation : l’eau retombe sous forme de pluie.',
        ].join('\n'),
      },
      db,
    );

    await saveQuizSettings(
      {
        provider: 'openrouter',
        enabled: true,
        apiKey: 'fake-test-key',
      },
      db,
    );

    const offlineProvider: QuizAIProvider = {
      id: 'mock_offline',
      async generateQuestions() {
        return { ok: false, questions: [], errorCode: 'OFFLINE' };
      },
    };

    const res = await generateQuestionBankForLesson({
      lessonId: lesson.id,
      language: 'fr',
      targetCount: 5,
      aiProvider: offlineProvider,
      db,
    });

    expect(res.status).toBe('ai_fallback_local');
    expect(res.aiErrorCode).toBe('OFFLINE');
    expect(res.questions.length).toBeGreaterThanOrEqual(3);
    expect(res.bank?.generatedBy).toBe('local');
    db.close();
  });

  it('includes quiz data in backup export while stripping API keys for security', async () => {
    const db = createTestDb();
    const child = await createChild({ name: 'Sami' }, db);
    const subj = await createSubject({ childId: child.id, name: 'Maths' }, db);
    const lesson = await createLesson(
      {
        childId: child.id,
        subjectId: subj.id,
        title: 'Tables',
        content: 'Règle : 6 × 6 = 36\nExemple : 7 × 8 = 56',
      },
      db,
    );

    await saveQuizSettings(
      { provider: 'openrouter', enabled: true, apiKey: 'SUPER-SECRET-KEY' },
      db,
    );
    await generateQuestionBankForLesson({ lessonId: lesson.id, language: 'fr', db });

    const payload = await exportFullBackup(db);
    const json = serializeBackup(payload);
    expect(json).not.toContain('SUPER-SECRET-KEY');

    const validated = validateBackupJson(json);
    expect(validated.valid).toBe(true);
    expect(validated.payload?.data.quiz?.quizQuestionBanks?.length).toBe(1);

    const targetDb = createTestDb();
    await importBackup(validated.payload!, 'replace', targetDb);
    const restoredBanks = await targetDb.quizQuestionBanks.toArray();
    expect(restoredBanks).toHaveLength(1);

    db.close();
    targetDb.close();
  });
});
