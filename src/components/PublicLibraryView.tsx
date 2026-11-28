import React, { useState, useEffect } from 'react';
import {
  Sparkles,
  Heart,
  ThumbsUp,
  Bookmark,
  Share2,
  ExternalLink,
  Lock,
  Search,
  ArrowRight,
  ArrowLeft,
  Check,
  ShieldCheck,
  Layers,
  Star,
  Copy,
  ChevronRight,
  AlertCircle,
  HelpCircle,
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { Product, ProductStatus } from '../types';
import {
  fetchSharedLibraryDetailed,
  getCanonicalLibraryUrl,
  getDisplayLibraryUrl,
  resolveSharedLibraryProducts,
} from '../services/sharedLibraryService';
import { findProductByIdOrAlias } from '../services/productIdentity';
import { SharedLibraryProfile } from '../types';
import { sanitizeImageUrl } from '../services/catalogSanitizer';

interface PublicLibraryViewProps {
  username: string;
  allProducts: Product[];
  onOpenProductDetail: (product: Product) => void;
  onNavigateHome: () => void;
  onNavigateToMyLibrary?: () => void;
  currentUsername?: string;
  language: 'en' | 'ar';
  theme: 'dark' | 'light';
}

type TierFilter = 'all' | 'favorite' | 'recommend' | 'maybe' | 'wishlist' | 'shelves';

export const PublicLibraryView: React.FC<PublicLibraryViewProps> = ({
  username,
  allProducts,
  onOpenProductDetail,
  onNavigateHome,
  onNavigateToMyLibrary,
  currentUsername,
  language,
  theme,
}) => {
  const isDark = theme === 'dark';
  const [profile, setProfile] = useState<SharedLibraryProfile | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [accessDenied, setAccessDenied] = useState(false);
  const [activeFilter, setActiveFilter] = useState<TierFilter>('all');
  const [copied, setCopied] = useState(false);

  const isOwner = Boolean(
    currentUsername &&
    username &&
    currentUsername.toLowerCase().trim() === username.toLowerCase().trim()
  );

  useEffect(() => {
    let isMounted = true;
    setProfile(null);
    setIsLoading(true);
    setNotFound(false);
    setAccessDenied(false);
    setActiveFilter('all');

    fetchSharedLibraryDetailed(username).then((res) => {
      if (!isMounted) return;
      if (res.accessDenied) {
        setAccessDenied(true);
        setIsLoading(false);
        return;
      }
      const data = res.profile;
      if (!data) {
        setNotFound(true);
      } else {
        setProfile(data);
        // Dynamic Social Metadata Updates (OpenGraph & Document Title)
        if (typeof document !== 'undefined') {
          const title = language === 'ar'
            ? `مكتبة ${data.displayName} الجمالية · ذوق (Zawq)`
            : `${data.displayName}'s Beauty Library · Zawq`;
          document.title = title;

          const metaDesc = document.querySelector('meta[name="description"]');
          if (metaDesc) {
            metaDesc.setAttribute(
              'content',
              data.bio || `تصفحي تقييمات ومفضلات العناية بالبشرة الموثقة من مكتبة ${data.displayName} على ذوق.`
            );
          }
          const ogTitle = document.querySelector('meta[property="og:title"]');
          if (ogTitle) ogTitle.setAttribute('content', title);
        }
      }
      setIsLoading(false);
    });

    return () => {
      isMounted = false;
    };
  }, [username, language]);

  const handleCopyLink = async () => {
    try {
      await navigator.clipboard.writeText(getCanonicalLibraryUrl(username));
      setCopied(true);
      confetti({
        particleCount: 30,
        spread: 45,
        origin: { y: 0.6 },
        colors: ['#D4AF37', '#10B981'],
      });
      setTimeout(() => setCopied(false), 3000);
    } catch {}
  };

  // Loading Skeleton State
  if (isLoading) {
    return (
      <div className="w-full max-w-5xl mx-auto px-4 sm:px-6 py-12 animate-pulse space-y-6">
        <div className={`h-48 rounded-3xl ${isDark ? 'bg-[#1C2541]' : 'bg-slate-200'}`} />
        <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className={`h-64 rounded-2xl ${isDark ? 'bg-[#1C2541]' : 'bg-slate-200'}`} />
          ))}
        </div>
      </div>
    );
  }

  // Permission-denied private library state (Firestore rejected non-owner read)
  if (accessDenied) {
    return (
      <div className="w-full max-w-md mx-auto px-4 py-20 text-center space-y-4">
        <div className="w-16 h-16 rounded-full bg-slate-800/80 text-[#D4AF37] border border-[#D4AF37]/40 flex items-center justify-center mx-auto shadow-xl">
          <Lock className="w-8 h-8" />
        </div>
        <h2 className="text-xl font-bold font-serif-brand font-arabic">
          {language === 'ar' ? 'هذه المكتبة خاصة 🔒' : 'This Library is Private 🔒'}
        </h2>
        <p className={`text-xs max-w-sm mx-auto leading-relaxed font-arabic ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
          {language === 'ar'
            ? `اختارت صاحبة مكتبة "@${username}" جعل تقييماتها ومكتبتها خاصة. لا يمكن استعراض المنتجات بدون إذن الوصول.`
            : `The owner of "@${username}" has chosen to keep this beauty library private.`}
        </p>
        <div className="pt-2">
          <button
            onClick={onNavigateHome}
            className="px-6 py-2.5 rounded-full bg-gradient-to-r from-[#D4AF37] to-[#C79448] text-slate-950 font-bold text-xs shadow-md hover:brightness-105 cursor-pointer font-arabic"
          >
            {language === 'ar' ? 'استكشاف مستحضرات ذوق' : 'Explore Zawq Discovery'}
          </button>
        </div>
      </div>
    );
  }

  // Not Found State
  if (notFound || !profile) {
    return (
      <div className="w-full max-w-lg mx-auto px-4 py-20 text-center space-y-4">
        <div className="w-16 h-16 rounded-full bg-amber-500/15 text-amber-500 border border-amber-500/30 flex items-center justify-center mx-auto">
          <AlertCircle className="w-8 h-8" />
        </div>
        <h2 className="text-xl font-bold font-serif-brand">
          {language === 'ar' ? 'المكتبة غير متوفرة' : 'Library Not Found'}
        </h2>
        <p className={`text-xs max-w-sm mx-auto font-arabic ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
          {language === 'ar'
            ? `لم نتمكن من العثور على مكتبة جمالية باسم "@${username}". يرجى التأكد من صحة الرابط أو اسم المستخدم.`
            : `We couldn't find a public beauty library for "@${username}". Please check the URL and try again.`}
        </p>
        <button
          onClick={onNavigateHome}
          className="mt-2 px-6 py-2.5 rounded-full bg-gradient-to-r from-[#D4AF37] to-[#C79448] text-slate-950 font-bold text-xs shadow-md hover:brightness-105 cursor-pointer font-arabic"
        >
          {language === 'ar' ? 'استكشفي منصة ذوق' : 'Explore Zawq Discovery'}
        </button>
      </div>
    );
  }

  // Private Library State (Hidden from public visitors, visible with banner if owner)
  if (!profile.isPublic && !isOwner) {
    return (
      <div className="w-full max-w-md mx-auto px-4 py-20 text-center space-y-4">
        <div className="w-16 h-16 rounded-full bg-slate-800/80 text-[#D4AF37] border border-[#D4AF37]/40 flex items-center justify-center mx-auto shadow-xl">
          <Lock className="w-8 h-8" />
        </div>
        <h2 className="text-xl font-bold font-serif-brand font-arabic">
          {language === 'ar' ? 'هذه المكتبة خاصة 🔒' : 'This Library is Private 🔒'}
        </h2>
        <p className={`text-xs max-w-sm mx-auto leading-relaxed font-arabic ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
          {language === 'ar'
            ? `اختارت ${profile.displayName} جعل تقييماتها ومكتبتها خاصة. لا يمكن استعراض المنتجات بدون إذن الوصول.`
            : `${profile.displayName} has chosen to keep this beauty library private. Products and rankings are not publicly visible.`}
        </p>
        <div className="pt-2">
          <button
            onClick={onNavigateHome}
            className="px-6 py-2.5 rounded-full bg-gradient-to-r from-[#D4AF37] to-[#C79448] text-slate-950 font-bold text-xs shadow-md hover:brightness-105 cursor-pointer font-arabic"
          >
            {language === 'ar' ? 'استكشاف مستحضرات ذوق' : 'Explore Zawq Discovery'}
          </button>
        </div>
      </div>
    );
  }

  // Assemble Products grouped by Tiers (deduplicated & alias-compatible)
  const { rankedByProduct } = resolveSharedLibraryProducts(profile, allProducts);

  const favoriteProducts = rankedByProduct
    .filter((entry) => entry.status === 'favorite')
    .map((entry) => entry.product);

  const recommendProducts = rankedByProduct
    .filter((entry) => entry.status === 'recommend')
    .map((entry) => entry.product);

  const maybeProducts = rankedByProduct
    .filter((entry) => entry.status === 'maybe')
    .map((entry) => entry.product);

  const wishlistProducts = profile.shareWishlist
    ? rankedByProduct.filter((entry) => entry.status === 'wishlist').map((entry) => entry.product)
    : [];

  const totalRankedCount = favoriteProducts.length + recommendProducts.length + maybeProducts.length;

  // Filter products for active tab
  let displayedProducts: { product: Product; tier: ProductStatus }[] = [];
  if (activeFilter === 'all') {
    favoriteProducts.forEach((p) => displayedProducts.push({ product: p, tier: 'favorite' }));
    recommendProducts.forEach((p) => displayedProducts.push({ product: p, tier: 'recommend' }));
    maybeProducts.forEach((p) => displayedProducts.push({ product: p, tier: 'maybe' }));
    if (profile.shareWishlist) {
      wishlistProducts.forEach((p) => displayedProducts.push({ product: p, tier: 'wishlist' }));
    }
  } else if (activeFilter === 'favorite') {
    favoriteProducts.forEach((p) => displayedProducts.push({ product: p, tier: 'favorite' }));
  } else if (activeFilter === 'recommend') {
    recommendProducts.forEach((p) => displayedProducts.push({ product: p, tier: 'recommend' }));
  } else if (activeFilter === 'maybe') {
    maybeProducts.forEach((p) => displayedProducts.push({ product: p, tier: 'maybe' }));
  } else if (activeFilter === 'wishlist') {
    wishlistProducts.forEach((p) => displayedProducts.push({ product: p, tier: 'wishlist' }));
  }

  const sharedShelves = profile.shareShelves ? profile.shelves || [] : [];

  return (
    <div className="w-full max-w-6xl mx-auto px-3 sm:px-6 py-6 sm:py-8 space-y-6">
      {/* OWNER PREVIEW BANNER */}
      {isOwner && (
        <div className={`p-3.5 rounded-2xl border flex flex-col sm:flex-row items-center justify-between gap-3 animate-in fade-in duration-200 ${
          isDark ? 'bg-[#0E162E] border-[#D4AF37]/50 text-[#F5F5F0]' : 'bg-amber-50/90 border-amber-300 text-amber-950'
        }`}>
          <div className="flex flex-wrap items-center gap-2 text-xs font-arabic min-w-0">
            <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 animate-ping shrink-0" />
            <span className="font-bold">
              {language === 'ar' ? 'أنتِ تعاينين النسخة العامة من مكتبتكِ كما تظهر لأصدقائكِ' : 'You are previewing your public library as shared with friends'}
            </span>
            <span className="opacity-75 font-mono text-[11px] break-all">({getDisplayLibraryUrl(username)})</span>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {onNavigateToMyLibrary && (
              <button
                onClick={onNavigateToMyLibrary}
                className="px-3.5 py-1.5 rounded-xl bg-[#D4AF37] text-slate-950 font-bold text-xs hover:brightness-105 cursor-pointer font-arabic"
              >
                {language === 'ar' ? 'إدارة وتعديل المكتبة' : 'Manage & Edit Library'}
              </button>
            )}
          </div>
        </div>
      )}

      {/* PUBLIC HERO PROFILE CARD */}
      <div
        className={`relative rounded-3xl border p-6 sm:p-8 overflow-hidden shadow-2xl transition-all ${
          isDark
            ? 'bg-[#1C2541] border-[#D4AF37]/35 text-[#F5F5F0]'
            : 'bg-white border-[#E5E5DF] text-[#0A1128] shadow-[0_12px_45px_rgba(10,17,40,0.06)]'
        }`}
      >
        {/* Soft Background Radial Gradient */}
        <div className="absolute -top-24 -right-24 w-64 h-64 bg-[#D4AF37]/15 rounded-full blur-3xl pointer-events-none" />

        <div className="relative flex flex-col md:flex-row items-center md:items-start gap-6 text-center md:text-start">
          {/* Avatar with Gold Trim Ring */}
          <div className="relative shrink-0">
            <div className="w-24 h-24 sm:w-28 sm:h-28 rounded-full p-1 bg-gradient-to-tr from-[#D4AF37] to-[#F3E5AB] shadow-xl shadow-[#D4AF37]/25 mx-auto">
              {profile.avatarUrl?.trim() ? (
                <img
                  src={profile.avatarUrl.trim()}
                  alt={profile.displayName}
                  className="w-full h-full rounded-full object-cover"
                  referrerPolicy="no-referrer"
                />
              ) : (
                <div className="w-full h-full rounded-full bg-slate-900 flex items-center justify-center text-xl font-bold text-[#D4AF37]">
                  {profile.displayName.slice(0, 2).toUpperCase()}
                </div>
              )}
            </div>
            <span className="absolute bottom-1 end-1 p-1 rounded-full bg-[#D4AF37] text-slate-950 border-2 border-[#1C2541]" title="Verified Taste Curator">
              <Sparkles className="w-3.5 h-3.5 fill-current" />
            </span>
          </div>

          {/* User Details */}
          <div className="flex-1 min-w-0 space-y-2">
            <div className="flex flex-wrap items-center justify-center md:justify-start gap-2">
              <span className={`text-xs px-2.5 py-0.5 rounded-full font-mono font-bold ${
                isDark ? 'bg-[#D4AF37]/20 text-[#D4AF37] border border-[#D4AF37]/40' : 'bg-amber-100 text-[#8C6D1F] border border-amber-300'
              }`}>
                @{profile.username}
              </span>
              <span className="text-xs px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-500 border border-emerald-500/30 font-semibold flex items-center gap-1 font-arabic">
                <ShieldCheck className="w-3 h-3" />
                <span>{language === 'ar' ? 'مكتبة معتمدة' : 'Verified Collection'}</span>
              </span>
            </div>

            <h1 className="text-2xl sm:text-3xl font-bold font-serif-brand font-arabic tracking-tight">
              {language === 'ar'
                ? `مكتبة ${profile.displayName} الجمالية`
                : `${profile.displayName}'s Beauty Library`}
            </h1>

            <p className={`text-xs sm:text-sm max-w-xl font-arabic leading-relaxed ${
              isDark ? 'text-slate-300' : 'text-slate-600'
            }`}>
              {profile.bio || (language === 'ar'
                ? 'مجموعة مختارة من أفضل مستحضرات العناية بالبشرة والعطور المصنفة بحيادية.'
                : 'A personal, unbiased collection of holy-grail skincare and perfume discoveries.')}
            </p>

            {/* Quick Metrics Bar */}
            <div className="flex flex-wrap items-center justify-center md:justify-start gap-3 pt-2">
              <div className={`px-3 py-1.5 rounded-xl border text-xs flex items-center gap-1.5 ${
                isDark ? 'bg-slate-900/60 border-slate-800' : 'bg-slate-50 border-slate-200'
              }`}>
                <Heart className="w-3.5 h-3.5 text-rose-500 fill-rose-500" />
                <span className="font-bold">{favoriteProducts.length}</span>
                <span className={`text-[11px] font-arabic ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                  {language === 'ar' ? 'مفضل (Holy Grail)' : 'Favorites'}
                </span>
              </div>

              <div className={`px-3 py-1.5 rounded-xl border text-xs flex items-center gap-1.5 ${
                isDark ? 'bg-slate-900/60 border-slate-800' : 'bg-slate-50 border-slate-200'
              }`}>
                <ThumbsUp className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
                <span className="font-bold">{recommendProducts.length}</span>
                <span className={`text-[11px] font-arabic ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                  {language === 'ar' ? 'أوصي به' : 'Recommended'}
                </span>
              </div>

              {sharedShelves.length > 0 && (
                <div className={`px-3 py-1.5 rounded-xl border text-xs flex items-center gap-1.5 ${
                  isDark ? 'bg-slate-900/60 border-slate-800' : 'bg-slate-50 border-slate-200'
                }`}>
                  <Layers className="w-3.5 h-3.5 text-sky-400" />
                  <span className="font-bold">{sharedShelves.length}</span>
                  <span className={`text-[11px] font-arabic ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                    {language === 'ar' ? 'مجموعات مخصصة' : 'Shelves'}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Share & Explore Quick Action Zone */}
          <div className="flex flex-col gap-2 shrink-0 w-full sm:w-auto">
            <button
              onClick={handleCopyLink}
              className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#C79448] text-slate-950 font-bold text-xs flex items-center justify-center gap-2 hover:brightness-105 active:scale-95 transition-all shadow-md cursor-pointer font-arabic"
            >
              {copied ? (
                <>
                  <Check className="w-4 h-4 stroke-[3]" />
                  <span>{language === 'ar' ? 'تم نسخ الرابط!' : 'Link Copied!'}</span>
                </>
              ) : (
                <>
                  <Copy className="w-4 h-4" />
                  <span>{language === 'ar' ? 'نسخ رابط المكتبة' : 'Copy Library Link'}</span>
                </>
              )}
            </button>

            <button
              onClick={onNavigateHome}
              className={`w-full sm:w-auto px-4 py-2 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer font-arabic ${
                isDark
                  ? 'border-slate-700 bg-slate-900/80 text-slate-300 hover:text-white hover:border-[#D4AF37]'
                  : 'border-slate-300 bg-white text-slate-700 hover:text-slate-950 hover:border-[#8C6D1F] shadow-xs'
              }`}
            >
              <span>{language === 'ar' ? 'استكشفي منصة ذوق' : 'Explore Zawq'}</span>
              <ExternalLink className="w-3 h-3" />
            </button>
          </div>
        </div>
      </div>

      {/* FILTER TABS STRIP */}
      <div className="flex flex-wrap items-center justify-between gap-3 pb-2 border-b border-slate-700/60">
        <div className="flex items-center gap-2 w-full max-w-full min-w-0 overflow-x-auto no-scrollbar pb-1">
          <button
            onClick={() => setActiveFilter('all')}
            className={`px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer whitespace-nowrap shrink-0 font-arabic ${
              activeFilter === 'all'
                ? 'bg-[#D4AF37] text-slate-950 font-bold shadow-xs'
                : isDark
                ? 'text-slate-300 hover:text-white bg-[#10192d] border border-slate-800'
                : 'text-slate-700 hover:text-slate-950 bg-white border border-slate-200'
            }`}
          >
            {language === 'ar' ? 'جميع التقييمات' : 'All Picks'} ({totalRankedCount})
          </button>

          <button
            onClick={() => setActiveFilter('favorite')}
            className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer whitespace-nowrap shrink-0 font-arabic ${
              activeFilter === 'favorite'
                ? 'bg-rose-500 text-white font-bold shadow-xs'
                : isDark
                ? 'text-rose-400 bg-rose-500/10 border border-rose-500/30'
                : 'text-rose-700 bg-rose-50 border border-rose-200'
            }`}
          >
            <Heart className="w-3.5 h-3.5 fill-current" />
            <span>{language === 'ar' ? 'المفضل' : 'Favorites'}</span>
            <span className="font-mono text-[10px]">({favoriteProducts.length})</span>
          </button>

          <button
            onClick={() => setActiveFilter('recommend')}
            className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer whitespace-nowrap shrink-0 font-arabic ${
              activeFilter === 'recommend'
                ? 'bg-amber-500 text-slate-950 font-bold shadow-xs'
                : isDark
                ? 'text-amber-400 bg-amber-500/10 border border-amber-500/30'
                : 'text-amber-700 bg-amber-50 border border-amber-200'
            }`}
          >
            <ThumbsUp className="w-3.5 h-3.5 fill-current" />
            <span>{language === 'ar' ? 'أوصي به' : 'Recommend'}</span>
            <span className="font-mono text-[10px]">({recommendProducts.length})</span>
          </button>

          {maybeProducts.length > 0 && (
            <button
              onClick={() => setActiveFilter('maybe')}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer whitespace-nowrap shrink-0 font-arabic ${
                activeFilter === 'maybe'
                  ? 'bg-slate-600 text-white font-bold shadow-xs'
                  : isDark
                  ? 'text-slate-300 bg-slate-800 border border-slate-700'
                  : 'text-slate-700 bg-slate-100 border border-slate-200'
              }`}
            >
              <HelpCircle className="w-3.5 h-3.5" />
              <span>{language === 'ar' ? 'ممكن' : 'Maybe'}</span>
              <span className="font-mono text-[10px]">({maybeProducts.length})</span>
            </button>
          )}

          {profile.shareWishlist && wishlistProducts.length > 0 && (
            <button
              onClick={() => setActiveFilter('wishlist')}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer whitespace-nowrap shrink-0 font-arabic ${
                activeFilter === 'wishlist'
                  ? 'bg-[#D4AF37] text-slate-950 font-bold shadow-xs'
                  : isDark
                  ? 'text-[#D4AF37] bg-[#D4AF37]/10 border border-[#D4AF37]/30'
                  : 'text-[#8C6D1F] bg-amber-50 border border-amber-200'
              }`}
            >
              <Bookmark className="w-3.5 h-3.5" />
              <span>{language === 'ar' ? 'قائمة الرغبات' : 'Wishlist'}</span>
              <span className="font-mono text-[10px]">({wishlistProducts.length})</span>
            </button>
          )}

          {sharedShelves.length > 0 && (
            <button
              onClick={() => setActiveFilter('shelves')}
              className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all cursor-pointer whitespace-nowrap shrink-0 font-arabic ${
                activeFilter === 'shelves'
                  ? 'bg-sky-500 text-white font-bold shadow-xs'
                  : isDark
                  ? 'text-sky-400 bg-sky-500/10 border border-sky-500/30'
                  : 'text-sky-700 bg-sky-50 border border-sky-200'
              }`}
            >
              <Layers className="w-3.5 h-3.5" />
              <span>{language === 'ar' ? 'المجموعات المخصصة' : 'Custom Shelves'}</span>
              <span className="font-mono text-[10px]">({sharedShelves.length})</span>
            </button>
          )}
        </div>

        <span className={`text-xs font-arabic ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
          {displayedProducts.length} {language === 'ar' ? 'مستحضراً معروضاً' : 'items displayed'}
        </span>
      </div>

      {/* VIEW: CUSTOM SHELVES IF SELECTED */}
      {activeFilter === 'shelves' && (
        <div className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-4">
            {sharedShelves.map((shelf) => {
              const shelfProducts = shelf.productIds
                .map((id) => findProductByIdOrAlias(allProducts, id))
                .filter((p): p is Product => Boolean(p));

              return (
                <div
                  key={shelf.id}
                  className={`rounded-2xl border p-4 flex flex-col justify-between transition-all ${
                    isDark ? 'bg-[#1C2541]/90 border-slate-800' : 'bg-white border-[#E5E5DF] shadow-xs'
                  }`}
                >
                  <div>
                    <div className="aspect-video w-full rounded-xl overflow-hidden mb-3 bg-slate-900 border border-slate-700/60 flex items-center justify-center">
                      {sanitizeImageUrl(shelf.coverImage) ? (
                        <img
                          src={sanitizeImageUrl(shelf.coverImage)}
                          alt={shelf.name}
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <div className="w-full h-full flex flex-col items-center justify-center gap-1.5 bg-gradient-to-br from-slate-800 via-slate-900 to-slate-950 text-slate-400">
                          <Layers className="w-7 h-7 text-[#D4AF37]/70" />
                          <span className="text-[10px] font-medium tracking-wide uppercase text-slate-400">
                            {language === 'ar' ? 'رف مشترك' : 'Shared Shelf'}
                          </span>
                        </div>
                      )}
                    </div>
                    <h3 className="text-sm font-bold font-arabic mb-1">{shelf.name}</h3>
                    <p className={`text-xs leading-relaxed font-arabic line-clamp-2 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                      {shelf.description}
                    </p>
                  </div>

                  <div className="mt-4 pt-3 border-t border-slate-700/60 flex items-center justify-between text-xs">
                    <span className="text-slate-400 font-mono text-[11px]">
                      {shelfProducts.length} {language === 'ar' ? 'مستحضرات' : 'products'}
                    </span>
                    <div className="flex -space-x-1.5 overflow-hidden">
                      {shelfProducts.slice(0, 4).map((p) =>
                        sanitizeImageUrl(p.imageUrl) ? (
                          <img
                            key={p.id}
                            src={sanitizeImageUrl(p.imageUrl)}
                            alt={p.name}
                            className="w-6 h-6 rounded-full border border-slate-900 object-cover"
                            title={p.name}
                          />
                        ) : (
                          <span
                            key={p.id}
                            className="w-6 h-6 rounded-full border border-slate-900 bg-slate-800 flex items-center justify-center text-[9px] font-bold text-slate-300"
                            title={p.name}
                          >
                            {p.brand.slice(0, 1)}
                          </span>
                        )
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* VIEW: PRODUCTS GRID */}
      {activeFilter !== 'shelves' && (
        <>
          {displayedProducts.length === 0 ? (
            <div className={`py-16 text-center rounded-3xl border ${
              isDark ? 'bg-[#10192d] border-slate-800' : 'bg-slate-50 border-slate-200'
            }`}>
              <Sparkles className="w-8 h-8 text-slate-500 mx-auto mb-2" />
              <p className="text-sm font-bold font-arabic mb-1">
                {language === 'ar' ? 'لا توجد مستحضرات في هذا التصنيف' : 'No products in this tier'}
              </p>
              <p className={`text-xs font-arabic ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                {language === 'ar' ? 'اختاري "جميع التقييمات" لعرض كامل المجموعة.' : 'Select "All Picks" to view the full library.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3 sm:gap-5">
              {displayedProducts.map(({ product, tier }) => {
                const getTierBadge = () => {
                  switch (tier) {
                    case 'favorite':
                      return (
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-rose-500/20 text-rose-400 border border-rose-500/40 flex items-center gap-1 font-arabic">
                          <Heart className="w-2.5 h-2.5 fill-current" />
                          <span>{language === 'ar' ? 'مفضل' : 'Favorite'}</span>
                        </span>
                      );
                    case 'recommend':
                      return (
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-amber-500/20 text-amber-400 border border-amber-500/40 flex items-center gap-1 font-arabic">
                          <ThumbsUp className="w-2.5 h-2.5 fill-current" />
                          <span>{language === 'ar' ? 'أوصي به' : 'Recommend'}</span>
                        </span>
                      );
                    case 'maybe':
                      return (
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-slate-500/20 text-slate-300 border border-slate-500/40 flex items-center gap-1 font-arabic">
                          <HelpCircle className="w-2.5 h-2.5" />
                          <span>{language === 'ar' ? 'ممكن' : 'Maybe'}</span>
                        </span>
                      );
                    case 'wishlist':
                      return (
                        <span className="px-2 py-0.5 rounded-md text-[10px] font-bold bg-[#D4AF37]/20 text-[#D4AF37] border border-[#D4AF37]/40 flex items-center gap-1 font-arabic">
                          <Bookmark className="w-2.5 h-2.5 fill-current" />
                          <span>{language === 'ar' ? 'قائمة الرغبات' : 'Wishlist'}</span>
                        </span>
                      );
                    default:
                      return null;
                  }
                };

                return (
                  <div
                    key={product.id}
                    onClick={() => onOpenProductDetail(product)}
                    className={`group rounded-2xl border p-3 flex flex-col justify-between transition-all duration-200 hover:-translate-y-1 cursor-pointer shadow-xs ${
                      isDark
                        ? 'bg-[#1C2541]/90 hover:bg-[#222e50] border-slate-800 hover:border-[#D4AF37]/60'
                        : 'bg-white hover:bg-white border-[#E5E5DF] hover:border-[#D4AF37] hover:shadow-md'
                    }`}
                  >
                    <div>
                      {/* Top Tier Badge & Brand */}
                      <div className="flex items-center justify-between gap-1 mb-2 min-w-0">
                        <div className="shrink-0">{getTierBadge()}</div>
                        <span className={`text-[10px] uppercase font-semibold font-mono tracking-wider truncate min-w-0 text-end ${
                          isDark ? 'text-slate-400' : 'text-slate-500'
                        }`}>
                          {product.brand}
                        </span>
                      </div>

                      {/* Product Image Frame */}
                      <div className={`relative aspect-square rounded-xl overflow-hidden mb-2.5 border p-2 flex items-center justify-center ${
                        isDark ? 'bg-[#0A1128] border-slate-800' : 'bg-[#F5F5F0] border-slate-200'
                      }`}>
                        {sanitizeImageUrl(product.imageUrl) ? (
                          <img
                            src={sanitizeImageUrl(product.imageUrl)}
                            alt={product.name}
                            className="max-h-full max-w-full object-contain group-hover:scale-105 transition-transform duration-300"
                            referrerPolicy="no-referrer"
                          />
                        ) : (
                          <div className="flex flex-col items-center justify-center p-3 text-center text-slate-400">
                            <Sparkles className="w-7 h-7 text-[#D4AF37]/60 mb-1" />
                            <span className="text-[10px] font-bold uppercase tracking-wider line-clamp-1">{product.brand}</span>
                          </div>
                        )}
                      </div>

                      <h3 className="text-xs font-bold line-clamp-2 mb-1 group-hover:text-[#D4AF37] transition-colors font-arabic">
                        {language === 'ar' && product.nameAr ? product.nameAr : product.name}
                      </h3>
                    </div>

                    {/* Full-size Pricing & Details Cue */}
                    <div className={`mt-2 pt-2 border-t flex flex-wrap items-center justify-between gap-1 min-w-0 ${isDark ? 'border-slate-700/60' : 'border-slate-200'}`}>
                      <div className="min-w-0">
                        <span className={`text-xs font-bold font-mono block ${isDark ? 'text-[#D4AF37]' : 'text-[#8C6D1F]'}`}>
                          {typeof product.priceEgp === 'number' && product.priceEgp > 0
                            ? `${product.priceEgp} EGP${product.priceVerified ? '' : language === 'ar' ? ' (تقديري)' : ' (est.)'}`
                            : language === 'ar'
                            ? 'السعر غير متوفر'
                            : 'Unavailable'}
                        </span>
                        <span className={`text-[10px] font-mono ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                          {product.size || '—'}
                        </span>
                      </div>

                      <span className={`inline-flex items-center gap-0.5 text-[11px] font-semibold font-arabic shrink-0 ${isDark ? 'text-slate-300 group-hover:text-[#D4AF37]' : 'text-slate-700 group-hover:text-[#8C6D1F]'}`}>
                        <span>{language === 'ar' ? 'التفاصيل' : 'Details'}</span>
                        <ChevronRight className={`w-3.5 h-3.5 ${language === 'ar' ? 'rotate-180' : ''}`} />
                      </span>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}

      {/* PUBLIC DISCOVERY CALL-TO-ACTION (De-risking value proposition) */}
      <div className={`p-6 sm:p-8 rounded-3xl border text-center space-y-3 relative overflow-hidden ${
        isDark
          ? 'bg-gradient-to-b from-[#10192d] to-[#0A1128] border-[#D4AF37]/30'
          : 'bg-gradient-to-b from-[#FAF9F5] to-white border-[#E5E5DF] shadow-md'
      }`}>
        <div className="w-12 h-12 rounded-2xl bg-[#D4AF37]/20 border border-[#D4AF37]/40 flex items-center justify-center text-[#D4AF37] mx-auto shadow-sm">
          <Sparkles className="w-6 h-6" />
        </div>
        <h3 className="text-lg sm:text-xl font-bold font-serif-brand font-arabic">
          {language === 'ar' ? 'اكتشفي المنتجات المناسبة لكِ مع ذوق' : 'Discover Beauty That Suits You on Zawq'}
        </h3>
        <p className={`text-xs max-w-lg mx-auto font-arabic leading-relaxed ${
          isDark ? 'text-slate-300' : 'text-slate-600'
        }`}>
          {language === 'ar'
            ? 'اكتشفي تفاصيل المستحضرات ومكوناتها، تحققي من مدى ملاءمتها لروتينكِ، وصنّفي مفضلاتكِ في مكتبتكِ الجمالية لمشاركتها.'
            : 'Explore ingredients and verified product details, check routine suitability, rank your favorites, and share your personal beauty library.'}
        </p>

        <div className="pt-2 flex flex-wrap items-center justify-center gap-3">
          <button
            onClick={onNavigateHome}
            className="px-6 py-2.5 rounded-full bg-gradient-to-r from-[#D4AF37] to-[#C79448] text-slate-950 font-bold text-xs shadow-md hover:brightness-105 active:scale-95 cursor-pointer font-arabic"
          >
            {language === 'ar' ? 'استكشاف منصة ذوق' : 'Explore Zawq'}
          </button>
        </div>
      </div>
    </div>
  );
};
