import { useCallback, useEffect, useState } from 'react';
import type { SafetyBackupRecord } from '../shared/types/domain';
import { formatDateTime } from '../shared/utils/date';
import { ConfirmDialog } from '../shared/ui/Components';
import {
  IconAlertCircle,
  IconCheck,
  IconDownload,
  IconShield,
  IconUpload,
} from '../shared/ui/Icons';
import {
  createSafetyBackup,
  downloadBackupFile,
  exportFullBackup,
  importBackup,
  listSafetyBackups,
  previewBackupImport,
  restoreSafetyBackup,
  validateBackupJson,
  type BackupImportPreview,
  type BackupValidationResult,
} from '../modules/backup';
import { useApp } from '../app/AppContext';

export function BackupPage() {
  const { t, language, settings, refreshData, showToast } = useApp();

  const [safetyBackups, setSafetyBackups] = useState<SafetyBackupRecord[]>([]);
  const [validation, setValidation] = useState<BackupValidationResult | null>(null);
  const [preview, setPreview] = useState<BackupImportPreview | null>(null);
  const [importMode, setImportMode] = useState<'merge' | 'replace'>('merge');
  const [confirmReplaceOpen, setConfirmReplaceOpen] = useState(false);
  const [busy, setBusy] = useState(false);

  const loadSafety = useCallback(async () => {
    const items = await listSafetyBackups();
    setSafetyBackups(items);
  }, []);

  useEffect(() => {
    void loadSafety();
  }, [loadSafety]);

  const handleExport = async () => {
    setBusy(true);
    try {
      const payload = await exportFullBackup();
      downloadBackupFile(payload);
      await refreshData();
      showToast(t('toastExported'), 'success');
    } catch {
      showToast(t('errGeneric'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleFileChange = async (file: File | null) => {
    setValidation(null);
    setPreview(null);
    if (!file) return;
    try {
      const text = await file.text();
      const result = validateBackupJson(text);
      setValidation(result);
      if (result.valid && result.payload) {
        const pv = await previewBackupImport(result.payload);
        setPreview(pv);
      }
    } catch {
      setValidation({
        valid: false,
        errors: ['FILE_READ_ERROR'],
        warnings: [],
        payload: null,
        checksumMatched: false,
      });
    }
  };

  const executeImport = async () => {
    if (!validation?.payload) return;
    setBusy(true);
    try {
      const res = await importBackup(validation.payload, importMode);
      await refreshData();
      await loadSafety();
      setValidation(null);
      setPreview(null);
      if (res.safetyBackupId) {
        showToast(t('backupSafetyCreatedNotice'), 'success');
      } else {
        showToast(t('toastImported'), 'success');
      }
    } catch {
      showToast(t('errGeneric'), 'error');
    } finally {
      setBusy(false);
      setConfirmReplaceOpen(false);
    }
  };

  const handleCreateManualSafety = async () => {
    setBusy(true);
    try {
      await createSafetyBackup('manual');
      await loadSafety();
      showToast(t('toastSaved'), 'success');
    } finally {
      setBusy(false);
    }
  };

  const handleRestoreSafety = async (id: string) => {
    setBusy(true);
    try {
      await restoreSafetyBackup(id);
      await refreshData();
      await loadSafety();
      showToast(t('toastRestored'), 'success');
    } catch {
      showToast(t('errGeneric'), 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleDownloadSafety = (record: SafetyBackupRecord) => {
    const parsed = validateBackupJson(record.payloadJson);
    if (parsed.valid && parsed.payload) {
      downloadBackupFile(parsed.payload);
    }
  };

  return (
    <div className="stack-lg">
      <div className="page-header">
        <div>
          <h1 className="page-title">{t('backupTitle')}</h1>
          <p className="page-subtitle">{t('backupSubtitle')}</p>
        </div>
      </div>

      {/* Protection guarantees */}
      <div className="card card-highlight stack-sm">
        <div className="row-nowrap" style={{ gap: '8px' }}>
          <IconShield size={20} className="text-primary" />
          <strong>{t('backupProtectionRulesTitle')}</strong>
        </div>
        <ul style={{ margin: 0, paddingInlineStart: '1.25rem', color: 'var(--color-text-secondary)', fontSize: '0.88rem' }}>
          <li>{t('backupProtectionRule1')}</li>
          <li>{t('backupProtectionRule2')}</li>
          <li>{t('backupProtectionRule3')}</li>
          <li>{t('backupProtectionRule4')}</li>
        </ul>
      </div>

      {/* Export */}
      <section className="card stack">
        <h2 className="section-title">{t('backupExportTitle')}</h2>
        <p className="text-secondary">{t('backupExportDesc')}</p>
        <p className="text-muted">
          {t('backupLastDate', {
            date: settings.lastBackupAt
              ? formatDateTime(settings.lastBackupAt, language)
              : t('backupNever'),
          })}
        </p>
        <div>
          <button
            type="button"
            className="btn btn-primary"
            disabled={busy}
            onClick={() => void handleExport()}
          >
            <IconDownload size={18} />
            {t('backupExportBtn')}
          </button>
        </div>
      </section>

      {/* Import */}
      <section className="card stack">
        <h2 className="section-title">{t('backupImportTitle')}</h2>
        <p className="text-secondary">{t('backupImportDesc')}</p>
        <div>
          <label className="btn btn-secondary">
            <IconUpload size={18} />
            {t('backupChooseFile')}
            <input
              type="file"
              accept=".json,application/json"
              className="sr-only"
              onChange={(e) => void handleFileChange(e.target.files?.[0] ?? null)}
            />
          </label>
        </div>

        {validation && !validation.valid && (
          <div className="card card-danger stack-sm">
            <div className="row-nowrap" style={{ gap: '8px' }}>
              <IconAlertCircle size={18} />
              <strong>{t('backupValidationErr')}</strong>
            </div>
            <ul style={{ margin: 0, paddingInlineStart: '1.2rem', fontSize: '0.82rem' }}>
              {validation.errors.slice(0, 6).map((err, i) => (
                <li key={i}>{err}</li>
              ))}
            </ul>
          </div>
        )}

        {validation?.valid && preview && (
          <div className="card card-subtle stack">
            <div className="row-nowrap" style={{ gap: '8px', color: 'var(--color-easy)' }}>
              <IconCheck size={18} />
              <strong>{t('backupValidationOk')}</strong>
            </div>

            {!validation.checksumMatched && (
              <p className="text-danger" style={{ fontSize: '0.82rem' }}>
                {t('backupChecksumWarning')}
              </p>
            )}

            <h3 className="section-title">{t('backupPreviewTitle')}</h3>
            <div className="grid grid-4" style={{ gap: '0.5rem' }}>
              <PreviewStat label={t('backupPreviewChildren')} added={preview.newRecords.children} dup={preview.duplicateRecords.children} t={t} />
              <PreviewStat label={t('backupPreviewSubjects')} added={preview.newRecords.subjects} dup={preview.duplicateRecords.subjects} t={t} />
              <PreviewStat label={t('backupPreviewLessons')} added={preview.newRecords.lessons} dup={preview.duplicateRecords.lessons} t={t} />
              <PreviewStat label={t('backupPreviewLogs')} added={preview.newRecords.revisionLogs} dup={preview.duplicateRecords.revisionLogs} t={t} />
            </div>

            <div className="stack-sm">
              <label className="item-card" style={{ cursor: 'pointer', padding: '0.85rem' }}>
                <div className="row-nowrap" style={{ gap: '10px' }}>
                  <input
                    type="radio"
                    name="import-mode"
                    checked={importMode === 'merge'}
                    onChange={() => setImportMode('merge')}
                  />
                  <div>
                    <strong>{t('backupModeMerge')}</strong>
                    <p className="text-muted">{t('backupModeMergeDesc')}</p>
                  </div>
                </div>
              </label>

              <label className="item-card" style={{ cursor: 'pointer', padding: '0.85rem' }}>
                <div className="row-nowrap" style={{ gap: '10px' }}>
                  <input
                    type="radio"
                    name="import-mode"
                    checked={importMode === 'replace'}
                    onChange={() => setImportMode('replace')}
                  />
                  <div>
                    <strong>{t('backupModeReplace')}</strong>
                    <p className="text-muted">{t('backupModeReplaceDesc')}</p>
                  </div>
                </div>
              </label>
            </div>

            <div>
              <button
                type="button"
                className="btn btn-primary"
                disabled={busy}
                onClick={() => {
                  if (importMode === 'replace') {
                    setConfirmReplaceOpen(true);
                  } else {
                    void executeImport();
                  }
                }}
              >
                {t('backupImportConfirmBtn')}
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Safety snapshots */}
      <section className="card stack">
        <div className="row-between">
          <div>
            <h2 className="section-title">{t('backupSafetyTitle')}</h2>
            <p className="text-muted">{t('backupSafetyDesc')}</p>
          </div>
          <button
            type="button"
            className="btn btn-secondary btn-sm"
            disabled={busy}
            onClick={() => void handleCreateManualSafety()}
          >
            {t('backupSafetyCreateManual')}
          </button>
        </div>

        {safetyBackups.length === 0 ? (
          <p className="text-muted">{t('backupSafetyEmpty')}</p>
        ) : (
          <div className="stack-sm">
            {safetyBackups.map((record) => (
              <div key={record.id} className="item-card" style={{ padding: '0.85rem' }}>
                <div className="row-between">
                  <div>
                    <div style={{ fontWeight: 600 }}>
                      {formatDateTime(record.createdAt, language)}
                    </div>
                    <div className="text-muted tabular-nums">
                      {t('backupPreviewChildren')}: {record.counts.children} ·{' '}
                      {t('backupPreviewSubjects')}: {record.counts.subjects} ·{' '}
                      {t('backupPreviewLessons')}: {record.counts.lessons} ·{' '}
                      {t('backupPreviewLogs')}: {record.counts.revisionLogs}
                    </div>
                  </div>
                  <div className="row">
                    <button
                      type="button"
                      className="btn btn-ghost btn-sm"
                      onClick={() => handleDownloadSafety(record)}
                    >
                      <IconDownload size={14} />
                      {t('backupSafetyDownloadBtn')}
                    </button>
                    <button
                      type="button"
                      className="btn btn-secondary btn-sm"
                      disabled={busy}
                      onClick={() => void handleRestoreSafety(record.id)}
                    >
                      {t('backupSafetyRestoreBtn')}
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <ConfirmDialog
        open={confirmReplaceOpen}
        title={t('backupModeReplace')}
        message={t('backupReplaceConfirm')}
        confirmLabel={t('confirm')}
        cancelLabel={t('cancel')}
        danger
        onConfirm={() => void executeImport()}
        onCancel={() => setConfirmReplaceOpen(false)}
      />
    </div>
  );
}

function PreviewStat({
  label,
  added,
  dup,
  t,
}: {
  label: string;
  added: number;
  dup: number;
  t: (k: 'backupNewCount' | 'backupDupCount', v: Record<string, number>) => string;
}) {
  return (
    <div className="kpi-card" style={{ padding: '0.75rem' }}>
      <span className="kpi-label">{label}</span>
      <span style={{ fontWeight: 700, fontSize: '0.92rem' }} className="tabular-nums">
        {t('backupNewCount', { count: added })}
      </span>
      <span className="text-muted tabular-nums" style={{ fontSize: '0.74rem' }}>
        {t('backupDupCount', { count: dup })}
      </span>
    </div>
  );
}
