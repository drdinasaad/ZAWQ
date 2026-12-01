import React, { useEffect, useMemo, useState } from 'react';
import {
  X,
  ShoppingBag,
  Trash2,
  Plus,
  Minus,
  Truck,
  CheckCircle2,
  AlertTriangle,
  Loader2,
  RefreshCw,
  ShieldCheck,
  MapPin,
  Phone,
  User,
  Sparkles,
  Package,
} from 'lucide-react';
import {
  COD_STATUS_LABELS,
  EGYPT_GOVERNORATES,
  MAX_ITEM_QUANTITY,
  roundCurrencyEgp,
  validateAndNormalizeEgyptianMobile,
} from '../shared/orderConstants';
import { CodOrder, CodShippingConfig } from '../types';
import { CodCartSummary, generateCodIdempotencyKey } from '../services/cartService';
import {
  fetchCodShippingConfig,
  submitCodOrder,
} from '../services/orderApiService';
import { sanitizeImageUrl } from '../services/catalogSanitizer';

interface CartCheckoutDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  cartSummary: CodCartSummary;
  onUpdateQuantity: (productId: string, quantity: number) => void;
  onRemoveItem: (productId: string) => void;
  onClearCart: () => void;
  isAuthenticated: boolean;
  defaultFullName?: string;
  onOpenAuth?: () => void;
  onOrderCreated?: (order: CodOrder) => void;
  onRefreshInventory?: () => void;
  language: 'en' | 'ar';
  theme: 'dark' | 'light';
}

export const CartCheckoutDrawer: React.FC<CartCheckoutDrawerProps> = ({
  isOpen,
  onClose,
  cartSummary,
  onUpdateQuantity,
  onRemoveItem,
  onClearCart,
  isAuthenticated,
  defaultFullName = '',
  onOpenAuth,
  onOrderCreated,
  onRefreshInventory,
  language,
  theme,
}) => {
  const isDark = theme === 'dark';
  const isAr = language === 'ar';

  const [shippingConfig, setShippingConfig] = useState<CodShippingConfig | null>(null);
  const [shippingLoading, setShippingLoading] = useState(false);
  const [shippingError, setShippingError] = useState<string | null>(null);

  const [fullName, setFullName] = useState(defaultFullName);
  const [phone, setPhone] = useState('');
  const [governorate, setGovernorate] = useState('cairo');
  const [city, setCity] = useState('');
  const [addressLine, setAddressLine] = useState('');
  const [notes, setNotes] = useState('');
  const [phoneTouched, setPhoneTouched] = useState(false);

  const [idempotencyKey, setIdempotencyKey] = useState<string>(() =>
    generateCodIdempotencyKey()
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);
  const [confirmedOrder, setConfirmedOrder] = useState<CodOrder | null>(null);

  useEffect(() => {
    if (!fullName.trim() && defaultFullName.trim()) {
      setFullName(defaultFullName.trim());
    }
  }, [defaultFullName]);

  const payloadFingerprint = useMemo(
    () =>
      JSON.stringify({
        items: cartSummary.items.map((i) => ({
          id: i.productId,
          qty: i.quantity,
        })),
        fullName: fullName.trim(),
        phone: phone.trim(),
        governorate,
        city: city.trim(),
        addressLine: addressLine.trim(),
        notes: notes.trim(),
      }),
    [cartSummary.items, fullName, phone, governorate, city, addressLine, notes]
  );

  // Rotate idempotency key only when the order payload itself changes (never during double-click / failed retry)
  useEffect(() => {
    setIdempotencyKey(generateCodIdempotencyKey());
  }, [payloadFingerprint]);

  const loadShipping = React.useCallback(async () => {
    setShippingLoading(true);
    setShippingError(null);
    const res = await fetchCodShippingConfig();
    if (res.ok && res.shippingConfig) {
      setShippingConfig(res.shippingConfig);
    } else {
      setShippingConfig(null);
      setShippingError(
        isAr
          ? res.messageAr || 'تعذر تحميل رسوم الشحن الحالية.'
          : res.messageEn || 'Could not load shipping configuration.'
      );
    }
    setShippingLoading(false);
  }, [isAr]);

  useEffect(() => {
    if (isOpen && !confirmedOrder) {
      void loadShipping();
      onRefreshInventory?.();
    }
  }, [isOpen, confirmedOrder, loadShipping, onRefreshInventory]);

  if (!isOpen) return null;

  const phoneCheck = validateAndNormalizeEgyptianMobile(phone);
  const shippingFeeEgp = shippingConfig ? shippingConfig.shippingFeeEgp : null;
  const finalTotalEgp =
    shippingFeeEgp !== null
      ? roundCurrencyEgp(cartSummary.subtotalEgp + shippingFeeEgp)
      : null;

  const canSubmit =
    !isSubmitting &&
    !shippingLoading &&
    Boolean(shippingConfig?.codEnabled) &&
    shippingFeeEgp !== null &&
    cartSummary.items.length > 0 &&
    cartSummary.allEligible &&
    fullName.trim().length >= 2 &&
    phoneCheck.valid &&
    Boolean(governorate) &&
    city.trim().length >= 2 &&
    addressLine.trim().length >= 6;

  const handleSubmitOrder = async (e: React.FormEvent) => {
    e.preventDefault();
    setPhoneTouched(true);
    setSubmitError(null);

    if (!cartSummary.allEligible || cartSummary.items.length === 0) {
      setSubmitError(
        isAr
          ? 'يرجى إزالة المنتجات غير المتوفرة أو غير الموثقة قبل تأكيد الطلب.'
          : 'Please remove unavailable or unverified items before placing your order.'
      );
      return;
    }

    if (!phoneCheck.valid) {
      setSubmitError(isAr ? phoneCheck.reasonAr || 'رقم الموبايل غير صالح.' : phoneCheck.reasonEn || 'Invalid mobile number.');
      return;
    }

    if (fullName.trim().length < 2 || city.trim().length < 2 || addressLine.trim().length < 6) {
      setSubmitError(
        isAr
          ? 'يرجى استكمال الاسم والمدينة والعنوان التفصيلي.'
          : 'Please fill in your full name, city, and detailed delivery address.'
      );
      return;
    }

    if (!shippingConfig || !shippingConfig.codEnabled) {
      setSubmitError(
        isAr
          ? 'رسوم الشحن غير محملة أو خدمة الدفع عند الاستلام متوقفة حالياً.'
          : 'Shipping fee is unavailable or Cash-on-Delivery is currently paused.'
      );
      return;
    }

    setIsSubmitting(true);
    const result = await submitCodOrder({
      idempotencyKey,
      items: cartSummary.eligibleItems.map((item) => ({
        productId: item.productId,
        quantity: item.quantity,
      })),
      customer: {
        fullName: fullName.trim(),
        phone: phone.trim(),
        governorate,
        city: city.trim(),
        addressLine: addressLine.trim(),
        ...(notes.trim() ? { notes: notes.trim() } : {}),
      },
    });
    setIsSubmitting(false);

    if (!result.ok || !result.order) {
      if (result.errorCode === 'INSUFFICIENT_VERIFIED_STOCK' || result.status === 409) {
        onRefreshInventory?.();
      }
      setSubmitError(
        isAr
          ? result.messageAr || 'تعذر تأكيد الطلب. يرجى المحاولة مرة أخرى.'
          : result.messageEn || 'Could not confirm your order. Please retry.'
      );
      return;
    }

    // Clear cart ONLY after confirmed server persistence
    onClearCart();
    onOrderCreated?.(result.order);
    setConfirmedOrder(result.order);
  };

  const handleStartNewBrowse = () => {
    setConfirmedOrder(null);
    setSubmitError(null);
    setNotes('');
    onClose();
  };

  return (
    <div
      onClick={onClose}
      dir={isAr ? 'rtl' : 'ltr'}
      className="fixed inset-0 z-50 flex items-center justify-center p-2 sm:p-4 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-200 overflow-y-auto"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={isAr ? 'حقيبة الطلب والدفع عند الاستلام' : 'COD Shopping Bag & Checkout'}
        className={`relative w-full max-w-2xl max-h-[92vh] overflow-y-auto overflow-x-hidden rounded-3xl border shadow-2xl p-4 sm:p-6 my-auto font-arabic ${
          isDark
            ? 'bg-[#0E162E] border-[#D4AF37]/35 text-[#F5F5F0]'
            : 'bg-white border-[#E5E5DF] text-[#0A1128]'
        }`}
      >
        {/* Header */}
        <div
          className={`flex items-center justify-between gap-2 pb-4 border-b mb-5 ${
            isDark ? 'border-slate-800' : 'border-[#E5E5DF]'
          }`}
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-10 h-10 rounded-2xl bg-[#D4AF37]/15 border border-[#D4AF37]/40 text-[#D4AF37] flex items-center justify-center shrink-0">
              {confirmedOrder ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-500" />
              ) : (
                <ShoppingBag className="w-5 h-5" />
              )}
            </div>
            <div className="min-w-0">
              <h2 className="text-base sm:text-lg font-bold truncate">
                {confirmedOrder
                  ? isAr
                    ? 'تم تأكيد طلبكِ بنجاح'
                    : 'Order Confirmed (COD)'
                  : isAr
                  ? 'حقيبة الطلب — الدفع عند الاستلام'
                  : 'Full-Size Cash on Delivery Bag'}
              </h2>
              <p className={`text-[11px] truncate ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                {confirmedOrder
                  ? isAr
                    ? 'المنتجات الكاملة الموثقة · مصر'
                    : 'Verified Full-Size Products · Egypt'
                  : isAr
                  ? 'توصيل لجميع المحافظات · الدفع نقداً عند الاستلام فقط'
                  : 'Nationwide Egypt delivery · Cash on Delivery only'}
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label={isAr ? 'إغلاق' : 'Close'}
            className={`p-2 rounded-full border shrink-0 cursor-pointer transition-colors ${
              isDark
                ? 'bg-[#0A1128] border-slate-700 text-slate-400 hover:text-white'
                : 'bg-[#F5F5F0] border-[#E5E5DF] text-slate-600 hover:text-[#0A1128]'
            }`}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* CONFIRMATION STATE */}
        {confirmedOrder ? (
          <div className="space-y-5" data-testid="cod-order-confirmation">
            <div
              className={`p-4 sm:p-5 rounded-2xl border text-center space-y-2 ${
                isDark
                  ? 'bg-emerald-500/10 border-emerald-500/30'
                  : 'bg-emerald-50 border-emerald-200'
              }`}
            >
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/20 text-emerald-500 text-xs font-bold">
                <CheckCircle2 className="w-4 h-4" />
                <span>
                  {isAr
                    ? COD_STATUS_LABELS[confirmedOrder.status].ar
                    : COD_STATUS_LABELS[confirmedOrder.status].en}
                </span>
              </div>
              <div className="text-xs text-slate-400">
                {isAr ? 'رقم الطلب المرجعي' : 'Order Number'}
              </div>
              <div
                className="text-xl sm:text-2xl font-mono font-bold text-[#D4AF37] select-all"
                data-testid="confirmed-order-number"
              >
                {confirmedOrder.orderNumber}
              </div>
              <p className={`text-xs ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                {isAr
                  ? 'تم تسجيل طلبكِ بأمان في النظام، وسيتواصل فريقنا معكِ لتأكيد موعد التوصيل.'
                  : 'Your Cash-on-Delivery order is securely saved. Our team will reach out to confirm delivery.'}
              </p>
              {confirmedOrder.notificationStatus !== 'sent' && (
                <p className={`text-[11px] ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                  {isAr
                    ? 'احتفظي برقم الطلب للمراجعة والمتابعة.'
                    : 'Please keep this order number for your records.'}
                </p>
              )}
            </div>

            {/* Order Items Snapshot */}
            <div
              className={`p-4 rounded-2xl border space-y-2.5 ${
                isDark ? 'bg-[#0A1128] border-slate-800' : 'bg-[#FAF9F5] border-[#E5E5DF]'
              }`}
            >
              <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                {isAr ? 'المنتجات المطلوبة' : 'Items Ordered'}
              </h3>
              <div className="divide-y divide-slate-800/40 space-y-2">
                {confirmedOrder.items.map((item) => (
                  <div
                    key={item.productId}
                    className="flex items-center justify-between gap-2 pt-2 first:pt-0 text-xs"
                  >
                    <div className="min-w-0">
                      <div className="font-bold truncate">
                        {item.brand} — {isAr && item.productNameAr ? item.productNameAr : item.productName}
                      </div>
                      <div className="text-[11px] text-slate-400 font-mono">
                        {item.size} · {item.quantity} × {item.unitPriceEgp} EGP
                      </div>
                    </div>
                    <span className="font-mono font-bold text-[#D4AF37] shrink-0">
                      {item.lineTotalEgp} EGP
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Delivery & Totals */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div
                className={`p-3.5 rounded-2xl border space-y-1 ${
                  isDark ? 'bg-[#0A1128] border-slate-800' : 'bg-[#FAF9F5] border-[#E5E5DF]'
                }`}
              >
                <div className="font-bold text-[#D4AF37] mb-1">
                  {isAr ? 'بيانات التوصيل' : 'Delivery Address'}
                </div>
                <div className="font-semibold">{confirmedOrder.customer.fullName}</div>
                <div className="font-mono text-[11px] text-slate-400" dir="ltr">
                  {confirmedOrder.customer.phone}
                </div>
                <div className={isDark ? 'text-slate-300' : 'text-slate-700'}>
                  {isAr
                    ? confirmedOrder.customer.governorateAr
                    : confirmedOrder.customer.governorateEn}{' '}
                  — {confirmedOrder.customer.city}
                </div>
                <div className={isDark ? 'text-slate-400' : 'text-slate-600'}>
                  {confirmedOrder.customer.addressLine}
                </div>
              </div>

              <div
                className={`p-3.5 rounded-2xl border space-y-1.5 ${
                  isDark ? 'bg-[#0A1128] border-slate-800' : 'bg-[#FAF9F5] border-[#E5E5DF]'
                }`}
              >
                <div className="font-bold text-[#D4AF37] mb-1">
                  {isAr ? 'ملخص الحساب' : 'Payment Summary'}
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">{isAr ? 'المجموع الفرعي' : 'Subtotal'}</span>
                  <span className="font-mono">{confirmedOrder.subtotalEgp} EGP</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">{isAr ? 'رسوم الشحن' : 'Shipping Fee'}</span>
                  <span className="font-mono">{confirmedOrder.shippingFeeEgp} EGP</span>
                </div>
                <div className="flex justify-between pt-1.5 border-t border-slate-700/30 font-bold text-sm">
                  <span>{isAr ? 'الإجمالي عند الاستلام' : 'COD Total'}</span>
                  <span className="font-mono text-[#D4AF37]">{confirmedOrder.totalEgp} EGP</span>
                </div>
                <div className="text-[11px] text-emerald-500 font-semibold">
                  {isAr ? 'طريقة الدفع: الدفع نقداً عند الاستلام' : 'Method: Cash on Delivery'}
                </div>
              </div>
            </div>

            <button
              type="button"
              onClick={handleStartNewBrowse}
              className="w-full py-3 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E2C366] text-slate-950 font-bold text-xs shadow-lg cursor-pointer hover:brightness-105"
            >
              {isAr ? 'العودة إلى ذوق' : 'Continue Browsing Zawq'}
            </button>
          </div>
        ) : cartSummary.items.length === 0 ? (
          /* EMPTY BAG STATE */
          <div className="py-10 text-center space-y-3">
            <div className="w-14 h-14 mx-auto rounded-2xl bg-[#D4AF37]/10 border border-[#D4AF37]/25 flex items-center justify-center text-[#D4AF37]">
              <ShoppingBag className="w-7 h-7" />
            </div>
            <h3 className="text-sm font-bold">
              {isAr ? 'حقيبة الطلب فارغة حالياً' : 'Your COD bag is currently empty'}
            </h3>
            <p className={`text-xs max-w-sm mx-auto ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
              {isAr
                ? 'يمكنكِ إضافة العبوات الكاملة الموثقة السعر والمتوفرة في المخزون لإتمام الطلب بالدفع عند الاستلام.'
                : 'Add in-stock full-size products with verified merchant pricing to check out via Cash on Delivery.'}
            </p>
            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2.5 rounded-xl bg-[#D4AF37] text-slate-950 text-xs font-bold cursor-pointer"
            >
              {isAr ? 'استكشاف المنتجات' : 'Browse Catalog'}
            </button>
          </div>
        ) : (
          /* ACTIVE CART + CHECKOUT FORM */
          <form onSubmit={handleSubmitOrder} className="space-y-5">
            {/* Guest vs Account strip */}
            <div
              className={`p-3 rounded-2xl border flex flex-wrap items-center justify-between gap-2 text-xs ${
                isDark ? 'bg-[#0A1128] border-slate-800' : 'bg-[#FAF9F5] border-[#E5E5DF]'
              }`}
            >
              <span className={isDark ? 'text-slate-300' : 'text-slate-700'}>
                {isAuthenticated
                  ? isAr
                    ? 'تطلبين من حسابكِ المسجل — سيتم حفظ الطلب في سجل حسابكِ.'
                    : 'Signed in — this order will also appear in your account.'
                  : isAr
                  ? 'طلب كزائرة متاح بالكامل — لا يلزم تسجيل الدخول.'
                  : 'Guest checkout is enabled — no account sign-in required.'}
              </span>
              {!isAuthenticated && onOpenAuth && (
                <button
                  type="button"
                  onClick={onOpenAuth}
                  className="text-[11px] font-bold text-[#D4AF37] hover:underline cursor-pointer shrink-0"
                >
                  {isAr ? 'تسجيل الدخول (اختياري)' : 'Sign in (optional)'}
                </button>
              )}
            </div>

            {/* Cart Items List */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  {isAr ? `المنتجات (${cartSummary.totalUnits})` : `Items (${cartSummary.totalUnits})`}
                </h3>
                <button
                  type="button"
                  onClick={onClearCart}
                  className="text-[11px] text-rose-400 hover:text-rose-300 cursor-pointer"
                >
                  {isAr ? 'إفراغ الحقيبة' : 'Clear Bag'}
                </button>
              </div>

              {cartSummary.items.map((item) => {
                const imgUrl = sanitizeImageUrl(item.product?.imageUrl);
                return (
                  <div
                    key={item.productId}
                    className={`p-3 rounded-2xl border flex flex-wrap sm:flex-nowrap items-center justify-between gap-3 ${
                      !item.eligible
                        ? 'border-rose-500/40 bg-rose-500/5'
                        : isDark
                        ? 'bg-[#0A1128] border-slate-800'
                        : 'bg-[#FAF9F5] border-[#E5E5DF]'
                    }`}
                  >
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <div className="w-12 h-12 rounded-xl overflow-hidden bg-slate-900/40 border border-slate-700/40 flex items-center justify-center shrink-0">
                        {imgUrl ? (
                          <img
                            src={imgUrl}
                            alt={item.product?.name || item.productId}
                            className="w-full h-full object-cover"
                            referrerPolicy="no-referrer"
                          />
                        ) : (
                          <Package className="w-5 h-5 text-[#D4AF37]/60" />
                        )}
                      </div>

                      <div className="min-w-0 flex-1">
                        <div className="text-[10px] font-bold uppercase text-[#D4AF37] truncate">
                          {item.product?.brand || 'Zawq'}
                        </div>
                        <div className="text-xs font-bold truncate">
                          {isAr && item.product?.nameAr
                            ? item.product.nameAr
                            : item.product?.name || item.productId}
                        </div>
                        {item.eligible && item.unitPriceEgp !== null ? (
                          <div className="text-[11px] text-slate-400 font-mono">
                            {item.product?.size || 'Full Size'} · {item.unitPriceEgp} EGP
                            {typeof item.availableUnits === 'number' && item.availableUnits > 0
                              ? ` · ${
                                  isAr
                                    ? `المتوفر ${item.availableUnits}`
                                    : `${item.availableUnits} in stock`
                                }`
                              : ''}
                          </div>
                        ) : (
                          <div className="text-[11px] text-rose-400 flex items-center gap-1">
                            <AlertTriangle className="w-3 h-3 shrink-0" />
                            <span className="truncate">
                              {isAr ? item.reasonAr : item.reasonEn}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>

                    <div className="flex items-center justify-between sm:justify-end gap-2.5 w-full sm:w-auto shrink-0">
                      <div className="flex items-center gap-1 rounded-xl border border-slate-700/40 px-1.5 py-1">
                        <button
                          type="button"
                          onClick={() => onUpdateQuantity(item.productId, item.quantity - 1)}
                          aria-label={isAr ? 'تقليل الكمية' : 'Decrease quantity'}
                          className="p-1 rounded-lg hover:bg-slate-700/40 cursor-pointer"
                        >
                          <Minus className="w-3 h-3" />
                        </button>
                        <span className="w-6 text-center text-xs font-mono font-bold tabular-nums">
                          {item.quantity}
                        </span>
                        <button
                          type="button"
                          disabled={
                            item.quantity >=
                              (typeof item.availableUnits === 'number' && item.availableUnits > 0
                                ? Math.min(MAX_ITEM_QUANTITY, item.availableUnits)
                                : MAX_ITEM_QUANTITY) || !item.eligible
                          }
                          onClick={() => onUpdateQuantity(item.productId, item.quantity + 1)}
                          aria-label={isAr ? 'زيادة الكمية' : 'Increase quantity'}
                          className="p-1 rounded-lg hover:bg-slate-700/40 disabled:opacity-40 cursor-pointer"
                        >
                          <Plus className="w-3 h-3" />
                        </button>
                      </div>

                      <div className="text-xs font-mono font-bold text-[#D4AF37] min-w-[66px] text-end tabular-nums">
                        {item.lineTotalEgp !== null ? `${item.lineTotalEgp} EGP` : '—'}
                      </div>

                      <button
                        type="button"
                        onClick={() => onRemoveItem(item.productId)}
                        aria-label={isAr ? 'إزالة المنتج' : 'Remove item'}
                        className="p-1.5 rounded-lg text-slate-400 hover:text-rose-500 cursor-pointer"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Shipping Details Form */}
            <div
              className={`p-4 rounded-2xl border space-y-3.5 ${
                isDark ? 'bg-[#0A1128]/70 border-slate-800' : 'bg-[#FAF9F5] border-[#E5E5DF]'
              }`}
            >
              <div className="flex items-center gap-2 text-xs font-bold text-[#D4AF37]">
                <MapPin className="w-4 h-4" />
                <span>{isAr ? 'بيانات التوصيل في مصر' : 'Egypt Delivery Information'}</span>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                <div>
                  <label className="block font-semibold mb-1">
                    {isAr ? 'الاسم الكامل' : 'Full Name'} <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative">
                    <User className="w-3.5 h-3.5 text-slate-400 absolute top-3 start-3" />
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder={isAr ? 'مثال: سارة أحمد محمود' : 'e.g. Sara Ahmed'}
                      className={`w-full ps-9 pe-3 py-2 rounded-xl border focus:outline-none focus:border-[#D4AF37] ${
                        isDark
                          ? 'bg-[#0E162E] border-slate-700 text-white'
                          : 'bg-white border-slate-300 text-slate-900'
                      }`}
                    />
                  </div>
                </div>

                <div>
                  <label className="block font-semibold mb-1">
                    {isAr ? 'رقم الموبايل المصري' : 'Egyptian Mobile'}{' '}
                    <span className="text-rose-500">*</span>
                  </label>
                  <div className="relative">
                    <Phone className="w-3.5 h-3.5 text-slate-400 absolute top-3 start-3" />
                    <input
                      type="tel"
                      required
                      dir="ltr"
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      onBlur={() => setPhoneTouched(true)}
                      placeholder="010xxxxxxxx"
                      className={`w-full ps-9 pe-3 py-2 rounded-xl border font-mono focus:outline-none focus:border-[#D4AF37] ${
                        phoneTouched && !phoneCheck.valid
                          ? 'border-rose-500'
                          : isDark
                          ? 'bg-[#0E162E] border-slate-700 text-white'
                          : 'bg-white border-slate-300 text-slate-900'
                      }`}
                    />
                  </div>
                  {phoneTouched && !phoneCheck.valid && (
                    <p className="text-[11px] text-rose-400 mt-1">
                      {isAr ? phoneCheck.reasonAr : phoneCheck.reasonEn}
                    </p>
                  )}
                </div>

                <div>
                  <label className="block font-semibold mb-1">
                    {isAr ? 'المحافظة' : 'Governorate'} <span className="text-rose-500">*</span>
                  </label>
                  <select
                    value={governorate}
                    onChange={(e) => setGovernorate(e.target.value)}
                    className={`w-full px-3 py-2 rounded-xl border focus:outline-none focus:border-[#D4AF37] cursor-pointer ${
                      isDark
                        ? 'bg-[#0E162E] border-slate-700 text-white'
                        : 'bg-white border-slate-300 text-slate-900'
                    }`}
                  >
                    {EGYPT_GOVERNORATES.map((gov) => (
                      <option key={gov.id} value={gov.id}>
                        {isAr ? gov.nameAr : gov.nameEn}
                      </option>
                    ))}
                  </select>
                </div>

                <div>
                  <label className="block font-semibold mb-1">
                    {isAr ? 'المدينة / المنطقة' : 'City / Area'}{' '}
                    <span className="text-rose-500">*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={city}
                    onChange={(e) => setCity(e.target.value)}
                    placeholder={isAr ? 'مثال: المعادي / الشيخ زايد' : 'e.g. Maadi / Sheikh Zayed'}
                    className={`w-full px-3 py-2 rounded-xl border focus:outline-none focus:border-[#D4AF37] ${
                      isDark
                        ? 'bg-[#0E162E] border-slate-700 text-white'
                        : 'bg-white border-slate-300 text-slate-900'
                    }`}
                  />
                </div>
              </div>

              <div className="text-xs">
                <label className="block font-semibold mb-1">
                  {isAr ? 'العنوان التفصيلي' : 'Detailed Address'}{' '}
                  <span className="text-rose-500">*</span>
                </label>
                <input
                  type="text"
                  required
                  value={addressLine}
                  onChange={(e) => setAddressLine(e.target.value)}
                  placeholder={
                    isAr
                      ? 'اسم الشارع، رقم العقار، الدور، الشقة، وعلامة مميزة'
                      : 'Street name, building no., floor, apartment, landmark'
                  }
                  className={`w-full px-3 py-2 rounded-xl border focus:outline-none focus:border-[#D4AF37] ${
                    isDark
                      ? 'bg-[#0E162E] border-slate-700 text-white'
                      : 'bg-white border-slate-300 text-slate-900'
                  }`}
                />
              </div>

              <div className="text-xs">
                <label className="block font-semibold mb-1">
                  {isAr ? 'ملاحظات التوصيل (اختياري)' : 'Delivery Notes (Optional)'}
                </label>
                <textarea
                  rows={2}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder={
                    isAr
                      ? 'أوقات التواجد المفضلة أو تعليمات للمندوب...'
                      : 'Preferred delivery hours or courier instructions...'
                  }
                  className={`w-full px-3 py-2 rounded-xl border focus:outline-none focus:border-[#D4AF37] ${
                    isDark
                      ? 'bg-[#0E162E] border-slate-700 text-white'
                      : 'bg-white border-slate-300 text-slate-900'
                  }`}
                />
              </div>
            </div>

            {/* Pre-Submission Summary */}
            <div
              className={`p-4 rounded-2xl border space-y-2.5 text-xs ${
                isDark
                  ? 'bg-[#0A1128] border-[#D4AF37]/40'
                  : 'bg-amber-50/40 border-[#D4AF37]/50'
              }`}
              data-testid="cod-order-summary"
            >
              <div className="flex items-center justify-between">
                <span className="font-bold text-[#D4AF37] flex items-center gap-1.5">
                  <ShieldCheck className="w-4 h-4" />
                  <span>{isAr ? 'ملخص الطلب قبل التأكيد' : 'Order Summary'}</span>
                </span>
                <span className="px-2 py-0.5 rounded-lg bg-emerald-500/15 text-emerald-500 text-[11px] font-bold">
                  {isAr ? 'الدفع عند الاستلام فقط' : 'Cash on Delivery Only'}
                </span>
              </div>

              <div className="flex justify-between">
                <span className="text-slate-400">
                  {isAr ? 'المجموع الفرعي للمنتجات' : 'Items Subtotal'}
                </span>
                <span className="font-mono font-bold">{cartSummary.subtotalEgp} EGP</span>
              </div>

              <div className="flex justify-between items-center gap-2">
                <span className="text-slate-400 flex items-center gap-1.5">
                  <Truck className="w-3.5 h-3.5" />
                  <span>{isAr ? 'رسوم الشحن' : 'Shipping Fee'}</span>
                </span>
                {shippingLoading ? (
                  <span className="inline-flex items-center gap-1 text-slate-400">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    <span>{isAr ? 'جاري الحساب...' : 'Loading...'}</span>
                  </span>
                ) : shippingError ? (
                  <button
                    type="button"
                    onClick={() => void loadShipping()}
                    className="inline-flex items-center gap-1 text-rose-400 hover:underline cursor-pointer"
                  >
                    <RefreshCw className="w-3 h-3" />
                    <span>{isAr ? 'إعادة المحاولة' : 'Retry'}</span>
                  </button>
                ) : (
                  <span className="font-mono font-bold" data-testid="cod-shipping-fee">
                    {shippingFeeEgp} EGP
                  </span>
                )}
              </div>

              {shippingError && (
                <p className="text-[11px] text-rose-400">{shippingError}</p>
              )}

              <div className="flex justify-between pt-2 border-t border-slate-700/30 text-sm font-bold">
                <span>
                  {isAr ? 'الإجمالي المستحق عند الاستلام' : 'Total Due on Delivery'}
                </span>
                <span className="font-mono text-[#D4AF37]" data-testid="cod-final-total">
                  {finalTotalEgp !== null ? `${finalTotalEgp} EGP` : '—'}
                </span>
              </div>
            </div>

            {submitError && (
              <div
                role="alert"
                className="p-3 rounded-xl bg-rose-500/15 border border-rose-500/40 text-rose-400 text-xs flex items-start gap-2"
              >
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{submitError}</span>
              </div>
            )}

            <button
              type="submit"
              disabled={!canSubmit}
              data-testid="submit-cod-order-btn"
              className="w-full py-3.5 px-4 rounded-2xl bg-gradient-to-r from-[#D4AF37] to-[#E2C366] text-slate-950 font-bold text-xs sm:text-sm shadow-xl flex items-center justify-center gap-2 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed hover:brightness-105 transition-all"
            >
              {isSubmitting ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>{isAr ? 'جاري تأكيد الطلب...' : 'Confirming Order...'}</span>
                </>
              ) : (
                <>
                  <Sparkles className="w-4 h-4" />
                  <span>
                    {finalTotalEgp !== null
                      ? isAr
                        ? `تأكيد الطلب — الدفع عند الاستلام (${finalTotalEgp} ج.م)`
                        : `Confirm COD Order (${finalTotalEgp} EGP)`
                      : isAr
                      ? 'تأكيد الطلب — الدفع عند الاستلام'
                      : 'Confirm COD Order'}
                  </span>
                </>
              )}
            </button>
          </form>
        )}
      </div>
    </div>
  );
};
