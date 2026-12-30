import { AppProvider, useApp } from './app/AppContext';
import { AppShell } from './app/AppShell';
import { OnboardingView } from './app/OnboardingView';
import { BackupPage } from './pages/BackupPage';
import { ChildHomePage } from './pages/ChildHomePage';
import { ChildrenPage } from './pages/ChildrenPage';
import { DailyPlannerPage } from './pages/DailyPlannerPage';
import { HistoryPage } from './pages/HistoryPage';
import { LessonsPage } from './pages/LessonsPage';
import { MoreMenuPage } from './pages/MoreMenuPage';
import { ParentDashboardPage } from './pages/ParentDashboardPage';
import { QuizPage } from './pages/QuizPage';
import { RevisionSessionPage } from './pages/RevisionSessionPage';
import { SettingsPage } from './pages/SettingsPage';
import { StatsPage } from './pages/StatsPage';
import { SubjectsPage } from './pages/SubjectsPage';

function AppRouter() {
  const { loading, activeChild, settings, route, t } = useApp();

  if (loading) {
    return (
      <div className="onboarding-shell">
        <p className="text-secondary">{t('loading')}</p>
      </div>
    );
  }

  if (!activeChild) {
    return <OnboardingView />;
  }

  const renderPage = () => {
    if (route === 'session') return <RevisionSessionPage />;
    if (route === 'quiz') return <QuizPage />;
    if (route === 'history') return <HistoryPage />;

    if (settings.activeSpace === 'child') {
      return <ChildHomePage />;
    }

    switch (route) {
      case 'planner':
        return <DailyPlannerPage />;
      case 'lessons':
        return <LessonsPage />;
      case 'subjects':
        return <SubjectsPage />;
      case 'stats':
        return <StatsPage />;
      case 'children':
        return <ChildrenPage />;
      case 'settings':
        return <SettingsPage />;
      case 'backup':
        return <BackupPage />;
      case 'more':
        return <MoreMenuPage />;
      case 'child-home':
        return <ChildHomePage />;
      case 'dashboard':
      default:
        return <ParentDashboardPage />;
    }
  };

  return <AppShell>{renderPage()}</AppShell>;
}

export function App() {
  return (
    <AppProvider>
      <AppRouter />
    </AppProvider>
  );
}

export default App;
