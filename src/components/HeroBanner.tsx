import React, { useState } from 'react';
import { ChevronLeft, ChevronRight, Sparkles } from 'lucide-react';
import { HERO_BANNER_IMAGE } from '../data/products';

interface HeroBannerProps {
  onDiscoverClick: () => void;
  language: 'en' | 'ar';
}

const SLIDES = [
  {
    kicker: 'ترند التيك توك هذا الأسبوع',
    kickerEn: 'TikTok Trend This Week',
    title: 'أفضل 10 سيرومات',
    titleEn: 'Top 10 Serums',
    subtitle: 'للبشرة المتوهجة',
    subtitleEn: 'For Radiant Glass Skin',
    cta: 'اكتشفي الآن',
    ctaEn: 'Discover Now',
    image: HERO_BANNER_IMAGE,
  },
  {
    kicker: 'اختيارات أطباء الجلد',
    kickerEn: 'Dermatologist Picks',
    title: 'ترميم حاجز البشرة',
    titleEn: 'Skin Barrier Repair',
    subtitle: 'أقوى تركيبات السيراميد والنياسيناميد',
    subtitleEn: 'Ceramides & Soothing Niacinamide',
    cta: 'استكشفي المجموعات',
    ctaEn: 'Explore Collection',
    image: HERO_BANNER_IMAGE,
  },
  {
    kicker: 'نظام التقييم الذكي',
    kickerEn: 'Interactive Rank Board',
    title: 'رتبي روتينكِ بـ 4 درجات',
    titleEn: 'Rank Your Routine in 4 Tiers',
    subtitle: 'مفضل، أوصي به، ممكن، أو تخطي',
    subtitleEn: 'Favorite, Recommend, Maybe, or Skip',
    cta: 'ابدئي التقييم',
    ctaEn: 'Start Ranking',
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
    <div className="relative w-full rounded-2xl overflow-hidden border border-[#1d273a] shadow-2xl bg-[#0d1424]">
      {/* Background Image with Measured Contrast Scrim */}
      <div className="relative h-64 sm:h-80 md:h-96 w-full">
        <img
          src={slide.image}
          alt={slide.title}
          className="w-full h-full object-cover object-center filter brightness-[0.68] contrast-[1.08] transition-all duration-700"
          referrerPolicy="no-referrer"
        />
        {/* Gradients */}
        <div className="absolute inset-0 bg-gradient-to-t from-[#0a101d] via-[#0a101d]/60 to-transparent" />
        <div className="absolute inset-0 bg-gradient-to-r from-[#0a101d]/90 via-[#0a101d]/40 to-transparent" />

        {/* Text Content Overlay */}
        <div className="absolute inset-0 flex flex-col justify-center px-6 sm:px-12 md:px-16 max-w-2xl">
          <div className="flex items-center gap-2 mb-2">
            <Sparkles className="w-4 h-4 text-[#d4a359]" />
            <span className="text-xs sm:text-sm font-medium text-[#d4a359] tracking-wide font-arabic">
              {language === 'ar' ? slide.kicker : slide.kickerEn}
            </span>
          </div>

          <h2 className="font-serif-brand text-3xl sm:text-4xl md:text-5xl font-bold text-slate-100 tracking-tight leading-tight mb-1 font-arabic">
            {language === 'ar' ? slide.title : slide.titleEn}
          </h2>

          <p className="text-base sm:text-lg text-slate-300 font-normal mb-6 font-arabic">
            {language === 'ar' ? slide.subtitle : slide.subtitleEn}
          </p>

          <div>
            <button
              onClick={onDiscoverClick}
              className="inline-flex items-center justify-center px-6 py-2.5 rounded-full bg-[#d4a359] hover:bg-[#e2b56e] text-slate-950 font-semibold text-sm transition-transform active:scale-95 shadow-lg shadow-[#d4a359]/20 cursor-pointer font-arabic"
            >
              {language === 'ar' ? slide.cta : slide.ctaEn}
            </button>
          </div>
        </div>

        {/* Carousel Navigation Arrows */}
        <button
          onClick={prevSlide}
          className="absolute left-3 top-1/2 -translate-y-1/2 p-2 rounded-full bg-slate-900/60 hover:bg-slate-900/90 text-slate-200 border border-slate-700/60 transition-all backdrop-blur-sm cursor-pointer"
          aria-label="Previous slide"
        >
          <ChevronLeft className="w-5 h-5" />
        </button>
        <button
          onClick={nextSlide}
          className="absolute right-3 top-1/2 -translate-y-1/2 p-2 rounded-full bg-slate-900/60 hover:bg-slate-900/90 text-slate-200 border border-slate-700/60 transition-all backdrop-blur-sm cursor-pointer"
          aria-label="Next slide"
        >
          <ChevronRight className="w-5 h-5" />
        </button>

        {/* Slide Indicator Dots */}
        <div className="absolute bottom-4 left-1/2 -translate-x-1/2 flex items-center gap-1.5 z-10">
          {SLIDES.map((_, idx) => (
            <button
              key={idx}
              onClick={() => setCurrentSlide(idx)}
              className={`h-1.5 rounded-full transition-all cursor-pointer ${
                currentSlide === idx
                  ? 'w-6 bg-[#d4a359]'
                  : 'w-1.5 bg-slate-600 hover:bg-slate-400'
              }`}
              aria-label={`Go to slide ${idx + 1}`}
            />
          ))}
        </div>
      </div>
    </div>
  );
};
