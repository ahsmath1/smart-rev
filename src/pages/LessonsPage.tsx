import { useMemo, useState, type FormEvent } from 'react';
import type { Lesson } from '../shared/types/domain';
import { diffDaysISO, formatDisplayDate } from '../shared/utils/date';
import { EmptyState, Modal } from '../shared/ui/Components';
import {
  IconAlertCircle,
  IconArchive,
  IconClock,
  IconEdit,
  IconFileText,
  IconLayers,
  IconPlus,
  IconRefresh,
  IconPlay,
} from '../shared/ui/Icons';
import { createLesson, setLessonArchived, updateLesson } from '../modules/lessons';
import { getIntervalDaysAt, getOverdueDays } from '../modules/revision-engine';
import { useApp } from '../app/AppContext';
import { QuizBankModal } from './QuizBankModal';

type StatusFilter = 'active' | 'due' | 'overdue' | 'archived';

export function LessonsPage() {
  const { t, language, today, activeChild, subjects, lessons, refreshData, showToast, mapDomainError, navigate } =
    useApp();

  const [search, setSearch] = useState('');
  const [subjectFilter, setSubjectFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('active');

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Lesson | null>(null);
  const [title, setTitle] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [studyDate, setStudyDate] = useState(today);
  const [durationMinutes, setDurationMinutes] = useState('5');
  const [description, setDescription] = useState('');
  const [content, setContent] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [quizModalLesson, setQuizModalLesson] = useState<Lesson | null>(null);

  const activeSubjects = useMemo(() => subjects.filter((s) => !s.archived), [subjects]);
  const subjectMap = useMemo(() => new Map(subjects.map((s) => [s.id, s])), [subjects]);

  const filteredLessons = useMemo(() => {
    const q = search.trim().toLowerCase();
    return lessons.filter((lesson) => {
      if (statusFilter === 'archived') {
        if (!lesson.archived) return false;
      } else {
        if (lesson.archived) return false;
        if (statusFilter === 'due' && lesson.nextReviewDate > today) return false;
        if (statusFilter === 'overdue' && lesson.nextReviewDate >= today) return false;
      }

      if (subjectFilter !== 'all' && lesson.subjectId !== subjectFilter) return false;

      if (q) {
        const hay = `${lesson.title} ${lesson.description} ${lesson.content}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
  }, [lessons, search, statusFilter, subjectFilter, today]);

  if (!activeChild) return null;

  const openCreate = () => {
    setEditing(null);
    setTitle('');
    setSubjectId(activeSubjects[0]?.id ?? '');
    setStudyDate(today);
    setDurationMinutes(String(activeChild.defaultLessonDurationMinutes));
    setDescription('');
    setContent('');
    setError(null);
    setModalOpen(true);
  };

  const openEdit = (lesson: Lesson) => {
    setEditing(lesson);
    setTitle(lesson.title);
    setSubjectId(lesson.subjectId);
    setStudyDate(lesson.studyDate);
    setDurationMinutes(String(lesson.durationMinutes));
    setDescription(lesson.description);
    setContent(lesson.content);
    setError(null);
    setModalOpen(true);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      const dur = Number(durationMinutes);
      if (editing) {
        await updateLesson(editing.id, {
          title,
          subjectId,
          studyDate,
          durationMinutes: dur,
          description,
          content,
        });
      } else {
        await createLesson({
          childId: activeChild.id,
          subjectId,
          title,
          studyDate,
          durationMinutes: dur,
          description,
          content,
        });
      }
      await refreshData();
      setModalOpen(false);
      showToast(t('toastSaved'), 'success');
    } catch (err) {
      setError(mapDomainError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleToggleArchive = async (lesson: Lesson) => {
    try {
      await setLessonArchived(lesson.id, !lesson.archived);
      await refreshData();
      showToast(lesson.archived ? t('toastRestored') : t('toastArchived'), 'success');
    } catch (err) {
      showToast(mapDomainError(err), 'error');
    }
  };

  return (
    <div className="stack-lg">
      <div className="page-header">
        <div>
          <h1 className="page-title">{t('lessonsTitle')}</h1>
          <p className="page-subtitle">{t('lessonsSubtitle')}</p>
        </div>
        <button
          type="button"
          className="btn btn-primary"
          disabled={activeSubjects.length === 0}
          onClick={openCreate}
        >
          <IconPlus size={18} />
          {t('lessonAddBtn')}
        </button>
      </div>

      <p className="text-muted">{t('lessonNoManualImportNote')}</p>

      {activeSubjects.length === 0 ? (
        <EmptyState
          icon={<IconLayers size={26} />}
          title={t('noSubjectsYetTitle')}
          description={t('noSubjectsYetDesc')}
          action={
            <button type="button" className="btn btn-primary" onClick={() => navigate('subjects')}>
              {t('actionManageSubjects')}
            </button>
          }
        />
      ) : (
        <>
          <div className="card card-compact stack">
            <div className="tabs" role="tablist">
              {(['active', 'due', 'overdue', 'archived'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  role="tab"
                  aria-selected={statusFilter === st}
                  className={`tab-btn ${statusFilter === st ? 'active' : ''}`}
                  onClick={() => setStatusFilter(st)}
                >
                  {st === 'active'
                    ? t('lessonFilterStatusActive')
                    : st === 'due'
                      ? t('lessonFilterStatusDue')
                      : st === 'overdue'
                        ? t('lessonFilterStatusOverdue')
                        : t('lessonFilterStatusArchived')}
                </button>
              ))}
            </div>

            <div className="grid grid-2" style={{ gap: '0.75rem' }}>
              <input
                type="search"
                className="input"
                placeholder={t('search')}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <select
                className="select"
                value={subjectFilter}
                onChange={(e) => setSubjectFilter(e.target.value)}
                aria-label={t('lessonSubjectLabel')}
              >
                <option value="all">{t('filterAll')}</option>
                {subjects.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} {s.archived ? `(${t('archived')})` : ''}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {filteredLessons.length === 0 ? (
            <EmptyState
              icon={<IconFileText size={26} />}
              title={t('noLessonsYetTitle')}
              description={t('noLessonsYetDesc')}
              action={
                <button type="button" className="btn btn-primary" onClick={openCreate}>
                  <IconPlus size={18} />
                  {t('lessonAddBtn')}
                </button>
              }
            />
          ) : (
            <div className="stack">
              {filteredLessons.map((lesson) => {
                const subj = subjectMap.get(lesson.subjectId);
                const overdue = getOverdueDays(lesson.nextReviewDate, today);
                const daysUntil = diffDaysISO(today, lesson.nextReviewDate);
                const intervalDays = getIntervalDaysAt(
                  lesson.intervalIndex,
                  activeChild.revisionIntervals,
                );
                const tooLong = lesson.durationMinutes > activeChild.dailyBudgetMinutes;

                return (
                  <div
                    key={lesson.id}
                    className={`item-card ${lesson.archived ? 'item-card-archived' : ''}`}
                  >
                    <div className="row-between">
                      <span className="item-title">{lesson.title}</span>
                      <span className="badge tabular-nums">
                        <IconClock size={12} />
                        {lesson.durationMinutes} {t('minutesShort')}
                      </span>
                    </div>

                    {lesson.description && <p className="text-secondary">{lesson.description}</p>}

                    <div className="item-meta">
                      {subj && (
                        <span className="row-nowrap" style={{ gap: '5px' }}>
                          <span className="subject-dot" style={{ backgroundColor: subj.color }} />
                          {subj.name}
                        </span>
                      )}
                      <span>
                        {t('lessonNextReviewLabel')}:{' '}
                        {formatDisplayDate(lesson.nextReviewDate, language)}
                      </span>
                      <span className="badge">
                        {t('dayPrefix')}+{intervalDays}
                      </span>
                      <span className="badge">
                        {t('lessonRepetitionsLabel')}: {lesson.repetitionCount}
                      </span>
                      {!lesson.archived && overdue > 0 && (
                        <span className="badge badge-danger">
                          {t('overdueDays', { days: overdue })}
                        </span>
                      )}
                      {!lesson.archived && overdue === 0 && daysUntil === 0 && (
                        <span className="badge badge-primary">{t('dueToday')}</span>
                      )}
                      {!lesson.archived && daysUntil > 0 && (
                        <span className="badge">{t('upcomingInDays', { days: daysUntil })}</span>
                      )}
                      {tooLong && (
                        <span className="badge badge-hard">
                          <IconAlertCircle size={12} />
                          {t('lessonTooLongBadge')}
                        </span>
                      )}
                    </div>

                    <div className="row">
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => setQuizModalLesson(lesson)}
                      >
                        <IconPlay size={13} />
                        {t('quizManageBankBtn')}
                      </button>
                      <button
                        type="button"
                        className="btn btn-secondary btn-sm"
                        onClick={() => openEdit(lesson)}
                      >
                        <IconEdit size={15} />
                        {t('edit')}
                      </button>
                      <button
                        type="button"
                        className="btn btn-ghost btn-sm"
                        onClick={() => void handleToggleArchive(lesson)}
                      >
                        {lesson.archived ? <IconRefresh size={15} /> : <IconArchive size={15} />}
                        {lesson.archived ? t('restore') : t('archive')}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      <Modal
        open={modalOpen}
        title={editing ? t('lessonEditTitle') : t('lessonNewTitle')}
        onClose={() => setModalOpen(false)}
        closeLabel={t('close')}
      >
        <form className="stack" onSubmit={(e) => void handleSave(e)}>
          <div className="field">
            <label className="field-label" htmlFor="lesson-title">
              {t('lessonTitleLabel')} *
            </label>
            <input
              id="lesson-title"
              className="input"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={t('lessonTitlePlaceholder')}
              required
              autoFocus
            />
          </div>

          <div className="field">
            <label className="field-label" htmlFor="lesson-subject">
              {t('lessonSubjectLabel')} *
            </label>
            <select
              id="lesson-subject"
              className="select"
              value={subjectId}
              onChange={(e) => setSubjectId(e.target.value)}
              required
            >
              {activeSubjects.map((s) => (
                <option key={s.id} value={s.id}>
                  {s.name}
                </option>
              ))}
              {editing && !activeSubjects.some((s) => s.id === editing.subjectId) && (
                <option value={editing.subjectId}>
                  {subjectMap.get(editing.subjectId)?.name ?? '—'} ({t('archived')})
                </option>
              )}
            </select>
          </div>

          <div className="grid grid-2" style={{ gap: '0.75rem' }}>
            <div className="field">
              <label className="field-label" htmlFor="lesson-date">
                {t('lessonStudyDateLabel')}
              </label>
              <input
                id="lesson-date"
                className="input"
                type="date"
                value={studyDate}
                onChange={(e) => setStudyDate(e.target.value)}
                required
              />
            </div>

            <div className="field">
              <label className="field-label" htmlFor="lesson-duration">
                {t('lessonDurationLabel')}
              </label>
              <input
                id="lesson-duration"
                className="input tabular-nums"
                type="number"
                min={1}
                max={240}
                value={durationMinutes}
                onChange={(e) => setDurationMinutes(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="field">
            <label className="field-label" htmlFor="lesson-desc">
              {t('lessonDescLabel')} ({t('optional')})
            </label>
            <textarea
              id="lesson-desc"
              className="textarea"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={t('lessonDescPlaceholder')}
              style={{ minHeight: '70px' }}
            />
          </div>

          <div className="field">
            <label className="field-label" htmlFor="lesson-content">
              {t('lessonContentLabel')} ({t('optional')})
            </label>
            <textarea
              id="lesson-content"
              className="textarea"
              value={content}
              onChange={(e) => setContent(e.target.value)}
              placeholder={t('lessonContentPlaceholder')}
              style={{ minHeight: '120px' }}
            />
          </div>

          {error && <p className="field-error">{error}</p>}

          <div className="row" style={{ justifyContent: 'flex-end' }}>
            {editing && content.trim().length >= 12 && (
              <button
                type="button"
                className="btn btn-secondary"
                disabled={busy}
                onClick={() => {
                  void (async () => {
                    setBusy(true);
                    setError(null);
                    try {
                      const saved = await updateLesson(editing.id, {
                        title,
                        subjectId,
                        studyDate,
                        durationMinutes: Number(durationMinutes),
                        description,
                        content,
                      });
                      await refreshData();
                      setModalOpen(false);
                      setQuizModalLesson(saved);
                    } catch (err) {
                      setError(mapDomainError(err));
                    } finally {
                      setBusy(false);
                    }
                  })();
                }}
              >
                <IconPlay size={14} />
                {t('quizAnalyzeAndPrepareBtn')}
              </button>
            )}
            <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>
              {t('cancel')}
            </button>
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {t('save')}
            </button>
          </div>
        </form>
      </Modal>
      <QuizBankModal
        open={quizModalLesson !== null}
        lesson={quizModalLesson}
        onClose={() => setQuizModalLesson(null)}
      />
    </div>
  );
}
