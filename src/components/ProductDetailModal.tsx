import React, { useState } from 'react';
import {
  X,
  ArrowLeft,
  Star,
  CheckCircle,
  ExternalLink,
  Bell,
  FlaskConical,
  Sparkles,
  Bookmark,
  Heart,
  ThumbsUp,
  HelpCircle,
  XCircle,
  ShieldCheck,
  ChevronRight,
} from 'lucide-react';
import { Product, ProductStatus } from '../types';
import { zawqStore } from '../services/store';

interface ProductDetailModalProps {
  product: Product | null;
  status: ProductStatus;
  isOpen: boolean;
  onClose: () => void;
  onOrderSample: (product: Product) => void;
  onToggleWishlist: (productId: string) => void;
  onUpdateRank?: (productId: string, status: ProductStatus) => void;
  allProducts?: Product[];
  onSelectProduct?: (product: Product) => void;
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
  onUpdateRank,
  allProducts = [],
  onSelectProduct,
  language,
  theme,
}) => {
  const [selectedImageIndex, setSelectedImageIndex] = useState(0);
  const [activeTab, setActiveTab] = useState<'overview' | 'ingredients' | 'reviews'>('overview');
  const [isNotified, setIsNotified] = useState(false);
  const isDark = theme === 'dark';

  if (!isOpen || !product) return null;

  const gallery =
    product.galleryUrls && product.galleryUrls.length > 0
      ? product.galleryUrls
      : [product.imageUrl];

  const currentImage = gallery[selectedImageIndex] || product.imageUrl;

  // Filter real reviews from central store matching product or brand
  const allReviews = zawqStore.getReviews ? zawqStore.getReviews() : [];
  const productReviews = allReviews.filter(
    (r) =>
      r.productName.toLowerCase().includes(product.name.toLowerCase()) ||
      product.name.toLowerCase().includes(r.productName.toLowerCase()) ||
      r.productName.toLowerCase().includes(product.brand.toLowerCase())
  );

  // Related products from the same category or brand (excluding current product)
  const relatedProducts = allProducts
    .filter((p) => p.id !== product.id && (p.category === product.category || p.brand === product.brand))
    .slice(0, 4);

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 md:p-6 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-200 overflow-y-auto"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`relative w-full max-w-4xl max-h-[92vh] overflow-y-auto rounded-3xl border shadow-2xl p-5 sm:p-7 md:p-8 my-auto ${
          isDark
            ? 'bg-[#1C2541] border-[#D4AF37]/30 text-[#F5F5F0]'
            : 'bg-white border-[#E5E5DF] text-[#0A1128] shadow-[0_12px_45px_rgba(10,17,40,0.12)]'
        }`}
      >
        {/* Top bar with back navigation and close */}
        <div className={`flex items-center justify-between pb-4 border-b mb-6 ${isDark ? 'border-slate-800' : 'border-[#E5E5DF]'}`}>
          <button
            onClick={onClose}
            className="flex items-center gap-2 text-xs sm:text-sm text-slate-400 hover:text-[#D4AF37] transition-colors cursor-pointer font-arabic"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{language === 'ar' ? 'العودة للاستكشاف' : 'Back to discovery'}</span>
          </button>

          <button
            onClick={onClose}
            className={`p-2 rounded-full border transition-colors cursor-pointer ${
              isDark
                ? 'bg-[#0A1128] border-slate-700 text-slate-400 hover:text-white'
                : 'bg-[#F5F5F0] border-[#E5E5DF] text-slate-600 hover:text-[#0A1128] hover:bg-slate-200'
            }`}
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* 2-Column Split: Image Gallery Left, Purchase & Actions Module Right */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-6 md:gap-8 items-start mb-8">
          {/* Gallery Col (5 cols) */}
          <div className="md:col-span-5 flex flex-col-reverse sm:flex-row gap-3">
            {/* Thumbnails */}
            {gallery.length > 1 && (
              <div className="flex sm:flex-col gap-2 overflow-x-auto sm:overflow-y-auto max-h-72">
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
            )}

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
            <div className="flex items-center gap-2 mb-1">
              <span className={`text-xs font-bold uppercase tracking-wider ${isDark ? 'text-[#D4AF37]' : 'text-[#9A7B1C]'}`}>
                {product.brand}
              </span>
              <span className="text-slate-400 text-xs">·</span>
              <span className="text-xs text-slate-400 font-arabic">{product.category}</span>
            </div>

            <h1 className="text-xl sm:text-2xl font-bold font-serif-brand mb-1 font-arabic leading-snug">
              {language === 'ar' && product.nameAr ? product.nameAr : product.name}
            </h1>

            <p className="text-xs text-slate-400 mb-3 font-mono tabular-nums">
              {product.size}
            </p>

            {/* Rating & Trust Badges */}
            <div className="flex flex-wrap items-center gap-3 mb-4">
              <div className="flex items-center gap-1.5 text-amber-500 text-xs font-bold font-mono">
                <Star className="w-4 h-4 fill-amber-500 text-amber-500" />
                <span>{product.rating}</span>
                <span className="text-slate-400 font-sans font-normal">
                  ({product.reviewsCount} {language === 'ar' ? 'تقييم' : 'reviews'})
                </span>
              </div>
              <span className="text-xs px-2.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-500 border border-emerald-500/20 font-medium flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5" />
                <span>{language === 'ar' ? 'متوفر ومفحوص في مصر' : 'Verified in Egypt'}</span>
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
              className={`text-xs sm:text-sm leading-relaxed mb-5 font-arabic ${
                isDark ? 'text-slate-300' : 'text-slate-600'
              }`}
            >
              {language === 'ar' && product.descriptionAr ? product.descriptionAr : product.description}
            </p>

            {/* Price & Stock Strip */}
            <div className={`flex flex-wrap items-baseline justify-between gap-3 mb-4 pb-4 border-b ${isDark ? 'border-slate-800' : 'border-[#E5E5DF]'}`}>
              <div className="flex items-baseline gap-2">
                <span className="text-2xl sm:text-3xl font-bold font-mono tabular-nums">
                  {product.priceEgp}
                </span>
                <span className={`text-sm font-sans font-bold ${isDark ? 'text-[#D4AF37]' : 'text-[#9A7B1C]'}`}>
                  EGP
                </span>
                <span className="text-xs text-slate-400 font-arabic">({language === 'ar' ? 'الحجم الكامل' : 'Full size'})</span>
              </div>

              <div className="flex items-center gap-1.5 text-xs text-emerald-500 font-medium">
                <span className="w-2 h-2 rounded-full bg-emerald-500" />
                <span className="font-arabic">
                  {language === 'ar'
                    ? `متوفر في ${product.storesCount} صيدلية وموزع معتمد بالقاهرة`
                    : `In Stock at ${product.storesCount} verified stores in Cairo`}
                </span>
              </div>
            </div>

            {/* Save to Library / Quick Rank Tier Selector (Unified 5-status selector) */}
            <div className={`mb-4 p-3 rounded-2xl border transition-all ${
                isDark ? 'bg-slate-900/60 border-slate-800' : 'bg-slate-50 border-slate-200 shadow-xs'
              }`}>
                <div className="flex items-center justify-between mb-2">
                  <span className={`text-xs font-semibold font-arabic ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                    {language === 'ar' ? 'تصنيف المنتج في مكتبتكِ الشخصية:' : 'Your Library Status:'}
                  </span>
                  <span className={`text-[11px] font-mono font-bold uppercase ${
                    isDark ? 'text-[#D4AF37]' : 'text-[#8C6D1F]'
                  }`}>
                    {status === 'wishlist'
                      ? language === 'ar' ? 'قائمة الرغبات (Wishlist)' : 'Wishlist'
                      : status}
                  </span>
                </div>
                <div className="grid grid-cols-5 gap-1">
                  <button
                    onClick={() => onUpdateRank && onUpdateRank(product.id, 'favorite')}
                    className={`py-1.5 px-1 rounded-xl text-[11px] font-semibold flex flex-col sm:flex-row items-center justify-center gap-1 transition-all cursor-pointer font-arabic ${
                      status === 'favorite'
                        ? 'bg-rose-500 text-white shadow-sm'
                        : isDark
                        ? 'bg-rose-500/10 text-rose-400 hover:bg-rose-500/20'
                        : 'bg-rose-50 text-rose-700 border border-rose-200 hover:bg-rose-100'
                    }`}
                  >
                    <Heart className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{language === 'ar' ? 'مفضل' : 'Favorite'}</span>
                  </button>

                  <button
                    onClick={() => onUpdateRank && onUpdateRank(product.id, 'recommend')}
                    className={`py-1.5 px-1 rounded-xl text-[11px] font-semibold flex flex-col sm:flex-row items-center justify-center gap-1 transition-all cursor-pointer font-arabic ${
                      status === 'recommend'
                        ? 'bg-amber-500 text-slate-950 shadow-sm'
                        : isDark
                        ? 'bg-amber-500/10 text-amber-400 hover:bg-amber-500/20'
                        : 'bg-amber-50 text-amber-800 border border-amber-200 hover:bg-amber-100'
                    }`}
                  >
                    <ThumbsUp className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{language === 'ar' ? 'أوصي به' : 'Recommend'}</span>
                  </button>

                  <button
                    onClick={() => onUpdateRank && onUpdateRank(product.id, 'maybe')}
                    className={`py-1.5 px-1 rounded-xl text-[11px] font-semibold flex flex-col sm:flex-row items-center justify-center gap-1 transition-all cursor-pointer font-arabic ${
                      status === 'maybe'
                        ? 'bg-slate-600 text-white shadow-sm'
                        : isDark
                        ? 'bg-slate-800 text-slate-300 hover:bg-slate-700'
                        : 'bg-slate-100 text-slate-700 border border-slate-200 hover:bg-slate-200'
                    }`}
                  >
                    <HelpCircle className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{language === 'ar' ? 'ممكن' : 'Maybe'}</span>
                  </button>

                  <button
                    onClick={() => onToggleWishlist(product.id)}
                    className={`py-1.5 px-1 rounded-xl text-[11px] font-semibold flex flex-col sm:flex-row items-center justify-center gap-1 transition-all cursor-pointer font-arabic ${
                      status === 'wishlist'
                        ? 'bg-[#D4AF37] text-slate-950 font-bold shadow-sm'
                        : isDark
                        ? 'bg-[#D4AF37]/10 text-[#D4AF37] hover:bg-[#D4AF37]/20 border border-[#D4AF37]/30'
                        : 'bg-amber-50 text-[#8C6D1F] border border-amber-300 hover:bg-amber-100'
                    }`}
                  >
                    <Bookmark className={`w-3.5 h-3.5 shrink-0 ${status === 'wishlist' ? 'fill-current' : ''}`} />
                    <span className="truncate">{language === 'ar' ? 'الرغبات' : 'Wishlist'}</span>
                  </button>

                  <button
                    onClick={() => onUpdateRank && onUpdateRank(product.id, 'skip')}
                    className={`py-1.5 px-1 rounded-xl text-[11px] font-semibold flex flex-col sm:flex-row items-center justify-center gap-1 transition-all cursor-pointer font-arabic ${
                      status === 'skip'
                        ? 'bg-red-500 text-white shadow-sm'
                        : isDark
                        ? 'bg-red-500/10 text-red-400 hover:bg-red-500/20'
                        : 'bg-red-50 text-red-700 border border-red-200 hover:bg-red-100'
                    }`}
                  >
                    <XCircle className="w-3.5 h-3.5 shrink-0" />
                    <span className="truncate">{language === 'ar' ? 'تخطي' : 'Skip'}</span>
                  </button>
                </div>
              </div>

            {/* Smart Order Sample Option */}
            <div className="flex flex-col sm:flex-row items-center gap-3 mb-4">
              <button
                onClick={() => onOrderSample(product)}
                className="w-full sm:w-auto flex-1 flex items-center justify-center gap-2.5 py-3 px-5 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#C79448] text-slate-950 font-bold text-sm shadow-md hover:brightness-105 active:scale-98 transition-all cursor-pointer font-arabic"
              >
                <FlaskConical className="w-4 h-4" />
                <span>
                  {language === 'ar'
                    ? `اطلبي عينة تجربة (${product.sampleSize}) بـ ${product.samplePriceEgp} ج.م`
                    : `Order Discovery Sample (${product.sampleSize}) · ${product.samplePriceEgp} EGP`}
                </span>
              </button>

              <button
                onClick={() => setIsNotified(!isNotified)}
                className={`py-3 px-4 rounded-xl border text-xs font-semibold flex items-center justify-center gap-2 transition-all cursor-pointer font-arabic ${
                  isNotified
                    ? 'bg-emerald-500/10 border-emerald-500 text-emerald-500'
                    : isDark
                    ? 'bg-[#10192d] border-slate-700 text-slate-300 hover:text-white'
                    : 'bg-[#F5F5F0] border-[#E5E5DF] text-[#0A1128]'
                }`}
              >
                <Bell className="w-4 h-4" />
                <span>
                  {isNotified
                    ? language === 'ar'
                      ? 'تم تفعيل التنبيه'
                      : 'Alert Set'
                    : language === 'ar'
                    ? 'تنبيه العروض'
                    : 'Price Alert'}
                </span>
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
                <span className="text-xs text-slate-400 font-arabic">
                  {language === 'ar' ? 'شراء الحجم الكامل مع شحن برايم السريع' : 'Full size with next-day Prime'}
                </span>
              </div>
              <a
                href={product.amazonUrl || `https://www.amazon.eg/s?k=${encodeURIComponent(product.name)}`}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-500 text-xs font-semibold transition-colors font-arabic"
              >
                <span>{language === 'ar' ? 'شراء الآن' : 'Buy Full Size'}</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </a>
            </div>
          </div>
        </div>

        {/* "Why You'll Love It" 3-Card Strip */}
        {product.benefits && product.benefits.length > 0 && (
          <div className="mb-6">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 mb-3 font-arabic">
              {language === 'ar' ? 'أهم مميزات التركيبة والنتائج' : "Why you'll love it"}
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
                    <h4 className="text-xs font-bold mb-0.5 font-arabic">{b.title}</h4>
                    <p className="text-[11px] text-slate-400 font-arabic leading-snug">{b.subtitle}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* Tabbed Area: Overview, Key Ingredients, Real Reviews */}
        <div className={`border-t pt-4 mb-6 ${isDark ? 'border-slate-800' : 'border-[#E5E5DF]'}`}>
          <div className={`flex items-center gap-6 border-b mb-3 ${isDark ? 'border-slate-800' : 'border-[#E5E5DF]'}`}>
            {[
              { id: 'overview', labelEn: 'Overview', labelAr: 'نظرة عامة' },
              { id: 'ingredients', labelEn: 'Key Ingredients', labelAr: 'المكونات والتركيبة' },
              { id: 'reviews', labelEn: `Reviews (${productReviews.length || product.reviewsCount})`, labelAr: `آراء وتجارب (${productReviews.length || product.reviewsCount})` },
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as any)}
                className={`pb-2 text-xs sm:text-sm font-semibold transition-colors relative cursor-pointer font-arabic ${
                  activeTab === tab.id
                    ? 'text-[#D4AF37]'
                    : isDark
                    ? 'text-slate-400 hover:text-slate-200'
                    : 'text-slate-500 hover:text-[#0A1128]'
                }`}
              >
                {language === 'ar' ? tab.labelAr : tab.labelEn}
                {activeTab === tab.id && (
                  <span className="absolute bottom-0 left-0 right-0 h-0.5 bg-[#D4AF37] rounded-full" />
                )}
              </button>
            ))}
          </div>

          {activeTab === 'overview' && (
            <div className="text-xs sm:text-sm leading-relaxed font-arabic text-slate-400 space-y-2">
              <p>{language === 'ar' && product.descriptionAr ? product.descriptionAr : product.description}</p>
              <div className="flex flex-wrap items-center gap-2 pt-2">
                <span className="text-xs font-bold text-slate-300">
                  {language === 'ar' ? 'أنواع البشرة المناسبة:' : 'Recommended Skin Types:'}
                </span>
                {product.skinTypes.map((st, idx) => (
                  <span
                    key={idx}
                    className="px-2 py-0.5 rounded-md bg-slate-800/60 text-slate-300 text-xs border border-slate-700/60"
                  >
                    {st}
                  </span>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'ingredients' && (
            <div className="space-y-3">
              <p className="text-xs text-slate-400 font-arabic">
                {language === 'ar'
                  ? 'المكونات الفعالة النشطة المعتمدة في هذا المستحضر:'
                  : 'Active certified key ingredients in this formulation:'}
              </p>
              <div className="flex flex-wrap gap-2">
                {product.ingredients.map((ing, idx) => (
                  <span
                    key={idx}
                    className={`px-3 py-1 rounded-xl border text-xs font-medium ${
                      isDark ? 'bg-[#0A1128] border-slate-800 text-slate-300' : 'bg-[#F5F5F0] border-[#E5E5DF] text-[#0A1128]'
                    }`}
                  >
                    {ing}
                  </span>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'reviews' && (
            <div className="space-y-3">
              {productReviews.length > 0 ? (
                productReviews.map((rev) => (
                  <div
                    key={rev.id}
                    className={`p-3.5 rounded-xl border ${
                      isDark ? 'bg-[#0A1128] border-slate-800' : 'bg-[#F5F5F0] border-[#E5E5DF]'
                    }`}
                  >
                    <div className="flex items-center justify-between mb-1.5">
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-bold">{rev.userName}</span>
                        <span className="text-[10px] text-slate-500 font-mono">{rev.date}</span>
                      </div>
                      <div className="flex text-amber-500 text-xs">
                        {'★'.repeat(rev.rating)}
                        {'☆'.repeat(5 - rev.rating)}
                      </div>
                    </div>
                    <p className="text-xs text-slate-300 font-arabic leading-relaxed">
                      "{rev.reviewText}"
                    </p>
                  </div>
                ))
              ) : (
                <div
                  className={`p-4 rounded-xl border text-center ${
                    isDark ? 'bg-[#0A1128] border-slate-800 text-slate-400' : 'bg-[#F5F5F0] border-[#E5E5DF] text-slate-600'
                  }`}
                >
                  <p className="text-xs font-arabic">
                    {language === 'ar'
                      ? 'كن أول من يقيّم هذا المنتج بعد تجربة العينة في مجتمع ذوق!'
                      : 'Be the first to review this product after testing your discovery vial!'}
                  </p>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Related Products Section (Discovery Continuation) */}
        {relatedProducts.length > 0 && onSelectProduct && (
          <div className={`border-t pt-5 ${isDark ? 'border-slate-800' : 'border-[#E5E5DF]'}`}>
            <div className="flex items-center justify-between mb-3">
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400 font-arabic">
                {language === 'ar' ? 'مستحضرات مشابهة قد تعجبكِ' : 'Related Discoveries'}
              </h3>
            </div>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              {relatedProducts.map((rel) => (
                <div
                  key={rel.id}
                  onClick={() => onSelectProduct(rel)}
                  className={`p-2.5 rounded-xl border cursor-pointer transition-all hover:-translate-y-0.5 group ${
                    isDark
                      ? 'bg-[#10192d] hover:bg-[#15233d] border-slate-800 hover:border-[#D4AF37]/50'
                      : 'bg-[#F5F5F0] hover:bg-white border-[#E5E5DF] hover:border-[#D4AF37]'
                  }`}
                >
                  <div className="aspect-square rounded-lg overflow-hidden mb-2 bg-slate-900/40">
                    <img
                      src={rel.imageUrl}
                      alt={rel.name}
                      className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                      referrerPolicy="no-referrer"
                    />
                  </div>
                  <span className="text-[10px] font-semibold text-slate-400 uppercase block truncate">
                    {rel.brand}
                  </span>
                  <h4 className="text-xs font-bold line-clamp-1 group-hover:text-[#D4AF37] transition-colors font-arabic">
                    {language === 'ar' && rel.nameAr ? rel.nameAr : rel.name}
                  </h4>
                  <div className="flex items-center justify-between text-[11px] font-mono mt-1">
                    <span className="text-slate-400">{rel.sampleSize}</span>
                    <span className="text-[#D4AF37] font-bold">{rel.samplePriceEgp} EGP</span>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
