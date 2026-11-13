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
  unreadNotificationsCount = 3,
  language,
  theme,
}) => {
  const isDark = theme === 'dark';

  return (
    <nav
      className={`md:hidden fixed bottom-0 left-0 right-0 z-40 backdrop-blur-lg px-2 py-1.5 flex items-center justify-around border-t transition-colors ${
        isDark
          ? 'bg-[#0A1128]/95 border-[#1C2541]'
          : 'bg-[#FFFFFF]/95 border-[#E5E5DF] shadow-[0_-4px_20px_rgba(10,17,40,0.04)]'
      }`}
    >
      {/* 1. Home */}
      <button
        onClick={() => onTabChange('home')}
        className={`flex-1 min-h-[48px] flex flex-col items-center justify-center gap-0.5 py-1 px-1 transition-all cursor-pointer relative ${
          currentTab === 'home' || currentTab === 'brand'
            ? 'text-[#D4AF37]'
            : isDark
            ? 'text-slate-400 hover:text-slate-200'
            : 'text-slate-500 hover:text-[#0A1128]'
        }`}
        aria-label={language === 'ar' ? 'الرئيسية' : 'Home'}
      >
        <Home
          className={`w-5 h-5 transition-transform ${
            currentTab === 'home' || currentTab === 'brand' ? 'scale-110 stroke-[#D4AF37] fill-[#D4AF37]/20' : ''
          }`}
        />
        <span
          className={`text-[11px] font-arabic leading-tight ${
            currentTab === 'home' || currentTab === 'brand' ? 'font-bold' : 'font-medium'
          }`}
        >
          {language === 'ar' ? 'الرئيسية' : 'Home'}
        </span>
        {(currentTab === 'home' || currentTab === 'brand') && (
          <span className="w-1.5 h-1.5 rounded-full bg-[#D4AF37] mt-0.5 animate-in zoom-in-75 duration-200" />
        )}
      </button>

      {/* 2. Rank Board */}
      <button
        onClick={() => onTabChange('rank')}
        className={`flex-1 min-h-[48px] flex flex-col items-center justify-center gap-0.5 py-1 px-1 transition-all cursor-pointer relative ${
          currentTab === 'rank'
            ? 'text-[#D4AF37]'
            : isDark
            ? 'text-slate-400 hover:text-slate-200'
            : 'text-slate-500 hover:text-[#0A1128]'
        }`}
        aria-label={language === 'ar' ? 'التقييم' : 'Rank'}
      >
        <Award
          className={`w-5 h-5 transition-transform ${
            currentTab === 'rank' ? 'scale-110 stroke-[#D4AF37] fill-[#D4AF37]/20' : ''
          }`}
        />
        <span
          className={`text-[11px] font-arabic leading-tight ${
            currentTab === 'rank' ? 'font-bold' : 'font-medium'
          }`}
        >
          {language === 'ar' ? 'التقييم' : 'Rank'}
        </span>
        {currentTab === 'rank' && (
          <span className="w-1.5 h-1.5 rounded-full bg-[#D4AF37] mt-0.5 animate-in zoom-in-75 duration-200" />
        )}
      </button>

      {/* 3. Library (مكتبتي) */}
      <button
        onClick={() => onTabChange('library')}
        className={`flex-1 min-h-[48px] flex flex-col items-center justify-center gap-0.5 py-1 px-1 transition-all cursor-pointer relative ${
          currentTab === 'library'
            ? 'text-[#D4AF37]'
            : isDark
            ? 'text-slate-400 hover:text-slate-200'
            : 'text-slate-500 hover:text-[#0A1128]'
        }`}
        aria-label={language === 'ar' ? 'مكتبتي' : 'Library'}
      >
        <Bookmark
          className={`w-5 h-5 transition-transform ${
            currentTab === 'library' ? 'scale-110 stroke-[#D4AF37] fill-[#D4AF37]/20' : ''
          }`}
        />
        <span
          className={`text-[11px] font-arabic leading-tight ${
            currentTab === 'library' ? 'font-bold' : 'font-medium'
          }`}
        >
          {language === 'ar' ? 'مكتبتي' : 'Library'}
        </span>
        {currentTab === 'library' && (
          <span className="w-1.5 h-1.5 rounded-full bg-[#D4AF37] mt-0.5 animate-in zoom-in-75 duration-200" />
        )}
      </button>

      {/* 4. Community */}
      <button
        onClick={() => onTabChange('community')}
        className={`flex-1 min-h-[48px] flex flex-col items-center justify-center gap-0.5 py-1 px-1 transition-all cursor-pointer relative ${
          currentTab === 'community'
            ? 'text-[#D4AF37]'
            : isDark
            ? 'text-slate-400 hover:text-slate-200'
            : 'text-slate-500 hover:text-[#0A1128]'
        }`}
        aria-label={language === 'ar' ? 'المجتمع' : 'Community'}
      >
        <Users
          className={`w-5 h-5 transition-transform ${
            currentTab === 'community' ? 'scale-110 stroke-[#D4AF37] fill-[#D4AF37]/20' : ''
          }`}
        />
        <span
          className={`text-[11px] font-arabic leading-tight ${
            currentTab === 'community' ? 'font-bold' : 'font-medium'
          }`}
        >
          {language === 'ar' ? 'المجتمع' : 'Community'}
        </span>
        {currentTab === 'community' && (
          <span className="w-1.5 h-1.5 rounded-full bg-[#D4AF37] mt-0.5 animate-in zoom-in-75 duration-200" />
        )}
      </button>

      {/* 5. Social Notifications */}
      <button
        onClick={onOpenNotifications}
        className={`flex-1 min-h-[48px] relative flex flex-col items-center justify-center gap-0.5 py-1 px-1 transition-all cursor-pointer ${
          isNotificationsOpen
            ? 'text-[#D4AF37]'
            : isDark
            ? 'text-slate-400 hover:text-[#D4AF37]'
            : 'text-slate-500 hover:text-[#D4AF37]'
        }`}
        title="Social Notifications (Comments, Likes, Followers)"
        aria-label={language === 'ar' ? 'الإشعارات' : 'Social'}
      >
        <div className="relative">
          <Bell
            className={`w-5 h-5 transition-transform ${
              isNotificationsOpen ? 'scale-110 stroke-[#D4AF37] fill-[#D4AF37]/20' : ''
            }`}
          />
          {unreadNotificationsCount > 0 && (
            <span className="absolute -top-1 -right-1.5 min-w-[15px] h-[15px] px-0.5 bg-[#D4AF37] text-slate-950 text-[10px] font-black rounded-full flex items-center justify-center shadow-md animate-pulse">
              {unreadNotificationsCount}
            </span>
          )}
        </div>
        <span
          className={`text-[11px] font-arabic leading-tight ${
            isNotificationsOpen ? 'font-bold' : 'font-medium'
          }`}
        >
          {language === 'ar' ? 'الإشعارات' : 'Social'}
        </span>
        {isNotificationsOpen && (
          <span className="w-1.5 h-1.5 rounded-full bg-[#D4AF37] mt-0.5 animate-in zoom-in-75 duration-200" />
        )}
      </button>
    </nav>
  );
};
