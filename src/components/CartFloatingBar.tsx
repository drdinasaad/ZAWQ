import React from 'react';
import { ShoppingBag } from 'lucide-react';

interface CartFloatingBarProps {
  totalUnits: number;
  subtotalEgp: number;
  hasIneligibleItems?: boolean;
  onOpenCart: () => void;
  language?: 'en' | 'ar';
  hasCompareBar?: boolean;
  isSocialTab?: boolean;
}

export const CartFloatingBar: React.FC<CartFloatingBarProps> = ({
  totalUnits,
  subtotalEgp,
  hasIneligibleItems = false,
  onOpenCart,
  language = 'ar',
  hasCompareBar = false,
  isSocialTab = false,
}) => {
  if (totalUnits <= 0) return null;

  const bottomPosition = hasCompareBar
    ? isSocialTab
      ? 'bottom-[142px] md:bottom-24'
      : 'bottom-[148px] md:bottom-24'
    : isSocialTab
    ? 'bottom-[74px] md:bottom-6'
    : 'bottom-20 md:bottom-8';

  return (
    <div
      className={`fixed end-3 sm:end-6 z-40 max-w-[calc(100vw-1.5rem)] animate-in slide-in-from-bottom-4 duration-300 ${bottomPosition}`}
    >
      <button
        type="button"
        onClick={onOpenCart}
        data-testid="cod-cart-floating-button"
        className="w-full sm:w-auto flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-2xl bg-[#070D1E]/95 text-[#F5F5F0] border-2 border-[#D4AF37] shadow-[0_10px_30px_rgba(0,0,0,0.65)] backdrop-blur-xl hover:brightness-110 active:scale-[0.99] transition-all cursor-pointer font-arabic"
      >
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="relative w-9 h-9 rounded-xl bg-[#D4AF37] text-slate-950 flex items-center justify-center shrink-0">
            <ShoppingBag className="w-4 h-4" />
            <span className="absolute -top-1.5 -end-1.5 min-w-[18px] h-[18px] px-1 rounded-full bg-emerald-500 text-white text-[10px] font-bold font-mono flex items-center justify-center">
              {totalUnits}
            </span>
          </div>
          <div className="min-w-0 text-start">
            <span className="text-xs font-bold block truncate">
              {language === 'ar' ? 'حقيبة الطلب (دفع عند الاستلام)' : 'COD Shopping Bag'}
            </span>
            <span className="text-[11px] font-mono text-[#D4AF37] block truncate tabular-nums">
              {hasIneligibleItems
                ? language === 'ar'
                  ? 'مراجعة المنتجات مطلوبة'
                  : 'Review items required'
                : `${subtotalEgp} EGP`}
            </span>
          </div>
        </div>

        <span className="px-2.5 py-1 rounded-xl bg-[#D4AF37] text-slate-950 text-[11px] font-bold shrink-0 whitespace-nowrap">
          {language === 'ar' ? 'إتمام الطلب' : 'Checkout'}
        </span>
      </button>
    </div>
  );
};
