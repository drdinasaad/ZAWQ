import React from 'react';
import { Home, Award, Bookmark, Users, Bell } from 'lucide-react';
import { TabType } from './Header';

interface MobileBottomNavProps {
  currentTab: TabType;
  onTabChange: (tab: TabType) => void;
  onOpenNotifications: () => void;
  isNotificationsOpen?: boolean;
  unreadNotificationsCount?: number;
  language: 'en' | 'ar';
  theme: 'dark' | 'light';
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  currentTab,
  onTabChange,
  onOpenNotifications,
  isNotificationsOpen = false,
  unreadNotificationsCount = 0,
  language,
  theme,
}) => {
  const isDark = theme === 'dark';
  const isAr = language === 'ar';

  const items: {
    id: 'home' | 'rank' | 'library' | 'community' | 'alerts';
    labelEn: string;
    labelAr: string;
    titleEn: string;
    titleAr: string;
    Icon: React.FC<{ className?: string }>;
    isActive: boolean;
    onClick: () => void;
    badgeCount?: number;
  }[] = [
    {
      id: 'home',
      labelEn: 'Home',
      labelAr: 'الرئيسية',
      titleEn: 'Home',
      titleAr: 'الرئيسية',
      Icon: Home,
      isActive: currentTab === 'home' || currentTab === 'brand',
      onClick: () => onTabChange('home'),
    },
    {
      id: 'rank',
      labelEn: 'Rank',
      labelAr: 'التقييم',
      titleEn: 'Rank Board',
      titleAr: 'لوحة التقييم',
      Icon: Award,
      isActive: currentTab === 'rank',
      onClick: () => onTabChange('rank'),
    },
    {
      id: 'library',
      labelEn: 'Library',
      labelAr: 'مكتبتي',
      titleEn: 'My Library',
      titleAr: 'مكتبتي',
      Icon: Bookmark,
      isActive: currentTab === 'library',
      onClick: () => onTabChange('library'),
    },
    {
      id: 'community',
      labelEn: 'Community',
      labelAr: 'المجتمع',
      titleEn: 'Community',
      titleAr: 'المجتمع',
      Icon: Users,
      isActive: currentTab === 'community',
      onClick: () => onTabChange('community'),
    },
    {
      id: 'alerts',
      labelEn: 'Alerts',
      labelAr: 'التنبيهات',
      titleEn: 'Alerts & Notifications',
      titleAr: 'التنبيهات والإشعارات',
      Icon: Bell,
      isActive: isNotificationsOpen,
      onClick: onOpenNotifications,
      badgeCount: unreadNotificationsCount,
    },
  ];

  return (
    <nav
      aria-label={isAr ? 'التنقل السفلي' : 'Mobile Navigation'}
      className={`md:hidden fixed bottom-0 start-0 end-0 z-40 backdrop-blur-lg px-2 py-1 flex items-center justify-around border-t transition-colors ${
        isDark
          ? 'bg-[#0A1128]/95 border-[#1C2541]'
          : 'bg-[#FFFFFF]/95 border-[#E5DFD3] shadow-[0_-4px_20px_rgba(10,17,40,0.04)]'
      }`}
    >
      {items.map(({ id, labelEn, labelAr, titleEn, titleAr, Icon, isActive, onClick, badgeCount }) => {
        const label = isAr ? labelAr : labelEn;
        const title = isAr ? titleAr : titleEn;
        return (
          <button
            key={id}
            type="button"
            onClick={onClick}
            title={title}
            aria-label={title}
            className={`flex-1 min-h-[48px] relative flex flex-col items-center justify-center gap-1 py-1 px-1 transition-colors cursor-pointer ${
              isActive
                ? isDark
                  ? 'text-[#D4AF37]'
                  : 'text-[#8C6D1F]'
                : isDark
                ? 'text-slate-400 hover:text-slate-200'
                : 'text-slate-500 hover:text-[#0A1128]'
            }`}
          >
            {isActive && (
              <span className="absolute top-0 w-6 h-0.5 rounded-full bg-[#D4AF37]" />
            )}
            <div className="relative">
              <Icon
                className={`w-5 h-5 ${
                  isActive ? 'stroke-[#D4AF37] fill-[#D4AF37]/15' : ''
                }`}
              />
              {typeof badgeCount === 'number' && badgeCount > 0 && (
                <span className="absolute -top-1 -end-1.5 min-w-[15px] h-[15px] px-0.5 bg-[#D4AF37] text-[#0A1128] text-[10px] font-black rounded-full flex items-center justify-center tabular-nums">
                  {badgeCount}
                </span>
              )}
            </div>
            <span
              className={`text-[11px] font-arabic leading-tight whitespace-nowrap ${
                isActive ? 'font-bold' : 'font-medium'
              }`}
            >
              {label}
            </span>
          </button>
        );
      })}
    </nav>
  );
};
