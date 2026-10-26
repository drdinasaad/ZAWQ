import React from 'react';
import { Search, SlidersHorizontal, Globe, Star, Bell, User, Sun, Moon, Sparkles } from 'lucide-react';

export type TabType = 'home' | 'rank' | 'library' | 'community' | 'for-brands' | 'brand' | 'profile' | 'ai-agent';

interface HeaderProps {
  currentTab: TabType;
  onTabChange: (tab: TabType) => void;
  searchQuery: string;
  onSearchChange: (query: string) => void;
  isFilterOpen: boolean;
  onToggleFilter: () => void;
  userPoints: number;
  onOpenEcoPoints: () => void;
  language: 'en' | 'ar';
  onToggleLanguage: () => void;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  notificationsCount: number;
  onOpenNotifications: () => void;
  onOpenProfile: () => void;
  onOpenAIAgent: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  currentTab,
  onTabChange,
  searchQuery,
  onSearchChange,
  isFilterOpen,
  onToggleFilter,
  userPoints,
  onOpenEcoPoints,
  language,
  onToggleLanguage,
  theme,
  onToggleTheme,
  notificationsCount,
  onOpenNotifications,
  onOpenProfile,
  onOpenAIAgent,
}) => {
  const isDark = theme === 'dark';

  return (
    <header
      className={`sticky top-0 z-40 backdrop-blur-md transition-colors duration-300 ${
        isDark
          ? 'bg-[#0A1128]/95 border-b border-[#1C2541]'
          : 'bg-[#FFFFFF]/95 border-b border-[#E5E5DF] shadow-[0_2px_12px_rgba(10,17,40,0.04)]'
      }`}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-18 flex items-center justify-between gap-4">
        {/* Brand Zone */}
        <div className="flex items-center gap-6 lg:gap-8 shrink-0">
          <button
            onClick={() => onTabChange('home')}
            className="group text-left cursor-pointer flex items-baseline gap-1"
          >
            <span
              className={`font-serif-brand text-2xl sm:text-3xl font-bold tracking-tight transition-colors ${
                isDark
                  ? 'text-[#F5F5F0] group-hover:text-[#D4AF37]'
                  : 'text-[#0A1128] group-hover:text-[#D4AF37]'
              }`}
            >
              Zawq<span className="text-[#D4AF37]">.</span>
            </span>
            <span className="text-xs text-[#D4AF37] font-arabic ml-1 hidden sm:inline font-semibold">
              ذوق
            </span>
          </button>

          {/* Desktop Nav Links matching partner_with_zawq_0d81d52e.png */}
          <nav className="hidden md:flex items-center gap-5 text-sm font-medium">
            <button
              onClick={() => onTabChange('home')}
              className={`transition-colors py-1 relative cursor-pointer ${
                currentTab === 'home'
                  ? 'text-[#D4AF37] font-semibold'
                  : isDark
                  ? 'text-slate-300 hover:text-[#F5F5F0]'
                  : 'text-slate-600 hover:text-[#0A1128]'
              }`}
            >
              {language === 'ar' ? 'الرئيسية' : 'Home'}
              {currentTab === 'home' && (
                <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#D4AF37] rounded-full" />
              )}
            </button>
            <button
              onClick={() => onTabChange('rank')}
              className={`transition-colors py-1 relative cursor-pointer ${
                currentTab === 'rank'
                  ? 'text-[#D4AF37] font-semibold'
                  : isDark
                  ? 'text-slate-300 hover:text-[#F5F5F0]'
                  : 'text-slate-600 hover:text-[#0A1128]'
              }`}
            >
              {language === 'ar' ? 'لوحة التقييم' : 'Rank Board'}
              {currentTab === 'rank' && (
                <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#D4AF37] rounded-full" />
              )}
            </button>
            <button
              onClick={() => onTabChange('library')}
              className={`transition-colors py-1 relative cursor-pointer ${
                currentTab === 'library'
                  ? 'text-[#D4AF37] font-semibold'
                  : isDark
                  ? 'text-slate-300 hover:text-[#F5F5F0]'
                  : 'text-slate-600 hover:text-[#0A1128]'
              }`}
            >
              {language === 'ar' ? 'مكتبتي' : 'Library'}
              {currentTab === 'library' && (
                <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#D4AF37] rounded-full" />
              )}
            </button>
            <button
              onClick={() => onTabChange('community')}
              className={`transition-colors py-1 relative cursor-pointer ${
                currentTab === 'community'
                  ? 'text-[#D4AF37] font-semibold'
                  : isDark
                  ? 'text-slate-300 hover:text-[#F5F5F0]'
                  : 'text-slate-600 hover:text-[#0A1128]'
              }`}
            >
              {language === 'ar' ? 'المجتمع والنوادي' : 'Community'}
              {currentTab === 'community' && (
                <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#D4AF37] rounded-full" />
              )}
            </button>
            <button
              onClick={() => onTabChange('for-brands')}
              className={`transition-colors py-1 relative cursor-pointer ${
                currentTab === 'for-brands'
                  ? 'text-[#D4AF37] font-semibold'
                  : isDark
                  ? 'text-slate-300 hover:text-[#F5F5F0]'
                  : 'text-slate-600 hover:text-[#0A1128]'
              }`}
            >
              {language === 'ar' ? 'تعاون مع ذوق' : 'For Brands'}
              {currentTab === 'for-brands' && (
                <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#D4AF37] rounded-full" />
              )}
            </button>
          </nav>
        </div>

        {/* Center Search Input with Filter Button */}
        <div className="flex-1 max-w-xl mx-2">
          <div className="relative flex items-center">
            <Search className="absolute left-3.5 w-4 h-4 text-slate-400 pointer-events-none" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => onSearchChange(e.target.value)}
              placeholder={
                language === 'ar'
                  ? 'ابحثي عن المنتجات أو الماركات أو التصنيفات...'
                  : 'Search for products, brands, or categories...'
              }
              className={`w-full text-sm pl-10 pr-10 py-2.5 rounded-full transition-all focus:outline-none focus:ring-1 focus:ring-[#D4AF37] ${
                isDark
                  ? 'bg-[#1C2541]/90 text-[#F5F5F0] border border-slate-700/60 focus:border-[#D4AF37] placeholder:text-slate-500'
                  : 'bg-[#F5F5F0] text-[#0A1128] border border-[#E5E5DF] focus:border-[#D4AF37] placeholder:text-slate-400 focus:bg-white'
              }`}
            />
            <button
              onClick={onToggleFilter}
              aria-label="Toggle filters"
              className={`absolute right-2 p-1.5 rounded-full transition-colors cursor-pointer ${
                isFilterOpen
                  ? 'bg-[#D4AF37] text-slate-950 font-bold'
                  : isDark
                  ? 'text-slate-400 hover:text-[#F5F5F0] hover:bg-slate-800'
                  : 'text-slate-500 hover:text-[#0A1128] hover:bg-slate-200'
              }`}
              title="Advanced Search Filters"
            >
              <SlidersHorizontal className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Right Tools: AI Agent, Dark/Light Mode, Language, Eco Points, Notifications, Profile */}
        <div className="flex items-center gap-2 sm:gap-2.5 shrink-0">
          {/* AI Beauty Agent Button */}
          <button
            onClick={onOpenAIAgent}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs font-bold transition-all cursor-pointer ${
              currentTab === 'ai-agent'
                ? 'bg-[#D4AF37] text-slate-950 shadow-md shadow-[#D4AF37]/30'
                : isDark
                ? 'bg-[#1C2541] border border-[#D4AF37]/40 text-[#D4AF37] hover:bg-[#253256]'
                : 'bg-white border border-[#D4AF37]/50 text-[#0A1128] hover:bg-[#F5F5F0]'
            }`}
            title="Open Zawq AI Beauty Assistant"
          >
            <Sparkles className="w-3.5 h-3.5 text-[#D4AF37]" />
            <span className="hidden lg:inline font-arabic">
              {language === 'ar' ? 'مساعد ذوق' : 'AI Agent'}
            </span>
          </button>

          {/* Dark / Light Mode Toggle Button */}
          <button
            onClick={onToggleTheme}
            className={`p-2 rounded-xl transition-all cursor-pointer ${
              isDark
                ? 'text-[#F5F5F0] hover:bg-[#1C2541] border border-transparent hover:border-slate-700'
                : 'text-[#0A1128] hover:bg-[#F5F5F0] border border-transparent hover:border-[#E5E5DF]'
            }`}
            title={isDark ? 'Switch to Light Mode' : 'التحويل للوضع الليلي'}
            aria-label="Toggle dark and light theme"
          >
            {isDark ? (
              <Sun className="w-4 h-4 text-[#D4AF37] hover:rotate-45 transition-transform" />
            ) : (
              <Moon className="w-4 h-4 text-[#0A1128] hover:-rotate-12 transition-transform" />
            )}
          </button>

          {/* Language Toggle */}
          <button
            onClick={onToggleLanguage}
            className={`p-2 rounded-xl transition-colors flex items-center gap-1.5 text-xs font-medium cursor-pointer ${
              isDark
                ? 'text-slate-300 hover:text-[#F5F5F0] hover:bg-[#1C2541]'
                : 'text-slate-700 hover:text-[#0A1128] hover:bg-[#F5F5F0]'
            }`}
            title={language === 'en' ? 'Switch to Arabic' : 'التحويل للإنجليزية'}
          >
            <Globe className="w-4 h-4 text-[#D4AF37]" />
            <span className="hidden sm:inline uppercase font-bold">{language}</span>
          </button>

          {/* Eco Points */}
          <button
            onClick={onOpenEcoPoints}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-full transition-colors group cursor-pointer border ${
              isDark
                ? 'bg-[#1C2541] border-[#D4AF37]/30 hover:border-[#D4AF37]'
                : 'bg-[#F5F5F0] border-[#D4AF37]/40 hover:border-[#D4AF37]'
            }`}
            title="Redeem Eco Points"
          >
            <Star className="w-4 h-4 text-[#D4AF37] fill-[#D4AF37]/40 group-hover:fill-[#D4AF37] transition-colors" />
            <span
              className={`text-xs font-semibold font-mono tabular-nums ${
                isDark ? 'text-[#F5F5F0]' : 'text-[#0A1128]'
              }`}
            >
              {userPoints}
            </span>
          </button>

          {/* Notifications */}
          <button
            onClick={onOpenNotifications}
            className={`relative p-2 rounded-xl transition-colors cursor-pointer ${
              isDark
                ? 'text-slate-300 hover:text-[#F5F5F0] hover:bg-[#1C2541]'
                : 'text-slate-700 hover:text-[#0A1128] hover:bg-[#F5F5F0]'
            }`}
            aria-label="Notifications"
          >
            <Bell className="w-4 h-4" />
            {notificationsCount > 0 && (
              <span className="absolute top-1.5 right-1.5 w-4 h-4 bg-[#D4AF37] text-slate-950 font-bold text-[10px] rounded-full flex items-center justify-center font-mono">
                {notificationsCount}
              </span>
            )}
          </button>

          {/* Profile */}
          <button
            onClick={onOpenProfile}
            className={`p-2 rounded-full border transition-colors cursor-pointer ${
              currentTab === 'profile'
                ? 'bg-[#D4AF37] text-slate-950 border-[#D4AF37]'
                : isDark
                ? 'bg-[#1C2541] hover:bg-[#253256] border-slate-700 text-[#F5F5F0] hover:text-[#D4AF37]'
                : 'bg-white hover:bg-slate-100 border-[#E5E5DF] text-[#0A1128] hover:text-[#D4AF37]'
            }`}
            aria-label="User profile"
          >
            <User className="w-4 h-4" />
          </button>
        </div>
      </div>
    </header>
  );
};
