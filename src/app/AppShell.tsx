import { useState, type FormEvent, type ReactNode } from 'react';
import type { Language } from '../shared/types/domain';
import { Avatar, Modal } from '../shared/ui/Components';
import {
  IconBarChart,
  IconBookOpen,
  IconCalendar,
  IconDatabase,
  IconFileText,
  IconHistory,
  IconHome,
  IconLayers,
  IconLock,
  IconMenu,
  IconSettings,
  IconUsers,
  IconWifiOff,
} from '../shared/ui/Icons';
import { SUPPORTED_LANGUAGES } from '../modules/i18n';
import { useApp, type AppRoute } from './AppContext';

export function AppShell({ children }: { children: ReactNode }) {
  const {
    t,
    language,
    switchLanguage,
    settings,
    switchSpace,
    route,
    navigate,
    isOnline,
    activeChild,
    childrenProfiles,
    selectActiveChild,
    pinModalOpen,
    submitParentPin,
    closePinModal,
  } = useApp();

  const [pinValue, setPinValue] = useState('');
  const [pinError, setPinError] = useState(false);

  const isChildSpace = settings.activeSpace === 'child';
  const activeProfiles = childrenProfiles.filter((c) => !c.archived);

  const handlePinSubmit = (e: FormEvent) => {
    e.preventDefault();
    const ok = submitParentPin(pinValue);
    if (!ok) {
      setPinError(true);
    } else {
      setPinError(false);
      setPinValue('');
    }
  };

  const parentSidebar = (
    <aside className="app-sidebar" aria-label="Navigation">
      <div className="sidebar-section-label">{t('navSectionManage')}</div>
      <SidebarItem route="dashboard" current={route} onClick={navigate} icon={<IconHome size={18} />} label={t('navDashboard')} />
      <SidebarItem route="planner" current={route} onClick={navigate} icon={<IconCalendar size={18} />} label={t('navPlanner')} />
      <SidebarItem route="lessons" current={route} onClick={navigate} icon={<IconFileText size={18} />} label={t('navLessons')} />
      <SidebarItem route="subjects" current={route} onClick={navigate} icon={<IconLayers size={18} />} label={t('navSubjects')} />

      <div className="sidebar-section-label">{t('navSectionTrack')}</div>
      <SidebarItem route="history" current={route} onClick={navigate} icon={<IconHistory size={18} />} label={t('navHistory')} />
      <SidebarItem route="stats" current={route} onClick={navigate} icon={<IconBarChart size={18} />} label={t('navStats')} />

      <div className="sidebar-section-label">{t('navSectionSystem')}</div>
      <SidebarItem route="children" current={route} onClick={navigate} icon={<IconUsers size={18} />} label={t('navChildren')} />
      <SidebarItem route="settings" current={route} onClick={navigate} icon={<IconSettings size={18} />} label={t('navSettings')} />
      <SidebarItem route="backup" current={route} onClick={navigate} icon={<IconDatabase size={18} />} label={t('navBackup')} />
    </aside>
  );

  const childSidebar = (
    <aside className="app-sidebar" aria-label="Navigation">
      <SidebarItem route="child-home" current={route} onClick={navigate} icon={<IconHome size={18} />} label={t('navChildHome')} />
      <SidebarItem route="history" current={route} onClick={navigate} icon={<IconHistory size={18} />} label={t('navHistory')} />
      <hr className="divider" style={{ marginBlock: '0.5rem' }} />
      <button
        type="button"
        className="sidebar-nav-item"
        onClick={() => void switchSpace('parent')}
      >
        <IconLock size={18} />
        <span>{t('childSwitchToParent')}</span>
      </button>
    </aside>
  );

  const showNavChrome = route !== 'session' && route !== 'quiz';

  return (
    <div className="app-shell">
      {!isOnline && (
        <div className="offline-banner" role="status">
          <IconWifiOff size={15} />
          <span>{t('offlineBanner')}</span>
        </div>
      )}

      <header className="app-header">
        <div className="app-header-brand">
          <span className="app-brand-mark">
            <IconBookOpen size={18} />
          </span>
          <div className="app-brand-text">
            <span className="app-brand-title">{t('appName')}</span>
            <span className="app-brand-subtitle">{t('appTagline')}</span>
          </div>
        </div>

        <div className="app-header-actions">
          {activeProfiles.length > 1 && activeChild && (
            <div className="row-nowrap">
              <select
                className="select select-compact"
                aria-label={t('switchChild')}
                value={activeChild.id}
                onChange={(e) => void selectActiveChild(e.target.value)}
              >
                {activeProfiles.map((child) => (
                  <option key={child.id} value={child.id}>
                    {child.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {activeProfiles.length === 1 && activeChild && (
            <span className="row-nowrap" style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
              <Avatar name={activeChild.name} color={activeChild.avatarColor} />
            </span>
          )}

          <div className="space-switch" role="group" aria-label="Space">
            <button
              type="button"
              className={`space-switch-btn ${!isChildSpace ? 'active' : ''}`}
              onClick={() => void switchSpace('parent')}
            >
              {t('spaceParent')}
            </button>
            <button
              type="button"
              className={`space-switch-btn ${isChildSpace ? 'active' : ''}`}
              onClick={() => void switchSpace('child')}
            >
              {t('spaceChild')}
            </button>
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
      </header>

      <div className="app-layout">
        {showNavChrome && (isChildSpace ? childSidebar : parentSidebar)}

        <main className="app-main">
          <div className="app-container">{children}</div>
        </main>
      </div>

      {showNavChrome && !isChildSpace && (
        <nav className="bottom-nav" aria-label="Mobile navigation">
          <BottomItem route="dashboard" current={route} onClick={navigate} icon={<IconHome size={20} />} label={t('navDashboard')} />
          <BottomItem route="lessons" current={route} onClick={navigate} icon={<IconFileText size={20} />} label={t('navLessons')} />
          <BottomItem route="subjects" current={route} onClick={navigate} icon={<IconLayers size={20} />} label={t('navSubjects')} />
          <BottomItem route="stats" current={route} onClick={navigate} icon={<IconBarChart size={20} />} label={t('navStats')} />
          <BottomItem
            route="more"
            current={route}
            activeOverride={['more', 'planner', 'history', 'children', 'settings', 'backup'].includes(route)}
            onClick={navigate}
            icon={<IconMenu size={20} />}
            label={t('navMore')}
          />
        </nav>
      )}

      {showNavChrome && isChildSpace && (
        <nav className="bottom-nav" aria-label="Child mobile navigation">
          <BottomItem route="child-home" current={route} onClick={navigate} icon={<IconHome size={20} />} label={t('navChildHome')} />
          <BottomItem route="history" current={route} onClick={navigate} icon={<IconHistory size={20} />} label={t('navHistory')} />
          <button
            type="button"
            className="bottom-nav-item"
            onClick={() => void switchSpace('parent')}
          >
            <IconLock size={20} />
            <span>{t('spaceParent')}</span>
          </button>
        </nav>
      )}

      <Modal
        open={pinModalOpen}
        title={t('settingsPinPromptTitle')}
        onClose={() => {
          setPinError(false);
          setPinValue('');
          closePinModal();
        }}
        closeLabel={t('close')}
      >
        <form className="stack" onSubmit={handlePinSubmit}>
          <p className="text-secondary">{t('settingsPinPromptDesc')}</p>
          <input
            type="password"
            inputMode="numeric"
            className="input"
            placeholder={t('settingsPinPlaceholder')}
            value={pinValue}
            onChange={(e) => {
              setPinValue(e.target.value);
              setPinError(false);
            }}
            autoFocus
          />
          {pinError && <p className="field-error">{t('settingsPinWrong')}</p>}
          <div className="row" style={{ justifyContent: 'flex-end' }}>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => {
                setPinError(false);
                setPinValue('');
                closePinModal();
              }}
            >
              {t('cancel')}
            </button>
            <button type="submit" className="btn btn-primary">
              {t('settingsPinUnlock')}
            </button>
          </div>
        </form>
      </Modal>
    </div>
  );
}

function SidebarItem({
  route,
  current,
  onClick,
  icon,
  label,
}: {
  route: AppRoute;
  current: AppRoute;
  onClick: (r: AppRoute) => void;
  icon: ReactNode;
  label: string;
}) {
  return (
    <button
      type="button"
      className={`sidebar-nav-item ${current === route ? 'active' : ''}`}
      onClick={() => onClick(route)}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}

function BottomItem({
  route,
  current,
  activeOverride,
  onClick,
  icon,
  label,
}: {
  route: AppRoute;
  current: AppRoute;
  activeOverride?: boolean;
  onClick: (r: AppRoute) => void;
  icon: ReactNode;
  label: string;
}) {
  const isActive = activeOverride ?? current === route;
  return (
    <button
      type="button"
      className={`bottom-nav-item ${isActive ? 'active' : ''}`}
      onClick={() => onClick(route)}
    >
      {icon}
      <span>{label}</span>
    </button>
  );
}
