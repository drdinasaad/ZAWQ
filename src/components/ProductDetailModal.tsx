import React, { useState } from 'react';
import { X, ArrowLeft, Star, CheckCircle, ExternalLink, Bell, FlaskConical, Sparkles, Bookmark } from 'lucide-react';
import { Product, ProductStatus } from '../types';

interface ProductDetailModalProps {
  product: Product | null;
  status: ProductStatus;
  isOpen: boolean;
  onClose: () => void;
  onOrderSample: (product: Product) => void;
  onToggleWishlist: (productId: string) => void;
  language: 'en' | 'ar';
  theme: 'dark' | 'light';
}

export const ProductDetailModal: React.FC<ProductDetailModalProps> = ({
  product,
  status,
  isOpen,
  onClose,
  onOrderSample,
  onToggleWishlist,
  language,
  theme,
}) => {
  const [selectedImageIndex, setSelectedImageIndex] = useState(0);
  const [activeTab, setActiveTab] = useState<'overview' | 'ingredients' | 'reviews'>('overview');
  const [isNotified, setIsNotified] = useState(false);
  const isDark = theme === 'dark';

  if (!isOpen || !product) return null;

  const gallery = product.galleryUrls && product.galleryUrls.length > 0
    ? product.galleryUrls
    : [product.imageUrl];

  const currentImage = gallery[selectedImageIndex] || product.imageUrl;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 md:p-6 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-200 overflow-y-auto"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`relative w-full max-w-4xl rounded-3xl border shadow-2xl p-6 md:p-8 my-auto overflow-hidden ${
          isDark
            ? 'bg-[#1C2541] border-[#D4AF37]/30 text-[#F5F5F0]'
            : 'bg-white border-[#E5E5DF] text-[#0A1128] shadow-[0_12px_45px_rgba(10,17,40,0.12)]'
        }`}
      >
        {/* Top bar */}
        <div className={`flex items-center justify-between pb-4 border-b mb-6 ${isDark ? 'border-slate-800' : 'border-[#E5E5DF]'}`}>
          <button
            onClick={onClose}
            className="flex items-center gap-2 text-xs sm:text-sm text-slate-400 hover:text-[#D4AF37] transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{language === 'ar' ? 'العودة للنتائج' : 'Back to results'}</span>
          </button>

          <div className="flex items-center gap-2">
            <button
              onClick={() => onToggleWishlist(product.id)}
              className={`p-2 rounded-full border transition-all cursor-pointer ${
                status === 'wishlist'
                  ? 'bg-[#D4AF37]/20 border-[#D4AF37] text-[#D4AF37]'
                  : isDark
                  ? 'bg-[#0A1128] border-slate-700 text-slate-400 hover:text-white'
                  : 'bg-[#F5F5F0] border-[#E5E5DF] text-slate-600 hover:text-[#0A1128]'
              }`}
              title="Add to Want to Try"
            >
              <Bookmark className="w-4 h-4" />
            </button>
            <button
              onClick={onClose}
              className={`p-2 rounded-full border transition-colors cursor-pointer ${
                isDark
                  ? 'bg-[#0A1128] border-slate-700 text-slate-400 hover:text-white'
                  : 'bg-[#F5F5F0] border-[#E5E5DF] text-slate-600 hover:text-[#0A1128]'
              }`}
              aria-label="Close modal"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* 2-Column Split: Image Gallery Left, Purchase Module Right */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-8 items-start mb-8">
          {/* Gallery Col (5 cols) */}
          <div className="md:col-span-5 flex flex-col-reverse sm:flex-row gap-3">
            {/* Thumbnails */}
            <div className="flex sm:flex-col gap-2 overflow-x-auto sm:overflow-y-auto">
              {gallery.map((imgUrl, idx) => (
                <button
                  key={idx}
                  onClick={() => setSelectedImageIndex(idx)}
                  className={`w-14 h-14 rounded-xl overflow-hidden border-2 transition-all shrink-0 cursor-pointer ${
                    selectedImageIndex === idx
                      ? 'border-[#D4AF37] shadow-md shadow-[#D4AF37]/20'
                      : isDark
                      ? 'border-slate-800 opacity-60 hover:opacity-100'
                      : 'border-[#E5E5DF] opacity-70 hover:opacity-100'
                  }`}
                >
                  <img
                    src={imgUrl}
                    alt={`${product.name} thumbnail ${idx + 1}`}
                    className="w-full h-full object-cover"
                    referrerPolicy="no-referrer"
                  />
                </button>
              ))}
            </div>

            {/* Main Image */}
            <div
              className={`flex-1 aspect-square rounded-2xl border overflow-hidden relative shadow-md ${
                isDark ? 'bg-[#0A1128] border-slate-800' : 'bg-[#F5F5F0] border-[#E5E5DF]'
              }`}
            >
              <img
                src={currentImage}
                alt={product.name}
                className="w-full h-full object-cover filter brightness-95"
                referrerPolicy="no-referrer"
              />
            </div>
          </div>

          {/* Product Info & Purchase Module (7 cols) */}
          <div className="md:col-span-7 flex flex-col">
            <span className="text-xs font-bold uppercase tracking-wider text-[#D4AF37] mb-1">
              {product.brand}
            </span>
            <h1 className="text-xl sm:text-2xl font-bold font-serif-brand mb-1 font-arabic">
              {language === 'ar' && product.nameAr ? product.nameAr : product.name}
            </h1>
            <p className="text-xs text-slate-400 mb-3">
              {product.category} · {product.size}
            </p>

            {/* Rating & Badges */}
            <div className="flex flex-wrap items-center gap-3 mb-4">
              <div className="flex items-center gap-1.5 text-amber-500 text-xs font-bold font-mono">
                <Star className="w-4 h-4 fill-amber-500 text-amber-500" />
                <span>{product.rating}</span>
                <span className="text-slate-400 font-sans font-normal">({product.reviewsCount} reviews)</span>
              </div>
              <span className="text-xs px-2.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-500 border border-emerald-500/20 font-medium flex items-center gap-1">
                <CheckCircle className="w-3 h-3" />
                <span>Verified in Egypt</span>
              </span>
              {product.isVegan && (
                <span className="text-xs text-slate-400 flex items-center gap-1">
                  🌱 Vegan
                </span>
              )}
              {product.isCrueltyFree && (
                <span className="text-xs text-slate-400 flex items-center gap-1">
                  🐰 Cruelty-free
                </span>
              )}
            </div>

            {/* Short Description */}
            <p
              className={`text-xs sm:text-sm leading-relaxed mb-6 font-arabic ${
                isDark ? 'text-slate-300' : 'text-slate-600'
              }`}
            >
              {language === 'ar' && product.descriptionAr ? product.descriptionAr : product.description}
            </p>

            {/* Price & Stock Strip */}
            <div className={`flex items-baseline gap-3 mb-4 pb-4 border-b ${isDark ? 'border-slate-800' : 'border-[#E5E5DF]'}`}>
              <div className="text-2xl sm:text-3xl font-bold font-mono tabular-nums">
                {product.priceEgp} <span className="text-sm font-sans font-medium text-[#D4AF37]">EGP</span>
              </div>
              <div className="flex items-center gap-1.5 text-xs text-emerald-500 font-medium">
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                <span>In Stock (Available at {product.storesCount} stores in Cairo/Giza)</span>
              </div>
            </div>

            {/* Smart Order Options */}
            <div className="flex flex-col sm:flex-row items-center gap-3 mb-5">
              <button
                onClick={() => onOrderSample(product)}
                className="w-full sm:w-auto flex-1 flex items-center justify-center gap-2.5 py-3 px-5 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#C79448] text-slate-950 font-bold text-sm shadow-md hover:brightness-105 active:scale-98 transition-all cursor-pointer font-arabic"
              >
                <FlaskConical className="w-4 h-4" />
                <span>
                  {language === 'ar'
                    ? `جرّبي العينة (${product.sampleSize}) بـ ${product.samplePriceEgp} ج.م`
                    : `Order Sample (${product.sampleSize}) · ${product.samplePriceEgp} EGP`}
                </span>
              </button>

              <button
                onClick={() => setIsNotified(!isNotified)}
                className={`py-3 px-4 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer ${
                  isNotified
                    ? 'bg-emerald-500/10 border-emerald-500 text-emerald-500'
                    : isDark
                    ? 'bg-[#10192d] border-slate-700 text-slate-300'
                    : 'bg-[#F5F5F0] border-[#E5E5DF] text-[#0A1128]'
                }`}
              >
                <Bell className="w-4 h-4" />
                <span>{isNotified ? (language === 'ar' ? 'تم تفعيل التنبيه' : 'Alert Set') : (language === 'ar' ? 'تنبيه العروض' : 'Notify Me')}</span>
              </button>
            </div>

            {/* Amazon Affiliate Link Box */}
            <div
              className={`p-3 rounded-xl border flex items-center justify-between ${
                isDark ? 'bg-[#0A1128] border-slate-800' : 'bg-[#F5F5F0] border-[#E5E5DF]'
              }`}
            >
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-amber-500 font-mono">amazon.eg</span>
                <span className="text-xs text-slate-400">
                  {language === 'ar' ? 'شراء الحجم الكامل مع شحن برايم' : 'Full size with next-day Prime'}
                </span>
              </div>
              <a
                href={product.amazonUrl || `https://www.amazon.eg/s?k=${encodeURIComponent(product.name)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-500 text-xs font-semibold transition-colors"
              >
                <span>{language === 'ar' ? 'شراء الآن' : 'Buy on Amazon'}</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        </div>

        {/* "Why You'll Love It" 3-Card Strip */}
        <div className="mb-6">
          <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3">
            {language === 'ar' ? 'لماذا ستعشقين هذا المنتج' : "Why you'll love it"}
          </h3>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {product.benefits.map((b, idx) => (
              <div
                key={idx}
                className={`p-3.5 rounded-xl border flex items-start gap-3 ${
                  isDark ? 'bg-[#10192d] border-slate-800' : 'bg-[#F5F5F0] border-[#E5E5DF]'
                }`}
              >
                <div className="p-2 rounded-lg bg-[#D4AF37]/15 text-[#D4AF37] shrink-0">
                  <Sparkles className="w-4 h-4" />
                </div>
                <div>
                  <h4 className="text-xs font-bold mb-0.5">{b.title}</h4>
                  <p className="text-[11px] text-slate-400">{b.subtitle}</p>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Tabbed Area */}
        <div className={`border-t pt-4 ${isDark ? 'border-slate-800' : 'border-[#E5E5DF]'}`}>
          <div className={`flex items-center gap-6 border-b mb-3 ${isDark ? 'border-slate-800' : 'border-[#E5E5DF]'}`}>
            {(['overview', 'ingredients', 'reviews'] as const).map((tab) => (
              <button
                key={tab}
                onClick={() => setActiveTab(tab)}
                className={`pb-2 text-xs sm:text-sm font-semibold capitalize transition-colors relative cursor-pointer ${
                  activeTab === tab
                    ? 'text-[#D4AF37]'
                    : 'text-slate-400 hover:text-slate-600'
                }`}
              >
                {tab}
                {activeTab === tab && (
                  <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#D4AF37] rounded-full" />
                )}
              </button>
            ))}
          </div>

          {activeTab === 'overview' && (
            <div className="text-xs sm:text-sm leading-relaxed font-arabic text-slate-400">
              <p className="mb-2">{product.description}</p>
              <p className="text-xs">Skin Types Recommended: {product.skinTypes.join(', ')}</p>
            </div>
          )}

          {activeTab === 'ingredients' && (
            <div className="flex flex-wrap gap-2">
              {product.ingredients.map((ing, idx) => (
                <span
                  key={idx}
                  className={`px-2.5 py-1 rounded-lg border text-xs ${
                    isDark ? 'bg-[#0A1128] border-slate-800 text-slate-300' : 'bg-[#F5F5F0] border-[#E5E5DF] text-[#0A1128]'
                  }`}
                >
                  {ing}
                </span>
              ))}
            </div>
          )}

          {activeTab === 'reviews' && (
            <div className="space-y-2.5">
              <div
                className={`p-3 rounded-xl border ${
                  isDark ? 'bg-[#0A1128] border-slate-800' : 'bg-[#F5F5F0] border-[#E5E5DF]'
                }`}
              >
                <div className="flex items-center justify-between mb-1">
                  <span className="text-xs font-bold">Nourhan M. (Cairo)</span>
                  <div className="flex text-amber-500 text-xs">★★★★★</div>
                </div>
                <p className="text-xs text-slate-400 font-arabic">
                  "Ordered the 2ml sample first because I have sensitive skin. It didn't break me out at all and gave such a hydrated finish! Buying the full bottle today."
                </p>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
