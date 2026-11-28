import React, { useState } from 'react';
import { X, FlaskConical, CheckCircle2, Tag, Info } from 'lucide-react';
import confetti from 'canvas-confetti';
import { Product, UserProfile } from '../types';
import { trackEvent } from '../services/analyticsService';
import { sanitizeImageUrl } from '../services/catalogSanitizer';

interface OrderSampleModalProps {
  isOpen: boolean;
  onClose: () => void;
  productsToSample: Product[];
  userProfile: UserProfile;
  language: 'en' | 'ar';
  theme: 'dark' | 'light';
}

export const OrderSampleModal: React.FC<OrderSampleModalProps> = ({
  isOpen,
  onClose,
  productsToSample,
  userProfile,
  language,
  theme,
}) => {
  const isDark = theme === 'dark';
  const [selectedVoucher, setSelectedVoucher] = useState<string>('');
  const [governorate, setGovernorate] = useState('Cairo / New Cairo');
  const [customerName, setCustomerName] = useState(
    !userProfile.isGuest && userProfile.name ? userProfile.name : ''
  );
  const [phone, setPhone] = useState('');
  const [address, setAddress] = useState('');
  const [isOrdered, setIsOrdered] = useState(false);

  if (!isOpen || productsToSample.length === 0) return null;

  const basePrice = productsToSample.reduce((acc, p) => acc + (p.samplePriceEgp ?? 0), 0);
  const deliveryFee = 35;
  const voucherDiscount = selectedVoucher
    ? userProfile.redeemedVouchers.find((v) => v.code === selectedVoucher)?.discountEgp || 0
    : 0;

  const finalTotal = Math.max(0, basePrice + deliveryFee - voucherDiscount);

  const handlePlaceOrder = (e: React.FormEvent) => {
    e.preventDefault();
    setIsOrdered(true);
    trackEvent('sample_reservation');
    confetti({
      particleCount: 100,
      spread: 70,
      origin: { y: 0.6 },
      colors: ['#D4AF37', '#10B981', '#F59E0B'],
    });
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-200"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`relative w-full max-w-lg rounded-3xl border shadow-2xl p-4 sm:p-8 max-h-[90vh] overflow-y-auto ${
          isDark
            ? 'bg-[#1C2541] border-[#D4AF37]/30 text-[#F5F5F0]'
            : 'bg-white border-[#E5E5DF] text-[#0A1128] shadow-[0_12px_45px_rgba(10,17,40,0.12)]'
        }`}
      >
        <button
          onClick={onClose}
          className={`absolute top-4 sm:top-5 end-4 sm:end-5 p-1.5 rounded-lg transition-colors cursor-pointer ${
            isDark ? 'text-slate-400 hover:text-white hover:bg-slate-800' : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
          }`}
        >
          <X className="w-5 h-5" />
        </button>

        {!isOrdered ? (
          <div>
            <div className="flex items-start sm:items-center gap-3 mb-5 pe-7">
              <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-[#D4AF37]/20 border border-[#D4AF37]/40 flex items-center justify-center text-[#D4AF37] shrink-0">
                <FlaskConical className="w-5 h-5 sm:w-6 sm:h-6" />
              </div>
              <div className="min-w-0">
                <h3 className="text-lg sm:text-xl font-bold font-serif-brand font-arabic">
                  {language === 'ar' ? 'طلب حجز عينات التجربة' : 'Request Discovery Sample Reservation'}
                </h3>
                <p className={`text-xs ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                  {language === 'ar'
                    ? 'طلب حجز مبدئي — توفر العينات وأحجامها غير مؤكد مسبقاً ويتم تأكيده هاتفياً بدون دفع إلكتروني'
                    : 'Request only — sample stock and vial size are unverified until coordinator confirms by phone (no card charge)'}
                </p>
              </div>
            </div>

            {/* Selected Samples List */}
            <div className="space-y-2 mb-6">
              <span className="text-xs font-bold uppercase tracking-wider text-slate-400 block mb-1">
                {language === 'ar' ? 'المنتجات في طلب الحجز' : 'Requested Sample Items'}
              </span>
              {productsToSample.map((p) => {
                const cleanImg = sanitizeImageUrl(p.imageUrl);
                return (
                <div
                  key={p.id}
                  className={`flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 p-3 rounded-xl border ${
                    isDark ? 'bg-[#10192d] border-slate-800' : 'bg-[#F5F5F0] border-[#E5E5DF]'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0 flex-1">
                    {cleanImg ? (
                      <img
                        src={cleanImg}
                        alt={p.name}
                        className="w-10 h-10 rounded-lg object-cover shrink-0"
                        referrerPolicy="no-referrer"
                      />
                    ) : (
                      <div className="w-10 h-10 rounded-lg bg-slate-900/40 flex items-center justify-center shrink-0">
                        <FlaskConical className="w-4 h-4 text-[#D4AF37]/60" />
                      </div>
                    )}
                    <div className="min-w-0">
                      <p className="text-xs font-bold line-clamp-1">{p.name}</p>
                      <p className="text-[11px] text-slate-400">
                        {p.brand} ·{' '}
                        <span className={p.sampleSize ? 'text-[#D4AF37] font-semibold' : 'text-slate-400'}>
                          {p.sampleSize
                            ? p.sampleSize
                            : language === 'ar'
                            ? 'حجم العينة غير محدد'
                            : 'Sample size unverified'}
                        </span>
                      </p>
                    </div>
                  </div>
                  <span className="text-xs font-mono font-bold tabular-nums text-end shrink-0">
                    {typeof p.samplePriceEgp === 'number' && p.samplePriceEgp > 0
                      ? `${p.samplePriceEgp} EGP${p.priceVerified ? '' : language === 'ar' ? ' (تقديري)' : ' (est.)'}`
                      : language === 'ar'
                      ? 'غير متوفر'
                      : 'Unavailable'}
                  </span>
                </div>
                );
              })}
            </div>

            {/* Form */}
            <form onSubmit={handlePlaceOrder} className="space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-400 mb-1">
                    {language === 'ar' ? 'الاسم بالكامل' : 'Full Name'}
                  </label>
                  <input
                    type="text"
                    required
                    value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)}
                    className={`w-full text-xs p-2.5 rounded-xl border focus:border-[#D4AF37] focus:outline-none ${
                      isDark ? 'bg-[#10192d] text-slate-200 border-slate-700' : 'bg-[#F5F5F0] text-[#0A1128] border-[#E5E5DF]'
                    }`}
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-400 mb-1">
                    {language === 'ar' ? 'رقم الهاتف (واتساب)' : 'Phone Number (Egypt)'}
                  </label>
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => setPhone(e.target.value)}
                    className={`w-full text-xs p-2.5 rounded-xl border focus:border-[#D4AF37] focus:outline-none font-mono ${
                      isDark ? 'bg-[#10192d] text-slate-200 border-slate-700' : 'bg-[#F5F5F0] text-[#0A1128] border-[#E5E5DF]'
                    }`}
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1">
                  {language === 'ar' ? 'المحافظة / المنطقة' : 'Governorate / Zone'}
                </label>
                <select
                  value={governorate}
                  onChange={(e) => setGovernorate(e.target.value)}
                  className={`w-full text-xs p-2.5 rounded-xl border focus:border-[#D4AF37] focus:outline-none ${
                    isDark ? 'bg-[#10192d] text-slate-200 border-slate-700' : 'bg-[#F5F5F0] text-[#0A1128] border-[#E5E5DF]'
                  }`}
                >
                  <option>Cairo / New Cairo</option>
                  <option>Cairo / Maadi</option>
                  <option>Cairo / Nasr City & Heliopolis</option>
                  <option>Giza / Sheikh Zayed & October</option>
                  <option>Alexandria</option>
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-400 mb-1">
                  {language === 'ar' ? 'العنوان بالتفصيل' : 'Street & Apartment'}
                </label>
                <input
                  type="text"
                  required
                  value={address}
                  onChange={(e) => setAddress(e.target.value)}
                  className={`w-full text-xs p-2.5 rounded-xl border focus:border-[#D4AF37] focus:outline-none ${
                    isDark ? 'bg-[#10192d] text-slate-200 border-slate-700' : 'bg-[#F5F5F0] text-[#0A1128] border-[#E5E5DF]'
                  }`}
                />
              </div>

              {/* Eco Points Voucher Discount Dropdown */}
              {userProfile.redeemedVouchers.length > 0 && (
                <div>
                  <label className="block text-xs font-semibold text-[#D4AF37] mb-1 flex items-center gap-1">
                    <Tag className="w-3.5 h-3.5" />
                    <span>{language === 'ar' ? 'تطبيق خصم نقاط Eco Points' : 'Apply Eco Points Voucher'}</span>
                  </label>
                  <select
                    value={selectedVoucher}
                    onChange={(e) => setSelectedVoucher(e.target.value)}
                    className={`w-full text-xs p-2.5 rounded-xl border focus:border-[#D4AF37] focus:outline-none font-medium ${
                      isDark ? 'bg-[#10192d] text-[#D4AF37] border-[#D4AF37]/40' : 'bg-[#F5F5F0] text-[#0A1128] border-[#D4AF37]/40'
                    }`}
                  >
                    <option value="">No voucher selected</option>
                    {userProfile.redeemedVouchers.map((v) => (
                      <option key={v.code} value={v.code}>
                        {v.code} (-{v.discountEgp} EGP)
                      </option>
                    ))}
                  </select>
                </div>
              )}

              {/* Pricing breakdown */}
              <div
                className={`p-3.5 rounded-xl border space-y-1.5 text-xs ${
                  isDark ? 'bg-[#0A1128] border-slate-800' : 'bg-[#F5F5F0] border-[#E5E5DF]'
                }`}
              >
                <div className="flex items-center justify-between gap-2 text-slate-400">
                  <span>{language === 'ar' ? 'المجموع الفرعي المقدر للعينات:' : 'Estimated Samples Subtotal:'}</span>
                  <span className="font-mono shrink-0">
                    {basePrice} EGP{language === 'ar' ? ' (تقديري)' : ' (est.)'}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 text-slate-400">
                  <span>Fast Courier Delivery:</span>
                  <span className="font-mono shrink-0">+{deliveryFee} EGP</span>
                </div>
                {voucherDiscount > 0 && (
                  <div className="flex items-center justify-between gap-2 text-emerald-500 font-semibold">
                    <span>Eco Points Discount:</span>
                    <span className="font-mono shrink-0">-{voucherDiscount} EGP</span>
                  </div>
                )}
                <div className={`pt-2 border-t flex items-center justify-between gap-2 font-bold text-sm ${isDark ? 'border-slate-800' : 'border-[#E5E5DF]'}`}>
                  <span>{language === 'ar' ? 'الإجمالي المقدر (الدفع عند الاستلام):' : 'Estimated Total (Pay on Delivery):'}</span>
                  <span className="text-[#8C6D1F] dark:text-[#D4AF37] font-mono tabular-nums shrink-0">{finalTotal} EGP</span>
                </div>
              </div>

              <div
                className={`p-2.5 rounded-xl border flex items-start gap-2 text-[11px] font-arabic ${
                  isDark ? 'bg-[#0A1128] border-slate-800 text-slate-300' : 'bg-amber-50/70 border-amber-200 text-amber-900'
                }`}
              >
                <Info className="w-4 h-4 text-[#D4AF37] shrink-0 mt-0.5" />
                <span>
                  {language === 'ar'
                    ? 'هذا النموذج يسجل طلب حجز عينة فقط ولا يتم خصم أي بطاقة ائتمان أو معالجة دفع إلكتروني عبر المتصفح.'
                    : 'This form submits a sample reservation request only — no live payment gateway or card charge is processed online.'}
                </span>
              </div>

              <button
                type="submit"
                className="w-full py-3.5 px-4 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#C79448] text-slate-950 font-bold text-sm shadow-md hover:brightness-105 active:scale-98 transition-all cursor-pointer font-arabic"
              >
                {language === 'ar'
                  ? `إرسال طلب حجز العينات (${finalTotal} ج.م تقديرياً عند الاستلام)`
                  : `Submit Sample Reservation (Est. ${finalTotal} EGP COD)`}
              </button>
            </form>
          </div>
        ) : (
          <div className="flex flex-col items-center justify-center py-8 text-center animate-in zoom-in-95">
            <div className="w-16 h-16 rounded-full bg-emerald-500/20 border-2 border-emerald-500 flex items-center justify-center mb-4 text-emerald-500">
              <CheckCircle2 className="w-8 h-8" />
            </div>

            <h3 className="text-xl font-bold font-serif-brand mb-1 font-arabic">
              {language === 'ar' ? 'تم استلام طلب حجز العينات! 📦' : 'Sample Reservation Request Received! 📦'}
            </h3>
            <p className={`text-xs mb-6 max-w-sm font-arabic ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
              {language === 'ar'
                ? `سيتواصل معكِ منسق ذوق لتأكيد توفر العينات وموعد التسليم إلى ${address} (الدفع عند الاستلام فقط).`
                : `A Zawq coordinator will confirm vial availability and delivery scheduling to ${address} (Pay on Delivery only).`}
            </p>

            <button
              onClick={onClose}
              className="py-3 px-8 rounded-xl bg-[#D4AF37] text-slate-950 font-bold text-xs uppercase tracking-wider shadow hover:brightness-105 cursor-pointer"
            >
              {language === 'ar' ? 'العودة للتصفح' : 'Back to Browsing'}
            </button>
          </div>
        )}
      </div>
    </div>
  );
};
