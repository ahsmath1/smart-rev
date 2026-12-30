import { useState, type FormEvent } from 'react';
import {
  AVATAR_COLORS,
  DEFAULT_DAILY_BUDGET_MINUTES,
  DEFAULT_LESSON_DURATION_MINUTES,
  DEFAULT_REVISION_INTERVALS,
  type ChildProfile,
} from '../shared/types/domain';
import { Avatar, ColorPicker, ConfirmDialog, Modal } from '../shared/ui/Components';
import { IconArchive, IconCheck, IconEdit, IconPlus, IconRefresh } from '../shared/ui/Icons';
import { createChild, setChildArchived, updateChild } from '../modules/children';
import { describeIntervalCycle } from '../modules/revision-engine';
import { useApp } from '../app/AppContext';

export function ChildrenPage() {
  const { t, childrenProfiles, activeChild, selectActiveChild, refreshData, showToast, mapDomainError } =
    useApp();

  const [modalOpen, setModalOpen] = useState(false);
  const [editing, setEditing] = useState<ChildProfile | null>(null);
  const [name, setName] = useState('');
  const [avatarColor, setAvatarColor] = useState<string>(AVATAR_COLORS[0] ?? '#0F766E');
  const [budget, setBudget] = useState(String(DEFAULT_DAILY_BUDGET_MINUTES));
  const [defaultDuration, setDefaultDuration] = useState(String(DEFAULT_LESSON_DURATION_MINUTES));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [archiveTarget, setArchiveTarget] = useState<ChildProfile | null>(null);

  const openCreate = () => {
    setEditing(null);
    setName('');
    setAvatarColor(AVATAR_COLORS[childrenProfiles.length % AVATAR_COLORS.length] ?? '#0F766E');
    setBudget(String(DEFAULT_DAILY_BUDGET_MINUTES));
    setDefaultDuration(String(DEFAULT_LESSON_DURATION_MINUTES));
    setError(null);
    setModalOpen(true);
  };

  const openEdit = (child: ChildProfile) => {
    setEditing(child);
    setName(child.name);
    setAvatarColor(child.avatarColor);
    setBudget(String(child.dailyBudgetMinutes));
    setDefaultDuration(String(child.defaultLessonDurationMinutes));
    setError(null);
    setModalOpen(true);
  };

  const handleSave = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setBusy(true);
    try {
      if (editing) {
        await updateChild(editing.id, {
          name,
          avatarColor,
          dailyBudgetMinutes: Number(budget),
          defaultLessonDurationMinutes: Number(defaultDuration),
        });
      } else {
        const created = await createChild({
          name,
          avatarColor,
          dailyBudgetMinutes: Number(budget),
          defaultLessonDurationMinutes: Number(defaultDuration),
          revisionIntervals: [...DEFAULT_REVISION_INTERVALS],
        });
        await selectActiveChild(created.id);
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

  const handleConfirmArchive = async () => {
    if (!archiveTarget) return;
    try {
      await setChildArchived(archiveTarget.id, !archiveTarget.archived);
      await refreshData();
      showToast(archiveTarget.archived ? t('toastRestored') : t('toastArchived'), 'success');
    } catch (err) {
      showToast(mapDomainError(err), 'error');
    } finally {
      setArchiveTarget(null);
    }
  };

  return (
    <div className="stack-lg">
      <div className="page-header">
        <div>
          <h1 className="page-title">{t('childrenTitle')}</h1>
          <p className="page-subtitle">{t('childrenSubtitle')}</p>
        </div>
        <button type="button" className="btn btn-primary" onClick={openCreate}>
          <IconPlus size={18} />
          {t('childAddBtn')}
        </button>
      </div>

      <div className="grid grid-2">
        {childrenProfiles.map((child) => {
          const isCurrent = activeChild?.id === child.id;
          return (
            <div
              key={child.id}
              className={`item-card ${child.archived ? 'item-card-archived' : isCurrent ? 'card-highlight' : ''}`}
            >
              <div className="row-between">
                <div className="row-nowrap" style={{ gap: '0.75rem' }}>
                  <Avatar name={child.name} color={child.avatarColor} large />
                  <div>
                    <div className="item-title">{child.name}</div>
                    <div className="text-muted tabular-nums">
                      {child.dailyBudgetMinutes} {t('minutesShort')}/{t('today').toLowerCase()} ·{' '}
                      {child.defaultLessonDurationMinutes} {t('minutesShort')}/{t('navLessons').toLowerCase()}
                    </div>
                  </div>
                </div>
                {child.archived ? (
                  <span className="badge">{t('archived')}</span>
                ) : isCurrent ? (
                  <span className="badge badge-primary">
                    <IconCheck size={12} />
                    {t('childActiveBadge')}
                  </span>
                ) : null}
              </div>

              <div className="text-muted">{describeIntervalCycle(child.revisionIntervals)}</div>

              <div className="row">
                {!child.archived && !isCurrent && (
                  <button
                    type="button"
                    className="btn btn-primary btn-sm"
                    onClick={() => void selectActiveChild(child.id)}
                  >
                    {t('childSetActive')}
                  </button>
                )}
                <button
                  type="button"
                  className="btn btn-secondary btn-sm"
                  onClick={() => openEdit(child)}
                >
                  <IconEdit size={15} />
                  {t('edit')}
                </button>
                <button
                  type="button"
                  className="btn btn-ghost btn-sm"
                  onClick={() => setArchiveTarget(child)}
                >
                  {child.archived ? <IconRefresh size={15} /> : <IconArchive size={15} />}
                  {child.archived ? t('restore') : t('archive')}
                </button>
              </div>
            </div>
          );
        })}
      </div>

      <Modal
        open={modalOpen}
        title={editing ? t('childEditTitle') : t('childNewTitle')}
        onClose={() => setModalOpen(false)}
        closeLabel={t('close')}
      >
        <form className="stack" onSubmit={(e) => void handleSave(e)}>
          <div className="field">
            <label className="field-label" htmlFor="child-name">
              {t('childNameLabel')} *
            </label>
            <input
              id="child-name"
              className="input"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t('childNamePlaceholder')}
              required
              autoFocus
            />
          </div>

          <div className="grid grid-2" style={{ gap: '0.75rem' }}>
            <div className="field">
              <label className="field-label" htmlFor="child-budget">
                {t('childBudgetLabel')}
              </label>
              <input
                id="child-budget"
                className="input tabular-nums"
                type="number"
                min={1}
                max={480}
                value={budget}
                onChange={(e) => setBudget(e.target.value)}
                required
              />
            </div>

            <div className="field">
              <label className="field-label" htmlFor="child-dur">
                {t('childDefaultDurationLabel')}
              </label>
              <input
                id="child-dur"
                className="input tabular-nums"
                type="number"
                min={1}
                max={240}
                value={defaultDuration}
                onChange={(e) => setDefaultDuration(e.target.value)}
                required
              />
            </div>
          </div>

          <div className="field">
            <span className="field-label">{t('childColorLabel')}</span>
            <ColorPicker
              colors={AVATAR_COLORS}
              value={avatarColor}
              onChange={setAvatarColor}
              label={t('childColorLabel')}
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

      <ConfirmDialog
        open={archiveTarget !== null}
        title={archiveTarget?.archived ? t('restore') : t('archive')}
        message={
          archiveTarget?.archived
            ? `${archiveTarget.name} — ${t('restore')} ?`
            : t('childArchiveConfirm')
        }
        confirmLabel={archiveTarget?.archived ? t('restore') : t('archive')}
        cancelLabel={t('cancel')}
        onConfirm={() => void handleConfirmArchive()}
        onCancel={() => setArchiveTarget(null)}
      />
    </div>
  );
}
