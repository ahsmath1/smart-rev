import { useState, type FormEvent } from 'react';
import {
  AVATAR_COLORS,
  DEFAULT_DAILY_BUDGET_MINUTES,
  DEFAULT_LESSON_DURATION_MINUTES,
  DEFAULT_REVISION_INTERVALS,
  type Language,
} from '../shared/types/domain';
import { ColorPicker } from '../shared/ui/Components';
import { IconBookOpen, IconShield, IconUpload } from '../shared/ui/Icons';
import { createChild } from '../modules/children';
import { SUPPORTED_LANGUAGES } from '../modules/i18n';
import { importBackup, validateBackupJson } from '../modules/backup';
import { setActiveChildSetting } from '../modules/settings';
import { useApp } from '../app/AppContext';

export function OnboardingView() {
  const { t, language, switchLanguage, refreshData, showToast, mapDomainError } = useApp();
  const [name, setName] = useState('');
  const [avatarColor, setAvatarColor] = useState<string>(AVATAR_COLORS[0] ?? '#0F766E');
  const [budget, setBudget] = useState(String(DEFAULT_DAILY_BUDGET_MINUTES));
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    const parsedBudget = Number(budget);
    setBusy(true);
    try {
      const child = await createChild({
        name,
        avatarColor,
        dailyBudgetMinutes: parsedBudget,
        defaultLessonDurationMinutes: DEFAULT_LESSON_DURATION_MINUTES,
        revisionIntervals: [...DEFAULT_REVISION_INTERVALS],
      });
      await setActiveChildSetting(child.id);
      await refreshData();
      showToast(t('toastSaved'), 'success');
    } catch (err) {
      setError(mapDomainError(err));
    } finally {
      setBusy(false);
    }
  };

  const handleRestoreFile = async (file: File | null) => {
    if (!file) return;
    setError(null);
    setBusy(true);
    try {
      const text = await file.text();
      const validation = validateBackupJson(text);
      if (!validation.valid || !validation.payload) {
        setError(t('backupValidationErr'));
        return;
      }
      await importBackup(validation.payload, 'replace');
      await refreshData();
      showToast(t('toastImported'), 'success');
    } catch {
      setError(t('backupValidationErr'));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="onboarding-shell">
      <div className="onboarding-card">
        <div className="row-between">
          <div className="app-header-brand">
            <span className="app-brand-mark">
              <IconBookOpen size={20} />
            </span>
            <div className="app-brand-text">
              <span className="app-brand-title">{t('appName')}</span>
              <span className="app-brand-subtitle">{t('appTagline')}</span>
            </div>
          </div>

          <select
            className="select select-compact"
            aria-label={t('settingsLanguageTitle')}
            value={language}
            onChange={(e) => void switchLanguage(e.target.value as Language)}
          >
            {SUPPORTED_LANGUAGES.map((lang) => (
              <option key={lang.code} value={lang.code}>
                {lang.label}
              </option>
            ))}
          </select>
        </div>

        <div className="stack-sm">
          <h1 className="page-title">{t('onboardingTitle')}</h1>
          <p className="page-subtitle">{t('onboardingSubtitle')}</p>
        </div>

        <form className="stack" onSubmit={(e) => void handleSubmit(e)}>
          <h2 className="section-title">{t('onboardingFirstChildTitle')}</h2>

          <div className="field">
            <label className="field-label" htmlFor="onboarding-name">
              {t('childNameLabel')} *
            </label>
            <input
              id="onboarding-name"
              className="input"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder={t('childNamePlaceholder')}
              autoFocus
              required
            />
          </div>

          <div className="field">
            <label className="field-label" htmlFor="onboarding-budget">
              {t('childBudgetLabel')}
            </label>
            <input
              id="onboarding-budget"
              className="input tabular-nums"
              type="number"
              min={1}
              max={480}
              value={budget}
              onChange={(e) => setBudget(e.target.value)}
            />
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

          <button type="submit" className="btn btn-primary btn-lg btn-full" disabled={busy}>
            {t('onboardingCreateBtn')}
          </button>
        </form>

        <hr className="divider" />

        <div className="stack-sm" style={{ alignItems: 'center', textAlign: 'center' }}>
          <span className="text-muted">{t('onboardingOrRestore')}</span>
          <label className="btn btn-secondary btn-sm">
            <IconUpload size={16} />
            {t('onboardingRestoreBtn')}
            <input
              type="file"
              accept=".json,application/json"
              className="sr-only"
              onChange={(e) => void handleRestoreFile(e.target.files?.[0] ?? null)}
            />
          </label>
        </div>

        <div className="row" style={{ justifyContent: 'center', gap: '6px' }}>
          <IconShield size={15} className="text-primary" />
          <span className="text-muted" style={{ textAlign: 'center', fontSize: '0.78rem' }}>
            {t('onboardingPrivacyNote')}
          </span>
        </div>
      </div>
    </div>
  );
}
