import React from 'react';
import { Home, Library, Award, Sparkles, User } from 'lucide-react';

import { TabType } from './Header';

interface MobileBottomNavProps {
  currentTab: TabType;
  onTabChange: (tab: TabType) => void;
  onOpenAIAssistant: () => void;
  onOpenProfile: () => void;
  language: 'en' | 'ar';
  theme: 'dark' | 'light';
}

export const MobileBottomNav: React.FC<MobileBottomNavProps> = ({
  currentTab,
  onTabChange,
  onOpenAIAssistant,
  onOpenProfile,
  language,
  theme,
}) => {
  const isDark = theme === 'dark';

  return (
    <nav
      className={`md:hidden fixed bottom-0 left-0 right-0 z-40 backdrop-blur-lg px-3 py-2 flex items-center justify-around border-t transition-colors ${
        isDark
          ? 'bg-[#0A1128]/95 border-[#1C2541]'
          : 'bg-[#FFFFFF]/95 border-[#E5E5DF] shadow-[0_-4px_20px_rgba(10,17,40,0.04)]'
      }`}
    >
      <button
        onClick={() => onTabChange('home')}
        className={`flex flex-col items-center gap-1 p-1.5 transition-colors cursor-pointer ${
          currentTab === 'home'
            ? 'text-[#D4AF37]'
            : isDark
            ? 'text-slate-400 hover:text-slate-200'
            : 'text-slate-500 hover:text-[#0A1128]'
        }`}
      >
        <Home className="w-5 h-5" />
        <span className="text-[10px] font-semibold font-arabic">
          {language === 'ar' ? 'الرئيسية' : 'Home'}
        </span>
      </button>

      <button
        onClick={() => onTabChange('library')}
        className={`flex flex-col items-center gap-1 p-1.5 transition-colors cursor-pointer ${
          currentTab === 'library'
            ? 'text-[#D4AF37]'
            : isDark
            ? 'text-slate-400 hover:text-slate-200'
            : 'text-slate-500 hover:text-[#0A1128]'
        }`}
      >
        <Library className="w-5 h-5" />
        <span className="text-[10px] font-semibold font-arabic">
          {language === 'ar' ? 'مكتبتي' : 'Library'}
        </span>
      </button>

      {/* Floating Center AI Assistant Button */}
      <button
        onClick={onOpenAIAssistant}
        className="flex flex-col items-center -mt-5 cursor-pointer group"
        title="AI Beauty Assistant"
      >
        <div className="w-12 h-12 rounded-full bg-gradient-to-tr from-[#D4AF37] to-[#F3E5AB] p-0.5 flex items-center justify-center text-slate-950 shadow-xl shadow-[#D4AF37]/30 group-hover:scale-105 active:scale-95 transition-transform">
          <Sparkles className="w-6 h-6 fill-slate-950" />
        </div>
        <span className="text-[10px] font-bold text-[#D4AF37] mt-1 font-arabic">
          {language === 'ar' ? 'المساعد' : 'AI Routine'}
        </span>
      </button>

      <button
        onClick={() => onTabChange('rank')}
        className={`flex flex-col items-center gap-1 p-1.5 transition-colors cursor-pointer ${
          currentTab === 'rank'
            ? 'text-[#D4AF37]'
            : isDark
            ? 'text-slate-400 hover:text-slate-200'
            : 'text-slate-500 hover:text-[#0A1128]'
        }`}
      >
        <Award className="w-5 h-5" />
        <span className="text-[10px] font-semibold font-arabic">
          {language === 'ar' ? 'التقييم' : 'Rank'}
        </span>
      </button>

      <button
        onClick={onOpenProfile}
        className={`flex flex-col items-center gap-1 p-1.5 transition-colors cursor-pointer ${
          isDark
            ? 'text-slate-400 hover:text-slate-200'
            : 'text-slate-500 hover:text-[#0A1128]'
        }`}
      >
        <User className="w-5 h-5" />
        <span className="text-[10px] font-semibold font-arabic">
          {language === 'ar' ? 'حسابي' : 'Profile'}
        </span>
      </button>
    </nav>
  );
};
