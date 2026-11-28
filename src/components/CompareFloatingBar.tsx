import React from 'react';
import { ArrowRightLeft, Sparkles, X } from 'lucide-react';
import { Product } from '../types';
import { sanitizeImageUrl } from '../services/catalogSanitizer';

interface CompareFloatingBarProps {
  selectedProducts: Product[];
  onOpenCompare: () => void;
  onClear: () => void;
  onRemoveProduct: (productId: string) => void;
  language?: 'en' | 'ar';
  isSocialTab?: boolean;
}

export const CompareFloatingBar: React.FC<CompareFloatingBarProps> = ({
  selectedProducts,
  onOpenCompare,
  onClear,
  onRemoveProduct,
  language = 'en',
  isSocialTab = false,
}) => {
  if (selectedProducts.length === 0) return null;

  const count = selectedProducts.length;
  const canCompare = count >= 2;

  return (
    <div
      className={`fixed left-1/2 -translate-x-1/2 z-40 w-[calc(100%-1.5rem)] max-w-lg animate-in slide-in-from-bottom-5 duration-300 ${
        isSocialTab ? 'bottom-[74px] md:bottom-4' : 'bottom-20 md:bottom-8'
      }`}
    >
      <div
        className={`rounded-2xl bg-[#070D1E]/95 border-2 border-[#D4AF37] shadow-[0_10px_35px_rgba(0,0,0,0.8)] backdrop-blur-xl flex items-center justify-between gap-1.5 sm:gap-2.5 ${
          isSocialTab ? 'p-2 sm:p-2.5' : 'p-2 sm:p-3'
        }`}
      >
        {/* Selected Thumbnails */}
        <div className="flex items-center gap-2 sm:gap-2.5 min-w-0 flex-1">
          <div className="flex items-center -space-x-2 shrink-0">
            {selectedProducts.map((p) => (
              <div
                key={p.id}
                className="relative w-8 h-8 sm:w-10 sm:h-10 rounded-xl bg-slate-900 border-2 border-[#D4AF37] overflow-hidden p-0.5 group shrink-0 flex items-center justify-center"
              >
                {sanitizeImageUrl(p.imageUrl) ? (
                  <img
                    src={sanitizeImageUrl(p.imageUrl)}
                    alt={p.name}
                    className="w-full h-full object-contain"
                    referrerPolicy="no-referrer"
                  />
                ) : (
                  <Sparkles className="w-4 h-4 text-[#D4AF37]/70" />
                )}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    onRemoveProduct(p.id);
                  }}
                  className="absolute -top-1 -end-1 w-4 h-4 rounded-full bg-rose-600 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity cursor-pointer"
                  title="Remove"
                >
                  <X className="w-2.5 h-2.5" />
                </button>
              </div>
            ))}

            {count < 3 && (
              <div className="w-8 h-8 sm:w-10 sm:h-10 rounded-xl border-2 border-dashed border-[#D4AF37]/50 bg-slate-900/50 flex items-center justify-center text-[#D4AF37] text-[11px] font-bold shrink-0">
                +1
              </div>
            )}
          </div>

          <div className="min-w-0">
            <span className="text-xs font-bold text-white block truncate font-arabic tabular-nums">
              {canCompare
                ? language === 'ar'
                  ? `جاهزة للمقارنة (${count}/3)`
                  : `Ready to Compare (${count}/3)`
                : language === 'ar'
                ? 'تم اختيار منتج (1/3)'
                : '1 of 3 Selected'}
            </span>
            <span className="text-[10px] text-slate-400 block truncate font-arabic">
              {canCompare
                ? language === 'ar'
                  ? count === 2
                    ? 'يمكنكِ المقارنة الآن أو إضافة منتج ثالث'
                    : 'اضغطي لعرض المقارنة الكاملة'
                  : count === 2
                  ? 'Compare now or add 1 more product'
                  : 'Click to view 3-way comparison'
                : language === 'ar'
                ? 'اختاري منتجاً ثانياً أو ثالثاً للمقارنة'
                : 'Select 1–2 more items to compare'}
            </span>
          </div>
        </div>

        {/* Action Button & Clear */}
        <div className="flex items-center gap-1.5 shrink-0">
          {canCompare ? (
            <button
              type="button"
              onClick={onOpenCompare}
              className="px-2.5 sm:px-3.5 py-1.5 sm:py-2 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#C79448] text-slate-950 font-bold text-xs flex items-center gap-1.5 shadow-lg shadow-[#D4AF37]/30 hover:brightness-105 active:scale-95 transition-all cursor-pointer font-arabic whitespace-nowrap"
            >
              <ArrowRightLeft className="w-3.5 h-3.5" />
              <span>{language === 'ar' ? 'قارني الآن' : `Compare (${count})`}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onOpenCompare}
              className="px-3 py-1.5 rounded-xl bg-slate-800 text-slate-300 hover:text-white text-xs font-bold border border-slate-700 cursor-pointer font-arabic"
            >
              {language === 'ar' ? 'معاينة' : 'Open'}
            </button>
          )}

          <button
            type="button"
            onClick={onClear}
            className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800/80 transition-colors cursor-pointer"
            title={language === 'ar' ? 'مسح' : 'Clear'}
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      </div>
    </div>
  );
};
