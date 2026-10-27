import React, { useState } from 'react';
import {
  ArrowLeft,
  Bookmark,
  Award,
  Settings,
  Users,
  Star,
  ChevronRight,
  Shield,
  MessageSquare,
  Moon,
  Sun,
  Plus,
  ExternalLink,
  Sparkles,
  Heart,
  Share2,
  CheckCircle2,
  Lock,
} from 'lucide-react';
import { UserProfile, Product, ProductStatus } from '../types';
import { CustomShelf } from '../services/store';

interface ProfileViewProps {
  userProfile: UserProfile;
  products?: Product[];
  userRanks?: Record<string, ProductStatus>;
  shelves?: CustomShelf[];
  onOpenProductDetail?: (product: Product) => void;
  onNavigateToTab: (tab: 'home' | 'rank' | 'library' | 'community') => void;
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
  products = [],
  userRanks = {},
  shelves = [],
  onOpenProductDetail,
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
  const [profileTab, setProfileTab] = useState<'clubs' | 'library' | 'saved' | 'reviews' | 'settings'>('clubs');
  const [joinedClubs, setJoinedClubs] = useState<Record<string, boolean>>({
    'club-skincare': true,
    'club-perfume': true,
    'club-makeup': true,
    'club-body': false,
  });

  const toggleJoinClub = (clubId: string) => {
    setJoinedClubs((prev) => ({
      ...prev,
      [clubId]: !prev[clubId],
    }));
  };

  // Sample User Curated Shelves
  const defaultLibraryShelves = [
    {
      id: 'shelf-holy-grail',
      nameEn: 'Top Picks (Holy Grails)',
      nameAr: 'أفضل الاختيارات (Holy Grails)',
      count: '8 Products',
      cover: 'https://images.unsplash.com/photo-1556228720-195a672e8a03?w=500&auto=format&fit=crop&q=80',
      badge: 'Tier 1 Favorites',
    },
    {
      id: 'shelf-wishlist',
      nameEn: 'Want to Try (Wishlist)',
      nameAr: 'قائمة الرغبات (Wishlist)',
      count: '14 Products',
      cover: 'https://images.unsplash.com/photo-1620916566398-39f1143ab7be?w=500&auto=format&fit=crop&q=80',
      badge: 'Discovery Queue',
    },
    {
      id: 'shelf-tested',
      nameEn: 'Tested & Verified',
      nameAr: 'تمت تجربتها والتقييم',
      count: '12 Reviews',
      cover: 'https://images.unsplash.com/photo-1512290900672-1f413a967732?w=500&auto=format&fit=crop&q=80',
      badge: 'Community Proven',
    },
    {
      id: 'shelf-routine',
      nameEn: 'Glass Skin Morning Routine',
      nameAr: 'روتين الصباح للبشرة الزجاجية',
      count: '6 Products',
      cover: 'https://images.unsplash.com/photo-1508214751196-bcfd4ca60f91?w=500&auto=format&fit=crop&q=80',
      badge: 'AM Routine',
    },
  ];

  return (
    <div className="w-full max-w-xl mx-auto px-3 sm:px-4 py-4 animate-in fade-in duration-300 text-left">
      {/* Top Mobile Frame Header matching Zawq_Social_Community_App_profile_fa1501a5.png */}
      <div className="relative rounded-3xl border border-slate-800 bg-[#070D1E] p-4 sm:p-6 shadow-2xl overflow-hidden">
        {/* Soft Background Radial Glow */}
        <div className="absolute -top-24 -right-24 w-64 h-64 bg-[#D4AF37]/10 rounded-full blur-3xl pointer-events-none" />

        {/* Top bar with Back and Settings buttons */}
        <div className="flex items-center justify-between pb-4 border-b border-slate-800/80 mb-5">
          <button
            onClick={onBack}
            className="flex items-center gap-1.5 text-xs font-semibold text-slate-400 hover:text-[#D4AF37] transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span className="font-arabic">{language === 'ar' ? 'الرئيسية' : 'Back'}</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              onClick={() => setProfileTab('settings')}
              className={`p-2 rounded-xl border transition-all cursor-pointer ${
                profileTab === 'settings'
                  ? 'bg-[#D4AF37] text-slate-950 border-[#D4AF37]'
                  : 'bg-slate-900/80 border-slate-800 text-slate-400 hover:text-white'
              }`}
              title="Settings"
            >
              <Settings className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Profile Card Header (Avatar + Name + Tagline + Stats) */}
        <div className="flex flex-col items-center text-center pb-5">
          <div className="relative mb-3">
            <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-full p-1 bg-gradient-to-tr from-[#D4AF37] to-[#F3E5AB] shadow-xl shadow-[#D4AF37]/20">
              <img
                src="https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=300&q=80"
                alt="Doaa Saad"
                className="w-full h-full object-cover rounded-full filter brightness-95"
                referrerPolicy="no-referrer"
              />
            </div>
            <span className="absolute bottom-1 right-1 w-4 h-4 rounded-full bg-emerald-500 border-2 border-[#070D1E]" />
          </div>

          <h3 className="text-xl sm:text-2xl font-bold font-serif-brand text-white tracking-tight">
            {userProfile.name || 'Doaa Saad'}
          </h3>
          <p className="text-xs text-slate-400 mt-0.5 font-medium">
            Skincare Lover
          </p>

          {/* 3 Stats Row matching image: 12 Clubs | 248 Followers | 356 Following */}
          <div className="grid grid-cols-3 gap-2 w-full max-w-xs mt-4 pt-3.5 border-t border-slate-800/80 text-center font-mono">
            <div
              onClick={() => setProfileTab('clubs')}
              className="cursor-pointer hover:opacity-80 transition-opacity"
            >
              <span className="text-base sm:text-lg font-extrabold text-[#D4AF37] block">12</span>
              <span className="text-[11px] text-slate-400 font-sans">Clubs</span>
            </div>

            <div className="border-x border-slate-800">
              <span className="text-base sm:text-lg font-extrabold text-[#D4AF37] block">248</span>
              <span className="text-[11px] text-slate-400 font-sans">Followers</span>
            </div>

            <div>
              <span className="text-base sm:text-lg font-extrabold text-[#D4AF37] block">356</span>
              <span className="text-[11px] text-slate-400 font-sans">Following</span>
            </div>
          </div>
        </div>

        {/* ========================================================
            NAVIGATION TABS (My Clubs | My Library | Saved | Reviews | Settings)
            (Matching Zawq_Social_Community_App_profile_fa1501a5.png + My Library)
           ======================================================== */}
        <div className="flex items-center justify-between border-b border-slate-800/80 pt-2 pb-1 overflow-x-auto no-scrollbar gap-1">
          {/* Tab 1: My Clubs */}
          <button
            onClick={() => setProfileTab('clubs')}
            className={`relative flex flex-col items-center gap-1 py-2 px-3 transition-all cursor-pointer shrink-0 ${
              profileTab === 'clubs' ? 'text-[#D4AF37] font-bold' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Users className="w-4 h-4" />
            <span className="text-xs font-arabic">{language === 'ar' ? 'نواديي' : 'My Clubs'}</span>
            {profileTab === 'clubs' && (
              <span className="absolute -bottom-1 left-2 right-2 h-0.5 rounded-full bg-[#D4AF37] shadow-sm shadow-[#D4AF37]" />
            )}
          </button>

          {/* Tab 2: My Library (USER EXPLICIT REQUIREMENT) */}
          <button
            onClick={() => setProfileTab('library')}
            className={`relative flex flex-col items-center gap-1 py-2 px-3 transition-all cursor-pointer shrink-0 ${
              profileTab === 'library' ? 'text-[#D4AF37] font-bold' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Bookmark className="w-4 h-4" />
            <span className="text-xs font-arabic">{language === 'ar' ? 'مكتبتي' : 'My Library'}</span>
            {profileTab === 'library' && (
              <span className="absolute -bottom-1 left-2 right-2 h-0.5 rounded-full bg-[#D4AF37] shadow-sm shadow-[#D4AF37]" />
            )}
          </button>

          {/* Tab 3: Saved */}
          <button
            onClick={() => setProfileTab('saved')}
            className={`relative flex flex-col items-center gap-1 py-2 px-3 transition-all cursor-pointer shrink-0 ${
              profileTab === 'saved' ? 'text-[#D4AF37] font-bold' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Shield className="w-4 h-4" />
            <span className="text-xs font-arabic">{language === 'ar' ? 'المحفوظات' : 'Saved'}</span>
            {profileTab === 'saved' && (
              <span className="absolute -bottom-1 left-2 right-2 h-0.5 rounded-full bg-[#D4AF37] shadow-sm shadow-[#D4AF37]" />
            )}
          </button>

          {/* Tab 4: Reviews */}
          <button
            onClick={() => setProfileTab('reviews')}
            className={`relative flex flex-col items-center gap-1 py-2 px-3 transition-all cursor-pointer shrink-0 ${
              profileTab === 'reviews' ? 'text-[#D4AF37] font-bold' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <MessageSquare className="w-4 h-4" />
            <span className="text-xs font-arabic">{language === 'ar' ? 'مراجعاتي' : 'Reviews'}</span>
            {profileTab === 'reviews' && (
              <span className="absolute -bottom-1 left-2 right-2 h-0.5 rounded-full bg-[#D4AF37] shadow-sm shadow-[#D4AF37]" />
            )}
          </button>

          {/* Tab 5: Settings */}
          <button
            onClick={() => setProfileTab('settings')}
            className={`relative flex flex-col items-center gap-1 py-2 px-3 transition-all cursor-pointer shrink-0 ${
              profileTab === 'settings' ? 'text-[#D4AF37] font-bold' : 'text-slate-400 hover:text-slate-200'
            }`}
          >
            <Settings className="w-4 h-4" />
            <span className="text-xs font-arabic">{language === 'ar' ? 'الإعدادات' : 'Settings'}</span>
            {profileTab === 'settings' && (
              <span className="absolute -bottom-1 left-2 right-2 h-0.5 rounded-full bg-[#D4AF37] shadow-sm shadow-[#D4AF37]" />
            )}
          </button>
        </div>

        {/* ========================================================
            TAB 1 CONTENT: MY CLUBS & SUGGESTED COMMUNITIES
            (Matching Zawq_Social_Community_App_profile_fa1501a5.png)
           ======================================================== */}
        {profileTab === 'clubs' && (
          <div className="pt-4 space-y-6">
            {/* My Clubs Section */}
            <div>
              <div className="flex items-center justify-between mb-3">
                <h4 className="text-sm font-bold text-white font-arabic">
                  {language === 'ar' ? 'نواديي (My Clubs)' : 'My Clubs'}
                </h4>
                <button
                  onClick={() => onNavigateToTab('community')}
                  className="text-xs text-[#D4AF37] hover:underline font-semibold font-arabic cursor-pointer"
                >
                  {language === 'ar' ? 'عرض الكل >' : 'See all >'}
                </button>
              </div>

              {/* Clubs List */}
              <div className="space-y-2.5">
                {/* Club 1: Skincare Routine Club */}
                <div className="flex items-center justify-between p-3 rounded-2xl bg-[#090F24] border border-slate-800/90 hover:border-[#D4AF37]/50 transition-all">
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src="https://images.unsplash.com/photo-1556228720-195a672e8a03?w=200&auto=format&fit=crop&q=80"
                      alt="Skincare Routine Club"
                      className="w-11 h-11 rounded-2xl object-cover border border-[#D4AF37]/40 shrink-0"
                      referrerPolicy="no-referrer"
                    />
                    <div className="min-w-0">
                      <h5 className="text-xs sm:text-sm font-bold text-white truncate">
                        Skincare Routine Club
                      </h5>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        6.2K members · <span className="text-[#D4AF37]">Member</span>
                      </p>
                    </div>
                  </div>

                  <button
                    onClick={() => onNavigateToTab('community')}
                    className="px-4 py-1.5 rounded-full border border-[#D4AF37] text-[#D4AF37] hover:bg-[#D4AF37] hover:text-slate-950 font-bold text-xs transition-all cursor-pointer shrink-0"
                  >
                    View
                  </button>
                </div>

                {/* Club 2: Eastern Perfume Lovers */}
                <div className="flex items-center justify-between p-3 rounded-2xl bg-[#090F24] border border-slate-800/90 hover:border-[#D4AF37]/50 transition-all">
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src="https://images.unsplash.com/photo-1615397349754-cfa2066a298e?w=200&auto=format&fit=crop&q=80"
                      alt="Eastern Perfume Lovers"
                      className="w-11 h-11 rounded-2xl object-cover border border-[#D4AF37]/40 shrink-0"
                      referrerPolicy="no-referrer"
                    />
                    <div className="min-w-0">
                      <h5 className="text-xs sm:text-sm font-bold text-white truncate">
                        Eastern Perfume Lovers
                      </h5>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        4.8K members · <span className="text-[#D4AF37]">Member</span>
                      </p>
                    </div>
                  </div>

                  <button
                    onClick={() => onNavigateToTab('community')}
                    className="px-4 py-1.5 rounded-full border border-[#D4AF37] text-[#D4AF37] hover:bg-[#D4AF37] hover:text-slate-950 font-bold text-xs transition-all cursor-pointer shrink-0"
                  >
                    View
                  </button>
                </div>

                {/* Club 3: Makeup Addicts */}
                <div className="flex items-center justify-between p-3 rounded-2xl bg-[#090F24] border border-slate-800/90 hover:border-[#D4AF37]/50 transition-all">
                  <div className="flex items-center gap-3 min-w-0">
                    <img
                      src="https://images.unsplash.com/photo-1522337360788-8b13dee7a37e?w=200&auto=format&fit=crop&q=80"
                      alt="Makeup Addicts"
                      className="w-11 h-11 rounded-2xl object-cover border border-[#D4AF37]/40 shrink-0"
                      referrerPolicy="no-referrer"
                    />
                    <div className="min-w-0">
                      <h5 className="text-xs sm:text-sm font-bold text-white truncate">
                        Makeup Addicts
                      </h5>
                      <p className="text-[11px] text-slate-400 mt-0.5">
                        3.9K members · <span className="text-[#D4AF37]">Member</span>
                      </p>
                    </div>
                  </div>

                  <button
                    onClick={() => onNavigateToTab('community')}
                    className="px-4 py-1.5 rounded-full border border-[#D4AF37] text-[#D4AF37] hover:bg-[#D4AF37] hover:text-slate-950 font-bold text-xs transition-all cursor-pointer shrink-0"
                  >
                    View
                  </button>
                </div>
              </div>
            </div>

            {/* Suggested Communities Section */}
            <div className="pt-2">
              <div className="flex items-center justify-between mb-3">
                <h4 className="text-sm font-bold text-white font-arabic">
                  {language === 'ar' ? 'مجتمعات مقترحة' : 'Suggested Communities'}
                </h4>
                <button
                  onClick={() => onNavigateToTab('community')}
                  className="text-xs text-[#D4AF37] hover:underline font-semibold font-arabic cursor-pointer"
                >
                  {language === 'ar' ? 'عرض الكل >' : 'See all >'}
                </button>
              </div>

              {/* Body Care & Glow */}
              <div className="flex items-center justify-between p-3 rounded-2xl bg-[#090F24] border border-slate-800/90 hover:border-[#D4AF37]/50 transition-all">
                <div className="flex items-center gap-3 min-w-0">
                  <img
                    src="https://images.unsplash.com/photo-1540555700478-4be289fbecef?w=200&auto=format&fit=crop&q=80"
                    alt="Body Care & Glow"
                    className="w-11 h-11 rounded-2xl object-cover border border-[#D4AF37]/40 shrink-0"
                    referrerPolicy="no-referrer"
                  />
                  <div className="min-w-0">
                    <h5 className="text-xs sm:text-sm font-bold text-white truncate">
                      Body Care & Glow
                    </h5>
                    <p className="text-[11px] text-slate-400 mt-0.5">
                      2.7K members
                    </p>
                  </div>
                </div>

                <button
                  onClick={() => toggleJoinClub('club-body')}
                  className={`px-4 py-1.5 rounded-full font-bold text-xs transition-all cursor-pointer shrink-0 ${
                    joinedClubs['club-body']
                      ? 'border border-[#D4AF37] text-[#D4AF37] hover:bg-[#D4AF37] hover:text-slate-950'
                      : 'bg-gradient-to-r from-[#D4AF37] to-[#C79448] text-slate-950 shadow-md shadow-[#D4AF37]/20 hover:brightness-105'
                  }`}
                >
                  {joinedClubs['club-body'] ? 'Member ✓' : 'Join'}
                </button>
              </div>
            </div>
          </div>
        )}

        {/* ========================================================
            TAB 2 CONTENT: MY LIBRARY SECTION (USER EXPLICIT REQUEST)
           ======================================================== */}
        {profileTab === 'library' && (
          <div className="pt-4 space-y-5 animate-in fade-in duration-200">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="text-sm font-bold text-white font-arabic">
                  {language === 'ar' ? 'مكتبتي الخاصة للجمال' : 'My Beauty Library'}
                </h4>
                <p className="text-[11px] text-slate-400 mt-0.5">
                  {language === 'ar'
                    ? 'رفوفكِ الشخصية، المنتجات المفضلة وقائمة الرغبات'
                    : 'Personalized shelves, holy grails, and tested formulas'}
                </p>
              </div>

              <button
                onClick={() => onNavigateToTab('library')}
                className="px-3 py-1.5 rounded-xl bg-[#D4AF37] text-slate-950 font-bold text-xs hover:brightness-105 cursor-pointer font-arabic"
              >
                {language === 'ar' ? 'إدارة المكتبة' : 'Open Full Library'}
              </button>
            </div>

            {/* Curated Shelves Grid */}
            <div className="grid grid-cols-2 gap-2.5">
              {defaultLibraryShelves.map((shelf) => (
                <div
                  key={shelf.id}
                  onClick={() => onNavigateToTab('library')}
                  className="group relative rounded-2xl overflow-hidden border border-slate-800 bg-[#090F24] p-3 hover:border-[#D4AF37]/60 transition-all cursor-pointer"
                >
                  <div className="relative w-full h-24 rounded-xl overflow-hidden mb-2 bg-slate-900">
                    <img
                      src={shelf.cover}
                      alt={shelf.nameEn}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      referrerPolicy="no-referrer"
                    />
                    <span className="absolute top-1.5 left-1.5 px-2 py-0.5 rounded-full bg-slate-950/80 text-[9px] font-bold text-[#D4AF37] border border-[#D4AF37]/30">
                      {shelf.badge}
                    </span>
                  </div>

                  <h5 className="text-xs font-bold text-white truncate">
                    {language === 'ar' ? shelf.nameAr : shelf.nameEn}
                  </h5>
                  <p className="text-[10px] text-slate-400 mt-0.5 font-mono">
                    {shelf.count}
                  </p>
                </div>
              ))}
            </div>

            {/* Quick Holy-Grail Preview Products */}
            <div className="pt-2 border-t border-slate-800/80">
              <div className="flex items-center justify-between mb-2.5">
                <span className="text-xs font-bold text-[#D4AF37] uppercase tracking-wider font-arabic">
                  {language === 'ar' ? 'أفضل اختياراتي (Top Picks)' : 'My Top Picks'}
                </span>
                <span className="text-[10px] text-slate-400">
                  {products.length} Products Available
                </span>
              </div>

              <div className="grid grid-cols-3 gap-2">
                {products.slice(0, 3).map((prod) => (
                  <div
                    key={prod.id}
                    onClick={() => onOpenProductDetail && onOpenProductDetail(prod)}
                    className="p-2 rounded-xl bg-slate-900/60 border border-slate-800 hover:border-[#D4AF37] transition-all cursor-pointer text-center group"
                  >
                    <div className="w-full h-16 rounded-lg bg-white/5 flex items-center justify-center p-1 mb-1.5">
                      <img
                        src={prod.imageUrl}
                        alt={prod.name}
                        className="w-full h-full object-contain group-hover:scale-105 transition-transform"
                        referrerPolicy="no-referrer"
                      />
                    </div>
                    <span className="text-[9px] font-bold text-[#D4AF37] block truncate">{prod.brand}</span>
                    <h6 className="text-[10px] font-semibold text-white truncate">{prod.name}</h6>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* ========================================================
            TAB 3 CONTENT: SAVED (WISHLIST & BOOKMARKS)
           ======================================================== */}
        {profileTab === 'saved' && (
          <div className="pt-4 space-y-3 animate-in fade-in duration-200">
            <h4 className="text-sm font-bold text-white font-arabic">
              {language === 'ar' ? 'العناصر المحفوظة وقائمة الرغبات' : 'Saved & Wishlist Items'}
            </h4>

            <div className="space-y-2">
              {products.slice(0, 4).map((prod) => (
                <div
                  key={prod.id}
                  onClick={() => onOpenProductDetail && onOpenProductDetail(prod)}
                  className="flex items-center justify-between p-2.5 rounded-2xl bg-[#090F24] border border-slate-800 hover:border-[#D4AF37]/50 transition-all cursor-pointer"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <img
                      src={prod.imageUrl}
                      alt={prod.name}
                      className="w-10 h-10 rounded-xl object-contain bg-white/5 p-1 border border-slate-800"
                      referrerPolicy="no-referrer"
                    />
                    <div className="min-w-0">
                      <span className="text-[9px] text-[#D4AF37] font-bold uppercase block truncate">
                        {prod.brand}
                      </span>
                      <h5 className="text-xs font-bold text-white truncate">{prod.name}</h5>
                    </div>
                  </div>

                  <span className="text-xs font-mono text-[#D4AF37] font-bold">
                    {prod.samplePriceEgp} EGP
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* ========================================================
            TAB 4 CONTENT: REVIEWS & EXPERIENCES
           ======================================================== */}
        {profileTab === 'reviews' && (
          <div className="pt-4 space-y-3 animate-in fade-in duration-200">
            <h4 className="text-sm font-bold text-white font-arabic">
              {language === 'ar' ? 'تجاربي وتقييماتي المنشورة' : 'My Published Reviews'}
            </h4>

            <div className="p-3.5 rounded-2xl bg-[#090F24] border border-slate-800 space-y-2">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold text-white">The Ordinary · Niacinamide 10% + Zinc 1%</span>
                <span className="text-[10px] text-slate-500 font-mono">2d ago</span>
              </div>
              <p className="text-xs text-slate-300 font-arabic leading-relaxed">
                "فرق ملحوظ في تنظيم إفراز الدهون وتصغير حجم المسام. استخدمت عينة الـ 2ml أولاً وتأكدت إنه آمن على بشرتي."
              </p>
              <div className="flex items-center gap-3 text-[11px] text-slate-400 pt-1">
                <span className="flex items-center gap-1 text-rose-400 font-bold">
                  <Heart className="w-3.5 h-3.5 fill-current" /> 42
                </span>
                <span className="flex items-center gap-1">
                  <MessageSquare className="w-3.5 h-3.5" /> 8
                </span>
              </div>
            </div>
          </div>
        )}

        {/* ========================================================
            TAB 5 CONTENT: SETTINGS & PREFERENCES
           ======================================================== */}
        {profileTab === 'settings' && (
          <div className="pt-4 space-y-4 animate-in fade-in duration-200">
            <h4 className="text-sm font-bold text-white font-arabic">
              {language === 'ar' ? 'إعدادات الحساب والتطبيق' : 'Account & App Settings'}
            </h4>

            {/* Language Selection */}
            <div className="p-3.5 rounded-2xl bg-[#090F24] border border-slate-800 flex items-center justify-between">
              <div>
                <span className="text-xs font-bold text-white block">
                  {language === 'ar' ? 'لغة التطبيق' : 'App Language'}
                </span>
                <span className="text-[11px] text-slate-400">
                  {language === 'ar' ? 'العربية نشطة' : 'English Active'}
                </span>
              </div>
              <button
                onClick={onToggleLanguage}
                className="px-3.5 py-1.5 rounded-xl bg-slate-800 hover:bg-[#D4AF37] hover:text-slate-950 font-bold text-xs text-[#D4AF37] transition-all cursor-pointer"
              >
                {language === 'ar' ? 'Switch to English' : 'التحويل للعربية'}
              </button>
            </div>

            {/* Appearance Theme */}
            <div className="p-3.5 rounded-2xl bg-[#090F24] border border-slate-800 flex items-center justify-between">
              <div>
                <span className="text-xs font-bold text-white block">
                  {language === 'ar' ? 'المظهر' : 'Appearance'}
                </span>
                <span className="text-[11px] text-slate-400">
                  {isDark ? 'Dark Mode (Luxury Blue)' : 'Light Mode (Pearl)'}
                </span>
              </div>
              <button
                onClick={onToggleTheme}
                className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-slate-800 hover:bg-[#D4AF37] hover:text-slate-950 font-bold text-xs text-[#D4AF37] transition-all cursor-pointer"
              >
                {isDark ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
                <span>{isDark ? 'Light' : 'Dark'}</span>
              </button>
            </div>

            {/* Eco Points */}
            <div
              onClick={onOpenEcoPoints}
              className="p-3.5 rounded-2xl bg-[#090F24] border border-emerald-500/30 flex items-center justify-between cursor-pointer hover:border-emerald-500 transition-all"
            >
              <div>
                <span className="text-xs font-bold text-white flex items-center gap-1">
                  Eco-Reward Points 🌿
                </span>
                <span className="text-[11px] text-slate-400">Recycle smart bottles & earn free samples</span>
              </div>
              <span className="text-sm font-mono font-bold text-emerald-400">
                {userProfile.points} pts
              </span>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
