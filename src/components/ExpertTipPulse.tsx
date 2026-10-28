import React, { useState, useRef, useEffect } from 'react';
import { createPortal } from 'react-dom';
import {
  Info,
  X,
  Sparkles,
  Clock,
  AlertTriangle,
  Stethoscope,
  CheckCircle2,
  ShieldAlert,
} from 'lucide-react';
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
  const triggerRef = useRef<HTMLButtonElement>(null);
  const popoverRef = useRef<HTMLDivElement>(null);
  const [coords, setCoords] = useState<{ top: number; left: number; placement: 'bottom' | 'top' }>({
    top: 0,
    left: 0,
    placement: 'bottom',
  });

  const tipData: ExpertTipData = getProductExpertTip(product);

  // Calculate dynamic coordinates relative to the trigger icon so it never goes off-screen
  const updatePosition = () => {
    if (!triggerRef.current) return;
    const rect = triggerRef.current.getBoundingClientRect();
    const tooltipWidth = Math.min(310, window.innerWidth - 28);
    const estimatedHeight = 260;

    // Check if should flip above trigger if near bottom of screen
    const spaceBelow = window.innerHeight - rect.bottom;
    const shouldFlip = spaceBelow < estimatedHeight + 20 && rect.top > estimatedHeight + 20;

    let top = shouldFlip
      ? rect.top + window.scrollY - estimatedHeight - 8
      : rect.bottom + window.scrollY + 8;

    // Dynamic horizontal clamping: ensure bubble is strictly within viewport
    let left = rect.left + window.scrollX - tooltipWidth / 2 + rect.width / 2;
    if (left + tooltipWidth > window.innerWidth - 14) {
      left = window.innerWidth - tooltipWidth - 14;
    }
    if (left < 14) {
      left = 14;
    }

    setCoords({
      top: Math.max(8, top),
      left,
      placement: shouldFlip ? 'top' : 'bottom',
    });
  };

  const handleToggle = (e: React.MouseEvent) => {
    e.stopPropagation();
    e.preventDefault();
    if (!isOpen) {
      updatePosition();
    }
    setIsOpen((prev) => !prev);
  };

  // Recalculate on resize or scroll while open
  useEffect(() => {
    if (!isOpen) return;
    updatePosition();

    const handleScrollOrResize = () => {
      updatePosition();
    };

    window.addEventListener('resize', handleScrollOrResize);
    window.addEventListener('scroll', handleScrollOrResize, true);
    return () => {
      window.removeEventListener('resize', handleScrollOrResize);
      window.removeEventListener('scroll', handleScrollOrResize, true);
    };
  }, [isOpen]);

  // Close when clicking outside or hitting Escape
  useEffect(() => {
    if (!isOpen) return;

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setIsOpen(false);
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen]);

  const popoverContent = isOpen && typeof document !== 'undefined' ? (
    createPortal(
      <>
        {/* Click-outside backdrop */}
        <div
          className="fixed inset-0 z-40 bg-black/25 backdrop-blur-[1px] cursor-default"
          onClick={(e) => {
            e.stopPropagation();
            setIsOpen(false);
          }}
        />

        {/* Floating Tooltip Bubble with Dark Navy (#0A1128) and Gold Border (#D4AF37) */}
        <div
          ref={popoverRef}
          onClick={(e) => e.stopPropagation()}
          style={{
            position: 'absolute',
            top: `${coords.top}px`,
            left: `${coords.left}px`,
            zIndex: 50,
            width: `${Math.min(310, window.innerWidth - 28)}px`,
            maxWidth: 'calc(100vw - 28px)',
          }}
          className="rounded-2xl border border-[#D4AF37] bg-[#0A1128] text-white shadow-[0_20px_50px_rgba(0,0,0,0.85)] p-4 text-left animate-in fade-in zoom-in-95 duration-150 ring-1 ring-[#D4AF37]/30"
          role="dialog"
          aria-modal="true"
        >
          {/* Header */}
          <div className="flex items-center justify-between pb-2.5 border-b border-slate-800/90">
            <div className="flex items-center gap-2">
              <div className="w-7 h-7 rounded-full bg-gradient-to-tr from-[#D4AF37] to-[#F3E5AB] text-slate-950 flex items-center justify-center font-bold shadow-md shrink-0">
                <Stethoscope className="w-3.5 h-3.5 text-slate-950" />
              </div>
              <div className="min-w-0">
                <div className="flex items-center gap-1.5">
                  <h4 className="text-xs font-bold text-white font-arabic tracking-tight truncate">
                    {language === 'ar' ? 'نصيحة طبيبة الجلدية' : 'Dermatologist Tip'}
                  </h4>
                  <CheckCircle2 className="w-3 h-3 text-[#D4AF37] shrink-0" />
                </div>
                <p className="text-[10px] text-[#D4AF37] font-mono truncate">
                  PharmD Verified · {product.brand}
                </p>
              </div>
            </div>

            {/* Small 'X' button to close */}
            <button
              type="button"
              onClick={(e) => {
                e.stopPropagation();
                setIsOpen(false);
              }}
              className="p-1 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800/80 transition-colors cursor-pointer shrink-0 ml-1"
              title="Close"
              aria-label="Close expert tip"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>

          {/* Routine Slot & Frequency Pill */}
          <div className="mt-2.5 flex items-center gap-1.5 flex-wrap">
            <span className="px-2 py-0.5 rounded-full bg-[#D4AF37]/20 border border-[#D4AF37]/50 text-[#D4AF37] text-[10px] font-bold font-arabic">
              {language === 'ar' ? tipData.routineSlotAr : tipData.routineSlot}
            </span>
            <span className="px-2 py-0.5 rounded-full bg-slate-900 border border-slate-800 text-slate-300 text-[10px] font-mono flex items-center gap-1">
              <Clock className="w-2.5 h-2.5 text-slate-400" />
              <span>{language === 'ar' ? tipData.frequencyAr : tipData.frequency}</span>
            </span>
          </div>

          {/* How to Apply */}
          <div className="mt-2.5 p-2 rounded-xl bg-slate-900/80 border border-slate-800/90 text-slate-200">
            <span className="text-[10px] font-bold text-[#D4AF37] block font-arabic mb-0.5">
              {language === 'ar' ? 'طريقة الاستخدام الصحيحة:' : 'Application Technique:'}
            </span>
            <p className="text-[11px] text-white font-arabic leading-relaxed">
              {language === 'ar' ? tipData.howToApplyAr : tipData.howToApply}
            </p>
          </div>

          {/* Warnings & Incompatibilities */}
          <div className="mt-2 p-2 rounded-xl bg-amber-500/10 border border-amber-500/30 text-amber-100">
            <div className="flex items-start gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0 mt-0.5" />
              <div className="min-w-0">
                <span className="text-[10px] font-bold block font-arabic text-amber-300">
                  {language === 'ar' ? 'تجنبي الجمع مع:' : 'Do Not Mix With:'}
                </span>
                <p className="text-[10px] font-arabic mt-0.5 leading-tight text-amber-100/95">
                  {language === 'ar' ? tipData.doNotMixWithAr : tipData.doNotMixWith}
                </p>
              </div>
            </div>
          </div>

          {/* Synergy with */}
          <div className="mt-2 flex items-center justify-between text-[10px] font-arabic text-slate-300 pt-1.5 border-t border-slate-800/80">
            <span className="text-slate-300">
              {language === 'ar' ? 'يتناغم مع:' : 'Synergy with:'}{' '}
              <span className="text-[#D4AF37] font-semibold">
                {language === 'ar' ? tipData.synergyWithAr : tipData.synergyWith}
              </span>
            </span>
          </div>
        </div>
      </>,
      document.body
    )
  ) : null;

  return (
    <div className={`relative inline-block ${className}`}>
      {/* Trigger: 'Info' icon (ⓘ) or 'Tip' button with pulsing gold dot */}
      <button
        ref={triggerRef}
        type="button"
        onClick={handleToggle}
        className={`group relative flex items-center gap-1.5 rounded-full transition-all cursor-pointer shadow-md active:scale-95 z-20 ${
          isOpen
            ? 'bg-[#D4AF37] text-slate-950 font-bold ring-2 ring-[#D4AF37]/50'
            : 'bg-[#0A1128]/95 hover:bg-[#141F3C] border border-[#D4AF37]/80 text-[#D4AF37]'
        } ${
          size === 'sm'
            ? 'px-2 py-0.5 text-[10px]'
            : 'px-2.5 py-1 text-xs'
        }`}
        title={language === 'ar' ? 'اضغطي لعرض نصيحة طبيبة الجلدية لهذا المنتج (ⓘ)' : 'Click to view Dermatologist Expert Tip (ⓘ)'}
        aria-label="Expert Tip (ⓘ)"
        aria-expanded={isOpen}
      >
        {/* Pulsing indicator dot */}
        <span className="relative flex h-2 w-2 shrink-0">
          <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#D4AF37] opacity-75" />
          <span className="relative inline-flex rounded-full h-2 w-2 bg-[#D4AF37]" />
        </span>

        {/* Info Icon (ⓘ) */}
        <Info className={`${size === 'sm' ? 'w-3 h-3' : 'w-3.5 h-3.5'} text-[#D4AF37] group-hover:rotate-12 transition-transform shrink-0 ${isOpen ? 'text-slate-950' : ''}`} />

        <span className={`font-bold tracking-tight font-arabic ${isOpen ? 'text-slate-950' : 'text-[#D4AF37]'}`}>
          {language === 'ar' ? 'نصيحة الخبيرة ⓘ' : 'Tip ⓘ'}
        </span>
      </button>

      {/* Floating Popover / Tooltip rendered with high z-index and body portal */}
      {popoverContent}
    </div>
  );
};
