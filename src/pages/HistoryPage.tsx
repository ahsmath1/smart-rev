import { useMemo, useState } from 'react';
import type { RevisionRating } from '../shared/types/domain';
import { formatDateTime, formatDisplayDate } from '../shared/utils/date';
import { EmptyState } from '../shared/ui/Components';
import { IconClock, IconHistory } from '../shared/ui/Icons';
import { filterRevisionLogs } from '../modules/revision-history';
import { useApp } from '../app/AppContext';

export function HistoryPage() {
  const { t, language, activeChild, subjects, revisionLogs, dailyPlan } = useApp();

  const [tab, setTab] = useState<'logs' | 'deferred'>('logs');
  const [subjectFilter, setSubjectFilter] = useState('all');
  const [ratingFilter, setRatingFilter] = useState<RevisionRating | 'all'>('all');

  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);

  const filtered = useMemo(
    () => filterRevisionLogs(revisionLogs, { subjectId: subjectFilter, rating: ratingFilter }),
    [ratingFilter, revisionLogs, subjectFilter],
  );

  const totalMinutes = useMemo(
    () => filtered.reduce((acc, log) => acc + log.durationMinutes, 0),
    [filtered],
  );

  if (!activeChild) return null;

  return (
    <div className="stack-lg">
      <div className="page-header">
        <div>
          <h1 className="page-title">{t('historyTitle')}</h1>
          <p className="page-subtitle">{t('historySubtitle')}</p>
        </div>
      </div>

      <div className="tabs" role="tablist">
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'logs'}
          className={`tab-btn ${tab === 'logs' ? 'active' : ''}`}
          onClick={() => setTab('logs')}
        >
          {t('historyTabLogs')} ({revisionLogs.length})
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={tab === 'deferred'}
          className={`tab-btn ${tab === 'deferred' ? 'active' : ''}`}
          onClick={() => setTab('deferred')}
        >
          {t('historyTabDeferred')} ({dailyPlan.deferred.length})
        </button>
      </div>

      {tab === 'logs' ? (
        <>
          <div className="card card-compact stack-sm">
            <div className="grid grid-2" style={{ gap: '0.75rem' }}>
              <select
                className="select"
                aria-label={t('historyFilterSubject')}
                value={subjectFilter}
                onChange={(e) => setSubjectFilter(e.target.value)}
              >
                <option value="all">{t('historyFilterSubject')}: {t('filterAll')}</option>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} {s.archived ? `(${t('archived')})` : ''}
                  </option>
                ))}
              </select>

              <select
                className="select"
                aria-label={t('historyFilterRating')}
                value={ratingFilter}
                onChange={(e) => setRatingFilter(e.target.value as RevisionRating | 'all')}
              >
                <option value="all">{t('historyFilterRating')}: {t('filterAll')}</option>
                <option value="easy">{t('ratingEasy')}</option>
                <option value="hard">{t('ratingHard')}</option>
                <option value="forgot">{t('ratingForgot')}</option>
              </select>
            </div>
            <p className="text-muted tabular-nums">
              {t('historyTotalFiltered', { count: filtered.length, minutes: totalMinutes })}
            </p>
          </div>

          {filtered.length === 0 ? (
            <EmptyState
              icon={<IconHistory size={26} />}
              title={t('historyEmptyTitle')}
              description={t('historyEmptyDesc')}
            />
          ) : (
            <div className="stack">
              {filtered.map((log) => (
                <div key={log.id} className="item-card">
                  <div className="row-between">
                    <span className="item-title">{log.lessonTitleSnapshot}</span>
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
                  <div className="item-meta">
                    <span>{log.subjectNameSnapshot}</span>
                    <span className="row-nowrap tabular-nums" style={{ gap: '4px' }}>
                      <IconClock size={12} />
                      {log.durationMinutes} {t('minutesShort')}
                    </span>
                    <span>{formatDateTime(log.reviewedAt, language)}</span>
                    <span className="badge">
                      {t('historyIntervalChange', {
                        days: log.nextIntervalDays,
                        date: formatDisplayDate(log.newNextReviewDate, language),
                      })}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </>
      ) : (
        <div className="stack">
          <p className="text-muted">{t('deferredPreservedHint')}</p>
          {dailyPlan.deferred.length === 0 ? (
            <div className="card">
              <p className="text-secondary">{t('plannerNoDeferred')}</p>
            </div>
          ) : (
            dailyPlan.deferred.map(({ lesson, reason }) => {
              const subj = subjectMap.get(lesson.subjectId);
              return (
                <div key={lesson.id} className="item-card">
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
                    <span>
                      {reason === 'exceeds_total_budget'
                        ? t('plannerReasonTotal')
                        : t('plannerReasonRemaining')}
                    </span>
                  </div>
                </div>
              );
            })
          )}
        </div>
      )}
    </div>
  );
}
