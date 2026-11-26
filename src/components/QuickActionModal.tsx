import React, { useState, useEffect } from 'react';
import { X, Bookmark, ThumbsUp, Heart, CheckCircle2, Sparkles, RotateCcw, PackageCheck } from 'lucide-react';
import { Product, ProductStatus, RankTier } from '../types';
import { sanitizeImageUrl } from '../services/catalogSanitizer';

interface QuickActionModalProps {
  product: Product | null;
  currentStatus: ProductStatus;
  isOwned?: boolean;
  isOpen: boolean;
  onClose: () => void;
  onSelectStatus: (productId: string, status: ProductStatus) => void;
  onToggleOwned?: (productId: string) => void;
  onOpenAddToShelf?: (product: Product) => void;
  language: 'en' | 'ar';
  theme: 'dark' | 'light';
}

type MenuState = 'initial' | 'tiers' | 'confirmation';

export const QuickActionModal: React.FC<QuickActionModalProps> = ({
  product,
  currentStatus,
  isOwned = false,
  isOpen,
  onClose,
  onSelectStatus,
  onToggleOwned,
  onOpenAddToShelf,
  language,
  theme,
}) => {
  const [step, setStep] = useState<MenuState>('initial');
  const isDark = theme === 'dark';

  useEffect(() => {
    if (isOpen) {
      setStep('initial');
    }
  }, [isOpen, product]);

  if (!isOpen || !product) return null;

  const handleWishlist = () => {
    onSelectStatus(product.id, 'wishlist');
    setStep('confirmation');
  };

  const handleTierSelect = (tier: RankTier) => {
    onSelectStatus(product.id, tier);
    setStep('confirmation');
  };

  const handleReset = () => {
    onSelectStatus(product.id, 'unranked');
    onClose();
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/80 backdrop-blur-sm animate-in fade-in duration-200"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`relative w-full max-w-sm rounded-2xl border shadow-2xl p-6 overflow-hidden ${
          isDark
            ? 'bg-[#1C2541] border-[#D4AF37]/30 text-[#F5F5F0]'
            : 'bg-white border-[#E5E5DF] text-[#0A1128] shadow-[0_10px_35px_rgba(10,17,40,0.12)]'
        }`}
      >
        {/* Soft gold backdrop glow */}
        <div className="absolute -top-16 -right-16 w-32 h-32 bg-[#D4AF37]/10 rounded-full blur-2xl pointer-events-none" />

        {/* Header with Product Preview */}
        {step !== 'confirmation' && (
          <div className={`flex items-center justify-between pb-4 border-b mb-5 ${isDark ? 'border-slate-800' : 'border-[#E5E5DF]'}`}>
            <div className="flex items-center gap-3">
              <div
                className={`w-12 h-12 rounded-xl border p-1 overflow-hidden shrink-0 flex items-center justify-center ${
                  isDark ? 'bg-[#0A1128] border-slate-700' : 'bg-[#F5F5F0] border-[#E5E5DF]'
                }`}
              >
                {sanitizeImageUrl(product.imageUrl) ? (
                  <img
                    src={sanitizeImageUrl(product.imageUrl)}
                    alt={product.name}
                    className="w-full h-full object-cover rounded-lg"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <Sparkles className="w-5 h-5 text-[#D4AF37]/70" />
                )}
              </div>
              <div className="min-w-0">
                <p className="text-xs text-slate-400 uppercase font-semibold">{product.brand}</p>
                <h4 className="text-sm font-semibold truncate font-arabic">
                  {language === 'ar' && product.nameAr ? product.nameAr : product.name}
                </h4>
                <p className={`text-xs font-mono tabular-nums font-bold ${isDark ? 'text-[#D4AF37]' : 'text-[#8C6D1F]'}`}>
                  {typeof product.priceEgp === 'number' && product.priceEgp > 0
                    ? `${product.size ? `${product.size} · ` : ''}${product.priceEgp} EGP${product.priceVerified ? '' : language === 'ar' ? ' (تقديري)' : ' (est.)'}`
                    : product.size || (language === 'ar' ? 'السعر غير متوفر' : 'Price unavailable')}
                </p>
              </div>
            </div>
            <button
              onClick={onClose}
              className={`p-1 rounded-lg transition-colors cursor-pointer ${
                isDark ? 'text-slate-400 hover:text-white' : 'text-slate-400 hover:text-slate-900'
              }`}
              aria-label="Close dialog"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        )}

        {/* STATE 1: INITIAL */}
        {step === 'initial' && (
          <div className="flex flex-col gap-3">
            <button
              onClick={handleWishlist}
              className="w-full flex items-center justify-center gap-2.5 py-3.5 px-4 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#C79448] hover:brightness-105 text-slate-950 font-bold text-sm transition-all shadow-md active:scale-98 cursor-pointer font-arabic"
            >
              <Bookmark className="w-4 h-4 fill-slate-950" />
              <span>{language === 'ar' ? 'نفسي أجربه' : 'Want to Try (Wishlist)'}</span>
            </button>

            <button
              onClick={() => setStep('tiers')}
              className={`w-full flex items-center justify-center gap-2.5 py-3.5 px-4 rounded-xl border font-semibold text-sm transition-all active:scale-98 cursor-pointer font-arabic ${
                isDark
                  ? 'bg-[#10192d] hover:bg-[#16233d] border-[#D4AF37]/50 text-slate-100 hover:border-[#D4AF37]'
                  : 'bg-[#F5F5F0] hover:bg-white border-[#E5E5DF] text-[#0A1128] hover:border-[#D4AF37]'
              }`}
            >
              <ThumbsUp className="w-4 h-4 text-[#D4AF37]" />
              <span>{language === 'ar' ? 'جربته' : 'Tried It (Rank It)'}</span>
            </button>

            {onToggleOwned && (
              <button
                type="button"
                onClick={() => onToggleOwned(product.id)}
                className={`w-full flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl border font-semibold text-xs transition-all cursor-pointer font-arabic ${
                  isOwned
                    ? 'bg-emerald-500/15 border-emerald-500 text-emerald-500'
                    : isDark
                    ? 'bg-[#10192d] border-slate-700 text-slate-300 hover:border-emerald-500/50'
                    : 'bg-[#FAF9F5] border-[#E5E5DF] text-slate-700 hover:border-emerald-600'
                }`}
              >
                <PackageCheck className="w-4 h-4" />
                <span>
                  {isOwned
                    ? language === 'ar'
                      ? 'لديّ بالفعل في الحمام ✓'
                      : 'Already Owned ✓'
                    : language === 'ar'
                    ? 'أملك هذا المنتج بالفعل'
                    : 'Mark as Already Owned'}
                </span>
              </button>
            )}

            {currentStatus !== 'unranked' && (
              <button
                onClick={handleReset}
                className="mt-1 flex items-center justify-center gap-1.5 py-2 text-xs text-slate-400 hover:text-rose-500 transition-colors cursor-pointer"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{language === 'ar' ? 'إلغاء التقييم والعودة للحالة الأولى' : 'Remove from status'}</span>
              </button>
            )}
          </div>
        )}

        {/* STATE 2: TRIED IT (4 TIERS) */}
        {step === 'tiers' && (
          <div className="flex flex-col gap-2.5">
            <p className="text-xs text-slate-400 mb-1 text-center font-arabic">
              {language === 'ar' ? 'اختر تقييمك للمنتج:' : 'Select your tier rating:'}
            </p>

            {/* Favorite */}
            <button
              onClick={() => handleTierSelect('favorite')}
              className={`w-full flex items-center justify-between py-2.5 px-4 rounded-xl border transition-all cursor-pointer ${
                currentStatus === 'favorite'
                  ? 'bg-rose-500/20 border-rose-500 text-rose-500 font-bold'
                  : isDark
                  ? 'bg-[#10192d] hover:bg-rose-500/10 border-slate-700/80 hover:border-rose-500/60'
                  : 'bg-[#F5F5F0] hover:bg-rose-50 border-[#E5E5DF] hover:border-rose-400'
              }`}
            >
              <div className="flex items-center gap-3">
                <Heart className="w-5 h-5 text-rose-500 fill-rose-500" />
                <span className="font-semibold text-sm font-arabic">
                  {language === 'ar' ? 'مفضل' : 'Favorite'}
                </span>
              </div>
              <span className="text-xs text-slate-400">Trophy</span>
            </button>

            {/* Recommend */}
            <button
              onClick={() => handleTierSelect('recommend')}
              className={`w-full flex items-center justify-between py-2.5 px-4 rounded-xl border transition-all cursor-pointer ${
                currentStatus === 'recommend'
                  ? 'bg-amber-500/20 border-amber-500 text-amber-500 font-bold'
                  : isDark
                  ? 'bg-[#10192d] hover:bg-amber-500/10 border-slate-700/80 hover:border-amber-500/60'
                  : 'bg-[#F5F5F0] hover:bg-amber-50 border-[#E5E5DF] hover:border-amber-400'
              }`}
            >
              <div className="flex items-center gap-3">
                <ThumbsUp className="w-5 h-5 text-amber-500 fill-amber-500" />
                <span className="font-semibold text-sm font-arabic">
                  {language === 'ar' ? 'أوصي به' : 'Recommend'}
                </span>
              </div>
              <span className="text-xs text-slate-400">Great</span>
            </button>

            {/* Maybe */}
            <button
              onClick={() => handleTierSelect('maybe')}
              className={`w-full flex items-center justify-between py-2.5 px-4 rounded-xl border transition-all cursor-pointer ${
                currentStatus === 'maybe'
                  ? 'bg-slate-500/20 border-slate-500 font-bold'
                  : isDark
                  ? 'bg-[#10192d] hover:bg-slate-800 border-slate-700'
                  : 'bg-[#F5F5F0] hover:bg-slate-100 border-[#E5E5DF]'
              }`}
            >
              <div className="flex items-center gap-3">
                <span className="text-xl">🤔</span>
                <span className="font-semibold text-sm font-arabic">
                  {language === 'ar' ? 'ممكن' : 'Maybe'}
                </span>
              </div>
              <span className="text-xs text-slate-400">Neutral</span>
            </button>

            {/* Skip */}
            <button
              onClick={() => handleTierSelect('skip')}
              className={`w-full flex items-center justify-between py-2.5 px-4 rounded-xl border transition-all cursor-pointer ${
                currentStatus === 'skip'
                  ? 'bg-red-500/20 border-red-500 text-red-500 font-bold'
                  : isDark
                  ? 'bg-[#10192d] hover:bg-red-950/30 border-slate-700 hover:border-red-600'
                  : 'bg-[#F5F5F0] hover:bg-red-50 border-[#E5E5DF] hover:border-red-400'
              }`}
            >
              <div className="flex items-center gap-3">
                <X className="w-5 h-5 text-red-500 stroke-[2.5]" />
                <span className="font-semibold text-sm font-arabic">
                  {language === 'ar' ? 'تخطي' : 'Skip'}
                </span>
              </div>
              <span className="text-xs text-slate-400">Pass</span>
            </button>

            <button
              onClick={() => setStep('initial')}
              className="mt-2 text-xs text-slate-400 hover:text-[#D4AF37] transition-colors text-center cursor-pointer"
            >
              {language === 'ar' ? '← رجوع' : '← Back'}
            </button>
          </div>
        )}

        {/* STATE 3: CONFIRMATION */}
        {step === 'confirmation' && (
          <div className="flex flex-col items-center justify-center py-6 text-center animate-in zoom-in-95 duration-200">
            <div className="relative mb-4">
              <div className="w-16 h-16 rounded-full bg-gradient-to-tr from-[#D4AF37]/20 to-amber-400/20 border-2 border-[#D4AF37] flex items-center justify-center text-[#D4AF37]">
                <CheckCircle2 className="w-8 h-8" />
              </div>
              <Sparkles className="absolute -top-1 -right-1 w-5 h-5 text-[#D4AF37] animate-pulse" />
            </div>

            <div className="w-full space-y-2">
              <button
                onClick={onClose}
                className="w-full py-3 px-6 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#C79448] text-slate-950 font-bold text-sm shadow-md hover:brightness-105 transition-all active:scale-98 cursor-pointer font-arabic"
              >
                {language === 'ar' ? 'حسناً' : 'Done'}
              </button>

              {onOpenAddToShelf && (
                <button
                  onClick={() => {
                    onClose();
                    onOpenAddToShelf(product);
                  }}
                  className={`w-full py-2.5 px-4 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 cursor-pointer transition-colors ${
                    isDark
                      ? 'border-slate-700 bg-[#121B38] text-slate-200 hover:border-[#D4AF37]'
                      : 'border-[#E5E5DF] bg-white text-slate-700 hover:border-[#D4AF37]'
                  }`}
                >
                  <Bookmark className="w-3.5 h-3.5 text-[#D4AF37]" />
                  <span>{language === 'ar' ? 'أضيفي لمجموعة مخصصة (Add to Shelf)' : 'Add to Shelf / Collection'}</span>
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
