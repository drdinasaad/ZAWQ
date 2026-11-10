import React, { useState, useEffect } from 'react';
import { Sparkles, ArrowRight, Dna, Share2, ArrowUpDown } from 'lucide-react';
import confetti from 'canvas-confetti';
import { Product, ProductStatus, FilterState, UserProfile } from './types';
import { INITIAL_PRODUCTS, INITIAL_USER_RANKS } from './data/products';
import { Header, TabType } from './components/Header';
import { HeroBanner } from './components/HeroBanner';
import { CategoryBar } from './components/CategoryBar';
import { ProductCard } from './components/ProductCard';
import { AdvancedSearchDrawer } from './components/AdvancedSearchDrawer';
import { QuickActionModal } from './components/QuickActionModal';
import { RankBoard } from './components/RankBoard';
import { LibraryView } from './components/LibraryView';
import { ProductDetailModal } from './components/ProductDetailModal';
import { LibrarySourcesModal } from './components/LibrarySourcesModal';
import { EcoPointsModal } from './components/EcoPointsModal';
import { AIAssistantModal } from './components/AIAssistantModal';
import { OrderSampleModal } from './components/OrderSampleModal';
import { ScentSkinDNAProfileModal } from './components/ScentSkinDNAProfileModal';
import { SocialNotificationsModal } from './components/SocialNotificationsModal';
import { MobileBottomNav } from './components/MobileBottomNav';
import { BrandPage } from './components/BrandPage';
import { ProfileView } from './components/ProfileView';
import { PartnerWithZawq } from './components/PartnerWithZawq';
import { AIAgentScreen } from './components/AIAgentScreen';
import { ShareImageModal } from './components/ShareImageModal';
import { AuthModal } from './components/AuthModal';
import { AddToShelfModal } from './components/AddToShelfModal';
import { AdminDashboard } from './admin/AdminDashboard';
import { AdminLogin } from './admin/AdminLogin';
import { zawqStore, CustomShelf } from './services/store';
import { Toast } from './components/Toast';
import { fetchProductsFromFirestore, subscribeToProductsFromFirestore, testFirestoreConnection } from './services/firebase';
import { CommunityFeed } from './components/CommunityFeed';
import { CompareModal } from './components/CompareModal';
import { CompareFloatingBar } from './components/CompareFloatingBar';
import { TrendingNowSection } from './components/TrendingNowSection';

export default function App() {
  // Admin Route State (Separate, Protected /admin route)
  const [isAdminRoute, setIsAdminRoute] = useState(() => {
    return (
      window.location.pathname === '/admin' ||
      window.location.pathname.startsWith('/admin') ||
      window.location.search.includes('admin=true')
    );
  });
  const [isAdminAuthenticated, setIsAdminAuthenticated] = useState(() => {
    return sessionStorage.getItem('zawq_admin_auth') === 'true';
  });

  useEffect(() => {
    const handlePopState = () => {
      setIsAdminRoute(
        window.location.pathname === '/admin' ||
        window.location.pathname.startsWith('/admin') ||
        window.location.search.includes('admin=true')
      );
    };

    const handleKeyDown = (e: KeyboardEvent) => {
      // Shortcut Ctrl+Shift+A or Alt+A to open Admin Console
      if ((e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'a') || (e.altKey && e.key.toLowerCase() === 'a')) {
        e.preventDefault();
        setIsAdminRoute((prev) => {
          const next = !prev;
          window.history.pushState(null, '', next ? '/admin' : '/');
          return next;
        });
      }
    };

    window.addEventListener('popstate', handlePopState);
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      window.removeEventListener('popstate', handlePopState);
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const [currentTab, setCurrentTab] = useState<TabType>('home');
  const [selectedBrand, setSelectedBrand] = useState<string>('The Ordinary');
  const [isShareModalOpen, setIsShareModalOpen] = useState(false);
  const [shareTargetContainerId, setShareTargetContainerId] = useState<string>('top-picks-container');
  const [shareTargetTitle, setShareTargetTitle] = useState<string>('My Top Picks');
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [language, setLanguage] = useState<'en' | 'ar'>('en');

  // Theme State: Dark (#0A1128) vs Light (#F5F5F0)
  const [theme, setTheme] = useState<'dark' | 'light'>(() => {
    return (localStorage.getItem('zawq_theme') as 'dark' | 'light') || 'dark';
  });

  useEffect(() => {
    localStorage.setItem('zawq_theme', theme);
    if (theme === 'light') {
      document.body.classList.remove('theme-dark');
      document.body.classList.add('theme-light');
    } else {
      document.body.classList.remove('theme-light');
      document.body.classList.add('theme-dark');
    }
  }, [theme]);

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  const isDark = theme === 'dark';

  // Search & Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [isFilterOpen, setIsFilterOpen] = useState(false);
  const [filters, setFilters] = useState<FilterState>({
    category: 'all',
    skinType: 'All',
    brand: 'all',
    priceRange: 'all',
    searchQuery: '',
  });

  // Data & Ranks from central reactive store & Firestore with localStorage persistence
  const [products, setProducts] = useState<Product[]>(() => zawqStore.getProducts());
  const [shelves, setShelves] = useState<CustomShelf[]>(() => zawqStore.getShelves());
  const [shelfProduct, setShelfProduct] = useState<Product | null>(null);
  const [userRanks, setUserRanks] = useState<Record<string, ProductStatus>>(() => {
    try {
      const saved = localStorage.getItem('zawq_user_ranks');
      if (saved) return JSON.parse(saved);
    } catch (e) {
      console.warn('Could not read user ranks from localStorage:', e);
    }
    return INITIAL_USER_RANKS;
  });

  useEffect(() => {
    try {
      localStorage.setItem('zawq_user_ranks', JSON.stringify(userRanks));
    } catch (e) {
      console.warn('Could not save user ranks to localStorage:', e);
    }
  }, [userRanks]);

  const [isFirestoreConnected, setIsFirestoreConnected] = useState(false);
  const [isSyncingFromFirestore, setIsSyncingFromFirestore] = useState(true);

  // Compare Feature States & Handlers
  const [compareProductIds, setCompareProductIds] = useState<string[]>([]);
  const [isCompareModalOpen, setIsCompareModalOpen] = useState(false);

  const handleToggleCompare = (product: Product, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    setCompareProductIds((prev) => {
      if (prev.includes(product.id)) {
        return prev.filter((id) => id !== product.id);
      }
      if (prev.length >= 2) {
        setToast({
          message: language === 'ar' ? 'تم تحديث منتجات المقارنة (٢/٢)' : 'Comparison updated (2/2)',
          submessage: `${product.name} replaced previous item`,
        });
        return [prev[0], product.id];
      }
      const next = [...prev, product.id];
      if (next.length === 2) {
        confetti({
          particleCount: 30,
          spread: 50,
          origin: { y: 0.8 },
          colors: ['#D4AF37', '#FFFFFF'],
        });
        setToast({
          message: language === 'ar' ? 'جاهزة للمقارنة! (٢/٢)' : 'Ready to Compare! (2/2)',
          submessage: language === 'ar' ? 'اضغطي على الشريط بالأسفل لعرض المقارنة' : 'Click the bottom bar to view side-by-side specs',
        });
      } else {
        setToast({
          message: language === 'ar' ? 'تمت إضافة منتج للمقارنة (١/٢)' : 'Added to Compare (1/2)',
          submessage: language === 'ar' ? 'اختاري منتجاً ثانياً من المتجر أو المكتبة أو المجتمع' : 'Select a second product to view comparison',
        });
      }
      return next;
    });
  };

  const handleRemoveFromCompare = (productId: string) => {
    setCompareProductIds((prev) => prev.filter((id) => id !== productId));
  };

  const handleClearCompare = () => {
    setCompareProductIds([]);
  };

  const selectedCompareProducts = products.filter((p) => compareProductIds.includes(p.id));

  useEffect(() => {
    // 1. Connection check
    testFirestoreConnection().then((connected) => {
      setIsFirestoreConnected(connected);
    });

    // 2. Reactive store listener for local changes
    const unsubStore = zawqStore.subscribe(() => {
      setProducts(zawqStore.getProducts());
      setShelves(zawqStore.getShelves());
    });

    // 3. Real-time Firestore 'products' listener
    const unsubFirestore = subscribeToProductsFromFirestore(
      (firestoreProducts) => {
        setIsSyncingFromFirestore(false);
        if (firestoreProducts && firestoreProducts.length > 0) {
          zawqStore.syncProducts(firestoreProducts);
          setProducts(zawqStore.getProducts());
          setIsFirestoreConnected(true);
        }
      },
      (error) => {
        console.warn('Firestore real-time subscription note:', error);
        setIsSyncingFromFirestore(false);
      }
    );

    return () => {
      unsubStore();
      unsubFirestore();
    };
  }, []);

  // User Profile & Eco Points
  const [userProfile, setUserProfile] = useState<UserProfile>({
    name: 'Sarah A.',
    email: 'sarah.beauty@gmail.com',
    points: 120,
    isGuest: false,
    joinedDate: 'October 2026',
    redeemedVouchers: [
      { code: 'ZAWQ-ECO10', discountEgp: 10, date: 'Oct 20, 2026' },
    ],
  });

  // Modals state
  const [quickActionProduct, setQuickActionProduct] = useState<Product | null>(null);
  const [detailProduct, setDetailProduct] = useState<Product | null>(null);
  const [isSourcesModalOpen, setIsSourcesModalOpen] = useState(false);
  const [isEcoPointsOpen, setIsEcoPointsOpen] = useState(false);
  const [isAIAssistantOpen, setIsAIAssistantOpen] = useState(false);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [isScentDNAOpen, setIsScentDNAOpen] = useState(false);
  const [sampleProductsToOrder, setSampleProductsToOrder] = useState<Product[]>([]);
  const [isOrderSampleOpen, setIsOrderSampleOpen] = useState(false);

  // Toast
  const [toast, setToast] = useState<{ message: string; submessage?: string } | null>(null);

  // Filter products for Home View
  const filteredProducts = products.filter((p) => {
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchName = p.name.toLowerCase().includes(q);
      const matchBrand = p.brand.toLowerCase().includes(q);
      const matchAr = p.nameAr?.toLowerCase().includes(q);
      if (!matchName && !matchBrand && !matchAr) return false;
    }
    if (filters.category !== 'all' && p.category !== filters.category) {
      return false;
    }
    if (filters.skinType !== 'All' && !p.skinTypes.includes(filters.skinType as any)) {
      return false;
    }
    if (filters.brand !== 'all' && p.brand !== filters.brand) {
      return false;
    }
    if (filters.priceRange === 'under-200' && p.priceEgp >= 200) return false;
    if (filters.priceRange === '200-500' && (p.priceEgp < 200 || p.priceEgp > 500)) return false;
    if (filters.priceRange === '500-1000' && (p.priceEgp < 500 || p.priceEgp > 1000)) return false;
    if (filters.priceRange === '1000-2000' && (p.priceEgp < 1000 || p.priceEgp > 2000)) return false;
    return true;
  });

  // Top Picks Sorting
  const [topPicksSort, setTopPicksSort] = useState<'featured' | 'price-asc' | 'price-desc' | 'brand' | 'rating'>('featured');

  const sortedTopPicks = [...filteredProducts].sort((a, b) => {
    if (topPicksSort === 'price-asc') return a.priceEgp - b.priceEgp;
    if (topPicksSort === 'price-desc') return b.priceEgp - a.priceEgp;
    if (topPicksSort === 'brand') return a.brand.localeCompare(b.brand);
    if (topPicksSort === 'rating') return b.rating - a.rating;
    return 0;
  });

  const handleRefreshProducts = async (): Promise<Product[]> => {
    try {
      const fresh = await fetchProductsFromFirestore();
      if (fresh && fresh.length > 0) {
        zawqStore.syncProducts(fresh);
        setProducts(zawqStore.getProducts());
        return zawqStore.getProducts();
      }
    } catch (e) {
      console.warn('Error fetching fresh products from Firestore:', e);
    }
    return zawqStore.getProducts();
  };

  const handleUpdateRank = (productId: string, status: ProductStatus) => {
    setUserRanks((prev) => ({
      ...prev,
      [productId]: status,
    }));

    let statusLabel = 'Saved';
    if (status === 'favorite') statusLabel = 'Ranked as Favorite ❤️';
    if (status === 'recommend') statusLabel = 'Ranked as Recommend 👍';
    if (status === 'maybe') statusLabel = 'Ranked as Maybe 🤔';
    if (status === 'skip') statusLabel = 'Ranked as Skip ❌';
    if (status === 'wishlist') statusLabel = 'Added to Want to Try 🔖';
    if (status === 'unranked') statusLabel = 'Reset to unranked';

    const p = products.find((item) => item.id === productId);
    setToast({
      message: language === 'ar' ? 'تمت الإضافة بنجاح ✨' : `${statusLabel}! ✨`,
      submessage: p ? p.name : 'Your choice has been saved.',
    });
  };

  const handleRedeemPoints = (cost: number, discount: number) => {
    if (cost < 0) {
      setUserProfile((prev) => ({
        ...prev,
        points: prev.points + Math.abs(cost),
      }));
      setToast({
        message: language === 'ar' ? 'تمت إضافة 150 نقطة بيئية! 🌿' : '+150 Eco Points Claimed! 🌿',
        submessage: 'Can Bank smart bottle deposit verified.',
      });
    } else {
      const newVoucherCode = `ZAWQ-${Math.random().toString(36).substring(2, 7).toUpperCase()}`;
      setUserProfile((prev) => ({
        ...prev,
        points: prev.points - cost,
        redeemedVouchers: [
          { code: newVoucherCode, discountEgp: discount, date: 'Just now' },
          ...prev.redeemedVouchers,
        ],
      }));
      setToast({
        message: language === 'ar' ? 'تم إنشاء كود الخصم بنجاح! 🎟️' : `Voucher ${newVoucherCode} Created! 🎟️`,
        submessage: `${discount} EGP discount code is ready to apply at checkout.`,
      });
    }
  };

  const handleOrderSingleSample = (product: Product) => {
    setSampleProductsToOrder([product]);
    setIsOrderSampleOpen(true);
  };

  const handleOrderSampleBox = (boxProducts: Product[]) => {
    setSampleProductsToOrder(boxProducts);
    setIsOrderSampleOpen(true);
  };

  const handleTriggerShare = (explicitContainerId?: string, title?: string) => {
    let targetId = explicitContainerId;
    let targetTitle = title;

    if (!targetId) {
      if (currentTab === 'home') {
        targetId = 'top-picks-container';
        targetTitle = language === 'ar' ? 'مختارات مميزة لكِ' : 'My Top Picks';
      } else if (currentTab === 'library') {
        targetId = 'library-container';
        targetTitle = language === 'ar' ? 'مكتبتي الخاصة' : 'My Library';
      } else if (currentTab === 'rank') {
        targetId = 'rank-board-capture';
        targetTitle = language === 'ar' ? 'لوحة التقييم' : 'Rank Board';
      }
    }

    // Check if target container exists in current DOM
    if (!targetId || !document.getElementById(targetId)) {
      setToast({
        message: language === 'ar' ? 'لا يوجد محتوى قابل للمشاركة هنا.' : 'There is nothing to share here.',
        submessage:
          language === 'ar'
            ? 'انتقلي إلى أفضل المختارات أو المكتبة أو لوحة التقييم للمشاركة'
            : 'Navigate to Top Picks, Library, or Rank Board to share',
      });
      return;
    }

    setShareTargetContainerId(targetId);
    setShareTargetTitle(targetTitle || 'Zawq');
    setIsShareModalOpen(true);
  };

  // PROTECTED ADMIN ROUTE: Render Operational Light Theme Admin Console
  if (isAdminRoute) {
    if (isAdminAuthenticated) {
      return (
        <AdminDashboard
          onLogout={() => {
            setIsAdminAuthenticated(false);
            sessionStorage.removeItem('zawq_admin_auth');
          }}
          onExitToStore={() => {
            setIsAdminRoute(false);
            window.history.pushState(null, '', '/');
          }}
        />
      );
    }
    return (
      <AdminLogin
        onLoginSuccess={() => {
          setIsAdminAuthenticated(true);
          sessionStorage.setItem('zawq_admin_auth', 'true');
        }}
        onExit={() => {
          setIsAdminRoute(false);
          window.history.pushState(null, '', '/');
        }}
      />
    );
  }

  return (
    <div
      dir={language === 'ar' ? 'rtl' : 'ltr'}
      className={`min-h-screen flex flex-col transition-colors duration-300 pb-20 md:pb-12 ${
        isDark
          ? 'bg-[#0A1128] text-[#F5F5F0] selection:bg-[#D4AF37]/30'
          : 'bg-[#F5F5F0] text-[#0A1128] selection:bg-[#D4AF37]/20'
      }`}
    >
      {/* Top Header */}
      <Header
        currentTab={currentTab}
        onTabChange={setCurrentTab}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        isFilterOpen={isFilterOpen}
        onToggleFilter={() => setIsFilterOpen(!isFilterOpen)}
        userPoints={userProfile.points}
        onOpenEcoPoints={() => setIsEcoPointsOpen(true)}
        language={language}
        onToggleLanguage={() => setLanguage(language === 'en' ? 'ar' : 'en')}
        theme={theme}
        onToggleTheme={toggleTheme}
        notificationsCount={3}
        onOpenNotifications={() => setIsNotificationsOpen(true)}
        onOpenProfile={() => setCurrentTab('profile')}
        onOpenAIAgent={() => setCurrentTab('ai-agent')}
      />

      {/* Advanced Search Filter Drawer */}
      <AdvancedSearchDrawer
        isOpen={isFilterOpen}
        onClose={() => setIsFilterOpen(false)}
        filters={filters}
        onUpdateFilters={setFilters}
        onResetFilters={() =>
          setFilters({
            category: 'all',
            skinType: 'All',
            brand: 'all',
            priceRange: 'all',
            searchQuery: '',
          })
        }
        language={language}
        theme={theme}
      />

      {/* Social Notifications Modal (Dedicated to Social Interactions: Comments, Likes, New Followers) */}
      <SocialNotificationsModal
        isOpen={isNotificationsOpen}
        onClose={() => setIsNotificationsOpen(false)}
        onNavigateToCommunity={() => setCurrentTab('community')}
        language={language}
        theme={theme}
      />

      {/* MAIN VIEW CONTENT */}
      <main className="flex-1">
        {/* TAB 1: HOME DISCOVERY VIEW */}
        {currentTab === 'home' && (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-8 animate-in fade-in duration-300">
            {/* Hero Campaign Banner */}
            <HeroBanner
              onDiscoverClick={() => {
                const el = document.getElementById('top-picks-section');
                if (el) el.scrollIntoView({ behavior: 'smooth' });
              }}
              language={language}
            />

            {/* Quick Engagement Banner Strip: AI Concierge & Scent/Skin DNA */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              {/* Card 1: AI Concierge Routine */}
              <div
                onClick={() => setCurrentTab('ai-agent')}
                className={`group p-4 rounded-2xl border cursor-pointer transition-all flex items-center justify-between ${
                  isDark
                    ? 'bg-[#1C2541] hover:bg-[#253256] border-[#D4AF37]/30 hover:border-[#D4AF37] shadow-lg shadow-black/20'
                    : 'bg-white hover:bg-white border-[#E5E5DF] hover:border-[#D4AF37] shadow-[0_4px_20px_rgba(10,17,40,0.04)]'
                }`}
              >
                <div className="flex items-center gap-3.5">
                  <div className="w-11 h-11 rounded-2xl bg-gradient-to-tr from-[#D4AF37] to-[#F3E5AB] p-0.5 flex items-center justify-center text-slate-950 font-bold group-hover:scale-105 transition-transform shadow-md">
                    <Sparkles className="w-5 h-5" />
                  </div>
                  <div>
                    <h4
                      className={`text-sm font-bold group-hover:text-[#D4AF37] transition-colors font-arabic ${
                        isDark ? 'text-[#F5F5F0]' : 'text-[#0A1128]'
                      }`}
                    >
                      {language === 'ar' ? 'كونسيرج ذوق للمستحضرات والعينات' : 'Zawq Concierge • Personal Beauty Advisor'}
                    </h4>
                    <p className="text-xs text-slate-400 font-arabic">
                      {language === 'ar'
                        ? 'استشيري خبير ذوق للحصول على روتين دقيق مع توضيح سبب اختيار كل عينة'
                        : 'Consult your dedicated advisor for tailored 2ml-5ml routine samples'}
                    </p>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-[#D4AF37] group-hover:translate-x-1 transition-transform" />
              </div>

              {/* Card 2: Scent & Skin DNA Profile */}
              <div
                onClick={() => setIsScentDNAOpen(true)}
                className={`group p-4 rounded-2xl border cursor-pointer transition-all flex items-center justify-between ${
                  isDark
                    ? 'bg-[#1C2541] hover:bg-[#253256] border-slate-700 hover:border-[#D4AF37]/60 shadow-lg shadow-black/20'
                    : 'bg-white hover:bg-white border-[#E5E5DF] hover:border-[#D4AF37] shadow-[0_4px_20px_rgba(10,17,40,0.04)]'
                }`}
              >
                <div className="flex items-center gap-3.5">
                  <div className="w-11 h-11 rounded-2xl bg-[#D4AF37]/20 border border-[#D4AF37]/40 flex items-center justify-center text-[#D4AF37] group-hover:scale-105 transition-transform">
                    <Dna className="w-5 h-5" />
                  </div>
                  <div>
                    <h4
                      className={`text-sm font-bold group-hover:text-[#D4AF37] transition-colors font-arabic ${
                        isDark ? 'text-[#F5F5F0]' : 'text-[#0A1128]'
                      }`}
                    >
                      {language === 'ar' ? 'بصمتكِ الجمالية (Scent & Skin DNA)' : 'Your Scent & Skin DNA Profile'}
                    </h4>
                    <p className="text-xs text-slate-400 font-arabic">
                      {language === 'ar'
                        ? 'ملف تفاعلي يحلل مكوناتكِ المفضلة ونتائج تقييماتك'
                        : 'Dynamic skin profile synthesized from your taste rankings'}
                    </p>
                  </div>
                </div>
                <ArrowRight className="w-4 h-4 text-[#D4AF37] group-hover:translate-x-1 transition-transform" />
              </div>
            </div>

            {/* Trending Now & Community Wishlist Visualizer Section (Recharts) */}
            <TrendingNowSection
              products={products}
              userRanks={userRanks}
              onOpenProductDetail={(p) => setDetailProduct(p)}
              onToggleWishlist={(p) => {
                const nextStatus = userRanks[p.id] === 'wishlist' ? 'unranked' : 'wishlist';
                handleUpdateRank(p.id, nextStatus);
              }}
              onOrderSample={(p) => handleOrderSingleSample(p)}
              language={language}
              theme={theme}
            />

            {/* Category Filter Chips Bar */}
            <CategoryBar
              selectedCategory={filters.category}
              onSelectCategory={(cat) => setFilters({ ...filters, category: cat })}
              language={language}
              theme={theme}
            />

            {/* "Top Picks for You" Grid Section */}
            <section id="top-picks-container" className="p-3 sm:p-5 rounded-3xl bg-[#080E21]/60 border border-slate-800/80">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4 pb-3 border-b border-slate-800/80">
                <div>
                  <h3
                    className={`text-xl sm:text-2xl font-bold font-serif-brand flex flex-wrap items-center gap-2 ${
                      isDark ? 'text-[#F5F5F0]' : 'text-[#0A1128]'
                    }`}
                  >
                    <span>{language === 'ar' ? 'مختارات مميزة لكِ' : 'Top Picks for You'}</span>
                    <span className="text-xs px-2.5 py-0.5 rounded-full bg-[#D4AF37]/20 text-[#D4AF37] border border-[#D4AF37]/30 font-sans font-medium">
                      {filteredProducts.length} items
                    </span>
                    {isFirestoreConnected && (
                      <span className="text-[11px] px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 font-sans font-medium flex items-center gap-1.5">
                        <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                        <span>{language === 'ar' ? 'محدث من فايربيز' : 'Firestore Live'}</span>
                      </span>
                    )}
                  </h3>
                  <p className="text-xs text-slate-400 mt-0.5">
                    {language === 'ar'
                      ? 'مستحضرات وعينات موثقة مباشرة من قاعدة بيانات فايربيز'
                      : 'Real-time verified sample boxes and full sizes from Firestore database'}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  {/* Top Picks Sorting Dropdown */}
                  <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-xl border border-slate-700/80 bg-[#0F172A]/80 shadow-xs">
                    <ArrowUpDown className="w-3.5 h-3.5 text-[#D4AF37]" />
                    <label htmlFor="top-picks-sort-select" className="text-[11px] text-slate-400 font-medium font-arabic">
                      {language === 'ar' ? 'الترتيب:' : 'Sort:'}
                    </label>
                    <select
                      id="top-picks-sort-select"
                      value={topPicksSort}
                      onChange={(e) => setTopPicksSort(e.target.value as any)}
                      className={`text-xs py-1 px-2 rounded-lg bg-transparent border-0 font-medium cursor-pointer outline-none focus:ring-1 focus:ring-[#D4AF37] ${
                        isDark ? 'text-slate-200' : 'text-[#0A1128]'
                      }`}
                    >
                      <option value="featured" className="bg-[#0B132B] text-white">
                        {language === 'ar' ? 'المميزة (الافتراضي)' : 'Featured'}
                      </option>
                      <option value="price-asc" className="bg-[#0B132B] text-white">
                        {language === 'ar' ? 'السعر: من الأقل للأعلى' : 'Price: Low to High'}
                      </option>
                      <option value="price-desc" className="bg-[#0B132B] text-white">
                        {language === 'ar' ? 'السعر: من الأعلى للأقل' : 'Price: High to Low'}
                      </option>
                      <option value="brand" className="bg-[#0B132B] text-white">
                        {language === 'ar' ? 'الماركة: أ - ي' : 'Brand: A-Z'}
                      </option>
                      <option value="rating" className="bg-[#0B132B] text-white">
                        {language === 'ar' ? 'التقييم: الأعلى أولاً' : 'Rating: Highest first'}
                      </option>
                    </select>
                  </div>

                  <button
                    onClick={() =>
                      handleTriggerShare(
                        'top-picks-container',
                        language === 'ar' ? 'مختارات مميزة لكِ' : 'My Top Picks'
                      )
                    }
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#D4AF37]/40 text-xs font-semibold text-[#D4AF37] hover:bg-[#D4AF37] hover:text-slate-950 transition-all cursor-pointer shadow-sm"
                    title="Share Top Picks Section"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    <span>{language === 'ar' ? 'مشاركة المختارات' : 'Share Top Picks'}</span>
                  </button>

                  <button
                    onClick={() => setCurrentTab('rank')}
                    className="flex items-center gap-1.5 text-xs sm:text-sm font-semibold text-[#D4AF37] hover:underline cursor-pointer font-arabic"
                  >
                    <span>{language === 'ar' ? 'لوحة التقييم' : 'Rank Board'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Product Cards Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6">
                {sortedTopPicks.map((product) => (
                  <ProductCard
                    key={product.id}
                    product={product}
                    status={userRanks[product.id] || 'unranked'}
                    onOpenQuickAction={(p, e) => {
                      e.stopPropagation();
                      setQuickActionProduct(p);
                    }}
                    onCardClick={(p) => setDetailProduct(p)}
                    onAddToShelf={(p, e) => {
                      e.stopPropagation();
                      setShelfProduct(p);
                    }}
                    isComparing={compareProductIds.includes(product.id)}
                    onToggleCompare={handleToggleCompare}
                    language={language}
                    theme={theme}
                  />
                ))}
              </div>
            </section>
          </div>
        )}

        {/* TAB 2: RANK BOARD VIEW (Quick Swipe & Improved Compact Manual Tiers) */}
        {currentTab === 'rank' && (
          <RankBoard
            products={products}
            userRanks={userRanks}
            onUpdateRank={handleUpdateRank}
            onRefreshProducts={handleRefreshProducts}
            onOpenSourcesModal={() => setIsSourcesModalOpen(true)}
            onOpenProductDetail={(p) => setDetailProduct(p)}
            onNavigateToLibrary={() => setCurrentTab('library')}
            onOpenShareModal={() =>
              handleTriggerShare(
                'rank-board-capture',
                language === 'ar' ? 'لوحة التقييم' : 'Rank Board'
              )
            }
            language={language}
            theme={theme}
          />
        )}

        {/* TAB 3: LIBRARY VIEW (Tried, Want to Try, My Shelves) */}
        {currentTab === 'library' && (
          <LibraryView
            products={products}
            userRanks={userRanks}
            shelves={shelves}
            onOpenQuickAction={(p, e) => {
              e.stopPropagation();
              setQuickActionProduct(p);
            }}
            onCardClick={(p) => setDetailProduct(p)}
            onExploreTrends={() => setCurrentTab('home')}
            onStartRanking={() => setCurrentTab('rank')}
            onShareLibrary={() =>
              handleTriggerShare(
                'library-container',
                language === 'ar' ? 'مكتبتي الخاصة' : 'My Library'
              )
            }
            onOpenAddToShelf={(p) => setShelfProduct(p)}
            onShelfUpdated={() => setShelves(zawqStore.getShelves())}
            onToggleCompare={handleToggleCompare}
            comparingProductIds={compareProductIds}
            onOpenCompare={() => setIsCompareModalOpen(true)}
            language={language}
            theme={theme}
          />
        )}

        {/* TAB 4: FOR BRANDS (B2B Landing Page matching partner_with_zawq_0d81d52e.png) */}
        {currentTab === 'for-brands' && (
          <PartnerWithZawq
            language={language}
            theme={theme}
            onNavigateHome={() => setCurrentTab('home')}
          />
        )}

        {/* TAB 5: BRAND PAGE (Matching brand_page_d9c8fbcd.png) */}
        {currentTab === 'brand' && (
          <BrandPage
            brandName={selectedBrand}
            products={products}
            userRanks={userRanks}
            onBack={() => setCurrentTab('home')}
            onOpenQuickAction={(p, e) => {
              e.stopPropagation();
              setQuickActionProduct(p);
            }}
            onCardClick={(p) => setDetailProduct(p)}
            language={language}
            theme={theme}
          />
        )}

        {/* TAB 6: PROFILE VIEW (Inspired by Zawq_Social_Community_App_profile_fa1501a5.png) */}
        {currentTab === 'profile' && (
          <ProfileView
            userProfile={userProfile}
            products={products}
            userRanks={userRanks}
            shelves={shelves}
            onOpenProductDetail={(p) => setDetailProduct(p)}
            onNavigateToTab={(tab) => setCurrentTab(tab)}
            onOpenEcoPoints={() => setIsEcoPointsOpen(true)}
            onOpenSavedBrand={(brand) => {
              setSelectedBrand(brand);
              setCurrentTab('brand');
            }}
            onOpenAuth={() => setIsAuthModalOpen(true)}
            language={language}
            onToggleLanguage={() => setLanguage(language === 'en' ? 'ar' : 'en')}
            theme={theme}
            onToggleTheme={toggleTheme}
            onBack={() => setCurrentTab('home')}
          />
        )}

        {/* TAB 7: DEDICATED AI BEAUTY AGENT (Matching Zawq_AI_Beauty_Agent__6ab46eb0.png) */}
        {currentTab === 'ai-agent' && (
          <AIAgentScreen
            products={products}
            onBack={() => setCurrentTab('home')}
            onOrderSampleBox={handleOrderSampleBox}
            onAddEcoPoints={(pts) => {
              setUserProfile((prev) => ({ ...prev, points: prev.points + pts }));
              setToast({
                message: language === 'ar' ? `+${pts} نقطة بيئية تم تأكيدها! 🌿` : `+${pts} Eco Points Claimed! 🌿`,
                submessage: 'Smart bottle deposit verified.',
              });
            }}
            userEcoPoints={userProfile.points}
            language={language}
            theme={theme}
            onUpdateRank={handleUpdateRank}
            onOpenProductDetail={(p) => setDetailProduct(p)}
            onNavigateToLibrary={() => setCurrentTab('library')}
          />
        )}

        {/* TAB 8: COMMUNITY SOCIAL FEED & BEAUTY CLUBS */}
        {currentTab === 'community' && (
          <CommunityFeed
            products={products}
            userRanks={userRanks}
            onToggleWishlist={(pId) => {
              const current = userRanks[pId];
              const newStatus = current === 'wishlist' ? 'unranked' : 'wishlist';
              handleUpdateRank(pId, newStatus);
              setToast({
                message:
                  newStatus === 'wishlist'
                    ? language === 'ar'
                      ? 'تمت الإضافة لقائمة الرغبات! 🌟'
                      : 'Added to Wishlist! 🌟'
                    : language === 'ar'
                    ? 'تمت الإزالة من قائمة الرغبات'
                    : 'Removed from Wishlist',
                submessage:
                  newStatus === 'wishlist'
                    ? language === 'ar'
                      ? 'تم حفظ المنتج في مكتبتكِ الخاصة'
                      : 'Saved in your personal library wishlist'
                    : '',
              });
            }}
            onOpenProductDetail={(p) => setDetailProduct(p)}
            onOrderSample={handleOrderSingleSample}
            onToggleCompare={handleToggleCompare}
            comparingProductIds={compareProductIds}
            language={language}
            theme={theme}
          />
        )}
      </main>

      {/* QUICK ACTION MENU MODAL */}
      <QuickActionModal
        isOpen={Boolean(quickActionProduct)}
        product={quickActionProduct}
        currentStatus={quickActionProduct ? userRanks[quickActionProduct.id] || 'unranked' : 'unranked'}
        onClose={() => setQuickActionProduct(null)}
        onSelectStatus={handleUpdateRank}
        onOpenAddToShelf={(p) => setShelfProduct(p)}
        language={language}
        theme={theme}
      />

      {/* ADD TO SHELF MODAL (Custom Shelves Organization) */}
      <AddToShelfModal
        isOpen={Boolean(shelfProduct)}
        onClose={() => setShelfProduct(null)}
        product={shelfProduct}
        shelves={shelves}
        language={language}
        theme={theme}
        onShelfUpdated={() => setShelves(zawqStore.getShelves())}
      />

      {/* PRODUCT DETAIL MODAL */}
      <ProductDetailModal
        isOpen={Boolean(detailProduct)}
        product={detailProduct}
        status={detailProduct ? userRanks[detailProduct.id] || 'unranked' : 'unranked'}
        onClose={() => setDetailProduct(null)}
        onOrderSample={handleOrderSingleSample}
        onToggleWishlist={(pId) => {
          const newStatus = userRanks[pId] === 'wishlist' ? 'unranked' : 'wishlist';
          handleUpdateRank(pId, newStatus);
        }}
        language={language}
        theme={theme}
      />

      {/* LIBRARY SOURCES MODAL */}
      <LibrarySourcesModal
        isOpen={isSourcesModalOpen}
        onClose={() => setIsSourcesModalOpen(false)}
        onSelectSource={(source) => {
          setToast({
            message: language === 'ar' ? 'تم تحميل المنتجات بنجاح!' : `Loaded ${source} products!`,
            submessage: 'Rank board updated with new viral items.',
          });
        }}
        onBrowseLibrary={(lib) => {
          setToast({
            message: language === 'ar' ? `تم فتح مكتبة "${lib.nameAr}"` : `Opened "${lib.nameEn}"`,
            submessage: `${lib.itemCount} items ready to explore in Community!`,
          });
          setCurrentTab('community');
        }}
        language={language}
        theme={theme}
      />

      {/* ECO POINTS & PROFILE MODAL */}
      <EcoPointsModal
        isOpen={isEcoPointsOpen}
        onClose={() => setIsEcoPointsOpen(false)}
        userProfile={userProfile}
        onRedeemPoints={handleRedeemPoints}
        language={language}
        theme={theme}
      />

      {/* AI BEAUTY ASSISTANT MODAL */}
      <AIAssistantModal
        isOpen={isAIAssistantOpen}
        onClose={() => setIsAIAssistantOpen(false)}
        products={products}
        onOrderBox={handleOrderSampleBox}
        onLoadIntoRankBoard={() => {
          setCurrentTab('rank');
          setToast({
            message: 'Routine loaded into Rank Board! 🌟',
            submessage: 'Swipe or organize your personalized steps.',
          });
        }}
        language={language}
        theme={theme}
      />

      {/* ORDER SAMPLE MODAL */}
      <OrderSampleModal
        isOpen={isOrderSampleOpen}
        onClose={() => setIsOrderSampleOpen(false)}
        productsToSample={sampleProductsToOrder}
        userProfile={userProfile}
        language={language}
        theme={theme}
      />

      {/* SCENT & SKIN DNA PROFILE MODAL */}
      <ScentSkinDNAProfileModal
        isOpen={isScentDNAOpen}
        onClose={() => setIsScentDNAOpen(false)}
        products={products}
        userRanks={userRanks}
        language={language}
        theme={theme}
      />

      {/* SHARE IMAGE MODAL (Context-aware capturing target container) */}
      <ShareImageModal
        isOpen={isShareModalOpen}
        onClose={() => setIsShareModalOpen(false)}
        targetContainerId={shareTargetContainerId}
        title={shareTargetTitle}
        products={products}
        userRanks={userRanks}
        language={language}
        theme={theme}
      />

      {/* AUTH MODAL (Sign Up / Guest Mode matching 1__00290797.png right) */}
      <AuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
        onSuccess={(newProfile) => {
          setUserProfile((prev) => ({
            ...prev,
            ...newProfile,
          }));
          setToast({
            message: language === 'ar' ? 'تم تسجيل الدخول بنجاح! ✨' : 'Welcome to Zawq! ✨',
            submessage: newProfile.isGuest ? 'Exploring in Guest Mode' : `Signed in as ${newProfile.name}`,
          });
        }}
        language={language}
        theme={theme}
      />

      {/* TOAST NOTIFICATION */}
      {toast && (
        <Toast
          message={toast.message}
          submessage={toast.submessage}
          onClose={() => setToast(null)}
        />
      )}

      {/* FLOATING COMPARE BAR */}
      <CompareFloatingBar
        selectedProducts={selectedCompareProducts}
        onOpenCompare={() => setIsCompareModalOpen(true)}
        onClear={handleClearCompare}
        onRemoveProduct={handleRemoveFromCompare}
        language={language}
      />

      {/* COMPARE MODAL (Side-by-side comparison) */}
      <CompareModal
        isOpen={isCompareModalOpen}
        onClose={() => setIsCompareModalOpen(false)}
        product1={selectedCompareProducts[0] || products[0] || null}
        product2={
          selectedCompareProducts[1] ||
          products.find((p) => p.id !== (selectedCompareProducts[0]?.id || '')) ||
          products[1] ||
          null
        }
        allProducts={products}
        onSelectProduct1={(p) =>
          setCompareProductIds((prev) => [p.id, prev[1] || products.find((x) => x.id !== p.id)?.id || ''])
        }
        onSelectProduct2={(p) =>
          setCompareProductIds((prev) => [prev[0] || products[0]?.id || '', p.id])
        }
        onOrderSample={handleOrderSingleSample}
        onToggleWishlist={(pId) => {
          const current = userRanks[pId];
          handleUpdateRank(pId, current === 'wishlist' ? 'unranked' : 'wishlist');
        }}
        userRanks={userRanks}
        language={language}
        theme={theme}
      />

      {/* Discreet Admin Footer Link (Accessible without polluting header nav) */}
      <footer className="py-6 text-center text-[11px] text-slate-500 font-sans border-t border-slate-800/40 mt-8 mb-16 md:mb-0">
        <span>© 2026 Zawq (ذوق) Cairo, Egypt. All rights reserved. </span>
        <button
          onClick={() => {
            setIsAdminRoute(true);
            window.history.pushState(null, '', '/admin');
          }}
          className="text-slate-500 hover:text-[#D4AF37] underline ml-2 cursor-pointer transition-colors"
          title="Direct link to protected Admin Console"
        >
          Admin Console (/admin)
        </button>
      </footer>

      {/* MOBILE BOTTOM NAVIGATION */}
      <MobileBottomNav
        currentTab={currentTab}
        onTabChange={setCurrentTab}
        onOpenNotifications={() => setIsNotificationsOpen(true)}
        isNotificationsOpen={isNotificationsOpen}
        unreadNotificationsCount={3}
        language={language}
        theme={theme}
      />
    </div>
  );
}
