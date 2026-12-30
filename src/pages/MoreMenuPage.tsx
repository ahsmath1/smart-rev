import type { ReactNode } from 'react';
import {
  IconCalendar,
  IconDatabase,
  IconHistory,
  IconSettings,
  IconUsers,
} from '../shared/ui/Icons';
import { useApp, type AppRoute } from '../app/AppContext';

export function MoreMenuPage() {
  const { t, navigate } = useApp();

  const items: Array<{ route: AppRoute; title: string; desc: string; icon: ReactNode }> = [
    {
      route: 'planner',
      title: t('navPlanner'),
      desc: t('moreDescPlanner'),
      icon: <IconCalendar size={20} />,
    },
    {
      route: 'history',
      title: t('navHistory'),
      desc: t('moreDescHistory'),
      icon: <IconHistory size={20} />,
    },
    {
      route: 'children',
      title: t('navChildren'),
      desc: t('moreDescChildren'),
      icon: <IconUsers size={20} />,
    },
    {
      route: 'settings',
      title: t('navSettings'),
      desc: t('moreDescSettings'),
      icon: <IconSettings size={20} />,
    },
    {
      route: 'backup',
      title: t('navBackup'),
      desc: t('moreDescBackup'),
      icon: <IconDatabase size={20} />,
    },
  ];

  return (
    <div className="stack-lg">
      <h1 className="page-title">{t('navMore')}</h1>
      <div className="more-grid">
        {items.map((item) => (
          <button
            key={item.route}
            type="button"
            className="more-link-card"
            onClick={() => navigate(item.route)}
          >
            <span className="more-link-icon">{item.icon}</span>
            <div className="stack-sm" style={{ gap: '2px' }}>
              <span style={{ fontWeight: 700 }}>{item.title}</span>
              <span className="text-muted">{item.desc}</span>
            </div>
          </button>
        ))}
      </div>
    </div>
  );
}
