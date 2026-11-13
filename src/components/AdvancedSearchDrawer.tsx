import React from 'react';
import { SlidersHorizontal, X, RotateCcw, Check } from 'lucide-react';
import { FilterState, PriceRange, SkinType } from '../types';

interface AdvancedSearchDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  filters: FilterState;
  onUpdateFilters: (newFilters: FilterState) => void;
  onResetFilters: () => void;
  language: 'en' | 'ar';
  theme: 'dark' | 'light';
}

const CATEGORIES = [
  { id: 'all', labelEn: 'All Categories', labelAr: 'جميع التصنيفات' },
  { id: 'Skincare', labelEn: 'Skincare', labelAr: 'العناية بالبشرة' },
  { id: 'Makeup', labelEn: 'Makeup', labelAr: 'المكياج' },
  { id: 'Haircare', labelEn: 'Haircare', labelAr: 'العناية بالشعر' },
  { id: 'Fragrance', labelEn: 'Fragrance', labelAr: 'العطور' },
  { id: 'Bodycare', labelEn: 'Bodycare', labelAr: 'العناية بالجسم' },
  { id: 'Tools', labelEn: 'Tools', labelAr: 'الأدوات والأجهزة' },
];

const SKIN_TYPES: { id: SkinType; labelEn: string; labelAr: string }[] = [
  { id: 'All', labelEn: 'All Types', labelAr: 'جميع الأنواع' },
  { id: 'Oily', labelEn: 'Oily', labelAr: 'دهنية' },
  { id: 'Dry', labelEn: 'Dry', labelAr: 'جافة' },
  { id: 'Combination', labelEn: 'Combination', labelAr: 'مختلطة' },
  { id: 'Sensitive', labelEn: 'Sensitive', labelAr: 'حساسة' },
  { id: 'Normal', labelEn: 'Normal', labelAr: 'عادية' },
];

const BRANDS = [
  'All',
  'The Ordinary',
  'La Roche-Posay',
  'SkinCeuticals',
  'Beauty of Joseon',
  'COSRX',
  'CeraVe',
  'Bioderma',
  'L\'Oréal Paris',
];

const PRICE_RANGES: { id: PriceRange; labelEn: string; labelAr: string }[] = [
  { id: 'all', labelEn: 'Any Price', labelAr: 'أي سعر' },
  { id: 'under-200', labelEn: 'Under 200 EGP', labelAr: 'أقل من 200 ج.م' },
  { id: '200-500', labelEn: '200 – 500 EGP', labelAr: '200 إلى 500 ج.م' },
  { id: '500-1000', labelEn: '500 – 1000 EGP', labelAr: '500 إلى 1000 ج.م' },
  { id: '1000-2000', labelEn: '1000 – 2000 EGP', labelAr: '1000 إلى 2000 ج.م' },
];

export const AdvancedSearchDrawer: React.FC<AdvancedSearchDrawerProps> = ({
  isOpen,
  onClose,
  filters,
  onUpdateFilters,
  onResetFilters,
  language,
  theme,
}) => {
  const isDark = theme === 'dark';
  if (!isOpen) return null;

  // Compute how many non-default filters are active
  const activeFiltersCount = [
    filters.category !== 'all',
    filters.skinType !== 'All',
    filters.brand !== 'all',
    filters.priceRange !== 'all',
  ].filter(Boolean).length;

  return (
    <div
      className={`w-full border-b shadow-xl transition-all animate-in slide-in-from-top-4 duration-200 ${
        isDark ? 'bg-[#10192d] border-[#1f2b45]' : 'bg-white border-[#E5E5DF]'
      }`}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {/* Header */}
        <div className={`flex items-center justify-between pb-4 border-b mb-6 ${isDark ? 'border-slate-800' : 'border-[#E5E5DF]'}`}>
          <div className="flex items-center gap-3">
            <SlidersHorizontal className="w-5 h-5 text-[#D4AF37]" />
            <h3 className="text-base font-bold tracking-wide font-arabic">
              {language === 'ar' ? 'فلاتر الاستكشاف المتقدمة' : 'Advanced Discovery Filters'}
            </h3>
            {activeFiltersCount > 0 && (
              <span className="text-xs px-2.5 py-0.5 rounded-full bg-[#D4AF37] text-slate-950 font-bold font-mono">
                {activeFiltersCount} {language === 'ar' ? 'مفعل' : 'Active'}
              </span>
            )}
          </div>
          <button
            onClick={onClose}
            className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
              isDark
                ? 'text-slate-400 hover:text-white hover:bg-slate-800'
                : 'text-slate-500 hover:text-slate-950 hover:bg-slate-100'
            }`}
            aria-label="Close advanced search"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 4 Filter Grids with Progressive Disclosure */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 mb-6">
          {/* Category */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2.5 font-arabic">
              {language === 'ar' ? 'التصنيف' : 'Category'}
            </label>
            <div className="flex flex-wrap gap-1.5">
              {CATEGORIES.map((cat) => {
                const isSelected = filters.category === cat.id;
                return (
                  <button
                    key={cat.id}
                    onClick={() =>
                      onUpdateFilters({
                        ...filters,
                        category: cat.id,
                      })
                    }
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all cursor-pointer font-arabic ${
                      isSelected
                        ? 'bg-[#D4AF37] text-slate-950 font-bold shadow-xs'
                        : isDark
                        ? 'bg-[#1C2541] text-slate-300 hover:text-white border border-slate-700/80'
                        : 'bg-[#F5F5F0] text-slate-700 hover:text-[#0A1128] border border-[#E5E5DF]'
                    }`}
                  >
                    {language === 'ar' ? cat.labelAr : cat.labelEn}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Skin Type */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2.5 font-arabic">
              {language === 'ar' ? 'نوع البشرة' : 'Skin Type'}
            </label>
            <div className="flex flex-wrap gap-1.5">
              {SKIN_TYPES.map((st) => {
                const isSelected = filters.skinType === st.id;
                return (
                  <button
                    key={st.id}
                    onClick={() =>
                      onUpdateFilters({
                        ...filters,
                        skinType: st.id,
                      })
                    }
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all cursor-pointer font-arabic ${
                      isSelected
                        ? 'bg-[#D4AF37] text-slate-950 font-bold shadow-xs'
                        : isDark
                        ? 'bg-[#1C2541] text-slate-300 hover:text-white border border-slate-700/80'
                        : 'bg-[#F5F5F0] text-slate-700 hover:text-[#0A1128] border border-[#E5E5DF]'
                    }`}
                  >
                    {language === 'ar' ? st.labelAr : st.labelEn}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Brand */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2.5 font-arabic">
              {language === 'ar' ? 'الماركة' : 'Brand'}
            </label>
            <div className="flex flex-wrap gap-1.5">
              {BRANDS.map((br) => {
                const isSelected =
                  br === 'All' ? filters.brand === 'all' : filters.brand === br;
                return (
                  <button
                    key={br}
                    onClick={() =>
                      onUpdateFilters({
                        ...filters,
                        brand: br === 'All' ? 'all' : br,
                      })
                    }
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-[#D4AF37] text-slate-950 font-bold shadow-xs'
                        : isDark
                        ? 'bg-[#1C2541] text-slate-300 hover:text-white border border-slate-700/80'
                        : 'bg-[#F5F5F0] text-slate-700 hover:text-[#0A1128] border border-[#E5E5DF]'
                    }`}
                  >
                    {br}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Price Range */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2.5 font-arabic">
              {language === 'ar' ? 'نطاق السعر' : 'Price Tier'}
            </label>
            <div className="flex flex-wrap gap-1.5">
              {PRICE_RANGES.map((pr) => {
                const isSelected = filters.priceRange === pr.id;
                return (
                  <button
                    key={pr.id}
                    onClick={() =>
                      onUpdateFilters({
                        ...filters,
                        priceRange: pr.id,
                      })
                    }
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all cursor-pointer font-arabic ${
                      isSelected
                        ? 'bg-[#D4AF37] text-slate-950 font-bold shadow-xs'
                        : isDark
                        ? 'bg-[#1C2541] text-slate-300 hover:text-white border border-slate-700/80'
                        : 'bg-[#F5F5F0] text-slate-700 hover:text-[#0A1128] border border-[#E5E5DF]'
                    }`}
                  >
                    {language === 'ar' ? pr.labelAr : pr.labelEn}
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className={`flex items-center justify-between pt-4 border-t ${isDark ? 'border-slate-800' : 'border-[#E5E5DF]'}`}>
          <button
            onClick={onResetFilters}
            className="flex items-center gap-1.5 text-xs text-slate-400 hover:text-[#D4AF37] transition-colors cursor-pointer font-arabic"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{language === 'ar' ? 'إعادة ضبط كافة الفلاتر' : 'Reset All Filters'}</span>
          </button>

          <button
            onClick={onClose}
            className="px-6 py-2.5 rounded-full bg-[#D4AF37] hover:bg-[#E6C587] text-slate-950 font-bold text-xs shadow-md transition-all cursor-pointer font-arabic"
          >
            {language === 'ar' ? 'عرض النتائج' : 'View Results'}
          </button>
        </div>
      </div>
    </div>
  );
};
