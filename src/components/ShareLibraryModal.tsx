import React, { useState, useEffect } from 'react';
import {
  X,
  Share2,
  Copy,
  Check,
  Globe,
  Lock,
  ExternalLink,
  ShieldCheck,
  AlertCircle,
  Smartphone,
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { getCanonicalLibraryUrl, getDisplayLibraryUrl, normalizeUsername } from '../services/sharedLibraryService';
import { useAuth } from '../contexts/AuthContext';
import { UserProfile, ProductStatus } from '../types';
import { CustomShelf } from '../services/store';

interface ShareLibraryModalProps {
  isOpen: boolean;
  onClose: () => void;
  userProfile: UserProfile;
  userRanks: Record<string, ProductStatus>;
  shelves: CustomShelf[];
  onUpdateProfilePrivacy: (
    isPublic: boolean,
    options: { shareWishlist: boolean; shareShelves: boolean }
  ) => Promise<{ ok: boolean; error?: string }> | void;
  onViewPublicLibrary: (username: string) => void;
  language: 'en' | 'ar';
  theme: 'dark' | 'light';
}

export const ShareLibraryModal: React.FC<ShareLibraryModalProps> = ({
  isOpen,
  onClose,
  userProfile,
  onUpdateProfilePrivacy,
  onViewPublicLibrary,
  language,
  theme,
}) => {
  const { updateProfileSettings, isAuthenticated, isEmailVerified } = useAuth();
  const isDark = theme === 'dark';
  const [draftHandle, setDraftHandle] = useState(userProfile.username || '');
  const username = normalizeUsername(userProfile.username || '');
  const canonicalUrl = username ? getCanonicalLibraryUrl(username) : '';
  const displayUrl = username ? getDisplayLibraryUrl(username) : '';

  const isPublic = userProfile.isLibraryPublic === true;
  const shareWishlist = userProfile.shareWishlist === true;
  const shareShelves = userProfile.shareShelves === true;

  const [copied, setCopied] = useState(false);
  const [isConfirmingPrivacyToggle, setIsConfirmingPrivacyToggle] = useState(false);
  const [pendingPrivacyState, setPendingPrivacyState] = useState<boolean | null>(null);
  const [isUpdating, setIsUpdating] = useState(false);
  const [publishError, setPublishError] = useState<string | null>(null);

  useEffect(() => {
    setDraftHandle(userProfile.username || '');
    setPublishError(null);
    setIsConfirmingPrivacyToggle(false);
    setPendingPrivacyState(null);
  }, [userProfile.uid, userProfile.username, isOpen]);

  if (!isOpen) return null;

  const handleSaveHandle = async (e: React.FormEvent) => {
    e.preventDefault();
    setPublishError(null);
    const cleaned = normalizeUsername(draftHandle);
    if (!cleaned || !isAuthenticated) {
      setPublishError(
        language === 'ar'
          ? 'يرجى اختيار اسم مستخدم صالح (أحرف إنجليزية وأرقام فقط).'
          : 'Please enter a valid handle (letters, numbers, _ or -).'
      );
      return;
    }
    setIsUpdating(true);
    try {
      const res = await updateProfileSettings({ username: cleaned });
      if (!res.ok) {
        setPublishError(
          res.error ||
            (language === 'ar' ? 'تعذر حفظ اسم المستخدم.' : 'Could not save handle.')
        );
      }
    } finally {
      setIsUpdating(false);
    }
  };

  const handleCopyLink = async () => {
    if (!canonicalUrl) return;
    try {
      await navigator.clipboard.writeText(canonicalUrl);
      setCopied(true);
      confetti({
        particleCount: 40,
        spread: 50,
        origin: { y: 0.6 },
        colors: ['#D4AF37', '#F3E5AB', '#10B981'],
      });
      setTimeout(() => setCopied(false), 3000);
    } catch {
      setCopied(true);
      setTimeout(() => setCopied(false), 3000);
    }
  };

  const handleNativeShare = async () => {
    if (!canonicalUrl) return;
    if (navigator.share) {
      try {
        await navigator.share({
          title: language === 'ar' ? `مكتبة ${userProfile.name} الجمالية على ذوق` : `${userProfile.name}'s Beauty Library on Zawq`,
          text: language === 'ar' ? 'تصفحي تقييماتي الحقيقية لمستحضرات العناية والبشرة على منصة ذوق:' : 'Explore my verified skincare rankings and holy-grails on Zawq:',
          url: canonicalUrl,
        });
      } catch {
        // User cancelled or share failed
      }
    } else {
      handleCopyLink();
    }
  };

  const handleInitiatePrivacyToggle = () => {
    setPublishError(null);
    const nextPublic = !isPublic;
    if (nextPublic && !isEmailVerified) {
      setPublishError(
        language === 'ar'
          ? 'يجب تفعيل بريدكِ الإلكتروني أولاً قبل نشر مكتبتكِ بشكل عام.'
          : 'Please verify your email address before making your shared library public.'
      );
      return;
    }
    if (nextPublic && !username) {
      setPublishError(
        language === 'ar'
          ? 'يرجى تحديد اسم المستخدم للرابط أولاً قبل جعل المكتبة عامة.'
          : 'Please set your library handle above before making your library public.'
      );
      return;
    }
    setPendingPrivacyState(nextPublic);
    setIsConfirmingPrivacyToggle(true);
  };

  const handleConfirmPrivacyChange = async () => {
    if (pendingPrivacyState === null) return;
    setPublishError(null);
    setIsUpdating(true);
    try {
      const result = await onUpdateProfilePrivacy(pendingPrivacyState, {
        shareWishlist,
        shareShelves,
      });
      if (result && !result.ok) {
        setPublishError(
          result.error ||
            (language === 'ar'
              ? 'تعذر تحديث إعدادات المشاركة حالياً.'
              : 'Could not update shared library settings.')
        );
      } else {
        setIsConfirmingPrivacyToggle(false);
        setPendingPrivacyState(null);
      }
    } finally {
      setIsUpdating(false);
    }
  };

  const handleToggleOption = async (option: 'wishlist' | 'shelves') => {
    setPublishError(null);
    if (!isEmailVerified) {
      setPublishError(
        language === 'ar'
          ? 'يرجى تفعيل البريد الإلكتروني لتحديث إعدادات المكتبة العامة.'
          : 'Please verify your email address to update public library options.'
      );
      return;
    }
    const newOptions = {
      shareWishlist: option === 'wishlist' ? !shareWishlist : shareWishlist,
      shareShelves: option === 'shelves' ? !shareShelves : shareShelves,
    };
    setIsUpdating(true);
    try {
      const result = await onUpdateProfilePrivacy(isPublic, newOptions);
      if (result && !result.ok) {
        setPublishError(
          result.error ||
            (language === 'ar'
              ? 'تعذر حفظ خيارات المشاركة.'
              : 'Could not save sharing options.')
        );
      }
    } finally {
      setIsUpdating(false);
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-200"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`relative w-full max-w-lg rounded-3xl border shadow-2xl p-4 sm:p-7 overflow-hidden my-auto ${
          isDark
            ? 'bg-[#1C2541] border-[#D4AF37]/35 text-[#F5F5F0]'
            : 'bg-white border-[#E5E5DF] text-[#0A1128] shadow-[0_12px_45px_rgba(10,17,40,0.12)]'
        }`}
      >
        {/* Soft Background Accent Glow */}
        <div className="absolute -top-20 -right-20 w-44 h-44 bg-[#D4AF37]/10 rounded-full blur-3xl pointer-events-none" />

        {/* Modal Header */}
        <div className={`flex items-center justify-between gap-2 pb-3.5 border-b mb-5 ${isDark ? 'border-slate-800' : 'border-slate-200'}`}>
          <div className="flex items-center gap-3 min-w-0 flex-1">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-[#D4AF37]/25 to-amber-500/20 border border-[#D4AF37]/40 flex items-center justify-center text-[#D4AF37] shadow-sm shrink-0">
              <Share2 className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base sm:text-lg font-bold font-serif-brand font-arabic">
                {language === 'ar' ? 'مشاركة مكتبتي الشخصية' : 'Share My Beauty Library'}
              </h3>
              <p className={`text-xs font-arabic ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                {language === 'ar' ? 'رابط مخصص وثابت لعرض تقييماتكِ ومجموعاتكِ' : 'Your branded public link to share ratings & shelves'}
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className={`p-1.5 rounded-xl transition-colors cursor-pointer ${
              isDark ? 'text-slate-400 hover:text-white hover:bg-slate-800' : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
            }`}
            aria-label="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Inline Error / Verification Notice Banner */}
        {!isEmailVerified && (
          <div className="mb-4 p-3 rounded-xl bg-amber-500/15 border border-amber-500/40 text-xs font-arabic flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <span className={isDark ? 'text-amber-200' : 'text-amber-900'}>
              {language === 'ar'
                ? 'حسابكِ غير مفعّل بالبريد الإلكتروني بعد. فعّلي بريدكِ من الملف الشخصي لتفعيل النشر العام.'
                : 'Your email is not verified yet. Please verify your email in Profile to publish a public library.'}
            </span>
          </div>
        )}

        {publishError && (
          <div className="mb-4 p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-xs font-arabic flex items-start gap-2">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <span className={isDark ? 'text-rose-200' : 'text-rose-900'}>{publishError}</span>
          </div>
        )}

        {/* Short Branded URL Container */}
        <div className="mb-5 space-y-2">
          <label className={`text-xs font-bold font-arabic block ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
            {language === 'ar' ? 'الرابط المخصص لمكتبتكِ:' : 'Your Canonical Short Link:'}
          </label>
          {!username ? (
            <form onSubmit={handleSaveHandle} className="flex items-center gap-2">
              <input
                type="text"
                required
                minLength={3}
                maxLength={32}
                value={draftHandle}
                onChange={(e) => setDraftHandle(e.target.value)}
                placeholder={language === 'ar' ? 'اختاري اسماً (مثال: mona_glow)' : 'Choose handle (e.g. mona_glow)'}
                dir="ltr"
                className={`flex-1 min-w-0 text-xs px-3 py-2.5 rounded-xl border focus:outline-none focus:border-[#D4AF37] ${
                  isDark ? 'bg-[#0E162E] border-slate-700 text-white' : 'bg-slate-50 border-slate-300 text-[#0A1128]'
                }`}
              />
              <button
                type="submit"
                disabled={isUpdating}
                className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#C79448] text-slate-950 font-bold text-xs cursor-pointer font-arabic shrink-0 disabled:opacity-60"
              >
                {language === 'ar' ? 'حفظ الاسم' : 'Set Handle'}
              </button>
            </form>
          ) : (
            <>
              <div
                className={`p-2.5 rounded-2xl border flex items-center justify-between gap-2 transition-all ${
                  isDark ? 'bg-[#0E162E] border-slate-700/80' : 'bg-slate-50 border-slate-200 shadow-xs'
                }`}
              >
                <div className="flex items-center gap-2 min-w-0 flex-1 px-1">
                  <span className={`text-xs font-mono font-bold select-all truncate ${isDark ? 'text-[#D4AF37]' : 'text-[#8C6D1F]'}`}>
                    {displayUrl}
                  </span>
                </div>

                <div className="flex items-center gap-1.5 shrink-0">
                  <button
                    onClick={handleCopyLink}
                    className="px-3.5 py-1.5 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#C79448] text-slate-950 font-bold text-xs flex items-center gap-1.5 hover:brightness-105 active:scale-95 transition-all shadow-xs cursor-pointer font-arabic"
                  >
                    {copied ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-slate-950 stroke-[3]" />
                        <span>{language === 'ar' ? 'تم النسخ!' : 'Copied!'}</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5 text-slate-950" />
                        <span>{language === 'ar' ? 'نسخ الرابط' : 'Copy'}</span>
                      </>
                    )}
                  </button>

                  {typeof navigator !== 'undefined' && 'share' in navigator && (
                    <button
                      onClick={handleNativeShare}
                      className={`p-2 rounded-xl border transition-all cursor-pointer ${
                        isDark
                          ? 'border-slate-700 bg-slate-800/80 text-slate-300 hover:text-white hover:border-[#D4AF37]'
                          : 'border-slate-200 bg-white text-slate-700 hover:text-slate-950 hover:border-[#8C6D1F] shadow-xs'
                      }`}
                      title={language === 'ar' ? 'مشاركة عبر التطبيقات' : 'Share via App'}
                    >
                      <Smartphone className="w-3.5 h-3.5" />
                    </button>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] pt-1">
                <span className={`font-arabic ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                  {language === 'ar' ? 'يبقى هذا الرابط ثابتاً تلقائياً عند تحديث تقييماتكِ' : 'Link stays permanent as you update your rankings'}
                </span>
                <button
                  onClick={() => {
                    onClose();
                    onViewPublicLibrary(username);
                  }}
                  className={`inline-flex items-center gap-1 font-bold font-arabic hover:underline cursor-pointer ${
                    isDark ? 'text-[#D4AF37]' : 'text-[#8C6D1F]'
                  }`}
                >
                  <span>{language === 'ar' ? 'معاينة الصفحة العامة' : 'Preview Public Page'}</span>
                  <ExternalLink className="w-3 h-3" />
                </button>
              </div>
            </>
          )}
        </div>

        {/* Privacy Status & Controls */}
        <div
          className={`p-4 rounded-2xl border mb-5 transition-all ${
            isDark ? 'bg-[#0E162E] border-slate-800' : 'bg-slate-50 border-slate-200'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2 mb-3">
            <div className="flex items-center gap-2 min-w-0">
              {isPublic ? (
                <div className="w-7 h-7 rounded-lg bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 flex items-center justify-center">
                  <Globe className="w-4 h-4" />
                </div>
              ) : (
                <div className="w-7 h-7 rounded-lg bg-amber-500/15 text-amber-400 border border-amber-500/30 flex items-center justify-center">
                  <Lock className="w-4 h-4" />
                </div>
              )}
              <div>
                <span className="text-xs font-bold font-arabic block">
                  {isPublic
                    ? language === 'ar' ? 'المكتبة عامة ومتاحة للمشاركة 🌐' : 'Public Library 🌐'
                    : language === 'ar' ? 'المكتبة خاصة (مغلقة) 🔒' : 'Private Library 🔒'}
                </span>
                <span className={`text-[11px] font-arabic ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                  {isPublic
                    ? language === 'ar' ? 'يمكن لأي شخص لديه الرابط استعراض تقييماتكِ' : 'Anyone with the link can view your curated beauty picks'
                    : language === 'ar' ? 'الرابط معطّل ولا يمكن لأحد الوصول إلى تقييماتكِ' : 'Link is disabled; no one else can view your library'}
                </span>
              </div>
            </div>

            <button
              onClick={handleInitiatePrivacyToggle}
              disabled={isUpdating}
              className={`px-3 py-1.5 rounded-xl border text-xs font-semibold transition-all cursor-pointer font-arabic disabled:opacity-60 ${
                isDark
                  ? 'border-slate-700 bg-slate-800 hover:border-[#D4AF37] text-slate-200'
                  : 'border-slate-300 bg-white hover:border-[#8C6D1F] text-slate-800 shadow-xs'
              }`}
            >
              {isPublic
                ? language === 'ar' ? 'تحويل إلى خاصة' : 'Make Private'
                : language === 'ar' ? 'تحويل إلى عامة' : 'Make Public'}
            </button>
          </div>

          {/* Privacy Toggle Confirmation Banner */}
          {isConfirmingPrivacyToggle && (
            <div className="mt-3 p-3 rounded-xl bg-amber-500/15 border border-amber-500/40 text-xs font-arabic animate-in fade-in duration-150 space-y-2">
              <div className="flex items-start gap-2">
                <AlertCircle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
                <p className={`font-semibold leading-relaxed ${isDark ? 'text-amber-300' : 'text-amber-900'}`}>
                  {pendingPrivacyState === false
                    ? language === 'ar'
                      ? 'هل أنتِ متأكدة من جعل مكتبتكِ خاصة؟ سيتوقف الرابط العام ولن يتمكن أصدقاؤكِ من فتح تقييماتكِ.'
                      : 'Are you sure you want to make your library private? Public links will be disabled.'
                    : language === 'ar'
                    ? 'هل أنتِ متأكدة من جعل مكتبتكِ عامة؟ سيتمكن أي شخص لديه رابطكِ من استعراض تقييماتكِ.'
                    : 'Are you sure you want to make your library public? Anyone with the link will be able to view it.'}
                </p>
              </div>
              <div className="flex items-center justify-end gap-2 pt-1">
                <button
                  onClick={() => {
                    setIsConfirmingPrivacyToggle(false);
                    setPendingPrivacyState(null);
                  }}
                  className={`px-3 py-1 rounded-lg border text-[11px] cursor-pointer ${
                    isDark ? 'border-slate-700 text-slate-300 hover:text-white' : 'border-slate-300 text-slate-700 hover:text-black bg-white'
                  }`}
                >
                  {language === 'ar' ? 'إلغاء' : 'Cancel'}
                </button>
                <button
                  onClick={handleConfirmPrivacyChange}
                  disabled={isUpdating}
                  className="px-3.5 py-1 rounded-lg bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold text-[11px] shadow-sm cursor-pointer disabled:opacity-60"
                >
                  {language === 'ar' ? 'تأكيد التغيير' : 'Confirm Change'}
                </button>
              </div>
            </div>
          )}

          {/* Granular Sharing Options (Active when Public) */}
          {isPublic && (
            <div className={`mt-3 pt-3 border-t space-y-2 ${isDark ? 'border-slate-800/80' : 'border-slate-200'}`}>
              <span className={`text-[11px] font-bold uppercase tracking-wider block font-arabic ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                {language === 'ar' ? 'خيارات التخصيص للمكتبة العامة:' : 'Public Customization Options:'}
              </span>

              <label className="flex items-center justify-between cursor-pointer text-xs font-arabic select-none py-0.5">
                <span className={isDark ? 'text-slate-300' : 'text-slate-700'}>
                  {language === 'ar' ? 'إظهار قائمة الرغبات (Wishlist)' : 'Include Wishlist in shared view'}
                </span>
                <input
                  type="checkbox"
                  checked={shareWishlist}
                  disabled={isUpdating}
                  onChange={() => handleToggleOption('wishlist')}
                  className="accent-[#D4AF37] w-4 h-4 cursor-pointer"
                />
              </label>

              <label className="flex items-center justify-between cursor-pointer text-xs font-arabic select-none py-0.5">
                <span className={isDark ? 'text-slate-300' : 'text-slate-700'}>
                  {language === 'ar' ? 'إظهار المجموعات المخصصة (Custom Shelves)' : 'Include Custom Shelves'}
                </span>
                <input
                  type="checkbox"
                  checked={shareShelves}
                  disabled={isUpdating}
                  onChange={() => handleToggleOption('shelves')}
                  className="accent-[#D4AF37] w-4 h-4 cursor-pointer"
                />
              </label>
            </div>
          )}
        </div>

        {/* Security / Privacy Guarantee note */}
        <div className={`flex items-start gap-2 text-[11px] font-arabic p-3 rounded-xl border ${
          isDark ? 'bg-slate-900/60 border-slate-800 text-slate-400' : 'bg-slate-50 border-slate-200 text-slate-600'
        }`}>
          <ShieldCheck className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
          <span>
            {language === 'ar'
              ? 'الخصوصية مضمونة: لن يتم أبداً إظهار بريدكِ الإلكتروني، أو رقم هاتفكِ، أو طلباتكِ الخاصة، أو أي بيانات شخصية.'
              : 'Privacy guaranteed: Your email, phone, orders, and addresses are strictly private and never exposed.'}
          </span>
        </div>
      </div>
    </div>
  );
};
