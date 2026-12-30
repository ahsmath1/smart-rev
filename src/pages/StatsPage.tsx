import { useEffect, useState } from 'react';
import { formatDateTime, formatNumber } from '../shared/utils/date';
import { IconAlertCircle } from '../shared/ui/Icons';
import { getChildQuizAnalytics, type QuizAnalyticsSummary } from '../modules/quiz';
import { useApp } from '../app/AppContext';

type PeriodKey = 'today' | '7d' | '30d' | 'all';

export function StatsPage() {
  const { t, language, activeChild, stats } = useApp();
  const [period, setPeriod] = useState<PeriodKey>('all');
  const [quizAnalytics, setQuizAnalytics] = useState<QuizAnalyticsSummary | null>(null);

  useEffect(() => {
    if (!activeChild) {
      setQuizAnalytics(null);
      return;
    }
    void getChildQuizAnalytics(activeChild.id).then(setQuizAnalytics);
  }, [activeChild]);

  if (!activeChild) return null;

  const selectedPeriod =
    period === 'today'
      ? stats.todayStats
      : period === '7d'
        ? stats.last7DaysStats
        : period === '30d'
          ? stats.last30DaysStats
          : stats.allTimeStats;

  const totalRatings = Math.max(1, selectedPeriod.ratings.total);
  const easyPct = (selectedPeriod.ratings.easy / totalRatings) * 100;
  const hardPct = (selectedPeriod.ratings.hard / totalRatings) * 100;
  const forgotPct = (selectedPeriod.ratings.forgot / totalRatings) * 100;

  return (
    <div className="stack-lg">
      <div className="page-header">
        <div>
          <h1 className="page-title">{t('statsTitle')}</h1>
          <p className="page-subtitle">{t('statsSubtitle')}</p>
        </div>
      </div>

      {/* Honest statistics disclaimer */}
      <div className="card card-subtle row-nowrap" style={{ alignItems: 'flex-start', gap: '12px' }}>
        <IconAlertCircle size={20} style={{ flexShrink: 0, marginTop: '2px', color: 'var(--color-primary)' }} />
        <div className="stack-sm">
          <strong>{t('statsHonestyTitle')}</strong>
          <p className="text-secondary">{t('statsHonestyText')}</p>
        </div>
      </div>

      {/* Global current state KPIs */}
      <div className="grid grid-4">
        <div className="kpi-card">
          <span className="kpi-label">{t('statsActiveLessons')}</span>
          <span className="kpi-value tabular-nums">{formatNumber(stats.activeLessonsCount, language)}</span>
          <span className="kpi-detail">
            {t('archived')}: {formatNumber(stats.archivedLessonsCount, language)}
          </span>
        </div>

        <div className="kpi-card">
          <span className="kpi-label">{t('kpiOverdue')}</span>
          <span
            className="kpi-value tabular-nums"
            style={{ color: stats.overdueCount > 0 ? 'var(--color-danger)' : undefined }}
          >
            {formatNumber(stats.overdueCount, language)}
          </span>
          <span className="kpi-detail">
            {t('dueToday')}: {formatNumber(stats.dueTodayCount, language)}
          </span>
        </div>

        <div className="kpi-card">
          <span className="kpi-label">{t('kpiDeferredToday')}</span>
          <span className="kpi-value tabular-nums">{formatNumber(stats.deferredTodayCount, language)}</span>
        </div>

        <div className="kpi-card">
          <span className="kpi-label">{t('statsTimeSpent')} ({t('statsPeriodAll')})</span>
          <span className="kpi-value tabular-nums">
            {formatNumber(stats.allTimeStats.minutesSpent, language)} {t('minutesShort')}
          </span>
        </div>
      </div>

      {/* Period selector */}
      <div className="card stack">
        <div className="tabs" role="tablist">
          {(['today', '7d', '30d', 'all'] as const).map((p) => (
            <button
              key={p}
              type="button"
              role="tab"
              aria-selected={period === p}
              className={`tab-btn ${period === p ? 'active' : ''}`}
              onClick={() => setPeriod(p)}
            >
              {p === 'today'
                ? t('statsPeriodToday')
                : p === '7d'
                  ? t('statsPeriod7d')
                  : p === '30d'
                    ? t('statsPeriod30d')
                    : t('statsPeriodAll')}
            </button>
          ))}
        </div>

        <div className="grid grid-2">
          <div className="kpi-card">
            <span className="kpi-label">{t('statsRevisionsDone')}</span>
            <span className="kpi-value tabular-nums">
              {formatNumber(selectedPeriod.revisionCount, language)}
            </span>
          </div>
          <div className="kpi-card">
            <span className="kpi-label">{t('statsTimeSpent')}</span>
            <span className="kpi-value tabular-nums">
              {formatNumber(selectedPeriod.minutesSpent, language)} {t('minutesShort')}
            </span>
          </div>
        </div>

        <div className="stack-sm">
          <h2 className="section-title">{t('statsRatingBreakdown')}</h2>
          {selectedPeriod.ratings.total === 0 ? (
            <p className="text-muted">{t('statsNoData')}</p>
          ) : (
            <>
              <div className="progress-track" style={{ height: '14px' }}>
                <div className="progress-fill-easy" style={{ width: `${easyPct}%` }} />
                <div className="progress-fill-hard" style={{ width: `${hardPct}%` }} />
                <div className="progress-fill-forgot" style={{ width: `${forgotPct}%` }} />
              </div>
              <div className="row" style={{ gap: '1rem' }}>
                <span className="badge badge-easy tabular-nums">
                  {t('ratingEasy')}: {selectedPeriod.ratings.easy}
                </span>
                <span className="badge badge-hard tabular-nums">
                  {t('ratingHard')}: {selectedPeriod.ratings.hard}
                </span>
                <span className="badge badge-forgot tabular-nums">
                  {t('ratingForgot')}: {selectedPeriod.ratings.forgot}
                </span>
              </div>
            </>
          )}
        </div>
      </div>

      {/* Per-subject breakdown */}
      <section className="stack">
        <h2 className="section-title">{t('statsBySubject')}</h2>
        {stats.subjectStats.length === 0 ? (
          <div className="card">
            <p className="text-muted">{t('statsNoData')}</p>
          </div>
        ) : (
          <div className="grid grid-2">
            {stats.subjectStats.map((sub) => (
              <div
                key={sub.subjectId}
                className={`item-card ${sub.archived ? 'item-card-archived' : ''}`}
              >
                <div className="row-between">
                  <div className="row-nowrap" style={{ gap: '8px' }}>
                    <span className="subject-dot" style={{ backgroundColor: sub.color }} />
                    <span className="item-title">{sub.subjectName}</span>
                  </div>
                  {sub.archived && <span className="badge">{t('archived')}</span>}
                </div>

                <div className="item-meta tabular-nums">
                  <span>
                    {t('statsActiveLessons')}: {sub.activeLessonsCount}
                  </span>
                  <span>·</span>
                  <span>
                    {t('statsReviewedOnce')}: {sub.reviewedAtLeastOnceCount}
                  </span>
                  <span>·</span>
                  <span>
                    {t('statsRevisionsDone')}: {sub.totalRevisions}
                  </span>
                  <span>·</span>
                  <span>
                    {sub.totalMinutesSpent} {t('minutesShort')}
                  </span>
                </div>

                {sub.overdueCount > 0 && (
                  <span className="badge badge-danger" style={{ alignSelf: 'flex-start' }}>
                    {t('kpiOverdue')}: {sub.overdueCount}
                  </span>
                )}

                <div className="stack-sm">
                  <span className="text-muted" style={{ fontSize: '0.78rem' }}>
                    {t('statsIntervalStages')}
                  </span>
                  <div className="row">
                    {sub.intervalDistribution.map((bucket) => (
                      <span key={bucket.days} className="badge tabular-nums">
                        {t('dayPrefix')}+{bucket.days}: {bucket.count}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Smart Quiz Learning Analytics */}
      <section className="card stack">
        <h2 className="section-title">{t('quizAnalyticsTitle')}</h2>

        {!quizAnalytics || quizAnalytics.totalCompletedQuizzes === 0 ? (
          <p className="text-muted">{t('quizAnalyticsEmpty')}</p>
        ) : (
          <>
            <div className="grid grid-4" style={{ gap: '0.6rem' }}>
              <div className="kpi-card">
                <span className="kpi-label">{t('quizAnalyticsCompleted')}</span>
                <span className="kpi-value tabular-nums">
                  {formatNumber(quizAnalytics.totalCompletedQuizzes, language)}
                </span>
              </div>
              <div className="kpi-card">
                <span className="kpi-label">{t('quizAnalyticsAvgScore')}</span>
                <span className="kpi-value tabular-nums">
                  {quizAnalytics.averageScorePercent !== null
                    ? `${quizAnalytics.averageScorePercent}%`
                    : '—'}
                </span>
              </div>
              <div className="kpi-card">
                <span className="kpi-label">{t('quizMasteryMastered')}</span>
                <span className="kpi-value tabular-nums" style={{ color: 'var(--color-easy)' }}>
                  {formatNumber(quizAnalytics.masteredConceptsCount, language)}
                </span>
              </div>
              <div className="kpi-card">
                <span className="kpi-label">{t('quizMasteryNeedsReview')}</span>
                <span className="kpi-value tabular-nums" style={{ color: 'var(--color-forgot)' }}>
                  {formatNumber(quizAnalytics.needsReviewConceptsCount, language)}
                </span>
              </div>
            </div>

            {quizAnalytics.recurringWeakConcepts.length > 0 && (
              <div className="stack-sm">
                <h3 className="section-title">{t('quizAnalyticsRecurringWeak')}</h3>
                {quizAnalytics.recurringWeakConcepts.slice(0, 6).map((item) => (
                  <div key={item.conceptId} className="row-between" style={{ paddingBlock: '4px' }}>
                    <div>
                      <strong>{item.label}</strong>
                      <div className="text-muted">{item.lessonTitle}</div>
                    </div>
                    <span className="badge badge-forgot tabular-nums">
                      {item.successRate !== null ? `${item.successRate}%` : '—'}
                    </span>
                  </div>
                ))}
              </div>
            )}

            {quizAnalytics.improvedConcepts.length > 0 && (
              <div className="stack-sm">
                <h3 className="section-title">{t('quizAnalyticsImproved')}</h3>
                {quizAnalytics.improvedConcepts.slice(0, 6).map((item) => (
                  <div key={item.conceptId} className="row-between" style={{ paddingBlock: '4px' }}>
                    <div>
                      <strong>{item.label}</strong>
                      <div className="text-muted">{item.lessonTitle}</div>
                    </div>
                    <span className="badge badge-easy tabular-nums">
                      {item.firstRate}% → {item.latestRate}%
                    </span>
                  </div>
                ))}
              </div>
            )}

            <div className="stack-sm">
              <h3 className="section-title">{t('quizAnalyticsTrend')}</h3>
              {quizAnalytics.scoreTrend.slice(-6).reverse().map((row) => (
                <div key={row.attemptId} className="row-between" style={{ paddingBlock: '4px' }}>
                  <div>
                    <strong>{row.lessonTitle}</strong>{' '}
                    <span className="badge">
                      {t('quizVersionBadge', { version: row.versionNumber })}
                    </span>
                    <div className="text-muted">{formatDateTime(row.completedAt, language)}</div>
                  </div>
                  <span
                    className={`badge tabular-nums ${
                      row.scorePercent >= 85
                        ? 'badge-easy'
                        : row.scorePercent >= 60
                          ? 'badge-hard'
                          : 'badge-forgot'
                    }`}
                  >
                    {row.scorePercent}%
                  </span>
                </div>
              ))}
            </div>
          </>
        )}
      </section>
    </div>
  );
}
