import React, { useState } from 'react';
import { X, Sparkles, Send, Bot } from 'lucide-react';
import { Product } from '../types';
import {
  deduplicateProductIdsCanonical,
  findProductByIdOrAlias,
  resolveProductsUniqueByIds,
} from '../services/productIdentity';
import { postAuthenticatedJson } from '../services/apiClient';
import { sanitizeImageUrl } from '../services/catalogSanitizer';

interface AIAssistantModalProps {
  isOpen: boolean;
  onClose: () => void;
  products: Product[];
  onLoadIntoRankBoard: (products: Product[]) => void;
  onOpenAuth?: () => void;
  language: 'en' | 'ar';
  theme: 'dark' | 'light';
}

interface Message {
  role: 'assistant' | 'user';
  text: string;
  recommendedProductIds?: string[];
  isError?: boolean;
}

export const AIAssistantModal: React.FC<AIAssistantModalProps> = ({
  isOpen,
  onClose,
  products,
  onLoadIntoRankBoard,
  onOpenAuth,
  language,
  theme,
}) => {
  const isDark = theme === 'dark';
  const [messages, setMessages] = useState<Message[]>([
    {
      role: 'assistant',
      text:
        language === 'ar'
          ? 'مرحباً بكِ في مساعد ذوق الذكي! 🌿 أنا هنا لمساعدتكِ في اختيار المنتجات الأنسب لبشرتكِ وتجنب الشراء غير المناسب. أخبريني بنوع بشرتكِ أو أهدافكِ (مثل التحكم بالدهون، النضارة، أو ترميم الحاجز)، وسأرشح لكِ اختيارات من الكتالوج!'
          : 'Welcome to Zawq AI Beauty Advisor! 🌿 I help you check suitability and avoid mismatched purchases. Tell me your skin type or goals (e.g. oily/blemish-prone, glow, barrier repair), and I will suggest catalog matches for you.',
      recommendedProductIds: ['lrp-effaclar', 'ordinary-niacinamide', 'boj-glow-serum'],
    },
  ]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  if (!isOpen) return null;

  const quickPrompts = [
    { label: 'Oily & Blemish-prone Routine', prompt: 'Build me a 3-step routine for oily, blemish-prone skin with visible pores.' },
    { label: 'Glass Skin Glow', prompt: 'I want that glass skin glow. What serums fit combination skin?' },
    { label: 'Barrier Repair Under 400 EGP', prompt: 'My skin barrier feels irritated. Recommend gentle soothing products under 400 EGP.' },
  ];

  const handleSend = async (userText: string) => {
    if (!userText.trim()) return;

    const newMsgs: Message[] = [...messages, { role: 'user', text: userText }];
    setMessages(newMsgs);
    setInput('');
    setIsLoading(true);

    try {
      const apiRes = await postAuthenticatedJson<{
        text?: string;
        recommendedProductIds?: string[];
        messageEn?: string;
        messageAr?: string;
      }>(
        '/api/ai/routine',
        {
          prompt: userText,
          language,
        },
        { language, onAuthRequired: onOpenAuth }
      );

      const data = apiRes.data ?? {};

      if (apiRes.authRequired) {
        setMessages([
          ...newMsgs,
          {
            role: 'assistant',
            text:
              language === 'ar'
                ? 'يرجى تسجيل الدخول لاستخدام مستشارة الروتين بالذكاء الاصطناعي.'
                : 'Please sign in to use the AI routine assistant.',
            isError: true,
          },
        ]);
      } else if (apiRes.ok && data.text) {
        setMessages([
          ...newMsgs,
          {
            role: 'assistant',
            text: data.text,
            recommendedProductIds: Array.isArray(data.recommendedProductIds) ? data.recommendedProductIds : [],
          },
        ]);
      } else {
        const errorText =
          language === 'ar'
            ? data.messageAr || 'عذراً، خدمة الذكاء الاصطناعي غير متاحة حالياً لعدم تفعيل مفتاح الخادم أو تعذر الاتصال. يرجى المحاولة لاحقاً أو تصفح المنتجات يدوياً.'
            : data.messageEn || 'Sorry, AI recommendation service is currently unavailable (server API key missing or unreachable). Please try again later or browse the catalog directly.';
        setMessages([
          ...newMsgs,
          {
            role: 'assistant',
            text: errorText,
            isError: true,
          },
        ]);
      }
    } catch {
      setMessages([
        ...newMsgs,
        {
          role: 'assistant',
          text:
            language === 'ar'
              ? 'تعذر الاتصال بخادم الذكاء الاصطناعي حالياً. يرجى التحقق من الاتصال والمحاولة مرة أخرى.'
              : 'Could not reach the AI service right now. Please check your connection and try again.',
          isError: true,
        },
      ]);
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-200"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`relative w-full max-w-2xl h-[600px] max-h-[90vh] rounded-3xl border shadow-2xl flex flex-col overflow-hidden ${
          isDark
            ? 'bg-[#1C2541] border-[#D4AF37]/30 text-[#F5F5F0]'
            : 'bg-white border-[#E5E5DF] text-[#0A1128] shadow-[0_12px_45px_rgba(10,17,40,0.12)]'
        }`}
      >
        {/* Header */}
        <div className={`flex items-center justify-between gap-2 px-4 sm:px-6 py-3.5 sm:py-4 border-b ${isDark ? 'bg-[#0A1128] border-slate-800' : 'bg-[#F5F5F0] border-[#E5E5DF]'}`}>
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-[#D4AF37] to-[#F3E5AB] p-0.5 flex items-center justify-center text-slate-950 shadow-md shrink-0">
              <Bot className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold font-serif-brand font-arabic truncate">
                  {language === 'ar' ? 'مستشارة ذوق للروتين' : 'Zawq AI Beauty Advisor'}
                </h3>
              </div>
              <p className="text-xs text-slate-400 truncate">
                {language === 'ar' ? 'ترشيحات مخصصة وتوافق المكونات مع بشرتكِ' : 'Smart discovery & personalized routine guidance'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 transition-colors cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Chat History Area */}
        <div className="flex-1 overflow-y-auto p-4 sm:p-6 space-y-4">
          {messages.map((m, idx) => (
            <div
              key={idx}
              className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
            >
              <div
                className={`max-w-[85%] sm:max-w-[80%] rounded-2xl p-4 text-xs sm:text-sm leading-relaxed ${
                  m.role === 'user'
                    ? 'bg-[#D4AF37] text-slate-950 font-semibold'
                    : m.isError
                    ? 'bg-rose-500/10 border border-rose-500/30 text-rose-400'
                    : isDark
                    ? 'bg-[#0A1128] border border-slate-800 text-slate-200'
                    : 'bg-[#F5F5F0] border border-[#E5E5DF] text-[#0A1128]'
                }`}
              >
                <p className="font-arabic">{m.text}</p>

                {m.recommendedProductIds && m.recommendedProductIds.length > 0 && (
                  <div className="mt-4 pt-3 border-t border-slate-700/40">
                    <span className={`text-[11px] font-bold uppercase tracking-wider block mb-2 ${isDark ? 'text-[#D4AF37]' : 'text-[#8C6D1F]'}`}>
                      {language === 'ar' ? 'ترشيحات الكتالوج المناسبة لكِ:' : 'Suggested Catalog Matches:'}
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mb-3">
                      {deduplicateProductIdsCanonical(m.recommendedProductIds).map((pId) => {
                        const prod = findProductByIdOrAlias(products, pId);
                        if (!prod) return null;
                        return (
                          <div
                            key={prod.id}
                            className={`flex items-center gap-2.5 p-2 rounded-xl border ${
                              isDark ? 'bg-[#10192d] border-slate-800' : 'bg-white border-[#E5E5DF]'
                            }`}
                          >
                            {sanitizeImageUrl(prod.imageUrl) ? (
                              <img
                                src={sanitizeImageUrl(prod.imageUrl)}
                                alt={prod.name}
                                className="w-9 h-9 rounded-lg object-cover shrink-0"
                                referrerPolicy="no-referrer"
                              />
                            ) : (
                              <div className="w-9 h-9 rounded-lg shrink-0 bg-[#EFEAE0]/10 flex items-center justify-center">
                                <Sparkles className="w-4 h-4 text-[#D4AF37]/70" />
                              </div>
                            )}
                            <div className="min-w-0 flex-1">
                              <p className="text-[11px] font-bold truncate">
                                {prod.name}
                              </p>
                              <p className={`text-[10px] font-mono font-bold ${isDark ? 'text-[#D4AF37]' : 'text-[#8C6D1F]'}`}>
                                {typeof prod.priceEgp === 'number' && prod.priceEgp > 0
                                  ? `${prod.size ? `${prod.size} · ` : ''}${prod.priceEgp} EGP${prod.priceVerified ? '' : language === 'ar' ? ' (تقديري)' : ' (est.)'}`
                                  : prod.size || 'Unavailable'}
                              </p>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        onClick={() => {
                          const matchedProds = resolveProductsUniqueByIds(
                            products,
                            m.recommendedProductIds || []
                          );
                          onLoadIntoRankBoard(matchedProds);
                          onClose();
                        }}
                        className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#D4AF37] text-slate-950 font-bold text-xs shadow hover:brightness-105 transition-all cursor-pointer"
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>{language === 'ar' ? 'إرسال للوحة التقييم' : 'Load into Rank Board'}</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>
          ))}

          {isLoading && (
            <div className={`flex items-center gap-2 p-3 rounded-2xl border text-xs max-w-xs ${isDark ? 'bg-[#0A1128] border-slate-800 text-slate-400' : 'bg-[#F5F5F0] border-[#E5E5DF] text-slate-600'}`}>
              <Sparkles className="w-4 h-4 text-[#D4AF37] animate-spin" />
              <span>Analyzing skincare ingredients & building routine...</span>
            </div>
          )}
        </div>

        {/* Quick Suggestion Pills */}
        <div className={`px-4 py-2 border-t overflow-x-auto no-scrollbar ${isDark ? 'border-slate-800 bg-[#0A1128]/60' : 'border-[#E5E5DF] bg-[#F5F5F0]'}`}>
          <div className="flex items-center gap-2 min-w-max">
            {quickPrompts.map((qp, idx) => (
              <button
                key={idx}
                onClick={() => handleSend(qp.prompt)}
                className={`px-3 py-1 rounded-full border text-[11px] transition-colors cursor-pointer ${
                  isDark
                    ? 'bg-[#10192d] hover:bg-[#15233d] border-slate-700 text-slate-300'
                    : 'bg-white hover:bg-slate-100 border-[#E5E5DF] text-slate-700'
                }`}
              >
                {qp.label}
              </button>
            ))}
          </div>
        </div>

        {/* Input Bar */}
        <div className={`p-4 border-t ${isDark ? 'bg-[#0A1128] border-slate-800' : 'bg-white border-[#E5E5DF]'}`}>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              handleSend(input);
            }}
            className="flex items-center gap-2"
          >
            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                language === 'ar'
                  ? 'اكتبي نوع بشرتكِ أو المنتج الذي ترغبين في استكشافه...'
                  : 'Ask about a routine, skin concern, or ingredient...'
              }
              className={`flex-1 min-w-0 text-xs sm:text-sm px-3.5 sm:px-4 py-3 rounded-xl border focus:border-[#D4AF37] focus:outline-none ${
                isDark
                  ? 'bg-[#10192d] text-slate-100 border-slate-700 placeholder:text-slate-500'
                  : 'bg-[#F5F5F0] text-[#0A1128] border-[#E5E5DF] placeholder:text-slate-400'
              }`}
            />
            <button
              type="submit"
              disabled={isLoading || !input.trim()}
              className={`p-3 rounded-xl font-bold transition-all shrink-0 ${
                input.trim()
                  ? 'bg-[#D4AF37] text-slate-950 hover:brightness-105 cursor-pointer shadow-md'
                  : 'opacity-40 cursor-not-allowed'
              }`}
            >
              <Send className={`w-4 h-4 ${language === 'ar' ? 'rotate-180' : ''}`} />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
