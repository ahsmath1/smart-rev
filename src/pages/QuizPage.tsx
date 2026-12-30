import { useEffect, useMemo, useRef, useState } from 'react';
import type { Lesson } from '../shared/types/domain';
import type {
  MasteryStatus,
  QuizQuestion,
  QuizQuestionType,
} from '../shared/types/quiz';
import { EmptyState } from '../shared/ui/Components';
import {
  IconAlertCircle,
  IconArrowLeft,
  IconCheck,
  IconEye,
  IconEyeOff,
  IconPlay,
  IconRefresh,
} from '../shared/ui/Icons';
import {
  applyManualGrade,
  applyQuizOutcomeToSpacedRepetition,
  finalizeQuizAttempt,
  startQuizSession,
  type CompletedQuizSummary,
  type StartQuizSessionResult,
} from '../modules/quiz';
import { useApp } from '../app/AppContext';

export function QuizPage() {
  const {
    t,
    settings,
    language,
    activeChild,
    lessons,
    activeQuizLessonId,
    refreshData,
    navigate,
    showToast,
  } = useApp();

  const exitRoute = settings.activeSpace === 'child' ? 'child-home' : 'dashboard';
  const lesson: Lesson | null = useMemo(
    () => lessons.find((l) => l.id === activeQuizLessonId) ?? null,
    [activeQuizLessonId, lessons],
  );

  const [session, setSession] = useState<StartQuizSessionResult | null>(null);
  const [summary, setSummary] = useState<CompletedQuizSummary | null>(null);
  const [currentIndex, setCurrentIndex] = useState(0);
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [peekLesson, setPeekLesson] = useState(false);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [errorText, setErrorText] = useState<string | null>(null);
  const [appliedSR, setAppliedSR] = useState(false);
  const startedAtRef = useRef<number>(Date.now());

  const initQuiz = async () => {
    if (!activeChild || !lesson) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setErrorText(null);
    setSummary(null);
    setAnswers({});
    setCurrentIndex(0);
    setPeekLesson(false);
    setAppliedSR(false);
    try {
      const started = await startQuizSession({
        childId: activeChild.id,
        lessonId: lesson.id,
        language,
      });
      startedAtRef.current = Date.now();
      setSession(started);
    } catch (err) {
      const code = err instanceof Error ? err.message : '';
      if (code === 'NO_LESSON_NOTES') setErrorText(t('quizNoNotesWarning'));
      else if (code === 'INSUFFICIENT_LESSON_CONTENT') setErrorText(t('quizInsufficientContent'));
      else setErrorText(t('errGeneric'));
      setSession(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void initQuiz();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [activeChild?.id, lesson?.id]);

  const typeLabel = (type: QuizQuestionType): string => {
    switch (type) {
      case 'multiple_choice':
        return t('quizTypeMultipleChoice');
      case 'true_false':
        return t('quizTypeTrueFalse');
      case 'short_answer':
        return t('quizTypeShortAnswer');
      case 'fill_blank':
        return t('quizTypeFillBlank');
      case 'math_problem':
        return t('quizTypeMathProblem');
      case 'explanation':
        return t('quizTypeExplanation');
      case 'application':
        return t('quizTypeApplication');
      case 'concept_link':
        return t('quizTypeConceptLink');
      case 'definition_recall':
        return t('quizTypeDefinitionRecall');
      case 'concept_understanding':
        return t('quizTypeConceptUnderstanding');
      case 'direct_application':
        return t('quizTypeDirectApplication');
      case 'comparison':
        return t('quizTypeComparison');
      case 'error_detection':
        return t('quizTypeErrorDetection');
      case 'error_correction':
      default:
        return t('quizTypeErrorCorrection');
    }
  };

  const feedbackLabel = (key: string): string => {
    switch (key) {
      case 'exact_match':
        return t('quizFeedbackExact');
      case 'equivalent_match':
        return t('quizFeedbackEquivalent');
      case 'minor_typo_accepted':
        return t('quizFeedbackTypo');
      case 'partial_match':
        return t('quizFeedbackPartial');
      case 'incomplete_answer':
        return t('quizFeedbackIncomplete');
      case 'justification_required':
        return t('quizFeedbackJustificationNeeded');
      case 'wrong_answer':
        return t('quizFeedbackWrong');
      case 'unanswered':
        return t('quizFeedbackUnanswered');
      case 'needs_manual_review':
        return t('quizFeedbackManualNeeded');
      default:
        return '';
    }
  };

  const statusBadgeClass = (status: MasteryStatus): string => {
    switch (status) {
      case 'mastered':
        return 'badge-easy';
      case 'consolidating':
        return 'badge-hard';
      case 'needs_review':
        return 'badge-forgot';
      default:
        return '';
    }
  };

  const statusText = (status: MasteryStatus): string => {
    switch (status) {
      case 'mastered':
        return `✓ ${t('quizMasteryMastered')}`;
      case 'consolidating':
        return `◐ ${t('quizMasteryConsolidating')}`;
      case 'needs_review':
        return `! ${t('quizMasteryNeedsReview')}`;
      default:
        return `? ${t('quizMasteryInsufficient')}`;
    }
  };

  if (loading) {
    return (
      <div className="session-shell">
        <div className="session-card" style={{ alignItems: 'center' }}>
          <p className="text-secondary">{t('loading')}</p>
        </div>
      </div>
    );
  }

  if (!lesson || !activeChild || errorText) {
    return (
      <div className="session-shell">
        <EmptyState
          icon={<IconAlertCircle size={26} />}
          title={t('quizTestYourselfBtn')}
          description={errorText ?? t('quizNoNotesWarning')}
          action={
            <button type="button" className="btn btn-primary" onClick={() => navigate(exitRoute)}>
              {t('back')}
            </button>
          }
        />
      </div>
    );
  }

  // RESULTS DASHBOARD
  if (summary) {
    const masteredLabels = summary.masteryRecords
      .filter((m) => m.status === 'mastered')
      .map((m) => m.conceptLabelSnapshot);
    const weakLabels = summary.masteryRecords
      .filter((m) => m.status === 'needs_review' || m.status === 'consolidating')
      .map((m) => m.conceptLabelSnapshot);

    const summaryMessage =
      masteredLabels.length > 0 && weakLabels.length > 0
        ? t('quizSummaryMixed', {
            mastered: masteredLabels.join(', '),
            weak: weakLabels.join(', '),
          })
        : masteredLabels.length > 0
          ? t('quizSummaryMasteredOnly', { mastered: masteredLabels.join(', ') })
          : weakLabels.length > 0
            ? t('quizSummaryWeak', { weak: weakLabels.join(', ') })
            : '';

    const questionMap = new Map(summary.questions.map((q) => [q.id, q]));
    const conceptMap = new Map(summary.concepts.map((c) => [c.id, c]));
    const reviewItems = summary.answers.filter((a) => a.correctness !== 'correct');

    const handleManualGrade = async (
      answerId: string,
      grade: 'correct' | 'partial' | 'incorrect',
    ) => {
      try {
        const updated = await applyManualGrade({ answerId, grade });
        setSummary(updated);
      } catch {
        showToast(t('errGeneric'), 'error');
      }
    };

    const handleApplySR = async () => {
      setSubmitting(true);
      try {
        const ok = await applyQuizOutcomeToSpacedRepetition(summary.attempt.id);
        if (ok) {
          setAppliedSR(true);
          await refreshData();
          showToast(t('quizAppliedSRBadge'), 'success');
        }
      } catch {
        showToast(t('errGeneric'), 'error');
      } finally {
        setSubmitting(false);
      }
    };

    const nextStepText =
      summary.recommendation.reasonCode === 'incomplete_or_ungraded'
        ? t('quizNextStepPending')
        : summary.recommendation.reasonCode === 'all_mastered_advance'
          ? t('quizNextStepAdvance')
          : summary.recommendation.reasonCode === 'clear_failure_reset'
            ? t('quizNextStepReview')
            : t('quizNextStepConsolidate');

    return (
      <div className="session-shell">
        <div className="row-between">
          <h1 className="page-title">{t('quizResultsTitle')}</h1>
          <span className="badge badge-primary">
            {t('quizVersionBadge', { version: summary.attempt.contentVersionNumber })}
          </span>
        </div>

        {/* Overall Score Card */}
        <div className="card card-highlight stack">
          <div className="grid grid-4" style={{ gap: '0.6rem' }}>
            <div className="kpi-card">
              <span className="kpi-label">{t('quizScoreLabel')}</span>
              <span className="kpi-value tabular-nums">
                {summary.attempt.scorePercent !== null ? `${summary.attempt.scorePercent}%` : '—'}
              </span>
            </div>
            <div className="kpi-card">
              <span className="kpi-label">{t('quizCorrectLabel')}</span>
              <span className="kpi-value tabular-nums" style={{ color: 'var(--color-easy)' }}>
                {summary.attempt.correctCount}
              </span>
            </div>
            <div className="kpi-card">
              <span className="kpi-label">{t('quizIncorrectLabel')}</span>
              <span className="kpi-value tabular-nums" style={{ color: 'var(--color-forgot)' }}>
                {summary.attempt.incorrectCount + summary.attempt.unansweredCount}
              </span>
            </div>
            <div className="kpi-card">
              <span className="kpi-label">{t('quizTimeLabel')}</span>
              <span className="kpi-value tabular-nums">
                {Math.max(1, Math.round(summary.attempt.elapsedSeconds / 60))} {t('minutesShort')}
              </span>
            </div>
          </div>

          {summary.attempt.pendingReviewCount > 0 && (
            <div className="card card-warning row-nowrap" style={{ gap: '8px', padding: '0.75rem' }}>
              <IconAlertCircle size={18} />
              <span>
                {t('quizPendingLabel')}: {summary.attempt.pendingReviewCount} — {t('quizNextStepPending')}
              </span>
            </div>
          )}

          {summaryMessage && (
            <p style={{ fontWeight: 600, fontSize: '0.96rem', color: 'var(--color-text)' }}>
              {summaryMessage}
            </p>
          )}
        </div>

        {/* Mastery per concept */}
        <div className="card stack">
          <h2 className="section-title">{t('quizMasteryTitle')}</h2>
          <div className="stack-sm">
            {summary.masteryRecords.map((m) => (
              <div key={m.id} className="item-card" style={{ padding: '0.85rem' }}>
                <div className="row-between">
                  <span style={{ fontWeight: 650 }}>{m.conceptLabelSnapshot}</span>
                  <span className={`badge ${statusBadgeClass(m.status)}`}>
                    {statusText(m.status)}
                  </span>
                </div>
                <div className="item-meta tabular-nums">
                  <span>
                    {m.successRate !== null ? `${m.successRate}%` : '—'}
                  </span>
                  <span>·</span>
                  <span>
                    {m.correctCount}/{m.answeredCount}
                  </span>
                </div>
                {m.successRate !== null && (
                  <div className="progress-track">
                    <div
                      className={
                        m.status === 'mastered'
                          ? 'progress-fill-easy'
                          : m.status === 'consolidating'
                            ? 'progress-fill-hard'
                            : 'progress-fill-forgot'
                      }
                      style={{ width: `${m.successRate}%` }}
                    />
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>

        {/* Mistakes & Manual Review */}
        <div className="card stack">
          <h2 className="section-title">{t('quizMistakesTitle')}</h2>
          {reviewItems.length === 0 ? (
            <p className="text-secondary">{t('quizNoMistakes')}</p>
          ) : (
            <div className="stack">
              {reviewItems.map((ans) => {
                const q = questionMap.get(ans.questionId);
                const c = conceptMap.get(ans.conceptId);
                if (!q) return null;
                return (
                  <div key={ans.id} className="item-card">
                    <div className="row-between">
                      <span className="badge">{c?.label ?? typeLabel(q.type)}</span>
                      <span
                        className={`badge ${
                          ans.correctness === 'pending_manual_review'
                            ? 'badge-hard'
                            : 'badge-forgot'
                        }`}
                      >
                        {ans.correctness === 'pending_manual_review'
                          ? t('quizManualReviewTag')
                          : feedbackLabel(ans.feedbackNote)}
                      </span>
                    </div>

                    <div className="item-title" style={{ whiteSpace: 'pre-wrap' }}>
                      {q.prompt}
                    </div>

                    <div className="stack-sm" style={{ fontSize: '0.88rem' }}>
                      <div>
                        <strong>{t('quizYourAnswer')}:</strong>{' '}
                        {ans.childAnswer || <em>{t('quizUnansweredLabel')}</em>}
                      </div>
                      <div>
                        <strong>{t('quizCorrectAnswerLabel')}:</strong>{' '}
                        {q.type === 'true_false'
                          ? q.correctAnswer === 'true'
                            ? t('quizTrueLabel')
                            : t('quizFalseLabel')
                          : q.correctAnswer}
                      </div>
                      <div className="text-secondary">
                        <strong>{t('quizExplanationLabel')}:</strong> {q.explanation}
                      </div>
                    </div>

                    {ans.needsManualReview && (
                      <div className="row">
                        <button
                          type="button"
                          className="btn btn-easy btn-sm"
                          onClick={() => void handleManualGrade(ans.id, 'correct')}
                        >
                          <IconCheck size={14} />
                          {t('quizMarkCorrectBtn')}
                        </button>
                        <button
                          type="button"
                          className="btn btn-hard btn-sm"
                          onClick={() => void handleManualGrade(ans.id, 'partial')}
                        >
                          {t('quizMarkPartialBtn')}
                        </button>
                        <button
                          type="button"
                          className="btn btn-forgot btn-sm"
                          onClick={() => void handleManualGrade(ans.id, 'incorrect')}
                        >
                          {t('quizMarkIncorrectBtn')}
                        </button>
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Next step & SR integration */}
        <div className="card stack">
          <h2 className="section-title">{t('quizNextStepTitle')}</h2>
          <p className="text-secondary">{nextStepText}</p>
          <div className="row">
            {summary.recommendation.shouldUpdateSchedule && !appliedSR && (
              <button
                type="button"
                className="btn btn-primary"
                disabled={submitting}
                onClick={() => void handleApplySR()}
              >
                <IconCheck size={16} />
                {t('quizApplySRBtn')}
              </button>
            )}
            {appliedSR && (
              <span className="badge badge-easy">
                <IconCheck size={14} />
                {t('quizAppliedSRBadge')}
              </span>
            )}
            {weakLabels.length > 0 && (
              <button type="button" className="btn btn-secondary" onClick={() => void initQuiz()}>
                <IconRefresh size={16} />
                {t('quizRetryWeakBtn')}
              </button>
            )}
            <button type="button" className="btn btn-ghost" onClick={() => navigate(exitRoute)}>
              {t('sessionBackToSpace')}
            </button>
          </div>
        </div>
      </div>
    );
  }

  // INTERACTIVE QUIZ RUNNER
  if (!session || session.questions.length === 0) return null;
  const total = session.questions.length;
  const currentQ: QuizQuestion = session.questions[currentIndex]!;
  const currentVal = answers[currentQ.id] ?? '';
  const progressPct = Math.round(((currentIndex + 1) / total) * 100);
  const currentConcept = session.concepts.find((c) => c.id === currentQ.conceptId);

  const handleSetAnswer = (val: string) => {
    setAnswers((prev) => ({ ...prev, [currentQ.id]: val }));
  };

  const handleSubmit = async () => {
    setSubmitting(true);
    try {
      const elapsedSeconds = Math.round((Date.now() - startedAtRef.current) / 1000);
      const result = await finalizeQuizAttempt({
        attemptId: session.attempt.id,
        rawAnswers: answers,
        elapsedSeconds,
      });
      setSummary(result);
    } catch {
      showToast(t('errGeneric'), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="session-shell">
      <div className="row-between">
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => navigate(exitRoute)}>
          <IconArrowLeft size={16} />
          {t('back')}
        </button>
        <div className="row" style={{ gap: '6px' }}>
          {session.isTargetedReview && (
            <span className="badge badge-hard">{t('quizTargetedReviewBadge')}</span>
          )}
          <span className="badge badge-primary tabular-nums">
            {t('quizQuestionProgress', { current: currentIndex + 1, total })}
          </span>
        </div>
      </div>

      <div className="progress-track">
        <div className="progress-fill" style={{ width: `${progressPct}%` }} />
      </div>

      <div className="session-card">
        <div className="row">
          <span className="badge">{typeLabel(currentQ.type)}</span>
          {currentConcept && <span className="badge badge-info">{currentConcept.label}</span>}
        </div>

        <h1 className="session-lesson-title" style={{ whiteSpace: 'pre-wrap', fontSize: '1.28rem' }}>
          {currentQ.prompt}
        </h1>

        {/* Answer Input by Question Type */}
        {currentQ.type === 'multiple_choice' && currentQ.options ? (
          <div className="stack-sm">
            {currentQ.options.map((opt, idx) => {
              const selected = currentVal === opt;
              return (
                <button
                  key={`${idx}-${opt}`}
                  type="button"
                  className={`btn ${selected ? 'btn-primary' : 'btn-secondary'}`}
                  style={{ justifyContent: 'flex-start', textAlign: 'start', whiteSpace: 'normal' }}
                  onClick={() => handleSetAnswer(opt)}
                >
                  {opt}
                </button>
              );
            })}
          </div>
        ) : currentQ.type === 'true_false' || currentQ.type === 'error_detection' ? (
          <div className="grid grid-2">
            <button
              type="button"
              className={`btn btn-lg ${currentVal === 'true' ? 'btn-easy' : 'btn-secondary'}`}
              onClick={() => handleSetAnswer('true')}
            >
              {t('quizTrueLabel')}
            </button>
            <button
              type="button"
              className={`btn btn-lg ${currentVal === 'false' ? 'btn-forgot' : 'btn-secondary'}`}
              onClick={() => handleSetAnswer('false')}
            >
              {t('quizFalseLabel')}
            </button>
          </div>
        ) : (
          <div className="field">
            <textarea
              className="textarea"
              placeholder={t('quizAnswerPlaceholder')}
              value={currentVal}
              onChange={(e) => handleSetAnswer(e.target.value)}
              style={{
                minHeight:
                  currentQ.type === 'explanation' ||
                  currentQ.type === 'application' ||
                  currentQ.type === 'concept_link'
                    ? '120px'
                    : '76px',
              }}
            />
          </div>
        )}

        {/* Optional hidden-by-default lesson notes (active recall preserved!) */}
        <div>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            onClick={() => setPeekLesson((v) => !v)}
          >
            {peekLesson ? <IconEyeOff size={15} /> : <IconEye size={15} />}
            {peekLesson ? t('quizHideLessonBtn') : t('quizPeekLessonBtn')}
          </button>
          {peekLesson && (
            <div className="notes-panel" style={{ marginTop: '0.5rem' }}>
              {lesson.content}
            </div>
          )}
        </div>

        <hr className="divider" />

        <div className="row-between">
          <button
            type="button"
            className="btn btn-secondary"
            disabled={currentIndex === 0}
            onClick={() => {
              setPeekLesson(false);
              setCurrentIndex((i) => Math.max(0, i - 1));
            }}
          >
            {t('quizPrevBtn')}
          </button>

          {currentIndex < total - 1 ? (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => {
                setPeekLesson(false);
                setCurrentIndex((i) => Math.min(total - 1, i + 1));
              }}
            >
              {t('quizNextBtn')}
            </button>
          ) : (
            <button
              type="button"
              className="btn btn-primary"
              disabled={submitting}
              onClick={() => void handleSubmit()}
            >
              <IconPlay size={15} />
              {t('quizSubmitBtn')}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
