import { useEffect, type ReactNode } from 'react';
import { IconX } from './Icons';

export function Modal({
  open,
  title,
  onClose,
  children,
  closeLabel = 'Close',
}: {
  open: boolean;
  title: string;
  onClose: () => void;
  children: ReactNode;
  closeLabel?: string;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={title}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="modal-panel">
        <div className="modal-header">
          <h2 className="modal-title">{title}</h2>
          <button
            type="button"
            className="btn btn-ghost btn-icon"
            onClick={onClose}
            aria-label={closeLabel}
          >
            <IconX size={20} />
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel,
  cancelLabel,
  danger = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel: string;
  danger?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Modal open={open} title={title} onClose={onCancel} closeLabel={cancelLabel}>
      <p className="text-secondary">{message}</p>
      <div className="row" style={{ justifyContent: 'flex-end', marginTop: '0.5rem' }}>
        <button type="button" className="btn btn-secondary" onClick={onCancel}>
          {cancelLabel}
        </button>
        <button
          type="button"
          className={`btn ${danger ? 'btn-danger' : 'btn-primary'}`}
          onClick={onConfirm}
        >
          {confirmLabel}
        </button>
      </div>
    </Modal>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: ReactNode;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <div className="card empty-state">
      <div className="empty-state-icon">{icon}</div>
      <h3 className="section-title">{title}</h3>
      <p className="text-secondary" style={{ maxWidth: '420px' }}>
        {description}
      </p>
      {action && <div style={{ marginTop: '0.25rem' }}>{action}</div>}
    </div>
  );
}

export function Avatar({ name, color, large = false }: { name: string; color: string; large?: boolean }) {
  const initial = (name.trim().charAt(0) || '?').toUpperCase();
  return (
    <span
      className={`avatar-circle ${large ? 'avatar-lg' : ''}`}
      style={{ backgroundColor: color }}
      aria-hidden="true"
    >
      {initial}
    </span>
  );
}

export function ColorPicker({
  colors,
  value,
  onChange,
  label,
}: {
  colors: readonly string[];
  value: string;
  onChange: (color: string) => void;
  label: string;
}) {
  return (
    <div className="color-swatches" role="radiogroup" aria-label={label}>
      {colors.map((c) => {
        const selected = c.toUpperCase() === value.toUpperCase();
        return (
          <button
            key={c}
            type="button"
            role="radio"
            aria-checked={selected}
            aria-label={c}
            className={`color-swatch ${selected ? 'selected' : ''}`}
            style={{ backgroundColor: c }}
            onClick={() => onChange(c)}
          />
        );
      })}
    </div>
  );
}

export function BudgetBar({
  dailyBudget,
  spent,
  planned,
}: {
  dailyBudget: number;
  spent: number;
  planned: number;
}) {
  const safeBudget = Math.max(1, dailyBudget);
  const spentPct = Math.min(100, (spent / safeBudget) * 100);
  const plannedPct = Math.min(100 - spentPct, (planned / safeBudget) * 100);

  return (
    <div
      className="progress-track"
      role="progressbar"
      aria-valuemin={0}
      aria-valuemax={safeBudget}
      aria-valuenow={Math.min(safeBudget, spent + planned)}
    >
      <div className="progress-fill" style={{ width: `${spentPct}%` }} />
      <div className="progress-fill-planned" style={{ width: `${plannedPct}%` }} />
    </div>
  );
}
