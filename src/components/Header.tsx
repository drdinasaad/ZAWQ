import React, { useState } from 'react';
import { Search, SlidersHorizontal, Globe, User, Sun, Moon, Sparkles, X, Bell } from 'lucide-react';

export type TabType = 'home' | 'rank' | 'library' | 'community' | 'for-brands' | 'brand' | 'profile' | 'ai-agent';

interface HeaderProps {
  currentTab: TabType;
  onTabChange: (tab: TabType) => void;
  searchQuery: string;
  onSearchChange: (query: string) => void;
  isFilterOpen: boolean;
  onToggleFilter: () => void;
  language: 'en' | 'ar';
  onToggleLanguage: () => void;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  notificationsCount?: number;
  onOpenNotifications?: () => void;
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
  language,
  onToggleLanguage,
  theme,
  onToggleTheme,
  notificationsCount = 0,
  onOpenNotifications,
  onOpenProfile,
  onOpenAIAgent,
}) => {
  const isDark = theme === 'dark';
  const isAr = language === 'ar';
  const [isMobileSearchExpanded, setIsMobileSearchExpanded] = useState(false);

  const navItems: { id: TabType; labelEn: string; labelAr: string; matchAlso?: TabType[] }[] = [
    { id: 'home', labelEn: 'Home', labelAr: 'الرئيسية', matchAlso: ['brand'] },
    { id: 'rank', labelEn: 'Rank Board', labelAr: 'لوحة التقييم' },
    { id: 'library', labelEn: 'Library', labelAr: 'مكتبتي' },
    { id: 'community', labelEn: 'Community', labelAr: 'المجتمع' },
    { id: 'for-brands', labelEn: 'For Brands', labelAr: 'للشركاء' },
  ];

  return (
    <header
      className={`sticky top-0 z-40 w-full backdrop-blur-md transition-colors duration-300 ${
        isDark
          ? 'bg-[#0A1128]/95 border-b border-[#1C2541]'
          : 'bg-[#FFFFFF]/95 border-b border-[#E5DFD3] shadow-[0_2px_12px_rgba(10,17,40,0.04)]'
      }`}
    >
      <div className="w-full max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-2 sm:gap-4 lg:gap-6">
        {/* MOBILE EXPANDED SEARCH BAR */}
        {isMobileSearchExpanded ? (
          <div className="md:hidden w-full flex items-center gap-2">
            <div className="relative flex-1 flex items-center">
              <Search className="absolute start-3 w-4 h-4 text-slate-400 pointer-events-none" />
              <input
                type="text"
                autoFocus
                value={searchQuery}
                onChange={(e) => onSearchChange(e.target.value)}
                placeholder={isAr ? 'ابحثي عن المنتجات أو الماركات...' : 'Search products, brands...'}
                aria-label={isAr ? 'البحث في المنتجات' : 'Search products'}
                className={`w-full text-xs sm:text-sm ps-9 pe-9 py-2 rounded-full transition-colors focus:outline-none focus:ring-1 focus:ring-[#D4AF37] ${
                  isDark
                    ? 'bg-[#1C2541] text-[#F5F5F0] border border-slate-700/80 placeholder:text-slate-500'
                    : 'bg-[#F6F3ED] text-[#0A1128] border border-[#E5DFD3] placeholder:text-slate-400'
                }`}
              />
              <button
                type="button"
                onClick={onToggleFilter}
                aria-label={isAr ? 'تصفية البحث' : 'Toggle filters'}
                title={isAr ? 'فلاتر البحث' : 'Filters'}
                className={`absolute end-2 p-1 rounded-full transition-colors cursor-pointer ${
                  isFilterOpen
                    ? 'bg-[#D4AF37] text-[#0A1128]'
                    : isDark
                    ? 'text-slate-400 hover:text-white'
                    : 'text-slate-500 hover:text-[#0A1128]'
                }`}
              >
                <SlidersHorizontal className="w-3.5 h-3.5" />
              </button>
            </div>
            <button
              type="button"
              onClick={() => setIsMobileSearchExpanded(false)}
              className={`p-2 rounded-full cursor-pointer shrink-0 transition-colors ${
                isDark ? 'text-slate-400 hover:text-white' : 'text-slate-500 hover:text-[#0A1128]'
              }`}
              aria-label={isAr ? 'إغلاق البحث' : 'Close search'}
              title={isAr ? 'إغلاق البحث' : 'Close search'}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        ) : (
          <>
            {/* Brand & Desktop Navigation Zone */}
            <div className="flex items-center gap-4 lg:gap-7 shrink-0">
              <button
                type="button"
                onClick={() => onTabChange('home')}
                className="group text-start cursor-pointer flex items-baseline gap-1 whitespace-nowrap shrink-0"
                aria-label={isAr ? 'ذوق - الصفحة الرئيسية' : 'Zawq Home'}
              >
                <span
                  className={`font-serif-brand text-xl sm:text-2xl font-bold tracking-tight transition-colors ${
                    isDark
                      ? 'text-[#F5F5F0] group-hover:text-[#D4AF37]'
                      : 'text-[#0A1128] group-hover:text-[#8C6D1F]'
                  }`}
                >
                  Zawq<span className="text-[#D4AF37]">.</span>
                </span>
                <span
                  className={`text-xs font-arabic ms-1 hidden sm:inline font-semibold ${
                    isDark ? 'text-[#D4AF37]' : 'text-[#8C6D1F]'
                  }`}
                >
                  ذوق
                </span>
              </button>

              {/* Desktop Nav Links */}
              <nav
                aria-label={isAr ? 'التنقل الرئيسي' : 'Primary Navigation'}
                className="hidden md:flex items-center gap-5 lg:gap-6 text-sm font-medium"
              >
                {navItems.map((item) => {
                  const isActive =
                    currentTab === item.id ||
                    Boolean(item.matchAlso && item.matchAlso.includes(currentTab));
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => onTabChange(item.id)}
                      className={`transition-colors py-1.5 relative cursor-pointer whitespace-nowrap shrink-0 font-arabic ${
                        isActive
                          ? isDark
                            ? 'text-[#D4AF37] font-bold'
                            : 'text-[#8C6D1F] font-bold'
                          : isDark
                          ? 'text-slate-300 hover:text-[#F5F5F0]'
                          : 'text-slate-600 hover:text-[#0A1128]'
                      }`}
                    >
                      {isAr ? item.labelAr : item.labelEn}
                      {isActive && (
                        <span className="absolute bottom-0 start-0 end-0 h-0.5 bg-[#D4AF37] rounded-full" />
                      )}
                    </button>
                  );
                })}
              </nav>
            </div>

            {/* Desktop Search Input */}
            <div className="hidden md:flex flex-1 max-w-md lg:max-w-lg mx-1">
              <div className="relative w-full flex items-center">
                <Search className="absolute start-3.5 w-4 h-4 text-slate-400 pointer-events-none" />
                <input
                  type="text"
                  value={searchQuery}
                  onChange={(e) => onSearchChange(e.target.value)}
                  placeholder={
                    isAr
                      ? 'ابحثي عن المنتجات أو الماركات أو التصنيفات...'
                      : 'Search products, brands, or categories...'
                  }
                  aria-label={isAr ? 'ابحثي عن المنتجات أو الماركات' : 'Search products or brands'}
                  className={`w-full text-sm ps-10 pe-10 py-2 rounded-full transition-colors focus:outline-none focus:ring-1 focus:ring-[#D4AF37] ${
                    isDark
                      ? 'bg-[#1C2541]/90 text-[#F5F5F0] border border-slate-700/60 focus:border-[#D4AF37] placeholder:text-slate-500'
                      : 'bg-[#F6F3ED] text-[#0A1128] border border-[#E5DFD3] focus:border-[#D4AF37] placeholder:text-slate-400 focus:bg-white'
                  }`}
                />
                <button
                  type="button"
                  onClick={onToggleFilter}
                  aria-label={isAr ? 'تبديل فلاتر البحث المتقدمة' : 'Toggle advanced filters'}
                  title={isAr ? 'فلاتر البحث المتقدمة' : 'Advanced Search Filters'}
                  className={`absolute end-2 p-1.5 rounded-full transition-colors cursor-pointer ${
                    isFilterOpen
                      ? 'bg-[#D4AF37] text-[#0A1128] font-bold'
                      : isDark
                      ? 'text-slate-400 hover:text-[#F5F5F0] hover:bg-slate-800'
                      : 'text-slate-500 hover:text-[#0A1128] hover:bg-white'
                  }`}
                >
                  <SlidersHorizontal className="w-4 h-4" />
                </button>
              </div>
            </div>

            {/* Right Utility Controls (Accessible on Mobile & Desktop) */}
            <div className="flex items-center gap-1 sm:gap-2 shrink-0">
              {/* Mobile Search Trigger */}
              <button
                type="button"
                onClick={() => setIsMobileSearchExpanded(true)}
                className={`md:hidden p-2 rounded-xl transition-colors cursor-pointer ${
                  isDark
                    ? 'text-slate-300 hover:text-[#D4AF37] hover:bg-[#1C2541]'
                    : 'text-slate-700 hover:text-[#8C6D1F] hover:bg-[#F6F3ED]'
                }`}
                title={isAr ? 'بحث' : 'Search'}
                aria-label={isAr ? 'بحث' : 'Search'}
              >
                <Search className="w-4 h-4" />
              </button>

              {/* Beauty Advisor */}
              <button
                type="button"
                onClick={onOpenAIAgent}
                className={`flex items-center gap-1.5 px-2.5 sm:px-3 py-1.5 rounded-full text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap shrink-0 ${
                  currentTab === 'ai-agent'
                    ? 'bg-[#D4AF37] text-[#0A1128]'
                    : isDark
                    ? 'bg-[#1C2541] border border-[#D4AF37]/40 text-[#D4AF37] hover:bg-[#253256]'
                    : 'bg-[#F6F3ED] border border-[#D4AF37]/50 text-[#0A1128] hover:bg-[#EFE9DC]'
                }`}
                title={isAr ? 'مستشارة ذوق للجمال' : 'Zawq Beauty Advisor'}
                aria-label={isAr ? 'مستشارة ذوق للجمال' : 'Zawq Beauty Advisor'}
              >
                <Sparkles className={`w-3.5 h-3.5 ${currentTab === 'ai-agent' ? 'text-[#0A1128]' : 'text-[#D4AF37]'}`} />
                <span className="font-arabic text-[11px] sm:text-xs">
                  {isAr ? 'المستشارة' : 'Advisor'}
                </span>
              </button>

              {/* Theme Toggle (Visible on Mobile & Desktop) */}
              <button
                type="button"
                onClick={onToggleTheme}
                className={`flex p-1.5 sm:p-2 rounded-xl transition-colors cursor-pointer shrink-0 ${
                  isDark
                    ? 'text-[#F5F5F0] hover:bg-[#1C2541]'
                    : 'text-[#0A1128] hover:bg-[#F6F3ED]'
                }`}
                title={
                  isAr
                    ? isDark
                      ? 'التحويل للوضع النهاري'
                      : 'التحويل للوضع الليلي'
                    : isDark
                    ? 'Switch to Light Mode'
                    : 'Switch to Dark Mode'
                }
                aria-label={
                  isAr
                    ? isDark
                      ? 'التحويل للوضع النهاري'
                      : 'التحويل للوضع الليلي'
                    : isDark
                    ? 'Switch to Light Mode'
                    : 'Switch to Dark Mode'
                }
              >
                {isDark ? (
                  <Sun className="w-4 h-4 text-[#D4AF37]" />
                ) : (
                  <Moon className="w-4 h-4 text-[#0A1128]" />
                )}
              </button>

              {/* Language Toggle (Visible on Mobile & Desktop) */}
              <button
                type="button"
                onClick={onToggleLanguage}
                className={`flex px-2 py-1.5 rounded-xl transition-colors items-center gap-1 text-xs font-bold cursor-pointer whitespace-nowrap shrink-0 ${
                  isDark
                    ? 'text-slate-200 hover:text-[#F5F5F0] hover:bg-[#1C2541]'
                    : 'text-[#0A1128] hover:bg-[#F6F3ED]'
                }`}
                title={isAr ? 'Switch to English' : 'التحويل للعربية'}
                aria-label={isAr ? 'Switch to English' : 'التحويل للعربية'}
              >
                <Globe className={`w-3.5 h-3.5 ${isDark ? 'text-[#D4AF37]' : 'text-[#8C6D1F]'}`} />
                <span className="uppercase">{language === 'ar' ? 'EN' : 'AR'}</span>
              </button>

              {/* Notifications Bell (Desktop/Tablet; Mobile uses Bottom Nav Alerts tab) */}
              {onOpenNotifications && (
                <button
                  type="button"
                  onClick={onOpenNotifications}
                  className={`hidden sm:flex p-2 rounded-xl transition-colors cursor-pointer relative shrink-0 ${
                    isDark
                      ? 'text-slate-300 hover:text-[#D4AF37] hover:bg-[#1C2541]'
                      : 'text-slate-600 hover:text-[#8C6D1F] hover:bg-[#F6F3ED]'
                  }`}
                  title={isAr ? 'التنبيهات والإشعارات' : 'Alerts & Notifications'}
                  aria-label={isAr ? 'التنبيهات والإشعارات' : 'Alerts & Notifications'}
                >
                  <Bell className="w-4 h-4" />
                  {notificationsCount > 0 && (
                    <span className="absolute top-1 end-1 min-w-[14px] h-[14px] px-0.5 bg-[#D4AF37] text-[#0A1128] text-[9px] font-black rounded-full flex items-center justify-center tabular-nums">
                      {notificationsCount}
                    </span>
                  )}
                </button>
              )}

              {/* Profile Button */}
              <button
                type="button"
                onClick={onOpenProfile}
                className={`p-1.5 sm:p-2 rounded-full border transition-colors cursor-pointer shrink-0 ${
                  currentTab === 'profile'
                    ? 'bg-[#D4AF37] text-[#0A1128] border-[#D4AF37]'
                    : isDark
                    ? 'bg-[#1C2541] hover:bg-[#253256] border-slate-700 text-[#F5F5F0] hover:text-[#D4AF37]'
                    : 'bg-white hover:bg-[#F6F3ED] border-[#E5DFD3] text-[#0A1128] hover:text-[#8C6D1F]'
                }`}
                aria-label={isAr ? 'الملف الشخصي والإعدادات' : 'Profile & Settings'}
                title={isAr ? 'الملف الشخصي والإعدادات' : 'Profile & Settings'}
              >
                <User className="w-4 h-4" />
              </button>
            </div>
          </>
        )}
      </div>
    </header>
  );
};
