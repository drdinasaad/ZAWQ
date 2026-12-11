import React, { useState, useEffect } from 'react';
import {
  LayoutDashboard,
  Package,
  ShoppingCart,
  MessageSquare,
  BarChart3,
  TrendingUp,
  FileText,
  Sparkles,
  Search,
  Bell,
  Plus,
  Trash2,
  CheckCircle2,
  XCircle,
  ExternalLink,
  ChevronLeft,
  ChevronRight,
  Download,
  Filter,
  LogOut,
  Shield,
  Layers,
  Sprout,
  Users,
  Check,
  Edit2,
  RefreshCw,
  Clock,
  ThumbsUp,
  Heart,
  Ban,
  ArrowUpRight,
  Eye,
  Truck,
  Phone,
  MapPin,
  AlertTriangle,
  Loader2,
  Building2,
  Boxes,
  ShieldCheck,
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { zawqStore, AdminReview } from '../services/store';
import {
  CodOrder,
  CodShippingConfig,
  InventoryBatch,
  InventoryMovement,
  InventoryReservation,
  Product,
  ReturnInspectionRecord,
  Supplier,
} from '../types';
import { AddProductModal } from './AddProductModal';
import { EditProductModal } from './EditProductModal';
import { FirebaseSyncModal } from './FirebaseSyncModal';
import { SuppliersTab } from './SuppliersTab';
import { InventoryTab } from './InventoryTab';
import { BulkEnrichmentTab } from './BulkEnrichmentTab';
import { auth, subscribeToProductsFromFirestore } from '../services/firebase';
import { isVerifiedAffiliateUrl, sanitizeImageUrl, sanitizeMerchantUrl } from '../services/catalogSanitizer';
import { resolveCanonicalProductId } from '../services/productIdentity';
import { LOW_STOCK_THRESHOLD_UNITS } from '../shared/inventoryConstants';
import {
  ALLOWED_ORDER_STATUS_TRANSITIONS,
  COD_ORDER_STATUSES,
  COD_STATUS_LABELS,
  CodOrderStatus,
  PENDING_COD_ORDER_STATUSES,
} from '../shared/orderConstants';
import {
  fetchAdminCodOrders,
  fetchCodShippingConfig,
  OrdersListResult,
  updateAdminCodOrderStatus,
  updateAdminCodShippingConfig,
  UpdateOrderStatusResult,
} from '../services/orderApiService';
import {
  AdminInventoryOverviewResult,
  AdminInventoryOverviewStats,
  fetchAdminInventoryOverview,
  fetchAdminSuppliers,
  SuppliersListResult,
} from '../services/inventoryApiService';

type AdminTab =
  | 'overview'
  | 'products'
  | 'bulk-enrichment'
  | 'suppliers'
  | 'inventory'
  | 'orders'
  | 'reviews'
  | 'analytics'
  | 'taste-insights'
  | 'market-reports'
  | 'ai-insights';

interface AdminDashboardProps {
  onLogout: () => void;
  onExitToStore: () => void;
  initialTab?: AdminTab;
  initialCodOrders?: CodOrder[];
  initialSuppliers?: Supplier[];
  initialInventoryOverview?: {
    overview: AdminInventoryOverviewStats;
    batches: InventoryBatch[];
    movements: InventoryMovement[];
    reservations: InventoryReservation[];
    returnInspections: ReturnInspectionRecord[];
  } | null;
  loadOrdersImpl?: () => Promise<OrdersListResult>;
  loadSuppliersImpl?: () => Promise<SuppliersListResult>;
  loadInventoryOverviewImpl?: () => Promise<AdminInventoryOverviewResult>;
  updateOrderStatusImpl?: (
    orderId: string,
    payload: { status: CodOrderStatus; note?: string; trackingNumber?: string }
  ) => Promise<UpdateOrderStatusResult>;
}

const ORDER_STATUS_BADGE_CLASSES: Record<CodOrderStatus, string> = {
  pending_confirmation: 'bg-amber-50 text-amber-800 border border-amber-200',
  confirmed: 'bg-sky-50 text-sky-800 border border-sky-200',
  preparing: 'bg-indigo-50 text-indigo-800 border border-indigo-200',
  shipped: 'bg-blue-50 text-blue-700 border border-blue-200',
  delivered: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
  cancelled: 'bg-rose-50 text-rose-700 border border-rose-200',
  returned: 'bg-slate-100 text-slate-700 border border-slate-200',
};

export const AdminDashboard: React.FC<AdminDashboardProps> = ({
  onLogout,
  onExitToStore,
  initialTab = 'overview',
  initialCodOrders,
  initialSuppliers,
  initialInventoryOverview,
  loadOrdersImpl,
  loadSuppliersImpl,
  loadInventoryOverviewImpl,
  updateOrderStatusImpl,
}) => {
  const [activeTab, setActiveTab] = useState<AdminTab>(initialTab);
  const [products, setProducts] = useState<Product[]>(zawqStore.getProducts());
  const [orders, setOrders] = useState<CodOrder[]>(initialCodOrders ?? []);
  const [ordersLoading, setOrdersLoading] = useState<boolean>(false);
  const [ordersError, setOrdersError] = useState<string | null>(null);
  const [ordersIamLimitation, setOrdersIamLimitation] = useState<boolean>(false);
  const [orderStatusFilter, setOrderStatusFilter] = useState<'all' | CodOrderStatus>('all');
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(
    initialCodOrders && initialCodOrders.length > 0 ? initialCodOrders[0].id : null
  );
  const [draftStatus, setDraftStatus] = useState<CodOrderStatus>('pending_confirmation');
  const [draftTrackingNumber, setDraftTrackingNumber] = useState<string>('');
  const [draftStatusNote, setDraftStatusNote] = useState<string>('');
  const [updatingOrderId, setUpdatingOrderId] = useState<string | null>(null);

  const [suppliers, setSuppliers] = useState<Supplier[]>(initialSuppliers ?? []);
  const [inventoryOverview, setInventoryOverview] = useState<AdminInventoryOverviewStats | null>(
    initialInventoryOverview?.overview ?? null
  );
  const [inventoryProductFilter, setInventoryProductFilter] = useState<string>('');
  const [editingProduct, setEditingProduct] = useState<Product | null>(null);

  const [shippingConfig, setShippingConfig] = useState<CodShippingConfig | null>(null);
  const [shippingFeeDraft, setShippingFeeDraft] = useState<string>('65');
  const [codEnabledDraft, setCodEnabledDraft] = useState<boolean>(true);
  const [shippingSaving, setShippingSaving] = useState<boolean>(false);

  const [reviews, setReviews] = useState<AdminReview[]>(zawqStore.getReviews());
  const [searchQuery, setSearchQuery] = useState('');
  const [brandFilter, setBrandFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('All');
  const [isAddProductOpen, setIsAddProductOpen] = useState(false);
  const [isFirebaseSyncOpen, setIsFirebaseSyncOpen] = useState(false);
  const [toastMessage, setToastMessage] = useState<string | null>(null);

  // Brand Report Modal state
  const [showBrandReportModal, setShowBrandReportModal] = useState(false);
  const [selectedReportBrand, setSelectedReportBrand] = useState('The Ordinary');

  // Pagination for products
  const [currentPage, setCurrentPage] = useState(1);
  const itemsPerPage = 7;

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

  const loadLiveCodOrders = React.useCallback(async () => {
    setOrdersLoading(true);
    setOrdersError(null);
    setOrdersIamLimitation(false);
    const loader = loadOrdersImpl ?? (() => fetchAdminCodOrders());
    const res = await loader();
    if (res.ok) {
      setOrders(res.orders);
      setSelectedOrderId((prev) =>
        prev && res.orders.some((o) => o.id === prev)
          ? prev
          : res.orders[0]?.id ?? null
      );
    } else {
      setOrdersError(res.messageEn || 'Failed to load live COD orders.');
      setOrdersIamLimitation(Boolean(res.iamLimitation));
    }
    setOrdersLoading(false);
  }, [loadOrdersImpl]);

  const loadLiveSuppliers = React.useCallback(async () => {
    const loader = loadSuppliersImpl ?? (() => fetchAdminSuppliers());
    const res = await loader();
    if (res.ok) {
      setSuppliers(res.suppliers);
    }
  }, [loadSuppliersImpl]);

  const loadLiveInventoryOverview = React.useCallback(async () => {
    const loader = loadInventoryOverviewImpl ?? (() => fetchAdminInventoryOverview());
    const res = await loader();
    if (res.ok && res.overview) {
      setInventoryOverview(res.overview);
    }
  }, [loadInventoryOverviewImpl]);

  const loadLiveShippingConfig = React.useCallback(async () => {
    const res = await fetchCodShippingConfig();
    if (res.ok && res.shippingConfig) {
      setShippingConfig(res.shippingConfig);
      setShippingFeeDraft(String(res.shippingConfig.shippingFeeEgp));
      setCodEnabledDraft(res.shippingConfig.codEnabled);
    }
  }, []);

  useEffect(() => {
    const unsubStore = zawqStore.subscribe(() => {
      setProducts(zawqStore.getProducts());
      setReviews(zawqStore.getReviews());
    });

    const unsubFirestore = subscribeToProductsFromFirestore((firestoreProducts) => {
      if (firestoreProducts && firestoreProducts.length > 0) {
        zawqStore.syncProducts(firestoreProducts);
        setProducts(zawqStore.getProducts());
      }
    });

    return () => {
      unsubStore();
      unsubFirestore();
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }
    if (initialCodOrders === undefined && (loadOrdersImpl || auth.currentUser)) {
      void loadLiveCodOrders();
      void loadLiveShippingConfig();
    }
    if (initialSuppliers === undefined && (loadSuppliersImpl || auth.currentUser)) {
      void loadLiveSuppliers();
    }
    if (initialInventoryOverview === undefined && (loadInventoryOverviewImpl || auth.currentUser)) {
      void loadLiveInventoryOverview();
    }
  }, [
    initialCodOrders,
    initialSuppliers,
    initialInventoryOverview,
    loadOrdersImpl,
    loadSuppliersImpl,
    loadInventoryOverviewImpl,
    loadLiveCodOrders,
    loadLiveSuppliers,
    loadLiveInventoryOverview,
    loadLiveShippingConfig,
  ]);

  const selectedOrder = React.useMemo(
    () => orders.find((o) => o.id === selectedOrderId) ?? null,
    [orders, selectedOrderId]
  );

  useEffect(() => {
    if (selectedOrder) {
      setDraftStatus(selectedOrder.status);
      setDraftTrackingNumber(selectedOrder.trackingNumber || '');
      setDraftStatusNote('');
    }
  }, [selectedOrder?.id, selectedOrder?.status, selectedOrder?.trackingNumber]);

  const pendingOrdersCount = React.useMemo(
    () => orders.filter((o) => PENDING_COD_ORDER_STATUSES.has(o.status)).length,
    [orders]
  );

  const filteredOrders = React.useMemo(() => {
    return orders.filter((order) => {
      if (orderStatusFilter !== 'all' && order.status !== orderStatusFilter) {
        return false;
      }
      if (!searchQuery.trim()) return true;
      const q = searchQuery.trim().toLowerCase();
      return (
        order.orderNumber.toLowerCase().includes(q) ||
        order.customer.fullName.toLowerCase().includes(q) ||
        order.customer.phone.toLowerCase().includes(q) ||
        order.customer.governorateEn.toLowerCase().includes(q) ||
        order.customer.governorateAr.toLowerCase().includes(q) ||
        order.customer.city.toLowerCase().includes(q) ||
        order.items.some(
          (it) =>
            it.productName.toLowerCase().includes(q) ||
            it.brand.toLowerCase().includes(q)
        )
      );
    });
  }, [orders, orderStatusFilter, searchQuery]);

  const handleDeleteProduct = (id: string, name: string) => {
    if (confirm(`Are you sure you want to delete ${name}?`)) {
      zawqStore.deleteProduct(id);
      showToast(`Deleted ${name} from catalog`);
    }
  };

  const handleApproveReview = (id: string) => {
    zawqStore.approveReview(id);
    confetti({ particleCount: 40, spread: 50, origin: { y: 0.6 } });
    showToast('Review approved successfully!');
  };

  const handleDeleteReview = (id: string) => {
    if (confirm('Delete this user review?')) {
      zawqStore.deleteReview(id);
      showToast('Review removed.');
    }
  };

  const handleUpdateOrderStatus = async (
    orderId: string,
    nextStatus: CodOrderStatus,
    trackingNumber?: string,
    note?: string
  ) => {
    setUpdatingOrderId(orderId);
    const updater =
      updateOrderStatusImpl ??
      ((id: string, body: { status: CodOrderStatus; note?: string; trackingNumber?: string }) =>
        updateAdminCodOrderStatus(id, body));

    const res = await updater(orderId, {
      status: nextStatus,
      ...(trackingNumber !== undefined ? { trackingNumber: trackingNumber.trim() } : {}),
      ...(note && note.trim() ? { note: note.trim() } : {}),
    });
    setUpdatingOrderId(null);

    if (!res.ok || !res.order) {
      showToast(res.messageEn || 'Failed to update order status.');
      return;
    }

    setOrders((prev) => prev.map((o) => (o.id === res.order!.id ? res.order! : o)));
    setDraftStatusNote('');
    showToast(`Order ${res.order.orderNumber} updated to ${COD_STATUS_LABELS[res.order.status].en}`);
  };

  const handleSaveShippingConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsedFee = Number(shippingFeeDraft);
    if (!Number.isFinite(parsedFee) || parsedFee < 0 || parsedFee > 10000) {
      showToast('Enter a valid shipping fee between 0 and 10000 EGP.');
      return;
    }
    setShippingSaving(true);
    const res = await updateAdminCodShippingConfig({
      shippingFeeEgp: parsedFee,
      codEnabled: codEnabledDraft,
    });
    setShippingSaving(false);
    if (!res.ok || !res.shippingConfig) {
      showToast(res.messageEn || 'Could not save shipping configuration.');
      return;
    }
    setShippingConfig(res.shippingConfig);
    showToast(`Shipping fee updated to ${res.shippingConfig.shippingFeeEgp} EGP`);
  };

  const getVerifiedBatchUnits = React.useCallback(
    (productId: string): number | null => {
      if (!inventoryOverview) return null;
      const canonical = resolveCanonicalProductId(productId);
      if (typeof inventoryOverview.availableUnitsByProduct[productId] === 'number') {
        return inventoryOverview.availableUnitsByProduct[productId];
      }
      if (typeof inventoryOverview.availableUnitsByProduct[canonical] === 'number') {
        return inventoryOverview.availableUnitsByProduct[canonical];
      }
      return 0;
    },
    [inventoryOverview]
  );

  const navigateToProductBatches = React.useCallback((productId: string) => {
    setInventoryProductFilter(productId);
    setActiveTab('inventory');
  }, []);

  // Filtered Products
  const filteredProducts = products.filter((p) => {
    if (brandFilter !== 'All' && p.brand !== brandFilter) return false;
    const isInStock = p.availabilityStatus === 'in_stock' || p.inStock === true;
    const isOutOfStock = p.availabilityStatus === 'out_of_stock' || p.inStock === false;
    if (statusFilter === 'Active' && !isInStock) return false;
    if (statusFilter === 'Out of Stock' && !isOutOfStock) return false;
    if (statusFilter === 'Unverified' && (isInStock || isOutOfStock)) return false;
    if (statusFilter === 'Price Verified' && !(p.priceVerified && p.priceSource)) return false;
    if (statusFilter === 'Estimated Price' && Boolean(p.priceVerified && p.priceSource)) return false;
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return (
      p.name.toLowerCase().includes(q) ||
      p.brand.toLowerCase().includes(q) ||
      p.id.toLowerCase().includes(q)
    );
  });

  const totalPages = Math.ceil(filteredProducts.length / itemsPerPage) || 1;
  const paginatedProducts = filteredProducts.slice(
    (currentPage - 1) * itemsPerPage,
    currentPage * itemsPerPage
  );

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-slate-800 flex font-sans antialiased">
      {/* Toast Notification */}
      {toastMessage && (
        <div className="fixed top-5 end-4 sm:end-5 z-50 max-w-[calc(100vw-2rem)] bg-slate-900 text-white px-4 py-2.5 rounded-xl shadow-xl text-xs font-semibold flex items-center gap-2 animate-in slide-in-from-top-3">
          <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
          <span>{toastMessage}</span>
        </div>
      )}

      {/* LEFT SIDEBAR matching Zawq_Product_Dashboard_Modal0_ad2c51ce.png */}
      <aside className="w-64 bg-white border-r border-slate-200 flex flex-col justify-between shrink-0 hidden md:flex">
        <div>
          {/* Brand header */}
          <div className="h-18 px-6 flex items-center gap-2 border-b border-slate-100">
            <button onClick={onExitToStore} className="flex items-baseline gap-1 group text-left cursor-pointer">
              <span className="font-serif-brand text-2xl font-bold tracking-tight text-slate-900">
                Zawq<span className="text-[#D4AF37]">.</span>
              </span>
              <span className="text-[10px] text-slate-400 font-arabic ml-1">ذوق</span>
            </button>
            <span className="text-[10px] ml-auto px-2 py-0.5 rounded-md bg-amber-50 text-amber-800 font-bold border border-amber-200">
              Admin
            </span>
          </div>

          {/* Navigation Links */}
          <nav className="p-4 space-y-1 text-xs font-medium text-slate-600">
            <button
              onClick={() => setActiveTab('overview')}
              className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl transition-all cursor-pointer ${
                activeTab === 'overview'
                  ? 'bg-slate-900 text-white font-bold shadow-sm'
                  : 'hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              <LayoutDashboard className="w-4 h-4" />
              <span>Overview</span>
            </button>

            <button
              onClick={() => setActiveTab('products')}
              className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl transition-all cursor-pointer ${
                activeTab === 'products'
                  ? 'bg-slate-900 text-white font-bold shadow-sm'
                  : 'hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              <Package className="w-4 h-4" />
              <span>Products</span>
              <span className="ml-auto text-[10px] px-1.5 py-0.2 rounded-full bg-slate-100 text-slate-600 font-mono">
                {products.length}
              </span>
            </button>

            <button
              type="button"
              data-testid="admin-nav-bulk-enrichment"
              onClick={() => setActiveTab('bulk-enrichment')}
              className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl transition-all cursor-pointer ${
                activeTab === 'bulk-enrichment'
                  ? 'bg-slate-900 text-white font-bold shadow-sm'
                  : 'hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              <Sparkles className="w-4 h-4 text-sky-600" />
              <span>OBF Enrichment</span>
            </button>

            <button
              onClick={() => setActiveTab('suppliers')}
              className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl transition-all cursor-pointer ${
                activeTab === 'suppliers'
                  ? 'bg-slate-900 text-white font-bold shadow-sm'
                  : 'hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              <Building2 className="w-4 h-4" />
              <span>Suppliers</span>
              <span className="ml-auto text-[10px] px-1.5 py-0.2 rounded-full bg-slate-100 text-slate-600 font-mono">
                {suppliers.length}
              </span>
            </button>

            <button
              onClick={() => setActiveTab('inventory')}
              className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl transition-all cursor-pointer ${
                activeTab === 'inventory'
                  ? 'bg-slate-900 text-white font-bold shadow-sm'
                  : 'hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              <Boxes className="w-4 h-4" />
              <span>Inventory</span>
              <span className="ml-auto text-[10px] px-1.5 py-0.2 rounded-full bg-emerald-50 text-emerald-700 font-bold font-mono">
                {inventoryOverview ? inventoryOverview.totalAvailableUnits : '—'}
              </span>
            </button>

            <button
              onClick={() => setActiveTab('orders')}
              className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl transition-all cursor-pointer ${
                activeTab === 'orders'
                  ? 'bg-slate-900 text-white font-bold shadow-sm'
                  : 'hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              <ShoppingCart className="w-4 h-4" />
              <span>Orders</span>
              <span className="ml-auto text-[10px] px-1.5 py-0.2 rounded-full bg-amber-100 text-amber-800 font-bold font-mono">
                {pendingOrdersCount}
              </span>
            </button>

            <button
              onClick={() => setActiveTab('reviews')}
              className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl transition-all cursor-pointer ${
                activeTab === 'reviews'
                  ? 'bg-slate-900 text-white font-bold shadow-sm'
                  : 'hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              <MessageSquare className="w-4 h-4" />
              <span>Reviews</span>
              <span className="ml-auto text-[10px] px-1.5 py-0.2 rounded-full bg-rose-50 text-rose-700 font-bold font-mono">
                {reviews.filter((r) => r.status === 'Pending').length}
              </span>
            </button>

            <button
              onClick={() => setActiveTab('analytics')}
              className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl transition-all cursor-pointer ${
                activeTab === 'analytics'
                  ? 'bg-slate-900 text-white font-bold shadow-sm'
                  : 'hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              <BarChart3 className="w-4 h-4" />
              <span>Analytics</span>
            </button>

            <button
              onClick={() => setActiveTab('taste-insights')}
              className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl transition-all cursor-pointer ${
                activeTab === 'taste-insights'
                  ? 'bg-slate-900 text-white font-bold shadow-sm'
                  : 'hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              <Sparkles className="w-4 h-4 text-[#D4AF37]" />
              <span>Taste Insights</span>
            </button>

            <button
              onClick={() => setActiveTab('market-reports')}
              className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl transition-all cursor-pointer ${
                activeTab === 'market-reports'
                  ? 'bg-slate-900 text-white font-bold shadow-sm'
                  : 'hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              <FileText className="w-4 h-4" />
              <span>Market Reports</span>
            </button>

            <button
              onClick={() => setActiveTab('ai-insights')}
              className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl transition-all cursor-pointer ${
                activeTab === 'ai-insights'
                  ? 'bg-slate-900 text-white font-bold shadow-sm'
                  : 'hover:bg-slate-50 hover:text-slate-900'
              }`}
            >
              <TrendingUp className="w-4 h-4 text-emerald-600" />
              <span>AI Insights</span>
              <span className="ml-auto text-[9px] px-1 rounded bg-emerald-100 text-emerald-800 font-bold">
                NEW
              </span>
            </button>
          </nav>
        </div>

        {/* User Card at bottom of sidebar matching screenshot */}
        <div className="p-4 border-t border-slate-100 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-full bg-slate-200 overflow-hidden border border-slate-300">
              <img
                src="https://images.unsplash.com/photo-1534528741775-53994a69daeb?auto=format&fit=crop&w=150&q=80"
                alt="Admin"
                className="w-full h-full object-cover"
              />
            </div>
            <div>
              <div className="text-xs font-bold text-slate-900">Dina Saad</div>
              <div className="text-[10px] text-slate-400">Super Admin</div>
            </div>
          </div>
          <button
            onClick={onLogout}
            className="p-1.5 text-slate-400 hover:text-rose-600 transition-colors"
            title="Log Out"
          >
            <LogOut className="w-4 h-4" />
          </button>
        </div>
      </aside>

      {/* MAIN CONTENT AREA */}
      <div className="flex-1 flex flex-col min-w-0 overflow-y-auto">
        {/* TOP BAR matching screenshots */}
        <header className="min-h-16 py-2.5 sm:py-0 sm:h-18 bg-white border-b border-slate-200 px-3 sm:px-8 flex flex-wrap sm:flex-nowrap items-center justify-between gap-2.5 sm:gap-4 sticky top-0 z-30">
          {/* Mobile menu and Search Input */}
          <div className="flex items-center gap-3 w-full sm:w-auto sm:flex-1 sm:max-w-md min-w-0 order-2 sm:order-1">
            <div className="relative w-full min-w-0">
              <Search className="absolute left-3.5 top-2.5 w-4 h-4 text-slate-400" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search products, brands, orders, or categories..."
                className="w-full text-xs pl-10 pr-4 py-2 rounded-full border border-slate-200 bg-slate-50 focus:bg-white focus:outline-none focus:border-[#D4AF37] focus:ring-1 focus:ring-[#D4AF37]"
              />
            </div>
          </div>

          {/* Right Header Status Badges */}
          <div className="flex items-center justify-between sm:justify-end gap-2 sm:gap-3 w-full sm:w-auto order-1 sm:order-2 shrink-0">
            <div className="flex items-center gap-1.5 md:hidden">
              <span className="font-serif-brand text-lg font-bold tracking-tight text-slate-900">
                Zawq<span className="text-[#D4AF37]">.</span>
              </span>
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-50 text-amber-800 font-bold border border-amber-200">
                Admin
              </span>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              <div className="hidden min-[380px]:flex items-center gap-1.5 px-2.5 sm:px-3 py-1 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[11px] sm:text-xs font-semibold">
                <Sparkles className="w-3.5 h-3.5 text-[#D4AF37]" />
                <span>120 Eco Points</span>
              </div>

              <button
                onClick={onExitToStore}
                className="px-2.5 sm:px-3.5 py-1.5 rounded-xl border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50 transition-colors flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <span>View Storefront</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>

              <button
                onClick={onLogout}
                className="md:hidden p-1.5 rounded-xl border border-slate-200 text-slate-500 hover:text-rose-600 cursor-pointer shrink-0"
                title="Log Out"
                aria-label="Log Out"
              >
                <LogOut className="w-4 h-4" />
              </button>
            </div>
          </div>
        </header>

        {/* Mobile Admin Tab Bar (sidebar is hidden on < md) */}
        <nav
          aria-label="Admin Navigation"
          className="md:hidden bg-white border-b border-slate-200 px-3 py-2 flex items-center gap-1.5 overflow-x-auto no-scrollbar max-w-full"
        >
          {[
            { id: 'overview', label: 'Overview' },
            { id: 'products', label: `Products (${products.length})` },
            { id: 'suppliers', label: `Suppliers (${suppliers.length})` },
            {
              id: 'inventory',
              label: `Inventory (${inventoryOverview ? inventoryOverview.totalAvailableUnits : '—'})`,
            },
            { id: 'orders', label: `Orders (${pendingOrdersCount})` },
            { id: 'reviews', label: `Reviews (${reviews.filter((r) => r.status === 'Pending').length})` },
            { id: 'analytics', label: 'Analytics' },
            { id: 'taste-insights', label: 'Taste' },
            { id: 'market-reports', label: 'Reports' },
            { id: 'ai-insights', label: 'AI Insights' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id as AdminTab)}
              className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                activeTab === tab.id
                  ? 'bg-slate-900 text-white shadow-xs'
                  : 'bg-slate-100 text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </nav>

        {/* TAB 1: OVERVIEW PAGE matching Zawq_Admin_Dashboard_Collection_0e476a01.png bottom right */}
        {activeTab === 'overview' && (
          <div className="p-4 sm:p-8 space-y-6">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl font-bold font-serif-brand text-slate-900">Overview</h1>
                <p className="text-xs text-slate-500">
                  A quick snapshot of your platform's performance and what needs your attention.
                </p>
              </div>

              <button
                onClick={() => setIsAddProductOpen(true)}
                className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs flex items-center gap-1.5 shadow-sm cursor-pointer"
              >
                <Plus className="w-4 h-4" />
                <span>Add to Products</span>
              </button>
            </div>

            {/* KPI Cards Grid */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-5">
              <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex items-center gap-4">
                <div className="w-12 h-12 rounded-2xl bg-blue-50 text-blue-600 flex items-center justify-center">
                  <Users className="w-6 h-6" />
                </div>
                <div>
                  <span className="text-xs text-slate-500 font-medium">Total Users</span>
                  <div className="text-2xl font-bold text-slate-900 font-mono">12,482</div>
                  <span className="text-[10px] text-emerald-600 font-semibold">&uarr; 16% vs previous 30 days</span>
                </div>
              </div>

              <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex items-center gap-4">
                <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center">
                  <Package className="w-6 h-6" />
                </div>
                <div>
                  <span className="text-xs text-slate-500 font-medium">Products in Catalog</span>
                  <div className="text-2xl font-bold text-slate-900 font-mono">{products.length}</div>
                  <span className="text-[10px] text-emerald-600 font-semibold">&uarr; 14% new additions</span>
                </div>
              </div>

              <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm flex items-center gap-4">
                <div className="w-12 h-12 rounded-2xl bg-amber-50 text-amber-600 flex items-center justify-center">
                  <TrendingUp className="w-6 h-6" />
                </div>
                <div>
                  <span className="text-xs text-slate-500 font-medium">Top Trending Search</span>
                  <div className="text-lg font-bold text-slate-900 truncate">RETINOL SERUM</div>
                  <span className="text-[10px] text-emerald-600 font-semibold">growth &uarr; 19%</span>
                </div>
              </div>
            </div>

            {/* Live Supply Chain & Verified Inventory Snapshot */}
            <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 shadow-sm flex flex-wrap items-center justify-between gap-4 text-xs">
              <div className="flex flex-wrap items-center gap-4">
                <div className="flex items-center gap-2">
                  <Boxes className="w-4 h-4 text-emerald-600" />
                  <div>
                    <div className="font-bold text-slate-900">Verified Physical Stock</div>
                    <div className="text-[11px] text-slate-500 font-mono">
                      {inventoryOverview
                        ? `${inventoryOverview.totalAvailableUnits} sellable units · ${inventoryOverview.productsWithVerifiedStock}/${inventoryOverview.totalCatalogProducts} SKUs stocked`
                        : 'Open Inventory tab to inspect live batches'}
                    </div>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  <Building2 className="w-4 h-4 text-[#D4AF37]" />
                  <div>
                    <div className="font-bold text-slate-900">Suppliers</div>
                    <div className="text-[11px] text-slate-500 font-mono">
                      {suppliers.filter((s) => s.verificationStatus === 'verified' && s.isActive).length}{' '}
                      verified active · {suppliers.length} total
                    </div>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => setActiveTab('suppliers')}
                  className="px-3 py-1.5 rounded-xl border border-slate-200 font-semibold hover:bg-slate-50 cursor-pointer"
                >
                  Manage Suppliers
                </button>
                <button
                  type="button"
                  onClick={() => setActiveTab('inventory')}
                  className="px-3 py-1.5 rounded-xl bg-slate-900 text-white font-bold hover:bg-slate-800 cursor-pointer"
                >
                  Open Inventory
                </button>
              </div>
            </div>

            {/* Pending Orders and Pending Reviews side-by-side */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Pending Orders Box */}
              <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
                <div className="flex items-center justify-between mb-4 pb-3 border-b border-slate-100">
                  <div className="flex items-center gap-2">
                    <ShoppingCart className="w-4 h-4 text-slate-700" />
                    <h3 className="text-sm font-bold text-slate-900">Pending Orders</h3>
                  </div>
                  <button
                    onClick={() => setActiveTab('orders')}
                    className="text-xs font-semibold text-[#D4AF37] hover:underline"
                  >
                    View All &rarr;
                  </button>
                </div>

                <div className="space-y-3">
                  {ordersLoading ? (
                    <div className="py-6 text-center text-xs text-slate-400 flex items-center justify-center gap-2">
                      <Loader2 className="w-4 h-4 animate-spin" />
                      <span>Loading live COD orders...</span>
                    </div>
                  ) : ordersError ? (
                    <div className="p-3 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center justify-between gap-2">
                      <span>{ordersError}</span>
                      <button
                        type="button"
                        onClick={() => void loadLiveCodOrders()}
                        className="px-2.5 py-1 rounded-lg bg-rose-600 text-white font-bold text-[11px] shrink-0 cursor-pointer"
                      >
                        Retry
                      </button>
                    </div>
                  ) : orders.length === 0 ? (
                    <div className="py-6 text-center text-xs text-slate-500">
                      No live Cash-on-Delivery orders received yet.
                    </div>
                  ) : (
                    orders.slice(0, 3).map((order) => (
                      <div
                        key={order.id}
                        onClick={() => {
                          setSelectedOrderId(order.id);
                          setActiveTab('orders');
                        }}
                        className="flex items-center justify-between gap-3 p-3 rounded-xl bg-slate-50 border border-slate-100 text-xs cursor-pointer hover:border-amber-300 transition-colors"
                      >
                        <div className="min-w-0">
                          <div className="font-bold text-slate-900 truncate">
                            {order.orderNumber} · {order.customer.fullName}
                          </div>
                          <div className="text-[11px] text-slate-500 truncate">
                            {order.items.map((it) => `${it.quantity}× ${it.productName}`).join(', ')}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="font-bold text-slate-900 font-mono">{order.totalEgp} EGP</div>
                          <span className={`text-[10px] px-2 py-0.5 rounded-full font-semibold ${ORDER_STATUS_BADGE_CLASSES[order.status]}`}>
                            {COD_STATUS_LABELS[order.status].en}
                          </span>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>

              {/* Pending Reviews Box */}
              <div className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm">
                <div className="flex items-center justify-between mb-4 pb-3 border-b border-slate-100">
                  <div className="flex items-center gap-2">
                    <MessageSquare className="w-4 h-4 text-slate-700" />
                    <h3 className="text-sm font-bold text-slate-900">Recent Customer Reviews</h3>
                  </div>
                  <button
                    onClick={() => setActiveTab('reviews')}
                    className="text-xs font-semibold text-[#D4AF37] hover:underline"
                  >
                    Manage &rarr;
                  </button>
                </div>

                <div className="space-y-3">
                  {reviews.slice(0, 3).map((rev) => (
                    <div
                      key={rev.id}
                      className="p-3 rounded-xl bg-slate-50 border border-slate-100 text-xs space-y-1.5"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-slate-900">{rev.userName}</span>
                        <div className="flex text-amber-400 text-xs">
                          {'★'.repeat(rev.rating)}
                        </div>
                      </div>
                      <p className="text-[11px] text-slate-600 line-clamp-2">{rev.reviewText}</p>
                      <div className="flex items-center justify-between pt-1">
                        <span className="text-[10px] text-slate-400">{rev.productName}</span>
                        {rev.status === 'Pending' ? (
                          <button
                            onClick={() => handleApproveReview(rev.id)}
                            className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[10px] font-bold"
                          >
                            Approve
                          </button>
                        ) : (
                          <span className="text-[10px] text-emerald-600 font-bold">Approved</span>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: PRODUCTS CATALOG matching Zawq_Product_Dashboard_Modal0_ad2c51ce.png */}
        {activeTab === 'products' && (
          <div className="p-4 sm:p-8 space-y-6">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div>
                <h1 className="text-2xl font-bold font-serif-brand text-slate-900">Products</h1>
                <p className="text-xs text-slate-500">
                  Manage local catalog metadata, price verification status, and inspect real batch inventory.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
                <button
                  type="button"
                  onClick={() => setActiveTab('bulk-enrichment')}
                  className="px-3 sm:px-3.5 py-2 rounded-xl bg-sky-50 hover:bg-sky-100 border border-sky-200 text-sky-900 font-bold text-xs flex items-center gap-1.5 shadow-sm cursor-pointer transition-all"
                >
                  <Sparkles className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                  <span>Bulk OBF Enrichment</span>
                </button>

                <button
                  onClick={() => setIsFirebaseSyncOpen(true)}
                  className="px-3 sm:px-3.5 py-2 rounded-xl bg-gradient-to-r from-amber-50 to-amber-100/80 hover:from-amber-100 hover:to-amber-200 border border-amber-300 text-amber-950 font-bold text-xs flex items-center gap-1.5 shadow-sm cursor-pointer transition-all hover:scale-[1.02]"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />
                  <span>Catalog Sync &amp; Validation (109 JSON)</span>
                </button>

                <button
                  onClick={() => setIsAddProductOpen(true)}
                  className="px-4 py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs flex items-center gap-1.5 shadow-sm cursor-pointer shrink-0"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add Product</span>
                </button>
              </div>
            </div>

            {/* Filters Row matching screenshot */}
            <div className="bg-white p-3.5 sm:p-4 rounded-2xl border border-slate-200 shadow-sm flex flex-wrap items-center justify-between gap-3 text-xs">
              <div className="flex flex-wrap items-center gap-2.5 sm:gap-3 flex-1 min-w-0">
                <div className="relative flex-1 min-w-[160px]">
                  <Search className="absolute left-3 top-2.5 w-3.5 h-3.5 text-slate-400" />
                  <input
                    type="text"
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    placeholder="Search products..."
                    className="w-full pl-9 pr-3 py-1.5 rounded-xl border border-slate-200 focus:outline-none focus:border-[#D4AF37]"
                  />
                </div>

                <select
                  value={brandFilter}
                  onChange={(e) => setBrandFilter(e.target.value)}
                  className="py-1.5 px-3 rounded-xl border border-slate-200 bg-white cursor-pointer max-w-full"
                >
                  <option value="All">All Brands</option>
                  <option value="The Ordinary">The Ordinary</option>
                  <option value="La Roche-Posay">La Roche-Posay</option>
                  <option value="Beauty of Joseon">Beauty of Joseon</option>
                  <option value="COSRX">COSRX</option>
                  <option value="Skin1004">Skin1004</option>
                </select>

                <select
                  value={statusFilter}
                  onChange={(e) => setStatusFilter(e.target.value)}
                  className="py-1.5 px-3 rounded-xl border border-slate-200 bg-white cursor-pointer max-w-full"
                >
                  <option value="All">All Status</option>
                  <option value="Price Verified">Price Verified</option>
                  <option value="Estimated Price">Estimated Price</option>
                  <option value="Active">Legacy Active Flag</option>
                  <option value="Out of Stock">Out of Stock</option>
                  <option value="Unverified">Unverified</option>
                </select>
              </div>

              <span className="text-slate-400 text-xs">
                {filteredProducts.length} products found
              </span>
            </div>

            {/* Products Table matching screenshot */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold uppercase text-[10px] tracking-wider">
                    <tr>
                      <th className="py-3 px-4">Image</th>
                      <th className="py-3 px-4">Name</th>
                      <th className="py-3 px-4">Brand</th>
                      <th className="py-3 px-4">Est. Sample (EGP)</th>
                      <th className="py-3 px-4">Est. Full Price &amp; Verification</th>
                      <th className="py-3 px-4">Verified Batch Stock</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {paginatedProducts.map((p) => {
                      const batchUnits = getVerifiedBatchUnits(p.id);
                      const hasVerifiedPrice = Boolean(
                        p.priceVerified &&
                          p.priceSource &&
                          typeof p.priceEgp === 'number' &&
                          p.priceEgp > 0
                      );
                      const isCodEligible =
                        hasVerifiedPrice && (batchUnits === null || batchUnits > 0);
                      return (
                        <tr key={p.id} className="hover:bg-slate-50/80 transition-colors">
                          <td className="py-3 px-4">
                            <div className="w-10 h-12 rounded-lg overflow-hidden bg-slate-100 border border-slate-200 shrink-0 flex items-center justify-center">
                              {sanitizeImageUrl(p.imageUrl) ? (
                                <img src={sanitizeImageUrl(p.imageUrl)} alt={p.name} className="w-full h-full object-cover" />
                              ) : (
                                <Package className="w-4 h-4 text-slate-400" />
                              )}
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-bold text-slate-900">{p.name}</div>
                            <div className="text-[10px] text-slate-400">
                              {p.size} • {p.category} · <span className="font-mono">{p.id}</span>
                            </div>
                            {!isCodEligible && (
                              <span className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-rose-50 border border-rose-200 text-rose-700 text-[10px] font-bold">
                                <AlertTriangle className="w-3 h-3" />
                                <span>Not COD Eligible</span>
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4 font-medium text-slate-700">{p.brand}</td>
                          <td className="py-3 px-4 font-mono font-bold text-[#D4AF37]">
                            {typeof p.samplePriceEgp === 'number'
                              ? `${p.samplePriceEgp} EGP${p.priceVerified ? '' : ' (est.)'}`
                              : 'Unavailable'}
                          </td>
                          <td className="py-3 px-4">
                            <div className="font-mono text-slate-900 font-bold">
                              {typeof p.priceEgp === 'number'
                                ? `${p.priceEgp} EGP${p.priceVerified ? '' : ' (est.)'}`
                                : 'Unavailable'}
                            </div>
                            {hasVerifiedPrice ? (
                              <div className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-700 text-[10px] font-bold">
                                <ShieldCheck className="w-3 h-3" />
                                <span>Verified Merchant</span>
                              </div>
                            ) : (
                              <div className="mt-1 inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[10px] font-bold">
                                Estimated (COD Blocked)
                              </div>
                            )}
                            {p.priceSource && (
                              <div className="text-[10px] text-slate-400 mt-0.5 truncate max-w-[180px]">
                                {p.priceSource}
                                {p.lastVerifiedAt ? ` · ${p.lastVerifiedAt.slice(0, 10)}` : ''}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4">
                            {batchUnits === null ? (
                              <div className="space-y-1">
                                <span className="px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-slate-100 text-slate-600 border border-slate-200">
                                  Batch Check Pending
                                </span>
                                <div className="text-[10px] text-slate-400">
                                  Legacy flag:{' '}
                                  {p.availabilityStatus === 'in_stock' || p.inStock === true
                                    ? 'inStock=true (unverified)'
                                    : 'out'}
                                </div>
                              </div>
                            ) : (
                              <div className="space-y-1">
                                <span
                                  className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                                    batchUnits > LOW_STOCK_THRESHOLD_UNITS
                                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                      : batchUnits > 0
                                      ? 'bg-amber-50 text-amber-800 border border-amber-200'
                                      : 'bg-rose-50 text-rose-700 border border-rose-200'
                                  }`}
                                >
                                  {batchUnits} sellable unit(s)
                                </span>
                                {batchUnits === 0 && (p.availabilityStatus === 'in_stock' || p.inStock === true) && (
                                  <div className="text-[10px] text-amber-700 font-semibold">
                                    0 physical batches (legacy flag ignored)
                                  </div>
                                )}
                              </div>
                            )}
                          </td>
                          <td className="py-3 px-4 text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                type="button"
                                onClick={() => setEditingProduct(p)}
                                className="p-1.5 rounded-lg text-slate-500 hover:text-slate-900 hover:bg-slate-100 cursor-pointer"
                                title="Edit Product & Price Verification"
                              >
                                <Edit2 className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => navigateToProductBatches(p.id)}
                                className="p-1.5 rounded-lg text-slate-500 hover:text-[#D4AF37] hover:bg-amber-50 cursor-pointer"
                                title="View Stock Batches"
                              >
                                <Boxes className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => {
                                  const merchantUrl = sanitizeMerchantUrl(p.amazonUrl);
                                  if (isVerifiedAffiliateUrl(p) && merchantUrl) {
                                    navigator.clipboard.writeText(merchantUrl);
                                    showToast('Verified affiliate link copied!');
                                  } else if (merchantUrl) {
                                    navigator.clipboard.writeText(merchantUrl);
                                    showToast('Merchant product link copied!');
                                  } else {
                                    navigator.clipboard.writeText(window.location.origin);
                                    showToast('No verified merchant link — copied catalog link');
                                  }
                                }}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
                                title={sanitizeMerchantUrl(p.amazonUrl) ? 'Copy Merchant Link' : 'No Verified Merchant Link'}
                              >
                                <ExternalLink className="w-4 h-4" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleDeleteProduct(p.id, p.name)}
                                className="p-1.5 rounded-lg text-rose-400 hover:text-rose-700 hover:bg-rose-50 cursor-pointer"
                                title="Delete Product"
                              >
                                <Trash2 className="w-4 h-4" />
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Table Pagination matching screenshot */}
              <div className="p-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
                <span>
                  Showing {(currentPage - 1) * itemsPerPage + 1}-
                  {Math.min(currentPage * itemsPerPage, filteredProducts.length)} of {filteredProducts.length} products
                </span>

                <div className="flex items-center gap-1.5">
                  <button
                    disabled={currentPage === 1}
                    onClick={() => setCurrentPage((p) => Math.max(1, p - 1))}
                    className="p-1.5 rounded-lg border border-slate-200 disabled:opacity-40 cursor-pointer"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                  </button>
                  <span className="px-2 py-1 bg-slate-900 text-white rounded-lg font-bold text-[11px]">
                    {currentPage}
                  </span>
                  <button
                    disabled={currentPage >= totalPages}
                    onClick={() => setCurrentPage((p) => Math.min(totalPages, p + 1))}
                    className="p-1.5 rounded-lg border border-slate-200 disabled:opacity-40 cursor-pointer"
                  >
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2A: BULK OPEN BEAUTY FACTS ENRICHMENT */}
        {activeTab === 'bulk-enrichment' && (
          <BulkEnrichmentTab
            products={products}
            onShowToast={showToast}
            onProductsSaved={() => setProducts(zawqStore.getProducts())}
          />
        )}

        {/* TAB 2B: PRIVATE SUPPLIER DIRECTORY */}
        {activeTab === 'suppliers' && (
          <SuppliersTab
            products={products}
            searchQuery={searchQuery}
            onShowToast={showToast}
            onSuppliersUpdated={setSuppliers}
            onNavigateToProductBatches={navigateToProductBatches}
            initialSuppliers={initialSuppliers}
            loadSuppliersImpl={loadSuppliersImpl}
          />
        )}

        {/* TAB 2C: VERIFIED PHYSICAL BATCH INVENTORY */}
        {activeTab === 'inventory' && (
          <InventoryTab
            products={products}
            suppliers={suppliers}
            searchQuery={searchQuery}
            initialProductFilter={inventoryProductFilter}
            onShowToast={showToast}
            onOverviewLoaded={setInventoryOverview}
            initialOverviewData={initialInventoryOverview}
            loadOverviewImpl={loadInventoryOverviewImpl}
          />
        )}

        {/* TAB 3: LIVE CASH-ON-DELIVERY ORDERS */}
        {activeTab === 'orders' && (
          <div className="p-4 sm:p-8 space-y-6" data-testid="admin-live-orders-panel">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="text-2xl font-bold font-serif-brand text-slate-900">
                  Live Cash-on-Delivery Orders
                </h1>
                <p className="text-xs text-slate-500">
                  Real full-size product COD orders submitted by customers (distinct from demo catalog metrics).
                </p>
              </div>

              <button
                type="button"
                onClick={() => void loadLiveCodOrders()}
                disabled={ordersLoading}
                className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold hover:bg-slate-50 flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${ordersLoading ? 'animate-spin' : ''}`} />
                <span>Refresh Orders</span>
              </button>
            </div>

            {/* Store COD Shipping Configuration Bar */}
            <form
              onSubmit={handleSaveShippingConfig}
              className="bg-white p-4 rounded-2xl border border-slate-200 shadow-sm flex flex-wrap items-center justify-between gap-3 text-xs"
            >
              <div className="flex items-center gap-2.5 min-w-0">
                <div className="w-9 h-9 rounded-xl bg-amber-50 border border-amber-200 text-amber-700 flex items-center justify-center shrink-0">
                  <Truck className="w-4 h-4" />
                </div>
                <div>
                  <div className="font-bold text-slate-900">COD Shipping Configuration</div>
                  <div className="text-[11px] text-slate-500">
                    Current fee:{' '}
                    <span className="font-mono font-bold text-slate-800">
                      {shippingConfig ? `${shippingConfig.shippingFeeEgp} EGP (${shippingConfig.source})` : 'Loading...'}
                    </span>
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <label className="flex items-center gap-1.5">
                  <span className="text-slate-600 font-semibold">Fee (EGP):</span>
                  <input
                    type="number"
                    min={0}
                    max={10000}
                    step={1}
                    value={shippingFeeDraft}
                    onChange={(e) => setShippingFeeDraft(e.target.value)}
                    className="w-24 py-1.5 px-2.5 rounded-xl border border-slate-200 font-mono"
                  />
                </label>

                <label className="flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={codEnabledDraft}
                    onChange={(e) => setCodEnabledDraft(e.target.checked)}
                    className="rounded text-[#D4AF37]"
                  />
                  <span className="font-semibold text-slate-700">COD Enabled</span>
                </label>

                <button
                  type="submit"
                  disabled={shippingSaving}
                  className="px-3.5 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold cursor-pointer disabled:opacity-50"
                >
                  {shippingSaving ? 'Saving...' : 'Save Fee'}
                </button>
              </div>
            </form>

            {/* Status Filter Pills */}
            <div className="flex items-center gap-2 overflow-x-auto no-scrollbar max-w-full pb-1">
              <button
                type="button"
                onClick={() => setOrderStatusFilter('all')}
                className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer border ${
                  orderStatusFilter === 'all'
                    ? 'bg-slate-900 text-white border-slate-900'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                All ({orders.length})
              </button>
              {COD_ORDER_STATUSES.map((st) => {
                const count = orders.filter((o) => o.status === st).length;
                return (
                  <button
                    key={st}
                    type="button"
                    onClick={() => setOrderStatusFilter(st)}
                    className={`px-3 py-1.5 rounded-xl text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer border ${
                      orderStatusFilter === st
                        ? 'bg-slate-900 text-white border-slate-900'
                        : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                    }`}
                  >
                    {COD_STATUS_LABELS[st].en} ({count})
                  </button>
                );
              })}
            </div>

            {ordersError && (
              <div
                role="alert"
                className="p-4 rounded-2xl bg-rose-50 border border-rose-200 text-rose-800 text-xs flex flex-wrap items-center justify-between gap-3"
              >
                <div className="flex items-start gap-2.5 min-w-0 flex-1">
                  <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5 text-rose-600" />
                  <div className="space-y-1">
                    <div className="font-bold">{ordersError}</div>
                    {ordersIamLimitation && (
                      <div className="text-[11px] text-rose-700">
                        Firestore Admin IAM permissions (roles/datastore.user) are unavailable in this runtime.
                      </div>
                    )}
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => void loadLiveCodOrders()}
                  className="px-3.5 py-1.5 rounded-xl bg-rose-700 text-white font-bold cursor-pointer shrink-0"
                >
                  Retry
                </button>
              </div>
            )}

            {ordersLoading ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-xs text-slate-500 flex items-center justify-center gap-2">
                <Loader2 className="w-5 h-5 animate-spin text-slate-700" />
                <span>Loading store orders...</span>
              </div>
            ) : filteredOrders.length === 0 ? (
              <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-2">
                <ShoppingCart className="w-8 h-8 text-slate-300 mx-auto" />
                <h3 className="text-sm font-bold text-slate-800">No Matching COD Orders</h3>
                <p className="text-xs text-slate-500 max-w-md mx-auto">
                  {orders.length === 0
                    ? 'When a customer completes full-size Cash-on-Delivery checkout, the order appears here immediately.'
                    : 'No orders match the selected status filter or search query.'}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
                {/* Orders List Table */}
                <div className="xl:col-span-7 bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden min-w-0">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold uppercase text-[10px] tracking-wider">
                        <tr>
                          <th className="py-3 px-4">Order #</th>
                          <th className="py-3 px-4">Customer</th>
                          <th className="py-3 px-4">Location</th>
                          <th className="py-3 px-4">Total (COD)</th>
                          <th className="py-3 px-4">Status</th>
                          <th className="py-3 px-4 text-right">Details</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {filteredOrders.map((order) => {
                          const isSelected = selectedOrder?.id === order.id;
                          return (
                            <tr
                              key={order.id}
                              onClick={() => setSelectedOrderId(order.id)}
                              data-testid={`admin-order-row-${order.orderNumber}`}
                              className={`cursor-pointer transition-colors ${
                                isSelected ? 'bg-amber-50/60' : 'hover:bg-slate-50/80'
                              }`}
                            >
                              <td className="py-3 px-4 font-mono font-bold text-slate-900 whitespace-nowrap">
                                <div>{order.orderNumber}</div>
                                <div className="text-[10px] font-normal text-slate-400">
                                  {order.createdAt.slice(0, 10)}
                                </div>
                              </td>
                              <td className="py-3 px-4">
                                <div className="font-semibold text-slate-900">{order.customer.fullName}</div>
                                <div className="text-[10px] font-mono text-slate-500">{order.customer.phone}</div>
                              </td>
                              <td className="py-3 px-4 text-slate-700">
                                <div className="font-medium">{order.customer.governorateEn}</div>
                                <div className="text-[10px] text-slate-400">{order.customer.city}</div>
                              </td>
                              <td className="py-3 px-4 font-mono font-bold text-slate-900 whitespace-nowrap">
                                <div>{order.totalEgp} EGP</div>
                                <div className="text-[10px] font-normal text-slate-400">
                                  {order.items.reduce((s, i) => s + i.quantity, 0)} unit(s)
                                </div>
                              </td>
                              <td className="py-3 px-4">
                                <span
                                  className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold whitespace-nowrap ${ORDER_STATUS_BADGE_CLASSES[order.status]}`}
                                >
                                  {COD_STATUS_LABELS[order.status].en}
                                </span>
                              </td>
                              <td className="py-3 px-4 text-right">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setSelectedOrderId(order.id);
                                  }}
                                  className="px-2.5 py-1 rounded-lg border border-slate-200 text-[11px] font-semibold hover:bg-slate-100 cursor-pointer"
                                >
                                  Inspect
                                </button>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Selected Order Full Detail & Lifecycle Panel */}
                {selectedOrder && (
                  <div
                    data-testid="admin-order-detail-panel"
                    className="xl:col-span-5 bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4 text-xs min-w-0"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2 pb-3 border-b border-slate-100">
                      <div>
                        <div className="text-[10px] uppercase tracking-wider text-slate-400 font-bold">
                          COD Order Detail
                        </div>
                        <h3 className="text-base font-mono font-bold text-slate-900">
                          {selectedOrder.orderNumber}
                        </h3>
                        <div className="text-[11px] text-slate-500">
                          Created: {new Date(selectedOrder.createdAt).toLocaleString()} ·{' '}
                          <span className="font-semibold">
                            {selectedOrder.customerType === 'authenticated' ? 'Signed-in Customer' : 'Guest Customer'}
                          </span>
                        </div>
                      </div>
                      <span
                        className={`px-2.5 py-1 rounded-full text-[11px] font-bold ${ORDER_STATUS_BADGE_CLASSES[selectedOrder.status]}`}
                      >
                        {COD_STATUS_LABELS[selectedOrder.status].en}
                      </span>
                    </div>

                    {/* Customer & Address */}
                    <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-100 space-y-1.5">
                      <div className="font-bold text-slate-900 flex items-center gap-1.5">
                        <MapPin className="w-3.5 h-3.5 text-[#D4AF37]" />
                        <span>{selectedOrder.customer.fullName}</span>
                      </div>
                      <div className="flex items-center gap-1.5 font-mono text-slate-700">
                        <Phone className="w-3.5 h-3.5 text-slate-400" />
                        <a href={`tel:${selectedOrder.customer.phoneE164}`} className="hover:underline">
                          {selectedOrder.customer.phone} ({selectedOrder.customer.phoneE164})
                        </a>
                      </div>
                      <div className="text-slate-700">
                        <strong>Governorate:</strong> {selectedOrder.customer.governorateEn} ({selectedOrder.customer.governorateAr}) — {selectedOrder.customer.city}
                      </div>
                      <div className="text-slate-600">{selectedOrder.customer.addressLine}</div>
                      {selectedOrder.customer.notes && (
                        <div className="p-2 rounded-lg bg-amber-50 border border-amber-200 text-amber-900 text-[11px]">
                          <strong>Customer Note:</strong> {selectedOrder.customer.notes}
                        </div>
                      )}
                    </div>

                    {/* Items Breakdown */}
                    <div className="space-y-2">
                      <div className="font-bold text-slate-800 uppercase text-[10px] tracking-wider">
                        Items ({selectedOrder.items.length})
                      </div>
                      <div className="divide-y divide-slate-100 border border-slate-100 rounded-xl">
                        {selectedOrder.items.map((item) => (
                          <div key={item.productId} className="p-2.5 flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <div className="font-bold text-slate-900 truncate">
                                {item.brand} — {item.productName}
                              </div>
                              <div className="text-[10px] text-slate-500 font-mono">
                                {item.size} · {item.quantity} × {item.unitPriceEgp} EGP · {item.priceSource}
                              </div>
                            </div>
                            <span className="font-mono font-bold text-slate-900 shrink-0">
                              {item.lineTotalEgp} EGP
                            </span>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Financial Summary */}
                    <div className="p-3 rounded-xl bg-slate-50 border border-slate-100 space-y-1">
                      <div className="flex justify-between">
                        <span className="text-slate-500">Subtotal</span>
                        <span className="font-mono">{selectedOrder.subtotalEgp} EGP</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-slate-500">Shipping Fee</span>
                        <span className="font-mono">{selectedOrder.shippingFeeEgp} EGP</span>
                      </div>
                      <div className="flex justify-between pt-1.5 border-t border-slate-200 font-bold text-slate-900 text-sm">
                        <span>COD Total</span>
                        <span className="font-mono">{selectedOrder.totalEgp} EGP</span>
                      </div>
                      <div className="flex justify-between text-[11px] text-slate-500 pt-1">
                        <span>Payment: Cash on Delivery</span>
                        <span>Owner Webhook: {selectedOrder.notificationStatus}</span>
                      </div>
                    </div>

                    {/* Valid Status Update Controls */}
                    <div className="p-3.5 rounded-xl border border-slate-200 space-y-2.5">
                      <div className="font-bold text-slate-900">Update Order Status</div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <select
                          aria-label="Order Status"
                          data-testid="admin-order-status-select"
                          value={draftStatus}
                          onChange={(e) => setDraftStatus(e.target.value as CodOrderStatus)}
                          className="py-1.5 px-2.5 rounded-lg border border-slate-200 bg-white cursor-pointer"
                        >
                          {[selectedOrder.status, ...ALLOWED_ORDER_STATUS_TRANSITIONS[selectedOrder.status]].map(
                            (st) => (
                              <option key={st} value={st}>
                                {COD_STATUS_LABELS[st].en}
                              </option>
                            )
                          )}
                        </select>

                        <input
                          type="text"
                          value={draftTrackingNumber}
                          onChange={(e) => setDraftTrackingNumber(e.target.value)}
                          placeholder="Tracking # (optional)"
                          className="py-1.5 px-2.5 rounded-lg border border-slate-200 font-mono text-[11px]"
                        />
                      </div>

                      <input
                        type="text"
                        value={draftStatusNote}
                        onChange={(e) => setDraftStatusNote(e.target.value)}
                        placeholder="Optional internal status note..."
                        className="w-full py-1.5 px-2.5 rounded-lg border border-slate-200 text-[11px]"
                      />

                      <button
                        type="button"
                        disabled={updatingOrderId === selectedOrder.id}
                        data-testid="admin-save-order-status-btn"
                        onClick={() =>
                          void handleUpdateOrderStatus(
                            selectedOrder.id,
                            draftStatus,
                            draftTrackingNumber,
                            draftStatusNote
                          )
                        }
                        className="w-full py-2 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold cursor-pointer disabled:opacity-50"
                      >
                        {updatingOrderId === selectedOrder.id
                          ? 'Updating Order...'
                          : 'Save Order Update'}
                      </button>
                    </div>

                    {/* Status History */}
                    {selectedOrder.statusHistory.length > 0 && (
                      <div className="space-y-1.5">
                        <div className="font-bold text-slate-800 uppercase text-[10px] tracking-wider">
                          Status History
                        </div>
                        <ul className="space-y-1 max-h-32 overflow-y-auto">
                          {selectedOrder.statusHistory.map((h, idx) => (
                            <li
                              key={`${h.timestamp}-${idx}`}
                              className="p-2 rounded-lg bg-slate-50 border border-slate-100 text-[11px] flex items-center justify-between gap-2"
                            >
                              <div>
                                <span className="font-bold text-slate-800">
                                  {COD_STATUS_LABELS[h.status]?.en || h.status}
                                </span>
                                {h.note && <span className="text-slate-500"> — {h.note}</span>}
                              </div>
                              <span className="font-mono text-[10px] text-slate-400 shrink-0">
                                {h.timestamp.slice(0, 16).replace('T', ' ')}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* TAB 4: REVIEWS MODERATION matching Zawq_Admin_Dashboard_Collection_0e476a01.png bottom left */}
        {activeTab === 'reviews' && (
          <div className="p-4 sm:p-8 space-y-6">
            <div>
              <h1 className="text-2xl font-bold font-serif-brand text-slate-900">Reviews Moderation</h1>
              <p className="text-xs text-slate-500">
                Moderate user reviews and maintain trusted community recommendations.
              </p>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold uppercase text-[10px] tracking-wider">
                    <tr>
                      <th className="py-3 px-4">User</th>
                      <th className="py-3 px-4">Product</th>
                      <th className="py-3 px-4">Rating</th>
                      <th className="py-3 px-4">Review Text</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {reviews.map((rev) => (
                      <tr key={rev.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3 px-4 font-bold text-slate-900">{rev.userName}</td>
                        <td className="py-3 px-4 text-slate-700 font-medium">{rev.productName}</td>
                        <td className="py-3 px-4 text-amber-500 text-xs">
                          {'★'.repeat(rev.rating)}
                        </td>
                        <td className="py-3 px-4 max-w-xs text-slate-600 line-clamp-2">{rev.reviewText}</td>
                        <td className="py-3 px-4">
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                              rev.status === 'Approved'
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : 'bg-amber-50 text-amber-800 border border-amber-200'
                            }`}
                          >
                            {rev.status}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="flex items-center justify-end gap-2">
                            {rev.status !== 'Approved' && (
                              <button
                                onClick={() => handleApproveReview(rev.id)}
                                className="px-3 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-[11px] font-bold cursor-pointer"
                              >
                                Approve
                              </button>
                            )}
                            <button
                              onClick={() => handleDeleteReview(rev.id)}
                              className="px-3 py-1 rounded-lg bg-rose-50 hover:bg-rose-100 text-rose-600 text-[11px] font-bold cursor-pointer"
                            >
                              Delete
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 5: ANALYTICS matching my_dashboard_88ba90f1.jfif left */}
        {activeTab === 'analytics' && (
          <div className="p-4 sm:p-8 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="text-2xl font-bold font-serif-brand text-slate-900">Analytics</h1>
                <p className="text-xs text-slate-500">Track performance, discover trends, and make data-driven decisions.</p>
              </div>
              <button
                onClick={() => showToast('Exported CSV Analytics Summary')}
                className="px-3.5 py-2 rounded-xl border border-slate-200 bg-white text-xs font-semibold hover:bg-slate-50 flex items-center gap-1.5 cursor-pointer shrink-0"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Export PDF</span>
              </button>
            </div>

            {/* Top 4 KPI Metrics */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
              <div className="bg-white p-4 rounded-2xl border border-slate-200">
                <span className="text-[11px] text-slate-400">Total Visits</span>
                <div className="text-xl sm:text-2xl font-bold font-mono text-slate-900 mt-1">248,532</div>
                <span className="text-[10px] text-emerald-600 font-bold">&uarr; +15% vs previous 30 days</span>
              </div>
              <div className="bg-white p-4 rounded-2xl border border-slate-200">
                <span className="text-[11px] text-slate-400">New Users</span>
                <div className="text-xl sm:text-2xl font-bold font-mono text-slate-900 mt-1">32,841</div>
                <span className="text-[10px] text-emerald-600 font-bold">&uarr; +22% vs previous 30 days</span>
              </div>
              <div className="bg-white p-4 rounded-2xl border border-slate-200">
                <span className="text-[11px] text-slate-400">Shared Libraries</span>
                <div className="text-xl sm:text-2xl font-bold font-mono text-slate-900 mt-1">14,267</div>
                <span className="text-[10px] text-emerald-600 font-bold">&uarr; +18% viral loop</span>
              </div>
              <div className="bg-white p-4 rounded-2xl border border-slate-200">
                <span className="text-[11px] text-slate-400">Sample Orders</span>
                <div className="text-xl sm:text-2xl font-bold font-mono text-slate-900 mt-1">8,432</div>
                <span className="text-[10px] text-emerald-600 font-bold">&uarr; +12% conversion</span>
              </div>
            </div>

            {/* Daily Traffic Graph matching my_dashboard_88ba90f1.jfif */}
            <div className="bg-white p-4 sm:p-6 rounded-2xl border border-slate-200 shadow-sm space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-bold text-slate-900">Daily Traffic</h3>
                  <p className="text-[11px] text-slate-400">Total visits over the last 30 days</p>
                </div>
                <div className="flex items-center gap-3 text-xs">
                  <span className="flex items-center gap-1.5 text-blue-600">
                    <span className="w-2.5 h-2.5 rounded-full bg-blue-600" />
                    <span>Total Visits</span>
                  </span>
                  <span className="flex items-center gap-1.5 text-amber-500">
                    <span className="w-2.5 h-2.5 rounded-full bg-amber-500" />
                    <span>New Users</span>
                  </span>
                </div>
              </div>

              {/* SVG Curve Graphic */}
              <div className="h-48 w-full relative">
                <svg className="w-full h-full" viewBox="0 0 600 150" fill="none">
                  {/* Grid Lines */}
                  <line x1="0" y1="30" x2="600" y2="30" stroke="#E2E8F0" strokeDasharray="3 3" />
                  <line x1="0" y1="75" x2="600" y2="75" stroke="#E2E8F0" strokeDasharray="3 3" />
                  <line x1="0" y1="120" x2="600" y2="120" stroke="#E2E8F0" strokeDasharray="3 3" />

                  {/* Curve 1: Total Visits (Blue) */}
                  <path
                    d="M 10 120 Q 80 90, 150 100 T 250 65 T 350 75 T 450 40 T 580 45"
                    fill="none"
                    stroke="#2563EB"
                    strokeWidth="3"
                  />
                  {/* Curve 2: New Users (Amber) */}
                  <path
                    d="M 10 135 Q 80 120, 150 115 T 250 95 T 350 105 T 450 70 T 580 75"
                    fill="none"
                    stroke="#D4AF37"
                    strokeWidth="2.5"
                  />
                </svg>
              </div>

              <div className="flex justify-between text-[10px] text-slate-400 font-mono">
                <span>Apr 12</span>
                <span>Apr 18</span>
                <span>Apr 24</span>
                <span>Apr 30</span>
                <span>May 06</span>
                <span>May 10</span>
              </div>
            </div>
          </div>
        )}

        {/* TAB 6: TASTE INSIGHTS matching my_dashboard_88ba90f1.jfif center */}
        {activeTab === 'taste-insights' && (
          <div className="p-4 sm:p-8 space-y-6">
            <div>
              <h1 className="text-2xl font-bold font-serif-brand text-slate-900">Taste Insights</h1>
              <p className="text-xs text-slate-500">Understand what your Egyptian users love, search for, and skip.</p>
            </div>

            {/* Top Searches table matching screenshot */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm p-5 space-y-4">
              <div className="flex items-center justify-between pb-2 border-b border-slate-100">
                <h3 className="text-sm font-bold text-slate-900 flex items-center gap-2">
                  <Search className="w-4 h-4 text-[#D4AF37]" />
                  <span>Top Egyptian Beauty Searches</span>
                </h3>
                <span className="text-xs text-slate-400">Last 30 Days</span>
              </div>

              <div className="space-y-2.5 text-xs">
                {[
                  { term: 'hyaluronic acid serum', count: '4,823', status: 'In Stock' },
                  { term: 'niacinamide 10%', count: '3,942', status: 'In Stock' },
                  { term: 'vitamin c serum', count: '3,601', status: 'In Stock' },
                  { term: 'retinol', count: '2,987', status: 'High Demand' },
                  { term: 'korean skincare', count: '2,764', status: 'Viral' },
                  { term: 'salicylic acid', count: '2,312', status: 'High Demand Gap' },
                  { term: 'ceramide moisturizer', count: '1,984', status: 'In Stock' },
                  { term: 'face sunscreen', count: '1,765', status: 'High Demand Gap' },
                  { term: 'eye cream', count: '1,542', status: 'In Stock' },
                  { term: 'rice toner', count: '1,369', status: 'High Demand Gap' },
                ].map((item, idx) => (
                  <div key={idx} className="flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 py-1.5 border-b border-slate-50">
                    <div className="flex items-center gap-2 min-w-0 flex-1">
                      <span className="text-slate-400 w-5 shrink-0 font-mono">{idx + 1}</span>
                      <span className="font-semibold text-slate-800 truncate">{item.term}</span>
                    </div>
                    <div className="flex items-center gap-2 sm:gap-3 shrink-0">
                      <span className="font-mono text-slate-500 text-end">{item.count}</span>
                      <span
                        className={`text-[10px] px-2 py-0.5 rounded-full font-bold whitespace-nowrap ${
                          item.status.includes('Gap')
                            ? 'bg-rose-100 text-rose-800'
                            : 'bg-slate-100 text-slate-600'
                        }`}
                      >
                        {item.status}
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Top Favorite Products vs Top Skip Products side-by-side */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
              {/* Top Favorites */}
              <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-3">
                <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
                  <Heart className="w-4 h-4 text-amber-500 fill-amber-500" />
                  <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">Top Favorite Products</h4>
                </div>
                {[
                  { name: 'The Ordinary Hyaluronic Acid 2% + B5', count: '4,623' },
                  { name: 'La Roche-Posay Effaclar Serum', count: '3,942' },
                  { name: 'SkinCeuticals C E Ferulic', count: '2,601' },
                  { name: 'The Ordinary Niacinamide 10%', count: '2,987' },
                  { name: 'Beauty of Joseon Glow Serum', count: '2,764' },
                ].map((item, i) => (
                  <div key={i} className="flex items-center justify-between gap-2 text-xs py-1">
                    <span className="font-medium text-slate-800 min-w-0 truncate">{i + 1}. {item.name}</span>
                    <span className="font-mono text-amber-600 font-bold shrink-0">❤️ {item.count}</span>
                  </div>
                ))}
              </div>

              {/* Top Skips */}
              <div className="bg-white p-5 rounded-2xl border border-slate-200 shadow-sm space-y-3">
                <div className="flex items-center gap-2 pb-2 border-b border-slate-100">
                  <Ban className="w-4 h-4 text-rose-500" />
                  <h4 className="text-xs font-bold text-slate-900 uppercase tracking-wider">Top Skipped Products</h4>
                </div>
                {[
                  { name: 'Heavy Mineral Oil Body Cleanser', count: '2,412' },
                  { name: 'High Fragrance Pore Strips', count: '1,984' },
                  { name: 'Harsh Walnut Face Scrub', count: '1,765' },
                  { name: 'Alcohol Denat 70% Astringent', count: '1,542' },
                  { name: 'Greasy Sunscreen Bar', count: '1,200' },
                ].map((item, i) => (
                  <div key={i} className="flex items-center justify-between gap-2 text-xs py-1">
                    <span className="font-medium text-slate-800 min-w-0 truncate">{i + 1}. {item.name}</span>
                    <span className="font-mono text-rose-600 font-bold shrink-0">❌ {item.count}</span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* TAB 7: MARKET REPORTS matching my_dashboard_88ba90f1.jfif right */}
        {activeTab === 'market-reports' && (
          <div className="p-4 sm:p-8 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="text-2xl font-bold font-serif-brand text-slate-900">Market Reports</h1>
                <p className="text-xs text-slate-500">In-depth market analysis and brand performance insights for Egypt.</p>
              </div>

              <button
                onClick={() => setShowBrandReportModal(true)}
                className="px-4 py-2 rounded-xl bg-[#D4AF37] hover:brightness-105 text-slate-950 font-bold text-xs flex items-center gap-1.5 shadow-sm cursor-pointer shrink-0"
              >
                <FileText className="w-4 h-4" />
                <span>Generate Brand Report</span>
              </button>
            </div>

            {/* Brand Sentiment Table matching screenshot */}
            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="p-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-2">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-700">Brand Sentiment Analysis</h3>
                <span className="text-[11px] text-slate-400">Egyptian Consumer Perception</span>
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold uppercase text-[10px] tracking-wider">
                    <tr>
                      <th className="py-3 px-4">#</th>
                      <th className="py-3 px-4">Brand Name</th>
                      <th className="py-3 px-4"># Favorites</th>
                      <th className="py-3 px-4"># Skips</th>
                      <th className="py-3 px-4">Total Reviews</th>
                      <th className="py-3 px-4">Sentiment Score</th>
                      <th className="py-3 px-4 text-right">Action</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {[
                      { name: 'The Ordinary', favs: '8,432', skips: '1,204', total: '9,676', score: 92 },
                      { name: 'La Roche-Posay', favs: '6,891', skips: '1,873', total: '8,764', score: 88 },
                      { name: 'CeraVe', favs: '5,432', skips: '1,342', total: '6,997', score: 78 },
                      { name: 'SkinCeuticals', favs: '4,872', skips: '1,287', total: '5,643', score: 80 },
                      { name: 'Beauty of Joseon', favs: '4,521', skips: '1,102', total: '5,221', score: 70 },
                      { name: 'COSRX', favs: '2,957', skips: '1,764', total: '4,892', score: 71 },
                      { name: 'Bioderma', favs: '3,421', skips: '1,356', total: '4,120', score: 69 },
                    ].map((row, idx) => (
                      <tr key={idx} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3 px-4 text-slate-400 font-mono">{idx + 1}</td>
                        <td className="py-3 px-4 font-bold text-slate-900">{row.name}</td>
                        <td className="py-3 px-4 font-mono text-amber-600">{row.favs}</td>
                        <td className="py-3 px-4 font-mono text-rose-500">{row.skips}</td>
                        <td className="py-3 px-4 font-mono">{row.total}</td>
                        <td className="py-3 px-4">
                          <span className="font-bold text-emerald-600 font-mono">{row.score}%</span>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <button
                            onClick={() => {
                              setSelectedReportBrand(row.name);
                              setShowBrandReportModal(true);
                            }}
                            className="text-xs text-[#D4AF37] font-semibold hover:underline"
                          >
                            View Report
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
        )}

        {/* TAB 8: AI INSIGHTS matching Zawq_AI_Insights_Dashboard_e977d441.png */}
        {activeTab === 'ai-insights' && (
          <div className="p-4 sm:p-8 space-y-6">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h1 className="text-2xl font-bold font-serif-brand text-slate-900">AI Insights</h1>
                <p className="text-xs text-slate-500">Smart data. Better decisions. Powered by AI.</p>
              </div>

              <button
                onClick={() => showToast('AI Market Report Generated!')}
                className="px-4 py-2 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E2C366] text-slate-950 font-bold text-xs flex items-center gap-1.5 shadow-sm cursor-pointer shrink-0"
              >
                <Sparkles className="w-4 h-4" />
                <span>Generate Report</span>
              </button>
            </div>

            {/* AI Agent Auto-Generated Report Box */}
            <div className="bg-white rounded-3xl border border-slate-200 p-4 sm:p-8 shadow-sm space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-2 pb-4 border-b border-slate-100">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center text-[#D4AF37]">
                    <Sparkles className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-bold text-slate-900 font-serif-brand">
                      AI Agent Auto-Generated Report
                    </h3>
                    <p className="text-xs text-slate-400">
                      Based on real user behavior, tier rankings, and circular empty bottle returns.
                    </p>
                  </div>
                </div>

                <span className="text-[10px] text-slate-400 font-mono">May 10, 2026 • 10:24 AM</span>
              </div>

              {/* Product and Performance Summary */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-center">
                <div className="flex items-center gap-4 p-4 rounded-2xl bg-slate-50 border border-slate-200">
                  <div className="w-16 h-20 rounded-xl overflow-hidden bg-slate-200 shrink-0">
                    <img
                      src="/assets/images/product_ordinary_niacinamide_1792766348241.jpg"
                      alt="The Ordinary"
                      className="w-full h-full object-cover"
                    />
                  </div>
                  <div>
                    <span className="text-[10px] text-[#D4AF37] font-bold uppercase tracking-wider">Brand</span>
                    <h4 className="text-base font-bold text-slate-900">The Ordinary</h4>
                    <p className="text-xs text-slate-500">Clinical skincare. Real results.</p>
                    <span className="mt-1 inline-block px-2 py-0.5 rounded-full bg-slate-200 text-slate-700 text-[10px] font-semibold">
                      Skincare
                    </span>
                  </div>
                </div>

                <div className="p-5 rounded-2xl bg-amber-50/70 border border-amber-200">
                  <span className="text-xs text-amber-800 font-bold uppercase tracking-wider flex items-center gap-1.5">
                    <TrendingUp className="w-4 h-4 text-[#D4AF37]" />
                    <span>Overall Performance</span>
                  </span>
                  <div className="text-2xl font-bold text-slate-900 font-serif-brand mt-1">High Demand</div>
                  <p className="text-xs text-slate-600 mt-1">
                    Strong customer engagement, viral tier sharing, and above-average sample rebuy rate.
                  </p>
                </div>
              </div>

              {/* 3 Metric Cards */}
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
                <div className="p-4 rounded-2xl border border-slate-200 bg-white">
                  <div className="text-2xl font-bold font-mono text-slate-900 flex items-center gap-2">
                    <span>40%</span>
                    <span className="text-xs text-emerald-600 font-sans font-bold">&uarr; +12%</span>
                  </div>
                  <p className="text-xs text-slate-500 mt-1">of users added this product to their Favorite list.</p>
                  <span className="mt-2 inline-block px-2 py-0.5 rounded bg-amber-50 text-amber-800 text-[10px] font-bold">
                    High Engagement
                  </span>
                </div>

                <div className="p-4 rounded-2xl border border-slate-200 bg-white">
                  <div className="text-2xl font-bold font-mono text-slate-900 flex items-center gap-2">
                    <span>20%</span>
                    <span className="text-xs text-emerald-600 font-sans font-bold">&uarr; +8%</span>
                  </div>
                  <p className="text-xs text-slate-500 mt-1">returned empty sample bottles via Can Bank vending.</p>
                  <span className="mt-2 inline-block px-2 py-0.5 rounded bg-emerald-50 text-emerald-800 text-[10px] font-bold">
                    Strong Sustainability
                  </span>
                </div>

                <div className="p-4 rounded-2xl border border-slate-200 bg-white">
                  <div className="text-2xl font-bold font-mono text-slate-900 flex items-center gap-2">
                    <span>1.2k</span>
                    <span className="text-xs text-emerald-600 font-sans font-bold">&uarr; +15%</span>
                  </div>
                  <p className="text-xs text-slate-500 mt-1">total user interactions (views + clicks + saves).</p>
                  <span className="mt-2 inline-block px-2 py-0.5 rounded bg-blue-50 text-blue-800 text-[10px] font-bold">
                    Growing Interest
                  </span>
                </div>
              </div>

              {/* AI Recommendation callout box matching screenshot */}
              <div className="p-5 rounded-2xl bg-gradient-to-r from-amber-50/80 to-amber-100/50 border border-[#D4AF37]/40 flex items-start gap-4">
                <div className="w-10 h-10 rounded-2xl bg-[#D4AF37] text-slate-950 flex items-center justify-center shrink-0">
                  <Sparkles className="w-5 h-5 fill-slate-950" />
                </div>
                <div>
                  <h4 className="text-sm font-bold text-slate-900">AI Recommendation: Demand is High</h4>
                  <p className="text-xs text-slate-700 mt-0.5 leading-relaxed">
                    We recommend launching a new 2ml discovery sample campaign for The Ordinary, bundling it with
                    COSRX Snail Mucin for optimal combination-skin routines in Cairo.
                  </p>
                </div>
              </div>

              {/* Recommended Actions */}
              <div className="space-y-2.5">
                <span className="text-xs font-bold text-slate-800 uppercase tracking-wider block">
                  Recommended Actions
                </span>
                <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                  <div className="flex items-center gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span className="text-slate-700">Launch targeted sample box</span>
                  </div>
                  <div className="flex items-center gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span className="text-slate-700">Highlight recycling incentives</span>
                  </div>
                  <div className="flex items-center gap-2 p-3 rounded-xl bg-slate-50 border border-slate-200">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span className="text-slate-700">Amplify UGC TikTok reviews</span>
                  </div>
                </div>
              </div>

              <div className="pt-2">
                <button
                  onClick={() => showToast('Exporting AI Insights PDF...')}
                  className="w-full py-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs flex items-center justify-center gap-2 cursor-pointer shadow-md"
                >
                  <Download className="w-4 h-4" />
                  <span>Export PDF Report</span>
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      {/* ADD PRODUCT MODAL */}
      <AddProductModal
        isOpen={isAddProductOpen}
        existingProducts={products}
        onClose={() => setIsAddProductOpen(false)}
        onProductAdded={(newProd) => {
          setProducts(zawqStore.getProducts());
          showToast(`Saved ${newProd.name} to Firestore catalog.`);
        }}
      />

      {/* EDIT PRODUCT MODAL */}
      <EditProductModal
        product={editingProduct}
        existingProducts={products}
        verifiedBatchUnits={editingProduct ? getVerifiedBatchUnits(editingProduct.id) : null}
        onClose={() => setEditingProduct(null)}
        onManageBatches={(productId) => navigateToProductBatches(productId)}
        onProductUpdated={(updated) => {
          setProducts(zawqStore.getProducts());
          showToast(`Updated ${updated.name} in Firestore catalog.`);
        }}
      />

      {/* FIREBASE SYNC & UPLOAD MODAL */}
      <FirebaseSyncModal
        isOpen={isFirebaseSyncOpen}
        onClose={() => setIsFirebaseSyncOpen(false)}
        onSuccess={(count, target) => {
          setProducts(zawqStore.getProducts());
          showToast(
            target === 'firestore'
              ? `Uploaded ${count} products to Firestore catalog.`
              : `Saved ${count} products to local catalog cache only (not uploaded to Firestore).`
          );
        }}
      />

      {/* BRAND REPORT MODAL matching my_dashboard_88ba90f1.jfif popup */}
      {showBrandReportModal && (
        <div
          onClick={() => setShowBrandReportModal(false)}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white rounded-3xl p-6 border border-slate-200 shadow-2xl space-y-4 text-slate-800 animate-in zoom-in-95 duration-200"
          >
            <div className="flex items-center justify-between pb-2 border-b border-slate-100">
              <span className="font-serif-brand font-bold text-xl text-slate-900">
                Zawq<span className="text-[#D4AF37]">.</span> Report
              </span>
              <button onClick={() => setShowBrandReportModal(false)} className="p-1 text-slate-400 hover:text-black">
                <XCircle className="w-5 h-5" />
              </button>
            </div>

            <h3 className="text-base font-bold text-slate-900">
              Brand Sentiment Report: {selectedReportBrand}
            </h3>

            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs leading-relaxed text-slate-600">
              <strong className="text-slate-900 block mb-1">Executive Summary:</strong>
              {selectedReportBrand} dominates the skincare category with an exceptional 92% sentiment score. User analysis reveals a strategic gap in moisturizers, presenting high potential for targeted sampling.
            </div>

            <div className="grid grid-cols-3 gap-2 text-center">
              <div className="p-2.5 rounded-xl bg-slate-100">
                <div className="font-mono font-bold text-slate-900">8,432</div>
                <div className="text-[10px] text-slate-500">Favorites</div>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-100">
                <div className="font-mono font-bold text-slate-900">1,204</div>
                <div className="text-[10px] text-slate-500">Skips</div>
              </div>
              <div className="p-2.5 rounded-xl bg-emerald-100 text-emerald-800">
                <div className="font-mono font-bold">92%</div>
                <div className="text-[10px]">Positive</div>
              </div>
            </div>

            <div className="flex items-center gap-2 pt-2">
              <button
                onClick={() => {
                  showToast('Downloaded PDF Report');
                  setShowBrandReportModal(false);
                }}
                className="flex-1 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs flex items-center justify-center gap-1.5"
              >
                <Download className="w-4 h-4" />
                <span>Download PDF</span>
              </button>
              <button
                onClick={() => setShowBrandReportModal(false)}
                className="px-4 py-2.5 rounded-xl border border-slate-200 text-slate-600 font-semibold text-xs"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
