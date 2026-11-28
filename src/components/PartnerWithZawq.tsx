import React, { useState } from 'react';
import { ArrowRight, Users, Heart, BarChart3, Package, Megaphone, TrendingUp, Link as LinkIcon, Gift, Crown, Sprout, X, Info, Copy, Check, Mail } from 'lucide-react';

interface PartnerWithZawqProps {
  language: 'en' | 'ar';
  theme: 'dark' | 'light';
  onNavigateHome: () => void;
}

export const PartnerWithZawq: React.FC<PartnerWithZawqProps> = ({
  language,
  theme,
  onNavigateHome,
}) => {
  const isDark = theme === 'dark';
  const [isContactModalOpen, setIsContactModalOpen] = useState(false);
  const [selectedModel, setSelectedModel] = useState<string>('Featured Brand Collection');
  const [draftReady, setDraftReady] = useState(false);
  const [copiedDraft, setCopiedDraft] = useState(false);

  // Form states
  const [brandName, setBrandName] = useState('');
  const [contactName, setContactName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [notes, setNotes] = useState('');

  const handleOpenContact = (model = 'Featured Brand Collection') => {
    setSelectedModel(model);
    setDraftReady(false);
    setCopiedDraft(false);
    setIsContactModalOpen(true);
  };

  const handleSubmitForm = (e: React.FormEvent) => {
    e.preventDefault();
    setDraftReady(true);
    setCopiedDraft(false);
  };

  const inquirySummaryText = [
    `Partnership Model: ${selectedModel}`,
    `Brand Name: ${brandName.trim()}`,
    `Contact Person: ${contactName.trim()}`,
    `Work Email: ${email.trim()}`,
    `Phone / WhatsApp: ${phone.trim() || 'Not provided'}`,
    `Notes: ${notes.trim() || 'None'}`,
  ].join('\n');

  const handleCopySummary = async () => {
    try {
      await navigator.clipboard.writeText(inquirySummaryText);
      setCopiedDraft(true);
      setTimeout(() => setCopiedDraft(false), 2500);
    } catch {
      setCopiedDraft(false);
    }
  };

  return (
    <div className="w-full max-w-6xl mx-auto px-3 sm:px-6 lg:px-8 py-6 sm:py-8 animate-in fade-in duration-300 space-y-12 sm:space-y-16">
      {/* SECTION 1: HERO matching partner_with_zawq_0d81d52e.png */}
      <section
        className={`relative rounded-3xl overflow-hidden border p-5 sm:p-12 lg:p-16 ${
          isDark
            ? 'bg-[#0E162E] border-slate-700/80'
            : 'bg-white border-[#E5E5DF] shadow-[0_4px_30px_rgba(10,17,40,0.06)]'
        }`}
      >
        {/* Ambient background glows */}
        <div className="absolute top-0 right-0 w-96 h-96 bg-[#D4AF37]/10 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute bottom-0 left-1/3 w-80 h-80 bg-rose-500/5 rounded-full blur-3xl pointer-events-none" />

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-center relative z-10">
          {/* Left Text Column */}
          <div className="lg:col-span-7 space-y-5">
            <span className="text-xs sm:text-sm font-semibold tracking-wider uppercase text-[#D4AF37] font-mono">
              For Brands
            </span>

            <h1
              className={`text-3xl sm:text-4xl lg:text-5xl font-bold font-serif-brand leading-tight ${
                isDark ? 'text-[#F5F5F0]' : 'text-[#0A1128]'
              }`}
            >
              Partner with Zawq
            </h1>

            <h2 className="text-2xl sm:text-3xl font-bold text-[#D4AF37] font-arabic">
              تعاون مع ذوق
            </h2>

            <p
              className={`text-sm sm:text-base max-w-lg leading-relaxed ${
                isDark ? 'text-slate-300' : 'text-slate-600'
              }`}
            >
              We connect your brand with engaged beauty enthusiasts in Egypt through verified
              catalog discovery, personal beauty libraries, and honest community reviews.
            </p>

            <div className="pt-2">
              <button
                onClick={() => handleOpenContact('General Partnership')}
                className="inline-flex items-center gap-2 px-5 sm:px-6 py-3 sm:py-3.5 rounded-2xl bg-gradient-to-r from-[#D4AF37] via-[#E2C366] to-[#D4AF37] text-slate-950 font-bold text-xs sm:text-sm shadow-xl shadow-[#D4AF37]/25 hover:brightness-110 active:scale-[0.99] transition-all cursor-pointer"
              >
                <span>Contact Us for Partnership</span>
                <ArrowRight className={`w-4 h-4 ${language === 'ar' ? 'rotate-180' : ''}`} />
              </button>
            </div>
          </div>

          {/* Right Hero Image Card "YOUR BRAND HERE" */}
          <div className="lg:col-span-5 relative">
            <div className="relative rounded-2xl overflow-hidden border border-slate-700/80 shadow-2xl bg-slate-900 group">
              <img
                src="/assets/images/hero_skincare_bottles_stone_1792766346523.jpg"
                alt="Brand Partnership"
                className="w-full h-80 object-cover filter brightness-90 group-hover:scale-105 transition-transform duration-700"
                referrerPolicy="no-referrer"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-slate-950 via-slate-950/40 to-transparent" />

              {/* Luxury Frame Overlay: YOUR BRAND HERE */}
              <div className="absolute inset-0 flex items-center justify-center p-6 text-center">
                <div className="border-2 border-[#D4AF37]/80 rounded-xl p-6 backdrop-blur-md bg-black/40 shadow-2xl max-w-xs transform group-hover:-translate-y-1 transition-transform">
                  <div className="flex justify-center mb-2">
                    <Crown className="w-6 h-6 text-[#D4AF37]" />
                  </div>
                  <h3 className="font-serif-brand text-xl sm:text-2xl font-bold tracking-widest text-[#F5F5F0] uppercase">
                    Your Brand Here
                  </h3>
                  <p className="text-xs text-[#D4AF37] font-arabic mt-1 font-medium">
                    مكان علامتكِ التجارية هنا
                  </p>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 2: WHY ZAWQ? matching partner_with_zawq_0d81d52e.png */}
      <section className="space-y-6 text-center">
        <div>
          <h2
            className={`text-2xl sm:text-3xl font-bold font-serif-brand ${
              isDark ? 'text-[#F5F5F0]' : 'text-[#0A1128]'
            }`}
          >
            Why Zawq?
          </h2>
          <p className="text-xs sm:text-sm text-slate-400 mt-1">
            Real people. Genuine interest. Measurable impact.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-2">
          {/* Card 1: Reach */}
          <div
            className={`rounded-2xl border p-8 flex flex-col items-center text-center transition-all ${
              isDark
                ? 'bg-[#1C2541]/90 border-slate-700/80 hover:border-[#D4AF37]/60'
                : 'bg-white border-[#E5E5DF] hover:border-[#D4AF37]/60 shadow-[0_4px_20px_rgba(10,17,40,0.04)]'
            }`}
          >
            <div className="w-16 h-16 rounded-full border border-[#D4AF37] flex items-center justify-center text-[#D4AF37] mb-5 shadow-lg shadow-[#D4AF37]/10 bg-[#D4AF37]/10">
              <Users className="w-7 h-7" />
            </div>
            <h3
              className={`text-lg font-bold font-serif-brand mb-2 ${
                isDark ? 'text-[#F5F5F0]' : 'text-[#0A1128]'
              }`}
            >
              Reach
            </h3>
            <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
              Access a highly engaged community of beauty lovers across Egypt looking for their holy
              grail routine.
            </p>
          </div>

          {/* Card 2: Engagement */}
          <div
            className={`rounded-2xl border p-8 flex flex-col items-center text-center transition-all ${
              isDark
                ? 'bg-[#1C2541]/90 border-slate-700/80 hover:border-[#D4AF37]/60'
                : 'bg-white border-[#E5E5DF] hover:border-[#D4AF37]/60 shadow-[0_4px_20px_rgba(10,17,40,0.04)]'
            }`}
          >
            <div className="w-16 h-16 rounded-full border border-[#D4AF37] flex items-center justify-center text-[#D4AF37] mb-5 shadow-lg shadow-[#D4AF37]/10 bg-[#D4AF37]/10">
              <Heart className="w-7 h-7" />
            </div>
            <h3
              className={`text-lg font-bold font-serif-brand mb-2 ${
                isDark ? 'text-[#F5F5F0]' : 'text-[#0A1128]'
              }`}
            >
              Engagement
            </h3>
            <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
              Authentic reviews, honest feedback, and real conversations instead of paid and
              untrusted influencer ads.
            </p>
          </div>

          {/* Card 3: Data */}
          <div
            className={`rounded-2xl border p-8 flex flex-col items-center text-center transition-all ${
              isDark
                ? 'bg-[#1C2541]/90 border-slate-700/80 hover:border-[#D4AF37]/60'
                : 'bg-white border-[#E5E5DF] hover:border-[#D4AF37]/60 shadow-[0_4px_20px_rgba(10,17,40,0.04)]'
            }`}
          >
            <div className="w-16 h-16 rounded-full border border-[#D4AF37] flex items-center justify-center text-[#D4AF37] mb-5 shadow-lg shadow-[#D4AF37]/10 bg-[#D4AF37]/10">
              <BarChart3 className="w-7 h-7" />
            </div>
            <h3
              className={`text-lg font-bold font-serif-brand mb-2 ${
                isDark ? 'text-[#F5F5F0]' : 'text-[#0A1128]'
              }`}
            >
              Data
            </h3>
            <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
              Track performance, understand consumer tier rankings, fragrance note preferences, and
              make smarter inventory decisions.
            </p>
          </div>
        </div>
      </section>

      {/* SECTION 3: HOW IT WORKS matching partner_with_zawq_0d81d52e.png */}
      <section className="space-y-6">
        <div className="text-center">
          <h2
            className={`text-2xl sm:text-3xl font-bold font-serif-brand ${
              isDark ? 'text-[#F5F5F0]' : 'text-[#0A1128]'
            }`}
          >
            How it Works
          </h2>
          <p className="text-xs sm:text-sm text-slate-400 mt-1">
            A simple process, real results.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 relative">
          {/* Step 1 */}
          <div
            className={`rounded-2xl border p-6 relative flex flex-col items-center text-center ${
              isDark
                ? 'bg-[#1C2541]/80 border-slate-700/80'
                : 'bg-white border-[#E5E5DF] shadow-[0_4px_20px_rgba(10,17,40,0.04)]'
            }`}
          >
            <div className="absolute top-4 start-4 w-7 h-7 rounded-full bg-[#D4AF37] text-slate-950 font-bold text-xs flex items-center justify-center font-mono">
              1
            </div>
            <div className="w-14 h-14 rounded-2xl bg-[#0A1128] border border-slate-700 flex items-center justify-center text-[#D4AF37] mb-4 mt-2">
              <Package className="w-6 h-6" />
            </div>
            <h4
              className={`text-base font-bold font-serif-brand mb-1.5 ${
                isDark ? 'text-[#F5F5F0]' : 'text-[#0A1128]'
              }`}
            >
              Catalog Onboarding
            </h4>
            <p className="text-xs text-slate-400">
              Share verified product specs, key ingredients, and Egyptian EGP pricing.
            </p>
          </div>

          {/* Step 2 */}
          <div
            className={`rounded-2xl border p-6 relative flex flex-col items-center text-center ${
              isDark
                ? 'bg-[#1C2541]/80 border-slate-700/80'
                : 'bg-white border-[#E5E5DF] shadow-[0_4px_20px_rgba(10,17,40,0.04)]'
            }`}
          >
            <div className="absolute top-4 start-4 w-7 h-7 rounded-full bg-[#D4AF37] text-slate-950 font-bold text-xs flex items-center justify-center font-mono">
              2
            </div>
            <div className="w-14 h-14 rounded-2xl bg-[#0A1128] border border-slate-700 flex items-center justify-center text-[#D4AF37] mb-4 mt-2">
              <Megaphone className="w-6 h-6" />
            </div>
            <h4
              className={`text-base font-bold font-serif-brand mb-1.5 ${
                isDark ? 'text-[#F5F5F0]' : 'text-[#0A1128]'
              }`}
            >
              Curated Discovery
            </h4>
            <p className="text-xs text-slate-400">
              We surface your products through Taste DNA matching, comparisons, and community shelves.
            </p>
          </div>

          {/* Step 3 */}
          <div
            className={`rounded-2xl border p-6 relative flex flex-col items-center text-center ${
              isDark
                ? 'bg-[#1C2541]/80 border-slate-700/80'
                : 'bg-white border-[#E5E5DF] shadow-[0_4px_20px_rgba(10,17,40,0.04)]'
            }`}
          >
            <div className="absolute top-4 start-4 w-7 h-7 rounded-full bg-[#D4AF37] text-slate-950 font-bold text-xs flex items-center justify-center font-mono">
              3
            </div>
            <div className="w-14 h-14 rounded-2xl bg-[#0A1128] border border-slate-700 flex items-center justify-center text-[#D4AF37] mb-4 mt-2">
              <TrendingUp className="w-6 h-6" />
            </div>
            <h4
              className={`text-base font-bold font-serif-brand mb-1.5 ${
                isDark ? 'text-[#F5F5F0]' : 'text-[#0A1128]'
              }`}
            >
              You Get Sales & Reviews
            </h4>
            <p className="text-xs text-slate-400">
              You see real engagement, authentic UGC tier lists, feedback and full-size sales.
            </p>
          </div>
        </div>
      </section>

      {/* SECTION 4: PARTNERSHIP MODELS matching partner_with_zawq_0d81d52e.png */}
      <section className="space-y-6">
        <div>
          <h2
            className={`text-2xl sm:text-3xl font-bold font-serif-brand ${
              isDark ? 'text-[#F5F5F0]' : 'text-[#0A1128]'
            }`}
          >
            Partnership Models
          </h2>
          <p className="text-xs sm:text-sm text-slate-400 mt-1">
            Flexible options for every brand.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
          {/* Model 1: Affiliate */}
          <div
            className={`rounded-3xl border p-7 flex flex-col justify-between transition-all ${
              isDark
                ? 'bg-[#1C2541]/90 border-slate-700/90 hover:border-[#D4AF37]'
                : 'bg-white border-[#E5E5DF] hover:border-[#D4AF37] shadow-[0_4px_25px_rgba(10,17,40,0.05)]'
            }`}
          >
            <div className="space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-[#0A1128] border border-slate-700 flex items-center justify-center text-[#D4AF37]">
                <LinkIcon className="w-5 h-5" />
              </div>
              <h3
                className={`text-lg font-bold font-serif-brand ${
                  isDark ? 'text-[#F5F5F0]' : 'text-[#0A1128]'
                }`}
              >
                Affiliate
              </h3>
              <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
                Let our community discover your products. You earn from direct full-size sales
                through our platform.
              </p>
            </div>
            <div className="pt-6">
              <button
                onClick={() => handleOpenContact('Affiliate')}
                className="w-full py-2.5 rounded-xl border border-[#D4AF37]/50 hover:border-[#D4AF37] text-xs font-semibold text-[#D4AF37] hover:bg-[#D4AF37]/10 transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>Learn More</span>
                <ArrowRight className={`w-3.5 h-3.5 ${language === 'ar' ? 'rotate-180' : ''}`} />
              </button>
            </div>
          </div>

          {/* Model 2: Featured Brand Collection */}
          <div
            className={`rounded-3xl border p-5 sm:p-7 flex flex-col justify-between relative transition-all ${
              isDark
                ? 'bg-[#1C2541]/90 border-[#D4AF37]/60 shadow-xl shadow-[#D4AF37]/5 hover:border-[#D4AF37]'
                : 'bg-white border-[#D4AF37]/60 shadow-[0_4px_25px_rgba(212,175,55,0.12)]'
            }`}
          >
            <div className="absolute -top-3 end-6 px-3 py-0.5 rounded-full bg-[#D4AF37] text-slate-950 font-bold text-[10px] uppercase tracking-wider">
              Most Popular
            </div>
            <div className="space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-[#0A1128] border border-[#D4AF37]/50 flex items-center justify-center text-[#D4AF37]">
                <Gift className="w-5 h-5" />
              </div>
              <h3
                className={`text-lg font-bold font-serif-brand ${
                  isDark ? 'text-[#F5F5F0]' : 'text-[#0A1128]'
                }`}
              >
                Featured Brand Collection
              </h3>
              <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
                Highlight curated product lines with verified ingredient guides, Taste DNA matching,
                and authentic community shelf reviews.
              </p>
            </div>
            <div className="pt-6">
              <button
                onClick={() => handleOpenContact('Featured Brand Collection')}
                className="w-full py-2.5 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E2C366] text-slate-950 text-xs font-bold hover:brightness-110 transition-all flex items-center justify-center gap-2 cursor-pointer shadow-md shadow-[#D4AF37]/20"
              >
                <span>Learn More</span>
                <ArrowRight className={`w-3.5 h-3.5 ${language === 'ar' ? 'rotate-180' : ''}`} />
              </button>
            </div>
          </div>

          {/* Model 3: Sponsorship */}
          <div
            className={`rounded-3xl border p-7 flex flex-col justify-between transition-all ${
              isDark
                ? 'bg-[#1C2541]/90 border-slate-700/90 hover:border-[#D4AF37]'
                : 'bg-white border-[#E5E5DF] hover:border-[#D4AF37] shadow-[0_4px_25px_rgba(10,17,40,0.05)]'
            }`}
          >
            <div className="space-y-4">
              <div className="w-12 h-12 rounded-2xl bg-[#0A1128] border border-slate-700 flex items-center justify-center text-[#D4AF37]">
                <Crown className="w-5 h-5" />
              </div>
              <h3
                className={`text-lg font-bold font-serif-brand ${
                  isDark ? 'text-[#F5F5F0]' : 'text-[#0A1128]'
                }`}
              >
                Sponsorship
              </h3>
              <p className="text-xs sm:text-sm text-slate-400 leading-relaxed">
                Partner on dedicated brand takeovers, customized viral shelf challenges, and
                exclusive seasonal campaigns.
              </p>
            </div>
            <div className="pt-6">
              <button
                onClick={() => handleOpenContact('Sponsorship')}
                className="w-full py-2.5 rounded-xl border border-[#D4AF37]/50 hover:border-[#D4AF37] text-xs font-semibold text-[#D4AF37] hover:bg-[#D4AF37]/10 transition-colors flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>Learn More</span>
                <ArrowRight className={`w-3.5 h-3.5 ${language === 'ar' ? 'rotate-180' : ''}`} />
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* SECTION 5: IMPACT & EGYPT VISION 2030 matching partner_with_zawq_0d81d52e.png */}
      <section
        className={`rounded-3xl border p-5 sm:p-10 relative overflow-hidden flex flex-col sm:flex-row items-center justify-between gap-6 ${
          isDark
            ? 'bg-gradient-to-r from-[#0C142B] to-[#121B38] border-[#D4AF37]/30'
            : 'bg-white border-[#D4AF37]/30 shadow-[0_4px_25px_rgba(212,175,55,0.08)]'
        }`}
      >
        <div className="flex flex-col sm:flex-row items-center text-center sm:text-start gap-4 sm:gap-5">
          <div className="w-16 h-16 rounded-full border border-[#D4AF37] flex items-center justify-center text-[#D4AF37] shrink-0 bg-[#D4AF37]/10">
            <Sprout className="w-8 h-8" />
          </div>
          <div>
            <span className="text-xs uppercase tracking-wider text-[#D4AF37] font-semibold">
              Impact
            </span>
            <h3
              className={`text-xl sm:text-2xl font-bold font-serif-brand mt-0.5 ${
                isDark ? 'text-[#F5F5F0]' : 'text-[#0A1128]'
              }`}
            >
              Supporting Women & Egypt Vision 2030
            </h3>
            <p className={`text-xs mt-1 max-w-md ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
              Empowering mindful beauty choices in Egypt through ingredient transparency and
              authentic community insights.
            </p>
          </div>
        </div>

        {/* Vision 2030 Emblem */}
        <div className={`text-center sm:text-end border-t sm:border-t-0 sm:border-s pt-4 sm:pt-0 sm:ps-8 shrink-0 ${isDark ? 'border-slate-700/60' : 'border-[#E5E5DF]'}`}>
          <div className={`font-serif-brand text-2xl font-bold tracking-wider ${isDark ? 'text-[#D4AF37]' : 'text-[#8C6D1F]'}`}>
            VISION
          </div>
          <div className={`text-3xl font-bold tracking-widest font-mono ${isDark ? 'text-white' : 'text-[#0A1128]'}`}>2030</div>
          <div className={`text-[10px] font-arabic ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>رؤية مصر لتمكين المرأة والوعي الجمالي</div>
        </div>
      </section>

      {/* BOTTOM CTA */}
      <div className="text-center pt-2">
        <button
          onClick={() => handleOpenContact('General Partnership')}
          className="inline-flex items-center gap-2 px-6 sm:px-8 py-3.5 sm:py-4 rounded-2xl bg-gradient-to-r from-[#D4AF37] via-[#E2C366] to-[#D4AF37] text-slate-950 font-bold text-xs sm:text-sm shadow-xl shadow-[#D4AF37]/20 hover:brightness-110 active:scale-[0.99] transition-all cursor-pointer"
        >
          <span>Contact Us for Partnership</span>
          <ArrowRight className={`w-4 h-4 ${language === 'ar' ? 'rotate-180' : ''}`} />
        </button>
      </div>

      {/* PARTNERSHIP INQUIRY MODAL */}
      {isContactModalOpen && (
        <div
          onClick={() => setIsContactModalOpen(false)}
          className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-200 overflow-y-auto"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className={`relative w-full max-w-lg rounded-3xl p-4 sm:p-8 shadow-2xl border max-h-[92vh] overflow-y-auto my-auto ${
              isDark
                ? 'bg-[#0E162E] border-slate-700 text-[#F5F5F0]'
                : 'bg-white border-[#E5E5DF] text-[#0A1128]'
            } animate-in zoom-in-95 duration-200`}
          >
            <button
              onClick={() => setIsContactModalOpen(false)}
              className={`absolute top-4 end-4 p-2 rounded-full transition-colors cursor-pointer ${
                isDark
                  ? 'text-slate-400 hover:text-white hover:bg-slate-800'
                  : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
              }`}
            >
              <X className="w-5 h-5" />
            </button>

            {draftReady ? (
              <div className="space-y-4 py-2">
                <div className="flex items-start gap-3 p-3.5 rounded-2xl bg-amber-500/10 border border-amber-500/30">
                  <Info className="w-5 h-5 text-[#D4AF37] shrink-0 mt-0.5" />
                  <div className="space-y-1 text-xs">
                    <h3 className="text-sm font-bold font-serif-brand">
                      Local Partnership Draft Ready (Not Sent to Server)
                    </h3>
                    <p className={isDark ? 'text-slate-300' : 'text-slate-700'}>
                      Direct online B2B submission is not yet connected to a backend. No request was transmitted automatically — copy your summary below or open it in your email client.
                    </p>
                  </div>
                </div>

                <pre
                  className={`p-3.5 rounded-xl border text-xs font-mono whitespace-pre-wrap break-words overflow-x-auto leading-relaxed ${
                    isDark ? 'bg-[#141E3D] border-slate-700 text-slate-200' : 'bg-[#F5F5F0] border-[#E5E5DF] text-slate-800'
                  }`}
                >
                  {inquirySummaryText}
                </pre>

                <div className="flex flex-wrap items-center gap-2.5">
                  <button
                    type="button"
                    onClick={handleCopySummary}
                    className="flex-1 py-2.5 px-4 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E2C366] text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 cursor-pointer"
                  >
                    {copiedDraft ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
                    <span>{copiedDraft ? 'Copied Summary' : 'Copy Inquiry Summary'}</span>
                  </button>
                  <a
                    href={`mailto:partnerships@zawq.app?subject=${encodeURIComponent(
                      `Zawq Partnership Inquiry — ${brandName.trim()}`
                    )}&body=${encodeURIComponent(inquirySummaryText)}`}
                    className={`py-2.5 px-4 rounded-xl border text-xs font-semibold flex items-center gap-1.5 ${
                      isDark
                        ? 'border-slate-700 text-slate-200 hover:border-[#D4AF37]'
                        : 'border-[#E5E5DF] text-slate-800 hover:border-[#D4AF37]'
                    }`}
                  >
                    <Mail className="w-3.5 h-3.5" />
                    <span>Open Email Draft</span>
                  </a>
                  <button
                    type="button"
                    onClick={() => setDraftReady(false)}
                    className="py-2.5 px-3 rounded-xl text-xs text-slate-400 hover:text-[#D4AF37] cursor-pointer"
                  >
                    Edit
                  </button>
                </div>
              </div>
            ) : (
              <form onSubmit={handleSubmitForm} className="space-y-4">
                <div>
                  <span className="text-xs text-[#D4AF37] font-semibold uppercase tracking-wider">
                    Partner With Zawq
                  </span>
                  <h3 className="text-xl sm:text-2xl font-bold font-serif-brand mt-1">
                    Prepare Partnership Inquiry
                  </h3>
                  <p className="text-xs text-slate-400 mt-1">
                    Selected Model: <strong className="text-[#D4AF37]">{selectedModel}</strong>
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-semibold mb-1">Brand Name *</label>
                    <input
                      type="text"
                      required
                      value={brandName}
                      onChange={(e) => setBrandName(e.target.value)}
                      placeholder="e.g. Lattafa / La Roche-Posay"
                      className={`w-full py-2.5 px-3 rounded-xl text-sm border focus:outline-none focus:border-[#D4AF37] ${
                        isDark ? 'bg-[#141E3D] border-slate-700 text-white' : 'bg-[#F5F5F0] border-[#E5E5DF] text-black'
                      }`}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold mb-1">Contact Person *</label>
                    <input
                      type="text"
                      required
                      value={contactName}
                      onChange={(e) => setContactName(e.target.value)}
                      placeholder="e.g. Omar Mansour"
                      className={`w-full py-2.5 px-3 rounded-xl text-sm border focus:outline-none focus:border-[#D4AF37] ${
                        isDark ? 'bg-[#141E3D] border-slate-700 text-white' : 'bg-[#F5F5F0] border-[#E5E5DF] text-black'
                      }`}
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label className="block text-xs font-semibold mb-1">Work Email *</label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="partnerships@brand.com"
                      className={`w-full py-2.5 px-3 rounded-xl text-sm border focus:outline-none focus:border-[#D4AF37] ${
                        isDark ? 'bg-[#141E3D] border-slate-700 text-white' : 'bg-[#F5F5F0] border-[#E5E5DF] text-black'
                      }`}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold mb-1">Phone / WhatsApp</label>
                    <input
                      type="tel"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="+20 100 123 4567"
                      className={`w-full py-2.5 px-3 rounded-xl text-sm border focus:outline-none focus:border-[#D4AF37] ${
                        isDark ? 'bg-[#141E3D] border-slate-700 text-white' : 'bg-[#F5F5F0] border-[#E5E5DF] text-black'
                      }`}
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-semibold mb-1">
                    Tell us about your products or partnership goals
                  </label>
                  <textarea
                    rows={3}
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    placeholder="We want to showcase our hyaluronic acid serum range to skincare lovers in Egypt..."
                    className={`w-full py-2.5 px-3 rounded-xl text-sm border focus:outline-none focus:border-[#D4AF37] ${
                      isDark ? 'bg-[#141E3D] border-slate-700 text-white' : 'bg-[#F5F5F0] border-[#E5E5DF] text-black'
                    }`}
                  />
                </div>

                <p className="text-[11px] text-slate-400 flex items-center gap-1.5">
                  <Info className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />
                  <span>Prepares a local inquiry brief — online backend submission is coming soon.</span>
                </p>

                <button
                  type="submit"
                  className="w-full py-3.5 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E2C366] text-slate-950 font-bold text-sm hover:brightness-110 active:scale-[0.99] transition-all cursor-pointer shadow-lg shadow-[#D4AF37]/20"
                >
                  Generate Inquiry Draft
                </button>
              </form>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
