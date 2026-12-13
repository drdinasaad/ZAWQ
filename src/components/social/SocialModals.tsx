import React, { useState } from 'react';
import {
  X,
  Search,
  Sparkles,
  Camera,
  Heart,
  CornerDownRight,
  SlidersHorizontal,
  Clock,
  Flame,
  ArrowDownUp,
  Pencil,
  Trash2,
  Send,
  Check,
  MessageCircle,
} from 'lucide-react';
import { Product } from '../../types';
import { FeedPost, FeedComment, countAllComments } from '../../services/feedService';
import { isProductIdInListOrAlias } from '../../services/productIdentity';
import { AvatarWithFallback, MediaWithFallback } from './AvatarWithFallback';
import { SocialMemberProfile, resolveMemberProfile } from './socialTypes';

/* ========================================================
   1. CREATE POST / SHARE EXPERIENCE MODAL
   ======================================================== */
interface CreatePostModalProps {
  isOpen: boolean;
  products: Product[];
  selectedProductId: string;
  tier: 'favorite' | 'recommend' | 'maybe' | 'skip';
  benefit: string;
  duration: '< 1 week' | '1-4 weeks' | '1-3 months' | '3+ months';
  skinType: 'Oily' | 'Dry' | 'Sensitive' | 'Combination' | 'All';
  acquisition: 'self_purchased' | 'sample' | 'gifted';
  likedAspects: string;
  dislikedAspects: string;
  reviewText: string;
  previewImage: string | null;
  uploadProgress?: number | null;
  imageError?: string | null;
  isSponsored: boolean;
  isSubmitting: boolean;
  errorMessage: string | null;
  needsAuth?: boolean;
  onOpenAuth?: () => void;
  language: 'en' | 'ar';
  onClose: () => void;
  onChangeProductId: (id: string) => void;
  onChangeTier: (tier: 'favorite' | 'recommend' | 'maybe' | 'skip') => void;
  onChangeBenefit: (b: string) => void;
  onChangeDuration: (d: '< 1 week' | '1-4 weeks' | '1-3 months' | '3+ months') => void;
  onChangeSkinType: (s: 'Oily' | 'Dry' | 'Sensitive' | 'Combination' | 'All') => void;
  onChangeAcquisition: (a: 'self_purchased' | 'sample' | 'gifted') => void;
  onChangeLikedAspects: (v: string) => void;
  onChangeDislikedAspects: (v: string) => void;
  onChangeReviewText: (v: string) => void;
  onChangePreviewImage: (dataUrl: string | null) => void;
  onSelectImageFile?: (file: File | null) => void;
  onChangeIsSponsored: (v: boolean) => void;
  onSubmit: (e: React.FormEvent) => void;
}

export const CreatePostModal: React.FC<CreatePostModalProps> = ({
  isOpen,
  products,
  selectedProductId,
  tier,
  benefit,
  duration,
  skinType,
  acquisition,
  likedAspects,
  dislikedAspects,
  reviewText,
  previewImage,
  uploadProgress = null,
  imageError = null,
  isSponsored,
  isSubmitting,
  errorMessage,
  needsAuth = false,
  onOpenAuth,
  language,
  onClose,
  onChangeProductId,
  onChangeTier,
  onChangeBenefit,
  onChangeDuration,
  onChangeSkinType,
  onChangeAcquisition,
  onChangeLikedAspects,
  onChangeDislikedAspects,
  onChangeReviewText,
  onChangePreviewImage,
  onSelectImageFile,
  onChangeIsSponsored,
  onSubmit,
}) => {
  const isAr = language === 'ar';
  const [productSearch, setProductSearch] = useState('');

  if (!isOpen) return null;

  const filteredProducts = productSearch.trim()
    ? products.filter(
        (p) =>
          p.name.toLowerCase().includes(productSearch.toLowerCase()) ||
          p.brand.toLowerCase().includes(productSearch.toLowerCase())
      )
    : products;

  const handleImageSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0] || null;
    e.target.value = '';
    if (!file) return;
    if (onSelectImageFile) {
      onSelectImageFile(file);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 560;
        const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (ctx) {
          ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
          onChangePreviewImage(canvas.toDataURL('image/jpeg', 0.72));
        }
      };
      if (typeof reader.result === 'string') {
        img.src = reader.result;
      }
    };
    reader.readAsDataURL(file);
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-[#0A1128]/70 backdrop-blur-sm animate-in fade-in duration-150"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        dir={isAr ? 'rtl' : 'ltr'}
        className="relative w-full max-w-lg max-h-[90vh] rounded-2xl border border-[#E5DFD3] bg-[#FFFFFF] text-[#0A1128] shadow-2xl flex flex-col overflow-hidden text-start"
      >
        {/* Header */}
        <div className="px-5 py-4 border-b border-[#E5DFD3] bg-[#FAF8F4] flex items-center justify-between shrink-0">
          <div>
            <h3 className="text-base font-bold text-[#0A1128] font-arabic">
              {isAr ? 'شاركي تجربتكِ مع المجتمع' : 'Share Experience'}
            </h3>
            <p className="text-[11px] text-[#64748B] font-arabic">
              {isAr ? 'مراجعة حقيقية تساعد الأخوات على الاختيار الصحيح' : 'Honest reviews help friends choose with confidence'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={isAr ? 'إغلاق' : 'Close'}
            className="min-w-[36px] min-h-[36px] rounded-full flex items-center justify-center text-[#64748B] hover:text-[#0A1128] hover:bg-[#EFEAE0] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Scrollable Body */}
        <form onSubmit={onSubmit} className="flex-1 overflow-y-auto p-5 space-y-4 text-xs">
          {needsAuth && (
            <div className="p-3 rounded-xl bg-[#FAF8F4] border border-[#D4AF37]/60 text-[#0A1128] flex items-center justify-between gap-2.5">
              <span className="text-[11px] font-arabic leading-snug">
                {isAr
                  ? 'سجلي الدخول وأكدي بريدكِ الإلكتروني لنشر تجربتكِ في مجتمع ذوق.'
                  : 'Sign in with a verified account to publish your review to the feed.'}
              </span>
              {onOpenAuth && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenAuth();
                  }}
                  className="px-3 py-1.5 rounded-full bg-[#0A1128] text-[#D4AF37] text-[11px] font-bold shrink-0 cursor-pointer font-arabic"
                >
                  {isAr ? 'تسجيل الدخول' : 'Sign In'}
                </button>
              )}
            </div>
          )}

          {errorMessage && (
            <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs font-arabic">
              {errorMessage}
            </div>
          )}

          {/* Product Picker with quick search */}
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-[#0A1128] block font-arabic">
              {isAr ? '١. اختاري المنتج الذي جربتيه' : '1. Product Tested'}
            </label>
            <div className="relative">
              <Search className="w-3.5 h-3.5 text-[#64748B] absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={productSearch}
                onChange={(e) => setProductSearch(e.target.value)}
                placeholder={isAr ? 'ابحثي باسم المنتج أو البراند...' : 'Filter products by name or brand...'}
                className="w-full py-2 ps-8 pe-3 bg-[#FAF8F4] border border-[#E5DFD3] rounded-t-xl text-xs text-[#0A1128] placeholder:text-[#64748B] focus:outline-none focus:border-[#D4AF37] font-arabic"
              />
            </div>
            <select
              value={selectedProductId}
              onChange={(e) => onChangeProductId(e.target.value)}
              className="w-full max-w-full min-w-0 truncate p-2.5 bg-[#FFFFFF] border border-t-0 border-[#E5DFD3] rounded-b-xl text-xs text-[#0A1128] focus:outline-none focus:border-[#D4AF37]"
            >
              {(filteredProducts.length > 0 ? filteredProducts : products).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.brand} — {p.name}
                </option>
              ))}
            </select>
          </div>

          {/* Personal Verdict / Tier */}
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-[#0A1128] block font-arabic">
              {isAr ? '٢. تقييمكِ الشخصي للمنتج' : '2. Your Verdict'}
            </label>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
              {(
                [
                  { id: 'favorite', labelEn: 'Favorite ★', labelAr: 'المفضلة ★' },
                  { id: 'recommend', labelEn: 'Recommend', labelAr: 'أوصي به' },
                  { id: 'maybe', labelEn: 'Maybe', labelAr: 'محتمل' },
                  { id: 'skip', labelEn: 'Skip', labelAr: 'لا أنصح به' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => onChangeTier(opt.id)}
                  className={`min-h-[36px] px-2.5 py-1.5 rounded-xl text-xs font-bold border transition-all cursor-pointer font-arabic ${
                    tier === opt.id
                      ? 'bg-[#0A1128] text-[#D4AF37] border-[#0A1128]'
                      : 'bg-[#FAF8F4] text-[#475569] border-[#E5DFD3] hover:border-[#D4AF37]'
                  }`}
                >
                  {isAr ? opt.labelAr : opt.labelEn}
                </button>
              ))}
            </div>
          </div>

          {/* Main Review Textarea */}
          <div className="space-y-1.5">
            <label className="text-xs font-bold text-[#0A1128] block font-arabic">
              {isAr ? '٣. احكي تجربتكِ بالتفصيل' : '3. Your Experience & Notes'}
            </label>
            <textarea
              rows={4}
              required
              value={reviewText}
              onChange={(e) => onChangeReviewText(e.target.value)}
              placeholder={
                isAr
                  ? 'كيف كان ملمس المنتج على بشرتكِ؟ وما النتائج التي لاحظتها خلال الاستخدام؟'
                  : 'How did it feel on your skin or hair? What results did you notice?'
              }
              className="w-full p-3 bg-[#FAF8F4] border border-[#E5DFD3] rounded-xl text-xs sm:text-sm text-[#0A1128] placeholder:text-[#64748B] focus:outline-none focus:border-[#D4AF37] font-arabic leading-relaxed"
            />
          </div>

          {/* Concise Context Grid */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <div>
              <label className="text-[11px] font-bold text-[#475569] block mb-1 font-arabic">
                {isAr ? 'مدة الاستخدام' : 'Usage Duration'}
              </label>
              <select
                value={duration}
                onChange={(e) => onChangeDuration(e.target.value as any)}
                className="w-full p-2.5 bg-[#FAF8F4] border border-[#E5DFD3] rounded-xl text-xs text-[#0A1128]"
              >
                <option value="< 1 week">{isAr ? 'أقل من أسبوع' : '< 1 week'}</option>
                <option value="1-4 weeks">{isAr ? '١ - ٤ أسابيع' : '1-4 weeks'}</option>
                <option value="1-3 months">{isAr ? '١ - ٣ شهور' : '1-3 months'}</option>
                <option value="3+ months">{isAr ? '+٣ شهور' : '3+ months'}</option>
              </select>
            </div>

            <div>
              <label className="text-[11px] font-bold text-[#475569] block mb-1 font-arabic">
                {isAr ? 'نوع البشرة' : 'Skin Type'}
              </label>
              <select
                value={skinType}
                onChange={(e) => onChangeSkinType(e.target.value as any)}
                className="w-full p-2.5 bg-[#FAF8F4] border border-[#E5DFD3] rounded-xl text-xs text-[#0A1128]"
              >
                <option value="All">{isAr ? 'لكل أنواع البشرة' : 'All'}</option>
                <option value="Oily">{isAr ? 'دهنية' : 'Oily'}</option>
                <option value="Dry">{isAr ? 'جافة' : 'Dry'}</option>
                <option value="Sensitive">{isAr ? 'حساسة' : 'Sensitive'}</option>
                <option value="Combination">{isAr ? 'مختلطة' : 'Combination'}</option>
              </select>
            </div>

            <div>
              <label className="text-[11px] font-bold text-[#475569] block mb-1 font-arabic">
                {isAr ? 'مصدر المنتج' : 'Obtained Via'}
              </label>
              <select
                value={acquisition}
                onChange={(e) => onChangeAcquisition(e.target.value as any)}
                className="w-full p-2.5 bg-[#FAF8F4] border border-[#E5DFD3] rounded-xl text-xs text-[#0A1128]"
              >
                <option value="self_purchased">{isAr ? 'شراء شخصي' : 'Self-Purchased'}</option>
                <option value="sample">{isAr ? 'حجم تجربة / عينة' : 'Mini / Travel Size'}</option>
                <option value="gifted">{isAr ? 'هدية' : 'Gifted'}</option>
              </select>
            </div>
          </div>

          {/* Primary Benefit + Pros/Cons */}
          <div className="space-y-2">
            <label className="text-[11px] font-bold text-[#475569] block font-arabic">
              {isAr ? 'الفائدة الأساسية وملاحظات سريعة (اختياري)' : 'Key Benefit & Quick Notes (Optional)'}
            </label>
            <select
              value={benefit}
              onChange={(e) => onChangeBenefit(e.target.value)}
              className="w-full p-2.5 bg-[#FAF8F4] border border-[#E5DFD3] rounded-xl text-xs text-[#0A1128] font-arabic"
            >
              <option value="Barrier Repair & Redness Relief">
                {isAr ? 'ترميم الحاجز وتهدئة الاحمرار' : 'Barrier Repair & Redness Relief'}
              </option>
              <option value="Brightening & Dark Spots">
                {isAr ? 'تفتيح البشرة وتقليل البقع' : 'Brightening & Dark Spots'}
              </option>
              <option value="Acne & Oil Control">
                {isAr ? 'تنظيم الدهون ومقاومة الحبوب' : 'Acne & Oil Control'}
              </option>
              <option value="Warm Gourmand & Long Lasting Scent">
                {isAr ? 'ثبات وفوحان عطري مميز' : 'Long-Lasting Signature Scent'}
              </option>
            </select>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
              <input
                type="text"
                value={likedAspects}
                onChange={(e) => onChangeLikedAspects(e.target.value)}
                placeholder={isAr ? 'أكثر ما أعجبكِ (اختياري)' : 'What worked well (optional)'}
                className="w-full p-2.5 bg-[#FAF8F4] border border-[#E5DFD3] rounded-xl text-xs text-[#0A1128] placeholder:text-[#64748B] font-arabic"
              />
              <input
                type="text"
                value={dislikedAspects}
                onChange={(e) => onChangeDislikedAspects(e.target.value)}
                placeholder={isAr ? 'ملاحظة أو عيب (اختياري)' : 'Caution / dislike (optional)'}
                className="w-full p-2.5 bg-[#FAF8F4] border border-[#E5DFD3] rounded-xl text-xs text-[#0A1128] placeholder:text-[#64748B] font-arabic"
              />
            </div>
          </div>

          {/* Optional Image Upload Preview */}
          <div className="p-3 rounded-xl bg-[#FAF8F4] border border-[#E5DFD3] space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <label className="inline-flex items-center gap-2 text-xs font-bold text-[#0A1128] cursor-pointer font-arabic">
                <Camera className="w-4 h-4 text-[#8C6D1F]" />
                <span>{isAr ? 'إرفاق صورة للتجربة (اختياري، حد أقصى 5 ميجابايت)' : 'Attach experience photo (optional, max 5 MB)'}</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={handleImageSelect}
                  disabled={isSubmitting}
                  className="hidden"
                />
              </label>
              {previewImage && (
                <div className="flex items-center gap-2">
                  <img
                    src={previewImage}
                    alt="Preview"
                    className="w-12 h-12 rounded-lg object-cover border border-[#D4AF37]"
                  />
                  <button
                    type="button"
                    disabled={isSubmitting}
                    onClick={() => {
                      if (onSelectImageFile) {
                        onSelectImageFile(null);
                      } else {
                        onChangePreviewImage(null);
                      }
                    }}
                    className="text-xs font-bold text-rose-600 hover:underline disabled:opacity-40 cursor-pointer font-arabic"
                  >
                    {isAr ? 'إزالة' : 'Remove'}
                  </button>
                </div>
              )}
            </div>

            {imageError && (
              <p className="text-[11px] font-semibold text-rose-600 font-arabic">{imageError}</p>
            )}

            {typeof uploadProgress === 'number' && uploadProgress >= 0 && uploadProgress < 100 && (
              <div className="space-y-1">
                <div className="flex items-center justify-between text-[11px] font-semibold text-[#8C6D1F] font-arabic">
                  <span>{isAr ? 'جاري رفع الصورة...' : 'Uploading photo...'}</span>
                  <span className="font-mono tabular-nums">{uploadProgress}%</span>
                </div>
                <div className="w-full h-1.5 rounded-full bg-[#E5DFD3] overflow-hidden">
                  <div
                    className="h-full bg-[#D4AF37] transition-all duration-150"
                    style={{ width: `${Math.min(100, Math.max(0, uploadProgress))}%` }}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Sponsorship checkbox */}
          <label className="flex items-center gap-2 text-xs text-[#475569] cursor-pointer font-arabic">
            <input
              type="checkbox"
              checked={isSponsored}
              onChange={(e) => onChangeIsSponsored(e.target.checked)}
              className="rounded border-[#E5DFD3]"
            />
            <span>{isAr ? 'منتج برعاية أو هدية ترويجية من العلامة' : 'Sponsored / Brand PR gift disclosure'}</span>
          </label>

          {/* Footer Buttons */}
          <div className="flex items-center gap-2.5 pt-2 border-t border-[#E5DFD3]">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="flex-1 min-h-[42px] py-2.5 rounded-full border border-[#E5DFD3] bg-[#FAF8F4] text-[#0A1128] font-bold text-xs disabled:opacity-50 cursor-pointer font-arabic"
            >
              {isAr ? 'إلغاء' : 'Cancel'}
            </button>
            <button
              type="submit"
              disabled={isSubmitting || !reviewText.trim()}
              className="flex-[2] min-h-[42px] py-2.5 rounded-full bg-[#D4AF37] text-[#0A1128] font-bold text-xs sm:text-sm hover:brightness-105 disabled:opacity-50 cursor-pointer font-arabic shadow-sm"
            >
              {isSubmitting
                ? typeof uploadProgress === 'number' && uploadProgress < 100
                  ? isAr
                    ? `جاري رفع الصورة (${uploadProgress}%)...`
                    : `Uploading (${uploadProgress}%)...`
                  : isAr
                  ? 'جاري النشر...'
                  : 'Publishing...'
                : isAr
                ? 'نشر التجربة الآن'
                : 'Publish Review'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

/* ========================================================
   2. CREATE COMMUNITY MODAL
   ======================================================== */
interface CreateClubModalProps {
  isOpen: boolean;
  name: string;
  desc: string;
  category: 'Skincare' | 'Perfume' | 'Makeup' | 'Body';
  language: 'en' | 'ar';
  onClose: () => void;
  onChangeName: (v: string) => void;
  onChangeDesc: (v: string) => void;
  onChangeCategory: (v: 'Skincare' | 'Perfume' | 'Makeup' | 'Body') => void;
  onSubmit: (e: React.FormEvent) => void;
}

export const CreateClubModal: React.FC<CreateClubModalProps> = ({
  isOpen,
  name,
  desc,
  category,
  language,
  onClose,
  onChangeName,
  onChangeDesc,
  onChangeCategory,
  onSubmit,
}) => {
  const isAr = language === 'ar';
  if (!isOpen) return null;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0A1128]/70 backdrop-blur-sm animate-in fade-in duration-150"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        dir={isAr ? 'rtl' : 'ltr'}
        className="w-full max-w-md rounded-2xl border border-[#E5DFD3] bg-[#FFFFFF] text-[#0A1128] shadow-2xl overflow-hidden text-start"
      >
        <div className="px-5 py-4 border-b border-[#E5DFD3] bg-[#FAF8F4] flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Sparkles className="w-4 h-4 text-[#D4AF37]" />
            <h3 className="text-base font-bold font-arabic">
              {isAr ? 'إنشاء مجتمع جمال جديد' : 'Create a Community'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full text-[#64748B] hover:text-[#0A1128] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={onSubmit} className="p-5 space-y-4 text-xs">
          <div>
            <label className="text-xs font-bold text-[#0A1128] block mb-1 font-arabic">
              {isAr ? 'اسم المجتمع' : 'Community Name'}
            </label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => onChangeName(e.target.value)}
              placeholder={isAr ? 'مثال: محبات عطور الفانيلا والعنبر' : 'e.g. Cairo Amber & Vanilla Lovers'}
              className="w-full p-3 bg-[#FAF8F4] border border-[#E5DFD3] rounded-xl text-xs text-[#0A1128] placeholder:text-[#64748B] focus:outline-none focus:border-[#D4AF37] font-arabic"
            />
          </div>

          <div>
            <label className="text-xs font-bold text-[#0A1128] block mb-1 font-arabic">
              {isAr ? 'الوصف' : 'Description'}
            </label>
            <textarea
              rows={3}
              value={desc}
              onChange={(e) => onChangeDesc(e.target.value)}
              placeholder={
                isAr
                  ? 'اشرحي فكرة المجتمع والمواضيع التي يناقشها الأعضاء...'
                  : 'Describe what members share and discuss here...'
              }
              className="w-full p-3 bg-[#FAF8F4] border border-[#E5DFD3] rounded-xl text-xs text-[#0A1128] placeholder:text-[#64748B] focus:outline-none focus:border-[#D4AF37] font-arabic"
            />
          </div>

          <div>
            <label className="text-xs font-bold text-[#0A1128] block mb-1 font-arabic">
              {isAr ? 'التصنيف' : 'Category'}
            </label>
            <select
              value={category}
              onChange={(e) => onChangeCategory(e.target.value as any)}
              className="w-full p-3 bg-[#FAF8F4] border border-[#E5DFD3] rounded-xl text-xs text-[#0A1128]"
            >
              <option value="Skincare">{isAr ? 'العناية بالبشرة' : 'Skincare'}</option>
              <option value="Perfume">{isAr ? 'العطور' : 'Perfume'}</option>
              <option value="Makeup">{isAr ? 'المكياج' : 'Makeup'}</option>
              <option value="Body">{isAr ? 'العناية بالجسم' : 'Body'}</option>
            </select>
          </div>

          <div className="flex items-center gap-2.5 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 min-h-[42px] rounded-full border border-[#E5DFD3] bg-[#FAF8F4] text-[#0A1128] font-bold cursor-pointer font-arabic"
            >
              {isAr ? 'إلغاء' : 'Cancel'}
            </button>
            <button
              type="submit"
              disabled={!name.trim()}
              className="flex-1 min-h-[42px] rounded-full bg-[#D4AF37] text-[#0A1128] font-bold hover:brightness-105 disabled:opacity-40 cursor-pointer font-arabic"
            >
              {isAr ? 'إنشاء المجتمع' : 'Create'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

/* ========================================================
   3. ADD PRODUCT TO SHARED SHELF MODAL (SEARCHABLE CATALOG)
   ======================================================== */
interface AddShelfProductModalProps {
  isOpen: boolean;
  products: Product[];
  existingProductIds: string[];
  language: 'en' | 'ar';
  onClose: () => void;
  onAddProduct: (product: Product) => void;
}

export const AddShelfProductModal: React.FC<AddShelfProductModalProps> = ({
  isOpen,
  products,
  existingProductIds,
  language,
  onClose,
  onAddProduct,
}) => {
  const isAr = language === 'ar';
  const [query, setQuery] = useState('');

  if (!isOpen) return null;

  const q = query.trim().toLowerCase();
  const matches = (
    q
      ? products.filter(
          (p) =>
            p.name.toLowerCase().includes(q) ||
            p.brand.toLowerCase().includes(q) ||
            p.category.toLowerCase().includes(q)
        )
      : products
  ).slice(0, 24);

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#0A1128]/70 backdrop-blur-sm animate-in fade-in duration-150"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        dir={isAr ? 'rtl' : 'ltr'}
        className="w-full max-w-md max-h-[85vh] rounded-2xl border border-[#E5DFD3] bg-[#FFFFFF] text-[#0A1128] shadow-2xl flex flex-col overflow-hidden text-start"
      >
        <div className="px-5 py-4 border-b border-[#E5DFD3] bg-[#FAF8F4] flex items-center justify-between shrink-0">
          <div>
            <h4 className="font-bold text-sm sm:text-base font-arabic">
              {isAr ? 'إضافة منتج إلى الرف المشترك' : 'Add Product to Shared Shelf'}
            </h4>
            <p className="text-[11px] text-[#64748B] font-arabic">
              {isAr ? 'ابحثي في كتالوج ذوق لاختيار منتج' : 'Search across the Zawq catalog'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-full text-[#64748B] hover:text-[#0A1128] cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-3 border-b border-[#E5DFD3]">
          <div className="relative">
            <Search className="w-4 h-4 text-[#64748B] absolute start-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              autoFocus
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder={isAr ? 'ابحثي بالاسم أو البراند...' : 'Search by product name or brand...'}
              className="w-full py-2 ps-9 pe-3 rounded-xl bg-[#FAF8F4] border border-[#E5DFD3] text-xs text-[#0A1128] placeholder:text-[#64748B] focus:outline-none focus:border-[#D4AF37] font-arabic"
            />
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-2">
          {matches.map((prod) => {
            const alreadyAdded = isProductIdInListOrAlias(existingProductIds, prod.id);
            return (
              <div
                key={prod.id}
                className="flex items-center justify-between gap-2.5 p-2.5 rounded-xl bg-[#FAF8F4] border border-[#E5DFD3] hover:border-[#D4AF37] transition-colors"
              >
                <div className="flex items-center gap-2.5 min-w-0">
                  <div className="w-11 h-11 rounded-lg bg-[#FFFFFF] border border-[#E5DFD3] p-1 shrink-0 flex items-center justify-center">
                    <MediaWithFallback src={prod.imageUrl} alt={prod.name} objectFit="contain" className="w-full h-full" />
                  </div>
                  <div className="min-w-0">
                    <span className="text-[10px] font-bold text-[#8C6D1F] uppercase block truncate">
                      {prod.brand} · {prod.category}
                    </span>
                    <h6 className="text-xs font-bold text-[#0A1128] truncate">{prod.name}</h6>
                    {typeof prod.priceEgp === 'number' && prod.priceEgp > 0 && (
                      <span className="text-[10px] text-[#64748B] font-mono">
                        {prod.priceEgp.toLocaleString()} EGP {prod.priceVerified ? '' : isAr ? '(تقديري)' : '(est.)'}
                      </span>
                    )}
                  </div>
                </div>

                <button
                  type="button"
                  disabled={alreadyAdded}
                  onClick={() => onAddProduct(prod)}
                  className={`min-h-[34px] px-3 py-1.5 rounded-full text-xs font-bold shrink-0 cursor-pointer font-arabic ${
                    alreadyAdded
                      ? 'bg-[#EFEAE0] text-[#64748B] cursor-default'
                      : 'bg-[#0A1128] text-[#D4AF37] hover:brightness-110'
                  }`}
                >
                  {alreadyAdded ? (
                    <span className="inline-flex items-center gap-1">
                      <Check className="w-3 h-3" />
                      {isAr ? 'مضاف' : 'Added'}
                    </span>
                  ) : isAr ? (
                    '+ إضافة'
                  ) : (
                    '+ Add'
                  )}
                </button>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
};

/* ========================================================
   4. COMMENTS THREAD MODAL (WHITE / WARM IVORY EDITORIAL)
   ======================================================== */
interface CommentsModalProps {
  isOpen: boolean;
  post: FeedPost | null;
  sortedComments: FeedComment[];
  commentSortBy: 'newest' | 'oldest' | 'most-liked';
  commentInput: string;
  isSubmitting: boolean;
  replyingTo: {
    commentId: string;
    rootParentId: string;
    userName: string;
    textPreview?: string;
  } | null;
  editingCommentId: string | null;
  editingCommentText: string;
  collapsedThreads: Record<string, boolean>;
  activeAuthorName: string;
  activeAuthorAvatar: string;
  currentUid?: string;
  language: 'en' | 'ar';
  onClose: () => void;
  onChangeSort: (s: 'newest' | 'oldest' | 'most-liked') => void;
  onChangeInput: (v: string) => void;
  onSubmitComment: (e: React.FormEvent) => void;
  onTogglePostLike: (post: FeedPost, e: React.MouseEvent) => void;
  onToggleCommentLike: (comment: FeedComment, post: FeedPost) => void;
  onStartReply: (comment: FeedComment, rootParentId: string, e: React.MouseEvent) => void;
  onCancelReply: () => void;
  onToggleThreadCollapse: (rootId: string, e: React.MouseEvent) => void;
  onStartEditComment: (commentId: string, text: string) => void;
  onChangeEditText: (v: string) => void;
  onSaveEditComment: (postId: string, commentId: string) => void;
  onCancelEditComment: () => void;
  onDeleteComment: (postId: string, commentId: string) => void;
  onOpenMemberProfile: (member: SocialMemberProfile) => void;
}

export const CommentsModal: React.FC<CommentsModalProps> = ({
  isOpen,
  post,
  sortedComments,
  commentSortBy,
  commentInput,
  isSubmitting,
  replyingTo,
  editingCommentId,
  editingCommentText,
  collapsedThreads,
  activeAuthorName,
  activeAuthorAvatar,
  currentUid,
  language,
  onClose,
  onChangeSort,
  onChangeInput,
  onSubmitComment,
  onTogglePostLike,
  onToggleCommentLike,
  onStartReply,
  onCancelReply,
  onToggleThreadCollapse,
  onStartEditComment,
  onChangeEditText,
  onSaveEditComment,
  onCancelEditComment,
  onDeleteComment,
  onOpenMemberProfile,
}) => {
  const isAr = language === 'ar';
  if (!isOpen || !post) return null;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-[#0A1128]/70 backdrop-blur-sm animate-in fade-in duration-150"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        dir={isAr ? 'rtl' : 'ltr'}
        className="relative w-full sm:max-w-lg max-h-[88vh] h-[85vh] sm:h-auto rounded-t-2xl sm:rounded-2xl border border-[#E5DFD3] bg-[#FFFFFF] text-[#0A1128] shadow-2xl flex flex-col overflow-hidden text-start"
      >
        {/* Header */}
        <div className="p-4 border-b border-[#E5DFD3] bg-[#FAF8F4] flex items-center justify-between gap-2 shrink-0">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-lg bg-[#FFFFFF] border border-[#E5DFD3] p-1 shrink-0 flex items-center justify-center">
              <MediaWithFallback src={post.productImage} alt={post.productName} objectFit="contain" className="w-full h-full" />
            </div>
            <div className="min-w-0">
              <h4 className="text-sm font-bold text-[#0A1128] font-arabic truncate">
                {isAr ? 'التعليقات والمناقشة' : 'Comments & Discussion'} ({countAllComments(post.comments)})
              </h4>
              <p className="text-[11px] text-[#64748B] truncate">
                {post.productBrand} · {post.productName}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={(e) => onTogglePostLike(post, e)}
              className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg border text-xs font-bold cursor-pointer ${
                post.isLiked
                  ? 'bg-rose-50 border-rose-200 text-rose-600'
                  : 'bg-[#FFFFFF] border-[#E5DFD3] text-[#475569]'
              }`}
            >
              <Heart className={`w-3.5 h-3.5 ${post.isLiked ? 'fill-rose-600 text-rose-600' : ''}`} />
              <span className="font-mono tabular-nums">{post.likesCount}</span>
            </button>
            <button
              type="button"
              onClick={onClose}
              className="p-1.5 rounded-full text-[#64748B] hover:text-[#0A1128] cursor-pointer"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Sort Bar */}
        <div className="px-4 py-2 border-b border-[#E5DFD3] bg-[#FFFFFF] flex flex-wrap items-center justify-between gap-1.5 text-xs shrink-0">
          <span className="text-[11px] font-bold text-[#64748B] flex items-center gap-1 font-arabic">
            <SlidersHorizontal className="w-3.5 h-3.5 text-[#8C6D1F]" />
            <span>{isAr ? 'الترتيب:' : 'Sort:'}</span>
          </span>

          <div className="flex flex-wrap items-center gap-1">
            {(
              [
                { id: 'newest', labelEn: 'Newest', labelAr: 'الأحدث', Icon: Clock },
                { id: 'most-liked', labelEn: 'Top', labelAr: 'الأكثر إعجاباً', Icon: Flame },
                { id: 'oldest', labelEn: 'Oldest', labelAr: 'الأقدم', Icon: ArrowDownUp },
              ] as const
            ).map(({ id, labelEn, labelAr, Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => onChangeSort(id)}
                className={`px-2.5 py-1 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer font-arabic ${
                  commentSortBy === id
                    ? 'bg-[#0A1128] text-[#D4AF37]'
                    : 'text-[#64748B] hover:text-[#0A1128]'
                }`}
              >
                <Icon className="w-3 h-3" />
                <span>{isAr ? labelAr : labelEn}</span>
              </button>
            ))}
          </div>
        </div>

        {/* Comments List */}
        <div className="flex-1 overflow-y-auto p-4 space-y-3">
          {sortedComments.length === 0 ? (
            <div className="py-10 text-center space-y-2">
              <MessageCircle className="w-8 h-8 text-[#D4AF37] mx-auto" />
              <h5 className="text-sm font-bold text-[#0A1128] font-arabic">
                {isAr ? 'لا توجد تعليقات بعد' : 'No comments yet'}
              </h5>
              <p className="text-xs text-[#64748B] font-arabic max-w-xs mx-auto">
                {isAr
                  ? 'اسألي صاحبة التجربة عن القوام أو النتائج مع نوع بشرتكِ!'
                  : 'Ask the reviewer about texture, layering, or results!'}
              </p>
            </div>
          ) : (
            sortedComments.map((comment) => (
              <div
                key={comment.id}
                className="p-3.5 rounded-xl bg-[#FAF8F4] border border-[#E5DFD3] text-xs space-y-2"
              >
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onOpenMemberProfile(
                        resolveMemberProfile(
                          comment.userName,
                          comment.userAvatar,
                          undefined,
                          undefined,
                          false,
                          comment.authorUid
                        )
                      );
                    }}
                    className="flex items-center gap-2 cursor-pointer group"
                  >
                    <AvatarWithFallback
                      src={comment.userAvatar}
                      name={comment.userName}
                      sizeClass="w-7 h-7"
                      className="border border-[#D4AF37]/50"
                    />
                    <span className="font-bold text-[#0A1128] group-hover:text-[#8C6D1F] font-arabic">
                      {comment.userName}
                    </span>
                    {Boolean(post.authorUid && comment.authorUid && comment.authorUid === post.authorUid) && (
                      <span className="px-1.5 py-0.5 rounded bg-[#0A1128] text-[#D4AF37] text-[9px] font-bold">
                        {isAr ? 'صاحبة المنشور' : 'Author'}
                      </span>
                    )}
                  </button>
                  <span className="text-[10px] text-[#64748B] font-mono">{comment.timestamp}</span>
                </div>

                {editingCommentId === comment.id ? (
                  <div className="flex items-center gap-2 ps-9">
                    <input
                      type="text"
                      value={editingCommentText}
                      onChange={(e) => onChangeEditText(e.target.value)}
                      className="flex-1 min-w-0 py-1.5 px-2.5 rounded-lg bg-[#FFFFFF] border border-[#D4AF37] text-xs text-[#0A1128] focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => onSaveEditComment(post.id, comment.id)}
                      className="px-2.5 py-1.5 rounded-lg bg-[#0A1128] text-[#D4AF37] font-bold text-[10px] cursor-pointer"
                    >
                      {isAr ? 'حفظ' : 'Save'}
                    </button>
                    <button
                      type="button"
                      onClick={onCancelEditComment}
                      className="px-2 py-1.5 rounded-lg border border-[#E5DFD3] text-[#64748B] text-[10px] cursor-pointer"
                    >
                      {isAr ? 'إلغاء' : 'Cancel'}
                    </button>
                  </div>
                ) : (
                  <p className="text-[#0A1128] font-arabic ps-9 leading-relaxed">
                    {comment.text}
                    {comment.isEdited && (
                      <span className="ms-1.5 text-[10px] text-[#64748B]">
                        ({isAr ? 'معدّل' : 'edited'})
                      </span>
                    )}
                  </p>
                )}

                <div className="ps-9 flex items-center justify-between text-[11px] text-[#64748B]">
                  <div className="flex items-center gap-4">
                    <button
                      type="button"
                      onClick={() => onToggleCommentLike(comment, post)}
                      className={`flex items-center gap-1 cursor-pointer ${
                        comment.isLiked ? 'text-rose-600 font-bold' : 'hover:text-[#0A1128]'
                      }`}
                    >
                      <Heart className={`w-3.5 h-3.5 ${comment.isLiked ? 'fill-rose-600' : ''}`} />
                      <span className="font-mono">{comment.likesCount || 0}</span>
                    </button>

                    <button
                      type="button"
                      onClick={(e) => onStartReply(comment, comment.id, e)}
                      className="flex items-center gap-1 hover:text-[#8C6D1F] font-semibold cursor-pointer font-arabic"
                    >
                      <CornerDownRight className="w-3.5 h-3.5 text-[#8C6D1F]" />
                      <span>{isAr ? 'رد' : 'Reply'}</span>
                    </button>

                    {currentUid &&
                      comment.authorUid === currentUid &&
                      comment.isPersistedSubcollection && (
                        <>
                          <button
                            type="button"
                            onClick={() => onStartEditComment(comment.id, comment.text)}
                            className="hover:text-[#8C6D1F] cursor-pointer"
                            aria-label="Edit comment"
                          >
                            <Pencil className="w-3 h-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteComment(post.id, comment.id)}
                            className="hover:text-rose-600 cursor-pointer"
                            aria-label="Delete comment"
                          >
                            <Trash2 className="w-3 h-3" />
                          </button>
                        </>
                      )}
                  </div>

                  {comment.replies && comment.replies.length > 0 && (
                    <button
                      type="button"
                      onClick={(e) => onToggleThreadCollapse(comment.id, e)}
                      className="text-[11px] text-[#8C6D1F] font-bold hover:underline cursor-pointer font-arabic"
                    >
                      {collapsedThreads[comment.id]
                        ? isAr
                          ? `عرض الردود (${comment.replies.length})`
                          : `Show ${comment.replies.length} replies`
                        : isAr
                        ? 'إخفاء الردود'
                        : 'Hide replies'}
                    </button>
                  )}
                </div>

                {/* Nested Replies */}
                {comment.replies && comment.replies.length > 0 && !collapsedThreads[comment.id] && (
                  <div className="mt-2 ms-5 ps-3 border-s-2 border-[#D4AF37]/40 space-y-2">
                    {comment.replies.map((reply) => (
                      <div key={reply.id} className="p-2.5 rounded-lg bg-[#FFFFFF] border border-[#E5DFD3] space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <div className="flex items-center gap-1.5 min-w-0">
                            <AvatarWithFallback
                              src={reply.userAvatar}
                              name={reply.userName}
                              sizeClass="w-5 h-5"
                            />
                            <span className="font-bold text-[#0A1128] text-[11px] truncate font-arabic">
                              {reply.userName}
                            </span>
                            {reply.replyToUserName && (
                              <span className="text-[10px] text-[#8C6D1F] truncate">
                                @{reply.replyToUserName}
                              </span>
                            )}
                          </div>
                          <span className="text-[10px] text-[#64748B] font-mono shrink-0">{reply.timestamp}</span>
                        </div>
                        <p className="text-xs text-[#0A1128] font-arabic ps-6">{reply.text}</p>
                        <div className="ps-6 flex items-center gap-3 text-[10px] text-[#64748B]">
                          <button
                            type="button"
                            onClick={() => onToggleCommentLike(reply, post)}
                            className={`flex items-center gap-1 cursor-pointer ${
                              reply.isLiked ? 'text-rose-600 font-bold' : 'hover:text-[#0A1128]'
                            }`}
                          >
                            <Heart className={`w-3 h-3 ${reply.isLiked ? 'fill-rose-600' : ''}`} />
                            <span>{reply.likesCount || 0}</span>
                          </button>
                          <button
                            type="button"
                            onClick={(e) => onStartReply(reply, comment.id, e)}
                            className="hover:text-[#8C6D1F] font-semibold cursor-pointer font-arabic"
                          >
                            {isAr ? 'رد' : 'Reply'}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ))
          )}
        </div>

        {/* Replying Banner */}
        {replyingTo && (
          <div className="px-4 py-2 bg-[#FAF8F4] border-t border-[#E5DFD3] flex items-center justify-between text-xs shrink-0">
            <span className="text-[#475569] font-arabic truncate">
              {isAr ? 'الرد على' : 'Replying to'}{' '}
              <strong className="text-[#8C6D1F]">@{replyingTo.userName}</strong>
            </span>
            <button type="button" onClick={onCancelReply} className="p-1 text-[#64748B] hover:text-[#0A1128] cursor-pointer">
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Composer */}
        <form
          onSubmit={onSubmitComment}
          className="p-3.5 border-t border-[#E5DFD3] bg-[#FFFFFF] flex items-center gap-2 shrink-0"
        >
          <AvatarWithFallback src={activeAuthorAvatar} name={activeAuthorName} sizeClass="w-8 h-8" />
          <input
            type="text"
            required
            value={commentInput}
            onChange={(e) => onChangeInput(e.target.value)}
            placeholder={
              replyingTo
                ? isAr
                  ? `رد على @${replyingTo.userName}...`
                  : `Reply to @${replyingTo.userName}...`
                : isAr
                ? 'أضيفي تعليقكِ أو سؤالكِ...'
                : 'Add a comment or ask a question...'
            }
            className="flex-1 min-w-0 min-h-[40px] py-2 px-3.5 bg-[#FAF8F4] border border-[#E5DFD3] rounded-full text-xs text-[#0A1128] placeholder:text-[#64748B] focus:outline-none focus:border-[#D4AF37] font-arabic"
          />
          <button
            type="submit"
            disabled={!commentInput.trim() || isSubmitting}
            className="min-h-[40px] px-4 rounded-full bg-[#D4AF37] text-[#0A1128] font-bold text-xs flex items-center gap-1.5 hover:brightness-105 disabled:opacity-40 cursor-pointer font-arabic shrink-0"
          >
            <span>{isAr ? 'إرسال' : 'Send'}</span>
            <Send className={`w-3.5 h-3.5 ${isAr ? 'rotate-180' : ''}`} />
          </button>
        </form>
      </div>
    </div>
  );
};
