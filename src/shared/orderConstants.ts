export type CodOrderStatus =
  | 'pending_confirmation'
  | 'confirmed'
  | 'preparing'
  | 'shipped'
  | 'delivered'
  | 'cancelled'
  | 'returned';

export const COD_ORDER_STATUSES: readonly CodOrderStatus[] = [
  'pending_confirmation',
  'confirmed',
  'preparing',
  'shipped',
  'delivered',
  'cancelled',
  'returned',
] as const;

export const COD_ORDER_STATUS_SET = new Set<string>(COD_ORDER_STATUSES);

export const PENDING_COD_ORDER_STATUSES = new Set<CodOrderStatus>([
  'pending_confirmation',
  'confirmed',
  'preparing',
]);

export const ALLOWED_ORDER_STATUS_TRANSITIONS: Record<CodOrderStatus, readonly CodOrderStatus[]> = {
  pending_confirmation: ['confirmed', 'preparing', 'cancelled'],
  confirmed: ['preparing', 'shipped', 'cancelled'],
  preparing: ['shipped', 'cancelled'],
  shipped: ['delivered', 'returned', 'cancelled'],
  delivered: ['returned'],
  cancelled: [],
  returned: [],
};

export const COD_STATUS_LABELS: Record<
  CodOrderStatus,
  { en: string; ar: string }
> = {
  pending_confirmation: { en: 'Pending Confirmation', ar: 'بانتظار التأكيد' },
  confirmed: { en: 'Confirmed', ar: 'تم التأكيد' },
  preparing: { en: 'Preparing', ar: 'قيد التجهيز' },
  shipped: { en: 'Shipped', ar: 'تم الشحن' },
  delivered: { en: 'Delivered', ar: 'تم التسليم' },
  cancelled: { en: 'Cancelled', ar: 'ملغي' },
  returned: { en: 'Returned', ar: 'مرتجع' },
};

export interface EgyptGovernorate {
  id: string;
  nameEn: string;
  nameAr: string;
}

export const EGYPT_GOVERNORATES: readonly EgyptGovernorate[] = [
  { id: 'cairo', nameEn: 'Cairo', nameAr: 'القاهرة' },
  { id: 'giza', nameEn: 'Giza', nameAr: 'الجيزة' },
  { id: 'alexandria', nameEn: 'Alexandria', nameAr: 'الإسكندرية' },
  { id: 'qalyubia', nameEn: 'Qalyubia', nameAr: 'القليوبية' },
  { id: 'dakahlia', nameEn: 'Dakahlia', nameAr: 'الدقهلية' },
  { id: 'sharqia', nameEn: 'Sharqia', nameAr: 'الشرقية' },
  { id: 'gharbia', nameEn: 'Gharbia', nameAr: 'الغربية' },
  { id: 'monufia', nameEn: 'Monufia', nameAr: 'المنوفية' },
  { id: 'beheira', nameEn: 'Beheira', nameAr: 'البحيرة' },
  { id: 'kafr_el_sheikh', nameEn: 'Kafr El Sheikh', nameAr: 'كفر الشيخ' },
  { id: 'damietta', nameEn: 'Damietta', nameAr: 'دمياط' },
  { id: 'port_said', nameEn: 'Port Said', nameAr: 'بورسعيد' },
  { id: 'ismailia', nameEn: 'Ismailia', nameAr: 'الإسماعيلية' },
  { id: 'suez', nameEn: 'Suez', nameAr: 'السويس' },
  { id: 'fayoum', nameEn: 'Fayoum', nameAr: 'الفيوم' },
  { id: 'beni_suef', nameEn: 'Beni Suef', nameAr: 'بني سويف' },
  { id: 'minya', nameEn: 'Minya', nameAr: 'المنيا' },
  { id: 'assiut', nameEn: 'Assiut', nameAr: 'أسيوط' },
  { id: 'sohag', nameEn: 'Sohag', nameAr: 'سوهاج' },
  { id: 'qena', nameEn: 'Qena', nameAr: 'قنا' },
  { id: 'luxor', nameEn: 'Luxor', nameAr: 'الأقصر' },
  { id: 'aswan', nameEn: 'Aswan', nameAr: 'أسوان' },
  { id: 'red_sea', nameEn: 'Red Sea', nameAr: 'البحر الأحمر' },
  { id: 'matrouh', nameEn: 'Matrouh', nameAr: 'مطروح' },
  { id: 'new_valley', nameEn: 'New Valley', nameAr: 'الوادي الجديد' },
  { id: 'north_sinai', nameEn: 'North Sinai', nameAr: 'شمال سيناء' },
  { id: 'south_sinai', nameEn: 'South Sinai', nameAr: 'جنوب سيناء' },
] as const;

export const MAX_ORDER_ITEMS = 25;
export const MAX_ITEM_QUANTITY = 20;

/**
 * Explicit baseline courier shipping fee in EGP when ZAWQ_SHIPPING_FEE_EGP or
 * Firestore store_settings/shipping is not explicitly set. Never hidden/silent 0.
 */
export const DEFAULT_COD_SHIPPING_FEE_EGP = 65;

export function normalizeArabicNumerals(input: string): string {
  const arabicIndic = '٠١٢٣٤٥٦٧٨٩';
  const easternArabic = '۰۱۲۳۴۵۶۷۸۹';
  return String(input || '')
    .replace(/[٠-٩]/g, (ch) => String(arabicIndic.indexOf(ch)))
    .replace(/[۰-۹]/g, (ch) => String(easternArabic.indexOf(ch)));
}

export function resolveEgyptGovernorate(raw: unknown): EgyptGovernorate | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().toLowerCase();
  if (!cleaned) return null;
  return (
    EGYPT_GOVERNORATES.find(
      (g) =>
        g.id === cleaned ||
        g.nameEn.toLowerCase() === cleaned ||
        g.nameAr.toLowerCase() === cleaned
    ) ?? null
  );
}

export interface EgyptianPhoneValidationResult {
  valid: boolean;
  normalizedLocal?: string;
  normalizedE164?: string;
  reasonEn?: string;
  reasonAr?: string;
}

export function validateAndNormalizeEgyptianMobile(
  rawPhone: unknown
): EgyptianPhoneValidationResult {
  if (typeof rawPhone !== 'string') {
    return {
      valid: false,
      reasonEn: 'Egyptian mobile number is required.',
      reasonAr: 'رقم الموبايل المصري مطلوب.',
    };
  }

  const normalizedDigits = normalizeArabicNumerals(rawPhone)
    .trim()
    .replace(/[\s\-().]/g, '');

  if (!normalizedDigits) {
    return {
      valid: false,
      reasonEn: 'Egyptian mobile number is required.',
      reasonAr: 'رقم الموبايل المصري مطلوب.',
    };
  }

  // Only optional leading '+' and ASCII digits allowed after formatting cleanup
  if (!/^\+?\d+$/.test(normalizedDigits)) {
    return {
      valid: false,
      reasonEn: 'Please enter a valid Egyptian mobile number (digits only, e.g. 010xxxxxxxx).',
      reasonAr: 'يرجى إدخال رقم موبايل مصري صحيح بالأرقام فقط (مثال: 010xxxxxxxx).',
    };
  }

  let local = normalizedDigits;
  if (local.startsWith('+20')) {
    local = local.slice(3);
  } else if (local.startsWith('0020')) {
    local = local.slice(4);
  } else if (local.startsWith('20') && local.length === 12) {
    local = local.slice(2);
  }

  if (local.length === 10 && local.startsWith('1')) {
    local = `0${local}`;
  }

  if (!/^01[0125]\d{8}$/.test(local)) {
    return {
      valid: false,
      reasonEn: 'Invalid Egyptian mobile number. Must be an 11-digit number starting with 010, 011, 012, or 015.',
      reasonAr: 'رقم الموبايل المصري غير صالح. يجب أن يتكون من 11 رقماً ويبدأ بـ 010 أو 011 أو 012 أو 015.',
    };
  }

  return {
    valid: true,
    normalizedLocal: local,
    normalizedE164: `+20${local.slice(1)}`,
  };
}

export function roundCurrencyEgp(amount: number): number {
  return Math.round(amount * 100) / 100;
}
