import React, { useState } from 'react';
import { ArrowLeft, ArrowRight, Sparkles } from 'lucide-react';
import { HERO_BANNER_IMAGE } from '../data/products';

interface HeroBannerProps {
  onDiscoverClick: () => void;
  onExploreTaste?: () => void;
  language: 'en' | 'ar';
  theme?: 'dark' | 'light';
}

export const HeroBanner: React.FC<HeroBannerProps> = ({
  onDiscoverClick,
  onExploreTaste,
  language,
  theme = 'dark',
}) => {
  const isDark = theme === 'dark';
  const isAr = language === 'ar';
  const [imageFailed, setImageFailed] = useState(false);

  const DirectionalArrow = isAr ? ArrowLeft : ArrowRight;

  return (
    <section
      aria-label={isAr ? 'مقدمة ذوق' : 'Zawq Introduction'}
      className={`relative w-full rounded-2xl overflow-hidden border transition-colors duration-300 ${
        isDark
          ? 'bg-[#111936] border-[#1E2A4A] text-[#F5F5F0]'
          : 'bg-white border-[#E5DFD3] text-[#0A1128] shadow-[0_2px_16px_rgba(10,17,40,0.04)]'
      }`}
    >
      <div className="grid grid-cols-1 lg:grid-cols-12 items-stretch">
        {/* Editorial Copy Column */}
        <div className="lg:col-span-7 p-6 sm:p-10 lg:p-12 flex flex-col justify-center">
          <p
            className={`text-xs font-semibold tracking-wide mb-3 font-arabic ${
              isDark ? 'text-[#D4AF37]' : 'text-[#8C6D1F]'
            }`}
          >
            {isAr
              ? 'ذوق · دليلكِ الشخصي لاكتشاف الجمال'
              : 'Zawq · Personal Beauty Taste Intelligence'}
          </p>

          <h1
            className={`font-serif-brand font-bold tracking-tight leading-[1.18] text-balance mb-4 ${
              isAr
                ? 'font-arabic text-2xl sm:text-4xl lg:text-[2.6rem] leading-[1.3]'
                : 'text-3xl sm:text-4xl lg:text-[2.75rem]'
            } ${isDark ? 'text-[#F5F5F0]' : 'text-[#0A1128]'}`}
          >
            {isAr
              ? 'الجمال شخصي... وذوقكِ يستحق أن يعكسكِ.'
              : 'Beauty is personal. Your taste deserves to reflect you.'}
          </h1>

          <p
            className={`text-sm sm:text-base leading-relaxed max-w-xl mb-7 font-arabic ${
              isDark ? 'text-slate-300' : 'text-slate-600'
            }`}
          >
            {isAr
              ? 'اكتشفي المنتجات التي تشبه ذوقك، وافهمي اختياراتك، وابني مكتبتك الخاصة لتجارب الجمال.'
              : 'Discover beauty products that match your preferences, understand your choices, and build your personal beauty library.'}
          </p>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onExploreTaste || onDiscoverClick}
              className="inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl bg-[#D4AF37] hover:bg-[#E2BD52] text-[#0A1128] font-bold text-sm transition-colors active:scale-[0.98] cursor-pointer whitespace-nowrap shrink-0 font-arabic shadow-sm"
            >
              <span>{isAr ? 'اكتشفي ذوقك' : 'Discover Your Taste'}</span>
              <DirectionalArrow className="w-4 h-4" />
            </button>

            <button
              type="button"
              onClick={onDiscoverClick}
              className={`inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl border text-sm font-semibold transition-colors active:scale-[0.98] cursor-pointer whitespace-nowrap shrink-0 font-arabic ${
                isDark
                  ? 'border-[#D4AF37]/40 text-[#F5F5F0] hover:border-[#D4AF37] hover:bg-[#1C2541]'
                  : 'border-[#D8D0C2] text-[#0A1128] bg-[#F6F3ED]/60 hover:bg-[#F6F3ED] hover:border-[#8C6D1F]'
              }`}
            >
              <span>{isAr ? 'تصفحي المنتجات' : 'Explore Products'}</span>
            </button>
          </div>

          <div
            className={`mt-7 pt-4 border-t flex flex-wrap items-center gap-x-2.5 gap-y-1 text-xs font-arabic ${
              isDark
                ? 'border-slate-800/80 text-slate-400'
                : 'border-[#EAE4D8] text-slate-600'
            }`}
          >
            <span>{isAr ? 'عناية بالبشرة وعطور مختارة' : 'Skincare, fragrance & daily care'}</span>
            <span aria-hidden="true">·</span>
            <span>{isAr ? 'شفافية المكونات' : 'Ingredient transparency'}</span>
            <span aria-hidden="true">·</span>
            <span>{isAr ? 'مكتبة شخصية تحفظ اختياراتكِ' : 'Your personal beauty library'}</span>
          </div>
        </div>

        {/* Framed Editorial Media Column */}
        <div
          className={`lg:col-span-5 relative min-h-[220px] sm:min-h-[270px] lg:min-h-full overflow-hidden ${
            isDark ? 'bg-[#0A1128]' : 'bg-[#F6F3ED]'
          }`}
        >
          {!imageFailed ? (
            <>
              <img
                src={HERO_BANNER_IMAGE}
                alt={
                  isAr
                    ? 'مستحضرات عناية بالبشرة فاخرة على حجر طبيعي'
                    : 'Curated skincare bottles on natural stone surface'
                }
                onError={() => setImageFailed(true)}
                className="w-full h-full object-cover object-center lg:absolute lg:inset-0"
                referrerPolicy="no-referrer"
              />
              <div
                className={`absolute inset-0 pointer-events-none ${
                  isDark
                    ? 'bg-gradient-to-t from-[#111936]/75 via-transparent to-transparent lg:bg-gradient-to-l lg:from-transparent lg:via-transparent lg:to-[#111936]/30'
                    : 'bg-gradient-to-t from-black/20 via-transparent to-transparent'
                }`}
              />
            </>
          ) : (
            <div
              className={`w-full h-full flex flex-col items-center justify-center p-8 text-center ${
                isDark
                  ? 'bg-gradient-to-br from-[#1C2541] to-[#0A1128]'
                  : 'bg-gradient-to-br from-[#F6F3ED] to-[#EAE2D3]'
              }`}
            >
              <Sparkles className="w-8 h-8 text-[#D4AF37] mb-3" />
              <span className="font-serif-brand text-2xl font-bold tracking-tight">Zawq.</span>
              <span className="text-xs mt-1 opacity-75 font-arabic">
                {isAr ? 'اكتشاف شخصي للجمال' : 'Personal Beauty Discovery'}
              </span>
            </div>
          )}
        </div>
      </div>
    </section>
  );
};
