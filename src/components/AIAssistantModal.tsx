import React, { useState } from 'react';
import { X, Sparkles, Send, Bot, FlaskConical } from 'lucide-react';
import { Product } from '../types';

interface AIAssistantModalProps {
  isOpen: boolean;
  onClose: () => void;
  products: Product[];
  onOrderBox: (selectedProducts: Product[]) => void;
  onLoadIntoRankBoard: (products: Product[]) => void;
  language: 'en' | 'ar';
  theme: 'dark' | 'light';
}

interface Message {
  role: 'assistant' | 'user';
  text: string;
  recommendedProductIds?: string[];
}

export const AIAssistantModal: React.FC<AIAssistantModalProps> = ({
  isOpen,
  onClose,
  products,
  onOrderBox,
  onLoadIntoRankBoard,
  language,
  theme,
}) => {
  const isDark = theme === 'dark';
  const [messages, setMessages] = useState<Message[]>([
    {
      role: 'assistant',
      text:
        language === 'ar'
          ? 'مرحباً بكِ في مساعد ذوق الذكي! 🌿 أنا هنا لمساعدتكِ في تفادي مخاطر الشراء الأعمى. أخبريني بنوع بشرتكِ أو مشاكلكِ (مثل حب الشباب، الجفاف، أو الرغبة في مظهر البشرة الزجاجية)، وسأقوم بتركيب بوكس عينات مخصص (2ml - 5ml) لتجربته بربع التكلفة!'
          : 'Welcome to Zawq AI Beauty Concierge! 🌿 I help you eliminate the risk of blind buying expensive full bottles. Tell me your skin type or goals (e.g. oily/acne-prone, dullness, barrier repair), and I will build a tailored 2ml–5ml discovery sample box for you.',
      recommendedProductIds: ['lrp-effaclar', 'ordinary-niacinamide', 'boj-glow-serum'],
    },
  ]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);

  if (!isOpen) return null;

  const quickPrompts = [
    { label: 'Oily & Acne-prone Routine', prompt: 'Build me a 3-step sample box for oily, acne-prone skin with large pores.' },
    { label: 'Glass Skin Glow', prompt: 'I want that viral Korean glass skin glow. What serums should I sample?' },
    { label: 'Barrier Repair Under 200 EGP', prompt: 'My skin barrier is irritated. Recommend gentle soothing samples under 200 EGP.' },
  ];

  const handleSend = async (userText: string) => {
    if (!userText.trim()) return;

    const newMsgs: Message[] = [...messages, { role: 'user', text: userText }];
    setMessages(newMsgs);
    setInput('');
    setIsLoading(true);

    try {
      const response = await fetch('/api/ai/routine', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prompt: userText,
          language,
        }),
      });

      if (response.ok) {
        const data = await response.json();
        setMessages([
          ...newMsgs,
          {
            role: 'assistant',
            text: data.text,
            recommendedProductIds: data.recommendedProductIds || ['lrp-effaclar', 'ordinary-niacinamide'],
          },
        ]);
      } else {
        throw new Error('API request failed');
      }
    } catch {
      const lower = userText.toLowerCase();
      let matchedIds = ['lrp-effaclar', 'ordinary-niacinamide'];

      if (lower.includes('glass') || lower.includes('glow') || lower.includes('korean')) {
        matchedIds = ['boj-glow-serum', 'cosrx-snail-96', 'ordinary-hyaluronic'];
      } else if (lower.includes('barrier') || lower.includes('dry') || lower.includes('sensitive')) {
        matchedIds = ['lrp-cicaplast-baume', 'cerave-hydrating-serum', 'ordinary-hyaluronic'];
      } else if (lower.includes('antioxidant') || lower.includes('vitamin c') || lower.includes('aging')) {
        matchedIds = ['skinceuticals-ce-ferulic', 'boj-glow-serum', 'ordinary-niacinamide'];
      }

      setMessages([
        ...newMsgs,
        {
          role: 'assistant',
          text:
            language === 'ar'
              ? `بناءً على طلبكِ، قمت باختيار هذه التوليفة المثالية لاختبارها بعينات 2ml قبل شراء الحجم الكامل:`
              : `Based on your skin profile, I recommend testing these 3 targeted mini-samples (2ml each) before committing to full bottles:`,
          recommendedProductIds: matchedIds,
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
        <div className={`flex items-center justify-between px-6 py-4 border-b ${isDark ? 'bg-[#0A1128] border-slate-800' : 'bg-[#F5F5F0] border-[#E5E5DF]'}`}>
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-[#D4AF37] to-[#F3E5AB] p-0.5 flex items-center justify-center text-slate-950 shadow-md">
              <Bot className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h3 className="text-base font-bold font-serif-brand font-arabic">
                  {language === 'ar' ? 'مساعد ذوق الذكي لاختيار العينات' : 'Zawq AI Beauty Concierge'}
                </h3>
                <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-500 border border-emerald-500/20 font-mono">
                  Gemini Flash 3.8
                </span>
              </div>
              <p className="text-xs text-slate-400">
                {language === 'ar' ? 'تصميم روتينكِ وتجربة عينات 2ml بأقل تكلفة' : 'Smart discovery & personalized sample box curation'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-600 transition-colors cursor-pointer"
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
                    : isDark
                    ? 'bg-[#0A1128] border border-slate-800 text-slate-200'
                    : 'bg-[#F5F5F0] border border-[#E5E5DF] text-[#0A1128]'
                }`}
              >
                <p className="font-arabic">{m.text}</p>

                {m.recommendedProductIds && m.recommendedProductIds.length > 0 && (
                  <div className="mt-4 pt-3 border-t border-slate-700/40">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#D4AF37] block mb-2">
                      {language === 'ar' ? 'بوكس العينات المقترح (2ml Samples):' : 'Suggested 2ml Discovery Box:'}
                    </span>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 mb-3">
                      {m.recommendedProductIds.map((pId) => {
                        const prod = products.find((p) => p.id === pId);
                        if (!prod) return null;
                        return (
                          <div
                            key={prod.id}
                            className={`flex items-center gap-2.5 p-2 rounded-xl border ${
                              isDark ? 'bg-[#10192d] border-slate-800' : 'bg-white border-[#E5E5DF]'
                            }`}
                          >
                            <img
                              src={prod.imageUrl}
                              alt={prod.name}
                              className="w-9 h-9 rounded-lg object-cover"
                              referrerPolicy="no-referrer"
                            />
                            <div className="min-w-0 flex-1">
                              <p className="text-[11px] font-bold truncate">
                                {prod.name}
                              </p>
                              <p className="text-[10px] text-[#D4AF37] font-mono font-bold">
                                {prod.sampleSize} · {prod.samplePriceEgp} EGP
                              </p>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <button
                        onClick={() => {
                          const matchedProds = products.filter((p) =>
                            m.recommendedProductIds?.includes(p.id)
                          );
                          onOrderBox(matchedProds);
                          onClose();
                        }}
                        className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-[#D4AF37] text-slate-950 font-bold text-xs shadow hover:brightness-105 transition-all cursor-pointer"
                      >
                        <FlaskConical className="w-3.5 h-3.5" />
                        <span>{language === 'ar' ? 'طلب بوكس العينات المخفض' : 'Order This Sample Box'}</span>
                      </button>

                      <button
                        onClick={() => {
                          const matchedProds = products.filter((p) =>
                            m.recommendedProductIds?.includes(p.id)
                          );
                          onLoadIntoRankBoard(matchedProds);
                          onClose();
                        }}
                        className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border text-xs transition-colors cursor-pointer ${
                          isDark ? 'bg-slate-800 hover:bg-slate-700 text-slate-200 border-slate-700' : 'bg-white hover:bg-slate-100 text-[#0A1128] border-[#E5E5DF]'
                        }`}
                      >
                        <Sparkles className="w-3.5 h-3.5 text-[#D4AF37]" />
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
                  : 'Ask about a routine, skin concern, or 2ml sample box...'
              }
              className={`flex-1 text-xs sm:text-sm px-4 py-3 rounded-xl border focus:border-[#D4AF37] focus:outline-none ${
                isDark
                  ? 'bg-[#10192d] text-slate-100 border-slate-700 placeholder:text-slate-500'
                  : 'bg-[#F5F5F0] text-[#0A1128] border-[#E5E5DF] placeholder:text-slate-400'
              }`}
            />
            <button
              type="submit"
              disabled={isLoading || !input.trim()}
              className={`p-3 rounded-xl font-bold transition-all ${
                input.trim()
                  ? 'bg-[#D4AF37] text-slate-950 hover:brightness-105 cursor-pointer shadow-md'
                  : 'opacity-40 cursor-not-allowed'
              }`}
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </div>
      </div>
    </div>
  );
};
