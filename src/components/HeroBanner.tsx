import React, { useState } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { HERO_BANNER_IMAGE } from '../data/products';

interface HeroBannerProps {
  onDiscoverClick: () => void;
  language: 'en' | 'ar';
}

const SLIDES = [
  {
    kicker: 'منصة اكتشاف الجمال في مصر',
    kickerEn: 'Curated Beauty Discovery',
    title: 'اكتشفي مستحضرات الجمال الأنسب لكِ',
    titleEn: 'Discover Beauty That Truly Suits You',
    subtitle: 'استكشفي المكونات الفعالة، قارني البدائل بوضوح، وابني مكتبتكِ الشخصية بثقة.',
    subtitleEn: 'Explore products, understand whether they suit your skin, and build your personal beauty library.',
    cta: 'استكشفي المنتجات',
    ctaEn: 'Explore Products',
    image: HERO_BANNER_IMAGE,
  },
  {
    kicker: 'لوحة التقييم ومكتبتكِ الخاصة',
    kickerEn: 'Your Personal Beauty Library',
    title: 'رتبي مفضلاتكِ بـ 4 درجات واضحة',
    titleEn: 'Organize & Rank Your Routine',
    subtitle: 'احفظي تجاربكِ الحقيقية وملاحظاتكِ وشاركي اختياراتكِ الموثوقة مع من تثقين بهم.',
    subtitleEn: 'Rate products into Favorite, Recommend, Maybe, or Skip and curate personal shelves.',
    cta: 'تصفحي المختارات',
    ctaEn: 'Browse Top Picks',
    image: HERO_BANNER_IMAGE,
  },
];

export const HeroBanner: React.FC<HeroBannerProps> = ({
  onDiscoverClick,
  language,
}) => {
  const [currentSlide, setCurrentSlide] = useState(0);

  const prevSlide = () => {
    setCurrentSlide((prev) => (prev === 0 ? SLIDES.length - 1 : prev - 1));
  };

  const nextSlide = () => {
    setCurrentSlide((prev) => (prev === SLIDES.length - 1 ? 0 : prev + 1));
  };

  const slide = SLIDES[currentSlide];

  return (
    <div className="relative w-full rounded-2xl overflow-hidden border border-[#1d273a] bg-[#0A1128]">
      <div className="relative h-56 sm:h-72 md:h-80 w-full">
        <img
          src={slide.image}
          alt={language === 'ar' ? slide.title : slide.titleEn}
          className="w-full h-full object-cover object-center brightness-[0.65] transition-all duration-700"
          referrerPolicy="no-referrer"
        />
        <div className="absolute inset-0 bg-gradient-to-t from-[#0A1128] via-[#0A1128]/55 to-transparent" />
        <div className="absolute inset-0 bg-gradient-to-r from-[#0A1128]/90 via-[#0A1128]/45 to-transparent" />

        <div className="absolute inset-0 flex flex-col justify-center px-6 sm:px-12 md:px-16 max-w-2xl">
          <span className="text-[11px] sm:text-xs font-semibold text-[#D4AF37] tracking-wider uppercase mb-2 font-arabic">
            {language === 'ar' ? slide.kicker : slide.kickerEn}
          </span>

          <h2 className="font-serif-brand text-2xl sm:text-4xl font-bold text-[#F5F5F0] tracking-tight leading-tight mb-2 font-arabic">
            {language === 'ar' ? slide.title : slide.titleEn}
          </h2>

          <p className="text-xs sm:text-base text-slate-200 font-normal mb-5 max-w-xl leading-relaxed font-arabic">
            {language === 'ar' ? slide.subtitle : slide.subtitleEn}
          </p>

          <div>
            <button
              onClick={onDiscoverClick}
              className="inline-flex items-center justify-center px-6 py-2.5 rounded-full bg-[#D4AF37] hover:bg-[#e2b56e] text-slate-950 font-bold text-xs sm:text-sm transition-colors active:scale-95 cursor-pointer font-arabic"
            >
              {language === 'ar' ? slide.cta : slide.ctaEn}
            </button>
          </div>
        </div>

        <button
          onClick={prevSlide}
          className="hidden sm:flex absolute left-3 top-1/2 -translate-y-1/2 p-2 rounded-full bg-slate-900/60 hover:bg-slate-900/90 text-slate-200 border border-slate-700/60 transition-colors cursor-pointer"
          aria-label="Previous slide"
        >
          <ChevronLeft className="w-4 h-4" />
        </button>
        <button
          onClick={nextSlide}
          className="hidden sm:flex absolute right-3 top-1/2 -translate-y-1/2 p-2 rounded-full bg-slate-900/60 hover:bg-slate-900/90 text-slate-200 border border-slate-700/60 transition-colors cursor-pointer"
          aria-label="Next slide"
        >
          <ChevronRight className="w-4 h-4" />
        </button>

        <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex items-center gap-1.5 z-10">
          {SLIDES.map((_, idx) => (
            <button
              key={idx}
              onClick={() => setCurrentSlide(idx)}
              className={`h-1.5 rounded-full transition-all cursor-pointer ${
                currentSlide === idx ? 'w-6 bg-[#D4AF37]' : 'w-1.5 bg-slate-500 hover:bg-slate-300'
              }`}
              aria-label={`Go to slide ${idx + 1}`}
            />
          ))}
        </div>
      </div>
    </div>
  );
};
