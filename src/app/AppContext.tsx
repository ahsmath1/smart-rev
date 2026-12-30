import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  DEFAULT_REVISION_INTERVALS,
  type AppSettings,
  type AppSpace,
  type ChildProfile,
  type DailyPlan,
  type Language,
  type Lesson,
  type RevisionLog,
  type Subject,
} from '../shared/types/domain';
import { getTodayISO } from '../shared/utils/date';
import { createId, hashLocalPin } from '../shared/utils/id';
import { listChildren } from '../modules/children';
import { buildDailyPlan, computeSpentTodayMinutes } from '../modules/daily-planner';
import { translate, type TranslationKey, type Translator } from '../modules/i18n';
import { listLessonsByChild } from '../modules/lessons';
import { listRevisionLogsByChild } from '../modules/revision-history';
import {
  applyDocumentLanguage,
  loadAppSettings,
  setActiveChildSetting,
  setActiveSpaceSetting,
  setLanguageSetting,
} from '../modules/settings';
import { computeChildStatistics, type ChildStatistics } from '../modules/statistics';
import { listSubjectsByChild } from '../modules/subjects';

export type AppRoute =
  | 'dashboard'
  | 'planner'
  | 'lessons'
  | 'subjects'
  | 'history'
  | 'stats'
  | 'children'
  | 'settings'
  | 'backup'
  | 'more'
  | 'child-home'
  | 'session'
  | 'quiz';

const VALID_ROUTES: readonly AppRoute[] = [
  'dashboard',
  'planner',
  'lessons',
  'subjects',
  'history',
  'stats',
  'children',
  'settings',
  'backup',
  'more',
  'child-home',
  'session',
  'quiz',
];

function parseHashRoute(): AppRoute {
  if (typeof window === 'undefined') return 'dashboard';
  const cleaned = window.location.hash.replace(/^#\/?/, '').trim();
  if ((VALID_ROUTES as readonly string[]).includes(cleaned)) {
    return cleaned as AppRoute;
  }
  return 'dashboard';
}

interface ToastMessage {
  id: string;
  text: string;
  tone: 'default' | 'success' | 'error';
}

interface BeforeInstallPromptEvent extends Event {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: 'accepted' | 'dismissed' }>;
}

interface AppContextValue {
  loading: boolean;
  today: string;
  route: AppRoute;
  navigate: (route: AppRoute) => void;
  settings: AppSettings;
  language: Language;
  t: Translator;
  isOnline: boolean;
  canInstallPwa: boolean;
  installPwa: () => Promise<void>;
  childrenProfiles: ChildProfile[];
  activeChild: ChildProfile | null;
  subjects: Subject[];
  lessons: Lesson[];
  revisionLogs: RevisionLog[];
  dailyPlan: DailyPlan;
  stats: ChildStatistics;
  switchLanguage: (lang: Language) => Promise<void>;
  selectActiveChild: (childId: string) => Promise<void>;
  switchSpace: (space: AppSpace) => Promise<void>;
  refreshData: () => Promise<void>;
  showToast: (text: string, tone?: ToastMessage['tone']) => void;
  pinModalOpen: boolean;
  submitParentPin: (pin: string) => boolean;
  closePinModal: () => void;
  mapDomainError: (err: unknown) => string;
  activeQuizLessonId: string | null;
  openQuizForLesson: (lessonId: string) => void;
}

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [loading, setLoading] = useState(true);
  const [today, setToday] = useState(() => getTodayISO());
  const [route, setRoute] = useState<AppRoute>(() => parseHashRoute());
  const [settings, setSettings] = useState<AppSettings>({
    language: 'fr',
    activeChildId: null,
    activeSpace: 'parent',
    parentPinHash: null,
    lastBackupAt: null,
  });
  const [childrenProfiles, setChildrenProfiles] = useState<ChildProfile[]>([]);
  const [subjects, setSubjects] = useState<Subject[]>([]);
  const [lessons, setLessons] = useState<Lesson[]>([]);
  const [revisionLogs, setRevisionLogs] = useState<RevisionLog[]>([]);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true,
  );
  const [installEvent, setInstallEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [toasts, setToasts] = useState<ToastMessage[]>([]);
  const [pinModalOpen, setPinModalOpen] = useState(false);
  const [activeQuizLessonId, setActiveQuizLessonId] = useState<string | null>(null);

  const showToast = useCallback((text: string, tone: ToastMessage['tone'] = 'default') => {
    const id = createId('toast');
    setToasts((prev) => [...prev, { id, text, tone }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((item) => item.id !== id));
    }, 3400);
  }, []);

  const t = useCallback<Translator>(
    (key: TranslationKey, vars?: Record<string, string | number>) =>
      translate(settings.language, key, vars),
    [settings.language],
  );

  const mapDomainError = useCallback(
    (err: unknown): string => {
      const code = err instanceof Error ? err.message : '';
      switch (code) {
        case 'CHILD_NAME_REQUIRED':
          return t('errChildNameRequired');
        case 'SUBJECT_NAME_REQUIRED':
          return t('errSubjectNameRequired');
        case 'LESSON_TITLE_REQUIRED':
          return t('errLessonTitleRequired');
        case 'SUBJECT_NOT_FOUND':
          return t('errLessonSubjectRequired');
        case 'INVALID_DAILY_BUDGET':
          return t('errInvalidBudget');
        case 'INVALID_DEFAULT_DURATION':
        case 'INVALID_LESSON_DURATION':
          return t('errInvalidDuration');
        case 'INVALID_STUDY_DATE':
          return t('errInvalidDate');
        case 'INVALID_INTERVALS':
          return t('errInvalidIntervals');
        default:
          return t('errGeneric');
      }
    },
    [t],
  );

  const navigate = useCallback((nextRoute: AppRoute) => {
    setRoute(nextRoute);
    if (typeof window !== 'undefined') {
      const targetHash = `#/${nextRoute}`;
      if (window.location.hash !== targetHash) {
        window.location.hash = targetHash;
      }
      window.scrollTo({ top: 0, behavior: 'auto' });
    }
  }, []);

  const openQuizForLesson = useCallback(
    (lessonId: string) => {
      setActiveQuizLessonId(lessonId);
      navigate('quiz');
    },
    [navigate],
  );

  const refreshData = useCallback(async () => {
    const [loadedSettings, allChildren] = await Promise.all([
      loadAppSettings(),
      listChildren(undefined, true),
    ]);

    applyDocumentLanguage(loadedSettings.language);
    setToday(getTodayISO());

    const activePool = allChildren.filter((c) => !c.archived);
    let resolvedChildId = loadedSettings.activeChildId;
    if (!resolvedChildId || !allChildren.some((c) => c.id === resolvedChildId && !c.archived)) {
      resolvedChildId = activePool[0]?.id ?? null;
      if (resolvedChildId !== loadedSettings.activeChildId) {
        await setActiveChildSetting(resolvedChildId);
      }
    }

    const updatedSettings: AppSettings = {
      ...loadedSettings,
      activeChildId: resolvedChildId,
    };

    setSettings(updatedSettings);
    setChildrenProfiles(allChildren);

    if (resolvedChildId) {
      const [childSubjects, childLessons, childLogs] = await Promise.all([
        listSubjectsByChild(resolvedChildId, undefined, true),
        listLessonsByChild(resolvedChildId, undefined, true),
        listRevisionLogsByChild(resolvedChildId),
      ]);
      setSubjects(childSubjects);
      setLessons(childLessons);
      setRevisionLogs(childLogs);
    } else {
      setSubjects([]);
      setLessons([]);
      setRevisionLogs([]);
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    refreshData()
      .catch((err) => {
        console.error('Failed to initialize SMART REVISION database:', err);
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [refreshData]);

  // Listen to hash changes (browser back/forward)
  useEffect(() => {
    const onHash = () => setRoute(parseHashRoute());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);

  // Online/Offline status + PWA install prompt
  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    const onBeforeInstall = (e: Event) => {
      e.preventDefault();
      setInstallEvent(e as BeforeInstallPromptEvent);
    };
    const onInstalled = () => setInstallEvent(null);

    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onInstalled);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onInstalled);
    };
  }, []);

  const installPwa = useCallback(async () => {
    if (!installEvent) return;
    await installEvent.prompt();
    await installEvent.userChoice;
    setInstallEvent(null);
  }, [installEvent]);

  const switchLanguage = useCallback(
    async (lang: Language) => {
      await setLanguageSetting(lang);
      setSettings((prev) => ({ ...prev, language: lang }));
      showToast(translate(lang, 'toastLanguageChanged'), 'success');
    },
    [showToast],
  );

  const selectActiveChild = useCallback(
    async (childId: string) => {
      await setActiveChildSetting(childId);
      await refreshData();
    },
    [refreshData],
  );

  const switchSpace = useCallback(
    async (space: AppSpace) => {
      if (space === 'parent' && settings.activeSpace === 'child' && settings.parentPinHash) {
        setPinModalOpen(true);
        return;
      }
      await setActiveSpaceSetting(space);
      setSettings((prev) => ({ ...prev, activeSpace: space }));
      navigate(space === 'child' ? 'child-home' : 'dashboard');
    },
    [navigate, settings.activeSpace, settings.parentPinHash],
  );

  const submitParentPin = useCallback(
    (pin: string): boolean => {
      if (!settings.parentPinHash) return true;
      if (hashLocalPin(pin) === settings.parentPinHash) {
        setPinModalOpen(false);
        void setActiveSpaceSetting('parent').then(() => {
          setSettings((prev) => ({ ...prev, activeSpace: 'parent' }));
          navigate('dashboard');
        });
        return true;
      }
      return false;
    },
    [navigate, settings.parentPinHash],
  );

  const closePinModal = useCallback(() => setPinModalOpen(false), []);

  const activeChild = useMemo(() => {
    if (!settings.activeChildId) return null;
    return childrenProfiles.find((c) => c.id === settings.activeChildId) ?? null;
  }, [childrenProfiles, settings.activeChildId]);

  const dailyPlan = useMemo<DailyPlan>(() => {
    const budget = activeChild?.dailyBudgetMinutes ?? 30;
    const archivedSubjectIds = new Set(subjects.filter((s) => s.archived).map((s) => s.id));
    const spentTodayMinutes = activeChild
      ? computeSpentTodayMinutes(revisionLogs, activeChild.id, today)
      : 0;

    return buildDailyPlan({
      lessons,
      dailyBudgetMinutes: budget,
      today,
      archivedSubjectIds,
      spentTodayMinutes,
    });
  }, [activeChild, lessons, revisionLogs, subjects, today]);

  const stats = useMemo<ChildStatistics>(() => {
    return computeChildStatistics({
      today,
      subjects,
      lessons,
      logs: revisionLogs,
      intervals: activeChild?.revisionIntervals ?? [...DEFAULT_REVISION_INTERVALS],
      dailyPlan,
    });
  }, [activeChild, dailyPlan, lessons, revisionLogs, subjects, today]);

  const value: AppContextValue = {
    loading,
    today,
    route,
    navigate,
    settings,
    language: settings.language,
    t,
    isOnline,
    canInstallPwa: installEvent !== null,
    installPwa,
    childrenProfiles,
    activeChild,
    subjects,
    lessons,
    revisionLogs,
    dailyPlan,
    stats,
    switchLanguage,
    selectActiveChild,
    switchSpace,
    refreshData,
    showToast,
    pinModalOpen,
    submitParentPin,
    closePinModal,
    mapDomainError,
    activeQuizLessonId,
    openQuizForLesson,
  };

  return (
    <AppContext.Provider value={value}>
      {children}
      <div className="toast-container" aria-live="polite">
        {toasts.map((toast) => (
          <div
            key={toast.id}
            className={`toast ${toast.tone === 'success' ? 'toast-success' : toast.tone === 'error' ? 'toast-error' : ''}`}
          >
            {toast.text}
          </div>
        ))}
      </div>
    </AppContext.Provider>
  );
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
