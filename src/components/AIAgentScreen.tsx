import React, { useState, useEffect } from 'react';
import { ArrowLeft, Sparkles, Send, Mic, MoreVertical, Search, ShoppingBag, Box, Plus, Check, ShoppingCart, Video, Camera, CheckCircle2, XCircle, RotateCcw, Sprout, ArrowRight, ShieldCheck, Play, HelpCircle, Heart, Info, ThumbsUp } from 'lucide-react';
import confetti from 'canvas-confetti';
import { Product } from '../types';

interface AIAgentScreenProps {
  products: Product[];
  onBack: () => void;
  onOrderSampleBox: (boxProducts: Product[]) => void;
  onAddEcoPoints: (points: number) => void;
  userEcoPoints: number;
  language: 'en' | 'ar';
  theme: 'dark' | 'light';
}

type AgentSubView = 'concierge' | 'thinking' | 'recycling';

interface ChatMessage {
  id: string;
  sender: 'concierge' | 'user';
  text: string;
  chips?: string[];
  recommendations?: CuratedRoutineItem[];
  timestamp: string;
}

interface CuratedRoutineItem {
  id: string;
  name: string;
  brand: string;
  size: string;
  priceEgp: number;
  image: string;
  whyChosen: string;
  whyChosenAr: string;
}

export const AIAgentScreen: React.FC<AIAgentScreenProps> = ({
  products,
  onBack,
  onOrderSampleBox,
  onAddEcoPoints,
  userEcoPoints,
  language,
  theme,
}) => {
  const isDark = theme === 'dark';
  const [activeSubView, setActiveSubView] = useState<AgentSubView>('concierge');
  const [inputMessage, setInputMessage] = useState('');
  const [thinkingStep, setThinkingStep] = useState<number>(3);
  const [isScanningVideo, setIsScanningVideo] = useState(false);
  const [recyclingVerified, setRecyclingVerified] = useState<boolean | null>(null);
  const [isAddedToCart, setIsAddedToCart] = useState(false);

  // User consultation state for clarification
  const [consultationStep, setConsultationStep] = useState<'greet' | 'skinType' | 'concern' | 'result'>('greet');
  const [selectedSkinType, setSelectedSkinType] = useState<string>('');
  const [selectedConcern, setSelectedConcern] = useState<string>('');

  // Curated items with "Why I chose this for you"
  const curatedRoutine: CuratedRoutineItem[] = [
    {
      id: 'ord-niacinamide',
      name: 'Niacinamide 10% + Zinc 1%',
      brand: 'The Ordinary',
      size: '5ml Sample',
      priceEgp: 50,
      image: '/src/assets/images/product_ordinary_niacinamide_1792766348241.jpg',
      whyChosen: 'Because it controls excess T-zone oil without drying your cheeks, perfect for Egyptian summer heat.',
      whyChosenAr: 'اخترتهولك عشان بينظم إفراز دهون الـ T-Zone بدون جفاف الخدود، ممتاز جداً في حر وصيف مصر.',
    },
    {
      id: 'cosrx-snail',
      name: 'Advanced Snail 96 Mucin Power Essence',
      brand: 'COSRX',
      size: '5ml Sample',
      priceEgp: 50,
      image: '/src/assets/images/moisturizer_cream_jar_1792766388410.jpg',
      whyChosen: 'Because it repairs the skin moisture barrier and calms redness from sun exposure.',
      whyChosenAr: 'لأنه بيرمم حاجز البشرة المتضرر وبيهدي الاحمرار وحروق الشمس فورياً بقوام خفيف.',
    },
    {
      id: 'lrp-effaclar',
      name: 'Effaclar Ultra Concentrated Serum',
      brand: 'La Roche-Posay',
      size: '5ml Sample',
      priceEgp: 50,
      image: '/src/assets/images/product_effaclar_blue_serum_1792766347482.jpg',
      whyChosen: 'Because its gentle LHA + Salicylic acid clarifies clogged pores without stripping healthy oils.',
      whyChosenAr: 'لأن تركيبة الـ LHA وحمض الساليسيليك بتنظف المسام من العمق بدون ما تجرد البشرة من زيوتها الطبيعية.',
    },
  ];

  // Conversation history
  const [chatHistory, setChatHistory] = useState<ChatMessage[]>([
    {
      id: 'msg-1',
      sender: 'concierge',
      text:
        language === 'ar'
          ? 'أهلاً بيكي يا قمر في كونسيرج ذوق! 🌸 أنا مستشاركِ الجمالي الشخصي. عشان أرشحلك روتين عينات 2ml دقيق يوفر فلوسك وما يسببلكيش أي تحسس، قوليلي إيه هو نوع بشرتكِ الأساسي؟'
          : "Hello, welcome to Zawq Concierge! 🌸 I am your Personal Beauty Advisor. Before recommending samples, let me ask: What is your primary skin type so I can tailor the routine safely?",
      chips: ['Oily / دهنية', 'Dry / جافة', 'Combination / مختلطة', 'Sensitive / حساسة'],
      timestamp: 'Just now',
    },
  ]);

  const handleChipClick = (chip: string) => {
    // 1. Add user message
    const userMsg: ChatMessage = {
      id: `user-${Date.now()}`,
      sender: 'user',
      text: chip,
      timestamp: 'Just now',
    };

    setChatHistory((prev) => [...prev, userMsg]);

    if (!selectedSkinType) {
      setSelectedSkinType(chip);
      setConsultationStep('concern');
      setTimeout(() => {
        const reply: ChatMessage = {
          id: `reply-${Date.now()}`,
          sender: 'concierge',
          text:
            language === 'ar'
              ? `تمام يا جميلة! اخترتي (${chip}). إيه المشكلة الأساسية اللي حابة تركز عليها في الروتين؟`
              : `Wonderful choice (${chip})! What is your main concern or priority you want to focus on?`,
          chips: [
            language === 'ar' ? 'علاج الحبوب والمسام' : 'Acne & Pores',
            language === 'ar' ? 'تفتيح ونضارة' : 'Glow & Brightening',
            language === 'ar' ? 'ترطيب وترميم الحاجز' : 'Barrier & Hydration',
            language === 'ar' ? 'مقاومة التجاعيد' : 'Anti-Aging',
          ],
          timestamp: 'Just now',
        };
        setChatHistory((prev) => [...prev, reply]);
      }, 700);
    } else if (!selectedConcern) {
      setSelectedConcern(chip);
      setConsultationStep('result');
      setTimeout(() => {
        const reply: ChatMessage = {
          id: `reply-${Date.now()}`,
          sender: 'concierge',
          text:
            language === 'ar'
              ? `ممتاز جداً! صممتلك بوكس استكشاف ذوق المخصص (3 عينات 5ml لكل منتج) بقيمة 150 جنيه فقط بدل ما تدفعي 2,400 جنيه في العبوات الكبيرة! شوفي التوصيات مع سبب اختيار كل منتج ليكي:`
              : `Perfection! I have curated your custom Zawq Discovery Box (3 x 5ml samples) for just 150 EGP instead of 2,400 EGP for full sizes! Here is why I chose each formula for you:`,
          recommendations: curatedRoutine,
          chips: [
            language === 'ar' ? 'أضف البوكس للحقيبة (150 ج.م)' : 'Add Box to Cart (150 EGP)',
            language === 'ar' ? 'طريقة إعادة التدوير لكسب النقاط' : 'How to Recycle & Earn Points',
            language === 'ar' ? 'ترشيح عطر مناسب' : 'Recommend a Perfume',
          ],
          timestamp: 'Just now',
        };
        setChatHistory((prev) => [...prev, reply]);
      }, 900);
    } else {
      if (chip.includes('Cart') || chip.includes('البوكس')) {
        handleAddToCart();
      } else if (chip.includes('Recycle') || chip.includes('التدوير')) {
        setActiveSubView('recycling');
      } else {
        // general response
        setTimeout(() => {
          setChatHistory((prev) => [
            ...prev,
            {
              id: `reply-${Date.now()}`,
              sender: 'concierge',
              text:
                language === 'ar'
                  ? 'طلبكِ أوامر! كونسيرج ذوق دايماً معاكي لاختيار أنسب العطور والمنتجات الخالية من القسوة.'
                  : 'You got it! Zawq Concierge is always ready to refine your scent & skincare selections.',
              timestamp: 'Just now',
            },
          ]);
        }, 500);
      }
    }
  };

  const handleSendMessage = (e: React.FormEvent) => {
    e.preventDefault();
    if (!inputMessage.trim()) return;
    const msg = inputMessage;
    setInputMessage('');

    setChatHistory((prev) => [
      ...prev,
      {
        id: `user-${Date.now()}`,
        sender: 'user',
        text: msg,
        timestamp: 'Just now',
      },
    ]);

    if (msg.toLowerCase().includes('recycle') || msg.toLowerCase().includes('تدوير')) {
      setActiveSubView('recycling');
      return;
    }

    // Interactive thinking simulation
    setTimeout(() => {
      setChatHistory((prev) => [
        ...prev,
        {
          id: `reply-${Date.now()}`,
          sender: 'concierge',
          text:
            language === 'ar'
              ? `فهمت قصدك تماماً بخصوص "${msg}". كونسيرج ذوق بيحلل المكونات وقاعدة بيانات 1,200 عينة متوفرة في مصر...`
              : `I completely understand regarding "${msg}". Zawq Concierge is cross-matching ingredients across 1,200 active Egyptian beauty samples...`,
          chips: ['Oily / دهنية', 'Combination / مختلطة', 'Dry / جافة'],
          timestamp: 'Just now',
        },
      ]);
    }, 700);
  };

  const handleAddToCart = () => {
    setIsAddedToCart(true);
    confetti({
      particleCount: 80,
      spread: 70,
      origin: { y: 0.6 },
      colors: ['#D4AF37', '#F3E5AB', '#FFFFFF'],
    });

    const boxProds = products.slice(0, 3);
    onOrderSampleBox(boxProds);
  };

  const startRecycleScan = () => {
    setIsScanningVideo(true);
    setRecyclingVerified(null);

    setTimeout(() => {
      setIsScanningVideo(false);
      setRecyclingVerified(true);
      onAddEcoPoints(50);
      confetti({
        particleCount: 90,
        spread: 80,
        origin: { y: 0.5 },
        colors: ['#10B981', '#34D399', '#D4AF37'],
      });
    }, 2800);
  };

  return (
    <div className="w-full max-w-4xl mx-auto px-3 sm:px-6 py-4 animate-in fade-in duration-300">
      {/* Top Experience Sub-navigation Bar */}
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6 bg-[#0E162E] border border-slate-800 rounded-2xl p-2 text-xs font-semibold">
        <button
          onClick={onBack}
          className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-slate-300 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>{language === 'ar' ? 'الرجوع للمتجر' : 'Exit Concierge'}</span>
        </button>

        {/* 3 Screen Switcher */}
        <div className="flex items-center gap-1 bg-[#090E21] p-1 rounded-xl border border-slate-800">
          <button
            onClick={() => setActiveSubView('concierge')}
            className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
              activeSubView === 'concierge'
                ? 'bg-[#D4AF37] text-slate-950 font-bold'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            {language === 'ar' ? '1. كونسيرج ذوق' : '1. Zawq Concierge'}
          </button>
          <button
            onClick={() => setActiveSubView('thinking')}
            className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
              activeSubView === 'thinking'
                ? 'bg-[#D4AF37] text-slate-950 font-bold'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            {language === 'ar' ? '2. تفكير المستشار والبوكس' : '2. Routine Box'}
          </button>
          <button
            onClick={() => setActiveSubView('recycling')}
            className={`px-3 py-1.5 rounded-lg transition-all cursor-pointer ${
              activeSubView === 'recycling'
                ? 'bg-[#D4AF37] text-slate-950 font-bold'
                : 'text-slate-400 hover:text-white'
            }`}
          >
            {language === 'ar' ? '3. التحقق من التدوير' : '3. Recycling (+50 pts)'}
          </button>
        </div>

        {/* User Eco Points badge */}
        <div className="flex items-center gap-1.5 px-3 py-1 bg-emerald-950/60 border border-emerald-500/40 rounded-full text-emerald-400">
          <Sprout className="w-3.5 h-3.5" />
          <span>{userEcoPoints} Eco Points</span>
        </div>
      </div>

      {/* SUB-VIEW 1: ZAWQ CONCIERGE (PERSONAL BEAUTY ADVISOR) */}
      {activeSubView === 'concierge' && (
        <div className="max-w-xl mx-auto rounded-[38px] border border-slate-700/80 bg-[#070D1E] shadow-2xl p-5 sm:p-6 relative overflow-hidden flex flex-col justify-between min-h-[680px]">
          {/* Header */}
          <div className="flex items-center justify-between text-xs text-slate-400 pb-3 border-b border-slate-800/80">
            <button onClick={onBack} className="p-1 hover:text-white cursor-pointer">
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-2">
              <span className="font-serif-brand font-bold text-lg text-[#D4AF37]">Zawq Concierge</span>
              <span className="text-[10px] text-slate-300 font-arabic font-semibold">
                مستشاركِ الجمالي الشخصي
              </span>
              <span className="px-2 py-0.5 rounded-full bg-[#D4AF37]/20 border border-[#D4AF37]/30 text-[#D4AF37] text-[9px] font-bold">
                PRO
              </span>
            </div>
            <button className="p-1 hover:text-white cursor-pointer">
              <MoreVertical className="w-4 h-4" />
            </button>
          </div>

          {/* Conversation Feed */}
          <div className="flex-1 overflow-y-auto py-4 space-y-4 pr-1">
            {chatHistory.map((msg) => (
              <div
                key={msg.id}
                className={`flex flex-col ${
                  msg.sender === 'user' ? 'items-end' : 'items-start'
                } animate-in fade-in duration-300`}
              >
                {/* Bubble */}
                <div
                  className={`max-w-[90%] rounded-2xl p-3.5 text-xs leading-relaxed ${
                    msg.sender === 'user'
                      ? 'bg-[#1C2C5E] text-white rounded-tr-none border border-[#D4AF37]/30 font-medium'
                      : 'bg-[#0E1736] text-slate-200 rounded-tl-none border border-slate-700/80 shadow-lg'
                  }`}
                >
                  {msg.sender === 'concierge' && (
                    <div className="flex items-center gap-1.5 text-[10px] font-bold text-[#D4AF37] mb-1">
                      <Sparkles className="w-3 h-3" />
                      <span>Zawq Concierge • كونسيرج ذوق</span>
                    </div>
                  )}
                  <p className="font-arabic whitespace-pre-line">{msg.text}</p>

                  {/* Recommendation Cards if attached */}
                  {msg.recommendations && (
                    <div className="mt-3.5 space-y-2.5 pt-2 border-t border-slate-700/60">
                      {msg.recommendations.map((item) => (
                        <div
                          key={item.id}
                          className="p-3 rounded-xl bg-[#090F24] border border-[#D4AF37]/30 flex flex-col gap-2"
                        >
                          <div className="flex items-center gap-2.5">
                            <div className="w-12 h-14 rounded-lg overflow-hidden bg-slate-900 border border-slate-700 shrink-0">
                              <img src={item.image} alt={item.name} className="w-full h-full object-cover" />
                            </div>
                            <div className="flex-1 min-w-0">
                              <span className="text-[10px] text-[#D4AF37] font-bold uppercase tracking-wider">
                                {item.brand}
                              </span>
                              <h5 className="text-xs font-bold text-white truncate">{item.name}</h5>
                              <span className="text-[10px] text-slate-400 font-mono">
                                {item.size} • 50 EGP
                              </span>
                            </div>
                          </div>

                          {/* Requirement: "Why I chose this for you" */}
                          <div className="bg-[#121B38] p-2 rounded-lg border border-slate-700/60 text-[11px] font-arabic">
                            <span className="font-bold text-[#D4AF37] block mb-0.5 flex items-center gap-1">
                              <Info className="w-3 h-3 text-[#D4AF37]" />
                              <span>{language === 'ar' ? 'ليه اخترتلك المنتج ده:' : 'Why I chose this for you:'}</span>
                            </span>
                            <span className="text-slate-300">
                              {language === 'ar' ? item.whyChosenAr : item.whyChosen}
                            </span>
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Quick Reply Chips */}
                {msg.chips && msg.chips.length > 0 && (
                  <div className="flex flex-wrap gap-1.5 mt-2.5 max-w-[95%]">
                    {msg.chips.map((chip, idx) => (
                      <button
                        key={idx}
                        onClick={() => handleChipClick(chip)}
                        className="px-3 py-1.5 rounded-full text-xs font-medium bg-[#141F40] hover:bg-[#D4AF37] hover:text-slate-950 text-slate-200 border border-slate-700/80 hover:border-[#D4AF37] transition-all cursor-pointer font-arabic"
                      >
                        {chip}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>

          {/* Input Bar */}
          <form onSubmit={handleSendMessage} className="relative flex items-center pt-2">
            <input
              type="text"
              value={inputMessage}
              onChange={(e) => setInputMessage(e.target.value)}
              placeholder={
                language === 'ar'
                  ? 'اكتبي سؤالك لكونسيرج ذوق (مثال: عندي مسام واسعة في الصيف)...'
                  : 'Ask Zawq Concierge (e.g., How to treat summer texture)...'
              }
              className="w-full py-3.5 pl-4 pr-20 bg-[#0E1736] border border-slate-700 rounded-full text-xs text-white placeholder:text-slate-500 focus:outline-none focus:border-[#D4AF37]"
            />
            <button
              type="button"
              className="absolute right-11 p-2 text-slate-400 hover:text-white cursor-pointer"
              title="Voice Input"
            >
              <Mic className="w-4 h-4" />
            </button>
            <button
              type="submit"
              className="absolute right-1.5 w-8 h-8 rounded-full bg-gradient-to-r from-[#D4AF37] to-[#E2C366] text-slate-950 flex items-center justify-center font-bold hover:brightness-110 transition-all cursor-pointer shadow-md"
            >
              <ArrowRight className="w-4 h-4" />
            </button>
          </form>
        </div>
      )}

      {/* SUB-VIEW 2: AGENT THINKING & BOX */}
      {activeSubView === 'thinking' && (
        <div className="max-w-md mx-auto rounded-[38px] border border-slate-700/80 bg-[#070D1E] shadow-2xl p-6 relative overflow-hidden flex flex-col justify-between min-h-[660px]">
          {/* Header */}
          <div className="flex items-center justify-between text-xs text-slate-400 pb-2 border-b border-slate-800/60">
            <button onClick={() => setActiveSubView('concierge')} className="p-1 hover:text-white cursor-pointer">
              <ArrowLeft className="w-4 h-4" />
            </button>
            <div className="flex items-center gap-1.5">
              <span className="font-serif-brand font-bold text-base text-[#D4AF37]">Zawq Concierge</span>
              <span className="px-1.5 py-0.5 rounded-full bg-[#D4AF37]/20 text-[#D4AF37] text-[10px] font-bold">
                Routine Box
              </span>
            </div>
            <button className="p-1 hover:text-white cursor-pointer">
              <MoreVertical className="w-4 h-4" />
            </button>
          </div>

          {/* Stepper Card */}
          <div className="rounded-2xl border border-[#D4AF37]/40 bg-[#0B132B]/90 p-4 shadow-lg backdrop-blur-sm my-3">
            <div className="flex items-center gap-2 mb-3">
              <Sparkles className="w-3.5 h-3.5 text-[#D4AF37]" />
              <span className="text-xs font-bold text-[#D4AF37]">Concierge Reasoning Pipeline</span>
            </div>

            <div className="grid grid-cols-3 gap-2 relative">
              <div className="flex flex-col items-center text-center">
                <div className="w-12 h-12 rounded-full border border-[#D4AF37] bg-[#D4AF37]/15 text-[#D4AF37] flex items-center justify-center mb-1.5">
                  <Search className="w-5 h-5" />
                </div>
                <span className="text-[10px] font-medium text-slate-300">1. Analyzing skin type</span>
                <Check className="w-3.5 h-3.5 text-emerald-400 stroke-[3] mt-1" />
              </div>

              <div className="flex flex-col items-center text-center">
                <div className="w-12 h-12 rounded-full border border-[#D4AF37] bg-[#D4AF37]/15 text-[#D4AF37] flex items-center justify-center mb-1.5">
                  <ShoppingBag className="w-5 h-5" />
                </div>
                <span className="text-[10px] font-medium text-slate-300">2. Searching products</span>
                <Check className="w-3.5 h-3.5 text-emerald-400 stroke-[3] mt-1" />
              </div>

              <div className="flex flex-col items-center text-center">
                <div className="w-12 h-12 rounded-full border border-[#D4AF37] bg-[#D4AF37]/15 text-[#D4AF37] flex items-center justify-center mb-1.5">
                  <Box className="w-5 h-5" />
                </div>
                <span className="text-[10px] font-medium text-slate-300">3. Curating box</span>
                <Check className="w-3.5 h-3.5 text-emerald-400 stroke-[3] mt-1" />
              </div>
            </div>
          </div>

          {/* Curated Box */}
          <div className="rounded-2xl border border-slate-700/80 bg-[#0F1836] p-4 shadow-xl mb-3 space-y-3">
            <div className="flex items-center justify-between">
              <div>
                <h4 className="text-xs font-bold text-white font-arabic">Personalized Glow Routine</h4>
                <p className="text-[10px] text-slate-400">3 Curated 5ml Samples</p>
              </div>
              <span className="px-2 py-0.5 rounded-full bg-[#D4AF37]/20 border border-[#D4AF37]/40 text-[#D4AF37] text-[10px] font-bold">
                150 EGP
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {curatedRoutine.map((p, idx) => (
                <div
                  key={p.id}
                  className="rounded-xl border border-slate-700/60 bg-[#070D1E] p-2 relative flex flex-col justify-between"
                >
                  <div className="w-full h-16 rounded-lg overflow-hidden bg-slate-900 mb-1.5 relative">
                    <img src={p.image} alt={p.name} className="w-full h-full object-cover" />
                    <div className="absolute top-1 right-1 w-4 h-4 rounded-full bg-[#D4AF37] text-slate-950 flex items-center justify-center text-[10px] font-bold shadow-sm">
                      <Check className="w-2.5 h-2.5 stroke-[3]" />
                    </div>
                  </div>
                  <div>
                    <h5 className="text-[10px] font-bold text-white truncate">{p.brand}</h5>
                    <p className="text-[9px] text-slate-400 line-clamp-1">{p.name}</p>
                    <span className="text-[9px] text-[#D4AF37] font-semibold mt-1 block">50 EGP</span>
                  </div>
                </div>
              ))}
            </div>

            {/* Footer with Price and Add to Cart */}
            <div className="flex items-center justify-between pt-2 border-t border-slate-800">
              <div>
                <span className="text-[10px] text-slate-400 block">Total Price (Samples)</span>
                <span className="text-sm font-bold text-[#D4AF37] font-mono">150 EGP</span>
              </div>

              <button
                onClick={handleAddToCart}
                disabled={isAddedToCart}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E2C366] text-slate-950 font-bold text-xs shadow-md shadow-[#D4AF37]/25 hover:brightness-110 active:scale-[0.98] transition-all flex items-center gap-1.5 cursor-pointer"
              >
                <ShoppingCart className="w-3.5 h-3.5" />
                <span>{isAddedToCart ? 'Added to Box! ✨' : 'Add to Cart'}</span>
              </button>
            </div>
          </div>

          <button
            onClick={() => setActiveSubView('concierge')}
            className="w-full py-2.5 rounded-xl border border-slate-700 text-xs font-semibold text-slate-300 hover:text-white hover:bg-slate-800 transition-colors cursor-pointer"
          >
            Ask Concierge more questions
          </button>
        </div>
      )}

      {/* SUB-VIEW 3: RECYCLING VERIFICATION SCREEN */}
      {activeSubView === 'recycling' && (
        <div className="max-w-md mx-auto rounded-[38px] border border-slate-700/80 bg-[#070D1E] shadow-2xl p-6 relative overflow-hidden flex flex-col justify-between min-h-[660px]">
          {/* Header */}
          <div className="flex items-center justify-between text-xs text-slate-400 pb-2 border-b border-slate-800/60">
            <button onClick={() => setActiveSubView('concierge')} className="flex items-center gap-1.5 p-1 hover:text-white cursor-pointer">
              <ArrowLeft className="w-4 h-4" />
              <span className="font-semibold text-white">Recycling Verification</span>
            </button>
            <div className="flex items-center gap-1 px-2.5 py-1 rounded-full bg-emerald-950/70 border border-emerald-500/50 text-emerald-400 text-xs font-semibold">
              <Sprout className="w-3 h-3" />
              <span>Eco Points {userEcoPoints}</span>
            </div>
          </div>

          {/* Upload Card instruction */}
          <div className="text-center my-2 space-y-1">
            <div className="flex justify-center mb-1">
              <Video className="w-6 h-6 text-[#D4AF37]" />
            </div>
            <h3 className="text-sm font-bold text-white font-arabic">Upload your recycling video</h3>
            <p className="text-[11px] text-slate-400 max-w-xs mx-auto">
              Show the bottle being deposited into a Can Bank machine (5–10 seconds)
            </p>
          </div>

          {/* Video Player Frame with 00:05 timestamp and machine simulation */}
          <div className="rounded-2xl border border-slate-700/80 bg-slate-950 overflow-hidden relative shadow-inner aspect-[4/3] flex items-center justify-center">
            <img
              src="/src/assets/images/hero_skincare_bottles_stone_1792766346523.jpg"
              alt="Deposit into Can Bank machine"
              className="w-full h-full object-cover filter brightness-75"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/40" />

            {/* Timestamp Badge */}
            <div className="absolute top-3 left-3 px-2 py-0.5 rounded-md bg-black/60 border border-slate-700 text-white font-mono text-[10px] flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-rose-500 animate-ping" />
              <span>00:05</span>
            </div>

            {/* Smart target deposit bracket */}
            <div className="absolute inset-8 border-2 border-dashed border-[#D4AF37]/70 rounded-xl flex items-center justify-center pointer-events-none">
              <div className="text-[10px] font-mono text-[#D4AF37] bg-black/60 px-2 py-1 rounded-md">
                Can Bank Deposit Slot
              </div>
            </div>

            {!isScanningVideo && (
              <button
                onClick={startRecycleScan}
                className="absolute inset-0 m-auto w-12 h-12 rounded-full bg-[#D4AF37] text-slate-950 flex items-center justify-center shadow-xl hover:scale-110 transition-transform cursor-pointer"
                title="Start Scanning Video"
              >
                <Play className="w-5 h-5 fill-current ml-0.5" />
              </button>
            )}

            {isScanningVideo && (
              <div className="absolute inset-0 bg-black/50 backdrop-blur-[2px] flex flex-col items-center justify-center gap-2">
                <div className="w-12 h-12 rounded-full border-2 border-emerald-400 border-t-transparent animate-spin" />
                <span className="text-xs font-bold text-emerald-400 font-mono">
                  Scanning bottle deposit...
                </span>
              </div>
            )}
          </div>

          {/* Stepper: Detect bottle -> Check machine -> Verify */}
          <div className="my-2 space-y-2">
            <div className="flex items-center justify-between text-[10px] text-slate-400 px-1">
              <span className={isScanningVideo || recyclingVerified ? 'text-emerald-400 font-bold' : ''}>
                Detect bottle
              </span>
              <span className={recyclingVerified ? 'text-emerald-400 font-bold' : ''}>
                Check machine
              </span>
              <span className={recyclingVerified ? 'text-emerald-400 font-bold' : ''}>Verify</span>
            </div>

            <div className="h-1.5 w-full bg-slate-800 rounded-full overflow-hidden">
              <div
                className={`h-full transition-all duration-700 rounded-full ${
                  recyclingVerified
                    ? 'w-full bg-emerald-500'
                    : isScanningVideo
                    ? 'w-2/3 bg-[#D4AF37] animate-pulse'
                    : 'w-1/3 bg-slate-600'
                }`}
              />
            </div>
          </div>

          {/* Outcome Decision Cards */}
          <div className="grid grid-cols-2 gap-2.5">
            <div
              onClick={() => {
                setRecyclingVerified(true);
                onAddEcoPoints(50);
                confetti({
                  particleCount: 70,
                  spread: 60,
                  origin: { y: 0.6 },
                  colors: ['#10B981', '#34D399', '#D4AF37'],
                });
              }}
              className={`p-3.5 rounded-2xl border transition-all text-center flex flex-col items-center justify-between cursor-pointer ${
                recyclingVerified === true
                  ? 'border-emerald-500 bg-emerald-950/40 shadow-lg shadow-emerald-500/10'
                  : 'border-slate-800 bg-[#0E1733] hover:border-emerald-500/50'
              }`}
            >
              <div className="w-8 h-8 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center mb-1">
                <CheckCircle2 className="w-5 h-5" />
              </div>
              <h5 className="text-xs font-bold text-emerald-400">Verified!</h5>
              <span className="text-sm font-bold text-[#D4AF37] font-mono mt-0.5">+50 Eco Points</span>
              <p className="text-[9px] text-slate-400 mt-1 leading-tight">
                Thanks for making a difference!
              </p>
            </div>

            <div
              onClick={() => setRecyclingVerified(false)}
              className={`p-3.5 rounded-2xl border transition-all text-center flex flex-col items-center justify-between cursor-pointer ${
                recyclingVerified === false
                  ? 'border-rose-500 bg-rose-950/40 shadow-lg shadow-rose-500/10'
                  : 'border-slate-800 bg-[#0E1733] hover:border-rose-500/50'
              }`}
            >
              <div className="w-8 h-8 rounded-full bg-rose-500/20 text-rose-400 flex items-center justify-center mb-1">
                <XCircle className="w-5 h-5" />
              </div>
              <h5 className="text-xs font-bold text-rose-400">Video not clear</h5>
              <p className="text-[9px] text-slate-400 mt-0.5 leading-tight">
                We couldn't verify. Please try again with clear view.
              </p>
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  startRecycleScan();
                }}
                className="mt-1.5 px-3 py-1 rounded-lg bg-slate-800 hover:bg-slate-700 text-[10px] text-white font-semibold flex items-center gap-1"
              >
                <RotateCcw className="w-2.5 h-2.5" />
                <span>Try Again</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
