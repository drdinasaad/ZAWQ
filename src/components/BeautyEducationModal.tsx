import React, { useState } from 'react';
import { X, BookOpen, Sparkles, Loader2, ShieldAlert, Send, ArrowRight } from 'lucide-react';
import { Product } from '../types';
import { BEAUTY_EDUCATION_CARDS, BeautyEducationCard } from '../data/educationCards';
import { postAuthenticatedJson } from '../services/apiClient';
import { auth } from '../services/firebase';

interface BeautyEducationModalProps {
  isOpen: boolean;
  onClose: () => void;
  allProducts: Product[];
  onSelectProduct: (product: Product) => void;
  initialTopic?: BeautyEducationCard['topic'];
  focusProduct?: Product | null;
  isAuthenticated?: boolean;
  onOpenAuth?: () => void;
  language: 'en' | 'ar';
  theme: 'dark' | 'light';
}

interface EducateApiResponse {
  answer: string;
  keyTakeaways: string[];
  relatedCatalogIds: string[];
  disclaimer: string;
}

export const BeautyEducationModal: React.FC<BeautyEducationModalProps> = ({
  isOpen,
  onClose,
  allProducts,
  onSelectProduct,
  initialTopic = 'ingredients',
  focusProduct = null,
  isAuthenticated,
  onOpenAuth,
  language,
  theme,
}) => {
  const isDark = theme === 'dark';
  const [activeTopic, setActiveTopic] = useState<BeautyEducationCard['topic']>(initialTopic);
  const [question, setQuestion] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [authNotice, setAuthNotice] = useState<string | null>(null);
  const [qaResult, setQaResult] = useState<EducateApiResponse | null>(null);
  const effectiveAuthenticated =
    typeof isAuthenticated === 'boolean'
      ? isAuthenticated
      : Boolean(auth.currentUser && !auth.currentUser.isAnonymous);

  React.useEffect(() => {
    setActiveTopic(initialTopic);
  }, [initialTopic, isOpen]);

  if (!isOpen) return null;

  const activeCard =
    BEAUTY_EDUCATION_CARDS.find((c) => c.topic === activeTopic) || BEAUTY_EDUCATION_CARDS[0];

  const matchingProducts = allProducts
    .filter((p) => {
      const hay = `${p.name} ${p.brand} ${p.category} ${p.fragranceProfile || ''} ${p.description || ''} ${(p.ingredients || []).join(' ')}`.toLowerCase();
      return activeCard.recommendedKeywords.some((kw) => hay.includes(kw));
    })
    .slice(0, 3);

  const handleAskQuestion = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = question.trim();
    if (!trimmed) return;
    setErrorMsg(null);
    setAuthNotice(null);

    if (!effectiveAuthenticated) {
      setAuthNotice(
        language === 'ar'
          ? 'سجلي الدخول لطرح أسئلة مخصصة على مساعد المكونات الذكي، أو تصفحي البطاقات العلمية أعلاه بحرية.'
          : 'Sign in to ask custom AI formulation questions, or browse the evidence-based cards above freely.'
      );
      return;
    }

    setIsLoading(true);
    try {
      const apiRes = await postAuthenticatedJson<EducateApiResponse & { messageEn?: string; messageAr?: string }>(
        '/api/ai/educate',
        {
          topic: activeTopic,
          question: trimmed,
          productId: focusProduct?.id,
          language,
        },
        { language }
      );
      if (apiRes.authRequired) {
        setAuthNotice(
          language === 'ar'
            ? 'يرجى تسجيل الدخول لطرح أسئلة مخصصة على مساعد المكونات الذكي.'
            : 'Please sign in to ask custom AI formulation questions.'
        );
      } else if (!apiRes.ok || !apiRes.data) {
        setErrorMsg(
          language === 'ar'
            ? apiRes.messageAr || 'خدمة الشرح الذكي غير متوفرة حالياً. يمكنكِ الاعتماد على البطاقات العلمية أعلاه.'
            : apiRes.messageEn || 'AI explanation is currently unavailable. Please refer to the verified cards above.'
        );
      } else {
        setQaResult(apiRes.data);
      }
    } catch {
      setErrorMsg(
        language === 'ar'
          ? 'تعذر الاتصال بخدمة الشرح الذكي.'
          : 'Could not connect to the education assistant.'
      );
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-200 overflow-y-auto"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`relative w-full max-w-3xl max-h-[92vh] overflow-y-auto rounded-3xl border shadow-2xl p-4 sm:p-7 my-auto space-y-5 ${
          isDark ? 'bg-[#111936] border-[#D4AF37]/35 text-[#F5F5F0]' : 'bg-white border-[#E5E5DF] text-[#0A1128]'
        }`}
      >
        {/* Header */}
        <div className={`flex items-start justify-between gap-2 pb-4 border-b ${isDark ? 'border-slate-800' : 'border-[#E5E5DF]'}`}>
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-[#D4AF37]/15 border border-[#D4AF37]/40 flex items-center justify-center text-[#D4AF37] shrink-0">
              <BookOpen className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base sm:text-lg font-bold font-serif-brand font-arabic">
                {language === 'ar' ? 'دليل ذوق العلمي للعناية والعطور' : 'Zawq Beauty Science Guide'}
              </h3>
              <p className={`text-xs font-arabic ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                {language === 'ar'
                  ? 'معلومات واضحة حول المكونات، الحماية من الشمس، العطور، وتفسير الملصقات بدون مبالغة'
                  : 'Clear, evidence-based explanations of actives, UV filters, fragrance concentrations & label claims.'}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close education guide"
            className={`p-2 rounded-full border cursor-pointer shrink-0 ${
              isDark ? 'border-slate-700 text-slate-400 hover:text-white' : 'border-slate-200 text-slate-600 hover:text-black'
            }`}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Topic Tabs */}
        <div className="flex items-center gap-2 overflow-x-auto max-w-full pb-1 no-scrollbar">
          {BEAUTY_EDUCATION_CARDS.map((card) => {
            const active = card.topic === activeTopic;
            return (
              <button
                key={card.id}
                type="button"
                onClick={() => setActiveTopic(card.topic)}
                className={`px-3.5 py-2 rounded-xl text-xs font-semibold border whitespace-nowrap shrink-0 cursor-pointer font-arabic transition-all ${
                  active
                    ? 'bg-[#D4AF37] text-slate-950 border-[#D4AF37] shadow-xs'
                    : isDark
                    ? 'bg-[#0A1128]/70 border-slate-800 text-slate-300 hover:border-[#D4AF37]/50'
                    : 'bg-[#FAF9F5] border-[#E5E5DF] text-slate-700 hover:border-[#D4AF37]'
                }`}
              >
                {language === 'ar' ? card.titleAr : card.titleEn}
              </button>
            );
          })}
        </div>

        {/* Curated Card Content */}
        <div
          className={`p-4 sm:p-5 rounded-2xl border space-y-3 ${
            isDark ? 'bg-[#0A1128]/75 border-slate-800' : 'bg-[#FAF9F5] border-[#E5E5DF]'
          }`}
        >
          <h4 className="text-base font-bold font-arabic">
            {language === 'ar' ? activeCard.titleAr : activeCard.titleEn}
          </h4>
          <p className={`text-xs sm:text-sm leading-relaxed font-arabic ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
            {language === 'ar' ? activeCard.summaryAr : activeCard.summaryEn}
          </p>
          <ul className={`space-y-2 pt-1 text-xs font-arabic ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
            {(language === 'ar' ? activeCard.keyFactsAr : activeCard.keyFactsEn).map((fact, idx) => (
              <li key={idx} className="flex items-start gap-2">
                <span className="text-[#D4AF37] font-bold">✦</span>
                <span>{fact}</span>
              </li>
            ))}
          </ul>

          {matchingProducts.length > 0 && (
            <div className="pt-3 border-t border-slate-700/20">
              <span className="text-[11px] font-bold text-[#D4AF37] block mb-2 font-arabic">
                {language === 'ar' ? 'أمثلة موثقة في الكتالوج لهذا الموضوع:' : 'Relevant Catalog Examples:'}
              </span>
              <div className="flex flex-wrap gap-2">
                {matchingProducts.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => {
                      onSelectProduct(p);
                      onClose();
                    }}
                    className={`px-3 py-1.5 rounded-xl border text-xs font-medium flex items-center gap-1.5 cursor-pointer transition-colors ${
                      isDark
                        ? 'bg-[#10192d] border-slate-700 text-slate-200 hover:border-[#D4AF37]'
                        : 'bg-white border-slate-300 text-slate-800 hover:border-[#D4AF37]'
                    }`}
                  >
                    <span>
                      {p.brand} · {language === 'ar' && p.nameAr ? p.nameAr : p.name}
                    </span>
                    <ArrowRight className={`w-3 h-3 text-[#D4AF37] shrink-0 ${language === 'ar' ? 'rotate-180' : ''}`} />
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Interactive AI Science Q&A */}
        <div
          className={`p-4 sm:p-5 rounded-2xl border space-y-3 ${
            isDark ? 'bg-[#0E162E] border-[#D4AF37]/30' : 'bg-white border-[#E5E5DF]'
          }`}
        >
          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2 text-xs font-bold text-[#D4AF37]">
              <Sparkles className="w-4 h-4" />
              <span>
                {language === 'ar' ? 'اسألي عن مكون أو تركيبة معينة' : 'Ask About an Ingredient or Formula'}
              </span>
            </div>
            {focusProduct && (
              <span className={`text-[11px] font-mono ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                Context: {focusProduct.brand} {focusProduct.name}
              </span>
            )}
          </div>

          <form onSubmit={handleAskQuestion} className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder={
                language === 'ar'
                  ? 'مثال: هل ينفع استخدام النياسيناميد مع الساليسيليك في نفس اليوم؟'
                  : 'e.g., Can I layer Niacinamide with Salicylic Acid or what is the difference between EDP and EDT?'
              }
              className={`flex-1 min-w-0 px-3.5 py-2.5 rounded-xl border text-xs font-arabic focus:outline-none focus:border-[#D4AF37] ${
                isDark
                  ? 'bg-[#0A1128] border-slate-700 text-white placeholder:text-slate-500'
                  : 'bg-[#FAF9F5] border-[#D5D5CE] text-[#0A1128] placeholder:text-slate-400'
              }`}
            />
            <button
              type="submit"
              disabled={isLoading || !question.trim()}
              className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#C79448] text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer disabled:opacity-50 shrink-0"
            >
              {isLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className={`w-3.5 h-3.5 ${language === 'ar' ? 'rotate-180' : ''}`} />}
              <span>{language === 'ar' ? 'اشرح لي' : 'Explain'}</span>
            </button>
          </form>

          {authNotice && (
            <div
              className={`p-3 rounded-xl border text-xs flex flex-wrap items-center justify-between gap-2 font-arabic ${
                isDark
                  ? 'bg-[#D4AF37]/10 border-[#D4AF37]/30 text-[#F3E5AB]'
                  : 'bg-amber-50 border-[#D4AF37]/40 text-[#8C6D1F]'
              }`}
            >
              <span>{authNotice}</span>
              {onOpenAuth && (
                <button
                  type="button"
                  onClick={onOpenAuth}
                  className="px-3 py-1 rounded-lg bg-[#D4AF37] text-slate-950 font-bold text-[11px] cursor-pointer hover:brightness-105"
                >
                  {language === 'ar' ? 'تسجيل الدخول' : 'Sign In'}
                </button>
              )}
            </div>
          )}

          {errorMsg && <p className="text-xs text-rose-500 font-arabic">{errorMsg}</p>}

          {qaResult && (
            <div
              className={`p-3.5 rounded-xl border space-y-2.5 text-xs ${
                isDark ? 'bg-[#0A1128] border-slate-800' : 'bg-[#FAF9F5] border-[#E5E5DF]'
              }`}
            >
              <p className="leading-relaxed font-arabic">{qaResult.answer}</p>
              {qaResult.keyTakeaways.length > 0 && (
                <ul className="space-y-1 list-disc list-inside font-arabic opacity-90">
                  {qaResult.keyTakeaways.map((t, i) => (
                    <li key={i}>{t}</li>
                  ))}
                </ul>
              )}
              {qaResult.relatedCatalogIds.length > 0 && (
                <div className="flex flex-wrap gap-2 pt-1">
                  {qaResult.relatedCatalogIds
                    .map((id) => allProducts.find((p) => p.id === id))
                    .filter((p): p is Product => Boolean(p))
                    .map((p) => (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => {
                          onSelectProduct(p);
                          onClose();
                        }}
                        className="px-2.5 py-1 rounded-lg bg-[#D4AF37]/15 text-[#D4AF37] border border-[#D4AF37]/30 font-semibold cursor-pointer hover:bg-[#D4AF37] hover:text-slate-950 transition-colors"
                      >
                        {p.brand} — {language === 'ar' && p.nameAr ? p.nameAr : p.name}
                      </button>
                    ))}
                </div>
              )}
              <p className="text-[11px] text-slate-400 flex items-center gap-1.5 font-arabic pt-1">
                <ShieldAlert className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                <span>{qaResult.disclaimer}</span>
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
