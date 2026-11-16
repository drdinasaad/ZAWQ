import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  X,
  Check,
  ChevronRight,
  ChevronLeft,
  ArrowRight,
  ArrowLeft,
  RotateCcw,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import { Product, ProductStatus } from '../types';
import { TasteDNAProfile, synthesizeDNAInsights } from '../services/tasteDnaService';

export type BeautyDNAStep = 1 | 2 | 3 | 4 | 5;

export interface SkinScentDNAJourneyProps {
  isOpen: boolean;
  initialStep?: BeautyDNAStep;
  onClose: () => void;
  profile: TasteDNAProfile;
  products: Product[];
  userRanks?: Record<string, ProductStatus>;
  onAutoSaveProfile: (updated: TasteDNAProfile) => void;
  onCompleteProfile: (updated: TasteDNAProfile) => void;
  onSkipJourney?: (updated: TasteDNAProfile) => void;
  onResetProfile?: () => void;
  onExploreMatches?: (path: 'matches' | 'budget') => void;
  language: 'en' | 'ar';
  theme: 'dark' | 'light';
}

const STEP_META: { step: BeautyDNAStep; labelEn: string; labelAr: string }[] = [
  { step: 1, labelEn: 'Introduction', labelAr: 'المقدمة' },
  { step: 2, labelEn: 'Personal Profile', labelAr: 'الملف الشخصي' },
  { step: 3, labelEn: 'Preferences', labelAr: 'التفضيلات' },
  { step: 4, labelEn: 'Budget', labelAr: 'الميزانية' },
  { step: 5, labelEn: 'Results', labelAr: 'النتائج' },
];

const INTEREST_OPTIONS = [
  { id: 'Skincare', labelEn: 'Skincare', labelAr: 'العناية بالبشرة', descEn: 'Cleansers, serums & barriers', descAr: 'غسول، سيروم ودعم الحاجز' },
  { id: 'Fragrance', labelEn: 'Fragrance', labelAr: 'العطور', descEn: 'Signature scents & mists', descAr: 'عطور مميزة ونوتات عطرية' },
  { id: 'Haircare', labelEn: 'Haircare', labelAr: 'العناية بالشعر', descEn: 'Scalp & strand nourishment', descAr: 'تغذية الشعر وفروة الرأس' },
  { id: 'Makeup', labelEn: 'Makeup', labelAr: 'المكياج', descEn: 'Skin-friendly complexion', descAr: 'إطلالات لطيفة على البشرة' },
  { id: 'Body', labelEn: 'Body Care', labelAr: 'العناية بالجسم', descEn: 'Lotions, scrubs & oils', descAr: 'ترطيب وتنعيم الجسم' },
];

const SKIN_TYPE_OPTIONS: { id: TasteDNAProfile['skinType']; labelEn: string; labelAr: string; noteEn: string; noteAr: string }[] = [
  { id: 'Oily', labelEn: 'Oily', labelAr: 'دهنية', noteEn: 'Prone to shine & visible pores', noteAr: 'تميل للمعان والمسام الواسعة' },
  { id: 'Dry', labelEn: 'Dry', labelAr: 'جافة', noteEn: 'Needs rich, lasting moisture', noteAr: 'تحتاج ترطيباً غنياً ومستمراً' },
  { id: 'Combination', labelEn: 'Combination', labelAr: 'مختلطة', noteEn: 'Balanced cheeks, oilier T-zone', noteAr: 'جافة بالخدود ودهنية بمنطقة الـ T' },
  { id: 'Sensitive', labelEn: 'Sensitive', labelAr: 'حساسة', noteEn: 'Reacts easily to harsh actives', noteAr: 'تتأثر سريعاً بالمكونات القوية' },
  { id: 'Normal', labelEn: 'Normal', labelAr: 'عادية', noteEn: 'Generally balanced & resilient', noteAr: 'متوازنة في أغلب الأوقات' },
  { id: 'All', labelEn: 'Skip / Not sure', labelAr: 'تخطي / غير محدد', noteEn: 'Keep matches broad for now', noteAr: 'إبقاء الترشيحات مرنة حالياً' },
];

const SKINCARE_PRIORITY_OPTIONS = [
  { id: 'hydration', labelEn: 'Hydration & Glow', labelAr: 'الترطيب والنضارة' },
  { id: 'barrier_repair', labelEn: 'Barrier Repair', labelAr: 'إصلاح الحاجز الواقي' },
  { id: 'acne', labelEn: 'Blemishes & Pores', labelAr: 'الحبوب والمسام' },
  { id: 'pigmentation', labelEn: 'Dark Spots & Tone', labelAr: 'التصبغات وتوحيد اللون' },
  { id: 'oil_control', labelEn: 'Oil Balance', labelAr: 'توازن الدهون واللمعان' },
  { id: 'sun_protection', labelEn: 'Daily Sun Protection', labelAr: 'الحماية اليومية من الشمس' },
];

const TEXTURE_OPTIONS = [
  { id: 'gel_water', labelEn: 'Water / Gel', labelAr: 'جل مائي خفيف' },
  { id: 'lightweight_serum', labelEn: 'Lightweight Serum', labelAr: 'سيروم سريع الامتصاص' },
  { id: 'rich_cream', labelEn: 'Rich Cream / Balm', labelAr: 'كريم غني / بلسم' },
  { id: 'mist_spray', labelEn: 'Perfume / Mist', labelAr: 'عطر / رذاذ خفيف' },
];

const FRAGRANCE_OPTIONS = [
  { id: 'floral', labelEn: 'Floral', labelAr: 'زهري ناعم' },
  { id: 'oud_woody', labelEn: 'Woody & Oud', labelAr: 'خشبي وعود' },
  { id: 'fresh_citrus', labelEn: 'Fresh Citrus', labelAr: 'حمضيات منعشة' },
  { id: 'gourmand_vanilla', labelEn: 'Vanilla & Gourmand', labelAr: 'فانيليا ودافئة' },
  { id: 'musky_amber', labelEn: 'Musk & Amber', labelAr: 'مسك وعنبر' },
  { id: 'fragrance_free', labelEn: 'Prefer Fragrance-Free Skincare', labelAr: 'عناية خالية من العطور' },
];

const AVOID_OPTIONS = [
  { id: 'Fragrance', labelEn: 'Added Fragrance / Parfum', labelAr: 'العطور المضافة' },
  { id: 'Alcohol', labelEn: 'Drying Alcohol', labelAr: 'الكحول المجفف' },
  { id: 'Essential Oil', labelEn: 'Essential Oils', labelAr: 'الزيوت العطرية' },
  { id: 'Retinol', labelEn: 'Strong Retinoids', labelAr: 'الريتينويد القوي' },
  { id: 'Glycolic', labelEn: 'Strong AHAs', labelAr: 'أحماض التقشير القوية' },
  { id: 'Sulfate', labelEn: 'Sulfates', labelAr: 'السلفات' },
];

const BUDGET_OPTIONS: {
  value: number | null;
  titleEn: string;
  titleAr: string;
  descEn: string;
  descAr: string;
}[] = [
  {
    value: null,
    titleEn: 'Flexible / No cap',
    titleAr: 'مرنة / بدون حد أقصى',
    descEn: 'View all curated options across everyday and luxury tiers',
    descAr: 'عرض جميع الترشيحات عبر الفئات اليومية والفاخرة',
  },
  {
    value: 400,
    titleEn: 'Up to 400 EGP',
    titleAr: 'حتى 400 ج.م',
    descEn: 'Essential daily cleansers, moisturizers & targeted care',
    descAr: 'أساسيات العناية اليومية الاقتصادية والموثوقة',
  },
  {
    value: 750,
    titleEn: 'Up to 750 EGP',
    titleAr: 'حتى 750 ج.م',
    descEn: 'Balanced mid-tier serums, sunscreens & hair treatments',
    descAr: 'خيارات متوازنة من السيروم، واقي الشمس وعلاجات الشعر',
  },
  {
    value: 1200,
    titleEn: 'Up to 1,200 EGP',
    titleAr: 'حتى 1,200 ج.م',
    descEn: 'Dermocosmetic treatments & signature fragrances',
    descAr: 'علاجات طبية متخصصة وعطور مميزة',
  },
  {
    value: 2500,
    titleEn: 'Up to 2,500 EGP',
    titleAr: 'حتى 2,500 ج.م',
    descEn: 'Prestige formulations & fine fragrance houses',
    descAr: 'تركيبات فاخرة ودور عطور راقية',
  },
];

function findOptionLabel(
  list: { id: string; labelEn: string; labelAr: string }[],
  id: string,
  language: 'en' | 'ar'
): string {
  const found = list.find((item) => item.id === id);
  if (found) return language === 'ar' ? found.labelAr : found.labelEn;
  return id.replace(/_/g, ' ');
}

export const SkinScentDNAJourney: React.FC<SkinScentDNAJourneyProps> = ({
  isOpen,
  initialStep = 1,
  onClose,
  profile,
  products,
  userRanks = {},
  onAutoSaveProfile,
  onCompleteProfile,
  onSkipJourney,
  onResetProfile,
  onExploreMatches,
  language,
  theme,
}) => {
  const isDark = theme === 'dark';
  const isAr = language === 'ar';

  const [step, setStep] = useState<BeautyDNAStep>(initialStep);
  const [draft, setDraft] = useState<TasteDNAProfile>(profile);
  const [hasUnsavedTouch, setHasUnsavedTouch] = useState(false);
  const [confirmReset, setConfirmReset] = useState(false);
  const wasOpenRef = useRef(false);

  useEffect(() => {
    if (isOpen && !wasOpenRef.current) {
      setDraft(profile);
      setStep(initialStep);
      setHasUnsavedTouch(false);
      setConfirmReset(false);
    }
    wasOpenRef.current = isOpen;
  }, [isOpen, initialStep, profile]);

  const catalogBrands = useMemo(() => {
    return Array.from(new Set(products.map((p) => p.brand).filter(Boolean))).sort().slice(0, 12);
  }, [products]);

  const insights = useMemo(
    () => synthesizeDNAInsights(products, userRanks, draft),
    [products, userRanks, draft]
  );

  if (!isOpen) return null;

  const commitDraft = (updater: (prev: TasteDNAProfile) => TasteDNAProfile) => {
    const next = updater(draft);
    setDraft(next);
    setHasUnsavedTouch(true);
    onAutoSaveProfile(next);
  };

  const toggleListItem = (
    key: keyof Pick<
      TasteDNAProfile,
      'interests' | 'skinConcerns' | 'texturePrefs' | 'fragrancePrefs' | 'favoriteBrands' | 'avoidIngredients'
    >,
    value: string
  ) => {
    commitDraft((prev) => {
      const list = prev[key] || [];
      const exists = list.includes(value);
      return {
        ...prev,
        [key]: exists ? list.filter((i) => i !== value) : [...list, value],
      };
    });
  };

  const handleToggleScalpFocus = () => {
    commitDraft((prev) => {
      const hasScalp = prev.skinConcerns.includes('scalp_care');
      const nextConcerns = hasScalp
        ? prev.skinConcerns.filter((c) => c !== 'scalp_care')
        : [...prev.skinConcerns, 'scalp_care'];
      return {
        ...prev,
        skinConcerns: nextConcerns,
      };
    });
  };

  const handleContinue = () => {
    if (step === 4) {
      const completed: TasteDNAProfile = {
        ...draft,
        onboardingCompleted: true,
        onboardingDismissed: false,
      };
      setDraft(completed);
      onCompleteProfile(completed);
      setStep(5);
      return;
    }
    if (step < 5) {
      setStep((s) => (s + 1) as BeautyDNAStep);
    }
  };

  const handlePrevious = () => {
    if (step > 1) {
      setStep((s) => (s - 1) as BeautyDNAStep);
    }
  };

  const handleSkip = () => {
    const skipped: TasteDNAProfile = {
      ...draft,
      onboardingDismissed: true,
    };
    if (onSkipJourney) {
      onSkipJourney(skipped);
    } else {
      onAutoSaveProfile(skipped);
    }
    onClose();
  };

  const PrevIcon = isAr ? ChevronRight : ChevronLeft;
  const NextIcon = isAr ? ChevronLeft : ChevronRight;
  const ExploreArrow = isAr ? ArrowLeft : ArrowRight;

  // Color tokens anchored strictly to ZAWQ palette
  const surfaceClass = isDark
    ? 'bg-[#1C2541] border-[#D4AF37]/25 text-[#F6F3ED]'
    : 'bg-[#F6F3ED] border-[#E5DFD3] text-[#0A1128]';
  const cardClass = isDark
    ? 'bg-[#0A1128] border-slate-700/80 text-[#F6F3ED]'
    : 'bg-[#FFFFFF] border-[#E5DFD3] text-[#0A1128]';
  const subtleTextClass = isDark ? 'text-slate-300' : 'text-slate-600';
  const mutedLabelClass = isDark ? 'text-[#D4AF37]' : 'text-[#8C6D1F]';
  const dividerClass = isDark ? 'border-slate-700/70' : 'border-[#E5DFD3]';
  const primaryBtnClass = isDark
    ? 'bg-[#D4AF37] text-[#0A1128] hover:bg-[#E6C587]'
    : 'bg-[#0A1128] text-[#FFFFFF] hover:bg-[#1C2541]';
  const secondaryBtnClass = isDark
    ? 'bg-transparent border border-slate-600 text-[#F6F3ED] hover:border-[#D4AF37]'
    : 'bg-[#FFFFFF] border border-[#D4CFC4] text-[#0A1128] hover:border-[#0A1128]';

  const selectionTileClass = (active: boolean) =>
    active
      ? isDark
        ? 'bg-[#0A1128] border-[#D4AF37] text-[#F6F3ED] ring-1 ring-[#D4AF37]/50'
        : 'bg-[#FFFFFF] border-[#0A1128] text-[#0A1128] ring-1 ring-[#D4AF37]'
      : isDark
      ? 'bg-[#0A1128]/70 border-slate-700/80 text-slate-300 hover:border-[#D4AF37]/50'
      : 'bg-[#FFFFFF] border-[#E5DFD3] text-[#0A1128] hover:border-[#8C6D1F]/60';

  const currentStage = STEP_META.find((m) => m.step === step) || STEP_META[0];
  const progressPercent = (step / 5) * 100;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-2.5 sm:p-6 bg-[#0A1128]/75 backdrop-blur-sm animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
      aria-labelledby="beauty-dna-heading"
    >
      <div
        dir={isAr ? 'rtl' : 'ltr'}
        onClick={(e) => e.stopPropagation()}
        className={`relative w-full max-w-2xl rounded-2xl sm:rounded-3xl border shadow-xl overflow-hidden flex flex-col max-h-[92vh] ${surfaceClass} ${
          isAr ? 'font-arabic' : 'font-dm-sans'
        }`}
      >
        {/* Top Header + Progress Indicator */}
        <header className={`px-4 sm:px-7 pt-4 sm:pt-5 pb-3.5 border-b ${dividerClass} ${isDark ? 'bg-[#1C2541]' : 'bg-[#FFFFFF]'}`}>
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2 mb-1">
                <span className={`text-[11px] font-semibold uppercase tracking-[0.14em] ${mutedLabelClass}`}>
                  {isAr ? 'ذوق · البصمة الجمالية' : 'ZAWQ · SKIN & SCENT DNA'}
                </span>
                {hasUnsavedTouch && (
                  <span className={`text-[11px] ${subtleTextClass}`}>
                    · {isAr ? 'تم الحفظ تلقائياً' : 'Auto-saved'}
                  </span>
                )}
              </div>
              <h2
                id="beauty-dna-heading"
                className={`text-lg sm:text-xl font-bold leading-snug ${
                  isAr ? 'font-arabic' : 'font-serif-brand'
                }`}
              >
                {isAr ? currentStage.labelAr : currentStage.labelEn}
              </h2>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label={isAr ? 'إغلاق' : 'Close'}
              className={`min-h-[44px] min-w-[44px] flex items-center justify-center rounded-xl transition-colors cursor-pointer shrink-0 ${
                isDark ? 'text-slate-300 hover:text-white hover:bg-[#0A1128]' : 'text-slate-500 hover:text-[#0A1128] hover:bg-[#F6F3ED]'
              }`}
            >
              <X className="w-5 h-5" />
            </button>
          </div>

          {/* Progress Bar + Stage Indicator */}
          <div className="mt-3.5 space-y-2">
            <div className="flex items-center justify-between text-[11px] font-medium">
              <span className={subtleTextClass}>
                {isAr ? `الخطوة ${step} من 5` : `Step ${step} of 5`}
              </span>
              <span className={`${mutedLabelClass} tabular-nums`}>
                {Math.round(progressPercent)}%
              </span>
            </div>

            <div
              className={`w-full h-1 rounded-full overflow-hidden ${isDark ? 'bg-[#0A1128]' : 'bg-[#EFEAE0]'}`}
              role="progressbar"
              aria-valuenow={step}
              aria-valuemin={1}
              aria-valuemax={5}
            >
              <div
                className="h-full bg-[#D4AF37] transition-all duration-300 ease-out"
                style={{ width: `${progressPercent}%` }}
              />
            </div>

            {/* Clean Step Breadcrumbs (Desktop) */}
            <nav aria-label={isAr ? 'مراحل البصمة الجمالية' : 'Beauty DNA Steps'} className="hidden sm:flex items-center justify-between pt-1">
              {STEP_META.map((item) => {
                const isCurrent = item.step === step;
                const isPast = item.step < step;
                return (
                  <button
                    key={item.step}
                    type="button"
                    onClick={() => {
                      if (item.step === 5 && !draft.onboardingCompleted && hasUnsavedTouch) {
                        const completed = { ...draft, onboardingCompleted: true, onboardingDismissed: false };
                        setDraft(completed);
                        onCompleteProfile(completed);
                      }
                      setStep(item.step);
                    }}
                    className={`text-[11px] py-1 px-1.5 rounded-md transition-colors cursor-pointer ${
                      isCurrent
                        ? `font-bold ${isDark ? 'text-[#D4AF37]' : 'text-[#0A1128]'}`
                        : isPast
                        ? `${mutedLabelClass} hover:opacity-80`
                        : `${subtleTextClass} hover:opacity-80`
                    }`}
                  >
                    <span className="tabular-nums opacity-70">{item.step}.</span>{' '}
                    <span>{isAr ? item.labelAr : item.labelEn}</span>
                  </button>
                );
              })}
            </nav>
          </div>
        </header>

        {/* Scrollable Body */}
        <div className="flex-1 overflow-y-auto px-4 sm:px-7 py-5 sm:py-6 space-y-6">
          {/* SCREEN 1: INTRODUCTION */}
          {step === 1 && (
            <div className="space-y-6">
              <div className="space-y-2.5 max-w-xl">
                <h3 className={`text-2xl sm:text-3xl font-bold leading-tight ${isAr ? 'font-arabic' : 'font-serif-brand'}`}>
                  {isAr
                    ? 'ملفكِ الشخصي للجمال، بهدوء ووضوح'
                    : 'Your personal beauty profile, tailored with clarity'}
                </h3>
                <p className={`text-sm leading-relaxed ${subtleTextClass}`}>
                  {isAr
                    ? 'حددي طبيعة بشرتكِ وشعركِ ونوتاتكِ العطرية وميزانيتكِ لنقدّم لكِ ترشيحات شفافة من الكتالوج الموثق، مع توضيح سبب اختيار كل منتج.'
                    : 'Share your skin profile, care priorities, preferred textures, scents, and comfortable budget so Zawq surfaces transparent matches with clear reasons behind every recommendation.'}
                </p>
              </div>

              <div className={`rounded-2xl border divide-y ${cardClass} ${dividerClass}`}>
                <div className="p-4 sm:p-5 flex items-start gap-3.5">
                  <span className={`text-xs font-semibold tabular-nums mt-0.5 ${mutedLabelClass}`}>01</span>
                  <div className="space-y-1">
                    <h4 className="text-sm font-semibold">
                      {isAr ? 'وضوح المكونات والبشرة' : 'Ingredient & Skin Clarity'}
                    </h4>
                    <p className={`text-xs leading-relaxed ${subtleTextClass}`}>
                      {isAr
                        ? 'نُبرز التركيبات المتوافقة مع نوع بشرتكِ وشعركِ وننبهكِ عند وجود مكونات تفضلين تجنبها.'
                        : 'Highlights formulas suited to your skin and scalp while flagging ingredients you prefer to avoid.'}
                    </p>
                  </div>
                </div>

                <div className="p-4 sm:p-5 flex items-start gap-3.5">
                  <span className={`text-xs font-semibold tabular-nums mt-0.5 ${mutedLabelClass}`}>02</span>
                  <div className="space-y-1">
                    <h4 className="text-sm font-semibold">
                      {isAr ? 'تناسق القوام والعطور' : 'Texture & Scent Harmony'}
                    </h4>
                    <p className={`text-xs leading-relaxed ${subtleTextClass}`}>
                      {isAr
                        ? 'يجمع بين القوام اليومي المفضل لديكِ وعائلات العطور التي تميلين إليها — أو الخيارات الخالية من العطور.'
                        : 'Balances your favorite daily textures alongside your signature scent families or fragrance-free preferences.'}
                    </p>
                  </div>
                </div>

                <div className="p-4 sm:p-5 flex items-start gap-3.5">
                  <span className={`text-xs font-semibold tabular-nums mt-0.5 ${mutedLabelClass}`}>03</span>
                  <div className="space-y-1">
                    <h4 className="text-sm font-semibold">
                      {isAr ? 'توافق حقيقي مع ميزانيتكِ' : 'Verified Budget Alignment'}
                    </h4>
                    <p className={`text-xs leading-relaxed ${subtleTextClass}`}>
                      {isAr
                        ? 'يقارن بالأسعار الموثقة فقط للحجم الكامل دون أي وعود غير واقعية، ويمكنكِ تعديل الاختيارات في أي وقت.'
                        : 'Filters recommendations strictly against verified catalog prices—entirely optional and editable anytime.'}
                    </p>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className={subtleTextClass}>
                  {isAr ? 'اختياري بالكامل · يستغرق أقل من دقيقة · محفوظ تلقائياً' : 'Completely optional · Under a minute · Auto-saved as you go'}
                </span>
                {insights.hasData && (
                  <button
                    type="button"
                    onClick={() => setStep(5)}
                    className={`font-semibold underline underline-offset-4 cursor-pointer ${mutedLabelClass}`}
                  >
                    {isAr ? 'عرض نتائجي الحالية' : 'View current profile'}
                  </button>
                )}
              </div>
            </div>
          )}

          {/* SCREEN 2: PERSONAL PROFILE (Interests, Skin Type, Hair & Scalp) */}
          {step === 2 && (
            <div className="space-y-6">
              {/* Group 1: Beauty Interests */}
              <section className="space-y-3">
                <div>
                  <h3 className="text-sm sm:text-base font-bold">
                    {isAr ? 'اهتماماتكِ الجمالية الأساسية' : 'Your Beauty Focus'}
                  </h3>
                  <p className={`text-xs mt-0.5 ${subtleTextClass}`}>
                    {isAr ? 'اختاري فئة أو أكثر لتخصيص الاكتشاف اليومي.' : 'Select one or more categories to guide daily discovery.'}
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {INTEREST_OPTIONS.map((opt) => {
                    const active = draft.interests.includes(opt.id);
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => toggleListItem('interests', opt.id)}
                        aria-pressed={active}
                        className={`min-h-[48px] p-3.5 rounded-xl border transition-all cursor-pointer flex items-center justify-between gap-3 text-start ${selectionTileClass(active)}`}
                      >
                        <div className="min-w-0">
                          <span className="text-sm font-semibold block">
                            {isAr ? opt.labelAr : opt.labelEn}
                          </span>
                          <span className={`text-[11px] block mt-0.5 ${subtleTextClass}`}>
                            {isAr ? opt.descAr : opt.descEn}
                          </span>
                        </div>
                        <span
                          className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
                            active
                              ? 'bg-[#D4AF37] border-[#D4AF37] text-[#0A1128]'
                              : isDark
                              ? 'border-slate-600'
                              : 'border-[#D4CFC4]'
                          }`}
                        >
                          {active && <Check className="w-3 h-3 stroke-[2.5]" />}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Group 2: Skin Type */}
              <section className={`pt-5 border-t space-y-3 ${dividerClass}`}>
                <div>
                  <h3 className="text-sm sm:text-base font-bold">
                    {isAr ? 'نوع البشرة' : 'Skin Type'}
                  </h3>
                  <p className={`text-xs mt-0.5 ${subtleTextClass}`}>
                    {isAr ? 'اختياري — يمكنكِ اختيار التخطي إذا لم تكوني متأكدة.' : 'Optional — select Skip if you prefer broader matches.'}
                  </p>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {SKIN_TYPE_OPTIONS.map((opt) => {
                    const active = draft.skinType === opt.id;
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => commitDraft((prev) => ({ ...prev, skinType: opt.id }))}
                        aria-pressed={active}
                        className={`min-h-[54px] p-3 rounded-xl border transition-all cursor-pointer text-start flex flex-col justify-between ${selectionTileClass(active)}`}
                      >
                        <div className="flex items-center justify-between gap-2 w-full">
                          <span className="text-xs sm:text-sm font-semibold">
                            {isAr ? opt.labelAr : opt.labelEn}
                          </span>
                          {active && <Check className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />}
                        </div>
                        <span className={`text-[11px] mt-1 leading-snug ${subtleTextClass}`}>
                          {isAr ? opt.noteAr : opt.noteEn}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Group 3: Hair & Scalp Care */}
              <section className={`pt-5 border-t space-y-3 ${dividerClass}`}>
                <div>
                  <h3 className="text-sm sm:text-base font-bold">
                    {isAr ? 'العناية بالشعر وفروة الرأس' : 'Hair & Scalp Priority'}
                  </h3>
                  <p className={`text-xs mt-0.5 ${subtleTextClass}`}>
                    {isAr ? 'هل تبحثين أيضاً عن علاجات لفروة الرأس أو تقوية الشعر؟' : 'Include targeted hair wellness and scalp care in your matches.'}
                  </p>
                </div>

                {(() => {
                  const active = draft.skinConcerns.includes('scalp_care');
                  return (
                    <button
                      type="button"
                      onClick={handleToggleScalpFocus}
                      aria-pressed={active}
                      className={`w-full min-h-[52px] p-3.5 rounded-xl border transition-all cursor-pointer flex items-center justify-between gap-3 text-start ${selectionTileClass(active)}`}
                    >
                      <div>
                        <span className="text-sm font-semibold block">
                          {isAr ? 'تضمين أولوية الشعر وفروة الرأس' : 'Include Hair & Scalp Balance'}
                        </span>
                        <span className={`text-[11px] block mt-0.5 ${subtleTextClass}`}>
                          {isAr
                            ? 'يركّز على سيروم فروة الرأس، إصلاح الروابط والعناية اليومية بالشعر.'
                            : 'Surfaces scalp serums, bond-building treatments, and strengthening care.'}
                        </span>
                      </div>
                      <span
                        className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
                          active
                            ? 'bg-[#D4AF37] border-[#D4AF37] text-[#0A1128]'
                            : isDark
                            ? 'border-slate-600'
                            : 'border-[#D4CFC4]'
                        }`}
                      >
                        {active && <Check className="w-3 h-3 stroke-[2.5]" />}
                      </span>
                    </button>
                  );
                })()}
              </section>
            </div>
          )}

          {/* SCREEN 3: PREFERENCES (Skincare Priorities + Avoid, Textures, Fragrance) */}
          {step === 3 && (
            <div className="space-y-6">
              {/* Section 1: Skincare Priorities */}
              <section className="space-y-3">
                <div>
                  <h3 className="text-sm sm:text-base font-bold">
                    {isAr ? 'أولويات العناية بالبشرة' : 'Skincare Priorities'}
                  </h3>
                  <p className={`text-xs mt-0.5 ${subtleTextClass}`}>
                    {isAr ? 'الأهداف التي تركزين عليها في روتينكِ الحالي.' : 'Goals you want your routine to prioritize.'}
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {SKINCARE_PRIORITY_OPTIONS.map((opt) => {
                    const active = draft.skinConcerns.includes(opt.id);
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => toggleListItem('skinConcerns', opt.id)}
                        aria-pressed={active}
                        className={`min-h-[44px] px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm font-medium transition-all cursor-pointer flex items-center justify-between gap-2 ${selectionTileClass(active)}`}
                      >
                        <span>{isAr ? opt.labelAr : opt.labelEn}</span>
                        {active && <Check className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Section 2: Ingredients to Avoid */}
              <section className={`pt-5 border-t space-y-3 ${dividerClass}`}>
                <div>
                  <h3 className="text-sm sm:text-base font-bold">
                    {isAr ? 'مكونات تفضلين تجنبها' : 'Ingredients to Avoid'}
                  </h3>
                  <p className={`text-xs mt-0.5 ${subtleTextClass}`}>
                    {isAr ? 'سننبهكِ تلقائياً إذا ظهر أي منها في وصف المنتج.' : 'Zawq will caution you when these appear in product formulations.'}
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {AVOID_OPTIONS.map((opt) => {
                    const active = draft.avoidIngredients.includes(opt.id);
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => toggleListItem('avoidIngredients', opt.id)}
                        aria-pressed={active}
                        className={`min-h-[44px] px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm font-medium transition-all cursor-pointer flex items-center justify-between gap-2 ${selectionTileClass(active)}`}
                      >
                        <span>{isAr ? opt.labelAr : opt.labelEn}</span>
                        {active && <Check className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Section 3: Texture Preferences */}
              <section className={`pt-5 border-t space-y-3 ${dividerClass}`}>
                <div>
                  <h3 className="text-sm sm:text-base font-bold">
                    {isAr ? 'القوام المفضل' : 'Texture Preferences'}
                  </h3>
                  <p className={`text-xs mt-0.5 ${subtleTextClass}`}>
                    {isAr ? 'ملمس المستحضرات الذي تستمتعين باستخدامه يومياً.' : 'Formulation feel you enjoy applying day to day.'}
                  </p>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  {TEXTURE_OPTIONS.map((opt) => {
                    const active = draft.texturePrefs.includes(opt.id);
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => toggleListItem('texturePrefs', opt.id)}
                        aria-pressed={active}
                        className={`min-h-[44px] px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm font-medium transition-all cursor-pointer flex items-center justify-between gap-2 ${selectionTileClass(active)}`}
                      >
                        <span>{isAr ? opt.labelAr : opt.labelEn}</span>
                        {active && <Check className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Section 4: Fragrance Preferences */}
              <section className={`pt-5 border-t space-y-3 ${dividerClass}`}>
                <div>
                  <h3 className="text-sm sm:text-base font-bold">
                    {isAr ? 'التفضيل العطري' : 'Fragrance Preferences'}
                  </h3>
                  <p className={`text-xs mt-0.5 ${subtleTextClass}`}>
                    {isAr ? 'العائلات العطرية المحببة أو تفضيل العناية الخالية من العطور.' : 'Choose favorite scent families or fragrance-free skincare.'}
                  </p>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {FRAGRANCE_OPTIONS.map((opt) => {
                    const active = draft.fragrancePrefs.includes(opt.id);
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => toggleListItem('fragrancePrefs', opt.id)}
                        aria-pressed={active}
                        className={`min-h-[44px] px-3.5 py-2.5 rounded-xl border text-xs sm:text-sm font-medium transition-all cursor-pointer flex items-center justify-between gap-2 ${selectionTileClass(active)}`}
                      >
                        <span>{isAr ? opt.labelAr : opt.labelEn}</span>
                        {active && <Check className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />}
                      </button>
                    );
                  })}
                </div>
              </section>

              {/* Optional: Trusted Catalog Brands */}
              {catalogBrands.length > 0 && (
                <section className={`pt-5 border-t space-y-3 ${dividerClass}`}>
                  <div>
                    <h3 className="text-sm font-bold">
                      {isAr ? 'علامات تجارية تثقين بها (اختياري)' : 'Trusted Brands in Catalog (Optional)'}
                    </h3>
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {catalogBrands.map((brand) => {
                      const active = draft.favoriteBrands.includes(brand);
                      return (
                        <button
                          key={brand}
                          type="button"
                          onClick={() => toggleListItem('favoriteBrands', brand)}
                          aria-pressed={active}
                          className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-medium transition-all cursor-pointer flex items-center gap-1.5 ${selectionTileClass(active)}`}
                        >
                          {active && <Check className="w-3 h-3 text-[#D4AF37]" />}
                          <span>{brand}</span>
                        </button>
                      );
                    })}
                  </div>
                </section>
              )}
            </div>
          )}

          {/* SCREEN 4: BUDGET */}
          {step === 4 && (
            <div className="space-y-5">
              <div className="space-y-1.5">
                <h3 className="text-base sm:text-lg font-bold">
                  {isAr ? 'ما هي ميزانيتكِ المريحة للمنتج الواحد؟' : 'What is your comfortable per-product budget?'}
                </h3>
                <p className={`text-xs sm:text-sm leading-relaxed ${subtleTextClass}`}>
                  {isAr
                    ? 'يُطبّق هذا الحد على أسعار الحجم الكامل الموثقة في الكتالوج، مع إمكانية تغييره في أي وقت.'
                    : 'Applies strictly to verified full-size prices in the catalog and can be updated anytime.'}
                </p>
              </div>

              <div className="space-y-2.5">
                {BUDGET_OPTIONS.map((opt) => {
                  const active = draft.budgetMaxEgp === opt.value;
                  return (
                    <button
                      key={String(opt.value)}
                      type="button"
                      onClick={() => commitDraft((prev) => ({ ...prev, budgetMaxEgp: opt.value }))}
                      aria-pressed={active}
                      className={`w-full min-h-[60px] p-4 rounded-xl border transition-all cursor-pointer flex items-center justify-between gap-4 text-start ${selectionTileClass(active)}`}
                    >
                      <div className="min-w-0">
                        <span className="text-sm font-bold block tabular-nums">
                          {isAr ? opt.titleAr : opt.titleEn}
                        </span>
                        <span className={`text-xs block mt-0.5 ${subtleTextClass}`}>
                          {isAr ? opt.descAr : opt.descEn}
                        </span>
                      </div>
                      <span
                        className={`w-5 h-5 rounded-full border flex items-center justify-center shrink-0 transition-colors ${
                          active
                            ? 'bg-[#D4AF37] border-[#D4AF37] text-[#0A1128]'
                            : isDark
                            ? 'border-slate-600'
                            : 'border-[#D4CFC4]'
                        }`}
                      >
                        {active && <Check className="w-3 h-3 stroke-[2.5]" />}
                      </span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}

          {/* SCREEN 5: RESULTS */}
          {step === 5 && (
            <div className="space-y-5">
              {/* Summary Hero Card */}
              <section className={`p-5 rounded-2xl border space-y-3 ${cardClass}`}>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className={`text-[11px] font-semibold uppercase tracking-[0.12em] ${mutedLabelClass}`}>
                    {isAr ? 'ملخص البصمة الجمالية' : 'Beauty DNA Summary'}
                  </span>
                  <span className={`inline-flex items-center gap-1.5 text-xs font-semibold ${mutedLabelClass}`}>
                    <ShieldCheck className="w-3.5 h-3.5" />
                    <span>{isAr ? insights.confidenceLabelAr : insights.confidenceLabelEn}</span>
                  </span>
                </div>

                <h3 className={`text-xl font-bold ${isAr ? 'font-arabic' : 'font-serif-brand'}`}>
                  {draft.skinType !== 'All'
                    ? isAr
                      ? `بشرة ${findOptionLabel(SKIN_TYPE_OPTIONS, draft.skinType, 'ar')}`
                      : `${draft.skinType} Skin Profile`
                    : isAr
                    ? 'ملف اكتشاف مرن وشخصي'
                    : 'Adaptive Personal Beauty Profile'}
                </h3>

                <p className={`text-xs sm:text-sm leading-relaxed ${subtleTextClass}`}>
                  {isAr ? insights.summaryAr : insights.summaryEn}
                </p>
              </section>

              {/* Interest Distribution — strictly calculated from real data only */}
              <section className={`p-5 rounded-2xl border space-y-3.5 ${cardClass}`}>
                <div className="flex items-center justify-between gap-2">
                  <h4 className="text-sm font-bold">
                    {isAr ? 'توزيع الاهتمامات الفعلي' : 'Beauty Interest Distribution'}
                  </h4>
                  {insights.signalCount > 0 && (
                    <span className={`text-xs tabular-nums ${subtleTextClass}`}>
                      {insights.signalCount} {isAr ? 'إشارات فعلية' : 'recorded signals'}
                    </span>
                  )}
                </div>

                {insights.topCategories.length > 0 ? (
                  <div className="space-y-3">
                    {insights.topCategories.map((cat) => (
                      <div key={cat.name} className="space-y-1.5">
                        <div className="flex items-center justify-between text-xs font-medium">
                          <span>{cat.name}</span>
                          <span className={`tabular-nums font-semibold ${mutedLabelClass}`}>
                            {cat.share}%
                          </span>
                        </div>
                        <div className={`w-full h-1.5 rounded-full overflow-hidden ${isDark ? 'bg-[#1C2541]' : 'bg-[#F6F3ED]'}`}>
                          <div
                            className="h-full bg-[#D4AF37] rounded-full transition-all duration-300"
                            style={{ width: `${cat.share}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                ) : (
                  <p className={`text-xs leading-relaxed ${subtleTextClass}`}>
                    {isAr
                      ? 'اختاري اهتماماتكِ الجمالية أو قيّمي بعض المنتجات في المكتبة ليظهر هنا توزيع فئاتكِ المفضلة بناءً على بياناتكِ الفعلية.'
                      : 'Select your beauty focus or rank products in your library to see your real category distribution here.'}
                  </p>
                )}

                {insights.topIngredients.length > 0 && (
                  <div className={`pt-3 border-t ${dividerClass}`}>
                    <span className={`text-[11px] font-semibold uppercase tracking-wider block mb-1 ${subtleTextClass}`}>
                      {isAr ? 'مكونات متكررة في مفضلاتكِ' : 'Recurring Ingredients in Your Favorites'}
                    </span>
                    <p className="text-xs sm:text-sm font-medium">
                      {insights.topIngredients.map((i) => i.name).join(' · ')}
                    </p>
                  </div>
                )}
              </section>

              {/* Selected Preferences Breakdown */}
              <section className={`rounded-2xl border divide-y ${cardClass} ${dividerClass}`}>
                <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                  <span className={`text-xs font-semibold ${subtleTextClass}`}>
                    {isAr ? 'أولويات العناية' : 'Care Priorities'}
                  </span>
                  <span className="text-xs sm:text-sm font-medium sm:text-end">
                    {draft.skinConcerns.length > 0
                      ? draft.skinConcerns
                          .map((c) =>
                            c === 'scalp_care'
                              ? isAr
                                ? 'الشعر وفروة الرأس'
                                : 'Hair & Scalp Care'
                              : findOptionLabel(SKINCARE_PRIORITY_OPTIONS, c, language)
                          )
                          .join(' · ')
                      : isAr
                      ? 'غير محدد'
                      : 'Not specified'}
                  </span>
                </div>

                <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                  <span className={`text-xs font-semibold ${subtleTextClass}`}>
                    {isAr ? 'القوام المفضل' : 'Preferred Textures'}
                  </span>
                  <span className="text-xs sm:text-sm font-medium sm:text-end">
                    {draft.texturePrefs.length > 0
                      ? draft.texturePrefs.map((t) => findOptionLabel(TEXTURE_OPTIONS, t, language)).join(' · ')
                      : isAr
                      ? 'غير محدد'
                      : 'Not specified'}
                  </span>
                </div>

                <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                  <span className={`text-xs font-semibold ${subtleTextClass}`}>
                    {isAr ? 'التفضيل العطري' : 'Fragrance Profile'}
                  </span>
                  <span className="text-xs sm:text-sm font-medium sm:text-end">
                    {draft.fragrancePrefs.length > 0
                      ? draft.fragrancePrefs.map((f) => findOptionLabel(FRAGRANCE_OPTIONS, f, language)).join(' · ')
                      : isAr
                      ? 'غير محدد'
                      : 'Not specified'}
                  </span>
                </div>

                <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                  <span className={`text-xs font-semibold ${subtleTextClass}`}>
                    {isAr ? 'مكونات مُتجنّبة' : 'Avoiding'}
                  </span>
                  <span className="text-xs sm:text-sm font-medium sm:text-end">
                    {draft.avoidIngredients.length > 0
                      ? draft.avoidIngredients.map((a) => findOptionLabel(AVOID_OPTIONS, a, language)).join(' · ')
                      : isAr
                      ? 'لا توجد قيود'
                      : 'None specified'}
                  </span>
                </div>

                {draft.favoriteBrands.length > 0 && (
                  <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                    <span className={`text-xs font-semibold ${subtleTextClass}`}>
                      {isAr ? 'ماركات مفضلة' : 'Trusted Brands'}
                    </span>
                    <span className="text-xs sm:text-sm font-medium sm:text-end">
                      {draft.favoriteBrands.join(' · ')}
                    </span>
                  </div>
                )}

                <div className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
                  <span className={`text-xs font-semibold ${subtleTextClass}`}>
                    {isAr ? 'سقف الميزانية' : 'Budget Profile'}
                  </span>
                  <span className={`text-xs sm:text-sm font-bold tabular-nums sm:text-end ${mutedLabelClass}`}>
                    {draft.budgetMaxEgp !== null
                      ? isAr
                        ? `حتى ${draft.budgetMaxEgp} ج.م`
                        : `Up to ${draft.budgetMaxEgp.toLocaleString()} EGP`
                      : isAr
                      ? 'مرنة / بدون حد أقصى'
                      : 'Flexible / No cap'}
                  </span>
                </div>
              </section>

              {/* Results Actions */}
              <div className="space-y-3 pt-1">
                <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                  {onExploreMatches ? (
                    <button
                      type="button"
                      onClick={() => onExploreMatches('matches')}
                      className={`flex-1 min-h-[46px] px-5 py-3 rounded-xl font-semibold text-xs sm:text-sm transition-colors cursor-pointer flex items-center justify-center gap-2 ${primaryBtnClass}`}
                    >
                      <Sparkles className="w-4 h-4" />
                      <span>{isAr ? 'استكشفي المنتجات المناسبة لكِ' : 'Explore Matching Products'}</span>
                      <ExploreArrow className="w-4 h-4" />
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={onClose}
                      className={`flex-1 min-h-[46px] px-5 py-3 rounded-xl font-semibold text-xs sm:text-sm transition-colors cursor-pointer flex items-center justify-center gap-2 ${primaryBtnClass}`}
                    >
                      <span>{isAr ? 'تم' : 'Done'}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => setStep(2)}
                    className={`min-h-[46px] px-4 py-3 rounded-xl font-semibold text-xs sm:text-sm transition-colors cursor-pointer flex items-center justify-center gap-2 ${secondaryBtnClass}`}
                  >
                    <SlidersHorizontal className="w-4 h-4" />
                    <span>{isAr ? 'تعديل التفضيلات' : 'Edit Profile'}</span>
                  </button>
                </div>

                {/* Discreet Reset with inline confirmation */}
                {onResetProfile && (
                  <div className="pt-1">
                    {!confirmReset ? (
                      <button
                        type="button"
                        onClick={() => setConfirmReset(true)}
                        className={`w-full min-h-[40px] text-xs font-medium flex items-center justify-center gap-1.5 cursor-pointer transition-colors ${
                          isDark ? 'text-slate-400 hover:text-rose-400' : 'text-slate-500 hover:text-rose-700'
                        }`}
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        <span>{isAr ? 'إعادة ضبط البصمة الجمالية' : 'Reset Beauty DNA & Signals'}</span>
                      </button>
                    ) : (
                      <div className="p-3 rounded-xl border border-rose-500/40 bg-rose-500/10 flex flex-wrap items-center justify-between gap-2 text-xs">
                        <span className={isDark ? 'text-rose-300 font-medium' : 'text-rose-800 font-medium'}>
                          {isAr ? 'تأكيد مسح تفضيلات البصمة الجمالية؟' : 'Reset saved preferences and learned signals?'}
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              onResetProfile();
                              setDraft({
                                ...profile,
                                interests: [],
                                skinType: 'All',
                                skinConcerns: [],
                                fragrancePrefs: [],
                                texturePrefs: [],
                                budgetMaxEgp: null,
                                favoriteBrands: [],
                                avoidIngredients: [],
                                dislikedTraits: [],
                                onboardingCompleted: false,
                                onboardingDismissed: false,
                                interactionSignals: {
                                  categoryWeights: {},
                                  brandWeights: {},
                                  ingredientWeights: {},
                                  history: [],
                                },
                              });
                              setHasUnsavedTouch(false);
                              setConfirmReset(false);
                              setStep(1);
                            }}
                            className="min-h-[34px] px-3 py-1 rounded-lg bg-rose-600 text-white font-semibold text-xs cursor-pointer"
                          >
                            {isAr ? 'تأكيد' : 'Confirm'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setConfirmReset(false)}
                            className={`min-h-[34px] px-3 py-1 rounded-lg font-medium text-xs cursor-pointer ${
                              isDark ? 'bg-slate-700 text-slate-200' : 'bg-white border border-slate-300 text-slate-700'
                            }`}
                          >
                            {isAr ? 'إلغاء' : 'Cancel'}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            </div>
          )}
        </div>

        {/* Bottom Navigation Footer (Screens 1–4) */}
        {step < 5 && (
          <footer
            className={`px-4 sm:px-7 py-3.5 sm:py-4 border-t flex items-center justify-between gap-3 ${dividerClass} ${
              isDark ? 'bg-[#141c33]' : 'bg-[#FFFFFF]'
            }`}
          >
            <div className="flex items-center gap-2">
              {step > 1 ? (
                <button
                  type="button"
                  onClick={handlePrevious}
                  className={`min-h-[44px] px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold cursor-pointer flex items-center gap-1.5 transition-colors ${secondaryBtnClass}`}
                >
                  <PrevIcon className="w-4 h-4" />
                  <span>{isAr ? 'السابق' : 'Previous'}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={handleSkip}
                  className={`min-h-[44px] px-3 py-2 rounded-xl text-xs sm:text-sm font-medium cursor-pointer transition-colors ${
                    isDark ? 'text-slate-300 hover:text-white' : 'text-slate-600 hover:text-[#0A1128]'
                  }`}
                >
                  {isAr ? 'تخطي الآن' : 'Skip for now'}
                </button>
              )}

              {step > 1 && (
                <button
                  type="button"
                  onClick={handleSkip}
                  className={`hidden sm:inline-flex min-h-[44px] px-3 py-2 rounded-xl text-xs font-medium cursor-pointer transition-colors ${
                    isDark ? 'text-slate-400 hover:text-white' : 'text-slate-500 hover:text-[#0A1128]'
                  }`}
                >
                  {isAr ? 'حفظ والخروج' : 'Save & Exit'}
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={handleContinue}
              className={`min-h-[44px] px-5 py-2.5 rounded-xl text-xs sm:text-sm font-semibold cursor-pointer flex items-center gap-1.5 transition-colors ${primaryBtnClass}`}
            >
              <span>
                {step === 1
                  ? isAr
                    ? 'ابدئي بصمة جمالكِ'
                    : 'Begin Beauty DNA'
                  : step === 4
                  ? isAr
                    ? 'عرض النتائج'
                    : 'View Results'
                  : isAr
                  ? 'متابعة'
                  : 'Continue'}
              </span>
              <NextIcon className="w-4 h-4" />
            </button>
          </footer>
        )}
      </div>
    </div>
  );
};
