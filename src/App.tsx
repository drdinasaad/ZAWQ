import React, { useState, useEffect } from 'react';
import { Sparkles, ArrowRight, ArrowLeft, Dna, Share2, ArrowUpDown, Search, RotateCcw, X } from 'lucide-react';
import confetti from 'canvas-confetti';
import { Product, ProductStatus, FilterState, UserProfile } from './types';
import { INITIAL_PRODUCTS } from './data/products';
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
import { ScentSkinDNAProfileModal } from './components/ScentSkinDNAProfileModal';
import { SocialNotificationsModal } from './components/SocialNotificationsModal';
import { MobileBottomNav } from './components/MobileBottomNav';
import { BrandPage } from './components/BrandPage';
import { ProfileView } from './components/ProfileView';
import { PartnerWithZawq } from './components/PartnerWithZawq';
import { AIAgentScreen } from './components/AIAgentScreen';
import { ShareImageModal } from './components/ShareImageModal';
import { ShareLibraryModal } from './components/ShareLibraryModal';
import { PublicLibraryView } from './components/PublicLibraryView';
import { AuthModal } from './components/AuthModal';
import { AddToShelfModal } from './components/AddToShelfModal';
import { AdminDashboard } from './admin/AdminDashboard';
import { AdminLogin } from './admin/AdminLogin';
import { zawqStore, CustomShelf } from './services/store';
import { Toast } from './components/Toast';
import { fetchProductsFromFirestore, subscribeToProductsFromFirestore } from './services/firebase';
import { publishSharedLibrary, updateLibraryPrivacy } from './services/sharedLibraryService';
import { CommunityFeed } from './components/CommunityFeed';
import { CompareModal } from './components/CompareModal';
import { CompareFloatingBar } from './components/CompareFloatingBar';
import { TrendingNowSection } from './components/TrendingNowSection';
import { TasteDNAOnboardingModal } from './components/TasteDNAOnboardingModal';
import {
  TasteDNAProfile,
  loadTasteDNA,
  saveTasteDNA,
  resetTasteDNA,
  recordInteractionSignal,
  computeTasteMatch,
  getDailyDiscoveryPicks,
  loadDismissedDailyIds,
  dismissDailyPick,
} from './services/tasteDnaService';
import {
  LibraryMetadataMap,
  loadAllLibraryMeta,
  getOwnedProductIds,
  toggleAlreadyOwned,
  setPersonalNote,
  addExperienceLog,
  deleteExperienceLog,
} from './services/libraryMetadataService';
import { BeautyEducationModal } from './components/BeautyEducationModal';
import {
  trackEvent,
  saveLastViewedProductId,
  loadLastViewedProductId,
} from './services/analyticsService';
import { Bookmark, Check, Compass } from 'lucide-react';

// Helper to parse shared library username from pathname (e.g. /library/dina, /@dina/library, ?library=dina)
const parseSharedLibraryUsername = (path: string): string | null => {
  try {
    const cleanPath = path.trim();
    const libMatch = cleanPath.match(/^\/library\/([a-zA-Z0-9_-]+)/i);
    if (libMatch && libMatch[1]) return libMatch[1].toLowerCase();

    const atMatch = cleanPath.match(/^\/@([a-zA-Z0-9_-]+)(?:\/library)?/i);
    if (atMatch && atMatch[1]) return atMatch[1].toLowerCase();

    const queryParams = new URLSearchParams(window.location.search);
    const sharedParam = queryParams.get('shared_library') || queryParams.get('library');
    if (sharedParam) return sharedParam.toLowerCase();
  } catch {}
  return null;
};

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

  // Branded Shared Library Route State (/library/:username or /@:username)
  const [sharedLibraryUsername, setSharedLibraryUsername] = useState<string | null>(() => {
    return parseSharedLibraryUsername(window.location.pathname);
  });

  useEffect(() => {
    const handlePopState = () => {
      setIsAdminRoute(
        window.location.pathname === '/admin' ||
        window.location.pathname.startsWith('/admin') ||
        window.location.search.includes('admin=true')
      );
      setSharedLibraryUsername(parseSharedLibraryUsername(window.location.pathname));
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

  const handleNavigateToPublicLibrary = (username: string) => {
    const clean = username.trim().toLowerCase();
    window.history.pushState(null, '', `/library/${clean}`);
    setSharedLibraryUsername(clean);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleClosePublicLibrary = () => {
    window.history.pushState(null, '', '/');
    setSharedLibraryUsername(null);
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const [currentTab, setCurrentTab] = useState<TabType>('home');
  const [selectedBrand, setSelectedBrand] = useState<string>('The Ordinary');
  const [isShareModalOpen, setIsShareModalOpen] = useState(false);
  const [shareTargetContainerId, setShareTargetContainerId] = useState<string>('top-picks-container');
  const [shareTargetTitle, setShareTargetTitle] = useState<string>('My Top Picks');
  const [isAuthModalOpen, setIsAuthModalOpen] = useState(false);
  const [language, setLanguage] = useState<'en' | 'ar'>(() => {
    try {
      const saved = localStorage.getItem('zawq_language');
      if (saved === 'en' || saved === 'ar') return saved;
    } catch {}
    return 'ar';
  });

  useEffect(() => {
    try {
      localStorage.setItem('zawq_language', language);
      document.documentElement.lang = language;
      document.documentElement.dir = language === 'ar' ? 'rtl' : 'ltr';
    } catch {}
  }, [language]);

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
    return {};
  });

  useEffect(() => {
    try {
      const hasExisting = localStorage.getItem('zawq_user_ranks') !== null;
      if (hasExisting || Object.keys(userRanks).length > 0) {
        localStorage.setItem('zawq_user_ranks', JSON.stringify(userRanks));
      }
    } catch (e) {
      console.warn('Could not save user ranks to localStorage:', e);
    }
  }, [userRanks]);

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
      if (prev.length >= 3) {
        setToast({
          message: language === 'ar' ? 'تم تحديث منتجات المقارنة (3/3)' : 'Comparison updated (3/3)',
          submessage: `${product.name} replaced the 3rd item`,
        });
        return [prev[0], prev[1], product.id];
      }
      const next = [...prev, product.id];
      if (next.length >= 2) {
        confetti({
          particleCount: 25,
          spread: 45,
          origin: { y: 0.8 },
          colors: ['#D4AF37', '#FFFFFF'],
        });
        setToast({
          message: language === 'ar' ? `جاهزة للمقارنة (${next.length}/3)` : `Ready to Compare (${next.length}/3)`,
          submessage:
            next.length === 2
              ? language === 'ar'
                ? 'اضغطي للمقارنة أو أضيفي منتجاً ثالثاً'
                : 'Open compare bar or add a 3rd product'
              : language === 'ar'
              ? 'اضغطي على الشريط لعرض المقارنة الكاملة'
              : 'Click bottom bar for 3-way comparison',
        });
      } else {
        setToast({
          message: language === 'ar' ? 'تمت إضافة منتج للمقارنة (1/3)' : 'Added to Compare (1/3)',
          submessage: language === 'ar' ? 'اختاري منتجاً ثانياً أو ثالثاً للمقارنة' : 'Select 1–2 more items to compare',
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
    // 1. Reactive store listener for local changes
    const unsubStore = zawqStore.subscribe(() => {
      setProducts(zawqStore.getProducts());
      setShelves(zawqStore.getShelves());
    });

    // 2. Real-time Firestore 'products' listener
    const unsubFirestore = subscribeToProductsFromFirestore(
      (firestoreProducts) => {
        setIsSyncingFromFirestore(false);
        if (firestoreProducts && firestoreProducts.length > 0) {
          zawqStore.syncProducts(firestoreProducts);
          setProducts(zawqStore.getProducts());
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

  // User Profile
  const [userProfile, setUserProfile] = useState<UserProfile>(() => {
    try {
      const saved = localStorage.getItem('zawq_user_profile');
      if (saved) return JSON.parse(saved);
    } catch {}
    return {
      name: 'Sarah A.',
      username: 'sarah_a',
      bio: 'Clean beauty enthusiast & skincare curator in Cairo.',
      avatarUrl: 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&w=240&q=80',
      email: 'sarah.beauty@gmail.com',
      points: 120,
      isGuest: false,
      isLibraryPublic: true,
      shareWishlist: true,
      shareShelves: true,
      joinedDate: 'October 2026',
      redeemedVouchers: [],
    };
  });

  const [isShareLibraryModalOpen, setIsShareLibraryModalOpen] = useState(false);

  const handleUpdateProfilePrivacy = async (
    isPublic: boolean,
    options: { shareWishlist: boolean; shareShelves: boolean }
  ) => {
    setUserProfile((prev) => {
      const updated: UserProfile = {
        ...prev,
        isLibraryPublic: isPublic,
        shareWishlist: options.shareWishlist,
        shareShelves: options.shareShelves,
      };
      try {
        localStorage.setItem('zawq_user_profile', JSON.stringify(updated));
      } catch {}
      return updated;
    });

    try {
      const activeUsername = userProfile.username || 'sarah_a';
      await updateLibraryPrivacy(activeUsername, isPublic, options);
    } catch (err) {
      console.warn('Error updating library privacy:', err);
    }
  };

  // Sync user's library to shared collection in Firestore and localStorage whenever ranks/shelves update
  useEffect(() => {
    if (userProfile.isLibraryPublic !== false) {
      const activeUsername = userProfile.username || 'sarah_a';
      publishSharedLibrary({
        username: activeUsername,
        displayName: userProfile.name,
        bio: userProfile.bio || 'Clean beauty enthusiast curating favorites in Cairo.',
        avatarUrl: userProfile.avatarUrl || 'https://images.unsplash.com/photo-1494790108377-be9c29b29330?auto=format&fit=crop&w=240&q=80',
        isPublic: true,
        shareWishlist: userProfile.shareWishlist !== false,
        shareShelves: userProfile.shareShelves !== false,
        ranks: userRanks,
        shelves,
        updatedAt: new Date().toISOString(),
        ecoPoints: userProfile.points,
      }).catch((err) => console.warn('Background sync shared library:', err));
    }
  }, [userRanks, shelves, userProfile.name, userProfile.bio, userProfile.isLibraryPublic, userProfile.shareWishlist, userProfile.shareShelves, userProfile.points]);

  // Modals state
  const [quickActionProduct, setQuickActionProduct] = useState<Product | null>(null);
  const [detailProduct, setDetailProduct] = useState<Product | null>(null);
  const [isSourcesModalOpen, setIsSourcesModalOpen] = useState(false);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [isScentDNAOpen, setIsScentDNAOpen] = useState(false);

  // Zawq Taste DNA & Discovery Paths
  const [tasteDna, setTasteDna] = useState<TasteDNAProfile>(() => loadTasteDNA());
  const [isTasteOnboardingOpen, setIsTasteOnboardingOpen] = useState(false);
  const [isEducationOpen, setIsEducationOpen] = useState(false);
  const [educationFocusProduct, setEducationFocusProduct] = useState<Product | null>(null);
  const [dismissedDailyIds, setDismissedDailyIds] = useState<string[]>(() => loadDismissedDailyIds());
  const [discoveryPath, setDiscoveryPath] = useState<
    'all' | 'trending' | 'matches' | 'budget' | 'new' | 'similar' | 'compare'
  >('all');

  // Private Library Metadata (notes, experience logs, alreadyOwned)
  const [libraryMeta, setLibraryMeta] = useState<LibraryMetadataMap>(() => loadAllLibraryMeta());
  const ownedProductIds = React.useMemo(() => getOwnedProductIds(libraryMeta), [libraryMeta]);

  // Social Notification Unread Count (synced live with SocialNotificationsModal)
  const [unreadNotificationsCount, setUnreadNotificationsCount] = useState<number>(3);
  const [lastViewedProductId, setLastViewedProductId] = useState<string | null>(() =>
    loadLastViewedProductId()
  );

  useEffect(() => {
    trackEvent('session_visit');
  }, []);

  const handleToggleOwned = (productId: string) => {
    const updated = toggleAlreadyOwned(productId);
    setLibraryMeta(updated);
    const prod = products.find((item) => item.id === productId);
    if (prod && updated[productId]?.alreadyOwned) {
      setTasteDna((prev) => recordInteractionSignal(prev, 'owned', prod));
      trackEvent('owned_marked', prod.category);
    }
  };

  const handleSaveNote = (productId: string, note: string) => {
    setLibraryMeta(setPersonalNote(productId, note));
    trackEvent('library_note_added');
  };

  const handleAddLog = (productId: string, text: string) => {
    setLibraryMeta(addExperienceLog(productId, text));
    trackEvent('library_note_added');
  };

  const handleDeleteLog = (productId: string, logId: string) => {
    setLibraryMeta(deleteExperienceLog(productId, logId));
  };

  // Toast
  const [toast, setToast] = useState<{ message: string; submessage?: string } | null>(null);

  const handleOpenProductDetail = (p: Product) => {
    setDetailProduct(p);
    setLastViewedProductId(p.id);
    saveLastViewedProductId(p.id);
    trackEvent('discovery_view', p.category);
    setTasteDna((prev) => recordInteractionSignal(prev, 'view', p));
  };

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
    const price = typeof p.priceEgp === 'number' ? p.priceEgp : null;
    if (filters.priceRange !== 'all') {
      if (price === null) return false;
      if (filters.priceRange === 'under-200' && price >= 200) return false;
      if (filters.priceRange === '200-500' && (price < 200 || price > 500)) return false;
      if (filters.priceRange === '500-1000' && (price < 500 || price > 1000)) return false;
      if (filters.priceRange === '1000-2000' && (price < 1000 || price > 2000)) return false;
      if (filters.priceRange === 'above-2000' && price <= 2000) return false;
    }
    return true;
  });

  // Top Picks Sorting
  const [topPicksSort, setTopPicksSort] = useState<'featured' | 'price-asc' | 'price-desc' | 'brand' | 'rating'>('featured');

  const tasteMatchMap = React.useMemo(() => {
    const map: Record<string, ReturnType<typeof computeTasteMatch>> = {};
    for (const p of products) {
      map[p.id] = computeTasteMatch(p, tasteDna, userRanks);
    }
    return map;
  }, [products, tasteDna, userRanks]);

  const likedBrandsAndCats = React.useMemo(() => {
    const brands = new Set<string>();
    const cats = new Set<string>();
    for (const p of products) {
      const s = userRanks[p.id];
      if (s === 'favorite' || s === 'recommend') {
        brands.add(p.brand);
        cats.add(p.category);
      }
    }
    return { brands, cats };
  }, [products, userRanks]);

  const discoveryTabs = React.useMemo(() => {
    const budgetCeiling = tasteDna.budgetMaxEgp ?? 650;
    const counts = {
      all: filteredProducts.length,
      trending: filteredProducts.filter((p) => (p.reviewsCount ?? 0) > 0 || (p.rating ?? 0) >= 4.4).length,
      matches: filteredProducts.filter((p) => {
        const m = tasteMatchMap[p.id];
        return m?.hasPersonalization && m.score >= 62 && !m.hasAvoidedIngredient;
      }).length,
      budget: filteredProducts.filter(
        (p) => typeof p.priceEgp === 'number' && p.priceEgp <= budgetCeiling
      ).length,
      new: filteredProducts.filter((p) => !userRanks[p.id] || userRanks[p.id] === 'unranked').length,
      similar:
        likedBrandsAndCats.brands.size > 0
          ? filteredProducts.filter(
              (p) =>
                (!userRanks[p.id] || userRanks[p.id] === 'unranked') &&
                (likedBrandsAndCats.brands.has(p.brand) || likedBrandsAndCats.cats.has(p.category))
            ).length
          : 0,
      compare: filteredProducts.filter((p) => (p.ingredients?.length || 0) > 0 || (p.benefits?.length || 0) > 0).length,
    };

    const defs: {
      id: typeof discoveryPath;
      labelEn: string;
      labelAr: string;
      count: number;
    }[] = [
      { id: 'all', labelEn: 'All', labelAr: 'الكل', count: counts.all },
      { id: 'matches', labelEn: 'Matches Your Taste', labelAr: 'يناسب ذوقكِ', count: counts.matches },
      { id: 'trending', labelEn: 'Trending', labelAr: 'الأكثر مراجعة', count: counts.trending },
      { id: 'budget', labelEn: 'Budget-Friendly', labelAr: 'مناسب للميزانية', count: counts.budget },
      { id: 'new', labelEn: 'Unexplored', labelAr: 'لم تستكشفيه بعد', count: counts.new },
      { id: 'similar', labelEn: 'Similar to Favorites', labelAr: 'مشابه لمفضلاتكِ', count: counts.similar },
      { id: 'compare', labelEn: 'Worth Comparing', labelAr: 'جدير بالمقارنة', count: counts.compare },
    ];

    return defs.filter((t) => t.id === 'all' || t.count > 0);
  }, [filteredProducts, tasteDna.budgetMaxEgp, tasteMatchMap, userRanks, likedBrandsAndCats]);

  const discoveryFilteredProducts = React.useMemo(() => {
    const budgetCeiling = tasteDna.budgetMaxEgp ?? 650;
    const base = filteredProducts.filter((p) => {
      if (discoveryPath === 'all') return true;
      if (discoveryPath === 'trending') return (p.reviewsCount ?? 0) > 0 || (p.rating ?? 0) >= 4.4;
      if (discoveryPath === 'matches') {
        const m = tasteMatchMap[p.id];
        return m?.hasPersonalization && m.score >= 62 && !m.hasAvoidedIngredient;
      }
      if (discoveryPath === 'budget') {
        return typeof p.priceEgp === 'number' && p.priceEgp <= budgetCeiling;
      }
      if (discoveryPath === 'new') return !userRanks[p.id] || userRanks[p.id] === 'unranked';
      if (discoveryPath === 'similar') {
        return (
          (!userRanks[p.id] || userRanks[p.id] === 'unranked') &&
          (likedBrandsAndCats.brands.has(p.brand) || likedBrandsAndCats.cats.has(p.category))
        );
      }
      if (discoveryPath === 'compare') {
        return (p.ingredients?.length || 0) > 0 || (p.benefits?.length || 0) > 0;
      }
      return true;
    });

    return [...base].sort((a, b) => {
      if (topPicksSort === 'price-asc') return (a.priceEgp ?? Number.MAX_SAFE_INTEGER) - (b.priceEgp ?? Number.MAX_SAFE_INTEGER);
      if (topPicksSort === 'price-desc') return (b.priceEgp ?? -1) - (a.priceEgp ?? -1);
      if (topPicksSort === 'brand') return a.brand.localeCompare(b.brand);
      if (topPicksSort === 'rating') return (b.rating ?? -1) - (a.rating ?? -1);
      if (discoveryPath === 'matches') {
        return (tasteMatchMap[b.id]?.score ?? 50) - (tasteMatchMap[a.id]?.score ?? 50);
      }
      if (discoveryPath === 'trending') {
        return (b.reviewsCount ?? 0) - (a.reviewsCount ?? 0);
      }
      return 0;
    });
  }, [filteredProducts, discoveryPath, topPicksSort, tasteDna.budgetMaxEgp, tasteMatchMap, userRanks, likedBrandsAndCats]);

  const dailyDiscoveries = React.useMemo(
    () => getDailyDiscoveryPicks(products, tasteDna, userRanks, dismissedDailyIds),
    [products, tasteDna, userRanks, dismissedDailyIds]
  );

  const sortedTopPicks = discoveryFilteredProducts;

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
    if (p && (status === 'favorite' || status === 'recommend' || status === 'maybe' || status === 'skip' || status === 'wishlist')) {
      setTasteDna((prev) => recordInteractionSignal(prev, status, p));
      trackEvent('product_saved', p.category);
    }
    setToast({
      message: language === 'ar' ? 'تمت الإضافة بنجاح ✨' : `${statusLabel}! ✨`,
      submessage: p ? p.name : 'Your choice has been saved.',
    });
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
          : 'bg-[#F6F3ED] text-[#0A1128] selection:bg-[#D4AF37]/20'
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
        language={language}
        onToggleLanguage={() => setLanguage(language === 'en' ? 'ar' : 'en')}
        theme={theme}
        onToggleTheme={toggleTheme}
        notificationsCount={unreadNotificationsCount}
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
        onUnreadCountChange={setUnreadNotificationsCount}
        language={language}
        theme={theme}
      />

      {/* MAIN VIEW CONTENT */}
      <main className="flex-1">
        {sharedLibraryUsername ? (
          <PublicLibraryView
            username={sharedLibraryUsername}
            allProducts={products}
            onOpenProductDetail={(p) => setDetailProduct(p)}
            onNavigateHome={handleClosePublicLibrary}
            onNavigateToMyLibrary={() => {
              handleClosePublicLibrary();
              setCurrentTab('library');
            }}
            currentUsername={userProfile.username || 'sarah_a'}
            language={language}
            theme={theme}
          />
        ) : (
          <>
            {/* TAB 1: HOME DISCOVERY VIEW */}
        {currentTab === 'home' && (() => {
          const isAr = language === 'ar';
          const DirectionalArrow = isAr ? ArrowLeft : ArrowRight;
          const rankedCount = Object.values(userRanks).filter(
            (s) => s === 'favorite' || s === 'recommend' || s === 'maybe' || s === 'skip'
          ).length;
          const wishlistCount = Object.values(userRanks).filter((s) => s === 'wishlist').length;
          const lastProduct = lastViewedProductId
            ? products.find((p) => p.id === lastViewedProductId)
            : undefined;
          const hasSavedActivity =
            rankedCount > 0 || wishlistCount > 0 || ownedProductIds.length > 0 || Boolean(lastProduct);
          const hasCompletedDna = tasteDna.onboardingCompleted;
          const hasPartialDna =
            !hasCompletedDna &&
            ((Boolean(tasteDna.skinType) && tasteDna.skinType !== 'All') ||
              tasteDna.interests.length > 0 ||
              tasteDna.skinConcerns.length > 0 ||
              tasteDna.fragrancePrefs.length > 0 ||
              tasteDna.texturePrefs.length > 0 ||
              tasteDna.favoriteBrands.length > 0 ||
              tasteDna.avoidIngredients.length > 0 ||
              tasteDna.budgetMaxEgp !== null);

          const openBeautyDna = () => {
            if (hasCompletedDna) {
              setIsScentDNAOpen(true);
            } else {
              setIsTasteOnboardingOpen(true);
            }
          };

          const scrollToDiscoveryGrid = () => {
            const el = document.getElementById('top-picks-container');
            if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
          };

          const matchesCount = discoveryTabs.find((t) => t.id === 'matches')?.count ?? 0;

          const dnaSummaryParts: string[] = [];
          if (tasteDna.skinType && tasteDna.skinType !== 'All') {
            dnaSummaryParts.push(
              isAr ? `البشرة: ${tasteDna.skinType}` : `Skin: ${tasteDna.skinType}`
            );
          }
          if (tasteDna.interests.length > 0) {
            dnaSummaryParts.push(
              tasteDna.interests.slice(0, 2).join(' · ')
            );
          }
          if (tasteDna.budgetMaxEgp) {
            dnaSummaryParts.push(
              isAr ? `حتّى ${tasteDna.budgetMaxEgp.toLocaleString()} ج.م` : `Up to ${tasteDna.budgetMaxEgp.toLocaleString()} EGP`
            );
          }

          const journeySteps = [
            {
              num: '01',
              titleEn: 'Discover Your Beauty DNA',
              titleAr: 'اكتشفي بصمة جمالكِ',
              descEn: 'Set your skin, scent, and budget preferences in minutes.',
              descAr: 'حددي نوع بشرتكِ، تفضيلات العطور، والميزانية بوضوح.',
              onClick: openBeautyDna,
            },
            {
              num: '02',
              titleEn: 'Explore Products',
              titleAr: 'استكشفي المستحضرات',
              descEn: 'Filter verified formulas, compare ingredients, and check fit.',
              descAr: 'تصفحي التركيبات الموثقة وقارني المكونات قبل الاختيار.',
              onClick: scrollToDiscoveryGrid,
            },
            {
              num: '03',
              titleEn: 'Build Your Library',
              titleAr: 'ابني مكتبتكِ الخاصة',
              descEn: 'Save wishlists, rank tried favorites, and organize personal shelves.',
              descAr: 'احفظي قائمة رغباتكِ، قيّمي تجاربكِ، ورتبي رفوفكِ الخاصة.',
              onClick: () => setCurrentTab('library'),
            },
            {
              num: '04',
              titleEn: 'Get Personalized Beauty Insights',
              titleAr: 'إرشاد جمالي مخصص',
              descEn: 'Consult Zawq Beauty Advisor for tailored routines and guidance.',
              descAr: 'استشيري مستشارة ذوق لبناء روتين يناسب احتياجاتكِ.',
              onClick: () => setCurrentTab('ai-agent'),
            },
          ];

          return (
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-6 space-y-8 animate-in fade-in duration-300">
            {/* 1. Editorial Hero */}
            <HeroBanner
              onExploreTaste={openBeautyDna}
              onDiscoverClick={scrollToDiscoveryGrid}
              language={language}
              theme={theme}
            />

            {/* 2. Four-Step ZAWQ Journey Overview */}
            <section aria-label={isAr ? 'رحلة ذوق' : 'How Zawq Works'}>
              <div className="flex items-baseline justify-between mb-3">
                <h2
                  className={`text-sm sm:text-base font-bold font-serif-brand ${
                    isDark ? 'text-[#F5F5F0]' : 'text-[#0A1128]'
                  }`}
                >
                  {isAr ? 'كيف تبدئين مع ذوق' : 'Your Zawq Discovery Journey'}
                </h2>
                <span className={`text-xs font-arabic ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                  {isAr ? 'أربع خطوات لاكتشاف أدق' : 'Four intentional steps'}
                </span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
                {journeySteps.map((step) => (
                  <button
                    key={step.num}
                    type="button"
                    onClick={step.onClick}
                    className={`group text-start p-4 rounded-2xl border transition-colors cursor-pointer flex flex-col justify-between gap-2 ${
                      isDark
                        ? 'bg-[#111936] border-[#1E2A4A] hover:border-[#D4AF37]/60'
                        : 'bg-white border-[#E5DFD3] hover:border-[#8C6D1F]'
                    }`}
                  >
                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <span
                          className={`text-xs font-mono font-bold tabular-nums ${
                            isDark ? 'text-[#D4AF37]' : 'text-[#8C6D1F]'
                          }`}
                        >
                          {step.num}
                        </span>
                        <DirectionalArrow
                          className={`w-3.5 h-3.5 transition-transform group-hover:translate-x-0.5 ${
                            isDark ? 'text-slate-400 group-hover:text-[#D4AF37]' : 'text-slate-400 group-hover:text-[#8C6D1F]'
                          }`}
                        />
                      </div>
                      <h3
                        className={`text-sm font-bold font-arabic mb-1 transition-colors ${
                          isDark
                            ? 'text-[#F5F5F0] group-hover:text-[#D4AF37]'
                            : 'text-[#0A1128] group-hover:text-[#8C6D1F]'
                        }`}
                      >
                        {isAr ? step.titleAr : step.titleEn}
                      </h3>
                      <p
                        className={`text-xs leading-relaxed font-arabic ${
                          isDark ? 'text-slate-400' : 'text-slate-600'
                        }`}
                      >
                        {isAr ? step.descAr : step.descEn}
                      </p>
                    </div>
                  </button>
                ))}
              </div>
            </section>

            {/* 3. One Adaptive Personalized State Card */}
            <section aria-label={isAr ? 'حالة ذوقكِ الشخصية' : 'Your Personal Beauty Space'}>
              <div
                className={`p-5 sm:p-6 rounded-2xl border flex flex-col lg:flex-row lg:items-center justify-between gap-4 ${
                  isDark
                    ? 'bg-[#151F3E] border-[#D4AF37]/30 text-[#F5F5F0]'
                    : 'bg-white border-[#E5DFD3] text-[#0A1128] shadow-[0_2px_14px_rgba(10,17,40,0.03)]'
                }`}
              >
                {hasSavedActivity ? (
                  /* State: Returning User with real library/browsing activity */
                  <>
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-2">
                        <Dna className={`w-4 h-4 ${isDark ? 'text-[#D4AF37]' : 'text-[#8C6D1F]'}`} />
                        <h3 className="text-sm sm:text-base font-bold font-arabic">
                          {isAr ? 'مرحباً بعودتكِ — استكملي رحلتكِ في ذوق' : 'Welcome back — continue your beauty library'}
                        </h3>
                      </div>
                      <div className={`flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-arabic ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                        <span>
                          <strong className="tabular-nums">{rankedCount}</strong>{' '}
                          {isAr ? 'تقييمات' : 'ranked'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          <strong className="tabular-nums">{wishlistCount}</strong>{' '}
                          {isAr ? 'للتجربة' : 'want to try'}
                        </span>
                        <span aria-hidden="true">·</span>
                        <span>
                          <strong className="tabular-nums">{ownedProductIds.length}</strong>{' '}
                          {isAr ? 'مملوك لديكِ' : 'owned'}
                        </span>
                        {hasCompletedDna && matchesCount > 0 && (
                          <>
                            <span aria-hidden="true">·</span>
                            <button
                              type="button"
                              onClick={() => {
                                setDiscoveryPath('matches');
                                scrollToDiscoveryGrid();
                              }}
                              className={`font-semibold underline cursor-pointer ${
                                isDark ? 'text-[#D4AF37]' : 'text-[#8C6D1F]'
                              }`}
                            >
                              <span className="tabular-nums">{matchesCount}</span>{' '}
                              {isAr ? 'توافقات لبصمتكِ' : 'matches for your DNA'}
                            </button>
                          </>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {lastProduct && (
                        <button
                          type="button"
                          onClick={() => handleOpenProductDetail(lastProduct)}
                          className={`px-3.5 py-2 rounded-xl border text-xs font-semibold cursor-pointer font-arabic transition-colors truncate max-w-[220px] ${
                            isDark
                              ? 'bg-[#0A1128] border-[#D4AF37]/40 text-[#F5F5F0] hover:border-[#D4AF37]'
                              : 'bg-[#F6F3ED] border-[#D8D0C2] text-[#0A1128] hover:border-[#8C6D1F]'
                          }`}
                        >
                          {isAr
                            ? `متابعة: ${lastProduct.nameAr || lastProduct.name}`
                            : `Resume: ${lastProduct.name}`}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={openBeautyDna}
                        className={`px-3.5 py-2 rounded-xl border text-xs font-semibold cursor-pointer font-arabic transition-colors whitespace-nowrap ${
                          isDark
                            ? 'border-slate-700 text-slate-200 hover:border-[#D4AF37]'
                            : 'border-[#E5DFD3] text-[#0A1128] hover:border-[#8C6D1F]'
                        }`}
                      >
                        {hasCompletedDna
                          ? isAr
                            ? 'بصمة الجمال'
                            : 'Beauty DNA'
                          : isAr
                          ? 'إكمال البصمة'
                          : 'Set Beauty DNA'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setCurrentTab('library')}
                        className="px-4 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#E2BD52] text-[#0A1128] font-bold text-xs cursor-pointer font-arabic transition-colors whitespace-nowrap"
                      >
                        {isAr ? 'مكتبتي' : 'Open Library'}
                      </button>
                    </div>
                  </>
                ) : hasCompletedDna ? (
                  /* State: Completed Beauty DNA */
                  <>
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-2">
                        <Dna className={`w-4 h-4 ${isDark ? 'text-[#D4AF37]' : 'text-[#8C6D1F]'}`} />
                        <h3 className="text-sm sm:text-base font-bold font-arabic">
                          {isAr ? 'بصمة جمالكِ جاهزة ومفعّلة' : 'Your Beauty DNA is active'}
                        </h3>
                      </div>
                      <p className={`text-xs font-arabic ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                        {dnaSummaryParts.length > 0
                          ? dnaSummaryParts.join(' · ')
                          : isAr
                          ? 'تفضيلاتكِ محفوظة لتخصيص اكتشاف المستحضرات ونصائح المستشارة.'
                          : 'Your preferences are saved to tailor product matches and advisor insights.'}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      {matchesCount > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            setDiscoveryPath('matches');
                            scrollToDiscoveryGrid();
                          }}
                          className="px-4 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#E2BD52] text-[#0A1128] font-bold text-xs cursor-pointer font-arabic transition-colors whitespace-nowrap"
                        >
                          {isAr ? `عرض التوافقات (${matchesCount})` : `View Matches (${matchesCount})`}
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setIsScentDNAOpen(true)}
                        className={`px-3.5 py-2 rounded-xl border text-xs font-semibold cursor-pointer font-arabic transition-colors whitespace-nowrap ${
                          isDark
                            ? 'border-[#D4AF37]/40 text-[#F5F5F0] hover:border-[#D4AF37]'
                            : 'border-[#D8D0C2] text-[#0A1128] hover:border-[#8C6D1F]'
                        }`}
                      >
                        {isAr ? 'مراجعة أو تعديل البصمة' : 'Edit Beauty DNA'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setCurrentTab('ai-agent')}
                        className={`px-3.5 py-2 rounded-xl border text-xs font-semibold cursor-pointer font-arabic transition-colors whitespace-nowrap ${
                          isDark
                            ? 'border-slate-700 text-slate-200 hover:border-[#D4AF37]'
                            : 'border-[#E5DFD3] text-[#0A1128] hover:border-[#8C6D1F]'
                        }`}
                      >
                        {isAr ? 'استشارة ذكية' : 'Ask Advisor'}
                      </button>
                    </div>
                  </>
                ) : hasPartialDna ? (
                  /* State: Incomplete / In-Progress Beauty DNA */
                  <>
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-2">
                        <Dna className={`w-4 h-4 ${isDark ? 'text-[#D4AF37]' : 'text-[#8C6D1F]'}`} />
                        <h3 className="text-sm sm:text-base font-bold font-arabic">
                          {isAr ? 'أكملي بصمة ذوقكِ للحصول على ترشيحات أدق' : 'Finish your Beauty DNA profile'}
                        </h3>
                      </div>
                      <p className={`text-xs font-arabic ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                        {isAr
                          ? 'لقد بدأتِ بتحديد جزء من تفضيلاتكِ — أكملي الخطوات المتبقية لتفعيل التوافق الشخصي.'
                          : 'You started setting your preferences — complete the remaining steps to unlock tailored matches.'}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setIsTasteOnboardingOpen(true)}
                        className="px-4 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#E2BD52] text-[#0A1128] font-bold text-xs cursor-pointer font-arabic transition-colors whitespace-nowrap"
                      >
                        {isAr ? 'استكمال البصمة' : 'Continue Beauty DNA'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setCurrentTab('ai-agent')}
                        className={`px-3.5 py-2 rounded-xl border text-xs font-semibold cursor-pointer font-arabic transition-colors whitespace-nowrap ${
                          isDark
                            ? 'border-slate-700 text-slate-200 hover:border-[#D4AF37]'
                            : 'border-[#E5DFD3] text-[#0A1128] hover:border-[#8C6D1F]'
                        }`}
                      >
                        {isAr ? 'اسألي المستشارة' : 'Ask Beauty Advisor'}
                      </button>
                    </div>
                  </>
                ) : (
                  /* State: New Visitor (Zero Fake Stats) */
                  <>
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-2">
                        <Sparkles className={`w-4 h-4 ${isDark ? 'text-[#D4AF37]' : 'text-[#8C6D1F]'}`} />
                        <h3 className="text-sm sm:text-base font-bold font-arabic">
                          {isAr
                            ? 'ابدئي بتحديد ذوقكِ — أو استشيري مستشارة ذوق'
                            : 'Personalize your discovery — or ask Zawq Advisor'}
                        </h3>
                      </div>
                      <p className={`text-xs font-arabic max-w-2xl ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                        {isAr
                          ? 'رحلة سريعة من 5 خطوات لتحديد احتياجات بشرتكِ وعطوركِ، أو محادثة فورية مع مستشارة ذوق لمساعدتكِ في الاختيار.'
                          : 'Create your 5-step Beauty DNA for transparent ingredient and budget matches, or chat directly with our Beauty Advisor.'}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setIsTasteOnboardingOpen(true)}
                        className="px-4 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#E2BD52] text-[#0A1128] font-bold text-xs cursor-pointer font-arabic transition-colors whitespace-nowrap"
                      >
                        {isAr ? 'ابدئي بصمة الجمال' : 'Create Beauty DNA'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setCurrentTab('ai-agent')}
                        className={`px-3.5 py-2 rounded-xl border text-xs font-semibold cursor-pointer font-arabic transition-colors whitespace-nowrap ${
                          isDark
                            ? 'border-[#D4AF37]/40 text-[#F5F5F0] hover:border-[#D4AF37]'
                            : 'border-[#D8D0C2] text-[#0A1128] hover:border-[#8C6D1F]'
                        }`}
                      >
                        {isAr ? 'تحدثي مع المستشارة' : 'Ask Beauty Advisor'}
                      </button>
                    </div>
                  </>
                )}
              </div>
            </section>

            {/* Category Filter Chips Bar */}
            <CategoryBar
              selectedCategory={filters.category}
              onSelectCategory={(cat) => setFilters({ ...filters, category: cat })}
              language={language}
              theme={theme}
            />

            {/* "Top Picks for You" Grid Section */}
            <section
              id="top-picks-container"
              className={`p-3 sm:p-5 rounded-3xl border ${
                isDark ? 'bg-[#080E21]/60 border-slate-800/80' : 'bg-white/80 border-[#E5E5DF]'
              }`}
            >
              <div className={`flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4 pb-3 border-b ${isDark ? 'border-slate-800/80' : 'border-[#E5E5DF]'}`}>
                <div>
                  <h3
                    className={`text-xl sm:text-2xl font-bold font-serif-brand flex flex-wrap items-center gap-2 ${
                      isDark ? 'text-[#F5F5F0]' : 'text-[#0A1128]'
                    }`}
                  >
                    <span>{language === 'ar' ? 'مختارات مميزة لكِ' : 'Top Picks for You'}</span>
                    <span className={`text-xs px-2.5 py-0.5 rounded-full bg-[#D4AF37]/20 border border-[#D4AF37]/30 font-sans font-medium ${isDark ? 'text-[#D4AF37]' : 'text-[#8C6D1F]'}`}>
                      {sortedTopPicks.length} {language === 'ar' ? 'مستحضر' : 'items'}
                    </span>
                  </h3>
                  <p className={`text-xs mt-0.5 font-arabic ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                    {language === 'ar'
                      ? 'مستحضرات الكتالوج الموثقة مرتبة حسب مسار الاكتشاف المختار'
                      : 'Curated catalog products filtered by your active discovery path'}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  {/* Top Picks Sorting Dropdown */}
                  <div
                    className={`flex items-center gap-1.5 px-2.5 py-1 rounded-xl border shadow-xs ${
                      isDark ? 'border-slate-700/80 bg-[#0F172A]/80' : 'border-[#E5E5DF] bg-white'
                    }`}
                  >
                    <ArrowUpDown className="w-3.5 h-3.5 text-[#D4AF37]" />
                    <label
                      htmlFor="top-picks-sort-select"
                      className={`text-[11px] font-medium font-arabic ${isDark ? 'text-slate-400' : 'text-slate-600'}`}
                    >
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
                      <option value="featured" className={isDark ? 'bg-[#0B132B] text-white' : 'bg-white text-[#0A1128]'}>
                        {language === 'ar' ? 'المميزة (الافتراضي)' : 'Featured'}
                      </option>
                      <option value="price-asc" className={isDark ? 'bg-[#0B132B] text-white' : 'bg-white text-[#0A1128]'}>
                        {language === 'ar' ? 'السعر: من الأقل للأعلى' : 'Price: Low to High'}
                      </option>
                      <option value="price-desc" className={isDark ? 'bg-[#0B132B] text-white' : 'bg-white text-[#0A1128]'}>
                        {language === 'ar' ? 'السعر: من الأعلى للأقل' : 'Price: High to Low'}
                      </option>
                      <option value="brand" className={isDark ? 'bg-[#0B132B] text-white' : 'bg-white text-[#0A1128]'}>
                        {language === 'ar' ? 'الماركة: أ - ي' : 'Brand: A-Z'}
                      </option>
                      <option value="rating" className={isDark ? 'bg-[#0B132B] text-white' : 'bg-white text-[#0A1128]'}>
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
                    className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#D4AF37]/40 text-xs font-semibold hover:bg-[#D4AF37] hover:text-slate-950 transition-all cursor-pointer shadow-sm ${
                      isDark ? 'text-[#D4AF37]' : 'text-[#8C6D1F]'
                    }`}
                    title="Share Top Picks Section"
                  >
                    <Share2 className="w-3.5 h-3.5" />
                    <span className="font-arabic">{language === 'ar' ? 'مشاركة' : 'Share'}</span>
                  </button>

                  <button
                    onClick={() => setCurrentTab('rank')}
                    className={`flex items-center gap-1.5 text-xs sm:text-sm font-semibold hover:underline cursor-pointer font-arabic ${
                      isDark ? 'text-[#D4AF37]' : 'text-[#8C6D1F]'
                    }`}
                  >
                    <span>{language === 'ar' ? 'لوحة التقييم' : 'Rank Board'}</span>
                    <DirectionalArrow className="w-4 h-4" />
                  </button>
                </div>
              </div>

              {/* Discovery Path Filter Tabs */}
              <div className="flex items-center gap-1.5 overflow-x-auto pb-3 mb-3 no-scrollbar">
                {discoveryTabs.map((tab) => {
                  const active = discoveryPath === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      onClick={() => setDiscoveryPath(tab.id)}
                      className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 border transition-all cursor-pointer font-arabic ${
                        active
                          ? 'bg-[#D4AF37] text-slate-950 border-[#D4AF37] shadow-xs'
                          : isDark
                          ? 'bg-[#0F172A]/80 border-slate-800 text-slate-300 hover:border-[#D4AF37]/50'
                          : 'bg-[#FAF9F5] border-[#E5E5DF] text-slate-700 hover:border-[#D4AF37]'
                      }`}
                    >
                      {language === 'ar' ? tab.labelAr : tab.labelEn}{' '}
                      <span className="opacity-70 text-[10px] tabular-nums">({tab.count})</span>
                    </button>
                  );
                })}
              </div>

              {/* Active Search & Filters Indicator Bar */}
              {(Boolean(searchQuery.trim()) || filters.skinType !== 'All' || filters.brand !== 'all' || filters.priceRange !== 'all') && (
                <div className={`flex flex-wrap items-center justify-between gap-2 p-2.5 mb-4 rounded-xl text-xs font-arabic animate-in fade-in duration-150 border ${
                  isDark ? 'bg-slate-900/60 border-slate-800' : 'bg-slate-100/90 border-slate-200 shadow-xs'
                }`}>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className={`font-semibold ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                      {language === 'ar' ? 'الفلاتر النشطة:' : 'Active Filters:'}
                    </span>
                    {searchQuery.trim() && (
                      <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border ${
                        isDark ? 'bg-[#D4AF37]/20 text-[#D4AF37] border-[#D4AF37]/40' : 'bg-amber-100 text-[#8C6D1F] border-amber-300'
                      }`}>
                        <span>"{searchQuery.trim()}"</span>
                        <button
                          onClick={() => setSearchQuery('')}
                          className={`cursor-pointer transition-colors ${isDark ? 'hover:text-white' : 'hover:text-slate-950'}`}
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    )}
                    {filters.skinType !== 'All' && (
                      <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border ${
                        isDark ? 'bg-slate-800 text-slate-300 border-slate-700' : 'bg-white text-slate-700 border-slate-300'
                      }`}>
                        <span>{language === 'ar' ? `بشرة: ${filters.skinType}` : `Skin: ${filters.skinType}`}</span>
                        <button
                          onClick={() => setFilters({ ...filters, skinType: 'All' })}
                          className={`cursor-pointer transition-colors ${isDark ? 'hover:text-white' : 'hover:text-slate-950'}`}
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    )}
                    {filters.brand !== 'all' && (
                      <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border ${
                        isDark ? 'bg-slate-800 text-slate-300 border-slate-700' : 'bg-white text-slate-700 border-slate-300'
                      }`}>
                        <span>{filters.brand}</span>
                        <button
                          onClick={() => setFilters({ ...filters, brand: 'all' })}
                          className={`cursor-pointer transition-colors ${isDark ? 'hover:text-white' : 'hover:text-slate-950'}`}
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    )}
                    {filters.priceRange !== 'all' && (
                      <span className={`inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full border ${
                        isDark ? 'bg-slate-800 text-slate-300 border-slate-700' : 'bg-white text-slate-700 border-slate-300'
                      }`}>
                        <span>{filters.priceRange}</span>
                        <button
                          onClick={() => setFilters({ ...filters, priceRange: 'all' })}
                          className={`cursor-pointer transition-colors ${isDark ? 'hover:text-white' : 'hover:text-slate-950'}`}
                        >
                          <X className="w-3 h-3" />
                        </button>
                      </span>
                    )}
                  </div>
                  <button
                    onClick={() => {
                      setSearchQuery('');
                      setFilters({
                        category: 'all',
                        skinType: 'All',
                        brand: 'all',
                        priceRange: 'all',
                        searchQuery: '',
                      });
                    }}
                    className="flex items-center gap-1 text-[#D4AF37] hover:underline cursor-pointer text-xs"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>{language === 'ar' ? 'إلغاء الكل' : 'Clear all'}</span>
                  </button>
                </div>
              )}

              {/* Loading Skeleton State */}
              {isSyncingFromFirestore && products.length === 0 ? (
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6 py-4">
                  {[1, 2, 3, 4, 5, 6, 7, 8].map((n) => (
                    <div key={n} className="rounded-2xl border border-slate-800 bg-[#1C2541]/40 p-4 animate-pulse">
                      <div className="w-full aspect-square rounded-xl bg-slate-800/60 mb-3" />
                      <div className="w-16 h-3 bg-slate-800 rounded mb-2" />
                      <div className="w-3/4 h-4 bg-slate-800 rounded mb-2" />
                      <div className="w-1/2 h-3 bg-slate-800 rounded" />
                    </div>
                  ))}
                </div>
              ) : sortedTopPicks.length === 0 ? (
                /* Empty Search / Filter State */
                <div className="py-16 px-4 text-center rounded-2xl border border-dashed border-slate-700/60 max-w-md mx-auto my-6">
                  <div className="w-12 h-12 rounded-2xl bg-[#D4AF37]/15 border border-[#D4AF37]/30 flex items-center justify-center text-[#D4AF37] mx-auto mb-3">
                    <Search className="w-6 h-6" />
                  </div>
                  <h4 className={`text-base font-bold font-arabic mb-1 ${isDark ? 'text-slate-100' : 'text-[#0A1128]'}`}>
                    {language === 'ar' ? 'لم نجد مستحضرات مطابقة للبحث أو الفلاتر' : 'No products match your current filters'}
                  </h4>
                  <p className={`text-xs font-arabic mb-4 max-w-sm mx-auto leading-relaxed ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                    {language === 'ar'
                      ? 'جربي البحث باسم ماركة مثل "The Ordinary" أو "COSRX"، أو اضغطي الزر بالأسفل لإعادة ضبط الفلاتر.'
                      : 'Try searching for brands like The Ordinary or COSRX, or reset your filters to see all available discoveries.'}
                  </p>
                  <button
                    onClick={() => {
                      setSearchQuery('');
                      setFilters({
                        category: 'all',
                        skinType: 'All',
                        brand: 'all',
                        priceRange: 'all',
                        searchQuery: '',
                      });
                    }}
                    className="btn-gold font-arabic text-xs py-2 px-5 inline-flex items-center gap-1.5"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>{language === 'ar' ? 'عرض كل المستحضرات (إعادة ضبط)' : 'Reset Filters & Show All'}</span>
                  </button>
                </div>
              ) : (
                /* Product Cards Grid */
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-4 sm:gap-6">
                  {sortedTopPicks.map((product) => {
                    const tm = tasteMatchMap[product.id];
                    const showReason =
                      tm?.hasPersonalization && (discoveryPath === 'matches' || tm.reasonsEn.length > 0);
                    return (
                      <ProductCard
                        key={product.id}
                        product={product}
                        status={userRanks[product.id] || 'unranked'}
                        onOpenQuickAction={(p, e) => {
                          e.stopPropagation();
                          setQuickActionProduct(p);
                        }}
                        onCardClick={handleOpenProductDetail}
                        onAddToShelf={(p, e) => {
                          e.stopPropagation();
                          setShelfProduct(p);
                        }}
                        isComparing={compareProductIds.includes(product.id)}
                        onToggleCompare={handleToggleCompare}
                        matchScore={showReason ? tm.score : undefined}
                        matchReason={
                          showReason
                            ? language === 'ar'
                              ? tm.reasonsAr[0]
                              : tm.reasonsEn[0]
                            : undefined
                        }
                        language={language}
                        theme={theme}
                      />
                    );
                  })}
                </div>
              )}
            </section>

            {/* 5. Personalized Daily Discovery (Only when user has real personalization or saved items) */}
            {(hasCompletedDna || rankedCount > 0 || wishlistCount > 0) && dailyDiscoveries.length > 0 && (
              <section
                aria-label={isAr ? 'اكتشاف اليوم المناسب لذوقكِ' : 'Daily Beauty Discovery'}
                className={`p-4 sm:p-5 rounded-3xl border ${
                  isDark
                    ? 'bg-[#0F1830] border-slate-800/90 text-[#F5F5F0]'
                    : 'bg-white border-[#E5DFD3] text-[#0A1128] shadow-[0_2px_14px_rgba(10,17,40,0.03)]'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-3.5">
                  <div className="flex items-center gap-2">
                    <Compass className={`w-4 h-4 ${isDark ? 'text-[#D4AF37]' : 'text-[#8C6D1F]'}`} />
                    <h3 className="text-sm sm:text-base font-bold font-arabic">
                      {isAr ? 'اكتشاف اليوم المناسب لذوقكِ' : 'Daily Beauty Discovery'}
                    </h3>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {dailyDiscoveries.map(({ product, match }) => {
                    const isSaved = userRanks[product.id] === 'wishlist';
                    const reasonText = isAr
                      ? match.reasonsAr[0] || `${product.category} من ${product.brand}`
                      : match.reasonsEn[0] || `${product.category} by ${product.brand}`;
                    return (
                      <div
                        key={product.id}
                        onClick={() => handleOpenProductDetail(product)}
                        className={`p-3 rounded-2xl border flex items-center gap-3 cursor-pointer transition-colors ${
                          isDark
                            ? 'bg-[#0A1128]/70 border-slate-800 hover:border-[#D4AF37]/50'
                            : 'bg-[#F6F3ED]/70 border-[#E5DFD3] hover:border-[#8C6D1F]'
                        }`}
                      >
                        <img
                          src={product.imageUrl}
                          alt={product.name}
                          className="w-14 h-14 rounded-xl object-cover shrink-0 border border-slate-700/30"
                          referrerPolicy="no-referrer"
                        />
                        <div className="min-w-0 flex-1">
                          <span
                            className={`text-[10px] font-bold uppercase block truncate ${
                              isDark ? 'text-[#D4AF37]' : 'text-[#8C6D1F]'
                            }`}
                          >
                            {product.brand}
                            {match.hasPersonalization ? ` · ${match.score}%` : ''}
                          </span>
                          <p className="text-xs font-bold truncate font-arabic">
                            {isAr && product.nameAr ? product.nameAr : product.name}
                          </p>
                          <p className={`text-[11px] truncate font-arabic ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                            {reasonText}
                          </p>
                        </div>
                        <div className="flex flex-col gap-1 shrink-0" onClick={(e) => e.stopPropagation()}>
                          <button
                            type="button"
                            onClick={() => handleUpdateRank(product.id, isSaved ? 'unranked' : 'wishlist')}
                            aria-label={isAr ? 'حفظ في قائمة الرغبات' : 'Save discovery'}
                            title={isAr ? 'حفظ' : 'Save'}
                            className={`p-1.5 rounded-lg border cursor-pointer transition-colors ${
                              isSaved
                                ? 'bg-[#D4AF37] text-[#0A1128] border-[#D4AF37]'
                                : isDark
                                ? 'border-slate-700 text-slate-300 hover:border-[#D4AF37]'
                                : 'border-[#D8D0C2] text-slate-700 hover:border-[#8C6D1F]'
                            }`}
                          >
                            {isSaved ? <Check className="w-3.5 h-3.5" /> : <Bookmark className="w-3.5 h-3.5" />}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setDismissedDailyIds(dismissDailyPick(product.id));
                              setTasteDna((prev) => recordInteractionSignal(prev, 'dismiss_daily', product));
                            }}
                            aria-label={isAr ? 'إخفاء اليوم' : 'Dismiss today'}
                            title={isAr ? 'إخفاء اليوم' : 'Dismiss'}
                            className={`p-1.5 rounded-lg border cursor-pointer transition-colors ${
                              isDark
                                ? 'border-slate-800 text-slate-500 hover:text-slate-200'
                                : 'border-[#E5DFD3] text-slate-500 hover:text-[#0A1128]'
                            }`}
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            )}

            {/* 6. Simplified Trending & Catalog Highlights (Below Primary Discovery) */}
            <TrendingNowSection
              products={products}
              userRanks={userRanks}
              onOpenProductDetail={handleOpenProductDetail}
              onToggleWishlist={(p) => {
                const nextStatus = userRanks[p.id] === 'wishlist' ? 'unranked' : 'wishlist';
                handleUpdateRank(p.id, nextStatus);
              }}
              language={language}
              theme={theme}
            />
          </div>
          );
        })()}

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
            libraryMeta={libraryMeta}
            onOpenQuickAction={(p, e) => {
              e.stopPropagation();
              setQuickActionProduct(p);
            }}
            onCardClick={(p) => handleOpenProductDetail(p)}
            onExploreTrends={() => setCurrentTab('home')}
            onStartRanking={() => setCurrentTab('rank')}
            onShareLibrary={() => setIsShareLibraryModalOpen(true)}
            onOpenAddToShelf={(p) => setShelfProduct(p)}
            onShelfUpdated={() => setShelves(zawqStore.getShelves())}
            onToggleCompare={handleToggleCompare}
            comparingProductIds={compareProductIds}
            onOpenCompare={() => setIsCompareModalOpen(true)}
            onUpdateRank={handleUpdateRank}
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

        {/* TAB 6: PROFILE VIEW */}
        {currentTab === 'profile' && (
          <ProfileView
            userProfile={userProfile}
            products={products}
            userRanks={userRanks}
            shelves={shelves}
            ownedProductIds={ownedProductIds}
            onOpenTasteDNA={() => setIsScentDNAOpen(true)}
            onOpenProductDetail={(p) => handleOpenProductDetail(p)}
            onNavigateToTab={(tab) => setCurrentTab(tab)}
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
            onShareLibrary={() => setIsShareLibraryModalOpen(true)}
            onViewPublicLibrary={(u) => handleNavigateToPublicLibrary(u)}
            onOpenForBrands={() => setCurrentTab('for-brands')}
          />
        )}

        {/* TAB 7: DEDICATED AI BEAUTY ADVISOR */}
        {currentTab === 'ai-agent' && (
          <AIAgentScreen
            products={products}
            onBack={() => setCurrentTab('home')}
            language={language}
            theme={theme}
            onUpdateRank={handleUpdateRank}
            onOpenProductDetail={(p) => handleOpenProductDetail(p)}
            onNavigateToLibrary={() => setCurrentTab('library')}
            tasteDna={tasteDna}
            ownedProductIds={ownedProductIds}
            onMarkProductOwned={(productId) => {
              const updated = toggleAlreadyOwned(productId, true);
              setLibraryMeta(updated);
              const prod = products.find((item) => item.id === productId);
              if (prod) {
                setTasteDna((prev) => recordInteractionSignal(prev, 'owned', prod));
              }
            }}
          />
        )}

        {/* TAB 8: COMMUNITY SOCIAL FEED & BEAUTY CLUBS */}
        {currentTab === 'community' && (
          <CommunityFeed
            products={products}
            userRanks={userRanks}
            tasteDna={tasteDna}
            onOpenEducation={() => {
              setEducationFocusProduct(null);
              setIsEducationOpen(true);
            }}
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
            onToggleCompare={handleToggleCompare}
            comparingProductIds={compareProductIds}
            language={language}
            theme={theme}
          />
        )}
          </>
        )}
      </main>

      {/* QUICK ACTION MENU MODAL */}
      <QuickActionModal
        isOpen={Boolean(quickActionProduct)}
        product={quickActionProduct}
        currentStatus={quickActionProduct ? userRanks[quickActionProduct.id] || 'unranked' : 'unranked'}
        isOwned={quickActionProduct ? ownedProductIds.includes(quickActionProduct.id) : false}
        onClose={() => setQuickActionProduct(null)}
        onSelectStatus={handleUpdateRank}
        onToggleOwned={handleToggleOwned}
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
        onToggleWishlist={(pId) => {
          const newStatus = userRanks[pId] === 'wishlist' ? 'unranked' : 'wishlist';
          handleUpdateRank(pId, newStatus);
        }}
        onUpdateRank={handleUpdateRank}
        allProducts={products}
        onSelectProduct={handleOpenProductDetail}
        tasteDna={tasteDna}
        ownedProductIds={ownedProductIds}
        productMeta={detailProduct ? libraryMeta[detailProduct.id] : undefined}
        onToggleOwned={handleToggleOwned}
        onSaveNote={handleSaveNote}
        onAddLog={handleAddLog}
        onDeleteLog={handleDeleteLog}
        onOpenEducation={(p) => {
          setEducationFocusProduct(p);
          setIsEducationOpen(true);
          trackEvent('education_viewed', p.category);
        }}
        language={language}
        theme={theme}
      />

      {/* BEAUTY SCIENCE EDUCATION MODAL */}
      <BeautyEducationModal
        isOpen={isEducationOpen}
        onClose={() => setIsEducationOpen(false)}
        allProducts={products}
        onSelectProduct={handleOpenProductDetail}
        focusProduct={educationFocusProduct}
        initialTopic={educationFocusProduct?.category === 'Fragrance' ? 'fragrance' : 'ingredients'}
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

      {/* SCENT & SKIN DNA PROFILE MODAL (Unified 5-Screen Journey) */}
      <ScentSkinDNAProfileModal
        isOpen={isScentDNAOpen}
        onClose={() => setIsScentDNAOpen(false)}
        products={products}
        userRanks={userRanks}
        tasteDna={tasteDna}
        onEditTasteDNA={() => setIsTasteOnboardingOpen(true)}
        onAutoSaveProfile={(updated) => {
          const saved = saveTasteDNA(updated);
          setTasteDna(saved);
        }}
        onSaveProfile={(updated) => {
          const saved = saveTasteDNA(updated);
          setTasteDna(saved);
          trackEvent('taste_dna_completed');
          setToast({
            message: language === 'ar' ? 'تم تحديث بصمة جمالكِ' : 'Beauty DNA updated',
            submessage: language === 'ar'
              ? 'ستنعكس التفضيلات فوراً على ترشيحات الصفحة الرئيسية'
              : 'Your discovery paths now reflect your preferences',
          });
        }}
        onExploreMatches={(path) => {
          setIsScentDNAOpen(false);
          setCurrentTab('home');
          setDiscoveryPath(path);
          window.setTimeout(() => {
            const el = document.getElementById('top-picks-container');
            if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }, 100);
        }}
        onResetTasteDNA={() => {
          setTasteDna(resetTasteDNA());
          setDismissedDailyIds([]);
          setToast({
            message: language === 'ar' ? 'تمت إعادة ضبط بصمة الذوق' : 'Taste DNA reset',
          });
        }}
        language={language}
        theme={theme}
      />

      {/* PROGRESSIVE TASTE DNA ONBOARDING / EDITOR MODAL (Unified 5-Screen Journey) */}
      <TasteDNAOnboardingModal
        isOpen={isTasteOnboardingOpen}
        onClose={() => setIsTasteOnboardingOpen(false)}
        initialProfile={tasteDna}
        userRanks={userRanks}
        onAutoSaveProfile={(updated) => {
          const saved = saveTasteDNA(updated);
          setTasteDna(saved);
        }}
        onSkipProfile={(updated) => {
          const saved = saveTasteDNA(updated);
          setTasteDna(saved);
        }}
        onSaveProfile={(updated) => {
          const saved = saveTasteDNA(updated);
          setTasteDna(saved);
          trackEvent('taste_dna_completed');
          setToast({
            message: language === 'ar' ? 'تم تحديث بصمة ذوقكِ' : 'Taste DNA updated',
            submessage: language === 'ar'
              ? 'ستنعكس التفضيلات فوراً على ترشيحات الصفحة الرئيسية'
              : 'Your discovery paths now reflect your preferences',
          });
        }}
        onResetTasteDNA={() => {
          setTasteDna(resetTasteDNA());
          setDismissedDailyIds([]);
          setToast({
            message: language === 'ar' ? 'تمت إعادة ضبط بصمة الذوق' : 'Taste DNA reset',
          });
        }}
        onExploreMatches={(path) => {
          setIsTasteOnboardingOpen(false);
          setCurrentTab('home');
          setDiscoveryPath(path);
          window.setTimeout(() => {
            const el = document.getElementById('top-picks-container');
            if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
          }, 100);
        }}
        products={products}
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

      {/* SHARE PERSONAL LIBRARY MODAL (Branded short URL & Privacy Controls) */}
      <ShareLibraryModal
        isOpen={isShareLibraryModalOpen}
        onClose={() => setIsShareLibraryModalOpen(false)}
        userProfile={userProfile}
        userRanks={userRanks}
        shelves={shelves}
        onUpdateProfilePrivacy={handleUpdateProfilePrivacy}
        onViewPublicLibrary={(username) => {
          setIsShareLibraryModalOpen(false);
          handleNavigateToPublicLibrary(username);
        }}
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
      {currentTab !== 'rank' && (
        <CompareFloatingBar
          selectedProducts={selectedCompareProducts}
          onOpenCompare={() => {
            setIsCompareModalOpen(true);
            trackEvent('compare_used');
          }}
          onClear={handleClearCompare}
          onRemoveProduct={handleRemoveFromCompare}
          language={language}
        />
      )}

      {/* COMPARE MODAL (2-3 Products Smart Side-by-side comparison) */}
      <CompareModal
        isOpen={isCompareModalOpen}
        onClose={() => setIsCompareModalOpen(false)}
        selectedProducts={selectedCompareProducts}
        allProducts={products}
        onSelectProductAt={(index, p) => {
          setCompareProductIds((prev) => {
            const base =
              prev.length >= 2
                ? [...prev]
                : [
                    selectedCompareProducts[0]?.id || products[0]?.id || '',
                    selectedCompareProducts[1]?.id || products[1]?.id || '',
                  ].filter(Boolean);
            base[index] = p.id;
            return Array.from(new Set(base)).slice(0, 3);
          });
        }}
        onAddProduct={(p) => {
          setCompareProductIds((prev) => {
            const base =
              prev.length >= 2
                ? [...prev]
                : [
                    selectedCompareProducts[0]?.id || products[0]?.id || '',
                    selectedCompareProducts[1]?.id || products[1]?.id || '',
                  ].filter(Boolean);
            return Array.from(new Set([...base, p.id])).slice(0, 3);
          });
        }}
        onRemoveProductAt={(index) => {
          setCompareProductIds((prev) => prev.filter((_, idx) => idx !== index));
        }}
        onToggleWishlist={(pId) => {
          const current = userRanks[pId];
          handleUpdateRank(pId, current === 'wishlist' ? 'unranked' : 'wishlist');
        }}
        userRanks={userRanks}
        language={language}
        theme={theme}
      />

      {/* Clean Bilingual Footer with For Brands & Admin Console Links */}
      <footer
        className={`py-6 px-4 text-center text-xs font-arabic border-t mt-10 mb-16 md:mb-0 ${
          isDark
            ? 'border-slate-800/70 text-slate-400'
            : 'border-[#E5DFD3] text-slate-600'
        }`}
      >
        <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3">
          <span>
            {language === 'ar'
              ? '© 2026 ذوق (Zawq) · القاهرة، مصر. جميع الحقوق محفوظة.'
              : '© 2026 Zawq (ذوق) · Cairo, Egypt. All rights reserved.'}
          </span>
          <div className="flex flex-wrap items-center justify-center gap-4">
            <button
              type="button"
              onClick={() => {
                setCurrentTab('ai-agent');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className={`hover:underline cursor-pointer transition-colors ${
                isDark ? 'hover:text-[#D4AF37]' : 'hover:text-[#8C6D1F]'
              }`}
            >
              {language === 'ar' ? 'مستشارة ذوق' : 'Beauty Advisor'}
            </button>
            <button
              type="button"
              onClick={() => {
                setCurrentTab('for-brands');
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              className={`hover:underline cursor-pointer transition-colors ${
                isDark ? 'hover:text-[#D4AF37]' : 'hover:text-[#8C6D1F]'
              }`}
            >
              {language === 'ar' ? 'تعاون العلامات (For Brands)' : 'For Brands'}
            </button>
            <button
              type="button"
              onClick={() => {
                setIsAdminRoute(true);
                window.history.pushState(null, '', '/admin');
              }}
              className={`hover:underline cursor-pointer transition-colors ${
                isDark ? 'hover:text-[#D4AF37]' : 'hover:text-[#8C6D1F]'
              }`}
              title={language === 'ar' ? 'لوحة تحكم الإدارة' : 'Admin Console (/admin)'}
            >
              {language === 'ar' ? 'لوحة الإدارة' : 'Admin Console'}
            </button>
          </div>
        </div>
      </footer>

      {/* MOBILE BOTTOM NAVIGATION */}
      <MobileBottomNav
        currentTab={currentTab}
        onTabChange={setCurrentTab}
        onOpenNotifications={() => setIsNotificationsOpen(true)}
        isNotificationsOpen={isNotificationsOpen}
        unreadNotificationsCount={unreadNotificationsCount}
        language={language}
        theme={theme}
      />
    </div>
  );
}
