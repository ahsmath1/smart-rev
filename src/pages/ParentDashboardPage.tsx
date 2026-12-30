import { useApp } from '../app/AppContext';
import { formatDisplayDate, formatNumber } from '../shared/utils/date';
import { BudgetBar, EmptyState } from '../shared/ui/Components';
import {
  IconAlertCircle,
  IconCalendar,
  IconClock,
  IconFileText,
  IconLayers,
  IconPlay,
  IconPlus,
} from '../shared/ui/Icons';
import { getOverdueDays } from '../modules/revision-engine';

export function ParentDashboardPage() {
  const { t, language, today, activeChild, subjects, lessons, dailyPlan, navigate } = useApp();

  if (!activeChild) return null;

  const activeSubjects = subjects.filter((s) => !s.archived);
  const activeLessons = lessons.filter((l) => !l.archived);
  const subjectMap = new Map(subjects.map((s) => [s.id, s]));

  return (
    <div className="stack-lg">
      <div className="page-header">
        <div>
          <h1 className="page-title">{t('dashboardTitle')}</h1>
          <p className="page-subtitle">{t('dashboardGreeting', { name: activeChild.name })}</p>
        </div>
        <div className="row">
          <button type="button" className="btn btn-secondary" onClick={() => navigate('lessons')}>
            <IconPlus size={18} />
            {t('actionAddLesson')}
          </button>
          <button
            type="button"
            className="btn btn-primary"
            disabled={dailyPlan.selected.length === 0}
            onClick={() => navigate('session')}
          >
            <IconPlay size={16} />
            {t('actionStartSession')}
          </button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-4">
        <div className="kpi-card">
          <span className="kpi-label">{t('kpiBudgetToday')}</span>
          <span className="kpi-value tabular-nums">
            {formatNumber(dailyPlan.dailyBudgetMinutes, language)} {t('minutesShort')}
          </span>
          <span className="kpi-detail">
            {t('kpiSpentToday')}: {formatNumber(dailyPlan.spentTodayMinutes, language)} {t('minutesShort')}
          </span>
        </div>

        <div className="kpi-card">
          <span className="kpi-label">{t('kpiPlannedToday')}</span>
          <span className="kpi-value tabular-nums">
            {formatNumber(dailyPlan.plannedMinutes, language)} {t('minutesShort')}
          </span>
          <span className="kpi-detail">
            {formatNumber(dailyPlan.selected.length, language)} {t('navLessons').toLowerCase()}
          </span>
        </div>

        <div className="kpi-card">
          <span className="kpi-label">{t('kpiOverdue')}</span>
          <span
            className="kpi-value tabular-nums"
            style={{ color: dailyPlan.overdueCount > 0 ? 'var(--color-danger)' : undefined }}
          >
            {formatNumber(dailyPlan.overdueCount, language)}
          </span>
          <span className="kpi-detail">
            {t('kpiRemainingBudget')}: {formatNumber(dailyPlan.remainingMinutesAfterPlan, language)} {t('minutesShort')}
          </span>
        </div>

        <div className="kpi-card">
          <span className="kpi-label">{t('kpiDeferredToday')}</span>
          <span
            className="kpi-value tabular-nums"
            style={{ color: dailyPlan.deferred.length > 0 ? 'var(--color-hard)' : undefined }}
          >
            {formatNumber(dailyPlan.deferred.length, language)}
          </span>
          <span className="kpi-detail">
            {dailyPlan.tooLongCount > 0 ? t('lessonTooLongBadge') : t('today')}
          </span>
        </div>
      </div>

      {/* Daily Budget Visual Bar */}
      <div className="card stack-sm">
        <div className="row-between">
          <span className="section-title">{t('plannerTitle')}</span>
          <button type="button" className="btn btn-ghost btn-sm" onClick={() => navigate('planner')}>
            <IconCalendar size={16} />
            {t('actionViewPlanner')}
          </button>
        </div>
        <BudgetBar
          dailyBudget={dailyPlan.dailyBudgetMinutes}
          spent={dailyPlan.spentTodayMinutes}
          planned={dailyPlan.plannedMinutes}
        />
        <p className="text-muted tabular-nums">
          {t('plannerBudgetSummary', {
            spent: dailyPlan.spentTodayMinutes,
            planned: dailyPlan.plannedMinutes,
            remaining: dailyPlan.remainingMinutesAfterPlan,
          })}
        </p>
      </div>

      {/* Guided Empty States */}
      {activeSubjects.length === 0 ? (
        <EmptyState
          icon={<IconLayers size={26} />}
          title={t('noSubjectsYetTitle')}
          description={t('noSubjectsYetDesc')}
          action={
            <button type="button" className="btn btn-primary" onClick={() => navigate('subjects')}>
              <IconPlus size={18} />
              {t('actionManageSubjects')}
            </button>
          }
        />
      ) : activeLessons.length === 0 ? (
        <EmptyState
          icon={<IconFileText size={26} />}
          title={t('noLessonsYetTitle')}
          description={t('noLessonsYetDesc')}
          action={
            <button type="button" className="btn btn-primary" onClick={() => navigate('lessons')}>
              <IconPlus size={18} />
              {t('actionAddLesson')}
            </button>
          }
        />
      ) : (
        <div className="grid grid-2">
          {/* Today's Plan Preview */}
          <div className="card stack">
            <div className="row-between">
              <h2 className="section-title">{t('todayProgramTitle')}</h2>
              <span className="badge badge-primary tabular-nums">{dailyPlan.selected.length}</span>
            </div>

            {dailyPlan.selected.length === 0 ? (
              <p className="text-secondary">{t('allCaughtUpDesc')}</p>
            ) : (
              <div className="stack-sm">
                {dailyPlan.selected.slice(0, 6).map((lesson) => {
                  const subj = subjectMap.get(lesson.subjectId);
                  const overdue = getOverdueDays(lesson.nextReviewDate, today);
                  return (
                    <div key={lesson.id} className="item-card" style={{ padding: '0.85rem' }}>
                      <div className="row-between">
                        <span className="item-title" style={{ fontSize: '0.95rem' }}>
                          {lesson.title}
                        </span>
                        <span className="badge tabular-nums">
                          <IconClock size={12} />
                          {lesson.durationMinutes} {t('minutesShort')}
                        </span>
                      </div>
                      <div className="item-meta">
                        {subj && (
                          <span className="row-nowrap" style={{ gap: '6px' }}>
                            <span className="subject-dot" style={{ backgroundColor: subj.color }} />
                            {subj.name}
                          </span>
                        )}
                        {overdue > 0 ? (
                          <span className="badge badge-danger">{t('overdueDays', { days: overdue })}</span>
                        ) : (
                          <span className="badge badge-primary">{t('dueToday')}</span>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          {/* Deferred Preview */}
          <div className="card stack">
            <div className="row-between">
              <h2 className="section-title">{t('deferredSummaryTitle')}</h2>
              <span className="badge badge-hard tabular-nums">{dailyPlan.deferred.length}</span>
            </div>

            <p className="text-muted">{t('deferredPreservedHint')}</p>

            {dailyPlan.deferred.length === 0 ? (
              <p className="text-secondary">{t('plannerNoDeferred')}</p>
            ) : (
              <div className="stack-sm">
                {dailyPlan.deferred.slice(0, 5).map(({ lesson, reason }) => {
                  const subj = subjectMap.get(lesson.subjectId);
                  return (
                    <div key={lesson.id} className="item-card" style={{ padding: '0.85rem' }}>
                      <div className="row-between">
                        <span className="item-title" style={{ fontSize: '0.95rem' }}>
                          {lesson.title}
                        </span>
                        <span className="badge badge-hard tabular-nums">
                          {lesson.durationMinutes} {t('minutesShort')}
                        </span>
                      </div>
                      <div className="item-meta">
                        {subj && (
                          <span className="row-nowrap" style={{ gap: '6px' }}>
                            <span className="subject-dot" style={{ backgroundColor: subj.color }} />
                            {subj.name}
                          </span>
                        )}
                        <span>{t('plannerOriginalDue', { date: formatDisplayDate(lesson.nextReviewDate, language) })}</span>
                      </div>
                      {reason === 'exceeds_total_budget' && (
                        <div className="row-nowrap text-danger" style={{ fontSize: '0.78rem', gap: '5px' }}>
                          <IconAlertCircle size={14} />
                          <span>{t('plannerReasonTotal')}</span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
