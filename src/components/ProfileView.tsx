import React, { useState } from 'react';
import { ArrowLeft, Bookmark, Award, Tag, Settings, Globe, Moon, Sun, HelpCircle, Info, LogOut, ChevronRight, Star } from 'lucide-react';
import { UserProfile } from '../types';

interface ProfileViewProps {
  userProfile: UserProfile;
  onNavigateToTab: (tab: 'home' | 'rank' | 'library') => void;
  onOpenEcoPoints: () => void;
  onOpenSavedBrand: (brand: string) => void;
  onOpenAuth?: () => void;
  language: 'en' | 'ar';
  onToggleLanguage: () => void;
  theme: 'dark' | 'light';
  onToggleTheme: () => void;
  onBack: () => void;
}

export const ProfileView: React.FC<ProfileViewProps> = ({
  userProfile,
  onNavigateToTab,
  onOpenEcoPoints,
  onOpenSavedBrand,
  onOpenAuth,
  language,
  onToggleLanguage,
  theme,
  onToggleTheme,
  onBack,
}) => {
  const isDark = theme === 'dark';
  const [activeSubView, setActiveSubView] = useState<'overview' | 'settings'>('overview');

  return (
    <div className="w-full max-w-4xl mx-auto px-4 sm:px-6 py-6 animate-in fade-in duration-300">
      {/* Back button */}
      <button
        onClick={onBack}
        className="flex items-center gap-2 text-sm font-semibold mb-6 text-slate-400 hover:text-[#D4AF37] transition-colors cursor-pointer"
      >
        <ArrowLeft className="w-4 h-4" />
        <span>{language === 'ar' ? 'العودة' : 'Back to Browsing'}</span>
      </button>

      {/* 2-Column Split matching profile_f5760296.png */}
      <div className="grid grid-cols-1 md:grid-cols-12 gap-6">
        {/* Left Column: Profile Card & Navigation (6 cols) */}
        <div
          className={`md:col-span-6 rounded-3xl border p-6 shadow-2xl flex flex-col justify-between ${
            isDark
              ? 'bg-[#1C2541] border-slate-700/80 text-[#F5F5F0]'
              : 'bg-white border-[#E5E5DF] text-[#0A1128] shadow-[0_4px_25px_rgba(10,17,40,0.06)]'
          }`}
        >
          <div>
            {/* Top User Card */}
            <div className="flex flex-col items-center text-center pb-6 border-b border-slate-700/40 mb-6">
              <div className="relative mb-3">
                <div className="w-24 h-24 rounded-full p-1 bg-gradient-to-tr from-[#D4AF37] to-[#F3E5AB] shadow-lg shadow-[#D4AF37]/20 overflow-hidden">
                  <img
                    src="https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=300&q=80"
                    alt="Dina Saad Profile"
                    className="w-full h-full object-cover rounded-full filter brightness-95"
                    referrerPolicy="no-referrer"
                  />
                </div>
              </div>

              <h2 className="text-xl font-bold font-serif-brand tracking-tight mb-0.5">
                {userProfile.name || 'Dina Saad'}
              </h2>
              <p className="text-xs text-slate-400">
                Joined Oct 2025 · Verified Beauty Curator
              </p>

              {/* 3 Stats Row matching image: 12 Libraries | 28 Products | 120 Eco Points */}
              <div className="grid grid-cols-3 gap-2 w-full mt-5 pt-4 border-t border-slate-700/30 text-center font-mono">
                <div>
                  <span className="text-lg font-extrabold text-[#D4AF37] block">12</span>
                  <span className="text-[11px] text-slate-400 font-sans">Libraries</span>
                </div>
                <div className="border-x border-slate-700/40">
                  <span className="text-lg font-extrabold text-[#D4AF37] block">28</span>
                  <span className="text-[11px] text-slate-400 font-sans">Products</span>
                </div>
                <div onClick={onOpenEcoPoints} className="cursor-pointer group">
                  <span className="text-lg font-extrabold text-emerald-500 block group-hover:scale-105 transition-transform">
                    {userProfile.points}
                  </span>
                  <span className="text-[11px] text-slate-400 font-sans flex items-center justify-center gap-0.5">
                    Eco Points 🌿
                  </span>
                </div>
              </div>
            </div>

            {/* Menu Links */}
            <div className="space-y-2">
              <button
                onClick={() => onNavigateToTab('library')}
                className={`w-full flex items-center justify-between p-3.5 rounded-2xl border transition-all cursor-pointer ${
                  isDark
                    ? 'bg-[#10192d] hover:bg-[#15233d] border-slate-700/70 text-slate-200'
                    : 'bg-[#F5F5F0] hover:bg-white border-[#E5E5DF] text-[#0A1128] shadow-xs'
                }`}
              >
                <div className="flex items-center gap-3">
                  <Bookmark className="w-4 h-4 text-[#D4AF37]" />
                  <span className="text-xs font-semibold font-arabic">
                    {language === 'ar' ? 'مكتبتي (My Library)' : 'My Library'}
                  </span>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-400" />
              </button>

              <button
                onClick={() => onNavigateToTab('rank')}
                className={`w-full flex items-center justify-between p-3.5 rounded-2xl border transition-all cursor-pointer ${
                  isDark
                    ? 'bg-[#10192d] hover:bg-[#15233d] border-slate-700/70 text-slate-200'
                    : 'bg-[#F5F5F0] hover:bg-white border-[#E5E5DF] text-[#0A1128] shadow-xs'
                }`}
              >
                <div className="flex items-center gap-3">
                  <Award className="w-4 h-4 text-[#D4AF37]" />
                  <span className="text-xs font-semibold font-arabic">
                    {language === 'ar' ? 'لوحة التقييم (Rank Board)' : 'Rank Board'}
                  </span>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-400" />
              </button>

              <button
                onClick={() => onOpenSavedBrand('The Ordinary')}
                className={`w-full flex items-center justify-between p-3.5 rounded-2xl border transition-all cursor-pointer ${
                  isDark
                    ? 'bg-[#10192d] hover:bg-[#15233d] border-slate-700/70 text-slate-200'
                    : 'bg-[#F5F5F0] hover:bg-white border-[#E5E5DF] text-[#0A1128] shadow-xs'
                }`}
              >
                <div className="flex items-center gap-3">
                  <Tag className="w-4 h-4 text-[#D4AF37]" />
                  <span className="text-xs font-semibold font-arabic">
                    {language === 'ar' ? 'الماركات المفضلة (Saved Brands)' : 'Saved Brands (The Ordinary)'}
                  </span>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-400" />
              </button>

              <button
                onClick={() => setActiveSubView('settings')}
                className={`w-full flex items-center justify-between p-3.5 rounded-2xl border transition-all cursor-pointer ${
                  activeSubView === 'settings'
                    ? 'bg-[#D4AF37]/20 border-[#D4AF37] text-[#D4AF37]'
                    : isDark
                    ? 'bg-[#10192d] hover:bg-[#15233d] border-slate-700/70 text-slate-200'
                    : 'bg-[#F5F5F0] hover:bg-white border-[#E5E5DF] text-[#0A1128] shadow-xs'
                }`}
              >
                <div className="flex items-center gap-3">
                  <Settings className="w-4 h-4 text-[#D4AF37]" />
                  <span className="text-xs font-semibold font-arabic">
                    {language === 'ar' ? 'الإعدادات (Settings)' : 'Settings'}
                  </span>
                </div>
                <ChevronRight className="w-4 h-4 text-slate-400" />
              </button>
            </div>
          </div>
        </div>

        {/* Right Column: Settings Panel Matching profile_f5760296.png (6 cols) */}
        <div
          className={`md:col-span-6 rounded-3xl border p-6 shadow-2xl flex flex-col justify-between ${
            isDark
              ? 'bg-[#1C2541] border-slate-700/80 text-[#F5F5F0]'
              : 'bg-white border-[#E5E5DF] text-[#0A1128] shadow-[0_4px_25px_rgba(10,17,40,0.06)]'
          }`}
        >
          <div>
            <div className="flex items-center gap-2 pb-4 border-b border-slate-700/40 mb-6">
              <Settings className="w-5 h-5 text-[#D4AF37]" />
              <h3 className="text-base font-bold font-serif-brand">
                {language === 'ar' ? 'الإعدادات العامة' : 'Settings'}
              </h3>
            </div>

            {/* Language Selector */}
            <div className="mb-6">
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
                Language
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={() => language !== 'ar' && onToggleLanguage()}
                  className={`py-2.5 px-4 rounded-xl text-xs font-bold transition-all cursor-pointer border ${
                    language === 'ar'
                      ? 'bg-[#D4AF37] text-slate-950 border-[#D4AF37] shadow-sm'
                      : isDark
                      ? 'bg-[#10192d] text-slate-300 border-slate-700'
                      : 'bg-[#F5F5F0] text-slate-700 border-[#E5E5DF]'
                  }`}
                >
                  العربية
                </button>
                <button
                  onClick={() => language !== 'en' && onToggleLanguage()}
                  className={`py-2.5 px-4 rounded-xl text-xs font-bold transition-all cursor-pointer border ${
                    language === 'en'
                      ? 'bg-[#D4AF37] text-slate-950 border-[#D4AF37] shadow-sm'
                      : isDark
                      ? 'bg-[#10192d] text-slate-300 border-slate-700'
                      : 'bg-[#F5F5F0] text-slate-700 border-[#E5E5DF]'
                  }`}
                >
                  English
                </button>
              </div>
            </div>

            {/* Appearance Selector */}
            <div className="mb-6">
              <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
                Appearance
              </label>
              <div className="grid grid-cols-2 gap-2">
                <button
                  onClick={() => !isDark && onToggleTheme()}
                  className={`flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-xs font-bold transition-all cursor-pointer border ${
                    isDark
                      ? 'bg-[#D4AF37] text-slate-950 border-[#D4AF37] shadow-sm'
                      : 'bg-[#F5F5F0] text-slate-700 border-[#E5E5DF]'
                  }`}
                >
                  <Moon className="w-3.5 h-3.5" />
                  <span>Dark</span>
                </button>
                <button
                  onClick={() => isDark && onToggleTheme()}
                  className={`flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl text-xs font-bold transition-all cursor-pointer border ${
                    !isDark
                      ? 'bg-[#D4AF37] text-slate-950 border-[#D4AF37] shadow-sm'
                      : 'bg-[#10192d] text-slate-300 border-slate-700'
                  }`}
                >
                  <Sun className="w-3.5 h-3.5" />
                  <span>Light</span>
                </button>
              </div>
            </div>

            {/* Eco Points Row */}
            <div
              onClick={onOpenEcoPoints}
              className={`flex items-center justify-between p-3.5 rounded-2xl border mb-4 cursor-pointer hover:border-[#D4AF37] transition-colors ${
                isDark ? 'bg-[#10192d] border-slate-700' : 'bg-[#F5F5F0] border-[#E5E5DF]'
              }`}
            >
              <span className="text-xs font-bold">Eco Points</span>
              <div className="flex items-center gap-1.5 text-xs text-emerald-500 font-bold font-mono">
                <span>{userProfile.points}</span>
                <span>🌿</span>
                <ChevronRight className="w-3.5 h-3.5 text-slate-400" />
              </div>
            </div>

            {/* Help & About Links */}
            <div className="space-y-1 text-xs">
              <button
                onClick={() => alert('Zawq Customer Care: support@zawq.eg / WhatsApp: +20 101 234 5678')}
                className="w-full flex items-center justify-between py-2 text-slate-400 hover:text-[#D4AF37] transition-colors cursor-pointer"
              >
                <span>Help & Support</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
              <button
                onClick={() => alert('Zawq (ذوق) — Empowering Arab beauty lovers to discover, sample, and rank with confidence.')}
                className="w-full flex items-center justify-between py-2 text-slate-400 hover:text-[#D4AF37] transition-colors cursor-pointer"
              >
                <span>About Zawq</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          </div>

          {/* Log Out / Switch Account */}
          <div className="pt-6 border-t border-slate-700/40 mt-6 flex items-center justify-between">
            <button
              onClick={() => {
                if (onOpenAuth) onOpenAuth();
                else alert('Signed out of session.');
              }}
              className="flex items-center gap-2 text-xs font-bold text-rose-500 hover:text-rose-400 transition-colors cursor-pointer"
            >
              <LogOut className="w-4 h-4" />
              <span>{language === 'ar' ? 'تسجيل الخروج / تبديل الحساب' : 'Log Out / Switch Account'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
