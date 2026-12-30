import { useApp } from '../app/AppContext';
import { formatDisplayDate, formatNumber } from '../shared/utils/date';
import { BudgetBar } from '../shared/ui/Components';
import { IconAlertCircle, IconClock, IconPlay, IconSettings } from '../shared/ui/Icons';
import { getIntervalDaysAt, getOverdueDays } from '../modules/revision-engine';

export function DailyPlannerPage() {
  const { t, language, today, activeChild, subjects, dailyPlan, navigate } = useApp();

  if (!activeChild) return null;
  const subjectMap = new Map(subjects.map((s) => [s.id, s]));

  return (
    <div className="stack-lg">
      <div className="page-header">
        <div>
          <h1 className="page-title">{t('plannerTitle')}</h1>
          <p className="page-subtitle">{t('plannerSubtitle')}</p>
        </div>
        <div className="row">
          <button type="button" className="btn btn-secondary" onClick={() => navigate('settings')}>
            <IconSettings size={16} />
            {t('navSettings')}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={dailyPlan.selected.length === 0}
            onClick={() => navigate('session')}
          >
            <IconPlay size={16} />
            {t('plannerStartBtn')}
          </button>
        </div>
      </div>

      <div className="card stack-sm">
        <div className="row-between">
          <span className="section-title">
            {t('kpiBudgetToday')}: {formatNumber(dailyPlan.dailyBudgetMinutes, language)} {t('minutesShort')}
          </span>
          <span className="badge badge-primary">{formatDisplayDate(today, language)}</span>
        </div>
        <BudgetBar
          dailyBudget={dailyPlan.dailyBudgetMinutes}
          spent={dailyPlan.spentTodayMinutes}
          planned={dailyPlan.plannedMinutes}
        />
        <p className="text-secondary tabular-nums">
          {t('plannerBudgetSummary', {
            spent: dailyPlan.spentTodayMinutes,
            planned: dailyPlan.plannedMinutes,
            remaining: dailyPlan.remainingMinutesAfterPlan,
          })}
        </p>
        <p className="text-muted">{t('plannerPriorityHint')}</p>
      </div>

      {/* Selected */}
      <section className="stack">
        <div className="row-between">
          <h2 className="section-title">{t('plannerSelectedTitle')}</h2>
          <span className="badge badge-primary tabular-nums">{dailyPlan.selected.length}</span>
        </div>

        {dailyPlan.selected.length === 0 ? (
          <div className="card">
            <p className="text-secondary">{t('allCaughtUpDesc')}</p>
          </div>
        ) : (
          dailyPlan.selected.map((lesson, idx) => {
            const subj = subjectMap.get(lesson.subjectId);
            const overdue = getOverdueDays(lesson.nextReviewDate, today);
            const intervalDays = getIntervalDaysAt(lesson.intervalIndex, activeChild.revisionIntervals);
            return (
              <div key={lesson.id} className="item-card">
                <div className="row-between">
                  <div className="row-nowrap" style={{ gap: '0.75rem' }}>
                    <span className="badge badge-primary tabular-nums">{idx + 1}</span>
                    <span className="item-title">{lesson.title}</span>
                  </div>
                  <span className="badge tabular-nums">
                    <IconClock size={12} />
                    {lesson.durationMinutes} {t('minutesShort')}
                  </span>
                </div>
                <div className="item-meta">
                  {subj && (
                    <span className="row-nowrap" style={{ gap: '5px' }}>
                      <span className="subject-dot" style={{ backgroundColor: subj.color }} />
                      {subj.name}
                    </span>
                  )}
                  <span>
                    {t('lessonNextReviewLabel')}: {formatDisplayDate(lesson.nextReviewDate, language)}
                  </span>
                  <span className="badge">
                    {t('dayPrefix')}+{intervalDays}
                  </span>
                  {overdue > 0 ? (
                    <span className="badge badge-danger">{t('overdueDays', { days: overdue })}</span>
                  ) : (
                    <span className="badge badge-primary">{t('dueToday')}</span>
                  )}
                </div>
              </div>
            );
          })
        )}
      </section>

      {/* Deferred */}
      <section className="stack">
        <div className="row-between">
          <h2 className="section-title">{t('plannerDeferredTitle')}</h2>
          <span className="badge badge-hard tabular-nums">{dailyPlan.deferred.length}</span>
        </div>

        <p className="text-muted">{t('deferredPreservedHint')}</p>

        {dailyPlan.deferred.length === 0 ? (
          <div className="card">
            <p className="text-secondary">{t('plannerNoDeferred')}</p>
          </div>
        ) : (
          dailyPlan.deferred.map(({ lesson, reason, overdueDays }) => {
            const subj = subjectMap.get(lesson.subjectId);
            const isTooLong = reason === 'exceeds_total_budget';
            return (
              <div key={lesson.id} className={`item-card ${isTooLong ? 'card-warning' : ''}`}>
                <div className="row-between">
                  <span className="item-title">{lesson.title}</span>
                  <span className="badge badge-hard tabular-nums">
                    {lesson.durationMinutes} {t('minutesShort')}
                  </span>
                </div>
                <div className="item-meta">
                  {subj && (
                    <span className="row-nowrap" style={{ gap: '5px' }}>
                      <span className="subject-dot" style={{ backgroundColor: subj.color }} />
                      {subj.name}
                    </span>
                  )}
                  <span>
                    {t('plannerOriginalDue', {
                      date: formatDisplayDate(lesson.nextReviewDate, language),
                    })}
                  </span>
                  {overdueDays > 0 && (
                    <span className="badge badge-danger">{t('overdueDays', { days: overdueDays })}</span>
                  )}
                </div>
                <div className="row-nowrap" style={{ gap: '6px', fontSize: '0.84rem' }}>
                  <IconAlertCircle size={15} />
                  <span>{isTooLong ? t('plannerReasonTotal') : t('plannerReasonRemaining')}</span>
                </div>
                {isTooLong && <p className="text-muted">{t('plannerAdjustBudgetHint')}</p>}
              </div>
            );
          })
        )}
      </section>
    </div>
  );
}
