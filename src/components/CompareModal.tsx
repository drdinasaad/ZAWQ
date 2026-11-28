import React, { useState, useEffect, useMemo } from 'react';
import {
  X,
  ArrowRightLeft,
  Sparkles,
  Bookmark,
  Star,
  CheckCircle2,
  Stethoscope,
  ChevronDown,
  Layers,
  ShieldCheck,
  Plus,
  Loader2,
  Wind,
} from 'lucide-react';
import { Product, ProductStatus } from '../types';
import { getProductExpertTip } from '../data/expertTips';
import { sanitizeImageUrl, hasVerifiedRating, hasVerifiedReviewsCount } from '../services/catalogSanitizer';
import {
  areEquivalentProductIds,
  deduplicateCatalogProducts,
  findRankByIdOrAlias,
} from '../services/productIdentity';
import { postAuthenticatedJson } from '../services/apiClient';
import { buildDeterministicCompareSummary } from '../services/compareLocal';
import { auth } from '../services/firebase';

interface CompareModalProps {
  isOpen: boolean;
  onClose: () => void;
  selectedProducts: Product[];
  allProducts: Product[];
  onSelectProductAt: (index: number, product: Product) => void;
  onAddProduct: (product: Product) => void;
  onRemoveProductAt: (index: number) => void;
  onToggleWishlist: (productId: string) => void;
  userRanks: Record<string, ProductStatus>;
  isAuthenticated?: boolean;
  onOpenAuth?: () => void;
  language: 'en' | 'ar';
  theme: 'dark' | 'light';
}

interface CompareSummaryPayload {
  mode: 'fragrance' | 'skincare' | 'general';
  summary: string;
  highlights: { productId: string; bestFor: string }[];
  aiEnriched: boolean;
}

export const CompareModal: React.FC<CompareModalProps> = ({
  isOpen,
  onClose,
  selectedProducts,
  allProducts,
  onSelectProductAt,
  onAddProduct,
  onRemoveProductAt,
  onToggleWishlist,
  userRanks,
  isAuthenticated,
  onOpenAuth,
  language,
  theme,
}) => {
  const isDark = theme === 'dark';
  const [selectingSlot, setSelectingSlot] = useState<number | 'add' | null>(null);
  const [compareSummary, setCompareSummary] = useState<CompareSummaryPayload | null>(null);
  const [isLoadingSummary, setIsLoadingSummary] = useState(false);
  const [showAiSignInPrompt, setShowAiSignInPrompt] = useState(false);
  const effectiveAuthenticated =
    typeof isAuthenticated === 'boolean'
      ? isAuthenticated
      : Boolean(auth.currentUser && !auth.currentUser.isAnonymous);

  const dedupedAllProducts = useMemo(
    () => deduplicateCatalogProducts(allProducts),
    [allProducts]
  );

  const items: Product[] = useMemo(() => {
    if (selectedProducts.length >= 2) return selectedProducts.slice(0, 3);
    const first = selectedProducts[0] || dedupedAllProducts[0];
    const second =
      dedupedAllProducts.find((p) => !areEquivalentProductIds(p.id, first?.id)) ||
      dedupedAllProducts[1];
    return [first, second].filter(Boolean) as Product[];
  }, [selectedProducts, dedupedAllProducts]);

  const itemIdsKey = items.map((i) => i.id).join(',');

  useEffect(() => {
    if (!isOpen || items.length < 2) return;
    let cancelled = false;
    const deterministicSummary = buildDeterministicCompareSummary(items, language);

    if (!effectiveAuthenticated) {
      setCompareSummary(deterministicSummary);
      setShowAiSignInPrompt(true);
      setIsLoadingSummary(false);
      return;
    }

    setShowAiSignInPrompt(false);
    setIsLoadingSummary(true);
    postAuthenticatedJson<CompareSummaryPayload>(
      '/api/ai/compare',
      { productIds: items.map((i) => i.id), language },
      { language }
    )
      .then((apiRes) => {
        if (cancelled) return;
        if (apiRes.ok && apiRes.data && apiRes.data.summary) {
          setCompareSummary(apiRes.data);
          setShowAiSignInPrompt(false);
        } else {
          setCompareSummary(deterministicSummary);
          if (apiRes.authRequired) {
            setShowAiSignInPrompt(true);
          }
        }
      })
      .catch(() => {
        if (!cancelled) setCompareSummary(deterministicSummary);
      })
      .finally(() => {
        if (!cancelled) setIsLoadingSummary(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, itemIdsKey, language, effectiveAuthenticated]);

  if (!isOpen || items.length === 0) return null;

  const isFragranceMode =
    items.every((p) => p.category === 'Fragrance') ||
    items.some((p) => Boolean(p.fragranceProfile));

  const sharedIngredients = (() => {
    if (items.length < 2) return [];
    const firstSet = (items[0].ingredients || []).map((i) => i.trim()).filter(Boolean);
    return firstSet.filter((ing) =>
      items.slice(1).every((other) =>
        (other.ingredients || []).some((o) => o.trim().toLowerCase() === ing.toLowerCase())
      )
    );
  })();

  const colsClass = items.length === 3 ? 'grid-cols-1 md:grid-cols-3' : 'grid-cols-1 sm:grid-cols-2';

  const cardBg = isDark ? 'border-slate-800/90 bg-[#0B1226]' : 'border-[#E5E5DF] bg-[#FAF9F5]';
  const sectionBg = isDark ? 'border-slate-800/80 bg-[#090F24]' : 'border-[#E5E5DF] bg-[#FAF9F5]';
  const subBoxBg = isDark ? 'bg-slate-950/60 border-slate-800/70' : 'bg-white border-[#E5E5DF]';

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/80 backdrop-blur-md animate-in fade-in duration-200"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`relative w-full max-w-5xl max-h-[92vh] rounded-3xl border shadow-2xl flex flex-col overflow-hidden ${
          isDark
            ? 'bg-[#070D1E] border-slate-800 text-white'
            : 'bg-white border-[#E5E5DF] text-[#0A1128]'
        }`}
      >
        {/* Modal Top Header */}
        <div
          className={`flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-3.5 sm:py-4 border-b ${
            isDark ? 'border-slate-800/80 bg-slate-950/40' : 'border-[#E5E5DF] bg-[#FAF9F5]'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0 flex-1">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-[#D4AF37] to-[#C79448] text-slate-950 flex items-center justify-center shadow-md font-bold shrink-0">
              <ArrowRightLeft className="w-4 h-4" />
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-bold font-serif-brand font-arabic truncate">
                {language === 'ar'
                  ? `مقارنة ذكية (${items.length} مستحضرات)`
                  : `Smart Product Comparison (${items.length} Items)`}
              </h2>
              <p className={`text-[11px] font-arabic line-clamp-2 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                {language === 'ar'
                  ? 'مقارنة تفاعلية تتكيف مع الفئة: المكونات الفعالة، الملامح العطرية، وبيانات الكتالوج المتوفرة.'
                  : 'Category-adaptive side-by-side comparison using available catalog specifications.'}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {items.length < 3 && (
              <button
                type="button"
                onClick={() => setSelectingSlot(selectingSlot === 'add' ? null : 'add')}
                className="px-2.5 sm:px-3 py-1.5 rounded-xl border border-[#D4AF37]/50 text-[#D4AF37] hover:bg-[#D4AF37] hover:text-slate-950 text-xs font-bold flex items-center gap-1 cursor-pointer transition-colors whitespace-nowrap"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{language === 'ar' ? 'إضافة منتج ثالث' : 'Add 3rd Product'}</span>
              </button>
            )}

            <button
              type="button"
              onClick={onClose}
              className={`p-2 rounded-xl transition-colors cursor-pointer ${
                isDark
                  ? 'text-slate-400 hover:text-white hover:bg-slate-800/70'
                  : 'text-slate-500 hover:text-slate-900 hover:bg-slate-200'
              }`}
              title="Close"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* Scrollable Comparison Body */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-5">
          {/* Smart Comparison Summary Card */}
          <div className={`rounded-2xl border p-4 ${isDark ? 'bg-[#0F1830] border-[#D4AF37]/35' : 'bg-amber-50/50 border-[#D4AF37]/40'}`}>
            <div className="flex items-center justify-between gap-2 mb-1.5">
              <span className="text-xs font-bold text-[#D4AF37] flex items-center gap-1.5 font-arabic">
                <Sparkles className="w-4 h-4" />
                <span>{language === 'ar' ? 'ملخص المقارنة الذكية' : 'Comparison Summary'}</span>
              </span>
              {isLoadingSummary && <Loader2 className="w-3.5 h-3.5 animate-spin text-[#D4AF37]" />}
            </div>
            <p className={`text-xs sm:text-sm leading-relaxed font-arabic ${isDark ? 'text-slate-200' : 'text-slate-800'}`}>
              {compareSummary?.summary ||
                (language === 'ar'
                  ? 'جاري تحليل الفروق الرئيسية من بيانات الكتالوج...'
                  : 'Synthesizing key differences from catalog attributes...')}
            </p>
            {compareSummary?.highlights && compareSummary.highlights.length > 0 && (
              <div className={`grid ${colsClass} gap-2.5 mt-3 pt-3 border-t ${isDark ? 'border-slate-800' : 'border-[#D4AF37]/25'}`}>
                {items.map((prod) => {
                  const h = compareSummary.highlights.find((x) =>
                    areEquivalentProductIds(x.productId, prod.id)
                  );
                  return (
                    <div key={prod.id} className="text-[11px] font-arabic">
                      <span className="font-bold text-[#D4AF37] block truncate">{prod.name}</span>
                      <span className={isDark ? 'text-slate-300' : 'text-slate-700'}>{h?.bestFor || prod.category}</span>
                    </div>
                  );
                })}
              </div>
            )}
            {showAiSignInPrompt && (
              <div
                className={`mt-3 pt-2.5 border-t flex flex-wrap items-center justify-between gap-2 text-[11px] font-arabic ${
                  isDark ? 'border-slate-800 text-slate-300' : 'border-[#D4AF37]/25 text-slate-700'
                }`}
              >
                <span>
                  {language === 'ar'
                    ? 'يتم عرض مقارنة الكتالوج القياسية. سجلي الدخول للحصول على تحليل مقارن بالذكاء الاصطناعي.'
                    : 'Showing catalog specification summary. Sign in for AI-generated comparison insights.'}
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

          {/* Product Selector Dropdown when Changing Slot or Adding 3rd */}
          {selectingSlot !== null && (
            <div
              className={`p-3 rounded-2xl border space-y-2 animate-in fade-in ${
                isDark ? 'bg-slate-900 border-[#D4AF37]/40' : 'bg-slate-100 border-[#D4AF37]/50'
              }`}
            >
              <div className="flex items-center justify-between">
                <span className={`text-xs font-bold font-arabic ${isDark ? 'text-[#D4AF37]' : 'text-[#9A7B1C]'}`}>
                  {selectingSlot === 'add'
                    ? language === 'ar'
                      ? 'اختاري منتجاً ثالثاً للمقارنة:'
                      : 'Select a 3rd product to compare:'
                    : language === 'ar'
                    ? `اختاري بديلاً للمنتج ${Number(selectingSlot) + 1}:`
                    : `Choose alternative product for Slot ${Number(selectingSlot) + 1}:`}
                </span>
                <button
                  type="button"
                  onClick={() => setSelectingSlot(null)}
                  className={`text-xs cursor-pointer ${isDark ? 'text-slate-400 hover:text-white' : 'text-slate-600 hover:text-slate-950 font-medium'}`}
                >
                  {language === 'ar' ? 'إلغاء' : 'Cancel'}
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 max-h-48 overflow-y-auto no-scrollbar">
                {dedupedAllProducts
                  .filter((p) => !items.some((curr) => areEquivalentProductIds(curr.id, p.id)))
                  .map((prod) => (
                    <button
                      key={prod.id}
                      type="button"
                      onClick={() => {
                        if (selectingSlot === 'add') {
                          onAddProduct(prod);
                        } else {
                          onSelectProductAt(selectingSlot, prod);
                        }
                        setSelectingSlot(null);
                      }}
                      className={`p-2 rounded-xl border hover:border-[#D4AF37] flex items-center gap-2 text-start min-w-0 overflow-hidden cursor-pointer transition-all ${
                        isDark ? 'bg-slate-950 border-slate-800 text-white' : 'bg-white border-slate-200 text-slate-900'
                      }`}
                    >
                      {sanitizeImageUrl(prod.imageUrl) ? (
                        <img
                          src={sanitizeImageUrl(prod.imageUrl)}
                          alt={prod.name}
                          className="w-8 h-8 rounded-lg object-contain shrink-0"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <div className="w-8 h-8 rounded-lg bg-slate-200 dark:bg-slate-800 shrink-0" />
                      )}
                      <div className="min-w-0">
                        <p className="text-[10px] font-bold truncate">{prod.name}</p>
                        <p className="text-[9px] text-[#D4AF37] font-mono">
                          {typeof prod.priceEgp === 'number' && prod.priceEgp > 0
                            ? `${prod.priceEgp} EGP${prod.priceVerified ? '' : ' (est.)'}`
                            : 'Unavailable'}
                        </p>
                      </div>
                    </button>
                  ))}
              </div>
            </div>
          )}

          {/* Product Cards Row */}
          <div className={`grid ${colsClass} gap-3 sm:gap-5`}>
            {items.map((prod, idx) => {
              const isWishlisted = findRankByIdOrAlias(userRanks, prod.id) === 'wishlist';
              return (
                <div key={prod.id} className={`rounded-2xl border p-3.5 sm:p-4 flex flex-col justify-between shadow-sm ${cardBg}`}>
                  <div>
                    <div className="flex items-center justify-between mb-2">
                      <span className={`text-[10px] uppercase font-mono tracking-widest font-bold ${isDark ? 'text-[#D4AF37]' : 'text-[#9A7B1C]'}`}>
                        {language === 'ar' ? `منتج ${idx + 1}` : `Item ${idx + 1}`}
                      </span>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => setSelectingSlot(selectingSlot === idx ? null : idx)}
                          className={`text-[10px] flex items-center gap-0.5 cursor-pointer font-arabic transition-colors ${
                            isDark ? 'text-slate-400 hover:text-[#D4AF37]' : 'text-slate-600 hover:text-[#9A7B1C]'
                          }`}
                        >
                          <span>{language === 'ar' ? 'تغيير' : 'Change'}</span>
                          <ChevronDown className="w-3 h-3" />
                        </button>
                        {items.length > 2 && (
                          <button
                            type="button"
                            onClick={() => onRemoveProductAt(idx)}
                            className="text-slate-400 hover:text-rose-500 cursor-pointer"
                            title={language === 'ar' ? 'إزالة' : 'Remove'}
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        )}
                      </div>
                    </div>

                    <div
                      className={`w-full h-32 sm:h-36 rounded-xl flex items-center justify-center p-2 mb-3 border ${
                        isDark ? 'bg-slate-900/80 border-slate-800' : 'bg-white border-[#E5E5DF]'
                      }`}
                    >
                      {sanitizeImageUrl(prod.imageUrl) ? (
                        <img
                          src={sanitizeImageUrl(prod.imageUrl)}
                          alt={prod.name}
                          className="max-h-full max-w-full object-contain"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <Sparkles className="w-8 h-8 text-[#D4AF37]/50" />
                      )}
                    </div>

                    <span className={`text-[11px] font-bold uppercase tracking-wider block ${isDark ? 'text-[#D4AF37]' : 'text-[#9A7B1C]'}`}>
                      {prod.brand}
                    </span>
                    <h3 className="text-xs sm:text-sm font-bold font-arabic line-clamp-2 mt-0.5">
                      {language === 'ar' && prod.nameAr ? prod.nameAr : prod.name}
                    </h3>
                  </div>

                  <div className={`mt-3 pt-2.5 border-t flex flex-wrap items-center justify-between gap-2 ${isDark ? 'border-slate-800/80' : 'border-[#E5E5DF]'}`}>
                    <div className="min-w-0">
                      <span className={`text-sm font-extrabold font-mono tabular-nums ${isDark ? 'text-[#D4AF37]' : 'text-[#9A7B1C]'}`}>
                        {typeof prod.priceEgp === 'number' && prod.priceEgp > 0
                          ? `${prod.priceEgp.toLocaleString()} EGP${!prod.priceVerified ? (language === 'ar' ? ' (تقديري)' : ' (est.)') : ''}`
                          : language === 'ar'
                          ? 'غير متوفر'
                          : 'Unavailable'}
                      </span>
                      {prod.size && (
                        <span className={`block text-[10px] font-mono ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                          {prod.size}
                        </span>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => onToggleWishlist(prod.id)}
                      className={`px-2.5 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition-all cursor-pointer font-arabic shrink-0 ${
                        isWishlisted
                          ? 'bg-[#D4AF37] text-slate-950 border-[#D4AF37]'
                          : isDark
                          ? 'bg-slate-900 text-slate-300 border-slate-700 hover:text-[#D4AF37] hover:border-[#D4AF37]/50'
                          : 'bg-white text-slate-700 border-slate-300 hover:text-[#8C6D1F] hover:border-[#8C6D1F]'
                      }`}
                      title="Save to Wishlist"
                    >
                      <Bookmark className={`w-3.5 h-3.5 ${isWishlisted ? 'fill-current' : ''}`} />
                      <span>{isWishlisted ? (language === 'ar' ? 'محفوظ' : 'Saved') : (language === 'ar' ? 'حفظ' : 'Save')}</span>
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Adaptive Row 1: Fragrance Profile (shown when fragrance items are present) */}
          {isFragranceMode && (
            <div className={`rounded-2xl border p-4 space-y-3 ${sectionBg}`}>
              <div className="flex items-center gap-2 text-xs font-bold text-[#D4AF37] font-arabic">
                <Wind className="w-4 h-4 text-[#D4AF37]" />
                <span>{language === 'ar' ? 'الملف العطري والنوتات' : 'Fragrance Profile & Scent Character'}</span>
              </div>
              <div className={`grid ${colsClass} gap-3`}>
                {items.map((prod) => (
                  <div key={prod.id} className={`p-3 rounded-xl border text-xs ${subBoxBg}`}>
                    <p className="font-semibold mb-1">{prod.fragranceProfile || (language === 'ar' ? 'تفاصيل النوتات غير متوفرة' : 'Detailed scent profile unavailable')}</p>
                    <p className={`text-[11px] ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                      {(prod.ingredients || []).join(' · ') || prod.description?.slice(0, 100) || '—'}
                    </p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Spec 1: Active Ingredients & Texture */}
          <div className={`rounded-2xl border p-4 space-y-3 ${sectionBg}`}>
            <div className="flex items-center gap-2 text-xs font-bold text-[#D4AF37] font-arabic">
              <Sparkles className="w-4 h-4 text-[#D4AF37]" />
              <span>{language === 'ar' ? 'المكونات الفعالة والقوام' : 'Key Ingredients & Texture'}</span>
            </div>

            <div className={`grid ${colsClass} gap-3`}>
              {items.map((prod) => {
                const tip = getProductExpertTip(prod);
                return (
                  <div key={prod.id} className={`p-3 rounded-xl border text-xs ${subBoxBg}`}>
                    <span className="text-[10px] text-[#D4AF37] font-bold block mb-1">
                      {tip.keyActive}
                    </span>
                    {prod.texture && (
                      <p className={`text-[11px] mb-1.5 font-medium ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                        {language === 'ar' ? 'القوام:' : 'Texture:'} {prod.texture}
                      </p>
                    )}
                    {prod.ingredients && prod.ingredients.length > 0 ? (
                      <ul className={`space-y-1 text-[11px] ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                        {prod.ingredients.slice(0, 4).map((ing, i) => (
                          <li key={i} className="flex items-center gap-1.5">
                            <span className="w-1.5 h-1.5 rounded-full bg-[#D4AF37] shrink-0" />
                            <span className="truncate">{ing}</span>
                          </li>
                        ))}
                      </ul>
                    ) : (
                      <p className="text-[11px] text-slate-400 italic">
                        {language === 'ar' ? 'قائمة المكونات غير متوفرة' : 'Ingredients unavailable'}
                      </p>
                    )}
                  </div>
                );
              })}
            </div>

            {sharedIngredients.length > 0 && (
              <div className="p-2.5 rounded-xl bg-[#D4AF37]/10 border border-[#D4AF37]/30 text-[11px] flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#D4AF37] shrink-0" />
                <span>
                  {language === 'ar'
                    ? `مكونات مشتركة بين الجميع: ${sharedIngredients.slice(0, 3).join('، ')}`
                    : `Shared active ingredients across all: ${sharedIngredients.slice(0, 3).join(', ')}`}
                </span>
              </div>
            )}
          </div>

          {/* Spec 2: Skin Type Suitability */}
          <div className={`rounded-2xl border p-4 space-y-3 ${sectionBg}`}>
            <div className="flex items-center gap-2 text-xs font-bold text-[#D4AF37] font-arabic">
              <Layers className="w-4 h-4 text-[#D4AF37]" />
              <span>{language === 'ar' ? 'ملائمة نوع البشرة والاستخدام' : 'Skin Type Suitability'}</span>
            </div>

            <div className={`grid ${colsClass} gap-3`}>
              {items.map((prod) => (
                <div key={prod.id} className="flex flex-wrap gap-1.5">
                  {(prod.skinTypes || ['All']).map((st) => (
                    <span
                      key={st}
                      className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium ${subBoxBg}`}
                    >
                      {st}
                    </span>
                  ))}
                </div>
              ))}
            </div>
          </div>

          {/* Spec 3: Dermatologist Usage Advice */}
          <div className={`rounded-2xl border p-4 space-y-3 ${sectionBg}`}>
            <div className="flex items-center gap-2 text-xs font-bold text-[#D4AF37] font-arabic">
              <Stethoscope className="w-4 h-4 text-[#D4AF37]" />
              <span>{language === 'ar' ? 'طريقة الاستخدام والتنبيهات' : 'Usage Advice & Cautions'}</span>
            </div>

            <div className={`grid ${colsClass} gap-3 text-xs font-arabic`}>
              {items.map((prod) => {
                const tip = getProductExpertTip(prod);
                return (
                  <div key={prod.id} className={`space-y-2 p-3 rounded-xl border ${subBoxBg}`}>
                    <span className="inline-block px-2 py-0.5 rounded-lg bg-[#D4AF37]/20 text-[#D4AF37] text-[10px] font-bold">
                      {language === 'ar' ? tip.routineSlotAr : tip.routineSlot}
                    </span>
                    <p className={`text-[11px] leading-relaxed ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                      {language === 'ar' ? tip.howToApplyAr : tip.howToApply}
                    </p>
                    <div className={`pt-1.5 border-t text-[10px] ${isDark ? 'border-slate-800/80 text-amber-300' : 'border-slate-200 text-amber-700'}`}>
                      <span className="font-bold">{language === 'ar' ? 'تنبيه: ' : 'Caution: '}</span>
                      {language === 'ar' ? tip.doNotMixWithAr : tip.doNotMixWith}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Spec 4: Ratings & Certifications */}
          <div className={`rounded-2xl border p-4 space-y-3 ${sectionBg}`}>
            <div className="flex items-center gap-2 text-xs font-bold text-[#D4AF37] font-arabic">
              <ShieldCheck className="w-4 h-4 text-[#D4AF37]" />
              <span>{language === 'ar' ? 'المواصفات والتقييمات' : 'Ratings & Specs'}</span>
            </div>

            <div className={`grid ${colsClass} gap-3 text-xs`}>
              {items.map((prod) => (
                <div key={prod.id} className={`p-3 rounded-xl border space-y-1.5 ${subBoxBg}`}>
                  {hasVerifiedRating(prod) && typeof prod.rating === 'number' ? (
                    <div className="flex items-center gap-1.5 text-amber-500 font-mono font-bold">
                      <Star className="w-3.5 h-3.5 fill-amber-500 text-amber-500" />
                      <span>{prod.rating.toFixed(1)}</span>
                      {hasVerifiedReviewsCount(prod) && typeof prod.reviewsCount === 'number' && (
                        <span className="text-slate-400 text-[10px]">
                          ({prod.reviewsCount} {language === 'ar' ? 'مراجعة بالكتالوج' : 'catalog reviews'})
                        </span>
                      )}
                    </div>
                  ) : (
                    <div className="text-slate-400 text-[11px] font-arabic">
                      {language === 'ar' ? 'التقييم غير متوفر' : 'Rating unavailable'}
                    </div>
                  )}
                  <div className={`text-[11px] ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                    Volume:{' '}
                    <span className={`font-mono font-semibold ${isDark ? 'text-white' : 'text-slate-900'}`}>
                      {prod.size || 'Unavailable'}
                    </span>
                  </div>
                  <div className="flex items-center gap-2 text-[10px]">
                    {prod.isVegan && <span className="text-emerald-500 font-semibold">✓ Vegan</span>}
                    {prod.isCrueltyFree && <span className="text-emerald-500 font-semibold">✓ Cruelty-free</span>}
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div
          className={`px-5 py-3 border-t flex items-center justify-between ${
            isDark ? 'border-slate-800 bg-slate-950/60' : 'border-[#E5E5DF] bg-[#FAF9F5]'
          }`}
        >
          <span className={`text-xs font-arabic ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
            {language === 'ar' ? 'ذوق - مقارنة بيانات الكتالوج المتوفرة' : 'Zawq Catalog Comparison'}
          </span>
          <button
            type="button"
            onClick={onClose}
            className={`px-5 py-2 rounded-xl font-bold text-xs transition-colors cursor-pointer ${
              isDark ? 'bg-slate-800 hover:bg-slate-700 text-white' : 'bg-slate-900 hover:bg-slate-800 text-white'
            }`}
          >
            {language === 'ar' ? 'إغلاق' : 'Close'}
          </button>
        </div>
      </div>
    </div>
  );
};
