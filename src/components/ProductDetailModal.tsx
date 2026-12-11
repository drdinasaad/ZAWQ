import React, { useState } from 'react';
import {
  X,
  ArrowLeft,
  Star,
  CheckCircle,
  ExternalLink,
  Bell,
  Sparkles,
  Bookmark,
  Heart,
  ThumbsUp,
  HelpCircle,
  XCircle,
  ShieldCheck,
  ChevronRight,
  Scale,
  AlertTriangle,
  Loader2,
  PackageCheck,
  Lock,
  Plus,
  Trash2,
  Check,
  BookOpen,
  ShoppingBag,
} from 'lucide-react';
import { evaluateFullSizeCodEligibility } from '../services/orderEligibility';
import { Product, ProductStatus, PublicProductInventorySummary } from '../types';
import { zawqStore } from '../services/store';
import { TasteDNAProfile } from '../services/tasteDnaService';
import { ProductLibraryMeta } from '../services/libraryMetadataService';
import { trackEvent } from '../services/analyticsService';
import {
  sanitizeMerchantUrl,
  sanitizeImageUrl,
  isVerifiedAffiliateUrl,
  hasVerifiedStockSource,
  hasVerifiedRating,
  hasVerifiedReviewsCount,
} from '../services/catalogSanitizer';
import { findProductByIdOrAlias } from '../services/productIdentity';
import { postAuthenticatedJson } from '../services/apiClient';
import {
  BeforeYouBuyEvaluation,
  buildDeterministicBeforeYouBuy,
} from '../services/beforeYouBuyLocal';
import { auth } from '../services/firebase';

interface ProductDetailModalProps {
  product: Product | null;
  status: ProductStatus;
  isOpen: boolean;
  onClose: () => void;
  onToggleWishlist: (productId: string) => void;
  onUpdateRank?: (productId: string, status: ProductStatus) => void;
  allProducts?: Product[];
  onSelectProduct?: (product: Product) => void;
  tasteDna?: TasteDNAProfile;
  ownedProductIds?: string[];
  productMeta?: ProductLibraryMeta;
  onToggleOwned?: (productId: string) => void;
  onSaveNote?: (productId: string, note: string) => void;
  onAddLog?: (productId: string, text: string) => void;
  onDeleteLog?: (productId: string, logId: string) => void;
  onOpenEducation?: (product: Product) => void;
  isAuthenticated?: boolean;
  onOpenAuth?: () => void;
  cartItemsCount?: number;
  quantityInCart?: number;
  verifiedInventory?: PublicProductInventorySummary | null;
  inventoryAvailabilityLoaded?: boolean;
  onAddToCart?: (product: Product) => void;
  onOpenCart?: () => void;
  language: 'en' | 'ar';
  theme: 'dark' | 'light';
}

export const ProductDetailModal: React.FC<ProductDetailModalProps> = ({
  product,
  status,
  isOpen,
  onClose,
  onToggleWishlist,
  onUpdateRank,
  allProducts = [],
  onSelectProduct,
  tasteDna,
  ownedProductIds = [],
  productMeta,
  onToggleOwned,
  onSaveNote,
  onAddLog,
  onDeleteLog,
  onOpenEducation,
  isAuthenticated,
  onOpenAuth,
  cartItemsCount = 0,
  quantityInCart = 0,
  verifiedInventory = null,
  inventoryAvailabilityLoaded = false,
  onAddToCart,
  onOpenCart,
  language,
  theme,
}) => {
  const [selectedImageIndex, setSelectedImageIndex] = useState(0);
  const [activeTab, setActiveTab] = useState<'overview' | 'ingredients' | 'reviews'>('overview');
  const [isNotified, setIsNotified] = useState(false);
  const [buyEval, setBuyEval] = useState<BeforeYouBuyEvaluation | null>(null);
  const [isLoadingBuyEval, setIsLoadingBuyEval] = useState(false);
  const [buyEvalError, setBuyEvalError] = useState<string | null>(null);
  const [buyEvalAuthPrompt, setBuyEvalAuthPrompt] = useState(false);
  const [noteDraft, setNoteDraft] = useState('');
  const [noteSavedFeedback, setNoteSavedFeedback] = useState(false);
  const [logDraft, setLogDraft] = useState('');
  const [imageLoadFailed, setImageLoadFailed] = useState(false);
  const isDark = theme === 'dark';
  const effectiveAuthenticated =
    typeof isAuthenticated === 'boolean'
      ? isAuthenticated
      : Boolean(auth.currentUser && !auth.currentUser.isAnonymous);

  React.useEffect(() => {
    setBuyEval(null);
    setBuyEvalError(null);
    setBuyEvalAuthPrompt(false);
    setSelectedImageIndex(0);
    setImageLoadFailed(false);
    setNoteDraft(productMeta?.personalNote || '');
    setLogDraft('');
    setNoteSavedFeedback(false);
  }, [product?.id]);

  React.useEffect(() => {
    setImageLoadFailed(false);
  }, [selectedImageIndex]);

  React.useEffect(() => {
    setNoteDraft(productMeta?.personalNote || '');
  }, [productMeta?.personalNote]);

  if (!isOpen || !product) return null;

  const handleRunBeforeYouBuy = async () => {
    setBuyEvalError(null);
    setBuyEvalAuthPrompt(false);
    trackEvent('before_you_buy', product.category);

    const localEval = buildDeterministicBeforeYouBuy({
      product,
      catalog: allProducts,
      language,
      tasteDna,
      ownedProductIds,
    });

    if (!effectiveAuthenticated) {
      setBuyEval(localEval);
      setBuyEvalAuthPrompt(true);
      return;
    }

    setIsLoadingBuyEval(true);
    try {
      const apiRes = await postAuthenticatedJson<
        BeforeYouBuyEvaluation & { messageEn?: string; messageAr?: string }
      >(
        '/api/ai/before-you-buy',
        {
          productId: product.id,
          language,
          tasteDna: tasteDna
            ? {
                skinType: tasteDna.skinType,
                skinConcerns: tasteDna.skinConcerns,
                budgetMaxEgp: tasteDna.budgetMaxEgp,
                avoidIngredients: tasteDna.avoidIngredients,
                favoriteBrands: tasteDna.favoriteBrands,
              }
            : undefined,
          ownedProductIds,
        },
        { language }
      );
      if (apiRes.authRequired) {
        setBuyEval(localEval);
        setBuyEvalAuthPrompt(true);
      } else if (!apiRes.ok || !apiRes.data) {
        setBuyEval(localEval);
      } else {
        setBuyEval(apiRes.data);
      }
    } catch {
      setBuyEval(localEval);
    } finally {
      setIsLoadingBuyEval(false);
    }
  };

  const sanitizedMainImg = sanitizeImageUrl(product.imageUrl);
  const gallery = (product.galleryUrls && product.galleryUrls.length > 0 ? product.galleryUrls : [sanitizedMainImg])
    .map((u) => sanitizeImageUrl(u))
    .filter((u): u is string => Boolean(u));

  const currentImage = gallery[selectedImageIndex] || sanitizedMainImg || '';
  const verifiedMerchantUrl = sanitizeMerchantUrl(product.amazonUrl);
  const isVerifiedAffiliate = isVerifiedAffiliateUrl(product);
  const hasVerifiedStock = hasVerifiedStockSource(product);
  const hasRating = hasVerifiedRating(product);
  const hasReviewsCount = hasVerifiedReviewsCount(product);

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
        className={`relative w-full max-w-4xl max-h-[92vh] overflow-y-auto rounded-3xl border shadow-2xl p-4 sm:p-7 md:p-8 my-auto ${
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
          <div className="md:col-span-5 min-w-0 flex flex-col-reverse sm:flex-row gap-3">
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
              className={`flex-1 aspect-square rounded-2xl border overflow-hidden relative shadow-md flex items-center justify-center ${
                isDark ? 'bg-[#0A1128] border-slate-800' : 'bg-[#F5F5F0] border-[#E5E5DF]'
              }`}
            >
              {currentImage && !imageLoadFailed ? (
                <img
                  src={currentImage}
                  alt={product.name}
                  className="w-full h-full object-cover filter brightness-95"
                  referrerPolicy="no-referrer"
                  onError={() => setImageLoadFailed(true)}
                />
              ) : (
                <div className="flex flex-col items-center justify-center p-6 text-center text-slate-400">
                  <Sparkles className="w-10 h-10 text-[#D4AF37]/60 mb-2" />
                  <span className="text-xs font-bold uppercase tracking-wider">{product.brand}</span>
                  <span className="text-[11px] opacity-75 mt-0.5 font-arabic">
                    {language === 'ar' ? 'صورة المنتج غير متوفرة' : 'Product image unavailable'}
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Product Info & Purchase Module (7 cols) */}
          <div className="md:col-span-7 min-w-0 flex flex-col">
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

            {product.size && (
              <p className="text-xs text-slate-400 mb-3 font-mono tabular-nums">
                {product.size}
              </p>
            )}

            {/* Rating & Trust Badges */}
            <div className="flex flex-wrap items-center gap-3 mb-4">
              {hasRating && typeof product.rating === 'number' ? (
                <div className="flex items-center gap-1.5 text-amber-500 text-xs font-bold font-mono">
                  <Star className="w-4 h-4 fill-amber-500 text-amber-500" />
                  <span>{product.rating.toFixed(1)}</span>
                  {hasReviewsCount && typeof product.reviewsCount === 'number' && (
                    <span className="text-slate-400 font-sans font-normal">
                      ({product.reviewsCount} {language === 'ar' ? 'تقييم بالكتالوج' : 'catalog reviews'})
                    </span>
                  )}
                </div>
              ) : (
                <span className="text-xs text-slate-400 font-arabic">
                  {language === 'ar' ? 'لا توجد تقييمات موثقة بعد' : 'Rating unavailable'}
                </span>
              )}
              {hasVerifiedStock ? (
                <span className="text-xs px-2.5 py-0.5 rounded-full bg-emerald-500/10 text-emerald-500 border border-emerald-500/20 font-medium flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>
                    {language === 'ar'
                      ? `متوفر لدى ${product.sourceSeller}`
                      : `In stock (${product.sourceSeller})`}
                  </span>
                </span>
              ) : product.availabilityStatus === 'out_of_stock' || product.inStock === false ? (
                <span className="text-xs px-2.5 py-0.5 rounded-full bg-rose-500/10 text-rose-400 border border-rose-500/20 font-medium flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>{language === 'ar' ? 'غير متوفر حالياً' : 'Out of stock'}</span>
                </span>
              ) : (
                <span className="text-xs px-2.5 py-0.5 rounded-full bg-slate-500/10 text-slate-400 border border-slate-500/20 font-medium flex items-center gap-1">
                  <ShieldCheck className="w-3.5 h-3.5" />
                  <span>{language === 'ar' ? 'التوفر غير مؤكد' : 'Availability unverified'}</span>
                </span>
              )}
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
              {(language === 'ar' && product.descriptionAr ? product.descriptionAr : product.description) ||
                (language === 'ar' ? 'الوصف الكامل غير متوفر حالياً لهذا المنتج.' : 'Detailed product description is currently unavailable.')}
            </p>

            {/* Price & Stock Strip */}
            <div className={`flex flex-wrap items-baseline justify-between gap-3 mb-4 pb-4 border-b ${isDark ? 'border-slate-800' : 'border-[#E5E5DF]'}`}>
              <div className="space-y-1">
                <div className="flex flex-wrap items-baseline gap-2">
                  {typeof product.priceEgp === 'number' && product.priceEgp > 0 ? (
                    <>
                      <span className="text-2xl sm:text-3xl font-bold font-mono tabular-nums">
                        {product.priceEgp}
                      </span>
                      <span className={`text-sm font-sans font-bold ${isDark ? 'text-[#D4AF37]' : 'text-[#9A7B1C]'}`}>
                        EGP
                      </span>
                      <span className="text-xs text-slate-400 font-arabic">
                        ({language === 'ar' ? 'الحجم الكامل' : 'Full size'})
                      </span>
                      <span className="text-[10px] text-slate-400 font-arabic">
                        ·{' '}
                        {product.priceVerified && product.priceSource
                          ? product.priceSource
                          : language === 'ar'
                          ? 'سعر تقديري بالكتالوج'
                          : 'Estimated catalog price'}
                      </span>
                    </>
                  ) : (
                    <span className="text-sm font-semibold text-slate-400 font-arabic">
                      {language === 'ar' ? 'سعر العبوة الكاملة غير متوفر' : 'Full-size price unavailable'}
                    </span>
                  )}
                </div>
                {typeof product.samplePriceEgp === 'number' && product.samplePriceEgp > 0 && (
                  <p className="text-[11px] text-slate-400 font-arabic">
                    {language === 'ar'
                      ? `سعر العينة التقديري: ${product.samplePriceEgp} ج.م${product.sampleSize ? ` (${product.sampleSize})` : ''} · توفر العينة غير مؤكد`
                      : `Indicative sample price: ${product.samplePriceEgp} EGP${product.sampleSize ? ` (${product.sampleSize})` : ''} · sample availability unverified`}
                  </p>
                )}
              </div>

              {hasVerifiedStock ? (
                <div className="flex items-center gap-1.5 text-xs text-emerald-500 font-medium">
                  <span className="w-2 h-2 rounded-full bg-emerald-500" />
                  <span className="font-arabic">
                    {language === 'ar'
                      ? `متوفر لدى ${product.sourceSeller}`
                      : `Verified stock via ${product.sourceSeller}`}
                  </span>
                </div>
              ) : (
                <div className="flex items-center gap-1.5 text-xs text-slate-400 font-medium">
                  <span className="w-2 h-2 rounded-full bg-slate-400" />
                  <span className="font-arabic">
                    {language === 'ar' ? 'حالة التوفر بالمتاجر غير مؤكدة' : 'Store availability unverified'}
                  </span>
                </div>
              )}
            </div>

            {/* Full-Size Cash on Delivery Purchase Block */}
            {(() => {
              const codEligibility = evaluateFullSizeCodEligibility(product, {
                verifiedAvailability: verifiedInventory,
                requireVerifiedBatchStock: inventoryAvailabilityLoaded,
              });
              const maxVerifiedUnits =
                typeof codEligibility.availableUnits === 'number' &&
                codEligibility.availableUnits > 0
                  ? codEligibility.availableUnits
                  : null;
              const reachedVerifiedStockCap =
                maxVerifiedUnits !== null && quantityInCart >= maxVerifiedUnits;
              return (
                <div
                  data-testid="product-cod-purchase-box"
                  className={`mb-4 p-3.5 rounded-2xl border space-y-2.5 ${
                    codEligibility.eligible
                      ? isDark
                        ? 'bg-[#0F172A] border-[#D4AF37]/45'
                        : 'bg-amber-50/60 border-[#D4AF37]/60'
                      : isDark
                      ? 'bg-[#10192d]/80 border-slate-800'
                      : 'bg-slate-50 border-slate-200'
                  }`}
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <ShoppingBag
                        className={`w-4 h-4 ${
                          codEligibility.eligible ? 'text-[#D4AF37]' : 'text-slate-400'
                        }`}
                      />
                      <span className="text-xs font-bold font-arabic">
                        {language === 'ar'
                          ? 'طلب العبوة الكاملة (الدفع عند الاستلام)'
                          : 'Order Full Size (Cash on Delivery)'}
                      </span>
                    </div>
                    {codEligibility.eligible && codEligibility.verifiedUnitPriceEgp ? (
                      <span className="text-xs font-mono font-bold text-[#D4AF37]">
                        {codEligibility.verifiedUnitPriceEgp} EGP · {codEligibility.priceSource}
                      </span>
                    ) : (
                      <span className="text-[11px] font-arabic text-slate-400">
                        {language === 'ar' ? 'غير متاح للطلب المباشر' : 'Not purchasable yet'}
                      </span>
                    )}
                  </div>

                  {codEligibility.eligible ? (
                    <div className="space-y-2">
                      {maxVerifiedUnits !== null && (
                        <div
                          data-testid="product-verified-batch-units"
                          className="text-[11px] font-arabic text-emerald-500 font-medium"
                        >
                          {language === 'ar'
                            ? `متوفر بالمستودع الموثق: ${maxVerifiedUnits} قطعة`
                            : `Verified warehouse stock: ${maxVerifiedUnits} unit(s)`}
                        </div>
                      )}
                      <div className="flex flex-wrap items-center gap-2">
                        {onAddToCart && (
                          <button
                            type="button"
                            disabled={reachedVerifiedStockCap}
                            onClick={() => onAddToCart(product)}
                            data-testid="add-fullsize-cod-btn"
                            className="flex-1 min-w-[180px] py-2.5 px-4 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E2C366] text-slate-950 font-bold text-xs flex items-center justify-center gap-2 shadow-md cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed hover:brightness-105 transition-all font-arabic"
                          >
                            <ShoppingBag className="w-4 h-4 shrink-0" />
                            <span>
                              {reachedVerifiedStockCap
                                ? language === 'ar'
                                  ? `الحد المتاح بالحقيبة (${quantityInCart}/${maxVerifiedUnits})`
                                  : `Max Available in Bag (${quantityInCart}/${maxVerifiedUnits})`
                                : quantityInCart > 0
                                ? language === 'ar'
                                  ? `أضيفي عبوة أخرى (${quantityInCart} بالحقيبة)`
                                  : `Add Another (${quantityInCart} in Bag)`
                                : language === 'ar'
                                ? 'أضيفي العبوة الكاملة للحقيبة'
                                : 'Add Full Size to Bag'}
                            </span>
                          </button>
                        )}
                        {onOpenCart && (cartItemsCount > 0 || quantityInCart > 0) && (
                          <button
                            type="button"
                            onClick={onOpenCart}
                            data-testid="open-cod-bag-from-detail-btn"
                            className={`py-2.5 px-3.5 rounded-xl border text-xs font-bold cursor-pointer font-arabic transition-colors ${
                              isDark
                                ? 'bg-[#0A1128] border-[#D4AF37]/50 text-[#D4AF37] hover:bg-[#D4AF37] hover:text-slate-950'
                                : 'bg-white border-[#8C6D1F]/60 text-[#8C6D1F] hover:bg-[#8C6D1F] hover:text-white'
                            }`}
                          >
                            {language === 'ar'
                              ? `عرض الحقيبة (${cartItemsCount})`
                              : `View Bag (${cartItemsCount})`}
                          </button>
                        )}
                      </div>
                    </div>
                  ) : (
                    <p
                      className={`text-[11px] font-arabic leading-relaxed ${
                        isDark ? 'text-slate-400' : 'text-slate-600'
                      }`}
                    >
                      {language === 'ar' ? codEligibility.reasonAr : codEligibility.reasonEn}
                    </p>
                  )}
                </div>
              );
            })()}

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
                <div className="grid grid-cols-2 min-[360px]:grid-cols-3 sm:grid-cols-5 gap-1.5 sm:gap-1">
                  <button
                    onClick={() => onUpdateRank && onUpdateRank(product.id, 'favorite')}
                    className={`py-1.5 px-1.5 min-w-0 w-full rounded-xl text-[11px] font-semibold flex flex-row sm:flex-col md:flex-row items-center justify-center gap-1 transition-all cursor-pointer font-arabic ${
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
                    className={`py-1.5 px-1.5 min-w-0 w-full rounded-xl text-[11px] font-semibold flex flex-row sm:flex-col md:flex-row items-center justify-center gap-1 transition-all cursor-pointer font-arabic ${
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
                    className={`py-1.5 px-1.5 min-w-0 w-full rounded-xl text-[11px] font-semibold flex flex-row sm:flex-col md:flex-row items-center justify-center gap-1 transition-all cursor-pointer font-arabic ${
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
                    className={`py-1.5 px-1.5 min-w-0 w-full rounded-xl text-[11px] font-semibold flex flex-row sm:flex-col md:flex-row items-center justify-center gap-1 transition-all cursor-pointer font-arabic ${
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
                    className={`py-1.5 px-1.5 min-w-0 w-full rounded-xl text-[11px] font-semibold flex flex-row sm:flex-col md:flex-row items-center justify-center gap-1 transition-all cursor-pointer font-arabic ${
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

            {/* Quick Utility Actions */}
            <div className="flex flex-wrap items-center gap-2.5 mb-4">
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

              {onToggleOwned && (
                <button
                  type="button"
                  onClick={() => onToggleOwned(product.id)}
                  className={`py-3 px-4 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-all cursor-pointer font-arabic ${
                    productMeta?.alreadyOwned || ownedProductIds.includes(product.id)
                      ? 'bg-emerald-500/15 border-emerald-500 text-emerald-500'
                      : isDark
                      ? 'bg-[#10192d] border-slate-700 text-slate-300 hover:border-emerald-500/60'
                      : 'bg-[#F5F5F0] border-[#E5E5DF] text-[#0A1128] hover:border-emerald-600'
                  }`}
                >
                  <PackageCheck className="w-4 h-4" />
                  <span>
                    {productMeta?.alreadyOwned || ownedProductIds.includes(product.id)
                      ? language === 'ar'
                        ? 'لديّ بالفعل ✓'
                        : 'Already Owned ✓'
                      : language === 'ar'
                      ? 'أملكه بالفعل'
                      : 'I Own This'}
                  </span>
                </button>
              )}
            </div>

            {/* Before You Buy ("Should I buy this?") Decision Action & Panel */}
            <div className="mb-4">
              <button
                type="button"
                onClick={handleRunBeforeYouBuy}
                disabled={isLoadingBuyEval}
                className={`w-full py-2.5 px-4 rounded-xl border text-xs font-bold flex items-center justify-center gap-2 transition-all cursor-pointer font-arabic ${
                  isDark
                    ? 'bg-[#10192d] hover:bg-[#16223d] border-[#D4AF37]/45 text-[#D4AF37]'
                    : 'bg-amber-50/70 hover:bg-amber-100/70 border-[#D4AF37]/60 text-[#8C6D1F]'
                } disabled:opacity-60`}
              >
                {isLoadingBuyEval ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <Scale className="w-4 h-4" />
                )}
                <span>
                  {language === 'ar'
                    ? 'قبل الشراء: هل يناسبني هذا المنتج؟'
                    : 'Before You Buy: Should I buy this?'}
                </span>
              </button>

              {buyEvalError && (
                <p className="mt-2 text-xs text-rose-500 font-arabic">{buyEvalError}</p>
              )}

              {buyEval && (
                <div
                  className={`mt-3 p-4 rounded-2xl border space-y-3 text-xs animate-in fade-in ${
                    isDark ? 'bg-[#0F172A] border-[#D4AF37]/35' : 'bg-[#FAF9F5] border-[#D4AF37]/50'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-bold font-arabic ${
                        buyEval.verdict === 'worth_considering'
                          ? 'bg-emerald-500/15 text-emerald-500 border border-emerald-500/30'
                          : buyEval.verdict === 'consider_carefully'
                          ? 'bg-amber-500/15 text-amber-500 border border-amber-500/30'
                          : 'bg-rose-500/15 text-rose-500 border border-rose-500/30'
                      }`}
                    >
                      {buyEval.verdict === 'worth_considering'
                        ? language === 'ar'
                          ? 'خيار جدير بالتجربة'
                          : 'Worth Considering'
                        : buyEval.verdict === 'consider_carefully'
                        ? language === 'ar'
                          ? 'يستحق مراجعة النقاط أولاً'
                          : 'Consider Carefully'
                        : language === 'ar'
                        ? 'قد لا يكون الأنسب لكِ'
                        : 'Probably Not Your Best Match'}
                    </span>

                    {buyEval.priceComparison.categoryMedianEgp !== null &&
                      buyEval.priceComparison.productPriceEgp !== null && (
                        <span className={`text-[11px] font-mono ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                          {language === 'ar' ? 'متوسط الفئة التقديري:' : 'Estimated category median:'}{' '}
                          {buyEval.priceComparison.categoryMedianEgp} EGP
                        </span>
                      )}
                  </div>

                  <p className={`leading-relaxed font-arabic ${isDark ? 'text-slate-200' : 'text-slate-800'}`}>
                    {buyEval.summary}
                  </p>

                  {buyEval.duplicateWarning && (
                    <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-500 flex items-start gap-2 font-arabic">
                      <PackageCheck className="w-4 h-4 shrink-0 mt-0.5" />
                      <span>{buyEval.duplicateWarning}</span>
                    </div>
                  )}

                  {buyEval.pros.length > 0 && (
                    <div>
                      <span className="font-bold text-emerald-500 block mb-1 font-arabic">
                        {language === 'ar' ? 'نقاط القوة والتوافق:' : 'Strengths & Fit:'}
                      </span>
                      <ul className={`space-y-1 list-disc list-inside font-arabic ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                        {buyEval.pros.map((item, i) => (
                          <li key={i}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {buyEval.limitations.length > 0 && (
                    <div>
                      <span className="font-bold text-amber-500 block mb-1 font-arabic">
                        {language === 'ar' ? 'تنبيهات وقيود:' : 'Limitations & Cautions:'}
                      </span>
                      <ul className={`space-y-1 list-disc list-inside font-arabic ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                        {buyEval.limitations.map((item, i) => (
                          <li key={i}>{item}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {buyEval.missingInfo.length > 0 && (
                    <p className="text-[11px] text-slate-400 flex items-start gap-1.5 font-arabic">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-slate-400" />
                      <span>
                        {language === 'ar' ? 'معلومات غير متوفرة حالياً: ' : 'Unavailable catalog fields: '}
                        {buyEval.missingInfo.join(' · ')}
                      </span>
                    </p>
                  )}

                  {buyEval.alternativeIds.length > 0 && onSelectProduct && (
                    <div className="pt-2 border-t border-slate-700/20">
                      <span className="text-[11px] font-bold text-[#D4AF37] block mb-1.5 font-arabic">
                        {language === 'ar' ? 'بدائل موثقة في الكتالوج:' : 'Catalog Alternatives to Check:'}
                      </span>
                      <div className="flex flex-wrap gap-2">
                        {buyEval.alternativeIds
                          .map((altId) => findProductByIdOrAlias(allProducts, altId))
                          .filter((alt): alt is Product => Boolean(alt))
                          .map((alt) => (
                            <button
                              key={alt.id}
                              type="button"
                              onClick={() => onSelectProduct(alt)}
                              className={`px-2.5 py-1.5 rounded-xl border text-[11px] font-medium cursor-pointer transition-colors ${
                                isDark
                                  ? 'bg-[#0A1128] border-slate-700 text-slate-200 hover:border-[#D4AF37]'
                                  : 'bg-white border-slate-200 text-slate-800 hover:border-[#D4AF37]'
                              }`}
                            >
                              {alt.brand} — {language === 'ar' && alt.nameAr ? alt.nameAr : alt.name}
                              {typeof alt.priceEgp === 'number'
                                ? ` (${alt.priceEgp} EGP${alt.priceVerified ? '' : language === 'ar' ? ' تقديري' : ' est.'})`
                                : ''}
                            </button>
                          ))}
                      </div>
                    </div>
                  )}
                  {buyEvalAuthPrompt && (
                    <div className="pt-2 border-t border-slate-700/20 flex flex-wrap items-center justify-between gap-2 text-[11px] font-arabic">
                      <span className={isDark ? 'text-slate-300' : 'text-slate-700'}>
                        {language === 'ar'
                          ? 'تقييم قياسي بناءً على بيانات الكتالوج. سجلي الدخول للحصول على ملخص الذكاء الاصطناعي.'
                          : 'Catalog-based assessment shown. Sign in for AI-generated personalized enrichment.'}
                      </span>
                      {onOpenAuth && (
                        <button
                          type="button"
                          onClick={onOpenAuth}
                          className="px-2.5 py-1 rounded-lg bg-[#D4AF37] text-slate-950 font-bold text-[11px] cursor-pointer hover:brightness-105"
                        >
                          {language === 'ar' ? 'تسجيل الدخول' : 'Sign In'}
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>

            {/* Honest Merchant Store Link Status Box */}
            <div
              className={`p-3 rounded-xl border flex flex-wrap items-center justify-between gap-2 ${
                isDark ? 'bg-[#0A1128] border-slate-800' : 'bg-[#F5F5F0] border-[#E5E5DF]'
              }`}
            >
              {verifiedMerchantUrl ? (
                <>
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-amber-500 font-mono">
                      {isVerifiedAffiliate ? 'Verified Partner' : 'Merchant Link'}
                    </span>
                    <span className="text-xs text-slate-400 font-arabic">
                      {language === 'ar'
                        ? 'رابط صفحة المنتج لدى المتجر الخارجي'
                        : 'External merchant product listing'}
                    </span>
                  </div>
                  <a
                    href={verifiedMerchantUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    onClick={() => {
                      if (isVerifiedAffiliate) {
                        trackEvent('affiliate_click', product.category);
                      }
                    }}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-amber-500/15 hover:bg-amber-500/25 border border-amber-500/30 text-amber-600 dark:text-amber-500 text-xs font-semibold transition-colors font-arabic"
                  >
                    <span>
                      {isVerifiedAffiliate
                        ? language === 'ar'
                          ? 'عرض لدى الشريك'
                          : 'View Partner Offer'
                        : language === 'ar'
                        ? 'عرض صفحة المتجر'
                        : 'View Store Listing'}
                    </span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </>
              ) : (
                <div className="flex items-center justify-between w-full gap-2">
                  <span className="text-xs text-slate-400 font-arabic">
                    {language === 'ar'
                      ? 'رابط المتجر الموثق غير متوفر حالياً'
                      : 'Verified store link unavailable'}
                  </span>
                  <span className="text-[11px] font-mono text-slate-500">
                    {language === 'ar' ? 'بدون رابط شراء خارجي' : 'No verified CTA'}
                  </span>
                </div>
              )}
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
          <div className={`flex items-center gap-4 sm:gap-6 border-b mb-3 overflow-x-auto no-scrollbar max-w-full ${isDark ? 'border-slate-800' : 'border-[#E5E5DF]'}`}>
            {[
              { id: 'overview', labelEn: 'Overview', labelAr: 'نظرة عامة' },
              { id: 'ingredients', labelEn: 'Key Ingredients', labelAr: 'المكونات والتركيبة' },
              {
                id: 'reviews',
                labelEn: productReviews.length > 0 ? `Reviews (${productReviews.length})` : 'Reviews',
                labelAr: productReviews.length > 0 ? `آراء وتجارب (${productReviews.length})` : 'آراء وتجارب',
              },
            ].map((tab) => (
              <button
                key={tab.id}
                onClick={() => setActiveTab(tab.id as any)}
                className={`pb-2 text-xs sm:text-sm font-semibold transition-colors relative cursor-pointer font-arabic whitespace-nowrap shrink-0 ${
                  activeTab === tab.id
                    ? 'text-[#D4AF37]'
                    : isDark
                    ? 'text-slate-400 hover:text-slate-200'
                    : 'text-slate-500 hover:text-[#0A1128]'
                }`}
              >
                {language === 'ar' ? tab.labelAr : tab.labelEn}
                {activeTab === tab.id && (
                  <span className="absolute bottom-0 start-0 end-0 h-0.5 bg-[#D4AF37] rounded-full" />
                )}
              </button>
            ))}
          </div>

          {activeTab === 'overview' && (
            <div className={`text-xs sm:text-sm leading-relaxed font-arabic space-y-4 ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
              <p>
                {(language === 'ar' && product.descriptionAr ? product.descriptionAr : product.description) ||
                  (language === 'ar' ? 'الوصف الكامل غير متوفر حالياً.' : 'Detailed description unavailable.')}
              </p>
              <div className="flex flex-wrap items-center gap-2">
                <span className={`text-xs font-bold ${isDark ? 'text-slate-200' : 'text-[#0A1128]'}`}>
                  {language === 'ar' ? 'أنواع البشرة المناسبة:' : 'Recommended Skin Types:'}
                </span>
                {product.skinTypes.map((st, idx) => (
                  <span
                    key={idx}
                    className={`px-2 py-0.5 rounded-md text-xs border ${
                      isDark
                        ? 'bg-slate-800/60 text-slate-300 border-slate-700/60'
                        : 'bg-[#F5F5F0] text-slate-800 border-[#E5E5DF]'
                    }`}
                  >
                    {st}
                  </span>
                ))}
              </div>

              {product.externalMetadataSource?.provider === 'open_beauty_facts' && (
                <p
                  data-testid="obf-overview-attribution"
                  className={`text-[10px] font-arabic ${
                    isDark ? 'text-slate-400' : 'text-slate-500'
                  }`}
                >
                  {language === 'ar'
                    ? `مرجع بيانات تكميلي: ${
                        product.externalMetadataSource.attribution || 'Open Beauty Facts (ODbL)'
                      }${
                        product.normalizedBarcode || product.externalMetadataSource.externalId
                          ? ` · باركود ${product.normalizedBarcode || product.externalMetadataSource.externalId}`
                          : ''
                      }`
                    : `Supplemental metadata source: ${
                        product.externalMetadataSource.attribution || 'Open Beauty Facts (ODbL)'
                      }${
                        product.normalizedBarcode || product.externalMetadataSource.externalId
                          ? ` · GTIN ${product.normalizedBarcode || product.externalMetadataSource.externalId}`
                          : ''
                      }${
                        product.imageUrl.includes('openbeautyfacts.org')
                          ? ' (image: CC-BY-SA)'
                          : ''
                      }`}
                </p>
              )}

              {/* Private Personal Library Notes & Experience Log */}
              {(onSaveNote || onAddLog) && (
                <div
                  className={`p-4 rounded-2xl border space-y-3 ${
                    isDark ? 'bg-[#0A1128]/70 border-slate-800' : 'bg-[#FAF9F5] border-[#E5E5DF]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-1.5 text-xs font-bold text-[#D4AF37]">
                      <Lock className="w-3.5 h-3.5" />
                      <span>
                        {language === 'ar' ? 'ملاحظاتي وسجل تجربتي الشخصي' : 'My Private Notes & Experience Log'}
                      </span>
                    </div>
                    <span className={`text-[10px] font-arabic ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                      {language === 'ar' ? 'خاص بكِ فقط — لا يظهر في الرابط العام' : 'Private to you — never shared publicly'}
                    </span>
                  </div>

                  {onSaveNote && (
                    <div className="space-y-2">
                      <textarea
                        rows={2}
                        value={noteDraft}
                        onChange={(e) => {
                          setNoteDraft(e.target.value);
                          setNoteSavedFeedback(false);
                        }}
                        placeholder={
                          language === 'ar'
                            ? 'أضيفي ملاحظة خاصة (مثل: القوام خفيف تحت المكياج، أستخدمه 3 مرات أسبوعياً)...'
                            : 'Add a private note (e.g., layers well under SPF, use 3 nights/week)...'
                        }
                        className={`w-full rounded-xl border px-3 py-2 text-xs font-arabic focus:outline-none focus:border-[#D4AF37] ${
                          isDark
                            ? 'bg-[#10192d] border-slate-700 text-slate-100 placeholder:text-slate-500'
                            : 'bg-white border-[#D5D5CE] text-[#0A1128] placeholder:text-slate-400'
                        }`}
                      />
                      <div className="flex items-center justify-between">
                        <span className="text-[10px] text-emerald-500 font-arabic">
                          {noteSavedFeedback
                            ? language === 'ar'
                              ? '✓ تم حفظ الملاحظة محلياً'
                              : '✓ Saved privately'
                            : ''}
                        </span>
                        <button
                          type="button"
                          onClick={() => {
                            onSaveNote(product.id, noteDraft);
                            setNoteSavedFeedback(true);
                          }}
                          className={`px-3 py-1.5 rounded-lg text-[11px] font-bold flex items-center gap-1 cursor-pointer transition-colors ${
                            isDark
                              ? 'bg-[#1C2541] border border-[#D4AF37]/40 text-[#D4AF37] hover:bg-[#D4AF37] hover:text-slate-950'
                              : 'bg-white border border-[#8C6D1F]/50 text-[#8C6D1F] hover:bg-[#8C6D1F] hover:text-white'
                          }`}
                        >
                          <Check className="w-3 h-3" />
                          <span>{language === 'ar' ? 'حفظ الملاحظة' : 'Save Note'}</span>
                        </button>
                      </div>
                      {productMeta?.conflictingNotes && productMeta.conflictingNotes.length > 1 && (
                        <div className="p-2.5 rounded-xl bg-amber-500/10 border border-amber-500/30 text-[11px] space-y-1">
                          <div className="font-bold text-amber-500 font-arabic">
                            {language === 'ar'
                              ? 'تم الاحتفاظ بملاحظات إضافية من سجل قديم:'
                              : 'Preserved notes from legacy & canonical records:'}
                          </div>
                          {productMeta.conflictingNotes.map((entry, idx) => (
                            <div key={`${entry.sourceId}-${idx}`} className="text-slate-300 font-arabic">
                              <span className="font-mono text-[10px] text-amber-400 mr-1.5">[{entry.sourceId}]</span>
                              {entry.recordedAt && (
                                <span className="font-mono text-[10px] text-slate-400 mr-1.5">
                                  ({entry.recordedAt.slice(0, 10)})
                                </span>
                              )}
                              <span>{entry.note}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}

                  {onAddLog && (
                    <div className="pt-2 border-t border-slate-700/20 space-y-2">
                      <div className="flex gap-2">
                        <input
                          type="text"
                          value={logDraft}
                          onChange={(e) => setLogDraft(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' && logDraft.trim()) {
                              onAddLog(product.id, logDraft);
                              setLogDraft('');
                            }
                          }}
                          placeholder={
                            language === 'ar'
                              ? 'سجلي ملاحظة بتاريخ اليوم (مثل: الأسبوع 2 — لا تهيج)...'
                              : 'Log a dated update (e.g., Week 2 — zero irritation)...'
                          }
                          className={`flex-1 min-w-0 rounded-xl border px-3 py-1.5 text-xs font-arabic focus:outline-none focus:border-[#D4AF37] ${
                            isDark
                              ? 'bg-[#10192d] border-slate-700 text-slate-100 placeholder:text-slate-500'
                              : 'bg-white border-[#D5D5CE] text-[#0A1128] placeholder:text-slate-400'
                          }`}
                        />
                        <button
                          type="button"
                          onClick={() => {
                            if (!logDraft.trim()) return;
                            onAddLog(product.id, logDraft);
                            setLogDraft('');
                          }}
                          disabled={!logDraft.trim()}
                          className="px-3 py-1.5 rounded-xl bg-[#D4AF37] text-slate-950 font-bold text-[11px] flex items-center gap-1 cursor-pointer disabled:opacity-40 shrink-0"
                        >
                          <Plus className="w-3.5 h-3.5" />
                          <span>{language === 'ar' ? 'إضافة' : 'Log'}</span>
                        </button>
                      </div>

                      {productMeta?.experienceLogs && productMeta.experienceLogs.length > 0 && (
                        <ul className="space-y-1.5 max-h-32 overflow-y-auto">
                          {productMeta.experienceLogs.map((entry) => (
                            <li
                              key={entry.id}
                              className={`flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-lg text-[11px] border ${
                                isDark ? 'bg-[#10192d] border-slate-800' : 'bg-white border-[#E5E5DF]'
                              }`}
                            >
                              <div className="min-w-0 flex-1">
                                <span className="font-mono text-[10px] text-[#D4AF37] mr-2">{entry.date}</span>
                                <span className="font-arabic">{entry.text}</span>
                              </div>
                              {onDeleteLog && (
                                <button
                                  type="button"
                                  onClick={() => onDeleteLog(product.id, entry.id)}
                                  className="text-slate-400 hover:text-rose-500 cursor-pointer shrink-0"
                                  aria-label="Delete log"
                                >
                                  <Trash2 className="w-3 h-3" />
                                </button>
                              )}
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {activeTab === 'ingredients' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <p className={`text-xs font-arabic ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                  {language === 'ar'
                    ? 'المكونات الفعالة النشطة المعتمدة في هذا المستحضر:'
                    : 'Active certified key ingredients in this formulation:'}
                </p>
                {onOpenEducation && (
                  <button
                    type="button"
                    onClick={() => onOpenEducation(product)}
                    className={`px-3 py-1.5 rounded-xl border text-[11px] font-bold flex items-center gap-1.5 cursor-pointer transition-colors ${
                      isDark
                        ? 'bg-[#10192d] border-[#D4AF37]/40 text-[#D4AF37] hover:bg-[#D4AF37] hover:text-slate-950'
                        : 'bg-[#FAF9F5] border-[#8C6D1F]/40 text-[#8C6D1F] hover:bg-[#8C6D1F] hover:text-white'
                    }`}
                  >
                    <BookOpen className="w-3.5 h-3.5" />
                    <span>{language === 'ar' ? 'دليل فهم المكونات' : 'Ingredient Guide'}</span>
                  </button>
                )}
              </div>
              {product.ingredients && product.ingredients.length > 0 ? (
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
              ) : (
                <p className="text-xs text-slate-400 italic font-arabic">
                  {language === 'ar' ? 'قائمة المكونات غير متوفرة حالياً.' : 'Ingredient list unavailable for this item.'}
                </p>
              )}

              {product.externalMetadataSource?.provider === 'open_beauty_facts' && (
                <p
                  data-testid="obf-product-attribution"
                  className={`text-[10px] pt-2 border-t font-arabic ${
                    isDark ? 'border-slate-800 text-slate-400' : 'border-[#E5E5DF] text-slate-500'
                  }`}
                >
                  {language === 'ar'
                    ? `مرجع بيانات تكميلي: ${
                        product.externalMetadataSource.attribution || 'Open Beauty Facts (ODbL)'
                      }${
                        product.normalizedBarcode || product.externalMetadataSource.externalId
                          ? ` · باركود ${product.normalizedBarcode || product.externalMetadataSource.externalId}`
                          : ''
                      }`
                    : `Supplemental metadata source: ${
                        product.externalMetadataSource.attribution || 'Open Beauty Facts (ODbL)'
                      }${
                        product.normalizedBarcode || product.externalMetadataSource.externalId
                          ? ` · GTIN ${product.normalizedBarcode || product.externalMetadataSource.externalId}`
                          : ''
                      }${
                        product.imageUrl.includes('openbeautyfacts.org')
                          ? ' (image: CC-BY-SA)'
                          : ''
                      }`}
                </p>
              )}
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
                    <p className={`text-xs font-arabic leading-relaxed ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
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
                      ? 'كوني أول من يقيّم هذا المنتج بعد تجربته في روتينكِ على مجتمع ذوق!'
                      : 'Be the first to review this product after trying it in your routine!'}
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
                  <div className="aspect-square rounded-lg overflow-hidden mb-2 bg-slate-900/40 flex items-center justify-center">
                    {sanitizeImageUrl(rel.imageUrl) ? (
                      <img
                        src={sanitizeImageUrl(rel.imageUrl)}
                        alt={rel.name}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <Sparkles className="w-6 h-6 text-[#D4AF37]/50" />
                    )}
                  </div>
                  <span className="text-[10px] font-semibold text-slate-400 uppercase block truncate">
                    {rel.brand}
                  </span>
                  <h4 className="text-xs font-bold line-clamp-1 group-hover:text-[#D4AF37] transition-colors font-arabic">
                    {language === 'ar' && rel.nameAr ? rel.nameAr : rel.name}
                  </h4>
                  <div className="flex flex-wrap items-center justify-between gap-1 text-[11px] font-mono mt-1 min-w-0">
                    <span className={isDark ? 'text-slate-400' : 'text-slate-600'}>{rel.size || '—'}</span>
                    <span className={`font-bold ${isDark ? 'text-[#D4AF37]' : 'text-[#8C6D1F]'}`}>
                      {typeof rel.priceEgp === 'number' && rel.priceEgp > 0
                        ? `${rel.priceEgp} EGP${rel.priceVerified ? '' : language === 'ar' ? ' (تقديري)' : ' (est.)'}`
                        : language === 'ar'
                        ? 'السعر غير متوفر'
                        : 'Unavailable'}
                    </span>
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
