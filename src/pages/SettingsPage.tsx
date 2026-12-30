import { useEffect, useState, type FormEvent } from 'react';
import {
  DEFAULT_REVISION_INTERVALS,
  type Language,
} from '../shared/types/domain';
import {
  DEFAULT_AI_PROVIDER_SETTINGS,
  type AIProviderSettings,
  type AIProviderType,
  type QuizLengthPreset,
} from '../shared/types/quiz';
import { hashLocalPin } from '../shared/utils/id';
import { IconDownload, IconPlus, IconShield, IconX } from '../shared/ui/Icons';
import { updateChild } from '../modules/children';
import { isStoragePersisted, requestPersistentStorage } from '../modules/database';
import { SUPPORTED_LANGUAGES } from '../modules/i18n';
import { loadQuizSettings, saveQuizSettings } from '../modules/quiz';
import { describeIntervalCycle } from '../modules/revision-engine';
import { setParentPinHashSetting } from '../modules/settings';
import { useApp } from '../app/AppContext';

export function SettingsPage() {
  const {
    t,
    language,
    switchLanguage,
    activeChild,
    settings,
    isOnline,
    canInstallPwa,
    installPwa,
    refreshData,
    showToast,
    mapDomainError,
  } = useApp();

  const [budget, setBudget] = useState(String(activeChild?.dailyBudgetMinutes ?? 30));
  const [defaultDuration, setDefaultDuration] = useState(
    String(activeChild?.defaultLessonDurationMinutes ?? 5),
  );
  const [intervals, setIntervals] = useState<number[]>(
    activeChild?.revisionIntervals ?? [...DEFAULT_REVISION_INTERVALS],
  );
  const [newInterval, setNewInterval] = useState('45');
  const [childError, setChildError] = useState<string | null>(null);
  const [savingChild, setSavingChild] = useState(false);

  const [pinInput, setPinInput] = useState('');
  const [persisted, setPersisted] = useState<boolean>(false);
  const [quizCfg, setQuizCfg] = useState<AIProviderSettings>(DEFAULT_AI_PROVIDER_SETTINGS);
  const [savingQuizCfg, setSavingQuizCfg] = useState(false);

  useEffect(() => {
    void loadQuizSettings().then(setQuizCfg);
  }, []);

  const handleSaveQuizSettings = async (e: FormEvent) => {
    e.preventDefault();
    setSavingQuizCfg(true);
    try {
      const saved = await saveQuizSettings({
        provider: quizCfg.provider,
        enabled: quizCfg.provider !== 'disabled',
        baseUrl: quizCfg.baseUrl.trim(),
        model: quizCfg.model.trim(),
        apiKey: quizCfg.apiKey.trim(),
        defaultQuizLength: quizCfg.defaultQuizLength,
        thresholds: {
          masteredMin: Math.min(100, Math.max(50, Math.trunc(quizCfg.thresholds.masteredMin))),
          consolidatingMin: Math.min(
            99,
            Math.max(20, Math.trunc(quizCfg.thresholds.consolidatingMin)),
          ),
          minQuestionsForJudgement: Math.min(
            10,
            Math.max(1, Math.trunc(quizCfg.thresholds.minQuestionsForJudgement)),
          ),
        },
      });
      setQuizCfg(saved);
      showToast(t('toastSaved'), 'success');
    } catch {
      showToast(t('errGeneric'), 'error');
    } finally {
      setSavingQuizCfg(false);
    }
  };

  useEffect(() => {
    if (!activeChild) return;
    setBudget(String(activeChild.dailyBudgetMinutes));
    setDefaultDuration(String(activeChild.defaultLessonDurationMinutes));
    setIntervals([...activeChild.revisionIntervals]);
  }, [activeChild]);

  useEffect(() => {
    void isStoragePersisted().then(setPersisted);
  }, []);

  const handleSaveChildSettings = async (e: FormEvent) => {
    e.preventDefault();
    if (!activeChild) return;
    setChildError(null);
    setSavingChild(true);
    try {
      await updateChild(activeChild.id, {
        dailyBudgetMinutes: Number(budget),
        defaultLessonDurationMinutes: Number(defaultDuration),
        revisionIntervals: intervals,
      });
      await refreshData();
      showToast(t('toastSaved'), 'success');
    } catch (err) {
      setChildError(mapDomainError(err));
    } finally {
      setSavingChild(false);
    }
  };

  const handleAddInterval = () => {
    const val = Number(newInterval);
    if (!Number.isInteger(val) || val < 1 || val > 365) {
      setChildError(t('errInvalidIntervals'));
      return;
    }
    setChildError(null);
    setIntervals((prev) => [...prev, val]);
  };

  const handleRemoveInterval = (index: number) => {
    if (intervals.length <= 1) return;
    setIntervals((prev) => prev.filter((_, idx) => idx !== index));
  };

  const handleEnablePin = async (e: FormEvent) => {
    e.preventDefault();
    if (pinInput.trim().length < 2) return;
    await setParentPinHashSetting(hashLocalPin(pinInput));
    setPinInput('');
    await refreshData();
    showToast(t('settingsPinSaved'), 'success');
  };

  const handleDisablePin = async () => {
    await setParentPinHashSetting(null);
    await refreshData();
    showToast(t('toastSaved'), 'success');
  };

  const handleRequestPersistence = async () => {
    const res = await requestPersistentStorage();
    setPersisted(res === 'granted');
    showToast(res === 'granted' ? t('settingsStoragePersisted') : t('settingsStorageStandard'));
  };

  return (
    <div className="stack-lg">
      <div className="page-header">
        <div>
          <h1 className="page-title">{t('settingsTitle')}</h1>
          <p className="page-subtitle">{t('settingsSubtitle')}</p>
        </div>
      </div>

      {/* Language */}
      <section className="card stack">
        <div>
          <h2 className="section-title">{t('settingsLanguageTitle')}</h2>
          <p className="text-muted">{t('settingsLanguageDesc')}</p>
        </div>
        <div className="row">
          {SUPPORTED_LANGUAGES.map((lang) => (
            <button
              key={lang.code}
              type="button"
              className={`btn ${language === lang.code ? 'btn-primary' : 'btn-secondary'}`}
              onClick={() => void switchLanguage(lang.code as Language)}
            >
              {lang.label}
            </button>
          ))}
        </div>
      </section>

      {/* Active Child Schedule & Intervals */}
      {activeChild && (
        <form className="card stack" onSubmit={(e) => void handleSaveChildSettings(e)}>
          <div>
            <h2 className="section-title">
              {t('settingsChildConfigTitle', { name: activeChild.name })}
            </h2>
            <p className="text-muted">{t('settingsChildConfigDesc')}</p>
          </div>

          <div className="grid grid-2" style={{ gap: '0.75rem' }}>
            <div className="field">
              <label className="field-label" htmlFor="set-budget">
                {t('childBudgetLabel')}
              </label>
              <input
                id="set-budget"
                type="number"
                min={1}
                max={480}
                className="input tabular-nums"
                value={budget}
                onChange={(e) => setBudget(e.target.value)}
              />
            </div>

            <div className="field">
              <label className="field-label" htmlFor="set-default-dur">
                {t('childDefaultDurationLabel')}
              </label>
              <input
                id="set-default-dur"
                type="number"
                min={1}
                max={240}
                className="input tabular-nums"
                value={defaultDuration}
                onChange={(e) => setDefaultDuration(e.target.value)}
              />
            </div>
          </div>

          <hr className="divider" />

          <div className="stack-sm">
            <h3 className="section-title">{t('settingsIntervalsTitle')}</h3>
            <p className="text-muted">{t('settingsIntervalsDesc')}</p>

            <div className="interval-chips">
              {intervals.map((days, idx) => (
                <span key={`${days}-${idx}`} className="row-nowrap" style={{ gap: '4px' }}>
                  <span className="interval-chip tabular-nums">
                    {t('dayPrefix')}+{days}
                    {intervals.length > 1 && (
                      <button
                        type="button"
                        onClick={() => handleRemoveInterval(idx)}
                        aria-label={t('delete')}
                        style={{
                          border: 0,
                          background: 'transparent',
                          padding: 0,
                          display: 'inline-flex',
                          color: 'inherit',
                        }}
                      >
                        <IconX size={13} />
                      </button>
                    )}
                  </span>
                  {idx < intervals.length - 1 && <span className="interval-arrow">→</span>}
                </span>
              ))}
            </div>

            <p className="text-muted">
              {t('settingsIntervalsPreview', { cycle: describeIntervalCycle(intervals) })}
            </p>

            <div className="row">
              <input
                type="number"
                min={1}
                max={365}
                className="input tabular-nums"
                style={{ width: '110px' }}
                value={newInterval}
                onChange={(e) => setNewInterval(e.target.value)}
                aria-label={t('settingsAddInterval')}
              />
              <button type="button" className="btn btn-secondary btn-sm" onClick={handleAddInterval}>
                <IconPlus size={15} />
                {t('settingsAddInterval')}
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => setIntervals([...DEFAULT_REVISION_INTERVALS])}
              >
                {t('settingsResetIntervals')}
              </button>
            </div>
          </div>

          {childError && <p className="field-error">{childError}</p>}

          <div>
            <button type="submit" className="btn btn-primary" disabled={savingChild}>
              {t('save')}
            </button>
          </div>
        </form>
      )}

      {/* Smart Quiz & AI Provider Configuration */}
      <form className="card stack" onSubmit={(e) => void handleSaveQuizSettings(e)}>
        <div>
          <h2 className="section-title">{t('quizSettingsTitle')}</h2>
          <p className="text-muted">{t('quizSettingsDesc')}</p>
        </div>

        <div className="grid grid-2" style={{ gap: '0.75rem' }}>
          <div className="field">
            <label className="field-label" htmlFor="quiz-default-len">
              {t('quizSettingsDefaultLen')}
            </label>
            <select
              id="quiz-default-len"
              className="select"
              value={quizCfg.defaultQuizLength}
              onChange={(e) =>
                setQuizCfg((prev) => ({
                  ...prev,
                  defaultQuizLength: Number(e.target.value) as QuizLengthPreset,
                }))
              }
            >
              <option value={5}>{t('quizLengthShort')}</option>
              <option value={8}>{t('quizLengthMedium')}</option>
              <option value={12}>{t('quizLengthFull')}</option>
            </select>
          </div>

          <div className="field">
            <label className="field-label" htmlFor="quiz-min-q">
              {t('quizSettingsMinQuestions')}
            </label>
            <input
              id="quiz-min-q"
              type="number"
              min={1}
              max={10}
              className="input tabular-nums"
              value={quizCfg.thresholds.minQuestionsForJudgement}
              onChange={(e) =>
                setQuizCfg((prev) => ({
                  ...prev,
                  thresholds: {
                    ...prev.thresholds,
                    minQuestionsForJudgement: Number(e.target.value),
                  },
                }))
              }
            />
          </div>
        </div>

        <div className="grid grid-2" style={{ gap: '0.75rem' }}>
          <div className="field">
            <label className="field-label" htmlFor="quiz-mastered-min">
              {t('quizSettingsMasteredMin')}
            </label>
            <input
              id="quiz-mastered-min"
              type="number"
              min={50}
              max={100}
              className="input tabular-nums"
              value={quizCfg.thresholds.masteredMin}
              onChange={(e) =>
                setQuizCfg((prev) => ({
                  ...prev,
                  thresholds: { ...prev.thresholds, masteredMin: Number(e.target.value) },
                }))
              }
            />
          </div>

          <div className="field">
            <label className="field-label" htmlFor="quiz-consol-min">
              {t('quizSettingsConsolidatingMin')}
            </label>
            <input
              id="quiz-consol-min"
              type="number"
              min={20}
              max={99}
              className="input tabular-nums"
              value={quizCfg.thresholds.consolidatingMin}
              onChange={(e) =>
                setQuizCfg((prev) => ({
                  ...prev,
                  thresholds: { ...prev.thresholds, consolidatingMin: Number(e.target.value) },
                }))
              }
            />
          </div>
        </div>

        <hr className="divider" />

        <div className="field">
          <label className="field-label" htmlFor="quiz-ai-provider">
            {t('quizSettingsAIProvider')}
          </label>
          <select
            id="quiz-ai-provider"
            className="select"
            value={quizCfg.provider}
            onChange={(e) => {
              const provider = e.target.value as AIProviderType;
              setQuizCfg((prev) => ({
                ...prev,
                provider,
                enabled: provider !== 'disabled',
                baseUrl:
                  provider === 'openrouter'
                    ? 'https://openrouter.ai/api/v1/chat/completions'
                    : prev.baseUrl,
              }));
            }}
          >
            <option value="disabled">{t('quizSettingsAIDisabled')}</option>
            <option value="openrouter">{t('quizSettingsAIOpenRouter')}</option>
            <option value="openai_compatible">{t('quizSettingsAICompatible')}</option>
          </select>
        </div>

        {quizCfg.provider !== 'disabled' && (
          <div className="stack-sm">
            <div className="field">
              <label className="field-label" htmlFor="quiz-ai-url">
                {t('quizSettingsAIEndpoint')}
              </label>
              <input
                id="quiz-ai-url"
                type="url"
                className="input"
                value={quizCfg.baseUrl}
                onChange={(e) => setQuizCfg((prev) => ({ ...prev, baseUrl: e.target.value }))}
              />
            </div>

            <div className="grid grid-2" style={{ gap: '0.75rem' }}>
              <div className="field">
                <label className="field-label" htmlFor="quiz-ai-model">
                  {t('quizSettingsAIModel')}
                </label>
                <input
                  id="quiz-ai-model"
                  type="text"
                  className="input"
                  value={quizCfg.model}
                  onChange={(e) => setQuizCfg((prev) => ({ ...prev, model: e.target.value }))}
                />
              </div>

              <div className="field">
                <label className="field-label" htmlFor="quiz-ai-key">
                  {t('quizSettingsAIKey')}
                </label>
                <input
                  id="quiz-ai-key"
                  type="password"
                  className="input"
                  autoComplete="off"
                  value={quizCfg.apiKey}
                  onChange={(e) => setQuizCfg((prev) => ({ ...prev, apiKey: e.target.value }))}
                />
              </div>
            </div>
          </div>
        )}

        <p className="text-muted" style={{ fontSize: '0.8rem' }}>
          {t('quizSettingsAIPrivacyNote')}
        </p>
        <p className="text-muted" style={{ fontSize: '0.8rem' }}>
          {t('quizSettingsAIOfflineNote')}
        </p>

        <div>
          <button type="submit" className="btn btn-primary" disabled={savingQuizCfg}>
            {t('save')}
          </button>
        </div>
      </form>

      {/* Optional Local Parent PIN */}
      <section className="card stack">
        <div>
          <h2 className="section-title">{t('settingsPinTitle')}</h2>
          <p className="text-muted">{t('settingsPinDesc')}</p>
        </div>

        {settings.parentPinHash ? (
          <div className="row">
            <span className="badge badge-primary">{t('active')}</span>
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => void handleDisablePin()}
            >
              {t('settingsPinDisable')}
            </button>
          </div>
        ) : (
          <form className="row" onSubmit={(e) => void handleEnablePin(e)}>
            <input
              type="password"
              inputMode="numeric"
              className="input"
              style={{ maxWidth: '200px' }}
              placeholder={t('settingsPinPlaceholder')}
              value={pinInput}
              onChange={(e) => setPinInput(e.target.value)}
            />
            <button type="submit" className="btn btn-secondary" disabled={pinInput.trim().length < 2}>
              {t('settingsPinEnable')}
            </button>
          </form>
        )}
        <p className="text-muted" style={{ fontSize: '0.78rem' }}>
          {t('settingsPinLocalNote')}
        </p>
      </section>

      {/* PWA & Storage Status */}
      <section className="card stack">
        <h2 className="section-title">{t('settingsPwaTitle')}</h2>
        <div className="row-between">
          <span className="text-secondary">{t('settingsPwaStatus')}</span>
          <span className={`badge ${isOnline ? 'badge-easy' : 'badge-hard'}`}>
            {isOnline ? t('onlineStatus') : t('offlineStatus')}
          </span>
        </div>

        {canInstallPwa && (
          <div>
            <button type="button" className="btn btn-primary" onClick={() => void installPwa()}>
              <IconDownload size={16} />
              {t('installApp')}
            </button>
          </div>
        )}

        <hr className="divider" />

        <div className="row-between">
          <div className="row-nowrap" style={{ gap: '8px' }}>
            <IconShield size={18} className="text-primary" />
            <span className="text-secondary">
              {persisted ? t('settingsStoragePersisted') : t('settingsStorageStandard')}
            </span>
          </div>
          {!persisted && (
            <button
              type="button"
              className="btn btn-secondary btn-sm"
              onClick={() => void handleRequestPersistence()}
            >
              {t('settingsRequestPersist')}
            </button>
          )}
        </div>
      </section>
    </div>
  );
}
