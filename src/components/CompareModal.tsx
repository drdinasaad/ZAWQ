import React, { useState } from 'react';
import {
  X,
  ArrowRightLeft,
  Check,
  Sparkles,
  ShoppingBag,
  Bookmark,
  Star,
  CheckCircle2,
  AlertCircle,
  Stethoscope,
  ChevronDown,
  Layers,
  Sprout,
  ShieldCheck,
} from 'lucide-react';
import { Product, ProductStatus } from '../types';
import { getProductExpertTip } from '../data/expertTips';

interface CompareModalProps {
  isOpen: boolean;
  onClose: () => void;
  product1: Product | null;
  product2: Product | null;
  allProducts: Product[];
  onSelectProduct1?: (product: Product) => void;
  onSelectProduct2?: (product: Product) => void;
  onOrderSample: (product: Product) => void;
  onToggleWishlist: (productId: string) => void;
  userRanks: Record<string, ProductStatus>;
  language: 'en' | 'ar';
  theme: 'dark' | 'light';
}

export const CompareModal: React.FC<CompareModalProps> = ({
  isOpen,
  onClose,
  product1,
  product2,
  allProducts,
  onSelectProduct1,
  onSelectProduct2,
  onOrderSample,
  onToggleWishlist,
  userRanks,
  language,
  theme,
}) => {
  const isDark = theme === 'dark';
  const [selectingSlot, setSelectingSlot] = useState<1 | 2 | null>(null);

  if (!isOpen || (!product1 && !product2)) return null;

  // Defaults if only one product is selected
  const p1 = product1 || allProducts[0];
  const p2 = product2 || (allProducts.find((p) => p.id !== p1.id) || allProducts[1] || allProducts[0]);

  const tip1 = getProductExpertTip(p1);
  const tip2 = getProductExpertTip(p2);

  const isP1Wishlisted = userRanks[p1.id] === 'wishlist';
  const isP2Wishlisted = userRanks[p2.id] === 'wishlist';

  // Compare Shared vs Unique Ingredients
  const p1Ingredients = (p1.ingredients || []).map((i) => i.trim());
  const p2Ingredients = (p2.ingredients || []).map((i) => i.trim());
  const sharedIngredients = p1Ingredients.filter((ing) =>
    p2Ingredients.some((ing2) => ing.toLowerCase() === ing2.toLowerCase())
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/80 backdrop-blur-md animate-in fade-in duration-200">
      <div
        className={`relative w-full max-w-4xl max-h-[92vh] rounded-3xl border shadow-2xl flex flex-col overflow-hidden text-left ${
          isDark
            ? 'bg-[#070D1E] border-slate-800 text-white'
            : 'bg-white border-slate-200 text-slate-900'
        }`}
      >
        {/* Modal Top Header */}
        <div className={`flex items-center justify-between px-5 py-4 border-b ${
          isDark ? 'border-slate-800/80 bg-slate-950/40' : 'border-slate-200 bg-slate-50'
        }`}>
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-tr from-[#D4AF37] to-[#C79448] text-slate-950 flex items-center justify-center shadow-md font-bold">
              <ArrowRightLeft className="w-4 h-4" />
            </div>
            <div>
              <h2 className="text-base sm:text-lg font-bold font-serif-brand font-arabic">
                {language === 'ar' ? 'مقارنة المواصفات جنباً إلى جنب' : 'Side-by-Side Product Comparison'}
              </h2>
              <p className={`text-[11px] font-arabic ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                {language === 'ar'
                  ? 'قارني المكونات الفعالة، السعر، ملائمة نوع البشرة، ورأي الأطباء.'
                  : 'Compare key specs, active ingredients, skin types & expert tips.'}
              </p>
            </div>
          </div>

          <button
            onClick={onClose}
            className={`p-2 rounded-xl transition-colors cursor-pointer ${
              isDark
                ? 'text-slate-400 hover:text-white hover:bg-slate-800/70'
                : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
            }`}
            title="Close"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Modal Body: Scrollable Comparison Grid */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-6">
          {/* Product Cards Row */}
          <div className="grid grid-cols-2 gap-3 sm:gap-6">
            {/* Product 1 Card Header */}
            <div className={`rounded-2xl border p-3.5 sm:p-4 flex flex-col justify-between relative group shadow-lg ${
              isDark ? 'border-slate-800/90 bg-[#0B1226]' : 'border-slate-200 bg-slate-50'
            }`}>
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className={`text-[10px] uppercase font-mono tracking-widest font-bold ${isDark ? 'text-[#D4AF37]' : 'text-[#9A7B1C]'}`}>
                    Item 1
                  </span>
                  {onSelectProduct1 && (
                    <button
                      onClick={() => setSelectingSlot(selectingSlot === 1 ? null : 1)}
                      className={`text-[10px] flex items-center gap-1 cursor-pointer font-arabic transition-colors ${
                        isDark ? 'text-slate-400 hover:text-[#D4AF37]' : 'text-slate-500 hover:text-[#9A7B1C]'
                      }`}
                    >
                      <span>{language === 'ar' ? 'تغيير المنتج' : 'Change'}</span>
                      <ChevronDown className="w-3 h-3" />
                    </button>
                  )}
                </div>

                <div className={`w-full h-32 sm:h-40 rounded-xl flex items-center justify-center p-2 mb-3 border ${
                  isDark ? 'bg-slate-900/80 border-slate-800' : 'bg-white border-slate-200'
                }`}>
                  <img
                    src={p1.imageUrl}
                    alt={p1.name}
                    className="max-h-full max-w-full object-contain"
                    referrerPolicy="no-referrer"
                  />
                </div>

                <span className={`text-[11px] font-bold uppercase tracking-wider block ${isDark ? 'text-[#D4AF37]' : 'text-[#9A7B1C]'}`}>
                  {p1.brand}
                </span>
                <h3 className={`text-xs sm:text-sm font-bold font-arabic line-clamp-2 mt-0.5 ${isDark ? 'text-white' : 'text-slate-900'}`}>
                  {language === 'ar' && p1.nameAr ? p1.nameAr : p1.name}
                </h3>
              </div>

              <div className={`mt-3 pt-2.5 border-t flex items-center justify-between ${isDark ? 'border-slate-800/80' : 'border-slate-200'}`}>
                <div>
                  <span className={`text-sm sm:text-base font-extrabold font-mono ${isDark ? 'text-[#D4AF37]' : 'text-[#9A7B1C]'}`}>
                    {p1.priceEgp} EGP
                  </span>
                  <span className={`block text-[10px] font-mono ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                    Sample: {p1.samplePriceEgp} EGP
                  </span>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => onToggleWishlist(p1.id)}
                    className={`p-1.5 rounded-lg border transition-all cursor-pointer ${
                      isP1Wishlisted
                        ? 'bg-[#D4AF37] text-slate-950 border-[#D4AF37]'
                        : isDark
                        ? 'bg-slate-900 text-slate-400 border-slate-800 hover:text-[#D4AF37]'
                        : 'bg-white text-slate-500 border-slate-200 hover:text-[#9A7B1C]'
                    }`}
                    title="Wishlist"
                  >
                    <Bookmark className={`w-3.5 h-3.5 ${isP1Wishlisted ? 'fill-current' : ''}`} />
                  </button>
                  <button
                    onClick={() => onOrderSample(p1)}
                    className="px-2.5 py-1.5 rounded-lg bg-[#D4AF37]/20 hover:bg-[#D4AF37] text-[#D4AF37] hover:text-slate-950 font-bold text-xs border border-[#D4AF37]/40 transition-all cursor-pointer font-arabic"
                  >
                    {language === 'ar' ? 'طلب عينة' : 'Sample'}
                  </button>
                </div>
              </div>
            </div>

            {/* Product 2 Card Header */}
            <div className={`rounded-2xl border p-3.5 sm:p-4 flex flex-col justify-between relative group shadow-lg ${
              isDark ? 'border-slate-800/90 bg-[#0B1226]' : 'border-slate-200 bg-slate-50'
            }`}>
              <div>
                <div className="flex items-center justify-between mb-2">
                  <span className={`text-[10px] uppercase font-mono tracking-widest font-bold ${isDark ? 'text-[#D4AF37]' : 'text-[#9A7B1C]'}`}>
                    Item 2
                  </span>
                  {onSelectProduct2 && (
                    <button
                      onClick={() => setSelectingSlot(selectingSlot === 2 ? null : 2)}
                      className={`text-[10px] flex items-center gap-1 cursor-pointer font-arabic transition-colors ${
                        isDark ? 'text-slate-400 hover:text-[#D4AF37]' : 'text-slate-500 hover:text-[#9A7B1C]'
                      }`}
                    >
                      <span>{language === 'ar' ? 'تغيير المنتج' : 'Change'}</span>
                      <ChevronDown className="w-3 h-3" />
                    </button>
                  )}
                </div>

                <div className={`w-full h-32 sm:h-40 rounded-xl flex items-center justify-center p-2 mb-3 border ${
                  isDark ? 'bg-slate-900/80 border-slate-800' : 'bg-white border-slate-200'
                }`}>
                  <img
                    src={p2.imageUrl}
                    alt={p2.name}
                    className="max-h-full max-w-full object-contain"
                    referrerPolicy="no-referrer"
                  />
                </div>

                <span className={`text-[11px] font-bold uppercase tracking-wider block ${isDark ? 'text-[#D4AF37]' : 'text-[#9A7B1C]'}`}>
                  {p2.brand}
                </span>
                <h3 className={`text-xs sm:text-sm font-bold font-arabic line-clamp-2 mt-0.5 ${isDark ? 'text-white' : 'text-slate-900'}`}>
                  {language === 'ar' && p2.nameAr ? p2.nameAr : p2.name}
                </h3>
              </div>

              <div className={`mt-3 pt-2.5 border-t flex items-center justify-between ${isDark ? 'border-slate-800/80' : 'border-slate-200'}`}>
                <div>
                  <span className={`text-sm sm:text-base font-extrabold font-mono ${isDark ? 'text-[#D4AF37]' : 'text-[#9A7B1C]'}`}>
                    {p2.priceEgp} EGP
                  </span>
                  <span className={`block text-[10px] font-mono ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                    Sample: {p2.samplePriceEgp} EGP
                  </span>
                </div>

                <div className="flex items-center gap-1.5">
                  <button
                    onClick={() => onToggleWishlist(p2.id)}
                    className={`p-1.5 rounded-lg border transition-all cursor-pointer ${
                      isP2Wishlisted
                        ? 'bg-[#D4AF37] text-slate-950 border-[#D4AF37]'
                        : isDark
                        ? 'bg-slate-900 text-slate-400 border-slate-800 hover:text-[#D4AF37]'
                        : 'bg-white text-slate-500 border-slate-200 hover:text-[#9A7B1C]'
                    }`}
                    title="Wishlist"
                  >
                    <Bookmark className={`w-3.5 h-3.5 ${isP2Wishlisted ? 'fill-current' : ''}`} />
                  </button>
                  <button
                    onClick={() => onOrderSample(p2)}
                    className="px-2.5 py-1.5 rounded-lg bg-[#D4AF37]/20 hover:bg-[#D4AF37] text-[#D4AF37] hover:text-slate-950 font-bold text-xs border border-[#D4AF37]/40 transition-all cursor-pointer font-arabic"
                  >
                    {language === 'ar' ? 'طلب عينة' : 'Sample'}
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Product Selector Dropdown when Changing Slot */}
          {selectingSlot && (
            <div className={`p-3 rounded-2xl border space-y-2 animate-in fade-in ${
              isDark ? 'bg-slate-900 border-[#D4AF37]/40' : 'bg-slate-100 border-[#D4AF37]/50'
            }`}>
              <div className="flex items-center justify-between">
                <span className={`text-xs font-bold font-arabic ${isDark ? 'text-[#D4AF37]' : 'text-[#9A7B1C]'}`}>
                  {language === 'ar'
                    ? `اختاري بديلاً للمنتج ${selectingSlot}:`
                    : `Choose alternative product for Slot ${selectingSlot}:`}
                </span>
                <button
                  onClick={() => setSelectingSlot(null)}
                  className={`text-xs transition-colors cursor-pointer ${
                    isDark ? 'text-slate-400 hover:text-white' : 'text-slate-600 hover:text-slate-950 font-medium'
                  }`}
                >
                  {language === 'ar' ? 'إلغاء' : 'Cancel'}
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 max-h-48 overflow-y-auto no-scrollbar">
                {allProducts.map((prod) => (
                  <button
                    key={prod.id}
                    onClick={() => {
                      if (selectingSlot === 1 && onSelectProduct1) onSelectProduct1(prod);
                      if (selectingSlot === 2 && onSelectProduct2) onSelectProduct2(prod);
                      setSelectingSlot(null);
                    }}
                    className="p-2 rounded-xl bg-slate-950 border border-slate-800 hover:border-[#D4AF37] flex items-center gap-2 text-left cursor-pointer transition-all"
                  >
                    <img
                      src={prod.imageUrl}
                      alt={prod.name}
                      className="w-8 h-8 rounded-lg object-contain bg-slate-900 shrink-0"
                    />
                    <div className="min-w-0">
                      <p className="text-[10px] font-bold text-white truncate">{prod.name}</p>
                      <p className="text-[9px] text-[#D4AF37] font-mono">{prod.priceEgp} EGP</p>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* ========================================================
              SPEC 1: ACTIVE INGREDIENTS & FORMULATION
             ======================================================== */}
          <div className="rounded-2xl border border-slate-800/80 bg-[#090F24] p-4 space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold text-[#D4AF37] font-arabic">
              <Sparkles className="w-4 h-4 text-[#D4AF37]" />
              <span>{language === 'ar' ? 'المكونات الفعالة الأساسية' : 'Key Active Ingredients'}</span>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800/70 text-xs">
                <span className="text-[10px] text-[#D4AF37] font-bold block mb-1">
                  {tip1.keyActive}
                </span>
                <ul className="space-y-1 text-slate-300 text-[11px]">
                  {(p1.ingredients || []).slice(0, 4).map((ing, idx) => (
                    <li key={idx} className="flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#D4AF37]" />
                      <span className="truncate">{ing}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="p-3 rounded-xl bg-slate-950/60 border border-slate-800/70 text-xs">
                <span className="text-[10px] text-[#D4AF37] font-bold block mb-1">
                  {tip2.keyActive}
                </span>
                <ul className="space-y-1 text-slate-300 text-[11px]">
                  {(p2.ingredients || []).slice(0, 4).map((ing, idx) => (
                    <li key={idx} className="flex items-center gap-1.5">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#D4AF37]" />
                      <span className="truncate">{ing}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>

            {sharedIngredients.length > 0 && (
              <div className="p-2.5 rounded-xl bg-[#D4AF37]/10 border border-[#D4AF37]/30 text-[11px] text-slate-300 flex items-center gap-2">
                <CheckCircle2 className="w-4 h-4 text-[#D4AF37] shrink-0" />
                <span>
                  {language === 'ar'
                    ? `مكونات مشتركة بينهما: ${sharedIngredients.slice(0, 3).join('، ')}`
                    : `Shared active ingredients: ${sharedIngredients.slice(0, 3).join(', ')}`}
                </span>
              </div>
            )}
          </div>

          {/* ========================================================
              SPEC 2: SKIN TYPE SUITABILITY
             ======================================================== */}
          <div className="rounded-2xl border border-slate-800/80 bg-[#090F24] p-4 space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold text-[#D4AF37] font-arabic">
              <Layers className="w-4 h-4 text-[#D4AF37]" />
              <span>{language === 'ar' ? 'ملائمة نوع البشرة' : 'Skin Type Suitability'}</span>
            </div>

            <div className="grid grid-cols-2 gap-4">
              <div className="flex flex-wrap gap-1.5">
                {(p1.skinTypes || ['All']).map((st) => (
                  <span
                    key={st}
                    className="px-2.5 py-1 rounded-full bg-slate-900 border border-slate-800 text-slate-200 text-[11px] font-medium"
                  >
                    {st}
                  </span>
                ))}
              </div>

              <div className="flex flex-wrap gap-1.5">
                {(p2.skinTypes || ['All']).map((st) => (
                  <span
                    key={st}
                    className="px-2.5 py-1 rounded-full bg-slate-900 border border-slate-800 text-slate-200 text-[11px] font-medium"
                  >
                    {st}
                  </span>
                ))}
              </div>
            </div>
          </div>

          {/* ========================================================
              SPEC 3: DERMATOLOGIST EXPERT ADVICE SIDE-BY-SIDE
             ======================================================== */}
          <div className="rounded-2xl border border-slate-800/80 bg-[#090F24] p-4 space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold text-[#D4AF37] font-arabic">
              <Stethoscope className="w-4 h-4 text-[#D4AF37]" />
              <span>{language === 'ar' ? 'نصيحة طبيبة الجلدية وطريقة الاستخدام' : 'Dermatologist Usage Advice'}</span>
            </div>

            <div className="grid grid-cols-2 gap-4 text-xs font-arabic">
              <div className="space-y-2 p-3 rounded-xl bg-slate-950/60 border border-slate-800">
                <span className="inline-block px-2 py-0.5 rounded-full bg-[#D4AF37]/20 text-[#D4AF37] text-[10px] font-bold">
                  {language === 'ar' ? tip1.routineSlotAr : tip1.routineSlot}
                </span>
                <p className="text-[11px] text-slate-300 leading-relaxed">
                  {language === 'ar' ? tip1.howToApplyAr : tip1.howToApply}
                </p>
                <div className="pt-1.5 border-t border-slate-800/80 text-[10px] text-amber-300">
                  <span className="font-bold">{language === 'ar' ? 'تنبيه: ' : 'Caution: '}</span>
                  {language === 'ar' ? tip1.doNotMixWithAr : tip1.doNotMixWith}
                </div>
              </div>

              <div className="space-y-2 p-3 rounded-xl bg-slate-950/60 border border-slate-800">
                <span className="inline-block px-2 py-0.5 rounded-full bg-[#D4AF37]/20 text-[#D4AF37] text-[10px] font-bold">
                  {language === 'ar' ? tip2.routineSlotAr : tip2.routineSlot}
                </span>
                <p className="text-[11px] text-slate-300 leading-relaxed">
                  {language === 'ar' ? tip2.howToApplyAr : tip2.howToApply}
                </p>
                <div className="pt-1.5 border-t border-slate-800/80 text-[10px] text-amber-300">
                  <span className="font-bold">{language === 'ar' ? 'تنبيه: ' : 'Caution: '}</span>
                  {language === 'ar' ? tip2.doNotMixWithAr : tip2.doNotMixWith}
                </div>
              </div>
            </div>
          </div>

          {/* ========================================================
              SPEC 4: FORMULA ATTRIBUTES (RATING, VEGAN, SIZE)
             ======================================================== */}
          <div className="rounded-2xl border border-slate-800/80 bg-[#090F24] p-4 space-y-3">
            <div className="flex items-center gap-2 text-xs font-bold text-[#D4AF37] font-arabic">
              <ShieldCheck className="w-4 h-4 text-[#D4AF37]" />
              <span>{language === 'ar' ? 'المواصفات والتقييمات' : 'Ratings & Certifications'}</span>
            </div>

            <div className="grid grid-cols-2 gap-4 text-xs">
              <div className="space-y-1.5 text-slate-300">
                <div className="flex items-center gap-1.5 text-amber-400 font-mono font-bold">
                  <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                  <span>{p1.rating?.toFixed(1) || '4.8'}</span>
                  <span className="text-slate-500 text-[10px]">({p1.reviewsCount} reviews)</span>
                </div>
                <div className="text-[11px] text-slate-400">
                  Volume: <span className="text-white font-mono">{p1.size}</span>
                </div>
                <div className="flex items-center gap-2 text-[10px]">
                  {p1.isVegan && <span className="text-emerald-400 font-semibold">✓ Vegan</span>}
                  {p1.isCrueltyFree && <span className="text-emerald-400 font-semibold">✓ Cruelty-free</span>}
                </div>
              </div>

              <div className="space-y-1.5 text-slate-300">
                <div className="flex items-center gap-1.5 text-amber-400 font-mono font-bold">
                  <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
                  <span>{p2.rating?.toFixed(1) || '4.8'}</span>
                  <span className="text-slate-500 text-[10px]">({p2.reviewsCount} reviews)</span>
                </div>
                <div className="text-[11px] text-slate-400">
                  Volume: <span className="text-white font-mono">{p2.size}</span>
                </div>
                <div className="flex items-center gap-2 text-[10px]">
                  {p2.isVegan && <span className="text-emerald-400 font-semibold">✓ Vegan</span>}
                  {p2.isCrueltyFree && <span className="text-emerald-400 font-semibold">✓ Cruelty-free</span>}
                </div>
              </div>
            </div>
          </div>
        </div>

        {/* Modal Footer */}
        <div className="px-5 py-3 border-t border-slate-800 bg-slate-950/60 flex items-center justify-between">
          <span className="text-xs text-slate-400 font-arabic">
            {language === 'ar' ? 'ذوق - مقارنة ذكية وموثوقة' : 'Zawq Smart Side-by-Side Comparison'}
          </span>
          <button
            onClick={onClose}
            className="px-5 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-white font-bold text-xs transition-colors cursor-pointer"
          >
            {language === 'ar' ? 'إغلاق' : 'Close'}
          </button>
        </div>
      </div>
    </div>
  );
};
