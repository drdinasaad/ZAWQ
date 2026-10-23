import React from 'react';
import { SlidersHorizontal, X, RotateCcw } from 'lucide-react';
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

const CATEGORIES = ['All Categories', 'Skincare', 'Makeup', 'Haircare', 'Fragrance', 'Bodycare', 'Tools'];
const SKIN_TYPES: SkinType[] = ['All', 'Oily', 'Dry', 'Combination', 'Sensitive', 'Normal'];
const BRANDS = ['All', 'The Ordinary', 'La Roche-Posay', 'SkinCeuticals', 'Beauty of Joseon', 'COSRX', 'CeraVe', 'Bioderma', 'L\'Oréal Paris'];
const PRICE_RANGES: { id: PriceRange; label: string }[] = [
  { id: 'all', label: 'Any Price' },
  { id: 'under-200', label: 'Under 200 EGP' },
  { id: '200-500', label: '200 – 500 EGP' },
  { id: '500-1000', label: '500 – 1000 EGP' },
  { id: '1000-2000', label: '1000 – 2000 EGP' },
  { id: 'above-2000', label: 'Above 2000 EGP' },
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

  return (
    <div
      className={`w-full border-b shadow-xl transition-all animate-in slide-in-from-top-4 duration-200 ${
        isDark ? 'bg-[#10192d] border-[#1f2b45]' : 'bg-white border-[#E5E5DF]'
      }`}
    >
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6">
        {/* Header */}
        <div className={`flex items-center justify-between pb-4 border-b mb-6 ${isDark ? 'border-slate-800' : 'border-[#E5E5DF]'}`}>
          <div className="flex items-center gap-2.5">
            <SlidersHorizontal className="w-5 h-5 text-[#D4AF37]" />
            <h3 className="text-base font-bold tracking-wide">
              {language === 'ar' ? 'البحث المتقدم والتصنيفات' : 'Advanced Search'}
            </h3>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 transition-colors cursor-pointer"
            aria-label="Close advanced search"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* 4 Filter Grids */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-6 mb-6">
          {/* Category */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2.5">
              {language === 'ar' ? 'التصنيف' : 'Category'}
            </label>
            <div className="flex flex-wrap gap-1.5">
              {CATEGORIES.map((cat) => {
                const isSelected =
                  cat === 'All Categories'
                    ? filters.category === 'all'
                    : filters.category === cat;
                return (
                  <button
                    key={cat}
                    onClick={() =>
                      onUpdateFilters({
                        ...filters,
                        category: cat === 'All Categories' ? 'all' : cat,
                      })
                    }
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-[#D4AF37] text-slate-950 font-bold shadow-sm'
                        : isDark
                        ? 'bg-[#1C2541] text-slate-300 hover:text-white border border-slate-700/80'
                        : 'bg-[#F5F5F0] text-slate-700 hover:text-[#0A1128] border border-[#E5E5DF]'
                    }`}
                  >
                    {cat}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Skin Type */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2.5">
              {language === 'ar' ? 'نوع البشرة' : 'Skin Type'}
            </label>
            <div className="flex flex-wrap gap-1.5">
              {SKIN_TYPES.map((st) => {
                const isSelected = filters.skinType === st;
                return (
                  <button
                    key={st}
                    onClick={() =>
                      onUpdateFilters({
                        ...filters,
                        skinType: st,
                      })
                    }
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-[#D4AF37] text-slate-950 font-bold shadow-sm'
                        : isDark
                        ? 'bg-[#1C2541] text-slate-300 hover:text-white border border-slate-700/80'
                        : 'bg-[#F5F5F0] text-slate-700 hover:text-[#0A1128] border border-[#E5E5DF]'
                    }`}
                  >
                    {st}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Brand */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2.5">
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
                        ? 'bg-[#D4AF37] text-slate-950 font-bold shadow-sm'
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

          {/* Price */}
          <div>
            <label className="block text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2.5">
              {language === 'ar' ? 'السعر' : 'Price'}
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
                    className={`px-3 py-1.5 rounded-lg text-xs font-medium transition-all cursor-pointer font-mono tabular-nums ${
                      isSelected
                        ? 'bg-[#D4AF37] text-slate-950 font-bold shadow-sm'
                        : isDark
                        ? 'bg-[#1C2541] text-slate-300 hover:text-white border border-slate-700/80'
                        : 'bg-[#F5F5F0] text-slate-700 hover:text-[#0A1128] border border-[#E5E5DF]'
                    }`}
                  >
                    {pr.label}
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
            className="flex items-center gap-1.5 text-xs text-slate-400 hover:text-slate-600 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>{language === 'ar' ? 'إعادة تعيين الفلاتر' : 'Reset All'}</span>
          </button>

          <button
            onClick={onClose}
            className="px-6 py-2.5 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#C79448] text-slate-950 font-bold text-xs uppercase tracking-wider shadow-md hover:brightness-105 active:scale-98 transition-all cursor-pointer font-arabic"
          >
            {language === 'ar' ? 'تطبيق الفلاتر' : 'Apply Filters'}
          </button>
        </div>
      </div>
    </div>
  );
};
