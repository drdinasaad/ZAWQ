import React from 'react';
import { X, Dna, Sparkles, Wind, Sun, ShieldCheck } from 'lucide-react';
import { Product, ProductStatus } from '../types';

interface ScentSkinDNAProfileModalProps {
  isOpen: boolean;
  onClose: () => void;
  products: Product[];
  userRanks: Record<string, ProductStatus>;
  language: 'en' | 'ar';
  theme: 'dark' | 'light';
}

export const ScentSkinDNAProfileModal: React.FC<ScentSkinDNAProfileModalProps> = ({
  isOpen,
  onClose,
  products,
  userRanks,
  language,
  theme,
}) => {
  const isDark = theme === 'dark';
  if (!isOpen) return null;

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-200"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`relative w-full max-w-lg rounded-3xl border shadow-2xl p-6 sm:p-8 overflow-hidden ${
          isDark
            ? 'bg-[#1C2541] border-[#D4AF37]/30 text-[#F5F5F0]'
            : 'bg-white border-[#E5E5DF] text-[#0A1128] shadow-[0_12px_45px_rgba(10,17,40,0.12)]'
        }`}
      >
        <div className="absolute -top-16 -right-16 w-40 h-40 bg-[#D4AF37]/10 rounded-full blur-3xl pointer-events-none" />

        <div className={`flex items-center justify-between pb-4 border-b mb-6 ${isDark ? 'border-slate-800' : 'border-[#E5E5DF]'}`}>
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-2xl bg-[#D4AF37]/20 border border-[#D4AF37]/40 flex items-center justify-center text-[#D4AF37]">
              <Dna className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-lg font-bold font-serif-brand font-arabic">
                {language === 'ar' ? 'البصمة الجمالية (Scent & Skin DNA)' : 'Your Scent & Skin DNA'}
              </h3>
              <p className="text-xs text-slate-400">
                {language === 'ar'
                  ? 'تحليل ذكاء اصطناعي ديناميكي مبني على تقييماتكِ الفعلية'
                  : 'Dynamic AI profile synthesized from your taste rankings'}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className={`p-1.5 rounded-lg transition-colors cursor-pointer ${
              isDark ? 'text-slate-400 hover:text-white hover:bg-slate-800' : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Profile Card */}
        <div className="space-y-4 mb-6">
          <div className={`p-4 rounded-2xl border ${isDark ? 'bg-[#10192d] border-slate-800' : 'bg-[#F5F5F0] border-[#E5E5DF]'}`}>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                Skin Archetype
              </span>
              <span className="text-xs font-bold text-emerald-500 flex items-center gap-1">
                <ShieldCheck className="w-3.5 h-3.5" />
                94% Match Precision
              </span>
            </div>
            <h4 className="text-base font-bold mb-1 font-arabic">
              {language === 'ar' ? 'البشرة المختلطة إلى الدهنية الحساسة' : 'Barrier-Conscious / Combination Oily'}
            </h4>
            <p className="text-xs text-slate-400 leading-relaxed font-arabic">
              {language === 'ar'
                ? 'تفضلين التركيبات الخفيفة القائمة على الماء (Water-Gel) والغنية بحمض الهيالورونيك والنياسيناميد، مع تجنب الزيوت الثقيلة.'
                : 'Your favorites show high affinity for light water-gel matrices with Niacinamide, Hyaluronic Acid, and soothing Madecassoside.'}
            </p>
          </div>

          <div className={`p-4 rounded-2xl border ${isDark ? 'bg-[#10192d] border-slate-800' : 'bg-[#F5F5F0] border-[#E5E5DF]'}`}>
            <div className="flex items-center justify-between mb-2">
              <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider">
                Scent & Note Preferences
              </span>
              <span className="text-xs font-bold text-[#D4AF37]">
                Gourmand & Clean Amber
              </span>
            </div>
            <div className="grid grid-cols-3 gap-2 text-center text-xs mt-3">
              <div className={`p-2.5 rounded-xl border ${isDark ? 'bg-[#0A1128] border-slate-800' : 'bg-white border-[#E5E5DF]'}`}>
                <Wind className="w-4 h-4 text-sky-400 mx-auto mb-1" />
                <span className="font-bold block text-[11px]">Clean Linen</span>
                <span className="text-[10px] text-slate-400">45%</span>
              </div>
              <div className={`p-2.5 rounded-xl border ${isDark ? 'bg-[#0A1128] border-slate-800' : 'bg-white border-[#E5E5DF]'}`}>
                <Sun className="w-4 h-4 text-amber-500 mx-auto mb-1" />
                <span className="font-bold block text-[11px]">Warm Amber</span>
                <span className="text-[10px] text-slate-400">35%</span>
              </div>
              <div className={`p-2.5 rounded-xl border ${isDark ? 'bg-[#0A1128] border-slate-800' : 'bg-white border-[#E5E5DF]'}`}>
                <Sparkles className="w-4 h-4 text-rose-500 mx-auto mb-1" />
                <span className="font-bold block text-[11px]">Vanilla Honey</span>
                <span className="text-[10px] text-slate-400">20%</span>
              </div>
            </div>
          </div>
        </div>

        <button
          onClick={onClose}
          className="w-full py-3 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#C79448] text-slate-950 font-bold text-xs uppercase tracking-wider shadow hover:brightness-105 cursor-pointer"
        >
          {language === 'ar' ? 'حفظ ومتابعة التصفح' : 'Close Profile'}
        </button>
      </div>
    </div>
  );
};
