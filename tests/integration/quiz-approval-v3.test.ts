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
  applyManualGrade,
  approveQuizBank,
  deactivateQuizQuestion,
  finalizeQuizAttempt,
  generateQuestionBankForLesson,
  getLessonQuizOverview,
  startQuizSession,
  updateLessonConcept,
  updateQuizQuestion,
} from '../../src/modules/quiz';
import { createSubject } from '../../src/modules/subjects';

const createdDbNames: string[] = [];

function createTestDb(): SmartRevisionDB {
  const name = `SmartRevisionV3Test_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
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

describe('Structured Quiz v3: parent review, editing, approval, skills & backup', () => {
  it('supports editing concepts/questions, approving bank, preserving history on edit, and v3 backup roundtrip', async () => {
    const db = createTestDb();
    const child = await createChild({ name: 'Nour' }, db);
    const subj = await createSubject({ childId: child.id, name: 'الرياضيات' }, db);
    const lesson = await createLesson(
      {
        childId: child.id,
        subjectId: subj.id,
        title: 'التناسبية',
        content: [
          'A. معلومات الدرس:',
          '- المادة: الرياضيات',
          '- عنوان الدرس: التناسبية',
          'B. المفاهيم الأساسية:',
          '- اسم المفهوم: معامل التناسب',
          '- التعريف: العدد الثابت الذي نضرب فيه.',
          'C. القواعد والخصائص والعلاقات:',
          '- اسم القاعدة: قاعدة الضرب',
          '- نص القاعدة: 4 × 5 = 20',
          'G. الأخطاء الشائعة وتصحيحها:',
          '- الخطأ: جمع العدد بدلاً من الضرب.',
          '- التصحيح: نستعمل الضرب أو القسمة.',
          'I. المفاهيم والمهارات القابلة للتقويم:',
          '- حساب معامل التناسب',
          'J. الأجوبة المرجعية المختصرة:',
          '- معامل التناسب: العدد الثابت.',
        ].join('\n'),
      },
      db,
    );

    const gen = await generateQuestionBankForLesson({
      lessonId: lesson.id,
      language: 'ar',
      targetCount: 8,
      db,
    });
    expect(gen.bank?.approvalStatus).toBe('draft');
    expect(gen.skills).toHaveLength(1);
    expect(gen.questions.length).toBeGreaterThanOrEqual(3);

    // Parent edits a concept and a question, removes one question, then approves the bank
    const firstConcept = gen.concepts[0]!;
    await updateLessonConcept(firstConcept.id, { label: 'معامل التناسب الثابت' }, db);

    const firstQ = gen.questions[0]!;
    await updateQuizQuestion(firstQ.id, { difficulty: 'hard' }, db);

    if (gen.questions.length >= 2) {
      await deactivateQuizQuestion(gen.questions[gen.questions.length - 1]!.id, db);
    }

    const approvedBank = await approveQuizBank(gen.bank!.id, db);
    expect(approvedBank.approvalStatus).toBe('approved');

    const ov = await getLessonQuizOverview(child.id, lesson.id, db);
    expect(ov.skills).toHaveLength(1);
    expect(ov.activeBank?.approvalStatus).toBe('approved');
    expect(ov.questions.some((q) => q.difficulty === 'hard')).toBe(true);

    // Child completes a quiz attempt
    const session = await startQuizSession({ childId: child.id, lessonId: lesson.id, language: 'ar', db });
    const rawAnswers: Record<string, string> = {};
    session.questions.forEach((q, idx) => {
      rawAnswers[q.id] = idx === 0 ? q.correctAnswer : 'إجابة تحتاج مراجعة';
    });
    const finalized = await finalizeQuizAttempt({
      attemptId: session.attempt.id,
      rawAnswers,
      elapsedSeconds: 120,
      db,
    });

    // If any answer needs manual review, parent can mark it partial (50%)
    const pendingAns = finalized.answers.find((a) => a.needsManualReview);
    if (pendingAns) {
      const updated = await applyManualGrade({ answerId: pendingAns.id, grade: 'partial', db });
      const patched = updated.answers.find((a) => a.id === pendingAns.id);
      expect(patched?.correctness).toBe('partial');
      expect(patched?.partialScore).toBe(0.5);
    }

    // Export v3 backup and restore into a brand new DB
    const payload = await exportFullBackup(db);
    const json = serializeBackup(payload);
    const validated = validateBackupJson(json);
    expect(validated.valid).toBe(true);
    expect(validated.payload?.data.quiz?.lessonSkills).toHaveLength(1);

    const targetDb = createTestDb();
    await importBackup(validated.payload!, 'replace', targetDb);
    const restoredSkills = await targetDb.lessonSkills.toArray();
    expect(restoredSkills).toHaveLength(1);

    // Editing lesson content preserves old attempt history
    await updateLesson(lesson.id, { content: 'A. معلومات الدرس:\n- العنوان: التناسبية الجديدة\nB. المفاهيم الأساسية:\n- مفهوم: النسبة المئوية هي كسر مقامه 100.' }, db);
    const ovAfter = await getLessonQuizOverview(child.id, lesson.id, db);
    expect(ovAfter.latestVersion?.versionNumber).toBe(2);
    expect(ovAfter.contentChangedSinceBank).toBe(true);
    expect(ovAfter.attempts).toHaveLength(1);

    db.close();
    targetDb.close();
  });
});
