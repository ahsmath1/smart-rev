import { useState, type FormEvent } from 'react';
import { SUBJECT_COLORS, type Subject } from '../shared/types/domain';
import { ColorPicker, EmptyState, Modal } from '../shared/ui/Components';
import { IconArchive, IconEdit, IconLayers, IconPlus, IconRefresh } from '../shared/ui/Icons';
import { createSubject, setSubjectArchived, updateSubject } from '../modules/subjects';
import { useApp } from '../app/AppContext';

export function SubjectsPage() {
  const { t, activeChild, subjects, lessons, revisionLogs, refreshData, showToast, mapDomainError } =
    useApp();

  const [showArchived, setShowArchived] = useState(false);
  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<Subject | null>(null);
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [color, setColor] = useState<string>(SUBJECT_COLORS[0] ?? '#0F766E');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  if (!activeChild) return null;

  const visibleSubjects = showArchived ? subjects : subjects.filter((s) => !s.archived);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setDescription('');
    setColor(SUBJECT_COLORS[subjects.length % SUBJECT_COLORS.length] ?? '#0F766E');
    setError(null);
    setModalOpen(true);
  };

  const openEdit = (subject: Subject) => {
    setEditing(subject);
    setName(subject.name);
    setDescription(subject.description);
    setColor(subject.color);
    setError(null);
    setModalOpen(true);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (editing) {
        await updateSubject(editing.id, { name, description, color });
      } else {
        await createSubject({ childId: activeChild.id, name, description, color });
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

  const handleToggleArchive = async (subject: Subject) => {
    try {
      await setSubjectArchived(subject.id, !subject.archived);
      await refreshData();
      showToast(subject.archived ? t('toastRestored') : t('toastArchived'), 'success');
    } catch (err) {
      showToast(mapDomainError(err), 'error');
    }
  };

  return (
    <div className="stack-lg">
      <div className="page-header">
        <div>
          <h1 className="page-title">{t('subjectsTitle')}</h1>
          <p className="page-subtitle">{t('subjectsSubtitle')}</p>
        </div>
        <div className="row">
          <button
            type="button"
            className="btn btn-secondary"
            onClick={() => setShowArchived((v) => !v)}
          >
            {showArchived ? t('hideArchived') : t('showArchived')}
          </button>
          <button type="button" className="btn btn-primary" onClick={openCreate}>
            <IconPlus size={18} />
            {t('subjectAddBtn')}
          </button>
        </div>
      </div>

      <p className="text-muted">{t('subjectArchiveNotice')}</p>

      {visibleSubjects.length === 0 ? (
        <EmptyState
          icon={<IconLayers size={26} />}
          title={t('noSubjectsYetTitle')}
          description={t('noSubjectsYetDesc')}
          action={
            <button type="button" className="btn btn-primary" onClick={openCreate}>
              <IconPlus size={18} />
              {t('subjectAddBtn')}
            </button>
          }
        />
      ) : (
        <div className="grid grid-2">
          {visibleSubjects.map((subject) => {
            const lessonCount = lessons.filter((l) => l.subjectId === subject.id).length;
            const revCount = revisionLogs.filter((r) => r.subjectId === subject.id).length;
            return (
              <div
                key={subject.id}
                className={`item-card ${subject.archived ? 'item-card-archived' : ''}`}
              >
                <div className="row-between">
                  <div className="row-nowrap" style={{ gap: '10px' }}>
                    <span
                      className="subject-dot"
                      style={{ width: '14px', height: '14px', backgroundColor: subject.color }}
                    />
                    <span className="item-title">{subject.name}</span>
                  </div>
                  <span className={`badge ${subject.archived ? '' : 'badge-primary'}`}>
                    {subject.archived ? t('archived') : t('active')}
                  </span>
                </div>

                {subject.description && <p className="text-secondary">{subject.description}</p>}

                <div className="item-meta tabular-nums">
                  <span>{t('subjectLessonsCount', { count: lessonCount })}</span>
                  <span>·</span>
                  <span>{t('subjectRevisionsCount', { count: revCount })}</span>
                </div>

                <div className="row">
                  <button
                    type="button"
                    className="btn btn-secondary btn-sm"
                    onClick={() => openEdit(subject)}
                  >
                    <IconEdit size={15} />
                    {t('edit')}
                  </button>
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => void handleToggleArchive(subject)}
                  >
                    {subject.archived ? <IconRefresh size={15} /> : <IconArchive size={15} />}
                    {subject.archived ? t('restore') : t('archive')}
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}

      <Modal
        open={modalOpen}
        title={editing ? t('subjectEditTitle') : t('subjectNewTitle')}
        onClose={() => setModalOpen(false)}
        closeLabel={t('close')}
      >
        <form className="stack" onSubmit={(e) => void handleSave(e)}>
          <div className="field">
            <label className="field-label" htmlFor="subject-name">
              {t('subjectNameLabel')} *
            </label>
            <input
              id="subject-name"
              className="input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t('subjectNamePlaceholder')}
              required
              autoFocus
            />
          </div>

          <div className="field">
            <label className="field-label" htmlFor="subject-desc">
              {t('subjectDescLabel')} ({t('optional')})
            </label>
            <textarea
              id="subject-desc"
              className="textarea"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              style={{ minHeight: '72px' }}
            />
          </div>

          <div className="field">
            <span className="field-label">{t('subjectColorLabel')}</span>
            <ColorPicker
              colors={SUBJECT_COLORS}
              value={color}
              onChange={setColor}
              label={t('subjectColorLabel')}
            />
          </div>

          {error && <p className="field-error">{error}</p>}

          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button type="button" className="btn btn-secondary" onClick={() => setModalOpen(false)}>
              {t('cancel')}
            </button>
            <button type="submit" className="btn btn-primary" disabled={busy}>
              {t('save')}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
