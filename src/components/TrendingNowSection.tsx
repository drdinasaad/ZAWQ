import React, { useState, useMemo } from 'react';
import {
  TrendingUp,
  Heart,
  Bookmark,
  Sparkles,
  Flame,
  ArrowUpRight,
  Eye,
  ShoppingBag,
  BarChart2,
  List,
} from 'lucide-react';
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  Cell,
  CartesianGrid,
} from 'recharts';
import { Product, ProductStatus } from '../types';
import { sanitizeImageUrl, hasVerifiedRating, hasVerifiedReviewsCount } from '../services/catalogSanitizer';
import { deduplicateCatalogProducts, findRankByIdOrAlias } from '../services/productIdentity';

interface TrendingNowSectionProps {
  products: Product[];
  userRanks: Record<string, ProductStatus>;
  onOpenProductDetail: (product: Product) => void;
  onToggleWishlist?: (product: Product) => void;
  language: 'en' | 'ar';
  theme: 'dark' | 'light';
}

interface TrendingItem {
  id: string;
  name: string;
  nameAr?: string;
  brand: string;
  shortName: string;
  category: string;
  priceEgp: number | null;
  rating: number | null;
  reviewsCount: number | null;
  engagementScore: number;
  imageUrl: string;
  isUserWishlisted: boolean;
  product: Product;
}

export const TrendingNowSection: React.FC<TrendingNowSectionProps> = ({
  products,
  userRanks,
  onOpenProductDetail,
  onToggleWishlist,
  language,
  theme,
}) => {
  const isDark = theme === 'dark';
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [activeView, setActiveView] = useState<'chart' | 'split'>('split');
  const [hoveredProductId, setHoveredProductId] = useState<string | null>(null);

  // Compute catalog popularity based on catalog review counts, ratings, and user library actions
  const trendingData: TrendingItem[] = useMemo(() => {
    return deduplicateCatalogProducts(products)
      .map((p) => {
        const userStatus = findRankByIdOrAlias(userRanks, p.id);
        const isUserWishlisted = userStatus === 'wishlist';
        const isUserSaved = Boolean(userStatus && userStatus !== 'unranked' && userStatus !== 'skip');
        const reviewsCount = hasVerifiedReviewsCount(p) ? p.reviewsCount! : null;
        const rating = hasVerifiedRating(p) ? p.rating! : null;
        const engagementScore = (reviewsCount ?? 0) + (isUserSaved ? 1 : 0);

        const shortName = p.name.length > 16 ? p.name.slice(0, 14) + '...' : p.name;

        return {
          id: p.id,
          name: p.name,
          nameAr: p.nameAr,
          brand: p.brand,
          shortName,
          category: p.category,
          priceEgp: typeof p.priceEgp === 'number' && p.priceEgp > 0 ? p.priceEgp : null,
          rating,
          reviewsCount,
          engagementScore,
          imageUrl: sanitizeImageUrl(p.imageUrl),
          isUserWishlisted,
          product: p,
        };
      })
      .filter((item) => {
        if (selectedCategory === 'all') return true;
        return item.category.toLowerCase() === selectedCategory.toLowerCase();
      })
      .sort((a, b) => {
        if (b.engagementScore !== a.engagementScore) return b.engagementScore - a.engagementScore;
        return (b.rating ?? 0) - (a.rating ?? 0);
      })
      .slice(0, 7);
  }, [products, userRanks, selectedCategory]);

  const topPodium = trendingData.slice(0, 3);

  // Custom luxury tooltip for Recharts
  const CustomTooltip = ({ active, payload }: any) => {
    if (active && payload && payload.length) {
      const data: TrendingItem = payload[0].payload;
      return (
        <div
          className={`p-3.5 rounded-2xl border shadow-2xl backdrop-blur-md max-w-[260px] animate-in fade-in duration-150 ${
            isDark
              ? 'bg-[#0A1128]/95 border-[#D4AF37]/50 text-white shadow-black/80'
              : 'bg-white/95 border-[#D4AF37]/40 text-[#0A1128] shadow-[0_10px_30px_rgba(10,17,40,0.15)]'
          }`}
        >
          <div className="flex items-center gap-2.5 mb-2">
            {data.imageUrl ? (
              <img
                src={data.imageUrl}
                alt={data.name}
                className="w-11 h-11 rounded-xl object-cover border border-[#D4AF37]/30 shrink-0"
                referrerPolicy="no-referrer"
              />
            ) : (
              <div className="w-11 h-11 rounded-xl border border-[#D4AF37]/30 bg-slate-900/60 flex items-center justify-center shrink-0">
                <Sparkles className="w-4 h-4 text-[#D4AF37]/60" />
              </div>
            )}
            <div className="min-w-0">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#D4AF37]">
                {data.brand}
              </span>
              <p className="text-xs font-bold truncate line-clamp-1">
                {language === 'ar' && data.nameAr ? data.nameAr : data.name}
              </p>
              <div className="flex items-center gap-1.5 text-[10px] text-slate-400">
                <span className={data.rating !== null ? 'text-amber-400' : 'text-slate-400'}>
                  {data.rating !== null ? `★ ${data.rating.toFixed(1)}` : language === 'ar' ? 'بدون تقييم' : 'Unrated'}
                </span>
                <span>•</span>
                <span>{data.category}</span>
              </div>
            </div>
          </div>

          <div className="pt-2 border-t border-slate-700/30 flex items-center justify-between text-xs font-mono">
            <span className="text-slate-400 flex items-center gap-1">
              <Bookmark className="w-3 h-3 text-[#D4AF37] fill-[#D4AF37]" />
              {language === 'ar' ? 'مراجعات الكتالوج:' : 'Catalog Reviews:'}
            </span>
            <span className="font-bold text-[#D4AF37] tabular-nums">
              {data.reviewsCount !== null
                ? `${data.reviewsCount.toLocaleString()} ${language === 'ar' ? 'مراجعة' : 'reviews'}`
                : language === 'ar'
                ? 'غير متوفر'
                : 'Unavailable'}
            </span>
          </div>

          <div className="mt-1 flex items-center justify-between text-[11px] text-slate-400">
            <span>{language === 'ar' ? 'السعر:' : 'Price:'}</span>
            <span className="font-bold text-[#D4AF37]">
              {data.priceEgp !== null
                ? `${data.priceEgp.toLocaleString()} EGP${!data.product.priceVerified ? (language === 'ar' ? ' (تقديري)' : ' (est.)') : ''}`
                : language === 'ar'
                ? 'غير متوفر'
                : 'Unavailable'}
            </span>
          </div>

          <p className="text-[10px] text-center text-[#D4AF37]/80 mt-2 font-arabic italic">
            {language === 'ar' ? 'اضغطي للمعاينة الكاملة' : 'Click bar to inspect details'}
          </p>
        </div>
      );
    }
    return null;
  };

  const isAr = language === 'ar';

  return (
    <section
      className={`rounded-2xl border p-5 sm:p-6 transition-colors duration-300 relative overflow-hidden ${
        isDark
          ? 'bg-[#0E162E] border-slate-800'
          : 'bg-white border-[#E5DFD3] shadow-[0_2px_14px_rgba(10,17,40,0.03)]'
      }`}
    >
      {/* Top Header Bar */}
      <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4 mb-5">
        <div>
          <span
            className={`text-[11px] font-semibold uppercase tracking-wider block mb-1 font-arabic ${
              isDark ? 'text-[#D4AF37]' : 'text-[#8C6D1F]'
            }`}
          >
            {isAr ? 'أبرز مستحضرات الكتالوج' : 'Top Catalog Highlights'}
          </span>

          <h3
            className={`text-xl sm:text-2xl font-bold font-serif-brand ${
              isDark ? 'text-[#F5F5F0]' : 'text-[#0A1128]'
            }`}
          >
            {isAr ? 'الأكثر مراجعة وتقييماً في ذوق' : 'Most Reviewed & Rated'}
          </h3>
          <p className={`text-xs font-arabic ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
            {isAr
              ? 'ترتيب مبني على التقييمات والمراجعات المسجلة وتفاعلات مكتبتكِ'
              : 'Sorted by catalog review counts, verified ratings, and your saved items'}
          </p>
        </div>

        {/* Category Filters & View Toggle */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Category Filters */}
          <div
            className={`flex items-center p-1 rounded-2xl border text-xs max-w-full overflow-x-auto no-scrollbar ${
              isDark ? 'bg-[#0A1128]/80 border-slate-800' : 'bg-[#F6F3ED] border-[#E5DFD3]'
            }`}
          >
            {[
              { id: 'all', labelEn: 'All', labelAr: 'الكل' },
              { id: 'skincare', labelEn: 'Skincare', labelAr: 'العناية' },
              { id: 'fragrance', labelEn: 'Fragrance', labelAr: 'العطور' },
              { id: 'haircare', labelEn: 'Haircare', labelAr: 'الشعر' },
            ].map((cat) => (
              <button
                key={cat.id}
                type="button"
                onClick={() => setSelectedCategory(cat.id)}
                className={`px-3 py-1.5 rounded-xl font-medium transition-colors cursor-pointer whitespace-nowrap font-arabic ${
                  selectedCategory === cat.id
                    ? 'bg-[#D4AF37] text-[#0A1128] font-bold shadow-xs'
                    : isDark
                    ? 'text-slate-300 hover:text-white'
                    : 'text-slate-700 hover:text-[#0A1128]'
                }`}
              >
                {isAr ? cat.labelAr : cat.labelEn}
              </button>
            ))}
          </div>

          {/* View Mode Toggle */}
          <div
            className={`hidden sm:flex items-center p-1 rounded-2xl border text-xs ${
              isDark ? 'bg-[#0A1128]/80 border-slate-800' : 'bg-[#F6F3ED] border-[#E5DFD3]'
            }`}
          >
            <button
              type="button"
              onClick={() => setActiveView('split')}
              className={`p-1.5 rounded-xl transition-colors cursor-pointer ${
                activeView === 'split'
                  ? isDark
                    ? 'bg-[#1C2541] text-[#D4AF37]'
                    : 'bg-white text-[#8C6D1F] shadow-xs'
                  : isDark
                  ? 'text-slate-400 hover:text-white'
                  : 'text-slate-500 hover:text-[#0A1128]'
              }`}
              title={isAr ? 'عرض مزدوج (رسم بياني وأبرز 3)' : 'Split View (Chart & Top 3)'}
              aria-label={isAr ? 'عرض مزدوج' : 'Split View'}
            >
              <BarChart2 className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => setActiveView('chart')}
              className={`p-1.5 rounded-xl transition-colors cursor-pointer ${
                activeView === 'chart'
                  ? isDark
                    ? 'bg-[#1C2541] text-[#D4AF37]'
                    : 'bg-white text-[#8C6D1F] shadow-xs'
                  : isDark
                  ? 'text-slate-400 hover:text-white'
                  : 'text-slate-500 hover:text-[#0A1128]'
              }`}
              title={isAr ? 'عرض الرسم البياني الكامل' : 'Full Chart View'}
              aria-label={isAr ? 'عرض الرسم البياني الكامل' : 'Full Chart View'}
            >
              <List className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Main Content Area */}
      <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
        {/* RECHARTS BAR CHART VISUALIZATION */}
        <div className={`${activeView === 'split' ? 'lg:col-span-7' : 'lg:col-span-12'} min-w-0`}>
          <div
            className={`p-3 sm:p-5 rounded-2xl border ${
              isDark ? 'bg-[#0A1128]/70 border-slate-800/80' : 'bg-white/80 border-[#E5E5DF]'
            }`}
          >
            <div className="flex flex-wrap items-center justify-between gap-1.5 mb-3 text-xs">
              <span className={`font-semibold flex items-center gap-1.5 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                <Bookmark className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />
                {language === 'ar' ? 'عدد المراجعات والتفاعل المسجل في الكتالوج' : 'Catalog Review & Library Engagement'}
              </span>
              <span className="text-[11px] text-[#D4AF37] font-mono font-bold">
                {language === 'ar' ? 'اضغطي على أي عمود للمعاينة' : 'Interactive • Click Bar'}
              </span>
            </div>

            {/* Recharts Container with explicit height and LTR SVG coordinates */}
            <div className="w-full h-[260px] sm:h-[280px]" dir="ltr">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={trendingData}
                  layout="vertical"
                  margin={{ top: 5, right: 12, left: 4, bottom: 5 }}
                  onClick={(e: any) => {
                    if (e && e.activePayload && e.activePayload.length) {
                      const item = e.activePayload[0].payload as TrendingItem;
                      onOpenProductDetail(item.product);
                    }
                  }}
                >
                  <defs>
                    <linearGradient id="goldBarGradient" x1="0" y1="0" x2="1" y2="0">
                      <stop offset="0%" stopColor="#C79448" stopOpacity={0.8} />
                      <stop offset="100%" stopColor="#F3E5AB" stopOpacity={1} />
                    </linearGradient>
                    <linearGradient id="goldBarActive" x1="0" y1="0" x2="1" y2="0">
                      <stop offset="0%" stopColor="#D4AF37" stopOpacity={1} />
                      <stop offset="100%" stopColor="#FFFFFF" stopOpacity={1} />
                    </linearGradient>
                  </defs>

                  <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke={isDark ? '#1C2541' : '#EAEAE4'} />

                  <XAxis
                    type="number"
                    tick={{ fill: '#94a3b8', fontSize: 10, fontFamily: 'monospace' }}
                    axisLine={{ stroke: isDark ? '#334155' : '#cbd5e1' }}
                    tickLine={false}
                  />

                  <YAxis
                    type="category"
                    dataKey="shortName"
                    tick={{ fill: isDark ? '#e2e8f0' : '#1e293b', fontSize: 10, fontWeight: 500 }}
                    axisLine={false}
                    tickLine={false}
                    width={76}
                  />

                  <Tooltip content={<CustomTooltip />} cursor={{ fill: isDark ? 'rgba(212, 175, 55, 0.08)' : 'rgba(212, 175, 55, 0.12)' }} />

                  <Bar
                    dataKey="engagementScore"
                    radius={[0, 8, 8, 0]}
                    animationDuration={900}
                    onMouseEnter={(data: any) => setHoveredProductId(data?.id ?? null)}
                    onMouseLeave={() => setHoveredProductId(null)}
                  >
                    {trendingData.map((entry, index) => {
                      const isHovered = hoveredProductId === entry.id;
                      const isTopRank = index === 0;
                      return (
                        <Cell
                          key={`cell-${entry.id}`}
                          fill={isHovered || isTopRank ? 'url(#goldBarActive)' : 'url(#goldBarGradient)'}
                          className="transition-all duration-300 cursor-pointer"
                        />
                      );
                    })}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>

        {/* PODIUM / QUICK DISCOVERY CARDS */}
        {activeView === 'split' && (
          <div className="lg:col-span-5 min-w-0 flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-1.5 text-xs px-1">
              <span className={`font-bold flex items-center gap-1.5 ${isDark ? 'text-slate-300' : 'text-slate-800'}`}>
                <Sparkles className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />
                {language === 'ar' ? 'الأعلى تقييماً في الكتالوج' : 'Top Catalog Highlights'}
              </span>
              <span className={`text-[10px] ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                {language === 'ar' ? 'مرتب حسب بيانات الكتالوج المتوفرة' : 'Sorted by catalog review counts'}
              </span>
            </div>

            <div className="space-y-2.5">
              {topPodium.map((item, idx) => {
                const rankLabels = ['01', '02', '03'];

                return (
                  <div
                    key={item.id}
                    onClick={() => onOpenProductDetail(item.product)}
                    className={`group relative p-3 rounded-2xl border transition-all cursor-pointer flex items-center justify-between gap-2 sm:gap-3 min-w-0 ${
                      isDark
                        ? 'bg-[#0A1128]/80 hover:bg-[#131d38] border-slate-700/80 hover:border-[#D4AF37]'
                        : 'bg-white hover:bg-white border-[#E5DFD3] hover:border-[#8C6D1F] shadow-xs'
                    }`}
                  >
                    <div className="flex items-center gap-2 sm:gap-3 min-w-0">
                      {/* Rank Indicator */}
                      <span
                        className={`w-8 h-8 rounded-xl font-bold font-mono text-xs flex items-center justify-center shrink-0 border tabular-nums ${
                          idx === 0
                            ? isDark
                              ? 'border-[#D4AF37]/70 bg-[#D4AF37]/15 text-[#D4AF37]'
                              : 'border-[#8C6D1F]/50 bg-[#D4AF37]/15 text-[#8C6D1F]'
                            : isDark
                            ? 'border-slate-700 bg-[#111936] text-slate-300'
                            : 'border-[#E5DFD3] bg-[#F6F3ED] text-[#0A1128]'
                        }`}
                      >
                        {rankLabels[idx]}
                      </span>

                      {/* Product Thumbnail */}
                      {item.imageUrl ? (
                        <img
                          src={item.imageUrl}
                          alt={item.name}
                          className="w-11 h-11 rounded-xl object-cover border border-slate-700/50 group-hover:scale-105 transition-transform shrink-0"
                          referrerPolicy="no-referrer"
                        />
                      ) : (
                        <div className="w-11 h-11 rounded-xl border border-slate-700/40 bg-slate-900/50 flex items-center justify-center shrink-0">
                          <Sparkles className="w-4 h-4 text-[#D4AF37]/60" />
                        </div>
                      )}

                      {/* Info */}
                      <div className="min-w-0">
                        <span className="text-[10px] font-bold text-[#D4AF37] tracking-wider uppercase truncate block">
                          {item.brand}
                        </span>
                        <h4 className="text-xs font-bold truncate line-clamp-1 group-hover:text-[#D4AF37] transition-colors">
                          {language === 'ar' && item.nameAr ? item.nameAr : item.name}
                        </h4>
                        <div className={`flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[10px] mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                          {item.reviewsCount !== null ? (
                            <span className="font-mono text-[#D4AF37] font-bold tabular-nums">
                              {item.reviewsCount.toLocaleString()} {language === 'ar' ? 'مراجعة بالكتالوج' : 'catalog reviews'}
                            </span>
                          ) : (
                            <span>{language === 'ar' ? 'المراجعات غير متوفرة' : 'Reviews unavailable'}</span>
                          )}
                          <span>•</span>
                          <span className={item.rating !== null ? 'text-amber-500 font-semibold' : ''}>
                            {item.rating !== null ? `★ ${item.rating.toFixed(1)}` : (language === 'ar' ? 'بدون تقييم' : 'Unrated')}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Actions: Wishlist & Details */}
                    <div className="flex items-center gap-1.5 shrink-0" onClick={(e) => e.stopPropagation()}>
                      {onToggleWishlist && (
                        <button
                          onClick={() => onToggleWishlist(item.product)}
                          className={`p-2 rounded-xl border transition-all cursor-pointer ${
                            item.isUserWishlisted
                              ? 'bg-[#D4AF37]/20 border-[#D4AF37] text-[#D4AF37]'
                              : isDark
                              ? 'bg-slate-900 border-slate-700 text-slate-400 hover:text-white'
                              : 'bg-slate-100 border-slate-200 text-slate-600 hover:text-slate-900'
                          }`}
                          title={language === 'ar' ? 'حفظ في قائمة الرغبات' : 'Save to Wishlist'}
                        >
                          <Bookmark
                            className={`w-3.5 h-3.5 ${
                              item.isUserWishlisted ? 'fill-[#D4AF37]' : ''
                            }`}
                          />
                        </button>
                      )}

                      <button
                        onClick={() => onOpenProductDetail(item.product)}
                        className={`p-2 rounded-xl border transition-colors cursor-pointer ${
                          isDark
                            ? 'bg-[#D4AF37]/15 border-[#D4AF37]/35 text-[#D4AF37] hover:bg-[#D4AF37] hover:text-slate-950'
                            : 'bg-[#FAF9F5] border-[#D4AF37]/50 text-[#8C6D1F] hover:bg-[#D4AF37] hover:text-slate-950'
                        }`}
                        title={language === 'ar' ? 'عرض التفاصيل' : 'View Details'}
                      >
                        <ArrowUpRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </section>
  );
};
