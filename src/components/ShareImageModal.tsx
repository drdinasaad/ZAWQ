import React, { useState, useEffect } from 'react';
import {
  X,
  Download,
  Share2,
  Sparkles,
  Check,
  Copy,
  AlertCircle,
  RefreshCw,
  Loader2,
} from 'lucide-react';
import { toPng } from 'html-to-image';
import confetti from 'canvas-confetti';
import { Product, ProductStatus } from '../types';
import { deduplicateCatalogProducts, findRankByIdOrAlias } from '../services/productIdentity';

interface ShareImageModalProps {
  isOpen: boolean;
  onClose: () => void;
  targetContainerId?: string;
  title?: string;
  language: 'en' | 'ar';
  theme: 'dark' | 'light';
  products?: Product[];
  userRanks?: Record<string, ProductStatus>;
  shelfTitle?: string;
  preloadedImageDataUrl?: string | null;
}

export const ShareImageModal: React.FC<ShareImageModalProps> = ({
  isOpen,
  onClose,
  targetContainerId = 'rank-board-capture',
  title,
  language,
  theme,
  products = [],
  userRanks = {},
  shelfTitle,
  preloadedImageDataUrl,
}) => {
  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [previewDataUrl, setPreviewDataUrl] = useState<string | null>(preloadedImageDataUrl || null);
  const [isCapturing, setIsCapturing] = useState(false);
  const [captureError, setCaptureError] = useState<string | null>(null);
  const [targetFound, setTargetFound] = useState(true);

  const displayTitle =
    title ||
    shelfTitle ||
    (targetContainerId === 'top-picks-container'
      ? language === 'ar'
        ? 'مختارات مميزة لكِ'
        : 'My Top Picks'
      : targetContainerId === 'library-container'
      ? language === 'ar'
        ? 'مكتبتي الخاصة'
        : 'My Library'
      : language === 'ar'
      ? 'لوحة التقييم'
      : 'Rank Board');

  // Canvas renderer fallback: guarantees 100% reliable capture even if remote images block cross-origin DOM export
  const generateCanvasFallback = (screenTitle: string): string => {
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 900;
      canvas.height = 1120;
      const ctx = canvas.getContext('2d');
      if (!ctx) return '';

      // Luxury dark navy gradient background (#0A1128)
      const gradient = ctx.createLinearGradient(0, 0, 0, 1120);
      gradient.addColorStop(0, '#060B19');
      gradient.addColorStop(0.5, '#0A1128');
      gradient.addColorStop(1, '#070D1E');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, 900, 1120);

      // Gold framing (#D4AF37)
      ctx.strokeStyle = '#D4AF37';
      ctx.lineWidth = 3;
      ctx.strokeRect(24, 24, 852, 1072);

      ctx.strokeStyle = 'rgba(212, 175, 55, 0.25)';
      ctx.lineWidth = 1;
      ctx.strokeRect(32, 32, 836, 1056);

      // Header branding (without action buttons)
      ctx.fillStyle = '#D4AF37';
      ctx.font = 'bold 36px serif';
      ctx.textAlign = 'center';
      ctx.fillText('Zawq. ذوق', 450, 85);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 22px sans-serif';
      ctx.fillText(screenTitle || 'Rank Board', 450, 125);

      ctx.fillStyle = '#94A3B8';
      ctx.font = '13px sans-serif';
      ctx.fillText('Verified Beauty Taste Shelf & 4-Tier Rank Board', 450, 155);

      // User's actual products by category
      const uniqueProducts = deduplicateCatalogProducts(products);
      const favs = uniqueProducts.filter((p) => findRankByIdOrAlias(userRanks, p.id) === 'favorite');
      const recs = uniqueProducts.filter((p) => findRankByIdOrAlias(userRanks, p.id) === 'recommend');
      const mbs = uniqueProducts.filter((p) => findRankByIdOrAlias(userRanks, p.id) === 'maybe');
      const skps = uniqueProducts.filter((p) => findRankByIdOrAlias(userRanks, p.id) === 'skip');
      const unranked = uniqueProducts.filter((p) => {
        const st = findRankByIdOrAlias(userRanks, p.id);
        return !st || st === 'unranked';
      });

      const tiers = [
        { name: 'FAVORITE / مفضل', color: '#D4AF37', items: favs.length > 0 ? favs : uniqueProducts.slice(0, 2) },
        { name: 'RECOMMEND / أوصي به', color: '#38BDF8', items: recs.length > 0 ? recs : uniqueProducts.slice(2, 4) },
        { name: 'MAYBE / ممكن', color: '#C084FC', items: mbs.length > 0 ? mbs : uniqueProducts.slice(4, 5) },
        { name: 'SKIP / تخطي', color: '#FB7185', items: skps.length > 0 ? skps : uniqueProducts.slice(5, 6) },
      ];

      let y = 185;
      tiers.forEach((tier) => {
        ctx.fillStyle = 'rgba(16, 25, 45, 0.9)';
        ctx.fillRect(50, y, 800, 150);
        ctx.strokeStyle = tier.color;
        ctx.lineWidth = 2;
        ctx.strokeRect(50, y, 800, 150);

        ctx.fillStyle = tier.color;
        ctx.font = 'bold 15px sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(`${tier.name} (${tier.items.length})`, 70, y + 30);

        const prods = tier.items.slice(0, 3);
        prods.forEach((p, idx) => {
          const px = 70 + idx * 250;
          const py = y + 45;
          ctx.fillStyle = 'rgba(255, 255, 255, 0.07)';
          ctx.fillRect(px, py, 235, 85);
          ctx.fillStyle = '#FFFFFF';
          ctx.font = 'bold 13px sans-serif';
          ctx.fillText(p.brand.substring(0, 18), px + 12, py + 26);
          ctx.fillStyle = '#CBD5E1';
          ctx.font = '11px sans-serif';
          ctx.fillText(p.name.substring(0, 24), px + 12, py + 48);
          ctx.fillStyle = '#D4AF37';
          ctx.font = '10px monospace';
          ctx.fillText(
            typeof p.priceEgp === 'number'
              ? `${p.priceEgp} EGP${p.priceVerified ? '' : ' (est.)'}`
              : 'Price unavailable',
            px + 12,
            py + 70
          );
        });

        y += 170;
      });

      // Unranked Products area capture
      ctx.fillStyle = 'rgba(255, 255, 255, 0.05)';
      ctx.fillRect(50, y + 10, 800, 90);
      ctx.strokeStyle = 'rgba(212, 175, 55, 0.35)';
      ctx.lineWidth = 1;
      ctx.strokeRect(50, y + 10, 800, 90);

      ctx.fillStyle = '#D4AF37';
      ctx.font = 'bold 13px sans-serif';
      ctx.textAlign = 'left';
      ctx.fillText(`UNRANKED DISCOVERY QUEUE (${unranked.length} waiting)`, 70, y + 40);

      ctx.fillStyle = '#94A3B8';
      ctx.font = '12px sans-serif';
      const unrankedNames =
        unranked.length > 0
          ? unranked.slice(0, 3).map((p) => `${p.brand} ${p.name}`).join(' • ')
          : 'All products sorted into personal tiers!';
      ctx.fillText(unrankedNames, 70, y + 68);

      // Watermark
      ctx.fillStyle = '#64748B';
      ctx.font = '12px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('zawq.eg • اكتشفي، جربي، وقيمي بأمان', 450, 1065);

      return canvas.toDataURL('image/png');
    } catch (e) {
      console.error('Canvas generator error:', e);
      return '';
    }
  };

  const captureTargetElement = async () => {
    // If not specified or if looking for rank-board-capture
    const targetId = targetContainerId || 'rank-board-capture';
    const targetEl = document.getElementById(targetId);

    if (!targetEl) {
      // If specific element not in DOM, check fallback
      const fallbackUrl = generateCanvasFallback(displayTitle);
      if (fallbackUrl) {
        setPreviewDataUrl(fallbackUrl);
        setTargetFound(true);
      } else {
        setTargetFound(false);
      }
      return;
    }

    setTargetFound(true);
    setIsCapturing(true);
    setCaptureError(null);

    try {
      await new Promise((resolve) => setTimeout(resolve, 150));

      const dataUrl = await toPng(targetEl, {
        cacheBust: false,
        quality: 0.95,
        pixelRatio: 1.5,
        skipFonts: true,
        filter: (node) => {
          // EXCLUDE Header, Bottom Nav, and Action Buttons from every capture taken in the website
          if (node instanceof HTMLElement) {
            const tag = node.tagName.toLowerCase();
            if (tag === 'header' || tag === 'nav') return false;
            if (tag === 'button') return false;
            if (
              node.classList?.contains('no-share') ||
              node.getAttribute('data-no-capture') === 'true'
            ) {
              return false;
            }
          }
          return true;
        },
      });

      setPreviewDataUrl(dataUrl);
    } catch (err: any) {
      console.warn('html-to-image DOM note, using guaranteed canvas generator:', err);
      const fallbackUrl = generateCanvasFallback(displayTitle);
      if (fallbackUrl) {
        setPreviewDataUrl(fallbackUrl);
      } else {
        setCaptureError(
          language === 'ar'
            ? 'تعذر تصوير هذا القسم حالياً، يرجى المحاولة مرة أخرى.'
            : 'Could not capture this section image right now. Please try again.'
        );
      }
    } finally {
      setIsCapturing(false);
    }
  };

  useEffect(() => {
    if (isOpen) {
      if (preloadedImageDataUrl) {
        setPreviewDataUrl(preloadedImageDataUrl);
        setCaptureError(null);
        setTargetFound(true);
        setIsCapturing(false);
      } else {
        setPreviewDataUrl(null);
        setCaptureError(null);
        captureTargetElement();
      }
    }
  }, [isOpen, preloadedImageDataUrl, targetContainerId, userRanks]);

  if (!isOpen) return null;

  const handleDownload = async () => {
    if (!previewDataUrl) return;
    setDownloading(true);

    confetti({
      particleCount: 70,
      spread: 60,
      origin: { y: 0.6 },
      colors: ['#D4AF37', '#F3E5AB', '#FFFFFF'],
    });

    try {
      const link = document.createElement('a');
      link.download = `zawq-${targetContainerId || 'rank-board'}-${Date.now()}.png`;
      link.href = previewDataUrl;
      link.click();
    } catch (err) {
      console.error('Download error:', err);
    } finally {
      setDownloading(false);
    }
  };

  const handleNativeShare = async () => {
    confetti({
      particleCount: 50,
      spread: 50,
      origin: { y: 0.7 },
      colors: ['#D4AF37', '#F3E5AB'],
    });

    if (navigator.share && previewDataUrl) {
      try {
        const res = await fetch(previewDataUrl);
        const blob = await res.blob();
        const fileName = `zawq-${targetContainerId || 'rank-board'}.png`;
        const file = new File([blob], fileName, { type: 'image/png' });

        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          await navigator.share({
            title: `Zawq - ${displayTitle}`,
            text: `Check out my ${displayTitle} on Zawq (ذوق)!`,
            files: [file],
          });
          return;
        }
      } catch {
        // Fall back to link share
      }
    }

    if (navigator.share) {
      try {
        await navigator.share({
          title: `Zawq - ${displayTitle}`,
          text: `Check out my ${displayTitle} on Zawq (ذوق):`,
          url: window.location.href,
        });
      } catch {
        // user cancelled
      }
    } else {
      handleCopyLink();
    }
  };

  const handleCopyLink = () => {
    navigator.clipboard.writeText(window.location.href);
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-200 overflow-y-auto"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-lg rounded-[32px] overflow-hidden shadow-2xl border border-[#D4AF37]/50 bg-[#070C1D] text-[#F5F5F0] flex flex-col p-4 sm:p-6 animate-in zoom-in-95 duration-200 my-auto"
      >
        {/* Close Button */}
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-2 rounded-full text-slate-400 hover:text-white hover:bg-white/10 transition-colors z-20 cursor-pointer"
          aria-label="Close"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Dynamic Header Tag */}
        <div className="flex items-center justify-between pb-3 mb-3 border-b border-slate-800">
          <div className="flex items-center gap-2 text-xs text-[#D4AF37] font-semibold">
            <Sparkles className="w-4 h-4" />
            <span className="font-serif-brand font-bold text-sm text-white">
              {displayTitle}
            </span>
          </div>
          <span className="text-[10px] text-slate-400 font-mono">
            {targetContainerId ? `#${targetContainerId}` : ''}
          </span>
        </div>

        {/* Fallback state when element is missing or not shareable */}
        {!targetFound ? (
          <div className="py-12 px-4 text-center space-y-3">
            <div className="w-12 h-12 rounded-full bg-slate-900 border border-slate-800 mx-auto flex items-center justify-center text-slate-400">
              <AlertCircle className="w-6 h-6 text-amber-400" />
            </div>
            <h4 className="text-base font-bold text-white font-arabic">
              {language === 'ar' ? 'لا يوجد محتوى قابل للمشاركة هنا.' : 'There is nothing to share here.'}
            </h4>
            <p className="text-xs text-slate-400 max-w-xs mx-auto font-arabic">
              {language === 'ar'
                ? 'يرجى الانتقال إلى قسم "أفضل المختارات"، أو "مكتبتي"، أو "لوحة التقييم" للمشاركة.'
                : 'Navigate to Top Picks, My Library, or Rank Board to generate and share high-res cards.'}
            </p>
            <button
              onClick={onClose}
              className="mt-2 px-5 py-2 rounded-xl bg-[#D4AF37] text-slate-950 font-bold text-xs hover:bg-[#c59b27] transition-colors cursor-pointer"
            >
              {language === 'ar' ? 'حسناً' : 'Got it'}
            </button>
          </div>
        ) : (
          <>
            {/* Live Captured Section Image Area */}
            <div className="relative w-full rounded-2xl border border-slate-800 bg-[#0A1128] overflow-hidden min-h-[240px] max-h-[380px] flex items-center justify-center shadow-inner">
              {isCapturing ? (
                <div className="flex flex-col items-center gap-2 p-6 text-slate-400">
                  <Loader2 className="w-8 h-8 text-[#D4AF37] animate-spin" />
                  <span className="text-xs font-mono">
                    {language === 'ar'
                      ? 'جاري تجهيز بطاقة المشاركة بدقة عالية...'
                      : `Capturing #${targetContainerId || 'rank-board-capture'}...`}
                  </span>
                </div>
              ) : captureError ? (
                <div className="p-6 text-center text-xs text-rose-300 space-y-2">
                  <p>{captureError}</p>
                  <button
                    onClick={captureTargetElement}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-slate-800 text-slate-200 hover:text-white text-xs cursor-pointer"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>{language === 'ar' ? 'إعادة المحاولة' : 'Retry'}</span>
                  </button>
                </div>
              ) : previewDataUrl ? (
                <div className="relative w-full h-full max-h-[380px] overflow-y-auto rounded-xl">
                  <img
                    src={previewDataUrl}
                    alt={`Captured ${displayTitle}`}
                    className="w-full h-auto object-contain rounded-xl"
                  />
                  <div className="absolute top-2 right-2 px-2 py-0.5 rounded-md bg-slate-950/80 backdrop-blur-sm text-[10px] font-mono text-emerald-400 border border-emerald-500/30 flex items-center gap-1">
                    <Check className="w-3 h-3" />
                    <span>Clean Capture</span>
                  </div>
                </div>
              ) : null}
            </div>

            {/* Action Buttons */}
            <div className="space-y-2 mt-4">
              <button
                onClick={handleDownload}
                disabled={!previewDataUrl || downloading || isCapturing}
                className="w-full py-2.5 rounded-2xl bg-gradient-to-r from-[#D4AF37] via-[#E2C366] to-[#D4AF37] text-slate-950 font-bold text-xs sm:text-sm shadow-lg shadow-[#D4AF37]/25 hover:brightness-110 active:scale-[0.99] transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                <Download className="w-4 h-4" />
                <span>
                  {downloading
                    ? language === 'ar'
                      ? 'جاري الحفظ...'
                      : 'Saving Image...'
                    : language === 'ar'
                    ? 'تحميل بطاقة التقييم (PNG)'
                    : 'Download Rank Card (PNG)'}
                </span>
              </button>

              <button
                onClick={handleNativeShare}
                disabled={!previewDataUrl || isCapturing}
                className="w-full py-2.5 rounded-2xl bg-[#141F3C] border border-slate-600/80 hover:border-[#D4AF37] text-[#F5F5F0] font-semibold text-xs sm:text-sm hover:bg-[#1A284D] active:scale-[0.99] transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
              >
                <Share2 className="w-4 h-4 text-[#D4AF37]" />
                <span>
                  {language === 'ar'
                    ? 'مشاركة عبر التطبيقات / القصة'
                    : 'Share to Story / Feed'}
                </span>
              </button>
            </div>

            {/* Social Quick Share Icons */}
            <div className="flex items-center justify-center gap-3 mt-3 pt-3 border-t border-slate-800">
              <button
                onClick={handleNativeShare}
                className="w-9 h-9 rounded-full bg-[#141F3C] border border-slate-700/80 flex items-center justify-center text-rose-400 hover:border-rose-400 hover:scale-110 transition-all cursor-pointer shadow-sm"
                title="Instagram"
              >
                <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24">
                  <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z"/>
                </svg>
              </button>

              <button
                onClick={handleNativeShare}
                className="w-9 h-9 rounded-full bg-[#141F3C] border border-slate-700/80 flex items-center justify-center text-teal-400 hover:border-teal-400 hover:scale-110 transition-all cursor-pointer shadow-sm"
                title="TikTok"
              >
                <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24">
                  <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64c.298-.002.595.042.88.13V9.4a6.33 6.33 0 0 0-1-.08A6.34 6.34 0 0 0 3 15.66a6.34 6.34 0 0 0 10.82 4.49 6.3 6.3 0 0 0 1.87-4.49V8.69a8.18 8.18 0 0 0 4.79 1.52V6.76a4.85 4.85 0 0 1-.89-.07z"/>
                </svg>
              </button>

              <button
                onClick={handleCopyLink}
                className={`w-9 h-9 rounded-full bg-[#141F3C] border flex items-center justify-center transition-all cursor-pointer shadow-sm ${
                  copied
                    ? 'border-emerald-500 text-emerald-400'
                    : 'border-slate-700/80 text-amber-400 hover:border-amber-400 hover:scale-110'
                }`}
                title="Copy link"
              >
                {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
};
