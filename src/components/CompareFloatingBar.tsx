import React from 'react';
import { ArrowRightLeft, X, Sparkles } from 'lucide-react';
import { Product } from '../types';

interface CompareFloatingBarProps {
  selectedProducts: Product[];
  onOpenCompare: () => void;
  onClear: () => void;
  onRemoveProduct: (productId: string) => void;
  language?: 'en' | 'ar';
}

export const CompareFloatingBar: React.FC<CompareFloatingBarProps> = ({
  selectedProducts,
  onOpenCompare,
  onClear,
  onRemoveProduct,
  language = 'en',
}) => {
  if (selectedProducts.length === 0) return null;

  return (
    <div className="fixed bottom-20 md:bottom-8 left-1/2 -translate-x-1/2 z-40 w-11/12 max-w-md animate-in slide-in-from-bottom-5 duration-300">
      <div className="rounded-2xl bg-[#070D1E]/95 border-2 border-[#D4AF37] shadow-[0_10px_35px_rgba(0,0,0,0.8)] backdrop-blur-xl p-2.5 sm:p-3 flex items-center justify-between gap-2.5">
        {/* Selected Thumbnails */}
        <div className="flex items-center gap-2 min-w-0">
          <div className="flex items-center -space-x-2">
            {selectedProducts.map((p, idx) => (
              <div
                key={p.id}
                className="relative w-10 h-10 rounded-xl bg-slate-900 border-2 border-[#D4AF37] overflow-hidden p-0.5 group shrink-0"
              >
                <img
                  src={p.imageUrl}
                  alt={p.name}
                  className="w-full h-full object-contain"
                  referrerPolicy="no-referrer"
                />
                <button
                  onClick={(e) => {
                    e.stopPropagation();
                    onRemoveProduct(p.id);
                  }}
                  className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-rose-600 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity"
                  title="Remove"
                >
                  <X className="w-2.5 h-2.5" />
                </button>
              </div>
            ))}

            {selectedProducts.length === 1 && (
              <div className="w-10 h-10 rounded-xl border-2 border-dashed border-[#D4AF37]/50 bg-slate-900/50 flex items-center justify-center text-[#D4AF37] text-xs font-bold shrink-0">
                +1
              </div>
            )}
          </div>

          <div className="min-w-0">
            <span className="text-xs font-bold text-white block truncate font-arabic">
              {selectedProducts.length === 1
                ? language === 'ar'
                  ? 'اخترتي منتجاً (١/٢)'
                  : '1 of 2 Selected'
                : language === 'ar'
                ? 'جاهزة للمقارنة! (٢/٢)'
                : 'Ready to Compare!'}
            </span>
            <span className="text-[10px] text-slate-400 block truncate font-arabic">
              {selectedProducts.length === 1
                ? language === 'ar'
                  ? 'اضغطي "مقارنة" على منتج ثانٍ'
                  : 'Select 1 more from feed or library'
                : language === 'ar'
                ? 'اضغطي لعرض المواصفات جنباً إلى جنب'
                : 'Click to view side-by-side specs'}
            </span>
          </div>
        </div>

        {/* Action Button & Clear */}
        <div className="flex items-center gap-1.5 shrink-0">
          {selectedProducts.length === 2 ? (
            <button
              onClick={onOpenCompare}
              className="px-3.5 py-2 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#C79448] text-slate-950 font-bold text-xs flex items-center gap-1.5 shadow-lg shadow-[#D4AF37]/30 hover:brightness-105 active:scale-95 transition-all cursor-pointer font-arabic"
            >
              <ArrowRightLeft className="w-3.5 h-3.5" />
              <span>{language === 'ar' ? 'قارني الآن' : 'Compare'}</span>
            </button>
          ) : (
            <button
              onClick={onOpenCompare}
              className="px-3 py-1.5 rounded-xl bg-slate-800 text-slate-300 hover:text-white text-xs font-bold border border-slate-700 cursor-pointer font-arabic"
            >
              {language === 'ar' ? 'عرض الحالي' : 'View (1/2)'}
            </button>
          )}

          <button
            onClick={onClear}
            className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800/80 transition-colors"
            title={language === 'ar' ? 'إلغاء' : 'Clear'}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
