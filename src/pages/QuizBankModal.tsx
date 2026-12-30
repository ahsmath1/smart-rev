import { useCallback, useEffect, useState } from 'react';
import type { Lesson } from '../shared/types/domain';
import type {
  LessonConcept,
  MasteryStatus,
  QuizDifficulty,
  QuizLengthPreset,
  QuizQuestion,
  StructuredLessonMetadata,
} from '../shared/types/quiz';
import { formatDateTime } from '../shared/utils/date';
import { Modal } from '../shared/ui/Components';
import {
  IconAlertCircle,
  IconCheck,
  IconEdit,
  IconPlay,
  IconRefresh,
  IconX,
} from '../shared/ui/Icons';
import {
  approveQuizBank,
  deactivateQuizQuestion,
  generateQuestionBankForLesson,
  getLessonQuizOverview,
  loadQuizSettings,
  updateLessonConcept,
  updateQuizQuestion,
  type LessonQuizOverview,
} from '../modules/quiz';
import { useApp } from '../app/AppContext';

type BankTab = 'concepts' | 'questions' | 'history';

export function QuizBankModal({
  open,
  lesson,
  onClose,
}: {
  open: boolean;
  lesson: Lesson | null;
  onClose: () => void;
}) {
  const { t, language, activeChild, showToast, openQuizForLesson } = useApp();
  const [overview, setOverview] = useState<LessonQuizOverview | null>(null);
  const [tab, setTab] = useState<BankTab>('concepts');
  const [targetLen, setTargetLen] = useState<QuizLengthPreset>(5);
  const [busy, setBusy] = useState(false);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  // Inline concept editor
  const [editingConcept, setEditingConcept] = useState<LessonConcept | null>(null);
  const [cLabel, setCLabel] = useState('');
  const [cDef, setCDef] = useState('');

  // Inline question editor
  const [editingQuestion, setEditingQuestion] = useState<QuizQuestion | null>(null);
  const [qPrompt, setQPrompt] = useState('');
  const [qAnswer, setQAnswer] = useState('');
  const [qExplain, setQExplain] = useState('');
  const [qDiff, setQDiff] = useState<QuizDifficulty>('medium');

  const load = useCallback(async () => {
    if (!lesson || !activeChild) return;
    const [ov, settings] = await Promise.all([
      getLessonQuizOverview(activeChild.id, lesson.id),
      loadQuizSettings(),
    ]);
    setOverview(ov);
    setTargetLen(settings.defaultQuizLength);
  }, [activeChild, lesson]);

  useEffect(() => {
    if (open && lesson) {
      setStatusNotice(null);
      setEditingConcept(null);
      setEditingQuestion(null);
      setTab('concepts');
      void load();
    }
  }, [lesson, load, open]);

  if (!lesson || !activeChild) return null;

  const handleGenerate = async () => {
    setBusy(true);
    setStatusNotice(null);
    try {
      const res = await generateQuestionBankForLesson({
        lessonId: lesson.id,
        language,
        targetCount: targetLen,
      });
      if (res.status === 'insufficient_content') {
        setStatusNotice(t('quizInsufficientContent'));
      } else if (res.status === 'ai_fallback_local') {
        setStatusNotice(t('quizAIFallbackNotice'));
        showToast(t('toastSaved'), 'success');
        setTab('questions');
      } else {
        showToast(t('toastSaved'), 'success');
        setTab('questions');
      }
      await load();
    } catch {
      showToast(t('errGeneric'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleApproveBank = async () => {
    if (!overview?.activeBank) return;
    setBusy(true);
    try {
      await approveQuizBank(overview.activeBank.id);
      await load();
      showToast(t('quizBankApprovedBadge'), 'success');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveConcept = async () => {
    if (!editingConcept || !cLabel.trim()) return;
    setBusy(true);
    try {
      await updateLessonConcept(editingConcept.id, {
        label: cLabel,
        definition: cDef.trim() || undefined,
      });
      setEditingConcept(null);
      await load();
      showToast(t('toastSaved'), 'success');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveQuestion = async () => {
    if (!editingQuestion || !qPrompt.trim() || !qAnswer.trim()) return;
    setBusy(true);
    try {
      await updateQuizQuestion(editingQuestion.id, {
        prompt: qPrompt,
        correctAnswer: qAnswer,
        explanation: qExplain,
        difficulty: qDiff,
      });
      setEditingQuestion(null);
      await load();
      showToast(t('toastSaved'), 'success');
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteQuestion = async (id: string) => {
    setBusy(true);
    try {
      await deactivateQuizQuestion(id);
      await load();
      showToast(t('toastSaved'), 'success');
    } finally {
      setBusy(false);
    }
  };

  const masteryBadge = (status: MasteryStatus) => {
    switch (status) {
      case 'mastered':
        return <span className="badge badge-easy">✓ {t('quizMasteryMastered')}</span>;
      case 'consolidating':
        return <span className="badge badge-hard">◐ {t('quizMasteryConsolidating')}</span>;
      case 'needs_review':
        return <span className="badge badge-forgot">! {t('quizMasteryNeedsReview')}</span>;
      default:
        return <span className="badge">? {t('quizMasteryInsufficient')}</span>;
    }
  };

  const warningText = (code: StructuredLessonMetadata['warnings'][number]) => {
    switch (code) {
      case 'too_short':
        return t('quizWarningTooShort');
      case 'missing_definitions':
        return t('quizWarningMissingDefs');
      case 'missing_reference_answers':
        return t('quizWarningMissingRefAnswers');
      case 'missing_examples':
        return t('quizWarningMissingExamples');
      case 'ambiguous_content':
      default:
        return t('quizWarningAmbiguous');
    }
  };

  const masteryMap = new Map((overview?.mastery ?? []).map((m) => [m.conceptId, m]));
  const conceptMap = new Map((overview?.concepts ?? []).map((c) => [c.id, c]));
  const parsedMeta = overview?.activeBank?.parsedMeta ?? overview?.latestVersion?.structuredMeta;

  return (
    <Modal
      open={open}
      title={`${t('quizBankTitle')} — ${lesson.title}`}
      onClose={onClose}
      closeLabel={t('close')}
    >
      <div className="stack">
        {!lesson.content.trim() ? (
          <div className="card card-warning row-nowrap" style={{ gap: '8px' }}>
            <IconAlertCircle size={18} />
            <span>{t('quizNoNotesWarning')}</span>
          </div>
        ) : (
          <>
            {overview?.contentChangedSinceBank && (
              <div className="card card-warning row-nowrap" style={{ gap: '8px' }}>
                <IconAlertCircle size={18} />
                <span>{t('quizContentChangedNotice')}</span>
              </div>
            )}

            {/* Status badges & structural analysis summary */}
            {overview?.activeBank && overview.latestVersion && (
              <div className="stack-sm">
                <div className="row" style={{ gap: '6px' }}>
                  <span className="badge badge-primary">
                    {t('quizVersionBadge', { version: overview.latestVersion.versionNumber })}
                  </span>
                  <span
                    className={`badge ${
                      overview.activeBank.approvalStatus === 'approved'
                        ? 'badge-easy'
                        : 'badge-hard'
                    }`}
                  >
                    {overview.activeBank.approvalStatus === 'approved'
                      ? `✓ ${t('quizBankApprovedBadge')}`
                      : `◐ ${t('quizBankDraftBadge')}`}
                  </span>
                  <span className="badge tabular-nums">
                    {t('quizConceptsCount', { count: overview.concepts.length })}
                  </span>
                  {overview.skills.length > 0 && (
                    <span className="badge tabular-nums">
                      {t('quizSkillsCount', { count: overview.skills.length })}
                    </span>
                  )}
                  <span className="badge tabular-nums">
                    {t('quizQuestionsCount', { count: overview.questions.length })}
                  </span>
                </div>

                {parsedMeta && (
                  <div className="card card-subtle stack-sm" style={{ padding: '0.75rem' }}>
                    <div className="row" style={{ gap: '6px', fontSize: '0.82rem' }}>
                      <strong>
                        {parsedMeta.isStructured
                          ? t('quizStructuredDetected')
                          : t('quizUnstructuredDetected')}
                      </strong>
                      {parsedMeta.detectedSections.length > 0 && (
                        <span className="badge badge-info">
                          {t('quizDetectedSectionsLabel', {
                            sections: parsedMeta.detectedSections.join(', '),
                          })}
                        </span>
                      )}
                    </div>
                    {parsedMeta.warnings.length > 0 && (
                      <ul
                        style={{
                          margin: 0,
                          paddingInlineStart: '1.2rem',
                          fontSize: '0.8rem',
                          color: 'var(--color-hard)',
                        }}
                      >
                        {parsedMeta.warnings.map((w) => (
                          <li key={w}>{warningText(w)}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                )}
              </div>
            )}

            {/* Length selector & Generate / Approve / Launch actions */}
            <div className="field">
              <span className="field-label">{t('quizSettingsDefaultLen')}</span>
              <div className="row">
                {([5, 8, 12] as const).map((len) => (
                  <button
                    key={len}
                    type="button"
                    className={`btn btn-sm ${targetLen === len ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => setTargetLen(len)}
                  >
                    {len === 5
                      ? t('quizLengthShort')
                      : len === 8
                        ? t('quizLengthMedium')
                        : t('quizLengthFull')}
                  </button>
                ))}
              </div>
            </div>

            {statusNotice && <p className="text-danger">{statusNotice}</p>}

            <div className="row">
              <button
                type="button"
                className="btn btn-secondary btn-sm"
                disabled={busy}
                onClick={() => void handleGenerate()}
              >
                <IconRefresh size={15} />
                {overview?.activeBank ? t('quizRegenerateBtn') : t('quizAnalyzeAndPrepareBtn')}
              </button>

              {overview?.activeBank && overview.activeBank.approvalStatus !== 'approved' && (
                <button
                  type="button"
                  className="btn btn-easy btn-sm"
                  disabled={busy}
                  onClick={() => void handleApproveBank()}
                >
                  <IconCheck size={15} />
                  {t('quizApproveBankBtn')}
                </button>
              )}

              {overview?.activeBank &&
                overview.questions.length > 0 &&
                !overview.contentChangedSinceBank && (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => {
                      onClose();
                      openQuizForLesson(lesson.id);
                    }}
                  >
                    <IconPlay size={14} />
                    {t('quizTestYourselfBtn')}
                  </button>
                )}
            </div>

            {/* Tabs: Concepts & Skills / Questions Review / Attempts History */}
            {overview && (
              <>
                <div className="tabs" role="tablist">
                  <button
                    type="button"
                    role="tab"
                    aria-selected={tab === 'concepts'}
                    className={`tab-btn ${tab === 'concepts' ? 'active' : ''}`}
                    onClick={() => setTab('concepts')}
                  >
                    {t('quizTabConcepts')} ({overview.concepts.length})
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={tab === 'questions'}
                    className={`tab-btn ${tab === 'questions' ? 'active' : ''}`}
                    onClick={() => setTab('questions')}
                  >
                    {t('quizTabQuestions')} ({overview.questions.length})
                  </button>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={tab === 'history'}
                    className={`tab-btn ${tab === 'history' ? 'active' : ''}`}
                    onClick={() => setTab('history')}
                  >
                    {t('quizTabHistory')} ({overview.attempts.length})
                  </button>
                </div>

                {tab === 'concepts' && (
                  <div className="stack-sm">
                    {overview.concepts.map((c) => {
                      const m = masteryMap.get(c.id);
                      const isEditing = editingConcept?.id === c.id;
                      return (
                        <div key={c.id} className="item-card" style={{ padding: '0.75rem' }}>
                          {isEditing ? (
                            <div className="stack-sm">
                              <input
                                className="input"
                                value={cLabel}
                                onChange={(e) => setCLabel(e.target.value)}
                              />
                              <textarea
                                className="textarea"
                                style={{ minHeight: '60px' }}
                                value={cDef}
                                onChange={(e) => setCDef(e.target.value)}
                              />
                              <div className="row">
                                <button
                                  type="button"
                                  className="btn btn-primary btn-sm"
                                  disabled={busy}
                                  onClick={() => void handleSaveConcept()}
                                >
                                  {t('save')}
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-sm"
                                  onClick={() => setEditingConcept(null)}
                                >
                                  {t('cancel')}
                                </button>
                              </div>
                            </div>
                          ) : (
                            <>
                              <div className="row-between">
                                <span style={{ fontWeight: 650, fontSize: '0.92rem' }}>
                                  {c.label}
                                </span>
                                {m
                                  ? masteryBadge(m.status)
                                  : <span className="badge">? {t('quizMasteryInsufficient')}</span>}
                              </div>
                              {c.definition && (
                                <p className="text-secondary" style={{ fontSize: '0.84rem' }}>
                                  {c.definition}
                                </p>
                              )}
                              <div className="row-between">
                                <span className="text-muted" style={{ fontSize: '0.78rem' }}>
                                  {c.kind}
                                  {m && m.successRate !== null
                                    ? ` · ${m.successRate}% (${m.correctCount}/${m.answeredCount})`
                                    : ''}
                                </span>
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-sm"
                                  onClick={() => {
                                    setEditingConcept(c);
                                    setCLabel(c.label);
                                    setCDef(c.definition ?? '');
                                  }}
                                >
                                  <IconEdit size={13} />
                                  {t('quizEditConceptBtn')}
                                </button>
                              </div>
                            </>
                          )}
                        </div>
                      );
                    })}

                    {overview.skills.length > 0 && (
                      <div className="card card-subtle stack-sm" style={{ padding: '0.75rem' }}>
                        <strong style={{ fontSize: '0.86rem' }}>
                          {t('quizSkillsCount', { count: overview.skills.length })}
                        </strong>
                        <div className="row">
                          {overview.skills.map((s) => (
                            <span key={s.id} className="badge badge-info">
                              {s.name}
                            </span>
                          ))}
                        </div>
                      </div>
                    )}
                  </div>
                )}

                {tab === 'questions' && (
                  <div className="stack-sm">
                    {overview.questions.map((q) => {
                      const isEditing = editingQuestion?.id === q.id;
                      const linkedConcept = conceptMap.get(q.conceptId);
                      return (
                        <div key={q.id} className="item-card" style={{ padding: '0.75rem' }}>
                          {isEditing ? (
                            <div className="stack-sm">
                              <textarea
                                className="textarea"
                                style={{ minHeight: '64px' }}
                                value={qPrompt}
                                onChange={(e) => setQPrompt(e.target.value)}
                              />
                              <input
                                className="input"
                                value={qAnswer}
                                onChange={(e) => setQAnswer(e.target.value)}
                                placeholder={t('quizCorrectAnswerLabel')}
                              />
                              <textarea
                                className="textarea"
                                style={{ minHeight: '56px' }}
                                value={qExplain}
                                onChange={(e) => setQExplain(e.target.value)}
                                placeholder={t('quizExplanationLabel')}
                              />
                              <select
                                className="select select-compact"
                                value={qDiff}
                                onChange={(e) => setQDiff(e.target.value as QuizDifficulty)}
                              >
                                <option value="easy">{t('quizDifficultyEasy')}</option>
                                <option value="medium">{t('quizDifficultyMedium')}</option>
                                <option value="hard">{t('quizDifficultyHard')}</option>
                              </select>
                              <div className="row">
                                <button
                                  type="button"
                                  className="btn btn-primary btn-sm"
                                  disabled={busy}
                                  onClick={() => void handleSaveQuestion()}
                                >
                                  {t('save')}
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-sm"
                                  onClick={() => setEditingQuestion(null)}
                                >
                                  {t('cancel')}
                                </button>
                              </div>
                            </div>
                          ) : (
                            <>
                              <div className="row-between">
                                <div className="row" style={{ gap: '4px' }}>
                                  {linkedConcept && (
                                    <span className="badge badge-info">{linkedConcept.label}</span>
                                  )}
                                  <span className="badge">
                                    {q.difficulty === 'easy'
                                      ? t('quizDifficultyEasy')
                                      : q.difficulty === 'hard'
                                        ? t('quizDifficultyHard')
                                        : t('quizDifficultyMedium')}
                                  </span>
                                </div>
                                <span className="badge">{q.type}</span>
                              </div>
                              <div style={{ fontWeight: 600, fontSize: '0.9rem', whiteSpace: 'pre-wrap' }}>
                                {q.prompt}
                              </div>
                              <div className="text-secondary" style={{ fontSize: '0.82rem' }}>
                                <strong>{t('quizCorrectAnswerLabel')}:</strong> {q.correctAnswer}
                              </div>
                              {q.sourceExcerpt && (
                                <div className="text-muted" style={{ fontSize: '0.76rem' }}>
                                  {t('quizSourceExcerptLabel')}: {q.sourceExcerpt}
                                </div>
                              )}
                              <div className="row">
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-sm"
                                  onClick={() => {
                                    setEditingQuestion(q);
                                    setQPrompt(q.prompt);
                                    setQAnswer(q.correctAnswer);
                                    setQExplain(q.explanation);
                                    setQDiff(q.difficulty);
                                  }}
                                >
                                  <IconEdit size={13} />
                                  {t('quizEditQuestionBtn')}
                                </button>
                                <button
                                  type="button"
                                  className="btn btn-ghost btn-sm"
                                  onClick={() => void handleDeleteQuestion(q.id)}
                                >
                                  <IconX size={13} />
                                  {t('quizDeleteQuestionBtn')}
                                </button>
                              </div>
                            </>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {tab === 'history' && (
                  <div className="stack-sm">
                    {overview.attempts.length === 0 ? (
                      <p className="text-muted">{t('quizNoAttemptsYet')}</p>
                    ) : (
                      overview.attempts.map((a) => (
                        <div key={a.id} className="item-card" style={{ padding: '0.75rem' }}>
                          <div className="row-between">
                            <span className="badge">
                              {t('quizVersionBadge', { version: a.contentVersionNumber })}
                            </span>
                            <span className="badge badge-primary tabular-nums">
                              {a.scorePercent !== null ? `${a.scorePercent}%` : t('quizPendingLabel')}
                            </span>
                          </div>
                          <div className="item-meta">
                            <span>{formatDateTime(a.startedAt, language)}</span>
                            <span>
                              ✓ {a.correctCount} · ✗ {a.incorrectCount}
                              {a.partialCount ? ` · ◐ ${a.partialCount}` : ''}
                            </span>
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                )}
              </>
            )}
          </>
        )}
      </div>
    </Modal>
  );
}
