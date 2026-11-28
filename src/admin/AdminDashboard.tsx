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
  Eye
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { zawqStore, AdminOrder, AdminReview } from '../services/store';
import { Product } from '../types';
import { AddProductModal } from './AddProductModal';
import { FirebaseSyncModal } from './FirebaseSyncModal';
import { subscribeToProductsFromFirestore } from '../services/firebase';
import { isVerifiedAffiliateUrl, sanitizeImageUrl, sanitizeMerchantUrl } from '../services/catalogSanitizer';

type AdminTab =
  | 'overview'
  | 'products'
  | 'orders'
  | 'reviews'
  | 'analytics'
  | 'taste-insights'
  | 'market-reports'
  | 'ai-insights'
  | 'inventory';

interface AdminDashboardProps {
  onLogout: () => void;
  onExitToStore: () => void;
}

export const AdminDashboard: React.FC<AdminDashboardProps> = ({ onLogout, onExitToStore }) => {
  const [activeTab, setActiveTab] = useState<AdminTab>('overview');
  const [products, setProducts] = useState<Product[]>(zawqStore.getProducts());
  const [orders, setOrders] = useState<AdminOrder[]>(zawqStore.getOrders());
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

  useEffect(() => {
    const unsubStore = zawqStore.subscribe(() => {
      setProducts(zawqStore.getProducts());
      setOrders(zawqStore.getOrders());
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

  const showToast = (msg: string) => {
    setToastMessage(msg);
    setTimeout(() => setToastMessage(null), 3000);
  };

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

  const handleUpdateOrderStatus = (orderId: string, status: AdminOrder['status']) => {
    zawqStore.updateOrderStatus(orderId, status);
    showToast(`Order status updated to ${status}`);
  };

  // Filtered Products
  const filteredProducts = products.filter((p) => {
    if (brandFilter !== 'All' && p.brand !== brandFilter) return false;
    const isInStock = p.availabilityStatus === 'in_stock' || p.inStock === true;
    const isOutOfStock = p.availabilityStatus === 'out_of_stock' || p.inStock === false;
    if (statusFilter === 'Active' && !isInStock) return false;
    if (statusFilter === 'Out of Stock' && !isOutOfStock) return false;
    if (statusFilter === 'Unverified' && (isInStock || isOutOfStock)) return false;
    if (!searchQuery.trim()) return true;
    const q = searchQuery.toLowerCase();
    return p.name.toLowerCase().includes(q) || p.brand.toLowerCase().includes(q);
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
                {orders.filter((o) => o.status === 'Pending').length}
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
            { id: 'orders', label: `Orders (${orders.filter((o) => o.status === 'Pending').length})` },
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
                  {orders.slice(0, 3).map((order) => (
                    <div
                      key={order.id}
                      className="flex items-center justify-between p-3 rounded-xl bg-slate-50 border border-slate-100 text-xs"
                    >
                      <div>
                        <div className="font-bold text-slate-900">{order.userName}</div>
                        <div className="text-[11px] text-slate-500">{order.productName}</div>
                      </div>
                      <div className="text-right">
                        <div className="font-bold text-slate-900 font-mono">{order.totalEgp} EGP</div>
                        <span className="text-[10px] px-2 py-0.5 rounded-full bg-amber-100 text-amber-800 font-semibold">
                          {order.status}
                        </span>
                      </div>
                    </div>
                  ))}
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
                  Manage your product catalog, add new products, and update sample availability.
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 sm:gap-2.5">
                <button
                  onClick={() => setIsFirebaseSyncOpen(true)}
                  className="px-3 sm:px-3.5 py-2 rounded-xl bg-gradient-to-r from-amber-50 to-amber-100/80 hover:from-amber-100 hover:to-amber-200 border border-amber-300 text-amber-950 font-bold text-xs flex items-center gap-1.5 shadow-sm cursor-pointer transition-all hover:scale-[1.02]"
                >
                  <Sparkles className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />
                  <span>⚡ Sync 109 Products (JSON & Firestore)</span>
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
                  <option value="Active">Active</option>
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
                      <th className="py-3 px-4">Est. Full Price</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4 text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {paginatedProducts.map((p) => (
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
                          <div className="text-[10px] text-slate-400">{p.size} • {p.category}</div>
                        </td>
                        <td className="py-3 px-4 font-medium text-slate-700">{p.brand}</td>
                        <td className="py-3 px-4 font-mono font-bold text-[#D4AF37]">
                          {typeof p.samplePriceEgp === 'number'
                            ? `${p.samplePriceEgp} EGP${p.priceVerified ? '' : ' (est.)'}`
                            : 'Unavailable'}
                        </td>
                        <td className="py-3 px-4 font-mono text-slate-600">
                          {typeof p.priceEgp === 'number'
                            ? `${p.priceEgp} EGP${p.priceVerified ? '' : ' (est.)'}`
                            : 'Unavailable'}
                        </td>
                        <td className="py-3 px-4">
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                              p.availabilityStatus === 'in_stock' || p.inStock === true
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : p.availabilityStatus === 'out_of_stock' || p.inStock === false
                                ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                : 'bg-slate-100 text-slate-600 border border-slate-200'
                            }`}
                          >
                            {p.availabilityStatus === 'in_stock' || p.inStock === true
                              ? 'Active'
                              : p.availabilityStatus === 'out_of_stock' || p.inStock === false
                              ? 'Out of Stock'
                              : 'Unverified'}
                          </span>
                        </td>
                        <td className="py-3 px-4 text-right">
                          <div className="flex items-center justify-end gap-1.5">
                            <button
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
                              onClick={() => handleDeleteProduct(p.id, p.name)}
                              className="p-1.5 rounded-lg text-rose-400 hover:text-rose-700 hover:bg-rose-50 cursor-pointer"
                              title="Delete Product"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    ))}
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

        {/* TAB 3: ORDERS SCREEN matching Zawq_Admin_Dashboard_Collection_0e476a01.png top right */}
        {activeTab === 'orders' && (
          <div className="p-4 sm:p-8 space-y-6">
            <div className="flex items-center justify-between">
              <div>
                <h1 className="text-2xl font-bold font-serif-brand text-slate-900">Orders</h1>
                <p className="text-xs text-slate-500">Track and manage customer discovery sample boxes & orders.</p>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs">
                  <thead className="bg-slate-50 border-b border-slate-200 text-slate-500 font-semibold uppercase text-[10px] tracking-wider">
                    <tr>
                      <th className="py-3 px-4">Order ID</th>
                      <th className="py-3 px-4">User Name</th>
                      <th className="py-3 px-4">Product Box</th>
                      <th className="py-3 px-4">Size</th>
                      <th className="py-3 px-4">Total EGP</th>
                      <th className="py-3 px-4">Status</th>
                      <th className="py-3 px-4">Tracking Number</th>
                      <th className="py-3 px-4 text-right">Update Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {orders.map((order) => (
                      <tr key={order.id} className="hover:bg-slate-50/80 transition-colors">
                        <td className="py-3 px-4 font-mono font-bold text-slate-900">{order.orderNumber}</td>
                        <td className="py-3 px-4">
                          <div className="font-semibold text-slate-900">{order.userName}</div>
                          <div className="text-[10px] text-slate-400">{order.userEmail}</div>
                        </td>
                        <td className="py-3 px-4 text-slate-700">{order.productName}</td>
                        <td className="py-3 px-4 text-slate-500 font-mono">{order.size}</td>
                        <td className="py-3 px-4 font-mono font-bold text-slate-900">{order.totalEgp} EGP</td>
                        <td className="py-3 px-4">
                          <span
                            className={`px-2.5 py-0.5 rounded-full text-[10px] font-bold ${
                              order.status === 'Delivered'
                                ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                                : order.status === 'Shipped'
                                ? 'bg-blue-50 text-blue-700 border border-blue-200'
                                : order.status === 'Returned'
                                ? 'bg-slate-100 text-slate-600'
                                : 'bg-amber-50 text-amber-800 border border-amber-200'
                            }`}
                          >
                            {order.status}
                          </span>
                        </td>
                        <td className="py-3 px-4 font-mono text-[11px] text-slate-500">{order.trackingNumber}</td>
                        <td className="py-3 px-4 text-right">
                          <select
                            value={order.status}
                            onChange={(e) => handleUpdateOrderStatus(order.id, e.target.value as any)}
                            className="text-xs py-1 px-2 rounded-lg border border-slate-200 bg-white cursor-pointer"
                          >
                            <option value="Pending">Pending</option>
                            <option value="Shipped">Shipped</option>
                            <option value="Delivered">Delivered</option>
                            <option value="Returned">Returned</option>
                          </select>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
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
        onClose={() => setIsAddProductOpen(false)}
        onProductAdded={(newProd) => {
          showToast(`Added ${newProd.name} to Firestore Catalog! ✨`);
        }}
      />

      {/* FIREBASE SYNC & UPLOAD MODAL */}
      <FirebaseSyncModal
        isOpen={isFirebaseSyncOpen}
        onClose={() => setIsFirebaseSyncOpen(false)}
        onSuccess={(count) => {
          setProducts(zawqStore.getProducts());
          showToast(`Successfully synced ${count} products to catalog! ✨`);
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
