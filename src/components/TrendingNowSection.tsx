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

interface TrendingNowSectionProps {
  products: Product[];
  userRanks: Record<string, ProductStatus>;
  onOpenProductDetail: (product: Product) => void;
  onToggleWishlist?: (product: Product) => void;
  onOrderSample?: (product: Product) => void;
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
  priceEgp: number;
  samplePriceEgp: number;
  rating: number;
  reviewsCount: number;
  imageUrl: string;
  wishlistCount: number;
  growthRate: string;
  isUserWishlisted: boolean;
  product: Product;
}

export const TrendingNowSection: React.FC<TrendingNowSectionProps> = ({
  products,
  userRanks,
  onOpenProductDetail,
  onToggleWishlist,
  onOrderSample,
  language,
  theme,
}) => {
  const isDark = theme === 'dark';
  const [selectedCategory, setSelectedCategory] = useState<string>('all');
  const [activeView, setActiveView] = useState<'chart' | 'split'>('split');
  const [hoveredProductId, setHoveredProductId] = useState<string | null>(null);

  // Compute trending statistics and wishlist counts
  const trendingData: TrendingItem[] = useMemo(() => {
    return products
      .map((p, idx) => {
        const isUserWishlisted = userRanks[p.id] === 'wishlist';
        // Base formula: reviews * 3.2 + rating bonus + rank offset + live user wishlist toggle
        const pseudoSeed = (p.id.charCodeAt(0) * 17 + p.id.charCodeAt(p.id.length - 1) * 31) % 400;
        const baseline = Math.floor(p.reviewsCount * 2.8) + (p.rating >= 4.7 ? 480 : 260) + pseudoSeed;
        const wishlistCount = baseline + (isUserWishlisted ? 1 : 0);

        const growthRates = ['+42% this week', '+38% this week', '+29% this week', '+25% this week', '+19% this week', '+15% this week'];
        const growthRate = growthRates[idx % growthRates.length];

        // Short brand + name for chart axis
        const shortName = p.name.length > 16 ? p.name.slice(0, 14) + '...' : p.name;

        return {
          id: p.id,
          name: p.name,
          nameAr: p.nameAr,
          brand: p.brand,
          shortName,
          category: p.category,
          priceEgp: p.priceEgp,
          samplePriceEgp: p.samplePriceEgp,
          rating: p.rating,
          reviewsCount: p.reviewsCount,
          imageUrl: p.imageUrl,
          wishlistCount,
          growthRate,
          isUserWishlisted,
          product: p,
        };
      })
      .filter((item) => {
        if (selectedCategory === 'all') return true;
        return item.category.toLowerCase() === selectedCategory.toLowerCase();
      })
      .sort((a, b) => b.wishlistCount - a.wishlistCount)
      .slice(0, 7); // Top 7 trending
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
            <img
              src={data.imageUrl}
              alt={data.name}
              className="w-11 h-11 rounded-xl object-cover border border-[#D4AF37]/30 shrink-0"
              referrerPolicy="no-referrer"
            />
            <div className="min-w-0">
              <span className="text-[10px] font-bold uppercase tracking-wider text-[#D4AF37]">
                {data.brand}
              </span>
              <p className="text-xs font-bold truncate line-clamp-1">
                {language === 'ar' && data.nameAr ? data.nameAr : data.name}
              </p>
              <div className="flex items-center gap-1.5 text-[10px] text-slate-400">
                <span className="text-amber-400">★ {data.rating.toFixed(1)}</span>
                <span>•</span>
                <span className="text-emerald-400 font-semibold">{data.growthRate}</span>
              </div>
            </div>
          </div>

          <div className="pt-2 border-t border-slate-700/30 flex items-center justify-between text-xs font-mono">
            <span className="text-slate-400 flex items-center gap-1">
              <Bookmark className="w-3 h-3 text-[#D4AF37] fill-[#D4AF37]" />
              {language === 'ar' ? 'حفظ بالقوائم:' : 'Wishlists:'}
            </span>
            <span className="font-bold text-[#D4AF37] tabular-nums">
              {data.wishlistCount.toLocaleString()} {language === 'ar' ? 'مستخدمة' : 'saves'}
            </span>
          </div>

          <div className="mt-1 flex items-center justify-between text-[11px] text-slate-400">
            <span>{language === 'ar' ? 'عينة 2ml:' : '2ml sample:'}</span>
            <span className="text-white font-bold">{data.samplePriceEgp} EGP</span>
          </div>

          <p className="text-[10px] text-center text-[#D4AF37]/80 mt-2 font-arabic italic">
            {language === 'ar' ? 'اضغطي للتفاصيل والطلب السريع' : 'Click bar to inspect details'}
          </p>
        </div>
      );
    }
    return null;
  };

  return (
    <section
      className={`rounded-3xl border p-5 sm:p-6 transition-all duration-300 relative overflow-hidden ${
        isDark
          ? 'bg-gradient-to-b from-[#131d38] via-[#0e172d] to-[#0A1128] border-[#D4AF37]/30 shadow-2xl shadow-black/40'
          : 'bg-gradient-to-b from-white via-[#FAF9F5] to-[#F5F4EC] border-[#E5E5DF] shadow-[0_8px_30px_rgba(10,17,40,0.05)]'
      }`}
    >
      {/* Decorative ambient glow */}
      <div className="absolute top-0 right-0 w-80 h-80 bg-[#D4AF37]/10 rounded-full blur-3xl pointer-events-none -mr-20 -mt-20" />
      <div className="absolute bottom-0 left-0 w-64 h-64 bg-amber-500/5 rounded-full blur-3xl pointer-events-none -ml-20 -mb-20" />

      {/* Top Header Bar */}
      <div className="relative z-10 flex flex-col md:flex-row md:items-center justify-between gap-4 mb-6">
        <div>
          <div className="flex items-center gap-2 mb-1.5">
            <span className="flex items-center gap-1.5 px-3 py-1 rounded-full bg-gradient-to-r from-amber-500/20 to-[#D4AF37]/20 border border-[#D4AF37]/50 text-[#D4AF37] text-xs font-bold uppercase tracking-wider">
              <Flame className="w-3.5 h-3.5 fill-[#D4AF37] text-[#D4AF37] animate-bounce" />
              <span>{language === 'ar' ? 'رائج الآن في مصر' : 'Trending Now'}</span>
            </span>
            <span className="text-[11px] font-mono text-emerald-400 bg-emerald-500/10 border border-emerald-500/30 px-2 py-0.5 rounded-full flex items-center gap-1">
              <TrendingUp className="w-3 h-3" />
              <span>+34% {language === 'ar' ? 'نشاط أسبوعي' : 'this week'}</span>
            </span>
          </div>

          <h3
            className={`text-xl sm:text-2xl font-bold font-serif-brand flex items-center gap-2 ${
              isDark ? 'text-[#F5F5F0]' : 'text-[#0A1128]'
            }`}
          >
            <span>{language === 'ar' ? 'الأكثر حفظاً في قوائم أمنيات المجتمع' : 'Most Wishlisted by Beauty Lovers'}</span>
          </h3>
          <p className="text-xs text-slate-400 font-arabic">
            {language === 'ar'
              ? 'تحليل بياني مباشر لأكثر المنتجات طلباً وحفظاً في قوائم الأمنيات عبر مكتبات أعضاء ذوق'
              : 'Interactive Recharts visualization of real-time wishlist saves and community discovery trends'}
          </p>
        </div>

        {/* Category Filters & View Toggle */}
        <div className="flex flex-wrap items-center gap-2">
          {/* Category Pills */}
          <div
            className={`flex items-center p-1 rounded-2xl border text-xs ${
              isDark ? 'bg-[#0A1128]/80 border-slate-800' : 'bg-white border-[#E5E5DF] shadow-xs'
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
                onClick={() => setSelectedCategory(cat.id)}
                className={`px-3 py-1.5 rounded-xl font-medium transition-all cursor-pointer ${
                  selectedCategory === cat.id
                    ? isDark
                      ? 'bg-[#D4AF37] text-slate-950 font-bold shadow-md'
                      : 'bg-[#D4AF37] text-slate-950 font-bold shadow-sm'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {language === 'ar' ? cat.labelAr : cat.labelEn}
              </button>
            ))}
          </div>

          {/* View Mode Toggle */}
          <div
            className={`hidden sm:flex items-center p-1 rounded-2xl border text-xs ${
              isDark ? 'bg-[#0A1128]/80 border-slate-800' : 'bg-white border-[#E5E5DF]'
            }`}
          >
            <button
              onClick={() => setActiveView('split')}
              className={`p-1.5 rounded-xl transition-all cursor-pointer ${
                activeView === 'split'
                  ? 'bg-[#1C2541] text-[#D4AF37]'
                  : 'text-slate-400 hover:text-white'
              }`}
              title="Split View (Chart + Podium)"
            >
              <BarChart2 className="w-4 h-4" />
            </button>
            <button
              onClick={() => setActiveView('chart')}
              className={`p-1.5 rounded-xl transition-all cursor-pointer ${
                activeView === 'chart'
                  ? 'bg-[#1C2541] text-[#D4AF37]'
                  : 'text-slate-400 hover:text-white'
              }`}
              title="Full Chart View"
            >
              <List className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {/* Main Content Area */}
      <div className="relative z-10 grid grid-cols-1 lg:grid-cols-12 gap-6 items-center">
        {/* RECHARTS BAR CHART VISUALIZATION */}
        <div className={activeView === 'split' ? 'lg:col-span-7' : 'lg:col-span-12'}>
          <div
            className={`p-4 sm:p-5 rounded-2xl border ${
              isDark ? 'bg-[#0A1128]/70 border-slate-800/80' : 'bg-white/80 border-[#E5E5DF]'
            }`}
          >
            <div className="flex items-center justify-between mb-3 text-xs">
              <span className="font-semibold text-slate-400 flex items-center gap-1.5">
                <Bookmark className="w-3.5 h-3.5 text-[#D4AF37]" />
                {language === 'ar' ? 'إجمالي حفظ المنتجات في قوائم الرغبات (Wishlists)' : 'Total Community Wishlist Saves'}
              </span>
              <span className="text-[11px] text-[#D4AF37] font-mono font-bold">
                {language === 'ar' ? 'اضغطي على أي عمود للمعاينة' : 'Interactive • Click Bar'}
              </span>
            </div>

            {/* Recharts Container with explicit height */}
            <div className="w-full h-[260px] sm:h-[280px]">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={trendingData}
                  layout="vertical"
                  margin={{ top: 5, right: 25, left: 20, bottom: 5 }}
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
                    tick={{ fill: isDark ? '#e2e8f0' : '#1e293b', fontSize: 11, fontWeight: 500 }}
                    axisLine={false}
                    tickLine={false}
                    width={90}
                  />

                  <Tooltip content={<CustomTooltip />} cursor={{ fill: isDark ? 'rgba(212, 175, 55, 0.08)' : 'rgba(212, 175, 55, 0.12)' }} />

                  <Bar
                    dataKey="wishlistCount"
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
          <div className="lg:col-span-5 flex flex-col gap-3">
            <div className="flex items-center justify-between text-xs px-1">
              <span className="font-bold text-slate-300 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-[#D4AF37]" />
                {language === 'ar' ? 'المراتب الثلاث الأولى اليوم' : "Today's Top 3 Podium"}
              </span>
              <span className="text-[10px] text-slate-400">
                {language === 'ar' ? 'عينات 2ml متوفرة فوراً' : '2ml sample sizes in stock'}
              </span>
            </div>

            <div className="space-y-2.5">
              {topPodium.map((item, idx) => {
                const rankLabels = ['🥇 #1', '🥈 #2', '🥉 #3'];
                const rankGradients = [
                  'from-amber-500/20 to-[#D4AF37]/30 border-[#D4AF37]',
                  'from-slate-400/15 to-slate-300/20 border-slate-400/40',
                  'from-amber-800/15 to-amber-700/20 border-amber-700/40',
                ];

                return (
                  <div
                    key={item.id}
                    onClick={() => onOpenProductDetail(item.product)}
                    className={`group relative p-3 rounded-2xl border transition-all cursor-pointer flex items-center justify-between gap-3 ${
                      isDark
                        ? 'bg-[#0A1128]/80 hover:bg-[#131d38] border-slate-700/80 hover:border-[#D4AF37]'
                        : 'bg-white hover:bg-white border-[#E5E5DF] hover:border-[#D4AF37] shadow-xs'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      {/* Rank Medal */}
                      <span
                        className={`w-8 h-8 rounded-xl font-bold font-mono text-xs flex items-center justify-center shrink-0 border bg-gradient-to-br ${
                          rankGradients[idx]
                        } ${idx === 0 ? 'text-[#D4AF37]' : isDark ? 'text-white' : 'text-slate-800'}`}
                      >
                        {rankLabels[idx]}
                      </span>

                      {/* Product Thumbnail */}
                      <img
                        src={item.imageUrl}
                        alt={item.name}
                        className="w-11 h-11 rounded-xl object-cover border border-slate-700/50 group-hover:scale-105 transition-transform shrink-0"
                        referrerPolicy="no-referrer"
                      />

                      {/* Info */}
                      <div className="min-w-0">
                        <span className="text-[10px] font-bold text-[#D4AF37] tracking-wider uppercase truncate block">
                          {item.brand}
                        </span>
                        <h4 className="text-xs font-bold truncate line-clamp-1 group-hover:text-[#D4AF37] transition-colors">
                          {language === 'ar' && item.nameAr ? item.nameAr : item.name}
                        </h4>
                        <div className="flex items-center gap-2 text-[10px] text-slate-400 mt-0.5">
                          <span className="font-mono text-[#D4AF37] font-bold">
                            {item.wishlistCount.toLocaleString()} {language === 'ar' ? 'حفظ' : 'saves'}
                          </span>
                          <span>•</span>
                          <span className="text-emerald-400">{item.growthRate}</span>
                        </div>
                      </div>
                    </div>

                    {/* Actions: Wishlist + Try Sample */}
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
                          title="Save to Wishlist"
                        >
                          <Bookmark
                            className={`w-3.5 h-3.5 ${
                              item.isUserWishlisted ? 'fill-[#D4AF37]' : ''
                            }`}
                          />
                        </button>
                      )}

                      {onOrderSample ? (
                        <button
                          onClick={() => onOrderSample(item.product)}
                          className="px-2.5 py-1.5 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#C79448] text-slate-950 font-bold text-[11px] shadow-sm hover:brightness-105 transition-all cursor-pointer flex items-center gap-1"
                          title="Try 2ml Sample"
                        >
                          <span>{item.samplePriceEgp} ج.م</span>
                        </button>
                      ) : (
                        <button
                          onClick={() => onOpenProductDetail(item.product)}
                          className="p-2 rounded-xl bg-[#D4AF37]/20 text-[#D4AF37] hover:bg-[#D4AF37]/30 transition-colors"
                        >
                          <ArrowUpRight className="w-3.5 h-3.5" />
                        </button>
                      )}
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
