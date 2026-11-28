import React, { useState, useEffect } from 'react';
import { Plus, Bookmark, ThumbsUp, Heart, X, Sparkles, Sprout, ArrowRightLeft } from 'lucide-react';
import { Product, ProductStatus } from '../types';
import { ExpertTipPulse } from './ExpertTipPulse';
import { sanitizeImageUrl } from '../services/catalogSanitizer';

interface ProductCardProps {
  product: Product;
  status: ProductStatus;
  onOpenQuickAction: (product: Product, e: React.MouseEvent) => void;
  onCardClick: (product: Product) => void;
  onAddToShelf?: (product: Product, e: React.MouseEvent) => void;
  isComparing?: boolean;
  onToggleCompare?: (product: Product, e: React.MouseEvent) => void;
  matchScore?: number;
  matchReason?: string;
  language: 'en' | 'ar';
  theme: 'dark' | 'light';
}

export const ProductCard: React.FC<ProductCardProps> = ({
  product,
  status,
  onOpenQuickAction,
  onCardClick,
  onAddToShelf,
  isComparing = false,
  onToggleCompare,
  matchScore,
  matchReason,
  language,
  theme,
}) => {
  const isDark = theme === 'dark';
  const cleanImageUrl = sanitizeImageUrl(product.imageUrl);
  const [imgError, setImgError] = useState(false);

  useEffect(() => {
    setImgError(false);
  }, [product.imageUrl]);

  const renderStatusBadge = () => {
    switch (status) {
      case 'favorite':
        return (
          <button
            onClick={(e) => onOpenQuickAction(product, e)}
            className="w-8 h-8 rounded-full bg-rose-500/20 border border-rose-500/50 flex items-center justify-center text-rose-500 hover:scale-110 transition-transform cursor-pointer shadow-sm"
            title="Ranked as Favorite"
            aria-label="Ranked as Favorite"
          >
            <Heart className="w-4 h-4 fill-rose-500 text-rose-500" />
          </button>
        );
      case 'recommend':
        return (
          <button
            onClick={(e) => onOpenQuickAction(product, e)}
            className="w-8 h-8 rounded-full bg-amber-500/20 border border-amber-500/50 flex items-center justify-center text-amber-500 hover:scale-110 transition-transform cursor-pointer shadow-sm"
            title="Ranked as Recommend"
            aria-label="Ranked as Recommend"
          >
            <ThumbsUp className="w-4 h-4 fill-amber-500 text-amber-500" />
          </button>
        );
      case 'maybe':
        return (
          <button
            onClick={(e) => onOpenQuickAction(product, e)}
            className="w-8 h-8 rounded-full bg-slate-500/20 border border-slate-500/40 flex items-center justify-center text-base hover:scale-110 transition-transform cursor-pointer shadow-sm"
            title="Ranked as Maybe"
            aria-label="Ranked as Maybe"
          >
            <span role="img" aria-label="thinking">🤔</span>
          </button>
        );
      case 'skip':
        return (
          <button
            onClick={(e) => onOpenQuickAction(product, e)}
            className="w-8 h-8 rounded-full bg-red-500/20 border border-red-500/60 flex items-center justify-center text-red-500 hover:scale-110 transition-transform cursor-pointer shadow-sm"
            title="Ranked as Skip"
            aria-label="Ranked as Skip"
          >
            <X className="w-4 h-4 stroke-[2.5]" />
          </button>
        );
      case 'wishlist':
        return (
          <button
            onClick={(e) => onOpenQuickAction(product, e)}
            className="w-8 h-8 rounded-full bg-[#D4AF37]/20 border border-[#D4AF37] flex items-center justify-center text-[#D4AF37] hover:scale-110 transition-transform cursor-pointer shadow-sm"
            title="In Wishlist / Want to Try"
            aria-label="In Wishlist"
          >
            <Bookmark className="w-4 h-4 fill-[#D4AF37] text-[#D4AF37]" />
          </button>
        );
      case 'unranked':
      default:
        return (
          <button
            onClick={(e) => onOpenQuickAction(product, e)}
            className={`w-8 h-8 rounded-full border flex items-center justify-center text-[#D4AF37] hover:bg-[#D4AF37] hover:text-slate-950 hover:scale-110 transition-all cursor-pointer shadow-sm ${
              isDark
                ? 'bg-[#1C2541] border-[#D4AF37]/60 hover:border-[#D4AF37]'
                : 'bg-white border-[#D4AF37]/60 hover:border-[#D4AF37]'
            }`}
            title="Rate or Add to Wishlist"
            aria-label="Quick action menu"
          >
            <Plus className="w-4 h-4" />
          </button>
        );
    }
  };

  return (
    <div
      onClick={() => onCardClick(product)}
      className={`group relative flex flex-col justify-between rounded-2xl border p-2.5 sm:p-4 transition-all duration-300 hover:-translate-y-1 cursor-pointer overflow-hidden ${
        isDark
          ? 'bg-[#1C2541]/90 hover:bg-[#222e50] border-slate-800 hover:border-[#D4AF37]/50 hover:shadow-xl hover:shadow-black/40'
          : 'bg-white hover:bg-white border-[#E5E5DF] hover:border-[#D4AF37] shadow-[0_4px_20px_rgba(10,17,40,0.04)] hover:shadow-[0_8px_25px_rgba(10,17,40,0.08)]'
      }`}
    >
      {/* Top action button container */}
      <div className="absolute top-3.5 end-3.5 z-10">
        {renderStatusBadge()}
      </div>

      {/* Product Image Area */}
      <div
        className={`relative w-full aspect-square rounded-xl flex items-center justify-center overflow-hidden mb-3 border ${
          isDark
            ? 'bg-gradient-to-b from-slate-900 to-[#0A1128] border-slate-800/60'
            : 'bg-[#F5F5F0] border-[#E5E5DF]'
        }`}
      >
        {cleanImageUrl && !imgError ? (
          <img
            src={cleanImageUrl}
            alt={product.name}
            className="w-full h-full object-cover object-center group-hover:scale-105 transition-transform duration-500 filter brightness-95"
            referrerPolicy="no-referrer"
            loading="lazy"
            onError={() => setImgError(true)}
          />
        ) : (
          <div className="flex flex-col items-center justify-center p-4 text-center text-slate-400">
            <Sparkles className="w-8 h-8 text-[#D4AF37]/60 mb-1.5" />
            <span className="text-[10px] font-bold uppercase tracking-wider line-clamp-1">{product.brand}</span>
          </div>
        )}
        {/* Soft vignette */}
        <div
          className={`absolute inset-0 bg-gradient-to-t via-transparent to-transparent opacity-30 ${
            isDark ? 'from-[#0A1128]' : 'from-[#F5F5F0]'
          }`}
        />

        {/* Dermatologist Expert Tip positioned on image */}
        <div className="absolute bottom-2.5 start-2.5 z-20">
          <ExpertTipPulse product={product} language={language} theme={theme} size="sm" />
        </div>
      </div>

      {/* Details */}
      <div className="flex-1 flex flex-col min-w-0">
        <div className="flex items-center justify-between gap-1 text-[10px] sm:text-[11px] font-semibold tracking-wider uppercase mb-0.5 min-w-0">
          <span className={`truncate min-w-0 ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
            {product.brand}
          </span>
          <span className={`text-[10px] font-arabic font-normal truncate shrink-0 max-w-[46%] ${isDark ? 'text-slate-500' : 'text-slate-400'}`}>
            {product.category}
          </span>
        </div>
        <h3
          className={`text-xs sm:text-sm font-semibold group-hover:text-[#D4AF37] transition-colors line-clamp-1 mb-1 font-arabic leading-snug ${
            isDark ? 'text-[#F5F5F0]' : 'text-[#0A1128]'
          }`}
        >
          {language === 'ar' && product.nameAr ? product.nameAr : product.name}
        </h3>

        {/* Full-Size Volume & Price */}
        <div className={`flex flex-wrap items-center gap-x-1.5 gap-y-0.5 text-[11px] sm:text-xs mb-2 font-mono tabular-nums min-w-0 ${
          isDark ? 'text-slate-400' : 'text-slate-600'
        }`}>
          {product.size && (
            <>
              <span>{product.size}</span>
              <span className="opacity-40">·</span>
            </>
          )}
          {typeof product.priceEgp === 'number' && product.priceEgp > 0 ? (
            <span
              className={`font-bold flex flex-wrap items-center gap-1 ${isDark ? 'text-[#D4AF37]' : 'text-[#8C6D1F]'}`}
              title={
                product.priceVerified && product.priceSource
                  ? product.priceSource
                  : language === 'ar'
                  ? 'سعر تقديري بالكتالوج'
                  : 'Estimated catalog price'
              }
            >
              <span>
                {product.priceEgp.toLocaleString()} {language === 'ar' ? 'ج.م' : 'EGP'}
              </span>
              {!product.priceVerified && (
                <span className="text-[10px] font-normal text-slate-400">
                  {language === 'ar' ? '(تقديري)' : '(est.)'}
                </span>
              )}
            </span>
          ) : (
            <span className="text-[11px] font-sans opacity-75">
              {language === 'ar' ? 'السعر غير متوفر' : 'Price unavailable'}
            </span>
          )}
        </div>

        {matchReason && (
          <p className={`text-[11px] line-clamp-1 mb-2 font-arabic ${isDark ? 'text-amber-300/90' : 'text-[#8C6D1F]'}`}>
            {typeof matchScore === 'number' ? `${matchScore}% · ` : ''}{matchReason}
          </p>
        )}

        {/* Tags: Vegan, Cruelty-free & Compare Action */}
        <div
          className={`mt-auto pt-2 border-t flex flex-wrap items-center justify-between gap-1.5 text-[11px] min-w-0 ${
            isDark ? 'border-slate-800/60 text-slate-400' : 'border-[#E5E5DF] text-slate-500'
          }`}
        >
          <div className="flex items-center flex-wrap gap-x-2 gap-y-1 min-w-0">
            {product.isVegan && (
              <span className="flex items-center gap-1 hover:text-emerald-500 transition-colors">
                <Sprout className="w-3.5 h-3.5 text-emerald-500" />
                <span className="font-arabic">{language === 'ar' ? 'نباتي' : 'Vegan'}</span>
              </span>
            )}
            {product.isCrueltyFree && (
              <span className="flex items-center gap-1 hover:text-slate-300 transition-colors">
                <Sparkles className="w-3.5 h-3.5 text-slate-400" />
                <span className="font-arabic">{language === 'ar' ? 'خالٍ من القسوة' : 'Cruelty-free'}</span>
              </span>
            )}
          </div>

          {onToggleCompare && (
            <button
              type="button"
              onClick={(e) => onToggleCompare(product, e)}
              className={`px-2 py-0.5 rounded-lg border text-[10px] font-bold flex items-center gap-1 transition-all cursor-pointer shrink-0 ${
                isComparing
                  ? 'bg-[#D4AF37] text-slate-950 border-[#D4AF37] shadow-xs'
                  : isDark
                  ? 'bg-slate-900/60 border-slate-700/60 text-slate-400 hover:text-[#D4AF37] hover:border-[#D4AF37]/40'
                  : 'bg-slate-100 border-slate-200 text-slate-600 hover:text-[#9A7B1C] hover:border-[#D4AF37]'
              }`}
              title={isComparing ? 'Remove from comparison' : 'Compare with another product'}
            >
              <ArrowRightLeft className="w-2.5 h-2.5" />
              <span className="font-arabic">{language === 'ar' ? 'مقارنة' : 'Compare'}</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
