import React, { useRef, useState, useEffect } from 'react';
import { X, Download, Share2, Sparkles, Heart, Star, Circle, Ban, Check, Copy, Eye, RefreshCw } from 'lucide-react';
import { toPng } from 'html-to-image';
import confetti from 'canvas-confetti';
import { Product, ProductStatus } from '../types';

interface ShareImageModalProps {
  isOpen: boolean;
  onClose: () => void;
  products: Product[];
  userRanks: Record<string, ProductStatus>;
  shelfTitle?: string;
  language: 'en' | 'ar';
  theme: 'dark' | 'light';
}

export const ShareImageModal: React.FC<ShareImageModalProps> = ({
  isOpen,
  onClose,
  products,
  userRanks,
  shelfTitle,
  language,
  theme,
}) => {
  const cardRef = useRef<HTMLDivElement>(null);
  const [copied, setCopied] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [previewDataUrl, setPreviewDataUrl] = useState<string | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);

  // Get products by user's actual tiers
  const favorites = products.filter((p) => userRanks[p.id] === 'favorite');
  const recommends = products.filter((p) => userRanks[p.id] === 'recommend');
  const maybes = products.filter((p) => userRanks[p.id] === 'maybe');
  const skips = products.filter((p) => userRanks[p.id] === 'skip');

  // Fallbacks if user hasn't ranked enough items yet
  const displayFavorites = favorites.length > 0 ? favorites : products.slice(0, 2);
  const displayRecommends = recommends.length > 0 ? recommends : products.slice(2, 4);
  const displayMaybes = maybes.length > 0 ? maybes : products.slice(4, 5);
  const displaySkips = skips.length > 0 ? skips : products.slice(5, 6);

  // Canvas fallback renderer in case of cross-origin or canvas security restrictions
  const generateCanvasFallback = (
    items: { favs: Product[]; recs: Product[]; mbs: Product[]; skps: Product[] },
    title: string
  ): string => {
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 800;
      canvas.height = 1000;
      const ctx = canvas.getContext('2d');
      if (!ctx) return '';

      // Background gradient
      const gradient = ctx.createLinearGradient(0, 0, 0, 1000);
      gradient.addColorStop(0, '#070C1D');
      gradient.addColorStop(0.5, '#0A1128');
      gradient.addColorStop(1, '#050814');
      ctx.fillStyle = gradient;
      ctx.fillRect(0, 0, 800, 1000);

      // Gold framing
      ctx.strokeStyle = '#D4AF37';
      ctx.lineWidth = 4;
      ctx.strokeRect(24, 24, 752, 952);

      ctx.strokeStyle = 'rgba(212, 175, 55, 0.3)';
      ctx.lineWidth = 1;
      ctx.strokeRect(32, 32, 736, 936);

      // Header
      ctx.fillStyle = '#D4AF37';
      ctx.font = 'bold 36px serif';
      ctx.textAlign = 'center';
      ctx.fillText('Zawq. ذوق', 400, 90);

      ctx.fillStyle = '#FFFFFF';
      ctx.font = 'bold 24px sans-serif';
      ctx.fillText(title || 'My Top Picks', 400, 130);

      ctx.fillStyle = '#94A3B8';
      ctx.font = '14px sans-serif';
      ctx.fillText('Verified Beauty Taste Shelf & 4-Tier Library', 400, 160);

      // Tiers
      const tiers = [
        { name: 'FAVORITE', color: '#F59E0B', items: items.favs },
        { name: 'RECOMMEND', color: '#3B82F6', items: items.recs },
        { name: 'MAYBE', color: '#A855F7', items: items.mbs },
        { name: 'SKIP', color: '#F43F5E', items: items.skps },
      ];

      let y = 190;
      tiers.forEach((tier) => {
        ctx.fillStyle = 'rgba(19, 31, 63, 0.85)';
        ctx.fillRect(50, y, 700, 160);
        ctx.strokeStyle = tier.color;
        ctx.lineWidth = 2;
        ctx.strokeRect(50, y, 700, 160);

        ctx.fillStyle = tier.color;
        ctx.font = 'bold 16px sans-serif';
        ctx.textAlign = 'left';
        ctx.fillText(tier.name, 70, y + 32);

        const prods = tier.items.slice(0, 3);
        prods.forEach((p, idx) => {
          const px = 70 + idx * 220;
          const py = y + 50;
          ctx.fillStyle = 'rgba(255, 255, 255, 0.08)';
          ctx.fillRect(px, py, 200, 90);
          ctx.fillStyle = '#F8FAFC';
          ctx.font = 'bold 13px sans-serif';
          ctx.fillText(p.brand.substring(0, 18), px + 12, py + 30);
          ctx.fillStyle = '#CBD5E1';
          ctx.font = '12px sans-serif';
          ctx.fillText(p.name.substring(0, 22), px + 12, py + 52);
          ctx.fillStyle = '#D4AF37';
          ctx.font = '11px sans-serif';
          ctx.fillText(p.category, px + 12, py + 72);
        });

        y += 180;
      });

      // Footer
      ctx.fillStyle = '#94A3B8';
      ctx.font = '14px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('zawq.eg • اكتشفي، جربي، وقيمي بأمان', 400, 940);

      return canvas.toDataURL('image/png');
    } catch {
      return '';
    }
  };

  // Auto capture with html-to-image when opening modal
  useEffect(() => {
    if (isOpen && cardRef.current) {
      setIsGenerating(true);
      const timer = setTimeout(() => {
        if (!cardRef.current) return;
        toPng(cardRef.current, {
          cacheBust: false,
          quality: 0.95,
          skipFonts: true,
          fontEmbedCSS: '',
        })
          .then((dataUrl) => {
            setPreviewDataUrl(dataUrl);
            setIsGenerating(false);
          })
          .catch((err) => {
            console.warn('html-to-image fallback to canvas generator:', err);
            const fallback = generateCanvasFallback(
              {
                favs: displayFavorites,
                recs: displayRecommends,
                mbs: displayMaybes,
                skps: displaySkips,
              },
              shelfTitle || 'My Top Picks'
            );
            setPreviewDataUrl(fallback);
            setIsGenerating(false);
          });
      }, 350);

      return () => clearTimeout(timer);
    }
  }, [isOpen, userRanks]);

  if (!isOpen) return null;

  const handleDownload = async () => {
    setDownloading(true);
    confetti({
      particleCount: 80,
      spread: 70,
      origin: { y: 0.6 },
      colors: ['#D4AF37', '#F3E5AB', '#FFFFFF'],
    });

    try {
      let dataUrl = previewDataUrl;
      if (!dataUrl && cardRef.current) {
        try {
          dataUrl = await toPng(cardRef.current, {
            cacheBust: false,
            quality: 0.95,
            skipFonts: true,
            fontEmbedCSS: '',
          });
        } catch {
          dataUrl = generateCanvasFallback(
            {
              favs: displayFavorites,
              recs: displayRecommends,
              mbs: displayMaybes,
              skps: displaySkips,
            },
            shelfTitle || 'My Top Picks'
          );
        }
      }
      if (!dataUrl) {
        dataUrl = generateCanvasFallback(
          {
            favs: displayFavorites,
            recs: displayRecommends,
            mbs: displayMaybes,
            skps: displaySkips,
          },
          shelfTitle || 'My Top Picks'
        );
      }
      if (dataUrl) {
        const link = document.createElement('a');
        link.download = `zawq-my-top-picks-${Date.now()}.png`;
        link.href = dataUrl;
        link.click();
      }
    } catch (err) {
      console.error('Download error:', err);
    } finally {
      setDownloading(false);
    }
  };

  const handleNativeShare = async () => {
    confetti({
      particleCount: 60,
      spread: 60,
      origin: { y: 0.7 },
      colors: ['#D4AF37', '#F3E5AB'],
    });

    if (navigator.share && previewDataUrl) {
      try {
        const res = await fetch(previewDataUrl);
        const blob = await res.blob();
        const file = new File([blob], 'zawq-my-top-picks.png', { type: 'image/png' });
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          await navigator.share({
            title: 'Zawq - My Top Picks',
            text: 'Check out my verified beauty taste shelf on Zawq (ذوق)!',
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
          title: 'Zawq - My Top Skincare Picks',
          text: 'Check out my personal skincare favorites and rankings on Zawq:',
          url: window.location.href,
        });
      } catch {
        // Cancelled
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
        className="relative w-full max-w-md rounded-[36px] overflow-hidden shadow-2xl border border-[#D4AF37]/40 bg-[#070C1D] text-[#F5F5F0] flex flex-col p-5 sm:p-6 animate-in zoom-in-95 duration-200 my-auto"
      >
        {/* Close Button */}
        <button
          onClick={onClose}
          className="absolute top-4 right-4 p-2 rounded-full text-slate-400 hover:text-white hover:bg-white/10 transition-colors z-20 cursor-pointer"
          aria-label="Close"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Dynamic Preview Header Tag */}
        <div className="flex items-center justify-between pb-2 mb-2 border-b border-slate-800">
          <div className="flex items-center gap-1.5 text-xs text-[#D4AF37] font-semibold">
            <Eye className="w-3.5 h-3.5" />
            <span>Dynamic Card Preview</span>
          </div>
          <span className="text-[10px] text-slate-400 font-mono">
            {isGenerating ? 'Rendering DOM...' : 'Live Captured Shelf'}
          </span>
        </div>

        {/* DOM Capture Template Element (#0A1128 navy background + #D4AF37 gold accents) */}
        <div
          ref={cardRef}
          id="zawq-taste-shelf-card"
          className="relative rounded-3xl border border-[#D4AF37]/50 bg-[#0A1128] text-[#F5F5F0] p-5 shadow-2xl overflow-hidden"
        >
          {/* Subtle Ambient Radial Highlight */}
          <div className="absolute top-0 right-0 w-48 h-48 bg-[#D4AF37]/10 rounded-full blur-2xl pointer-events-none" />
          <div className="absolute bottom-0 left-0 w-40 h-40 bg-purple-900/10 rounded-full blur-2xl pointer-events-none" />

          {/* Logo & Header */}
          <div className="flex flex-col items-center text-center relative z-10 mb-3">
            <div className="flex items-center gap-1.5 mb-1">
              <Sparkles className="w-4 h-4 text-[#D4AF37]" />
              <h3 className="font-serif-brand text-2xl font-bold tracking-tight text-[#D4AF37]">
                Zawq<span className="text-white">.</span>
              </h3>
              <span className="text-xs text-[#D4AF37] font-arabic ml-1">ذوق</span>
            </div>

            <h4 className="text-lg font-bold text-white font-serif-brand">
              {shelfTitle || 'My Top Picks'}
            </h4>
            <p className="text-[11px] text-slate-300 font-sans tracking-wide">
              Verified Skincare Library & Tiers
            </p>
          </div>

          {/* 4-Tier Shelf - Captures ALL ranked products */}
          <div className="rounded-2xl border border-slate-700/70 bg-[#0B142E]/95 p-3.5 shadow-inner relative z-10 space-y-3">
            {/* Tier 1: Favorite */}
            <div className="bg-[#131F3F]/80 rounded-xl p-2 border border-amber-500/30">
              <div className="flex items-center justify-between pb-1.5 mb-1.5 border-b border-amber-500/20">
                <div className="flex items-center gap-1.5">
                  <Heart className="w-3.5 h-3.5 text-amber-400 fill-amber-400" />
                  <span className="text-xs font-bold text-amber-300">Favorite / مفضل</span>
                </div>
                <span className="text-[10px] text-slate-400 font-mono">{displayFavorites.length} items</span>
              </div>
              <div className="flex flex-wrap gap-2 items-center">
                {displayFavorites.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-slate-900/90 border border-slate-700 shadow-sm"
                  >
                    <img
                      src={item.imageUrl}
                      alt={item.name}
                      className="w-8 h-8 rounded-md object-cover"
                      crossOrigin="anonymous"
                    />
                    <div className="max-w-[130px] text-left">
                      <p className="text-[10px] font-bold text-white truncate">{item.name}</p>
                      <p className="text-[8px] text-slate-400 truncate">{item.brand}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Tier 2: Recommend */}
            <div className="bg-[#131F3F]/80 rounded-xl p-2 border border-blue-500/30">
              <div className="flex items-center justify-between pb-1.5 mb-1.5 border-b border-blue-500/20">
                <div className="flex items-center gap-1.5">
                  <Star className="w-3.5 h-3.5 text-blue-400 fill-blue-400" />
                  <span className="text-xs font-bold text-blue-300">Recommend / أوصي به</span>
                </div>
                <span className="text-[10px] text-slate-400 font-mono">{displayRecommends.length} items</span>
              </div>
              <div className="flex flex-wrap gap-2 items-center">
                {displayRecommends.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-slate-900/90 border border-slate-700 shadow-sm"
                  >
                    <img
                      src={item.imageUrl}
                      alt={item.name}
                      className="w-8 h-8 rounded-md object-cover"
                      crossOrigin="anonymous"
                    />
                    <div className="max-w-[130px] text-left">
                      <p className="text-[10px] font-bold text-white truncate">{item.name}</p>
                      <p className="text-[8px] text-slate-400 truncate">{item.brand}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Tier 3: Maybe */}
            <div className="bg-[#131F3F]/80 rounded-xl p-2 border border-purple-500/30">
              <div className="flex items-center justify-between pb-1.5 mb-1.5 border-b border-purple-500/20">
                <div className="flex items-center gap-1.5">
                  <Circle className="w-3.5 h-3.5 text-purple-400 fill-purple-400/40" />
                  <span className="text-xs font-bold text-purple-300">Maybe / ممكن</span>
                </div>
                <span className="text-[10px] text-slate-400 font-mono">{displayMaybes.length} items</span>
              </div>
              <div className="flex flex-wrap gap-2 items-center">
                {displayMaybes.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-slate-900/90 border border-slate-700 shadow-sm"
                  >
                    <img
                      src={item.imageUrl}
                      alt={item.name}
                      className="w-8 h-8 rounded-md object-cover"
                      crossOrigin="anonymous"
                    />
                    <div className="max-w-[130px] text-left">
                      <p className="text-[10px] font-bold text-white truncate">{item.name}</p>
                      <p className="text-[8px] text-slate-400 truncate">{item.brand}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Tier 4: Skip */}
            <div className="bg-[#131F3F]/80 rounded-xl p-2 border border-rose-500/30">
              <div className="flex items-center justify-between pb-1.5 mb-1.5 border-b border-rose-500/20">
                <div className="flex items-center gap-1.5">
                  <Ban className="w-3.5 h-3.5 text-rose-400" />
                  <span className="text-xs font-bold text-rose-300">Skip / تخطي</span>
                </div>
                <span className="text-[10px] text-slate-400 font-mono">{displaySkips.length} items</span>
              </div>
              <div className="flex flex-wrap gap-2 items-center">
                {displaySkips.map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center gap-1.5 px-2 py-1 rounded-lg bg-slate-900/90 border border-slate-700 shadow-sm"
                  >
                    <img
                      src={item.imageUrl}
                      alt={item.name}
                      className="w-8 h-8 rounded-md object-cover"
                      crossOrigin="anonymous"
                    />
                    <div className="max-w-[130px] text-left">
                      <p className="text-[10px] font-bold text-white truncate">{item.name}</p>
                      <p className="text-[8px] text-slate-400 truncate">{item.brand}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Footer Card Watermark */}
          <div className="flex items-center justify-between pt-3 text-[10px] text-slate-400 relative z-10 font-arabic">
            <span>ذوق - اكتشفي، جربي، وقيمي بأمان</span>
            <span className="font-mono text-[#D4AF37]">zawq.eg</span>
          </div>
        </div>

        {/* Action Buttons */}
        <div className="space-y-2.5 mt-4">
          {/* Download Image Button (Solid Gold) */}
          <button
            onClick={handleDownload}
            disabled={downloading}
            className="w-full py-3 rounded-2xl bg-gradient-to-r from-[#D4AF37] via-[#E2C366] to-[#D4AF37] text-slate-950 font-bold text-sm shadow-lg shadow-[#D4AF37]/25 hover:brightness-110 active:scale-[0.99] transition-all flex items-center justify-center gap-2 cursor-pointer"
          >
            <Download className="w-4 h-4" />
            <span>{downloading ? 'Capturing High-Res...' : 'Download Image'}</span>
          </button>

          {/* Share Button (Dark Outline) */}
          <button
            onClick={handleNativeShare}
            className="w-full py-3 rounded-2xl bg-[#141F3C] border border-slate-600/80 hover:border-[#D4AF37] text-[#F5F5F0] font-semibold text-sm hover:bg-[#1A284D] active:scale-[0.99] transition-all flex items-center justify-center gap-2 cursor-pointer"
          >
            <Share2 className="w-4 h-4 text-[#D4AF37]" />
            <span>Share to Story / Feed</span>
          </button>
        </div>

        {/* 4 Social Circular Buttons row */}
        <div className="flex items-center justify-center gap-3.5 mt-4 pt-3 border-t border-slate-800">
          {/* Instagram */}
          <button
            onClick={handleNativeShare}
            className="w-10 h-10 rounded-full bg-[#141F3C] border border-slate-700/80 flex items-center justify-center text-rose-400 hover:border-rose-400 hover:scale-110 transition-all cursor-pointer shadow-sm"
            title="Share to Instagram Story"
          >
            <svg className="w-5 h-5 fill-current" viewBox="0 0 24 24">
              <path d="M12 2.163c3.204 0 3.584.012 4.85.07 3.252.148 4.771 1.691 4.919 4.919.058 1.265.069 1.645.069 4.849 0 3.205-.012 3.584-.069 4.849-.149 3.225-1.664 4.771-4.919 4.919-1.266.058-1.644.07-4.85.07-3.204 0-3.584-.012-4.849-.07-3.26-.149-4.771-1.699-4.919-4.92-.058-1.265-.07-1.644-.07-4.849 0-3.204.013-3.583.07-4.849.149-3.227 1.664-4.771 4.919-4.919 1.266-.057 1.645-.069 4.849-.069zm0-2.163c-3.259 0-3.667.014-4.947.072-4.358.2-6.78 2.618-6.98 6.98-.059 1.281-.073 1.689-.073 4.948 0 3.259.014 3.668.072 4.948.2 4.358 2.618 6.78 6.98 6.98 1.281.058 1.689.072 4.948.072 3.259 0 3.668-.014 4.948-.072 4.354-.2 6.782-2.618 6.979-6.98.059-1.28.073-1.689.073-4.948 0-3.259-.014-3.667-.072-4.947-.196-4.354-2.617-6.78-6.979-6.98-1.281-.059-1.69-.073-4.949-.073zm0 5.838c-3.403 0-6.162 2.759-6.162 6.162s2.759 6.163 6.162 6.163 6.162-2.759 6.162-6.163c0-3.403-2.759-6.162-6.162-6.162zm0 10.162c-2.209 0-4-1.79-4-4 0-2.209 1.791-4 4-4s4 1.791 4 4c0 2.21-1.791 4-4 4zm6.406-11.845c-.796 0-1.441.645-1.441 1.44s.645 1.44 1.441 1.44c.795 0 1.439-.645 1.439-1.44s-.644-1.44-1.439-1.44z"/>
            </svg>
          </button>

          {/* TikTok */}
          <button
            onClick={handleNativeShare}
            className="w-10 h-10 rounded-full bg-[#141F3C] border border-slate-700/80 flex items-center justify-center text-teal-400 hover:border-teal-400 hover:scale-110 transition-all cursor-pointer shadow-sm"
            title="Share on TikTok"
          >
            <svg className="w-5 h-5 fill-current" viewBox="0 0 24 24">
              <path d="M19.59 6.69a4.83 4.83 0 0 1-3.77-4.25V2h-3.45v13.67a2.89 2.89 0 0 1-5.2 1.74 2.89 2.89 0 0 1 2.31-4.64c.298-.002.595.042.88.13V9.4a6.33 6.33 0 0 0-1-.08A6.34 6.34 0 0 0 3 15.66a6.34 6.34 0 0 0 10.82 4.49 6.3 6.3 0 0 0 1.87-4.49V8.69a8.18 8.18 0 0 0 4.79 1.52V6.76a4.85 4.85 0 0 1-.89-.07z"/>
            </svg>
          </button>

          {/* X (Twitter) */}
          <button
            onClick={handleNativeShare}
            className="w-10 h-10 rounded-full bg-[#141F3C] border border-slate-700/80 flex items-center justify-center text-slate-200 hover:border-white hover:scale-110 transition-all cursor-pointer shadow-sm"
            title="Share to X"
          >
            <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24">
              <path d="M18.244 2.25h3.308l-7.227 8.26 8.502 11.24H16.17l-5.214-6.817L4.99 21.75H1.68l7.73-8.835L1.254 2.25H8.08l4.713 6.231zm-1.161 17.52h1.833L7.084 4.126H5.117z"/>
            </svg>
          </button>

          {/* Copy Link */}
          <button
            onClick={handleCopyLink}
            className={`w-10 h-10 rounded-full bg-[#141F3C] border flex items-center justify-center transition-all cursor-pointer shadow-sm ${
              copied
                ? 'border-emerald-500 text-emerald-400'
                : 'border-slate-700/80 text-amber-400 hover:border-amber-400 hover:scale-110'
            }`}
            title="Copy link"
          >
            {copied ? <Check className="w-4 h-4" /> : <Copy className="w-4 h-4" />}
          </button>
        </div>
      </div>
    </div>
  );
};
