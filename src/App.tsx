import React, { useState, useEffect, useLayoutEffect, useRef } from 'react';
import { Sparkles, ArrowRight, ArrowLeft, Dna, Share2, ArrowUpDown, Search, RotateCcw, X } from 'lucide-react';
import confetti from 'canvas-confetti';
import { Product, ProductStatus, FilterState, CartItemRecord, PublicProductInventorySummary } from './types';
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
import {
  fetchProductsFromFirestore,
  subscribeToProductsFromFirestore,
  upsertUserLibraryItemInFirestore,
  deleteUserLibraryItemFromFirestore,
  subscribeToUserLibraryFromFirestore,
} from './services/firebase';
import {
  LibrarySyncStatus,
  flushLibrarySyncQueueWithDeps,
  loadPendingLibraryQueue,
  mergeCloudAndLocalLibrary,
  recordLocalRankMutation,
  savePendingLibraryQueue,
} from './services/librarySyncService';
import {
  GuestMigrationSummary,
  inspectGuestDataForMigration,
  migrateGuestDataToAccount,
} from './services/guestMigrationService';
import {
  canAutoPublishSharedLibrary,
  normalizeUsername,
  publishSharedLibrary,
  updateLibraryPrivacy,
} from './services/sharedLibraryService';
import { useAuth } from './contexts/AuthContext';
import { verifyFirebaseAdminAccess } from './services/adminAuthService';
import { CommunityFeed } from './components/CommunityFeed';
import { CompareModal } from './components/CompareModal';
import { CompareFloatingBar } from './components/CompareFloatingBar';
import { CartFloatingBar } from './components/CartFloatingBar';
import { CartCheckoutDrawer } from './components/CartCheckoutDrawer';
import {
  addItemToCart,
  clearCodCart,
  loadCodCart,
  lookupInventorySummaryForProduct,
  removeCartItem,
  resolveCodCartItems,
  saveCodCart,
  setCartItemQuantity,
} from './services/cartService';
import { fetchPublicInventoryAvailability } from './services/inventoryApiService';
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
  getProductMeta,
  getOwnedProductIds,
  toggleAlreadyOwned,
  setPersonalNote,
  addExperienceLog,
  deleteExperienceLog,
} from './services/libraryMetadataService';
import {
  areEquivalentProductIds,
  deduplicateCatalogProducts,
  findProductByIdOrAlias,
  findRankByIdOrAlias,
  getEquivalentProductIds,
  isProductIdInListOrAlias,
  normalizeLastViewedProductId,
  normalizeUserRanks,
  resolveCanonicalProductId,
  resolveProductsUniqueByIds,
} from './services/productIdentity';
import { BeautyEducationModal } from './components/BeautyEducationModal';
import {
  trackEvent,
  saveLastViewedProductId,
  loadLastViewedProductId,
} from './services/analyticsService';
import {
  StorageScope,
  USER_SCOPED_KEYS,
  readScopedJson,
  readScopedString,
  resolveUserScope,
  setActiveStorageScope,
  writeScopedJson,
} from './services/userStorage';
import {
  ShelfMutationEvent,
  addShelfItemInFirestore,
  deleteUserShelfInFirestore,
  fetchUserShelvesFromFirestore,
  mergeCloudAndLocalShelves,
  removeShelfItemInFirestore,
  syncAllShelvesToFirestore,
  updateUserShelfInFirestore,
  upsertUserShelfInFirestore,
} from './services/shelvesSyncService';
import {
  fetchUserLibraryMetaFromFirestore,
  mergeCloudAndLocalLibraryMeta,
  syncAllLibraryMetaToFirestore,
  syncExperienceLogAddToFirestore,
  syncExperienceLogDeleteToFirestore,
  syncLibraryMetaToFirestore,
} from './services/libraryMetaSyncService';
import {
  fetchDailyDismissalsFromFirestore,
  fetchTasteDnaFromFirestore,
  hasTastePersonalizationSignals,
  mergeCloudAndLocalTasteDna,
  resetTasteDnaInFirestore,
  syncDailyDismissalToFirestore,
  syncTasteDnaToFirestore,
} from './services/tasteDnaSyncService';
import {
  LegacyMigrationReport,
  dismissLegacyReviewForUser,
  inspectLegacyMigrationForUser,
  migrateLegacyDataWithReview,
  preserveLegacyDataSafely,
} from './services/legacyMigrationService';
import { Bookmark, Check, Compass, Users, Award, MessageCircle } from 'lucide-react';
import { INITIAL_FEED_POSTS } from './services/feedService';
import { sanitizeImageUrl } from './services/catalogSanitizer';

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
  const [isAdminAuthenticated, setIsAdminAuthenticated] = useState(false);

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

  // Authenticated User Profile from Firebase Auth + users/{uid}
  const {
    firebaseUser,
    firestoreProfile,
    authLoading,
    isEmailVerified,
    profileSyncedToFirestore,
    pendingDeletionState,
    retryProfileSync,
    userProfile,
    isAuthenticated,
    updateProfileSettings,
    completePendingAccountDeletion,
    logout,
  } = useAuth();
  const [pendingDeletePassword, setPendingDeletePassword] = useState('');
  const [pendingDeleteBusy, setPendingDeleteBusy] = useState(false);
  const [pendingDeleteError, setPendingDeleteError] = useState<string | null>(null);
  const activeUid = firebaseUser?.uid ?? null;
  const activeScope: StorageScope = resolveUserScope(activeUid);
  const activeScopeRef = useRef<StorageScope>(activeScope);
  activeScopeRef.current = activeScope;
  const profileSyncedRef = useRef<boolean>(profileSyncedToFirestore);
  profileSyncedRef.current = profileSyncedToFirestore;

  const loadUserRanksForScope = (scope: StorageScope): Record<string, ProductStatus> => {
    const parsed = readScopedJson<Record<string, ProductStatus> | null>(
      scope,
      USER_SCOPED_KEYS.USER_RANKS,
      null
    );
    return parsed && typeof parsed === 'object' && !Array.isArray(parsed)
      ? normalizeUserRanks(parsed)
      : {};
  };

  interface ScopedValue<T> {
    scope: StorageScope;
    data: T;
  }

  // Track explicit local mutations so background sharing only runs after verified owner changes
  const libraryDirtyScopeRef = useRef<StorageScope | null>(null);

  // Toast
  const [toast, setToast] = useState<{ message: string; submessage?: string } | null>(null);

  // Data & Ranks from central reactive store & Firestore with UID-scoped persistence
  const [products, setProducts] = useState<Product[]>(() => zawqStore.getProducts());
  const [shelvesState, setShelvesState] = useState<ScopedValue<CustomShelf[]>>(() => {
    zawqStore.setScope(activeScope);
    return { scope: activeScope, data: zawqStore.getShelves() };
  });
  const shelves = shelvesState.scope === activeScope ? shelvesState.data : [];
  const [shelfProduct, setShelfProduct] = useState<Product | null>(null);
  const [ranksState, setRanksState] = useState<ScopedValue<Record<string, ProductStatus>>>(() => ({
    scope: activeScope,
    data: loadUserRanksForScope(activeScope),
  }));
  const userRanks =
    ranksState.scope === activeScope ? ranksState.data : loadUserRanksForScope(activeScope);

  const [isSyncingFromFirestore, setIsSyncingFromFirestore] = useState(true);
  const [isLibrarySyncing, setIsLibrarySyncing] = useState(false);
  const [librarySyncStatus, setLibrarySyncStatus] = useState<LibrarySyncStatus>('idle');
  const [pendingSyncCount, setPendingSyncCount] = useState<number>(() =>
    Object.keys(loadPendingLibraryQueue(activeScope)).length
  );
  const [guestMigrationSummary, setGuestMigrationSummary] = useState<GuestMigrationSummary | null>(
    null
  );
  const [isGuestMigrationBusy, setIsGuestMigrationBusy] = useState(false);

  // Compare Feature States & Handlers
  const [compareProductIds, setCompareProductIds] = useState<string[]>([]);
  const [isCompareModalOpen, setIsCompareModalOpen] = useState(false);

  // Full-Size COD Shopping Cart (persistent per active scope, never treated as a confirmed order)
  const [codCartState, setCodCartState] = useState<ScopedValue<CartItemRecord[]>>(() => ({
    scope: activeScope,
    data: loadCodCart(activeScope),
  }));
  const codCartItems =
    codCartState.scope === activeScope ? codCartState.data : loadCodCart(activeScope);
  const [isCartDrawerOpen, setIsCartDrawerOpen] = useState(false);
  const [publicInventoryMap, setPublicInventoryMap] = useState<
    Record<string, PublicProductInventorySummary>
  >({});
  const [inventoryAvailabilityLoaded, setInventoryAvailabilityLoaded] = useState(false);

  const refreshPublicInventoryAvailability = React.useCallback(async () => {
    const res = await fetchPublicInventoryAvailability();
    if (!res.ok) {
      return;
    }
    const nextMap: Record<string, PublicProductInventorySummary> = {};
    for (const summary of res.availability) {
      nextMap[summary.productId] = summary;
      nextMap[resolveCanonicalProductId(summary.productId)] = summary;
    }
    setPublicInventoryMap(nextMap);
    setInventoryAvailabilityLoaded(true);
  }, []);

  useEffect(() => {
    void refreshPublicInventoryAvailability();
  }, [refreshPublicInventoryAvailability]);

  const codCartSummary = React.useMemo(
    () =>
      resolveCodCartItems(codCartItems, products, {
        availabilityByProduct: publicInventoryMap,
        availabilityLoaded: inventoryAvailabilityLoaded,
      }),
    [codCartItems, products, publicInventoryMap, inventoryAvailabilityLoaded]
  );

  const handleAddToCodCart = (product: Product) => {
    const targetScope = activeScope;
    const base = codCartState.scope === targetScope ? codCartState.data : loadCodCart(targetScope);
    const verifiedAvailability = lookupInventorySummaryForProduct(
      publicInventoryMap,
      product.id
    );
    const res = addItemToCart(base, product, 1, {
      verifiedAvailability,
      requireVerifiedBatchStock: inventoryAvailabilityLoaded,
    });
    if (!res.added) {
      setToast({
        message: language === 'ar' ? res.reasonAr || 'تعذر الإضافة للحقيبة' : res.reasonEn || 'Cannot add to bag',
      });
      return;
    }
    const saved = saveCodCart(res.items, targetScope);
    setCodCartState({ scope: targetScope, data: saved });
    setToast({
      message:
        language === 'ar'
          ? 'تمت إضافة العبوة الكاملة للحقيبة'
          : 'Added full-size item to COD bag',
      submessage:
        language === 'ar'
          ? `${product.nameAr || product.name} · الدفع عند الاستلام`
          : `${product.name} · Cash on Delivery`,
    });
  };

  const handleUpdateCodCartQuantity = (productId: string, quantity: number) => {
    const targetScope = activeScope;
    const base = codCartState.scope === targetScope ? codCartState.data : loadCodCart(targetScope);
    const avail = lookupInventorySummaryForProduct(publicInventoryMap, productId);
    const maxUnits =
      inventoryAvailabilityLoaded && avail?.hasVerifiedStock ? avail.availableUnits : null;
    const next = setCartItemQuantity(base, productId, quantity, maxUnits);
    const saved = saveCodCart(next, targetScope);
    setCodCartState({ scope: targetScope, data: saved });
  };

  const handleRemoveCodCartItem = (productId: string) => {
    const targetScope = activeScope;
    const base = codCartState.scope === targetScope ? codCartState.data : loadCodCart(targetScope);
    const next = removeCartItem(base, productId);
    const saved = saveCodCart(next, targetScope);
    setCodCartState({ scope: targetScope, data: saved });
  };

  const handleClearCodCart = () => {
    const targetScope = activeScope;
    clearCodCart(targetScope);
    setCodCartState({ scope: targetScope, data: [] });
  };

  const handleToggleCompare = (product: Product, e?: React.MouseEvent) => {
    if (e) e.stopPropagation();
    const canonicalId = resolveCanonicalProductId(product.id);
    setCompareProductIds((prev) => {
      if (prev.some((id) => areEquivalentProductIds(id, canonicalId))) {
        return prev.filter((id) => !areEquivalentProductIds(id, canonicalId));
      }
      if (prev.length >= 3) {
        setToast({
          message: language === 'ar' ? 'تم تحديث منتجات المقارنة (3/3)' : 'Comparison updated (3/3)',
          submessage: `${product.name} replaced the 3rd item`,
        });
        return [prev[0], prev[1], canonicalId];
      }
      const next = [...prev, canonicalId];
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
    setCompareProductIds((prev) => prev.filter((id) => !areEquivalentProductIds(id, productId)));
  };

  const handleClearCompare = () => {
    setCompareProductIds([]);
  };

  const selectedCompareProducts = React.useMemo(
    () => resolveProductsUniqueByIds(products, compareProductIds),
    [products, compareProductIds]
  );

  useEffect(() => {
    // 1. Reactive store listener for local changes
    const unsubStore = zawqStore.subscribe(() => {
      const storeScope = zawqStore.getScope();
      setProducts(zawqStore.getProducts());
      setShelvesState({ scope: storeScope, data: zawqStore.getShelves() });
    });

    let settled = false;
    const offlineFallbackTimer = setTimeout(() => {
      if (!settled) {
        setIsSyncingFromFirestore(false);
      }
    }, 4000);

    // 2. Real-time Firestore 'products' listener
    const unsubFirestore = subscribeToProductsFromFirestore(
      (firestoreProducts) => {
        settled = true;
        clearTimeout(offlineFallbackTimer);
        setIsSyncingFromFirestore(false);
        if (firestoreProducts && firestoreProducts.length > 0) {
          zawqStore.syncProducts(firestoreProducts);
          setProducts(zawqStore.getProducts());
        }
      },
      (error) => {
        settled = true;
        clearTimeout(offlineFallbackTimer);
        console.warn('Firestore real-time subscription note:', error);
        setIsSyncingFromFirestore(false);
      }
    );

    return () => {
      clearTimeout(offlineFallbackTimer);
      unsubStore();
      unsubFirestore();
    };
  }, []);

  useEffect(() => {
    try {
      sessionStorage.removeItem('zawq_admin_auth');
    } catch {}

    let active = true;
    async function syncAdminStatus() {
      if (!firebaseUser || !isEmailVerified) {
        if (active) setIsAdminAuthenticated(false);
        return;
      }
      const res = await verifyFirebaseAdminAccess(firebaseUser);
      if (active) {
        setIsAdminAuthenticated(res.isAdmin);
      }
    }
    syncAdminStatus();
    return () => {
      active = false;
    };
  }, [firebaseUser, isEmailVerified]);

  const [isShareLibraryModalOpen, setIsShareLibraryModalOpen] = useState(false);

  const handleUpdateProfilePrivacy = async (
    isPublic: boolean,
    options: { shareWishlist: boolean; shareShelves: boolean }
  ): Promise<{ ok: boolean; error?: string }> => {
    if (!isAuthenticated || !firebaseUser?.uid) {
      setIsAuthModalOpen(true);
      return {
        ok: false,
        error:
          language === 'ar'
            ? 'يرجى تسجيل الدخول أولاً.'
            : 'Please sign in first.',
      };
    }

    if (isPublic && !isEmailVerified) {
      return {
        ok: false,
        error:
          language === 'ar'
            ? 'يرجى تفعيل بريدكِ الإلكتروني أولاً قبل نشر مكتبتكِ بشكل عام.'
            : 'Please verify your email address before publishing your library.',
      };
    }

    const cleanHandle = normalizeUsername(userProfile.username || '');
    if (isPublic && !cleanHandle) {
      return {
        ok: false,
        error:
          language === 'ar'
            ? 'يرجى اختيار اسم مستخدم للرابط أولاً.'
            : 'Please set a valid library handle first.',
      };
    }

    if (cleanHandle) {
      let publishResult = isPublic
        ? await publishSharedLibrary({
            ownerUid: firebaseUser.uid,
            username: cleanHandle,
            displayName: userProfile.name,
            bio: userProfile.bio || '',
            avatarUrl: userProfile.avatarUrl || '',
            isPublic: true,
            shareWishlist: options.shareWishlist,
            shareShelves: options.shareShelves,
            ranks: userRanks,
            shelves,
            updatedAt: new Date().toISOString(),
            ecoPoints: userProfile.points,
          })
        : await updateLibraryPrivacy(cleanHandle, false, options);

      // If switching to private on a handle not yet created in /shared_libraries, create/update profile cleanly
      if (!isPublic && !publishResult.ok && publishResult.errorCode === 'not_published' && isEmailVerified) {
        publishResult = await publishSharedLibrary({
          ownerUid: firebaseUser.uid,
          username: cleanHandle,
          displayName: userProfile.name,
          bio: userProfile.bio || '',
          avatarUrl: userProfile.avatarUrl || '',
          isPublic: false,
          shareWishlist: options.shareWishlist,
          shareShelves: options.shareShelves,
          ranks: userRanks,
          shelves,
          updatedAt: new Date().toISOString(),
          ecoPoints: userProfile.points,
        });
      }

      if (!publishResult.ok && (isPublic || publishResult.errorCode !== 'not_published')) {
        return { ok: false, error: publishResult.error };
      }
    }

    const profileRes = await updateProfileSettings({
      isLibraryPublic: isPublic,
      shareWishlist: options.shareWishlist,
      shareShelves: options.shareShelves,
    });
    if (!profileRes.ok) {
      return { ok: false, error: profileRes.error };
    }

    return { ok: true };
  };

  // Sync ONLY when authenticated, email-verified, owner-matched, explicitly public,
  // and user made verified mutations in the current UID scope.
  useEffect(() => {
    const eligible = canAutoPublishSharedLibrary({
      authLoading,
      isAuthenticated,
      isEmailVerified,
      currentUid: firebaseUser?.uid ?? null,
      profileOwnerUid: firestoreProfile?.uid,
      isLibraryPublic: firestoreProfile?.isLibraryPublic === true,
      username: firestoreProfile?.username,
      activeScope,
      stateScope: ranksState.scope,
      dirtyScope: libraryDirtyScopeRef.current,
    });

    if (!eligible || !firebaseUser?.uid || !firestoreProfile?.username) {
      return;
    }

    let cancelled = false;
    const targetUsername = firestoreProfile.username;
    const ownerUid = firebaseUser.uid;
    const snapshotRanks = ranksState.data;
    const snapshotShelves = shelvesState.scope === activeScope ? shelvesState.data : [];

    publishSharedLibrary({
      ownerUid,
      username: targetUsername,
      displayName: userProfile.name,
      bio: userProfile.bio || '',
      avatarUrl: userProfile.avatarUrl || '',
      isPublic: true,
      shareWishlist: firestoreProfile.shareWishlist === true,
      shareShelves: firestoreProfile.shareShelves === true,
      ranks: snapshotRanks,
      shelves: snapshotShelves,
      updatedAt: new Date().toISOString(),
      ecoPoints: userProfile.points,
    })
      .then((res) => {
        if (!cancelled && !res.ok) {
          console.warn('Background shared library sync rejected:', res.errorCode);
        }
      })
      .catch((err) => {
        if (!cancelled) console.warn('Background sync shared library:', err);
      });

    return () => {
      cancelled = true;
    };
  }, [
    authLoading,
    isAuthenticated,
    isEmailVerified,
    firebaseUser?.uid,
    firestoreProfile?.uid,
    firestoreProfile?.username,
    firestoreProfile?.isLibraryPublic,
    firestoreProfile?.shareWishlist,
    firestoreProfile?.shareShelves,
    activeScope,
    ranksState,
    shelvesState,
    userProfile.name,
    userProfile.bio,
    userProfile.avatarUrl,
    userProfile.points,
  ]);

  // Modals state
  const [quickActionProduct, setQuickActionProduct] = useState<Product | null>(null);
  const [detailProduct, setDetailProduct] = useState<Product | null>(null);
  const [isSourcesModalOpen, setIsSourcesModalOpen] = useState(false);
  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const [isScentDNAOpen, setIsScentDNAOpen] = useState(false);

  // Zawq Taste DNA & Discovery Paths (UID-scoped)
  const [tasteDnaState, setTasteDnaState] = useState<ScopedValue<TasteDNAProfile>>(() => ({
    scope: activeScope,
    data: loadTasteDNA(activeScope),
  }));
  const tasteDna =
    tasteDnaState.scope === activeScope ? tasteDnaState.data : loadTasteDNA(activeScope);
  const tasteDnaRef = useRef<ScopedValue<TasteDNAProfile>>(tasteDnaState);
  tasteDnaRef.current = tasteDnaState;

  const [isTasteOnboardingOpen, setIsTasteOnboardingOpen] = useState(false);
  const [isEducationOpen, setIsEducationOpen] = useState(false);
  const [educationFocusProduct, setEducationFocusProduct] = useState<Product | null>(null);
  const [dismissedDailyState, setDismissedDailyState] = useState<ScopedValue<string[]>>(() => ({
    scope: activeScope,
    data: loadDismissedDailyIds(activeScope),
  }));
  const dismissedDailyIds =
    dismissedDailyState.scope === activeScope
      ? dismissedDailyState.data
      : loadDismissedDailyIds(activeScope);

  const [discoveryPath, setDiscoveryPath] = useState<
    'all' | 'trending' | 'matches' | 'budget' | 'new' | 'similar' | 'compare'
  >('all');

  // Private Library Metadata (notes, experience logs, alreadyOwned) — UID-scoped
  const [libraryMetaState, setLibraryMetaState] = useState<ScopedValue<LibraryMetadataMap>>(() => ({
    scope: activeScope,
    data: loadAllLibraryMeta(activeScope),
  }));
  const libraryMeta =
    libraryMetaState.scope === activeScope ? libraryMetaState.data : loadAllLibraryMeta(activeScope);
  const ownedProductIds = React.useMemo(() => getOwnedProductIds(libraryMeta), [libraryMeta]);

  // Social Notification Unread Count
  const [unreadNotificationsCount, setUnreadNotificationsCount] = useState<number>(3);
  const [lastViewedProductId, setLastViewedProductId] = useState<string | null>(() =>
    normalizeLastViewedProductId(loadLastViewedProductId(activeScope))
  );

  // Non-destructive legacy unscoped data preservation & optional review
  const [legacyMigrationReport, setLegacyMigrationReport] = useState<LegacyMigrationReport | null>(
    null
  );

  useEffect(() => {
    preserveLegacyDataSafely();
    trackEvent('session_visit', undefined, activeScopeRef.current);
  }, []);

  useLayoutEffect(() => {
    setActiveStorageScope(activeScope);
    zawqStore.setScope(activeScope);
  }, [activeScope]);

  // Isolate and reset in-memory personal states cleanly on every logout / account switch
  useEffect(() => {
    setActiveStorageScope(activeScope);
    zawqStore.setScope(activeScope);
    libraryDirtyScopeRef.current = null;

    setRanksState({ scope: activeScope, data: loadUserRanksForScope(activeScope) });
    const resetDna = loadTasteDNA(activeScope);
    tasteDnaRef.current = { scope: activeScope, data: resetDna };
    setTasteDnaState({ scope: activeScope, data: resetDna });
    setDismissedDailyState({ scope: activeScope, data: loadDismissedDailyIds(activeScope) });
    setLibraryMetaState({ scope: activeScope, data: loadAllLibraryMeta(activeScope) });
    setShelvesState({ scope: activeScope, data: zawqStore.getShelves() });
    setCodCartState({ scope: activeScope, data: loadCodCart(activeScope) });
    setLastViewedProductId(normalizeLastViewedProductId(loadLastViewedProductId(activeScope)));

    setCompareProductIds([]);
    setIsCompareModalOpen(false);
    setIsCartDrawerOpen(false);
    setQuickActionProduct(null);
    setDetailProduct(null);
    setShelfProduct(null);
    setIsShareLibraryModalOpen(false);
    setIsShareModalOpen(false);
    setIsScentDNAOpen(false);
    setIsTasteOnboardingOpen(false);
    setDiscoveryPath('all');
  }, [activeScope]);

  const flushPendingLibraryForUid = React.useCallback(
    async (targetUid: string) => {
      const targetScope = resolveUserScope(targetUid);
      if (activeScopeRef.current !== targetScope) {
        return { status: 'idle' as LibrarySyncStatus, flushedCount: 0, remainingCount: 0 };
      }
      setIsLibrarySyncing(true);
      setLibrarySyncStatus('syncing');
      const res = await flushLibrarySyncQueueWithDeps(targetUid, {
        upsertItem: upsertUserLibraryItemInFirestore,
        deleteItem: (uidParam, productIdParam) =>
          deleteUserLibraryItemFromFirestore(productIdParam, uidParam),
        ensureProfileReady: async () => {
          if (profileSyncedRef.current) return true;
          return retryProfileSync();
        },
        isOnline: () => (typeof navigator === 'undefined' ? true : navigator.onLine !== false),
      });
      if (activeScopeRef.current === targetScope) {
        setIsLibrarySyncing(false);
        setLibrarySyncStatus(res.status);
        setPendingSyncCount(res.remainingCount);
      }
      return res;
    },
    [retryProfileSync]
  );

  // Hydrate & listen to UID-scoped Firestore personal library (`users/{uid}/library`)
  useEffect(() => {
    if (authLoading || !activeUid) {
      setIsLibrarySyncing(false);
      setLibrarySyncStatus('idle');
      setPendingSyncCount(0);
      return;
    }

    let cancelled = false;
    const targetUid = activeUid;
    const targetScope = resolveUserScope(targetUid);
    setIsLibrarySyncing(true);
    setLibrarySyncStatus('syncing');
    setPendingSyncCount(Object.keys(loadPendingLibraryQueue(targetScope)).length);

    const unsubscribe = subscribeToUserLibraryFromFirestore(
      targetUid,
      (cloudItems) => {
        if (cancelled || activeScopeRef.current !== targetScope) return;
        const merged = mergeCloudAndLocalLibrary({
          scope: targetScope,
          cloudItems,
        });
        setRanksState({ scope: targetScope, data: merged.mergedRanks });
        const queueCount = Object.keys(merged.queue).length;
        setPendingSyncCount(queueCount);
        setIsLibrarySyncing(false);
        if (queueCount > 0) {
          flushPendingLibraryForUid(targetUid).catch((err) =>
            console.warn('Library queue flush note:', err)
          );
        } else {
          setLibrarySyncStatus('synced');
        }
      },
      (_err, code) => {
        if (cancelled || activeScopeRef.current !== targetScope) return;
        setIsLibrarySyncing(false);
        setLibrarySyncStatus(code === 'unavailable' ? 'offline_queued' : 'error');
      }
    );

    return () => {
      cancelled = true;
      unsubscribe();
    };
  }, [authLoading, activeUid, flushPendingLibraryForUid]);

  // Retry queued Firestore writes automatically once profile doc is verified or network comes back online
  useEffect(() => {
    if (authLoading || !activeUid) return;
    const targetUid = activeUid;
    const targetScope = resolveUserScope(targetUid);

    const tryFlush = () => {
      if (activeScopeRef.current !== targetScope) return;
      const pending = Object.keys(loadPendingLibraryQueue(targetScope)).length;
      if (pending > 0) {
        flushPendingLibraryForUid(targetUid).catch((err) =>
          console.warn('Reconnect library flush note:', err)
        );
      }
    };

    if (profileSyncedToFirestore) {
      tryFlush();
    }

    window.addEventListener('online', tryFlush);
    return () => window.removeEventListener('online', tryFlush);
  }, [authLoading, activeUid, profileSyncedToFirestore, flushPendingLibraryForUid]);

  // Hydrate personal shelves, library metadata, Taste DNA, and daily dismissals from Firestore once profile is ready
  useEffect(() => {
    if (authLoading || !activeUid || !profileSyncedToFirestore) {
      return;
    }

    let cancelled = false;
    const targetUid = activeUid;
    const targetScope = resolveUserScope(targetUid);

    async function hydratePersonalWorkspace() {
      const [shelvesRes, metaRes, dnaRes, dailyRes] = await Promise.allSettled([
        fetchUserShelvesFromFirestore(targetUid),
        fetchUserLibraryMetaFromFirestore(targetUid),
        fetchTasteDnaFromFirestore(targetUid),
        fetchDailyDismissalsFromFirestore(targetUid),
      ]);

      if (cancelled || activeScopeRef.current !== targetScope) return;

      // 1. Custom Shelves (guard against auto-pushing uncustomized starter shelves)
      if (shelvesRes.status === 'fulfilled') {
        const cloudShelves = shelvesRes.value;
        const hasExplicitLocalShelves =
          readScopedString(targetScope, USER_SCOPED_KEYS.CUSTOM_SHELVES) !== null;
        const localShelves = hasExplicitLocalShelves ? zawqStore.getShelves() : [];
        const mergedShelves = mergeCloudAndLocalShelves(cloudShelves, localShelves, {
          preferLocalWhenCloudEmpty: hasExplicitLocalShelves,
        });
        if (cloudShelves.length > 0 || hasExplicitLocalShelves) {
          zawqStore.replaceShelvesForScope(targetScope, mergedShelves);
          if (activeScopeRef.current === targetScope) {
            setShelvesState({ scope: targetScope, data: mergedShelves });
          }
        }
        if (cloudShelves.length === 0 && hasExplicitLocalShelves && localShelves.length > 0) {
          syncAllShelvesToFirestore(targetUid, localShelves).catch((err) =>
            console.warn('Initial shelves cloud sync note:', err)
          );
        }
      }

      // 2. Library Metadata (notes, owned status, experience logs)
      if (metaRes.status === 'fulfilled') {
        const cloudMeta = metaRes.value;
        const localMeta = loadAllLibraryMeta(targetScope);
        const mergedMeta = mergeCloudAndLocalLibraryMeta(cloudMeta, localMeta);
        if (Object.keys(mergedMeta).length > 0) {
          writeScopedJson(targetScope, USER_SCOPED_KEYS.LIBRARY_META, mergedMeta);
          if (activeScopeRef.current === targetScope) {
            setLibraryMetaState({ scope: targetScope, data: mergedMeta });
          }
        }
        if (Object.keys(cloudMeta).length === 0 && Object.keys(localMeta).length > 0) {
          syncAllLibraryMetaToFirestore(targetUid, localMeta).catch((err) =>
            console.warn('Initial library_meta cloud sync note:', err)
          );
        }
      }

      // 3. Taste DNA Preferences
      if (dnaRes.status === 'fulfilled') {
        const cloudDna = dnaRes.value;
        const localDna = loadTasteDNA(targetScope);
        const mergedDna = mergeCloudAndLocalTasteDna(cloudDna, localDna);
        if (cloudDna || hasTastePersonalizationSignals(localDna)) {
          writeScopedJson(targetScope, USER_SCOPED_KEYS.TASTE_DNA, mergedDna);
          if (activeScopeRef.current === targetScope) {
            tasteDnaRef.current = { scope: targetScope, data: mergedDna };
            setTasteDnaState({ scope: targetScope, data: mergedDna });
          }
        }
        if (!cloudDna && hasTastePersonalizationSignals(localDna)) {
          syncTasteDnaToFirestore(targetUid, localDna).catch((err) =>
            console.warn('Initial Taste DNA cloud sync note:', err)
          );
        }
      }

      // 4. Daily Discovery Dismissals (today's dateKey)
      if (dailyRes.status === 'fulfilled') {
        const cloudDismissals = dailyRes.value;
        const localDismissals = loadDismissedDailyIds(targetScope);
        const mergedDismissals = Array.from(new Set([...localDismissals, ...cloudDismissals]));
        if (mergedDismissals.length > 0) {
          const todayKey = new Date().toISOString().slice(0, 10);
          writeScopedJson(targetScope, USER_SCOPED_KEYS.DAILY_DISCOVERY, {
            dateKey: todayKey,
            dismissedIds: mergedDismissals,
          });
          if (activeScopeRef.current === targetScope) {
            setDismissedDailyState({ scope: targetScope, data: mergedDismissals });
          }
        }
      }
    }

    hydratePersonalWorkspace().catch((err) => {
      if (!cancelled) console.warn('Personal workspace hydration note:', err);
    });

    return () => {
      cancelled = true;
    };
  }, [authLoading, activeUid, profileSyncedToFirestore]);

  // Inspect both legacy unscoped browser data and active guest-scope data for signed-in users
  useEffect(() => {
    if (authLoading || !activeUid) {
      setLegacyMigrationReport(null);
      setGuestMigrationSummary(null);
      return;
    }
    const report = inspectLegacyMigrationForUser(activeUid);
    setLegacyMigrationReport(report.requiresReviewCount > 0 ? report : null);

    const guestSummary = inspectGuestDataForMigration(activeUid);
    setGuestMigrationSummary(guestSummary.requiresPrompt ? guestSummary : null);
  }, [authLoading, activeUid]);

  const handleImportLegacyData = () => {
    if (!activeUid) return;
    const result = migrateLegacyDataWithReview({
      uid: activeUid,
      confirmOwnership: true,
    });
    const targetScope = resolveUserScope(activeUid);
    setActiveStorageScope(targetScope);
    zawqStore.setScope(targetScope);
    setRanksState({ scope: targetScope, data: loadUserRanksForScope(targetScope) });
    setTasteDnaState({ scope: targetScope, data: loadTasteDNA(targetScope) });
    setDismissedDailyState({ scope: targetScope, data: loadDismissedDailyIds(targetScope) });
    setLibraryMetaState({ scope: targetScope, data: loadAllLibraryMeta(targetScope) });
    setShelvesState({ scope: targetScope, data: zawqStore.getShelves() });
    setLastViewedProductId(normalizeLastViewedProductId(loadLastViewedProductId(targetScope)));
    setLegacyMigrationReport(null);
    setToast({
      message:
        language === 'ar'
          ? `تم استيراد ${result.migratedCount} سجل إلى حسابكِ بأمان`
          : `Safely imported ${result.migratedCount} legacy record(s) to your account`,
      submessage:
        language === 'ar'
          ? `محفوظ: ${result.preservedCount} · متخطّى بدون تكرار: ${result.skippedCount}`
          : `Preserved: ${result.preservedCount} · Skipped duplicates: ${result.skippedCount}`,
    });
  };

  const handleDismissLegacyReview = () => {
    if (!activeUid) return;
    dismissLegacyReviewForUser(activeUid);
    setLegacyMigrationReport(null);
  };

  const handleGuestMigrationChoice = async (mode: 'merge' | 'keep_separate') => {
    if (!activeUid || isGuestMigrationBusy) return;
    const targetUid = activeUid;
    const targetScope = resolveUserScope(targetUid);
    setIsGuestMigrationBusy(true);
    try {
      if (mode === 'merge' && !profileSyncedRef.current) {
        await retryProfileSync();
      }
      const res = await migrateGuestDataToAccount({
        uid: targetUid,
        mode,
        pushRanksToCloud: async (ranksToPush) => {
          const queue = { ...loadPendingLibraryQueue(targetScope) };
          const nowMs = Date.now();
          for (const [pid, tier] of Object.entries(ranksToPush)) {
            if (!tier || tier === 'unranked') continue;
            queue[pid] = {
              productId: pid,
              status: tier,
              updatedAtMs: nowMs,
              updatedAtIso: new Date(nowMs).toISOString(),
              retryCount: 0,
            };
          }
          savePendingLibraryQueue(targetScope, queue);
          const flushRes = await flushPendingLibraryForUid(targetUid);
          return {
            ok: flushRes.remainingCount === 0,
            error: flushRes.lastError,
          };
        },
        pushShelvesToCloud: async (shelvesToPush) => {
          const pushRes = await syncAllShelvesToFirestore(targetUid, shelvesToPush);
          return {
            ok: pushRes.ok && pushRes.syncedCount === shelvesToPush.length,
            error: pushRes.ok ? undefined : 'Shelves sync failed',
          };
        },
        pushLibraryMetaToCloud: async (metaToPush) => {
          const expected = Object.keys(metaToPush).length;
          const pushRes = await syncAllLibraryMetaToFirestore(targetUid, metaToPush);
          return {
            ok: pushRes.ok && pushRes.syncedCount === expected,
            error: pushRes.ok ? undefined : 'Library metadata sync failed',
          };
        },
        pushTasteDnaToCloud: async (dnaToPush) => syncTasteDnaToFirestore(targetUid, dnaToPush),
      });

      if (activeScopeRef.current === targetScope) {
        setActiveStorageScope(targetScope);
        zawqStore.setScope(targetScope);
        setRanksState({ scope: targetScope, data: loadUserRanksForScope(targetScope) });
        const migratedDna = loadTasteDNA(targetScope);
        tasteDnaRef.current = { scope: targetScope, data: migratedDna };
        setTasteDnaState({ scope: targetScope, data: migratedDna });
        setLibraryMetaState({ scope: targetScope, data: loadAllLibraryMeta(targetScope) });
        setShelvesState({ scope: targetScope, data: zawqStore.getShelves() });
        setPendingSyncCount(Object.keys(loadPendingLibraryQueue(targetScope)).length);
        setGuestMigrationSummary(null);

        if (mode === 'keep_separate') {
          setToast({
            message:
              language === 'ar'
                ? 'تم الإبقاء على بيانات الزائر منفصلة'
                : 'Guest data kept separate on this browser',
          });
        } else {
          const totalMoved =
            res.migratedRanksCount +
            res.migratedShelvesCount +
            res.migratedMetaCount +
            res.migratedAdvisorCount +
            (res.migratedTasteDna ? 1 : 0);
          setToast({
            message:
              language === 'ar'
                ? `تم نقل ${totalMoved} عنصر إلى حسابكِ`
                : `Transferred ${totalMoved} item(s) to your account`,
            submessage: res.cloudSynced
              ? language === 'ar'
                ? `تمت المزامنة السحابية بنجاح · متخطى بدون تكرار: ${res.skippedCount}`
                : `Cloud synced · Skipped duplicates: ${res.skippedCount}`
              : language === 'ar'
              ? 'تم الحفظ محلياً وجارٍ انتظار المزامنة السحابية (تم الاحتفاظ بنسخة الزائر بأمان)'
              : 'Saved locally & queued for cloud sync (guest copy kept safely until synced)',
          });
        }
      }
    } finally {
      setIsGuestMigrationBusy(false);
    }
  };

  const updateUserRanksForScope = (
    targetScope: StorageScope,
    updater: (prev: Record<string, ProductStatus>) => Record<string, ProductStatus>
  ) => {
    setRanksState((prev) => {
      const base = prev.scope === targetScope ? prev.data : loadUserRanksForScope(targetScope);
      const next = updater(base);
      writeScopedJson(targetScope, USER_SCOPED_KEYS.USER_RANKS, next);
      return { scope: targetScope, data: next };
    });
  };

  const applyTasteDnaUpdate = (
    targetScope: StorageScope,
    updater: (prev: TasteDNAProfile) => TasteDNAProfile
  ) => {
    const base =
      tasteDnaRef.current.scope === targetScope
        ? tasteDnaRef.current.data
        : loadTasteDNA(targetScope);
    const next = updater(base);
    tasteDnaRef.current = { scope: targetScope, data: next };
    setTasteDnaState({ scope: targetScope, data: next });
    if (activeUid && profileSyncedRef.current && targetScope === resolveUserScope(activeUid)) {
      syncTasteDnaToFirestore(activeUid, next).catch((err) =>
        console.warn('Taste DNA cloud sync note:', err)
      );
    }
  };

  const handleShelfMutation = (event: ShelfMutationEvent) => {
    const targetUid = activeUid;
    if (!targetUid || !profileSyncedRef.current) return;
    if (event.type === 'create') {
      upsertUserShelfInFirestore(targetUid, event.shelf).catch((err) =>
        console.warn('Shelf create cloud sync note:', err)
      );
    } else if (event.type === 'update') {
      updateUserShelfInFirestore(targetUid, event.shelfId, event.updates).catch((err) =>
        console.warn('Shelf update cloud sync note:', err)
      );
    } else if (event.type === 'delete') {
      deleteUserShelfInFirestore(targetUid, event.shelfId).catch((err) =>
        console.warn('Shelf delete cloud sync note:', err)
      );
    } else if (event.type === 'add_item') {
      addShelfItemInFirestore(targetUid, event.shelfId, event.productId, event.shelfSnapshot).catch(
        (err) => console.warn('Shelf item add cloud sync note:', err)
      );
    } else if (event.type === 'remove_item') {
      removeShelfItemInFirestore(targetUid, event.shelfId, event.productId).catch((err) =>
        console.warn('Shelf item remove cloud sync note:', err)
      );
    }
  };

  const requireAuthForAction = (actionLabelAr: string, actionLabelEn: string): boolean => {
    if (isAuthenticated) return true;
    setToast({
      message: language === 'ar' ? `سجلي الدخول لـ ${actionLabelAr}` : `Sign in to ${actionLabelEn}`,
      submessage:
        language === 'ar'
          ? 'يمكنكِ تصفح الكتالوج بحرية، وتسجيل الدخول لحفظ مكتبتكِ الشخصية.'
          : 'Browse the catalog freely, or sign in to save your personal beauty library.',
    });
    setIsAuthModalOpen(true);
    return false;
  };

  const handleToggleOwned = (productId: string) => {
    if (!requireAuthForAction('حفظ المنتجات المملوكة', 'track owned products')) return;
    const targetScope = activeScope;
    const canonicalId = resolveCanonicalProductId(productId);
    const updated = toggleAlreadyOwned(canonicalId, undefined, targetScope);
    setLibraryMetaState({ scope: targetScope, data: updated });
    if (activeUid && profileSyncedRef.current && updated[canonicalId]) {
      syncLibraryMetaToFirestore(activeUid, canonicalId, updated[canonicalId]).catch((err) =>
        console.warn('Owned status cloud sync note:', err)
      );
    }
    const prod = findProductByIdOrAlias(products, canonicalId);
    if (prod && updated[canonicalId]?.alreadyOwned) {
      applyTasteDnaUpdate(targetScope, (prev) => recordInteractionSignal(prev, 'owned', prod, targetScope));
      trackEvent('owned_marked', prod.category, targetScope);
    }
  };

  const handleSaveNote = (productId: string, note: string) => {
    if (!requireAuthForAction('حفظ الملاحظات الشخصية', 'save personal notes')) return;
    const targetScope = activeScope;
    const canonicalId = resolveCanonicalProductId(productId);
    const updated = setPersonalNote(productId, note, targetScope);
    setLibraryMetaState({ scope: targetScope, data: updated });
    if (activeUid && profileSyncedRef.current && updated[canonicalId]) {
      syncLibraryMetaToFirestore(activeUid, canonicalId, updated[canonicalId]).catch((err) =>
        console.warn('Personal note cloud sync note:', err)
      );
    }
    trackEvent('library_note_added', undefined, targetScope);
  };

  const handleAddLog = (productId: string, text: string) => {
    if (!requireAuthForAction('إضافة سجل تجربة', 'add experience logs')) return;
    const targetScope = activeScope;
    const canonicalId = resolveCanonicalProductId(productId);
    const prevLogIds = new Set(
      (libraryMeta[canonicalId]?.experienceLogs || []).map((entry) => entry.id)
    );
    const updated = addExperienceLog(productId, text, targetScope);
    setLibraryMetaState({ scope: targetScope, data: updated });
    const addedEntry = (updated[canonicalId]?.experienceLogs || []).find(
      (entry) => !prevLogIds.has(entry.id)
    );
    if (addedEntry && activeUid && profileSyncedRef.current) {
      syncExperienceLogAddToFirestore(
        activeUid,
        canonicalId,
        addedEntry,
        updated[canonicalId]
      ).catch((err) => console.warn('Experience log add cloud sync note:', err));
    }
    trackEvent('library_note_added', undefined, targetScope);
  };

  const handleDeleteLog = (productId: string, logId: string) => {
    if (!requireAuthForAction('تعديل سجل التجربة', 'edit experience logs')) return;
    const targetScope = activeScope;
    const canonicalId = resolveCanonicalProductId(productId);
    const updated = deleteExperienceLog(productId, logId, targetScope);
    setLibraryMetaState({ scope: targetScope, data: updated });
    if (activeUid && profileSyncedRef.current) {
      syncExperienceLogDeleteToFirestore(activeUid, canonicalId, logId).catch((err) =>
        console.warn('Experience log delete cloud sync note:', err)
      );
    }
  };

  const handleOpenProductDetail = (p: Product) => {
    const targetScope = activeScope;
    const canonicalId = resolveCanonicalProductId(p.id);
    setDetailProduct(p);
    setLastViewedProductId(canonicalId);
    saveLastViewedProductId(canonicalId, targetScope);
    trackEvent('discovery_view', p.category, targetScope);
    applyTasteDnaUpdate(targetScope, (prev) => recordInteractionSignal(prev, 'view', p, targetScope));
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

  const dedupedFilteredProducts = React.useMemo(
    () => deduplicateCatalogProducts(filteredProducts),
    [filteredProducts]
  );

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
      const s = findRankByIdOrAlias(userRanks, p.id);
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
      all: dedupedFilteredProducts.length,
      trending: dedupedFilteredProducts.filter((p) => (p.reviewsCount ?? 0) > 0 || (p.rating ?? 0) >= 4.4).length,
      matches: dedupedFilteredProducts.filter((p) => {
        const m = tasteMatchMap[p.id];
        return m?.hasPersonalization && m.score >= 62 && !m.hasAvoidedIngredient;
      }).length,
      budget: dedupedFilteredProducts.filter(
        (p) => typeof p.priceEgp === 'number' && p.priceEgp <= budgetCeiling
      ).length,
      new: dedupedFilteredProducts.filter((p) => {
        const st = findRankByIdOrAlias(userRanks, p.id);
        return !st || st === 'unranked';
      }).length,
      similar:
        likedBrandsAndCats.brands.size > 0
          ? dedupedFilteredProducts.filter((p) => {
              const st = findRankByIdOrAlias(userRanks, p.id);
              return (
                (!st || st === 'unranked') &&
                (likedBrandsAndCats.brands.has(p.brand) || likedBrandsAndCats.cats.has(p.category))
              );
            }).length
          : 0,
      compare: dedupedFilteredProducts.filter((p) => (p.ingredients?.length || 0) > 0 || (p.benefits?.length || 0) > 0).length,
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
  }, [dedupedFilteredProducts, tasteDna.budgetMaxEgp, tasteMatchMap, userRanks, likedBrandsAndCats]);

  const discoveryFilteredProducts = React.useMemo(() => {
    const budgetCeiling = tasteDna.budgetMaxEgp ?? 650;
    const base = dedupedFilteredProducts.filter((p) => {
      if (discoveryPath === 'all') return true;
      if (discoveryPath === 'trending') return (p.reviewsCount ?? 0) > 0 || (p.rating ?? 0) >= 4.4;
      if (discoveryPath === 'matches') {
        const m = tasteMatchMap[p.id];
        return m?.hasPersonalization && m.score >= 62 && !m.hasAvoidedIngredient;
      }
      if (discoveryPath === 'budget') {
        return typeof p.priceEgp === 'number' && p.priceEgp <= budgetCeiling;
      }
      if (discoveryPath === 'new') {
        const st = findRankByIdOrAlias(userRanks, p.id);
        return !st || st === 'unranked';
      }
      if (discoveryPath === 'similar') {
        const st = findRankByIdOrAlias(userRanks, p.id);
        return (
          (!st || st === 'unranked') &&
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
  }, [dedupedFilteredProducts, discoveryPath, topPicksSort, tasteDna.budgetMaxEgp, tasteMatchMap, userRanks, likedBrandsAndCats]);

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
    if (!requireAuthForAction('حفظ وتقييم المنتجات في مكتبتكِ', 'save or rank products in your library')) {
      return;
    }

    const targetScope = activeScope;
    const targetUid = activeUid;
    libraryDirtyScopeRef.current = targetScope;
    const mutation = recordLocalRankMutation({
      scope: targetScope,
      productId,
      status,
    });
    const canonicalId = mutation.canonicalId;

    setRanksState({ scope: targetScope, data: mutation.ranks });
    setPendingSyncCount(Object.keys(mutation.queue).length);

    if (targetUid) {
      flushPendingLibraryForUid(targetUid).catch((err) =>
        console.warn('Library sync note:', err)
      );
    }

    let statusLabel = 'Saved';
    if (status === 'favorite') statusLabel = 'Ranked as Favorite ❤️';
    if (status === 'recommend') statusLabel = 'Ranked as Recommend 👍';
    if (status === 'maybe') statusLabel = 'Ranked as Maybe 🤔';
    if (status === 'skip') statusLabel = 'Ranked as Skip ❌';
    if (status === 'wishlist') statusLabel = 'Added to Want to Try 🔖';
    if (status === 'unranked') statusLabel = 'Reset to unranked';

    const p = findProductByIdOrAlias(products, canonicalId);
    if (p && (status === 'favorite' || status === 'recommend' || status === 'maybe' || status === 'skip' || status === 'wishlist')) {
      applyTasteDnaUpdate(targetScope, (prev) => recordInteractionSignal(prev, status, p, targetScope));
      trackEvent('product_saved', p.category, targetScope);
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
          onLogout={async () => {
            setIsAdminAuthenticated(false);
            await logout();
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
        isAuthenticated={isAuthenticated}
        userName={userProfile.name}
        userPhotoUrl={userProfile.avatarUrl}
        onOpenAuth={() => setIsAuthModalOpen(true)}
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
      <main className="flex-1 min-w-0 w-full">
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
            currentUsername={userProfile.username || ''}
            language={language}
            theme={theme}
          />
        ) : (
          <>
            {/* TAB 1: HOME DISCOVERY VIEW */}
        {currentTab === 'home' && (() => {
          const isAr = language === 'ar';
          const DirectionalArrow = isAr ? ArrowLeft : ArrowRight;
          const dedupedAllProducts = deduplicateCatalogProducts(products);
          const rankedCount = Object.values(userRanks).filter(
            (s) => s === 'favorite' || s === 'recommend' || s === 'maybe' || s === 'skip'
          ).length;
          const wishlistCount = Object.values(userRanks).filter((s) => s === 'wishlist').length;
          const lastProduct = lastViewedProductId
            ? findProductByIdOrAlias(products, lastViewedProductId)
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
            dnaSummaryParts.push(tasteDna.interests.slice(0, 2).join(' · '));
          }
          if (tasteDna.skinConcerns.length > 0) {
            dnaSummaryParts.push(
              isAr
                ? `${tasteDna.skinConcerns.length} أولويات عناية`
                : `${tasteDna.skinConcerns.length} care priorities`
            );
          }
          if (tasteDna.budgetMaxEgp !== null) {
            dnaSummaryParts.push(
              isAr ? `حتّى ${tasteDna.budgetMaxEgp.toLocaleString()} ج.م` : `Up to ${tasteDna.budgetMaxEgp.toLocaleString()} EGP`
            );
          }

          const savedPrefsCount = [
            Boolean(tasteDna.skinType) && tasteDna.skinType !== 'All',
            tasteDna.interests.length > 0,
            tasteDna.skinConcerns.length > 0,
            tasteDna.fragrancePrefs.length > 0 || tasteDna.texturePrefs.length > 0,
            tasteDna.budgetMaxEgp !== null,
          ].filter(Boolean).length;

          const triedLibraryProducts = dedupedAllProducts.filter((p) => {
            const st = findRankByIdOrAlias(userRanks, p.id);
            return st === 'favorite' || st === 'recommend' || st === 'maybe' || st === 'skip';
          });
          const wishlistLibraryProducts = dedupedAllProducts.filter(
            (p) => findRankByIdOrAlias(userRanks, p.id) === 'wishlist'
          );
          const libraryPreviewProducts = [...triedLibraryProducts, ...wishlistLibraryProducts].slice(0, 4);
          const hasRealLibraryItems =
            triedLibraryProducts.length > 0 || wishlistLibraryProducts.length > 0 || ownedProductIds.length > 0;

          const journeySteps = [
            {
              num: '01',
              titleEn: 'Discover your taste',
              titleAr: 'اكتشفي ذوقكِ',
              descEn: 'Set your skin, scent, texture, and budget preferences clearly.',
              descAr: 'حددي نوع بشرتكِ، تفضيلات العطور، والميزانية بوضوح.',
              onClick: openBeautyDna,
            },
            {
              num: '02',
              titleEn: 'Explore beauty products',
              titleAr: 'استكشفي منتجات الجمال',
              descEn: 'Compare verified formulas, ingredients, and suitability before buying.',
              descAr: 'تصفحي التركيبات الموثقة وقارني المكونات قبل الاختيار.',
              onClick: scrollToDiscoveryGrid,
            },
            {
              num: '03',
              titleEn: 'Build your personal library',
              titleAr: 'ابني مكتبتكِ الشخصية',
              descEn: 'Separate tried rankings from saved wishlists and custom shelves.',
              descAr: 'افصلي تجاربكِ المقيّمة عن قائمة الرغبات والرفوف الخاصة.',
              onClick: () => setCurrentTab('library'),
            },
            {
              num: '04',
              titleEn: 'Understand your choices',
              titleAr: 'افهمي اختياراتكِ',
              descEn: 'Get clear ingredient guidance from ZAWQ Beauty Advisor.',
              descAr: 'احصلي على إرشاد جمالي واضح من مستشارة زوق.',
              onClick: () => setCurrentTab('ai-agent'),
            },
          ];

          const featuredExperiences = INITIAL_FEED_POSTS.slice(0, 3);

          return (
          <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 py-5 sm:py-6 space-y-6 sm:space-y-8 animate-in fade-in duration-300">
            {/* SECTION 1: Editorial Hero */}
            <HeroBanner
              onExploreTaste={openBeautyDna}
              onDiscoverClick={scrollToDiscoveryGrid}
              language={language}
              theme={theme}
            />

            {/* SECTION 2: The ZAWQ Journey (Four Visual Steps) */}
            <section aria-label={isAr ? 'رحلة ذوق' : 'The ZAWQ Journey'}>
              <div className="flex flex-wrap items-baseline justify-between gap-1.5 mb-3">
                <h2
                  className={`text-sm sm:text-base font-bold font-serif-brand ${
                    isDark ? 'text-[#F5F5F0]' : 'text-[#0A1128]'
                  }`}
                >
                  {isAr ? 'رحلتكِ مع ذوق' : 'The ZAWQ Journey'}
                </h2>
                <span className={`text-xs font-arabic ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                  {isAr ? 'أربع خطوات واضحة لاكتشاف أدق' : 'Four intentional steps'}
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

            {/* SECTION 3: Personalized User State (One Contextual Card) */}
            <section aria-label={isAr ? 'مساحتكِ الشخصية في ذوق' : 'Your Personal Beauty State'}>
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
                          {isAr ? 'مرحباً بعودتكِ — تابعي مكتبتكِ وتجاربكِ' : 'Welcome back — continue your beauty library'}
                        </h3>
                      </div>
                      <div className={`flex flex-wrap items-center gap-x-3 gap-y-1 text-xs font-arabic ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                        <span>
                          <strong className="tabular-nums">{rankedCount}</strong>{' '}
                          {isAr ? 'تجارب مقيّمة' : 'ranked'}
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
                      {hasCompletedDna && dnaSummaryParts.length > 0 && (
                        <p className={`text-[11px] font-arabic ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                          {isAr ? `الترشيحات مبنية على تفضيلاتكِ (${dnaSummaryParts.join(' · ')})` : `Recommendations follow your stated profile (${dnaSummaryParts.join(' · ')})`}
                        </p>
                      )}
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
                            ? 'تحديث البصمة'
                            : 'Update Skin & Scent DNA'
                          : isAr
                          ? 'إكمال البصمة'
                          : 'Complete Skin & Scent DNA'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setCurrentTab('library')}
                        className="px-4 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#E2BD52] text-[#0A1128] font-bold text-xs cursor-pointer font-arabic transition-colors whitespace-nowrap"
                      >
                        {isAr ? 'مكتبتي' : 'My Library'}
                      </button>
                    </div>
                  </>
                ) : hasCompletedDna ? (
                  /* State: Completed Skin & Scent DNA */
                  <>
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-2">
                        <Dna className={`w-4 h-4 ${isDark ? 'text-[#D4AF37]' : 'text-[#8C6D1F]'}`} />
                        <h3 className="text-sm sm:text-base font-bold font-arabic">
                          {isAr ? 'بصمة البشرة والعطور جاهزة ومفعّلة' : 'Your Skin & Scent DNA is active'}
                        </h3>
                      </div>
                      <p className={`text-xs font-arabic ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                        {dnaSummaryParts.length > 0
                          ? isAr
                            ? `الترشيحات التالية مرتبطة باختياراتكِ: ${dnaSummaryParts.join(' · ')}`
                            : `Recommendations match your stated profile: ${dnaSummaryParts.join(' · ')}`
                          : isAr
                          ? 'تفضيلاتكِ محفوظة لتوضيح سبب تناسب المستحضرات وإرشادات مستشارة زوق.'
                          : 'Your preferences are saved to highlight why catalog products suit your taste.'}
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
                          {isAr ? `استعراض التوافقات (${matchesCount})` : `View Matches (${matchesCount})`}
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
                        {isAr ? 'تحديث التفضيلات' : 'Update Preferences'}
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
                        {isAr ? 'مستشارة زوق' : 'ZAWQ Beauty Advisor'}
                      </button>
                    </div>
                  </>
                ) : hasPartialDna ? (
                  /* State: Incomplete / In-Progress Skin & Scent DNA */
                  <>
                    <div className="space-y-1.5">
                      <div className="flex items-center gap-2">
                        <Dna className={`w-4 h-4 ${isDark ? 'text-[#D4AF37]' : 'text-[#8C6D1F]'}`} />
                        <h3 className="text-sm sm:text-base font-bold font-arabic">
                          {isAr ? 'أكملي بصمة البشرة والعطور من حيث توقفتِ' : 'Continue your Skin & Scent DNA'}
                        </h3>
                      </div>
                      <p className={`text-xs font-arabic ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                        {isAr
                          ? `إجاباتكِ السابقة محفوظة (${savedPrefsCount} اختيارات مسجلة) — أكملي الخطوات المتبقية لتفعيل التوافق الشخصي.`
                          : `Your previous selections are preserved (${savedPrefsCount} saved) — finish the remaining steps to activate tailored matches.`}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setIsTasteOnboardingOpen(true)}
                        className="px-4 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#E2BD52] text-[#0A1128] font-bold text-xs cursor-pointer font-arabic transition-colors whitespace-nowrap"
                      >
                        {isAr ? 'استكمال البصمة' : 'Continue DNA'}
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
                        {isAr ? 'مستشارة زوق' : 'ZAWQ Beauty Advisor'}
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
                            ? 'ابدئي بتحديد بصمة البشرة والعطور — أو تصفحي الكتالوج مباشرة'
                            : 'Start by defining your taste — or browse products directly'}
                        </h3>
                      </div>
                      <p className={`text-xs font-arabic max-w-2xl ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                        {isAr
                          ? 'شاركي نوع بشرتكِ وتفضيلات العطور والميزانية لنوضح لكِ سبب ملاءمة كل مستحضر، أو تصفحي التركيبات الموثقة في الكتالوج.'
                          : 'Share your skin type, scent style, and budget to see transparent product matches, or browse verified formulas right below.'}
                      </p>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={() => setIsTasteOnboardingOpen(true)}
                        className="px-4 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#E2BD52] text-[#0A1128] font-bold text-xs cursor-pointer font-arabic transition-colors whitespace-nowrap"
                      >
                        {isAr ? 'اكتشفي ذوقك' : 'Discover Your Taste'}
                      </button>
                      <button
                        type="button"
                        onClick={scrollToDiscoveryGrid}
                        className={`px-3.5 py-2 rounded-xl border text-xs font-semibold cursor-pointer font-arabic transition-colors whitespace-nowrap ${
                          isDark
                            ? 'border-[#D4AF37]/40 text-[#F5F5F0] hover:border-[#D4AF37]'
                            : 'border-[#D8D0C2] text-[#0A1128] hover:border-[#8C6D1F]'
                        }`}
                      >
                        {isAr ? 'تصفحي المنتجات' : 'Browse Products'}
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
                      ? 'مستحضرات الكتالوج مرتبة حسب مسار الاكتشاف المختار'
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
              <div className="flex items-center gap-1.5 overflow-x-auto pb-3 mb-3 no-scrollbar w-full max-w-full min-w-0">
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
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-5 lg:gap-6 py-4">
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
                <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 gap-3 sm:gap-5 lg:gap-6">
                  {sortedTopPicks.map((product) => {
                    const tm = tasteMatchMap[product.id];
                    const showReason =
                      tm?.hasPersonalization && (discoveryPath === 'matches' || tm.reasonsEn.length > 0);
                    return (
                      <ProductCard
                        key={product.id}
                        product={product}
                        status={findRankByIdOrAlias(userRanks, product.id) || 'unranked'}
                        onOpenQuickAction={(p, e) => {
                          e.stopPropagation();
                          setQuickActionProduct(p);
                        }}
                        onCardClick={handleOpenProductDetail}
                        onAddToShelf={(p, e) => {
                          e.stopPropagation();
                          if (!requireAuthForAction('تنظيم المنتجات في رفوف', 'organize products into shelves')) return;
                          setShelfProduct(p);
                        }}
                        isComparing={isProductIdInListOrAlias(compareProductIds, product.id)}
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

            {/* Personalized Daily Highlights (Merged into Section 4 only when user has DNA or library activity) */}
            {(hasCompletedDna || rankedCount > 0 || wishlistCount > 0) && dailyDiscoveries.length > 0 && (
              <section
                aria-label={isAr ? 'مختارات اليوم حسب ذوقكِ' : 'Picked for Your Taste Today'}
                className={`p-4 sm:p-5 rounded-2xl border ${
                  isDark
                    ? 'bg-[#0F1830] border-slate-800/90 text-[#F5F5F0]'
                    : 'bg-white border-[#E5DFD3] text-[#0A1128] shadow-[0_2px_14px_rgba(10,17,40,0.03)]'
                }`}
              >
                <div className="flex items-center justify-between gap-2 mb-3">
                  <div className="flex items-center gap-2">
                    <Compass className={`w-4 h-4 ${isDark ? 'text-[#D4AF37]' : 'text-[#8C6D1F]'}`} />
                    <h3 className="text-sm sm:text-base font-bold font-arabic">
                      {isAr ? 'مختارات اليوم حسب ذوقكِ' : 'Picked for Your Taste Today'}
                    </h3>
                  </div>
                  <span className={`text-[11px] font-arabic ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                    {isAr ? 'مرتبطة بتفضيلاتكِ المحفوظة' : 'Matched to your saved preferences'}
                  </span>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {dailyDiscoveries.map(({ product, match }) => {
                    const isSaved = findRankByIdOrAlias(userRanks, product.id) === 'wishlist';
                    const reasonText = isAr
                      ? match.reasonsAr[0] || `${product.category} · ${product.brand}`
                      : match.reasonsEn[0] || `${product.category} · ${product.brand}`;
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
                        {(() => {
                          const cleanImg = sanitizeImageUrl(product.imageUrl);
                          return cleanImg ? (
                            <img
                              src={cleanImg}
                              alt={product.name}
                              className="w-14 h-14 rounded-xl object-cover shrink-0 border border-slate-700/30"
                              referrerPolicy="no-referrer"
                            />
                          ) : (
                            <div className="w-14 h-14 rounded-xl shrink-0 border border-slate-700/30 bg-[#EFEAE0]/10 flex items-center justify-center">
                              <Sparkles className="w-5 h-5 text-[#D4AF37]/70" />
                            </div>
                          );
                        })()}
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
                            aria-label={isAr ? 'حفظ في قائمة الرغبات' : 'Save to Want to Try'}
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
                              const targetScope = activeScope;
                              setDismissedDailyState({
                                scope: targetScope,
                                data: dismissDailyPick(product.id, targetScope),
                              });
                              if (activeUid && profileSyncedRef.current) {
                                syncDailyDismissalToFirestore(activeUid, product.id).catch((err) =>
                                  console.warn('Daily dismissal cloud sync note:', err)
                                );
                              }
                              applyTasteDnaUpdate(targetScope, (prev) =>
                                recordInteractionSignal(prev, 'dismiss_daily', product, targetScope)
                              );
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

            {/* SECTION 5: Personal Beauty Library Preview (Real user data only; honest empty explanation for new visitors) */}
            <section
              aria-label={isAr ? 'معاينة مكتبتكِ الشخصية' : 'Personal Beauty Library Preview'}
              className={`p-5 sm:p-6 rounded-3xl border ${
                isDark
                  ? 'bg-[#0E162E] border-slate-800 text-[#F5F5F0]'
                  : 'bg-white border-[#E5DFD3] text-[#0A1128] shadow-[0_2px_14px_rgba(10,17,40,0.03)]'
              }`}
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                <div>
                  <span
                    className={`text-[11px] font-semibold uppercase tracking-wider block mb-1 font-arabic ${
                      isDark ? 'text-[#D4AF37]' : 'text-[#8C6D1F]'
                    }`}
                  >
                    {isAr ? 'مكتبتي' : 'My Library'}
                  </span>
                  <h3 className="text-lg sm:text-xl font-bold font-serif-brand">
                    {isAr ? 'مكتبتكِ الشخصية لتجارب الجمال' : 'Your Personal Beauty Library'}
                  </h3>
                  <p className={`text-xs mt-0.5 font-arabic ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                    {hasRealLibraryItems
                      ? isAr
                        ? 'فصل واضح بين المنتجات التي جربتِها وقيّمتِها والمنتجات المحفوظة للتجربة لاحقاً.'
                        : 'Clear separation between products you tried & ranked and items saved to try later.'
                      : isAr
                      ? 'سجّلي تجاربكِ الحقيقية، واحفظي ما تودين تجربته، ونظمي روتينكِ في رفوف خاصة — كل شيء هنا يعكس اختياراتكِ الفعلية فقط.'
                      : 'Keep tried product rankings separate from wishlists and custom shelves — built purely from your real activity.'}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setCurrentTab('rank')}
                    className={`inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border text-xs font-semibold cursor-pointer font-arabic transition-colors whitespace-nowrap ${
                      isDark
                        ? 'border-slate-700 text-slate-200 hover:border-[#D4AF37]'
                        : 'border-[#E5DFD3] text-[#0A1128] hover:border-[#8C6D1F]'
                    }`}
                  >
                    <Award className="w-3.5 h-3.5 text-[#D4AF37]" />
                    <span>{isAr ? 'لوحة التقييم' : 'Rank Board'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setCurrentTab('library')}
                    className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#E2BD52] text-[#0A1128] font-bold text-xs cursor-pointer font-arabic transition-colors whitespace-nowrap"
                  >
                    <span>{isAr ? 'فتح مكتبتي' : 'Open My Library'}</span>
                    <DirectionalArrow className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>

              {hasRealLibraryItems ? (
                <div className="space-y-4">
                  <div className={`flex flex-wrap items-center gap-4 text-xs font-arabic pb-3 border-b ${isDark ? 'border-slate-800/80 text-slate-300' : 'border-[#EAE4D8] text-slate-700'}`}>
                    <span>
                      <strong className="tabular-nums">{triedLibraryProducts.length}</strong>{' '}
                      {isAr ? 'منتجات مجربة ومقيّمة' : 'Tried & Ranked'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      <strong className="tabular-nums">{wishlistLibraryProducts.length}</strong>{' '}
                      {isAr ? 'في قائمة أرغب بتجربتها' : 'Want to Try'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span>
                      <strong className="tabular-nums">{ownedProductIds.length}</strong>{' '}
                      {isAr ? 'تملكينها حالياً' : 'Owned'}
                    </span>
                  </div>

                  {libraryPreviewProducts.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
                      {libraryPreviewProducts.map((prod) => {
                        const st = findRankByIdOrAlias(userRanks, prod.id);
                        const statusLabel =
                          st === 'wishlist'
                            ? isAr
                              ? 'للتجربة لاحقاً'
                              : 'Want to Try'
                            : st === 'favorite'
                            ? isAr
                              ? 'مفضّل (مجرّب)'
                              : 'Favorite (Tried)'
                            : st === 'recommend'
                            ? isAr
                              ? 'موصى به (مجرّب)'
                              : 'Recommend (Tried)'
                            : st === 'maybe'
                            ? isAr
                              ? 'ممكن (مجرّب)'
                              : 'Maybe (Tried)'
                            : isAr
                            ? 'متخطّى (مجرّب)'
                            : 'Skip (Tried)';
                        return (
                          <button
                            key={prod.id}
                            type="button"
                            onClick={() => handleOpenProductDetail(prod)}
                            className={`text-start p-3 rounded-2xl border flex items-center gap-3 cursor-pointer transition-colors ${
                              isDark
                                ? 'bg-[#0A1128]/70 border-slate-800 hover:border-[#D4AF37]/60'
                                : 'bg-[#F6F3ED]/60 border-[#E5DFD3] hover:border-[#8C6D1F]'
                            }`}
                          >
                            {(() => {
                              const cleanImg = sanitizeImageUrl(prod.imageUrl);
                              return cleanImg ? (
                                <img
                                  src={cleanImg}
                                  alt={prod.name}
                                  className="w-12 h-12 rounded-xl object-cover shrink-0 border border-slate-700/30"
                                  referrerPolicy="no-referrer"
                                />
                              ) : (
                                <div className="w-12 h-12 rounded-xl shrink-0 border border-slate-700/30 bg-[#EFEAE0]/10 flex items-center justify-center">
                                  <Sparkles className="w-4 h-4 text-[#D4AF37]/70" />
                                </div>
                              );
                            })()}
                            <div className="min-w-0 flex-1">
                              <span className={`text-[10px] font-bold block truncate ${isDark ? 'text-[#D4AF37]' : 'text-[#8C6D1F]'}`}>
                                {statusLabel}
                              </span>
                              <p className="text-xs font-bold truncate font-arabic">
                                {isAr && prod.nameAr ? prod.nameAr : prod.name}
                              </p>
                              <p className={`text-[11px] truncate ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                                {prod.brand}
                              </p>
                            </div>
                          </button>
                        );
                      })}
                    </div>
                  )}
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                  {[
                    {
                      titleEn: 'Tried & Ranked',
                      titleAr: 'جرّبتِه وقيّمتِه',
                      descEn: 'Rate formulas you personally tested as Favorite, Recommend, Maybe, or Skip.',
                      descAr: 'صنّفي المستحضرات التي جرّبتِها فعلياً (مفضّل، أنصح به، ممكن، أو تخطّي).',
                    },
                    {
                      titleEn: 'Want to Try',
                      titleAr: 'أرغب بتجربته',
                      descEn: 'Save discoveries to evaluate later without mixing them with products you already tested.',
                      descAr: 'احفظي المستحضرات التي لفتت انتباهكِ لتجربتها لاحقاً دون خلطها بالمجرب.',
                    },
                    {
                      titleEn: 'Custom Shelves',
                      titleAr: 'رفوفكِ المخصصة',
                      descEn: 'Group routines by morning, barrier care, or season whenever you start saving items.',
                      descAr: 'نظّمي روتينكِ الصباحي أو المسائي أو الصيفي في رفوف خاصة بكِ.',
                    },
                  ].map((item) => (
                    <div
                      key={item.titleEn}
                      className={`p-4 rounded-2xl border ${
                        isDark
                          ? 'bg-[#0A1128]/70 border-slate-800/90'
                          : 'bg-[#F6F3ED]/60 border-[#E5DFD3]'
                      }`}
                    >
                      <h4 className="text-xs sm:text-sm font-bold font-arabic mb-1">
                        {isAr ? item.titleAr : item.titleEn}
                      </h4>
                      <p className={`text-xs leading-relaxed font-arabic ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                        {isAr ? item.descAr : item.descEn}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* SECTION 6: Community Experiences (Useful product-linked experiences positioned below primary discovery) */}
            <section
              aria-label={isAr ? 'تجارب المجتمع المرتبطة بالمنتجات' : 'Community Experiences'}
              className={`p-5 sm:p-6 rounded-3xl border ${
                isDark
                  ? 'bg-[#0E162E] border-slate-800 text-[#F5F5F0]'
                  : 'bg-white border-[#E5DFD3] text-[#0A1128] shadow-[0_2px_14px_rgba(10,17,40,0.03)]'
              }`}
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
                <div>
                  <span
                    className={`text-[11px] font-semibold uppercase tracking-wider block mb-1 font-arabic ${
                      isDark ? 'text-[#D4AF37]' : 'text-[#8C6D1F]'
                    }`}
                  >
                    {isAr ? 'المجتمع' : 'Community'}
                  </span>
                  <h3 className="text-lg sm:text-xl font-bold font-serif-brand">
                    {isAr ? 'تجارب حقيقية مرتبطة بالمستحضرات' : 'Product Experiences from the Community'}
                  </h3>
                  <p className={`text-xs mt-0.5 font-arabic ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                    {isAr
                      ? 'ملاحظات واضحة حول مدة الاستخدام ونوع البشرة مرتبطة مباشرة بصفحات المستحضرات.'
                      : 'Practical skincare and fragrance takeaways with skin type and usage duration, linked directly to catalog products.'}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => setCurrentTab('community')}
                  className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border text-xs font-semibold cursor-pointer font-arabic transition-colors whitespace-nowrap shrink-0 ${
                    isDark
                      ? 'border-[#D4AF37]/40 text-[#D4AF37] hover:bg-[#D4AF37]/10'
                      : 'border-[#D8D0C2] text-[#0A1128] hover:border-[#8C6D1F]'
                  }`}
                >
                  <Users className="w-3.5 h-3.5" />
                  <span>{isAr ? 'عرض تجارب المجتمع' : 'Explore Community'}</span>
                  <DirectionalArrow className="w-3.5 h-3.5" />
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {featuredExperiences.map((post) => {
                  const linkedProd =
                    findProductByIdOrAlias(products, post.productId) ||
                    products.find((p) => p.name.toLowerCase().includes(post.productName.toLowerCase()));
                  return (
                    <article
                      key={post.id}
                      className={`p-4 rounded-2xl border flex flex-col justify-between gap-3 ${
                        isDark
                          ? 'bg-[#0A1128]/70 border-slate-800/90'
                          : 'bg-[#F6F3ED]/60 border-[#E5DFD3]'
                      }`}
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2 text-[11px]">
                          <span className={`font-semibold truncate ${isDark ? 'text-[#D4AF37]' : 'text-[#8C6D1F]'}`}>
                            {post.userTag}
                          </span>
                          {post.usageDuration && (
                            <span className={`shrink-0 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                              {post.usageDuration}
                            </span>
                          )}
                        </div>
                        <p className={`text-xs leading-relaxed line-clamp-3 font-arabic ${isDark ? 'text-slate-200' : 'text-slate-800'}`}>
                          "{isAr ? post.reviewTextAr : post.reviewTextEn}"
                        </p>
                      </div>

                      <div className={`pt-2.5 border-t flex items-center justify-between gap-2 ${isDark ? 'border-slate-800/80' : 'border-[#E5DFD3]'}`}>
                        <button
                          type="button"
                          onClick={() => {
                            if (linkedProd) {
                              handleOpenProductDetail(linkedProd);
                            } else {
                              setCurrentTab('community');
                            }
                          }}
                          className="flex items-center gap-2 min-w-0 text-start group cursor-pointer"
                        >
                          {(() => {
                            const cleanImg = sanitizeImageUrl(linkedProd?.imageUrl || post.productImage);
                            return cleanImg ? (
                              <img
                                src={cleanImg}
                                alt={post.productName}
                                className="w-8 h-8 rounded-lg object-cover shrink-0 border border-slate-700/30"
                                referrerPolicy="no-referrer"
                              />
                            ) : (
                              <div className="w-8 h-8 rounded-lg shrink-0 border border-slate-700/30 bg-[#EFEAE0]/10 flex items-center justify-center">
                                <Sparkles className="w-3.5 h-3.5 text-[#D4AF37]/70" />
                              </div>
                            );
                          })()}
                          <div className="min-w-0">
                            <span className={`text-[11px] font-bold block truncate group-hover:underline ${isDark ? 'text-[#F5F5F0]' : 'text-[#0A1128]'}`}>
                              {linkedProd ? (isAr && linkedProd.nameAr ? linkedProd.nameAr : linkedProd.name) : post.productName}
                            </span>
                            <span className={`text-[10px] block truncate ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                              {post.productBrand}
                            </span>
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => setCurrentTab('community')}
                          aria-label={isAr ? 'فتح النقاش في المجتمع' : 'Open discussion'}
                          className={`p-1.5 rounded-lg border shrink-0 cursor-pointer transition-colors ${
                            isDark
                              ? 'border-slate-700 text-slate-300 hover:border-[#D4AF37] hover:text-[#D4AF37]'
                              : 'border-[#D8D0C2] text-slate-700 hover:border-[#8C6D1F]'
                          }`}
                        >
                          <MessageCircle className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </article>
                  );
                })}
              </div>
            </section>

            {/* Secondary Catalog Highlights (Positioned quietly below primary discovery) */}
            <TrendingNowSection
              products={products}
              userRanks={userRanks}
              onOpenProductDetail={handleOpenProductDetail}
              onToggleWishlist={(p) => {
                const nextStatus = findRankByIdOrAlias(userRanks, p.id) === 'wishlist' ? 'unranked' : 'wishlist';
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
            onShareLibrary={() => {
              if (!requireAuthForAction('مشاركة مكتبتكِ الشخصية', 'share your personal library')) return;
              setIsShareLibraryModalOpen(true);
            }}
            onOpenAddToShelf={(p) => {
              if (!requireAuthForAction('تنظيم المنتجات في رفوف', 'add products to custom shelves')) return;
              setShelfProduct(p);
            }}
            onShelfUpdated={() => {
              libraryDirtyScopeRef.current = activeScope;
              setShelvesState({ scope: activeScope, data: zawqStore.getShelves() });
            }}
            onShelfMutation={handleShelfMutation}
            onToggleCompare={handleToggleCompare}
            comparingProductIds={compareProductIds}
            onOpenCompare={() => setIsCompareModalOpen(true)}
            onUpdateRank={handleUpdateRank}
            legacyMigrationReport={legacyMigrationReport}
            onImportLegacyData={handleImportLegacyData}
            onDismissLegacyReview={handleDismissLegacyReview}
            isLibrarySyncing={isLibrarySyncing}
            librarySyncStatus={librarySyncStatus}
            pendingSyncCount={pendingSyncCount}
            onRetrySync={() => {
              if (activeUid) {
                flushPendingLibraryForUid(activeUid).catch((err) =>
                  console.warn('Manual library sync retry note:', err)
                );
              }
            }}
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
            isLibrarySyncing={isLibrarySyncing}
            onUpdateRank={handleUpdateRank}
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
            onShareLibrary={() => {
              if (!requireAuthForAction('مشاركة مكتبتكِ الشخصية', 'share your personal library')) return;
              setIsShareLibraryModalOpen(true);
            }}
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
              if (!requireAuthForAction('حفظ المنتجات المملوكة', 'mark owned products')) return;
              const targetScope = activeScope;
              const canonicalId = resolveCanonicalProductId(productId);
              const updated = toggleAlreadyOwned(canonicalId, true, targetScope);
              setLibraryMetaState({ scope: targetScope, data: updated });
              if (activeUid && profileSyncedRef.current && updated[canonicalId]) {
                syncLibraryMetaToFirestore(activeUid, canonicalId, updated[canonicalId]).catch(
                  (err) => console.warn('Advisor owned cloud sync note:', err)
                );
              }
              const prod = findProductByIdOrAlias(products, canonicalId);
              if (prod) {
                applyTasteDnaUpdate(targetScope, (prev) =>
                  recordInteractionSignal(prev, 'owned', prod, targetScope)
                );
              }
            }}
            onOpenAuth={() => setIsAuthModalOpen(true)}
            authModalOpen={isAuthModalOpen}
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
            onOpenAuth={() => setIsAuthModalOpen(true)}
            onToggleWishlist={(pId) => {
              const current = findRankByIdOrAlias(userRanks, pId);
              const newStatus = current === 'wishlist' ? 'unranked' : 'wishlist';
              handleUpdateRank(pId, newStatus);
            }}
            onOpenProductDetail={(p) => handleOpenProductDetail(p)}
            onToggleCompare={handleToggleCompare}
            onOpenPublicLibrary={handleNavigateToPublicLibrary}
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
        currentStatus={quickActionProduct ? findRankByIdOrAlias(userRanks, quickActionProduct.id) || 'unranked' : 'unranked'}
        isOwned={quickActionProduct ? isProductIdInListOrAlias(ownedProductIds, quickActionProduct.id) : false}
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
        onShelfUpdated={() => {
          libraryDirtyScopeRef.current = activeScope;
          setShelvesState({ scope: activeScope, data: zawqStore.getShelves() });
        }}
        onShelfMutation={handleShelfMutation}
      />

      {/* PRODUCT DETAIL MODAL */}
      <ProductDetailModal
        isOpen={Boolean(detailProduct)}
        product={detailProduct}
        status={detailProduct ? findRankByIdOrAlias(userRanks, detailProduct.id) || 'unranked' : 'unranked'}
        onClose={() => setDetailProduct(null)}
        onToggleWishlist={(pId) => {
          const newStatus = findRankByIdOrAlias(userRanks, pId) === 'wishlist' ? 'unranked' : 'wishlist';
          handleUpdateRank(pId, newStatus);
        }}
        onUpdateRank={handleUpdateRank}
        allProducts={products}
        onSelectProduct={handleOpenProductDetail}
        tasteDna={tasteDna}
        ownedProductIds={ownedProductIds}
        productMeta={detailProduct ? getProductMeta(detailProduct.id, libraryMeta, activeScope) : undefined}
        onToggleOwned={handleToggleOwned}
        onSaveNote={handleSaveNote}
        onAddLog={handleAddLog}
        onDeleteLog={handleDeleteLog}
        onOpenEducation={(p) => {
          setEducationFocusProduct(p);
          setIsEducationOpen(true);
          trackEvent('education_viewed', p.category, activeScope);
        }}
        isAuthenticated={isAuthenticated}
        onOpenAuth={() => setIsAuthModalOpen(true)}
        cartItemsCount={codCartSummary.totalUnits}
        quantityInCart={
          detailProduct
            ? codCartSummary.items.find((i) => areEquivalentProductIds(i.productId, detailProduct.id))
                ?.quantity ?? 0
            : 0
        }
        verifiedInventory={
          detailProduct
            ? lookupInventorySummaryForProduct(publicInventoryMap, detailProduct.id)
            : null
        }
        inventoryAvailabilityLoaded={inventoryAvailabilityLoaded}
        onAddToCart={handleAddToCodCart}
        onOpenCart={() => {
          setDetailProduct(null);
          setIsCartDrawerOpen(true);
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
        isAuthenticated={isAuthenticated}
        onOpenAuth={() => setIsAuthModalOpen(true)}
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
          const targetScope = activeScope;
          const saved = saveTasteDNA(updated, targetScope);
          tasteDnaRef.current = { scope: targetScope, data: saved };
          setTasteDnaState({ scope: targetScope, data: saved });
          if (activeUid && profileSyncedRef.current && targetScope === resolveUserScope(activeUid)) {
            syncTasteDnaToFirestore(activeUid, saved).catch((err) =>
              console.warn('Taste DNA auto-save cloud sync note:', err)
            );
          }
        }}
        onSaveProfile={(updated) => {
          const targetScope = activeScope;
          const saved = saveTasteDNA(updated, targetScope);
          tasteDnaRef.current = { scope: targetScope, data: saved };
          setTasteDnaState({ scope: targetScope, data: saved });
          if (activeUid && profileSyncedRef.current && targetScope === resolveUserScope(activeUid)) {
            syncTasteDnaToFirestore(activeUid, saved).catch((err) =>
              console.warn('Taste DNA save cloud sync note:', err)
            );
          }
          trackEvent('taste_dna_completed', undefined, targetScope);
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
          const targetScope = activeScope;
          const fresh = resetTasteDNA(targetScope);
          tasteDnaRef.current = { scope: targetScope, data: fresh };
          setTasteDnaState({ scope: targetScope, data: fresh });
          setDismissedDailyState({ scope: targetScope, data: [] });
          if (activeUid && profileSyncedRef.current && targetScope === resolveUserScope(activeUid)) {
            resetTasteDnaInFirestore(activeUid).catch((err) =>
              console.warn('Taste DNA reset cloud sync note:', err)
            );
          }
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
          const targetScope = activeScope;
          const saved = saveTasteDNA(updated, targetScope);
          tasteDnaRef.current = { scope: targetScope, data: saved };
          setTasteDnaState({ scope: targetScope, data: saved });
          if (activeUid && profileSyncedRef.current && targetScope === resolveUserScope(activeUid)) {
            syncTasteDnaToFirestore(activeUid, saved).catch((err) =>
              console.warn('Taste DNA onboarding auto-save cloud sync note:', err)
            );
          }
        }}
        onSkipProfile={(updated) => {
          const targetScope = activeScope;
          const saved = saveTasteDNA(updated, targetScope);
          tasteDnaRef.current = { scope: targetScope, data: saved };
          setTasteDnaState({ scope: targetScope, data: saved });
          if (activeUid && profileSyncedRef.current && targetScope === resolveUserScope(activeUid)) {
            syncTasteDnaToFirestore(activeUid, saved).catch((err) =>
              console.warn('Taste DNA onboarding skip cloud sync note:', err)
            );
          }
        }}
        onSaveProfile={(updated) => {
          const targetScope = activeScope;
          const saved = saveTasteDNA(updated, targetScope);
          tasteDnaRef.current = { scope: targetScope, data: saved };
          setTasteDnaState({ scope: targetScope, data: saved });
          if (activeUid && profileSyncedRef.current && targetScope === resolveUserScope(activeUid)) {
            syncTasteDnaToFirestore(activeUid, saved).catch((err) =>
              console.warn('Taste DNA onboarding save cloud sync note:', err)
            );
          }
          trackEvent('taste_dna_completed', undefined, targetScope);
          setToast({
            message: language === 'ar' ? 'تم تحديث بصمة ذوقكِ' : 'Taste DNA updated',
            submessage: language === 'ar'
              ? 'ستنعكس التفضيلات فوراً على ترشيحات الصفحة الرئيسية'
              : 'Your discovery paths now reflect your preferences',
          });
        }}
        onResetTasteDNA={() => {
          const targetScope = activeScope;
          const fresh = resetTasteDNA(targetScope);
          tasteDnaRef.current = { scope: targetScope, data: fresh };
          setTasteDnaState({ scope: targetScope, data: fresh });
          setDismissedDailyState({ scope: targetScope, data: [] });
          if (activeUid && profileSyncedRef.current && targetScope === resolveUserScope(activeUid)) {
            resetTasteDnaInFirestore(activeUid).catch((err) =>
              console.warn('Taste DNA onboarding reset cloud sync note:', err)
            );
          }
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

      {/* AUTH MODAL */}
      <AuthModal
        isOpen={isAuthModalOpen}
        onClose={() => setIsAuthModalOpen(false)}
        onSuccess={() => {
          setToast({
            message: language === 'ar' ? 'تم تسجيل الدخول بنجاح! ✨' : 'Welcome to Zawq! ✨',
            submessage:
              language === 'ar'
                ? 'تم ربط حسابكِ ومكتبتكِ الشخصية.'
                : 'Your account is active.',
          });
        }}
        language={language}
        theme={theme}
      />

      {/* GUEST DATA MIGRATION PROMPT MODAL (Explicit Merge vs Keep Separate) */}
      {guestMigrationSummary && guestMigrationSummary.requiresPrompt && isAuthenticated && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
          <div
            className={`w-full max-w-md rounded-3xl p-6 border shadow-2xl space-y-4 font-arabic ${
              isDark
                ? 'bg-[#0E162E] border-[#D4AF37]/40 text-[#F5F5F0]'
                : 'bg-white border-[#E5E5DF] text-[#0A1128]'
            }`}
          >
            <div className="flex items-start justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div className="w-10 h-10 rounded-2xl bg-[#D4AF37]/15 border border-[#D4AF37]/30 flex items-center justify-center text-[#D4AF37] shrink-0">
                  <Sparkles className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold">
                    {language === 'ar' ? 'نقل نشاطكِ كزائرة إلى حسابكِ؟' : 'Transfer Guest Activity to Your Account?'}
                  </h3>
                  <p className={`text-xs ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                    {language === 'ar'
                      ? 'وجدنا تفضيلات ومحفوظات مسجلة قبل تسجيل الدخول على هذا المتصفح.'
                      : 'We found items saved during your guest session on this browser.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                disabled={isGuestMigrationBusy}
                onClick={() => handleGuestMigrationChoice('keep_separate')}
                aria-label={language === 'ar' ? 'إغلاق' : 'Close'}
                className="p-1.5 rounded-lg text-slate-400 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div
              className={`p-3.5 rounded-2xl border text-xs space-y-1.5 ${
                isDark ? 'bg-[#090F24] border-slate-800 text-slate-300' : 'bg-[#FAF9F5] border-[#E5E5DF] text-slate-700'
              }`}
            >
              {guestMigrationSummary.ranksCount > 0 && (
                <div className="flex items-center justify-between">
                  <span>{language === 'ar' ? 'تقييمات وقائمة الرغبات' : 'Saved ranks & wishlist'}</span>
                  <span className="font-mono font-bold text-[#D4AF37]">{guestMigrationSummary.ranksCount}</span>
                </div>
              )}
              {guestMigrationSummary.shelvesCount > 0 && (
                <div className="flex items-center justify-between">
                  <span>{language === 'ar' ? 'مجموعات مخصصة' : 'Custom shelves'}</span>
                  <span className="font-mono font-bold text-[#D4AF37]">{guestMigrationSummary.shelvesCount}</span>
                </div>
              )}
              {guestMigrationSummary.metaCount > 0 && (
                <div className="flex items-center justify-between">
                  <span>{language === 'ar' ? 'ملاحظات ومنتجات مملوكة' : 'Notes & owned records'}</span>
                  <span className="font-mono font-bold text-[#D4AF37]">{guestMigrationSummary.metaCount}</span>
                </div>
              )}
              {guestMigrationSummary.hasTasteDna && (
                <div className="flex items-center justify-between">
                  <span>{language === 'ar' ? 'بصمة الجمال (Taste DNA)' : 'Taste DNA preferences'}</span>
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                </div>
              )}
              {guestMigrationSummary.advisorSessionsCount > 0 && (
                <div className="flex items-center justify-between">
                  <span>{language === 'ar' ? 'جلسات المستشارة الذكية' : 'Beauty advisor sessions'}</span>
                  <span className="font-mono font-bold text-[#D4AF37]">{guestMigrationSummary.advisorSessionsCount}</span>
                </div>
              )}
            </div>

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-2 pt-1">
              <button
                type="button"
                disabled={isGuestMigrationBusy}
                onClick={() => handleGuestMigrationChoice('keep_separate')}
                className={`px-4 py-2.5 rounded-xl border text-xs font-semibold cursor-pointer ${
                  isDark
                    ? 'border-slate-700 text-slate-300 hover:text-white'
                    : 'border-[#D5D5CE] text-slate-700 bg-white'
                }`}
              >
                {language === 'ar' ? 'إبقاؤها منفصلة' : 'Keep Separate'}
              </button>
              <button
                type="button"
                disabled={isGuestMigrationBusy}
                onClick={() => handleGuestMigrationChoice('merge')}
                className="px-4 py-2.5 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E2C366] text-slate-950 font-bold text-xs shadow-md cursor-pointer disabled:opacity-60"
              >
                {isGuestMigrationBusy
                  ? language === 'ar'
                    ? 'جاري النقل والمزامنة...'
                    : 'Transferring...'
                  : language === 'ar'
                  ? 'نقل إلى حسابي الآن'
                  : 'Transfer to Account'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* PENDING ACCOUNT DELETION RECOVERY OVERLAY */}
      {isAuthenticated && pendingDeletionState.status !== 'none' && currentTab !== 'profile' && (() => {
        const hasPasswordProvider = Boolean(
          firebaseUser?.providerData?.some((p) => p?.providerId === 'password')
        );
        const hasGoogleProvider = Boolean(
          firebaseUser?.providerData?.some((p) => p?.providerId === 'google.com')
        );
        const hasSupportedProvider = hasPasswordProvider || hasGoogleProvider;
        const passwordReady = !hasPasswordProvider || pendingDeletePassword.length > 0;
        return (
          <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4">
            <div
              className={`w-full max-w-md rounded-3xl border p-6 space-y-4 shadow-2xl ${
                isDark ? 'bg-[#0F172A] border-rose-500/40 text-white' : 'bg-white border-rose-200 text-slate-900'
              }`}
              dir={language === 'ar' ? 'rtl' : 'ltr'}
            >
              <h3 className="text-base font-bold text-rose-500">
                {pendingDeletionState.status === 'auth_pending'
                  ? language === 'ar'
                    ? 'إتمام حذف حساب المصادقة'
                    : 'Complete Pending Account Deletion'
                  : language === 'ar'
                  ? 'استكمال تنظيف بيانات الحساب'
                  : 'Resume Interrupted Account Deletion'}
              </h3>
              <p className={`text-xs leading-relaxed ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                {pendingDeletionState.status === 'auth_pending'
                  ? language === 'ar'
                    ? 'تم مسح بياناتكِ المحفوظة بالفعل. أعيدي تأكيد هويتكِ لإزالة حساب تسجيل الدخول نهائياً دون إعادة إنشاء الملف الشخصي.'
                    : 'Your account data has already been deleted. Re-authenticate below to finish deleting your sign-in account cleanly.'
                  : language === 'ar'
                  ? 'توقفت عملية حذف الحساب قبل اكتمالها. أعيدي المحاولة أدناه لاستكمال المسح بأمان.'
                  : 'Your previous account deletion did not complete. Re-authenticate below to safely finish removing your data and account.'}
              </p>
              {(pendingDeleteError || pendingDeletionState.error) && (
                <p className="text-xs text-rose-400">
                  {pendingDeleteError || pendingDeletionState.error}
                </p>
              )}
              {hasPasswordProvider && (
                <input
                  type="password"
                  value={pendingDeletePassword}
                  onChange={(e) => setPendingDeletePassword(e.target.value)}
                  placeholder={language === 'ar' ? 'كلمة المرور الحالية' : 'Current password'}
                  autoComplete="current-password"
                  dir="ltr"
                  className={`w-full text-xs px-3 py-2.5 rounded-xl border focus:outline-none focus:border-rose-500 ${
                    isDark ? 'bg-[#090F24] border-slate-700 text-white' : 'bg-[#FAF9F5] border-slate-300 text-slate-900'
                  }`}
                />
              )}
              {!hasSupportedProvider && (
                <p className="text-xs text-amber-500">
                  {language === 'ar'
                    ? 'إعادة التحقق داخل التطبيق تدعم حسابات البريد الإلكتروني وGoogle فقط.'
                    : 'In-app re-authentication only supports Email/Password and Google accounts.'}
                </p>
              )}
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => logout()}
                  className={`px-3.5 py-2 rounded-xl border text-xs font-semibold cursor-pointer ${
                    isDark ? 'border-slate-700 text-slate-300' : 'border-slate-300 text-slate-700'
                  }`}
                >
                  {language === 'ar' ? 'تسجيل الخروج' : 'Sign Out'}
                </button>
                <button
                  type="button"
                  disabled={pendingDeleteBusy || !passwordReady || !hasSupportedProvider}
                  onClick={async () => {
                    setPendingDeleteBusy(true);
                    setPendingDeleteError(null);
                    try {
                      const res = await completePendingAccountDeletion({
                        currentPassword: hasPasswordProvider ? pendingDeletePassword : undefined,
                      });
                      if (!res.ok) {
                        setPendingDeleteError(res.error || 'Could not complete deletion.');
                      } else {
                        setPendingDeletePassword('');
                      }
                    } finally {
                      setPendingDeleteBusy(false);
                    }
                  }}
                  className="px-4 py-2 rounded-xl bg-rose-600 text-white font-bold text-xs cursor-pointer disabled:opacity-40 hover:bg-rose-700"
                >
                  {pendingDeleteBusy
                    ? language === 'ar'
                      ? 'جارٍ الإتمام...'
                      : 'Completing...'
                    : language === 'ar'
                    ? 'إتمام الحذف الآن'
                    : 'Finish Deletion'}
                </button>
              </div>
            </div>
          </div>
        );
      })()}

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
          isSocialTab={currentTab === 'community'}
        />
      )}

      {/* FLOATING FULL-SIZE COD SHOPPING BAG */}
      {currentTab !== 'rank' && (
        <CartFloatingBar
          totalUnits={codCartSummary.totalUnits}
          subtotalEgp={codCartSummary.subtotalEgp}
          hasIneligibleItems={codCartSummary.ineligibleItems.length > 0}
          onOpenCart={() => setIsCartDrawerOpen(true)}
          language={language}
          hasCompareBar={selectedCompareProducts.length > 0}
          isSocialTab={currentTab === 'community'}
        />
      )}

      {/* FULL-SIZE COD CHECKOUT DRAWER */}
      <CartCheckoutDrawer
        isOpen={isCartDrawerOpen}
        onClose={() => setIsCartDrawerOpen(false)}
        cartSummary={codCartSummary}
        onUpdateQuantity={handleUpdateCodCartQuantity}
        onRemoveItem={handleRemoveCodCartItem}
        onClearCart={handleClearCodCart}
        isAuthenticated={isAuthenticated}
        defaultFullName={userProfile.isGuest ? '' : userProfile.name}
        onOpenAuth={() => {
          setIsCartDrawerOpen(false);
          setIsAuthModalOpen(true);
        }}
        onOrderCreated={() => void refreshPublicInventoryAvailability()}
        onRefreshInventory={refreshPublicInventoryAvailability}
        language={language}
        theme={theme}
      />

      {/* COMPARE MODAL (2-3 Products Smart Side-by-side comparison) */}
      <CompareModal
        isOpen={isCompareModalOpen}
        onClose={() => setIsCompareModalOpen(false)}
        selectedProducts={selectedCompareProducts}
        allProducts={products}
        onSelectProductAt={(index, p) => {
          const canonicalId = resolveCanonicalProductId(p.id);
          setCompareProductIds((prev) => {
            const base =
              prev.length >= 2
                ? [...prev]
                : [
                    selectedCompareProducts[0]?.id || products[0]?.id || '',
                    selectedCompareProducts[1]?.id || products[1]?.id || '',
                  ].filter(Boolean);
            const filtered = base.map((id, i) => (i === index ? canonicalId : id));
            const seen = new Set<string>();
            return filtered
              .filter((id) => {
                const c = resolveCanonicalProductId(id);
                if (seen.has(c)) return false;
                seen.add(c);
                return true;
              })
              .slice(0, 3);
          });
        }}
        onAddProduct={(p) => {
          const canonicalId = resolveCanonicalProductId(p.id);
          setCompareProductIds((prev) => {
            const base =
              prev.length >= 2
                ? [...prev]
                : [
                    selectedCompareProducts[0]?.id || products[0]?.id || '',
                    selectedCompareProducts[1]?.id || products[1]?.id || '',
                  ].filter(Boolean);
            if (base.some((id) => areEquivalentProductIds(id, canonicalId))) return base.slice(0, 3);
            return [...base, canonicalId].slice(0, 3);
          });
        }}
        onRemoveProductAt={(index) => {
          setCompareProductIds((prev) => prev.filter((_, idx) => idx !== index));
        }}
        onToggleWishlist={(pId) => {
          const current = findRankByIdOrAlias(userRanks, pId);
          handleUpdateRank(pId, current === 'wishlist' ? 'unranked' : 'wishlist');
        }}
        userRanks={userRanks}
        isAuthenticated={isAuthenticated}
        onOpenAuth={() => setIsAuthModalOpen(true)}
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
              {language === 'ar' ? 'مستشارة زوق' : 'ZAWQ Beauty Advisor'}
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
