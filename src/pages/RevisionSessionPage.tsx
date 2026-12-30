import { useEffect, useMemo, useRef, useState } from 'react';
import type { RevisionRating } from '../shared/types/domain';
import { formatDisplayDate, formatNumber } from '../shared/utils/date';
import {
  IconArrowLeft,
  IconCheck,
  IconClock,
  IconEye,
  IconEyeOff,
  IconPlay,
  IconRefresh,
} from '../shared/ui/Icons';
import { previewRevisionOutcomes, getOverdueDays } from '../modules/revision-engine';
import { recordRevisionEvaluation } from '../modules/revision-session';
import { useApp } from '../app/AppContext';

export function RevisionSessionPage() {
  const {
    t,
    language,
    today,
    settings,
    activeChild,
    subjects,
    dailyPlan,
    refreshData,
    navigate,
    showToast,
    mapDomainError,
    openQuizForLesson,
  } = useApp();

  // Freeze initial queue length so progress bar remains calm & honest
  const initialTotalRef = useRef<number>(dailyPlan.selected.length);
  const [reviewedInSession, setReviewedInSession] = useState(0);
  const [timeLoggedInSession, setTimeLoggedInSession] = useState(0);
  const [showNotes, setShowNotes] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [completed, setCompleted] = useState(false);

  // Optional gentle elapsed timer (unobtrusive)
  const [timerRunning, setTimerRunning] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);

  useEffect(() => {
    if (!timerRunning) return;
    const id = window.setInterval(() => setElapsedSec((s) => s + 1), 1000);
    return () => window.clearInterval(id);
  }, [timerRunning]);

  const currentLesson = dailyPlan.selected[0] ?? null;
  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);

  // Reset per-card states when moving to next lesson
  useEffect(() => {
    setShowNotes(false);
    setElapsedSec(0);
    setTimerRunning(false);
  }, [currentLesson?.id]);

  const exitRoute = settings.activeSpace === 'child' ? 'child-home' : 'dashboard';

  if (!activeChild) return null;

  if (completed || !currentLesson) {
    return (
      <div className="session-shell">
        <div className="session-card" style={{ alignItems: 'center', textAlign: 'center' }}>
          <div className="empty-state-icon" style={{ width: '64px', height: '64px' }}>
            <IconCheck size={32} />
          </div>
          <h1 className="page-title">{t('sessionCompleteTitle')}</h1>
          <p className="page-subtitle">{t('sessionCompleteSubtitle')}</p>

          <div className="grid grid-3" style={{ width: '100%' }}>
            <div className="kpi-card">
              <span className="kpi-label">{t('sessionReviewedCount')}</span>
              <span className="kpi-value tabular-nums">
                {formatNumber(reviewedInSession, language)}
              </span>
            </div>
            <div className="kpi-card">
              <span className="kpi-label">{t('sessionTimeSpent')}</span>
              <span className="kpi-value tabular-nums">
                {formatNumber(timeLoggedInSession, language)} {t('minutesShort')}
              </span>
            </div>
            <div className="kpi-card">
              <span className="kpi-label">{t('sessionStillDeferred')}</span>
              <span className="kpi-value tabular-nums">
                {formatNumber(dailyPlan.deferred.length, language)}
              </span>
            </div>
          </div>

          <button
            type="button"
            className="btn btn-primary btn-lg"
            onClick={() => navigate(exitRoute)}
          >
            {t('sessionBackToSpace')}
          </button>
        </div>
      </div>
    );
  }

  const subject = subjectMap.get(currentLesson.subjectId);
  const overdueDays = getOverdueDays(currentLesson.nextReviewDate, today);
  const previews = previewRevisionOutcomes(
    currentLesson.intervalIndex,
    today,
    activeChild.revisionIntervals,
  );
  const hasNotes = Boolean(currentLesson.description.trim() || currentLesson.content.trim());
  const totalForProgress = Math.max(initialTotalRef.current, reviewedInSession + dailyPlan.selected.length);
  const progressPct = Math.min(100, (reviewedInSession / Math.max(1, totalForProgress)) * 100);

  const formattedTimer = `${String(Math.floor(elapsedSec / 60)).padStart(2, '0')}:${String(elapsedSec % 60).padStart(2, '0')}`;

  const handleRate = async (rating: RevisionRating) => {
    if (submitting) return;
    setSubmitting(true);
    try {
      const { log } = await recordRevisionEvaluation({
        lessonId: currentLesson.id,
        rating,
        reviewDate: today,
      });
      setReviewedInSession((c) => c + 1);
      setTimeLoggedInSession((m) => m + log.durationMinutes);
      await refreshData();
      if (dailyPlan.selected.length <= 1) {
        setCompleted(true);
      }
    } catch (err) {
      showToast(mapDomainError(err), 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="session-shell">
      <div className="row-between">
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => navigate(exitRoute)}>
          <IconArrowLeft size={16} />
          {t('sessionQuit')}
        </button>
        <span className="badge badge-primary tabular-nums">
          {t('sessionProgress', {
            current: Math.min(reviewedInSession + 1, totalForProgress),
            total: totalForProgress,
          })}
        </span>
      </div>

      <div className="progress-track">
        <div className="progress-fill" style={{ width: `${progressPct}%` }} />
      </div>

      <div className="session-card">
        <div className="row-between">
          <div className="row">
            {subject && (
              <span className="badge">
                <span className="subject-dot" style={{ backgroundColor: subject.color }} />
                {subject.name}
              </span>
            )}
            <span className="badge tabular-nums">
              <IconClock size={12} />
              {currentLesson.durationMinutes} {t('minutesShort')}
            </span>
            {overdueDays > 0 ? (
              <span className="badge badge-danger">{t('overdueDays', { days: overdueDays })}</span>
            ) : (
              <span className="badge badge-primary">{t('dueToday')}</span>
            )}
          </div>

          <div className="row-nowrap" style={{ gap: '4px' }}>
            <span className="badge tabular-nums">{formattedTimer}</span>
            <button
              type="button"
              className="btn btn-ghost btn-sm"
              onClick={() => setTimerRunning((r) => !r)}
            >
              {timerRunning ? t('sessionTimerPause') : t('sessionTimerStart')}
            </button>
            {elapsedSec > 0 && (
              <button
                type="button"
                className="btn btn-ghost btn-icon"
                aria-label={t('sessionTimerReset')}
                onClick={() => {
                  setTimerRunning(false);
                  setElapsedSec(0);
                }}
              >
                <IconRefresh size={15} />
              </button>
            )}
          </div>
        </div>

        <h1 className="session-lesson-title">{currentLesson.title}</h1>

        <div className="recall-box stack-sm">
          <strong>{t('sessionRecallTitle')}</strong>
          <span>{t('sessionRecallPrompt')}</span>
        </div>

        <div className="row">
          {currentLesson.content.trim().length >= 12 && (
            <button
              type="button"
              className="btn btn-primary"
              onClick={() => openQuizForLesson(currentLesson.id)}
            >
              <IconPlay size={16} />
              {t('quizTestYourselfBtn')}
            </button>
          )}
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setShowNotes((v) => !v)}
          >
            {showNotes ? <IconEyeOff size={18} /> : <IconEye size={18} />}
            {showNotes ? t('sessionHideNotes') : t('sessionShowNotes')}
          </button>
        </div>

        <div>
          {showNotes && (
            <div className="notes-panel stack-sm" style={{ marginTop: '0.75rem' }}>
              {!hasNotes ? (
                <p className="text-muted">{t('sessionNoNotes')}</p>
              ) : (
                <>
                  {currentLesson.description.trim() && (
                    <div>
                      <div className="field-label">{t('sessionDescriptionLabel')}</div>
                      <p>{currentLesson.description}</p>
                    </div>
                  )}
                  {currentLesson.content.trim() && (
                    <div>
                      <div className="field-label">{t('sessionNotesLabel')}</div>
                      <p>{currentLesson.content}</p>
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </div>

        <hr className="divider" />

        <div className="stack">
          <h2 className="section-title" style={{ textAlign: 'center' }}>
            {t('sessionRateQuestion')}
          </h2>

          <div className="rating-grid">
            <button
              type="button"
              className="rating-btn btn-easy"
              disabled={submitting}
              onClick={() => void handleRate('easy')}
            >
              <span>{t('ratingEasy')}</span>
              <span className="rating-btn-sub">
                {t('ratingEasyHint')} · {t('dayPrefix')}+{previews.easy.intervalDays}
              </span>
              <span className="rating-btn-sub">
                {formatDisplayDate(previews.easy.nextReviewDate, language)}
              </span>
            </button>

            <button
              type="button"
              className="rating-btn btn-hard"
              disabled={submitting}
              onClick={() => void handleRate('hard')}
            >
              <span>{t('ratingHard')}</span>
              <span className="rating-btn-sub">{t('ratingHardHint')}</span>
              <span className="rating-btn-sub">
                {formatDisplayDate(previews.hard.nextReviewDate, language)}
              </span>
            </button>

            <button
              type="button"
              className="rating-btn btn-forgot"
              disabled={submitting}
              onClick={() => void handleRate('forgot')}
            >
              <span>{t('ratingForgot')}</span>
              <span className="rating-btn-sub">{t('ratingForgotHint')}</span>
              <span className="rating-btn-sub">
                {formatDisplayDate(previews.forgot.nextReviewDate, language)}
              </span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
