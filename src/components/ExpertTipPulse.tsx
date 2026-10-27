import React, { useState, useRef, useEffect } from 'react';
import { Sparkles, X, ShieldAlert, CheckCircle2, Clock, AlertTriangle, Stethoscope, ChevronRight } from 'lucide-react';
import { Product } from '../types';
import { getProductExpertTip, ExpertTipData } from '../data/expertTips';

interface ExpertTipPulseProps {
  product: Product;
  language?: 'en' | 'ar';
  theme?: 'dark' | 'light';
  size?: 'sm' | 'md';
  className?: string;
}

export const ExpertTipPulse: React.FC<ExpertTipPulseProps> = ({
  product,
  language = 'en',
  theme = 'dark',
  size = 'md',
  className = '',
}) => {
  const [isOpen, setIsOpen] = useState(false);
  const popoverRef = useRef<HTMLDivElement>(null);
  const isDark = theme === 'dark';
  const tipData: ExpertTipData = getProductExpertTip(product);

  // Close when clicking outside
  useEffect(() => {
    if (!isOpen) return;
    const handleClickOutside = (e: MouseEvent) => {
      if (popoverRef.current && !popoverRef.current.contains(e.target as Node)) {
        setIsOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, [isOpen]);

  const handleToggle = (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    setIsOpen((prev) => !prev);
  };

  return (
    <div className={`relative inline-block ${className}`} ref={popoverRef}>
      {/* Pulsing Trigger Button */}
      <button
        type="button"
        onClick={handleToggle}
        className={`group relative flex items-center gap-1.5 px-2 py-1 rounded-full transition-all cursor-pointer shadow-lg active:scale-95 z-20 ${
          isOpen
            ? 'bg-[#D4AF37] text-slate-950 font-bold scale-105 ring-2 ring-[#D4AF37]/50'
            : 'bg-slate-950/85 hover:bg-slate-900 border border-[#D4AF37]/70 text-[#D4AF37]'
        } ${size === 'sm' ? 'text-[10px] py-0.5 px-1.5' : 'text-xs'}`}
        title={language === 'ar' ? 'نصيحة طبيبة الجلدية لهذا المنتج' : 'Dermatologist Expert Tip'}
        aria-label="Expert Tip"
      >
        {/* Pulsing ring indicator */}
        <span className="relative flex h-2 w-2">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#D4AF37] opacity-75" />
          <span className="relative inline-flex rounded-full h-2 w-2 bg-[#D4AF37]" />
        </span>

        <Stethoscope className={`${size === 'sm' ? 'w-2.5 h-2.5' : 'w-3.5 h-3.5'} text-[#D4AF37] group-hover:rotate-12 transition-transform`} />
        
        <span className="font-bold tracking-tight font-arabic">
          {language === 'ar' ? 'نصيحة الخبيرة' : 'Expert Tip'}
        </span>
      </button>

      {/* Floating Dermatologist Tooltip Modal/Popover */}
      {isOpen && (
        <div
          onClick={(e) => e.stopPropagation()}
          className="absolute z-50 top-full mt-2 left-0 sm:left-auto sm:right-0 w-72 sm:w-80 rounded-2xl bg-[#070D1E]/95 border border-[#D4AF37]/60 shadow-[0_15px_40px_rgba(0,0,0,0.8)] backdrop-blur-xl p-3.5 text-left animate-in fade-in zoom-in-95 duration-200"
          style={{ maxWidth: 'calc(100vw - 32px)' }}
        >
          {/* Header */}
          <div className="flex items-center justify-between pb-2 border-b border-slate-800">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-full bg-gradient-to-tr from-[#D4AF37] to-[#F3E5AB] text-slate-950 flex items-center justify-center font-bold shadow-md">
                <Stethoscope className="w-3.5 h-3.5" />
              </div>
              <div>
                <h4 className="text-xs font-bold text-white font-arabic flex items-center gap-1">
                  <span>{language === 'ar' ? 'استشارة د. خبيرة ذوق' : 'Dermatologist Advice'}</span>
                  <CheckCircle2 className="w-3 h-3 text-[#D4AF37] fill-[#D4AF37]/20" />
                </h4>
                <p className="text-[9px] text-[#D4AF37] font-mono">
                  PharmD Verified · {product.brand}
                </p>
              </div>
            </div>

            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setIsOpen(false);
              }}
              className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/80 transition-colors"
              title="Close"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Routine Slot & Frequency Pill */}
          <div className="mt-2.5 flex items-center gap-1.5 flex-wrap">
            <span className="px-2 py-0.5 rounded-full bg-[#D4AF37]/15 border border-[#D4AF37]/40 text-[#D4AF37] text-[10px] font-bold font-arabic">
              {language === 'ar' ? tipData.routineSlotAr : tipData.routineSlot}
            </span>
            <span className="px-2 py-0.5 rounded-full bg-slate-900 border border-slate-800 text-slate-300 text-[10px] font-mono">
              <Clock className="w-2.5 h-2.5 inline mr-1 text-slate-400" />
              {language === 'ar' ? tipData.frequencyAr : tipData.frequency}
            </span>
          </div>

          {/* How to Apply */}
          <div className="mt-2.5 p-2 rounded-xl bg-slate-900/70 border border-slate-800/80">
            <span className="text-[10px] font-bold text-[#D4AF37] block font-arabic mb-0.5">
              {language === 'ar' ? 'طريقة الاستخدام الصحيحة:' : 'Application Technique:'}
            </span>
            <p className="text-[11px] text-slate-200 font-arabic leading-relaxed">
              {language === 'ar' ? tipData.howToApplyAr : tipData.howToApply}
            </p>
          </div>

          {/* Warnings & Incompatibilities */}
          <div className="mt-2 p-2 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-200">
            <div className="flex items-start gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <span className="text-[10px] font-bold block font-arabic">
                  {language === 'ar' ? 'تحذير طبي / تجنبي الجمع مع:' : 'Warning & Incompatibilities:'}
                </span>
                <p className="text-[10px] font-arabic mt-0.5 leading-tight text-amber-100/90">
                  {language === 'ar' ? tipData.doNotMixWithAr : tipData.doNotMixWith}
                </p>
              </div>
            </div>
          </div>

          {/* Synergy with */}
          <div className="mt-2 flex items-center justify-between text-[10px] font-arabic text-slate-400 pt-1 border-t border-slate-800/80">
            <span className="text-slate-300">
              {language === 'ar' ? 'يتناغم مع:' : 'Synergy with:'}{' '}
              <span className="text-[#D4AF37] font-semibold">
                {language === 'ar' ? tipData.synergyWithAr : tipData.synergyWith}
              </span>
            </span>
          </div>
        </div>
      )}
    </div>
  );
};
