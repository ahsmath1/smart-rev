import { useApp } from '../app/AppContext';
import { formatDateTime, formatNumber } from '../shared/utils/date';
import { Avatar, BudgetBar, EmptyState } from '../shared/ui/Components';
import { IconCheck, IconClock, IconPlay } from '../shared/ui/Icons';
import { getOverdueDays } from '../modules/revision-engine';

export function ChildHomePage() {
  const { t, language, today, activeChild, subjects, dailyPlan, revisionLogs, navigate } = useApp();

  if (!activeChild) return null;
  const subjectMap = new Map(subjects.map((s) => [s.id, s]));
  const recentLogs = revisionLogs.slice(0, 5);

  return (
    <div className="stack-lg">
      <div className="card card-highlight stack">
        <div className="row" style={{ gap: '0.9rem' }}>
          <Avatar name={activeChild.name} color={activeChild.avatarColor} large />
          <div>
            <h1 className="page-title">{t('childWelcome', { name: activeChild.name })}</h1>
            <p className="page-subtitle">{t('childSubtitle')}</p>
          </div>
        </div>

        <div className="grid grid-3" style={{ gap: '0.75rem' }}>
          <div className="kpi-card">
            <span className="kpi-label">{t('childTodayCount')}</span>
            <span className="kpi-value tabular-nums">{formatNumber(dailyPlan.selected.length, language)}</span>
          </div>
          <div className="kpi-card">
            <span className="kpi-label">{t('childEstimatedTime')}</span>
            <span className="kpi-value tabular-nums">
              {formatNumber(dailyPlan.plannedMinutes, language)} {t('minutesShort')}
            </span>
          </div>
          <div className="kpi-card">
            <span className="kpi-label">{t('kpiSpentToday')}</span>
            <span className="kpi-value tabular-nums">
              {formatNumber(dailyPlan.spentTodayMinutes, language)} {t('minutesShort')}
            </span>
          </div>
        </div>

        <BudgetBar
          dailyBudget={dailyPlan.dailyBudgetMinutes}
          spent={dailyPlan.spentTodayMinutes}
          planned={dailyPlan.plannedMinutes}
        />

        {dailyPlan.selected.length > 0 && (
          <button
            type="button"
            className="btn btn-primary btn-lg btn-full"
            onClick={() => navigate('session')}
          >
            <IconPlay size={18} />
            {dailyPlan.spentTodayMinutes > 0 ? t('childContinueBtn') : t('childStartBtn')}
          </button>
        )}

        {dailyPlan.deferred.length > 0 && (
          <p className="text-muted">{t('childDeferredNotice', { count: dailyPlan.deferred.length })}</p>
        )}
      </div>

      {dailyPlan.selected.length === 0 ? (
        <EmptyState
          icon={<IconCheck size={28} />}
          title={t('childNothingDueTitle')}
          description={t('childNothingDueDesc')}
        />
      ) : (
        <div className="stack">
          <h2 className="section-title">{t('todayProgramTitle')}</h2>
          {dailyPlan.selected.map((lesson, idx) => {
            const subj = subjectMap.get(lesson.subjectId);
            const overdue = getOverdueDays(lesson.nextReviewDate, today);
            return (
              <div key={lesson.id} className="item-card">
                <div className="row-between">
                  <div className="row-nowrap" style={{ gap: '0.75rem' }}>
                    <span className="badge badge-primary tabular-nums">{idx + 1}</span>
                    <div>
                      <div className="item-title">{lesson.title}</div>
                      <div className="item-meta">
                        {subj && (
                          <span className="row-nowrap" style={{ gap: '5px' }}>
                            <span className="subject-dot" style={{ backgroundColor: subj.color }} />
                            {subj.name}
                          </span>
                        )}
                        <span className="row-nowrap" style={{ gap: '4px' }}>
                          <IconClock size={13} />
                          {lesson.durationMinutes} {t('minutesShort')}
                        </span>
                        {overdue > 0 && (
                          <span className="badge badge-danger">{t('overdueDays', { days: overdue })}</span>
                        )}
                      </div>
                    </div>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {recentLogs.length > 0 && (
        <div className="card stack">
          <h2 className="section-title">{t('childHistoryTitle')}</h2>
          <div className="stack-sm">
            {recentLogs.map((log) => (
              <div key={log.id} className="row-between" style={{ paddingBlock: '6px' }}>
                <div>
                  <div style={{ fontWeight: 600, fontSize: '0.92rem' }}>{log.lessonTitleSnapshot}</div>
                  <div className="text-muted">
                    {log.subjectNameSnapshot} · {formatDateTime(log.reviewedAt, language)}
                  </div>
                </div>
                <span
                  className={`badge ${
                    log.rating === 'easy'
                      ? 'badge-easy'
                      : log.rating === 'hard'
                        ? 'badge-hard'
                        : 'badge-forgot'
                  }`}
                >
                  {log.rating === 'easy'
                    ? t('ratingEasy')
                    : log.rating === 'hard'
                      ? t('ratingHard')
                      : t('ratingForgot')}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
