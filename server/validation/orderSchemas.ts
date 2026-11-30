import {
  COD_ORDER_STATUS_SET,
  CodOrderStatus,
  MAX_ITEM_QUANTITY,
  MAX_ORDER_ITEMS,
  resolveEgyptGovernorate,
  validateAndNormalizeEgyptianMobile,
} from '../../src/shared/orderConstants';
import { sanitizeControlChars, ValidationFailure, ValidationResult } from './aiSchemas';

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function fail(
  status: 400 | 404,
  error: string,
  messageEn: string,
  messageAr: string
): ValidationFailure {
  return { ok: false, status, error, messageEn, messageAr };
}

function invalidOrderInput(messageEn: string, messageAr: string): ValidationFailure {
  return fail(400, 'INVALID_ORDER_INPUT', messageEn, messageAr);
}

const CREATE_ORDER_ALLOWED_KEYS = new Set([
  'items',
  'customer',
  'idempotencyKey',
  'language',
]);

const CREATE_ORDER_ITEM_ALLOWED_KEYS = new Set(['productId', 'quantity']);

const CUSTOMER_ALLOWED_KEYS = new Set([
  'fullName',
  'phone',
  'governorate',
  'city',
  'addressLine',
  'notes',
]);

const STATUS_UPDATE_ALLOWED_KEYS = new Set(['status', 'note', 'trackingNumber']);
const SHIPPING_CONFIG_ALLOWED_KEYS = new Set(['shippingFeeEgp', 'codEnabled']);

const IDEMPOTENCY_KEY_REGEX = /^[a-zA-Z0-9_-]{8,128}$/;
const PRODUCT_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;

export interface ValidatedOrderItemInput {
  productId: string;
  quantity: number;
}

export interface ValidatedCreateCodOrderInput {
  language: 'en' | 'ar';
  idempotencyKey: string;
  items: ValidatedOrderItemInput[];
  customer: {
    fullName: string;
    phone: string;
    phoneE164: string;
    governorateId: string;
    governorateEn: string;
    governorateAr: string;
    city: string;
    addressLine: string;
    notes?: string;
  };
}

export function validateCreateCodOrderBody(
  body: unknown
): ValidationResult<ValidatedCreateCodOrderInput> {
  if (!isPlainObject(body)) {
    return invalidOrderInput(
      'Order payload must be a JSON object.',
      'بيانات الطلب يجب أن تكون بصيغة JSON صالحة.'
    );
  }

  for (const key of Object.keys(body)) {
    if (!CREATE_ORDER_ALLOWED_KEYS.has(key)) {
      return invalidOrderInput(
        `Unexpected field "${key}" in order request. Totals, prices, status, and customer identity are derived server-side.`,
        `الحقل "${key}" غير مسموح به في طلب الشراء. الأسعار والإجماليات تُحسب من الخادم فقط.`
      );
    }
  }

  if (body.language !== undefined && body.language !== 'en' && body.language !== 'ar') {
    return invalidOrderInput('Field "language" must be "en" or "ar".', 'قيمة اللغة غير صالحة.');
  }
  const language: 'en' | 'ar' = body.language === 'en' ? 'en' : 'ar';

  if (typeof body.idempotencyKey !== 'string' || !IDEMPOTENCY_KEY_REGEX.test(body.idempotencyKey.trim())) {
    return invalidOrderInput(
      'A valid "idempotencyKey" (8-128 alphanumeric/dash/underscore characters) is required.',
      'مفتاح منع التكرار (idempotencyKey) مطلوب وبصيغة صالحة.'
    );
  }
  const idempotencyKey = body.idempotencyKey.trim();

  if (!Array.isArray(body.items) || body.items.length === 0) {
    return invalidOrderInput(
      'Order must include at least one full-size product.',
      'يجب أن يحتوي الطلب على منتج واحد على الأقل.'
    );
  }
  if (body.items.length > MAX_ORDER_ITEMS) {
    return invalidOrderInput(
      `Order cannot exceed ${MAX_ORDER_ITEMS} line items.`,
      `لا يمكن أن يتجاوز الطلب ${MAX_ORDER_ITEMS} منتجات.`
    );
  }

  const mergedByProductId = new Map<string, number>();
  for (let i = 0; i < body.items.length; i += 1) {
    const rawItem = body.items[i];
    if (!isPlainObject(rawItem)) {
      return invalidOrderInput(`Order item at index ${i} must be an object.`, 'عنصر الطلب غير صالح.');
    }
    for (const key of Object.keys(rawItem)) {
      if (!CREATE_ORDER_ITEM_ALLOWED_KEYS.has(key)) {
        return invalidOrderInput(
          `Unexpected field "${key}" in order item ${i}. Prices and item metadata cannot be supplied by the client.`,
          `الحقل "${key}" غير مسموح به داخل عناصر الطلب.`
        );
      }
    }
    if (typeof rawItem.productId !== 'string' || !PRODUCT_ID_REGEX.test(rawItem.productId.trim())) {
      return invalidOrderInput(
        `Item ${i} has an invalid productId.`,
        `معرّف المنتج في العنصر رقم ${i + 1} غير صالح.`
      );
    }
    const productId = rawItem.productId.trim();
    const qty = rawItem.quantity;
    if (
      typeof qty !== 'number' ||
      !Number.isInteger(qty) ||
      qty < 1 ||
      qty > MAX_ITEM_QUANTITY
    ) {
      return invalidOrderInput(
        `Item "${productId}" quantity must be an integer between 1 and ${MAX_ITEM_QUANTITY}.`,
        `الكمية المطلوبة للمنتج يجب أن تكون رقماً صحيحاً بين 1 و ${MAX_ITEM_QUANTITY}.`
      );
    }
    const nextQty = (mergedByProductId.get(productId) || 0) + qty;
    if (nextQty > MAX_ITEM_QUANTITY) {
      return invalidOrderInput(
        `Combined quantity for "${productId}" cannot exceed ${MAX_ITEM_QUANTITY}.`,
        `إجمالي الكمية لنفس المنتج لا يمكن أن يتجاوز ${MAX_ITEM_QUANTITY}.`
      );
    }
    mergedByProductId.set(productId, nextQty);
  }

  const items: ValidatedOrderItemInput[] = Array.from(mergedByProductId.entries()).map(
    ([productId, quantity]) => ({ productId, quantity })
  );

  if (!isPlainObject(body.customer)) {
    return invalidOrderInput(
      'Customer delivery details ("customer") are required.',
      'بيانات التوصيل والعميل مطلوبة.'
    );
  }
  for (const key of Object.keys(body.customer)) {
    if (!CUSTOMER_ALLOWED_KEYS.has(key)) {
      return invalidOrderInput(
        `Unexpected field "${key}" in customer details.`,
        `الحقل "${key}" غير مسموح به في بيانات العميل.`
      );
    }
  }

  if (typeof body.customer.fullName !== 'string') {
    return invalidOrderInput('Full name is required.', 'الاسم بالكامل مطلوب.');
  }
  const fullName = sanitizeControlChars(body.customer.fullName, 100);
  if (fullName.length < 2) {
    return invalidOrderInput(
      'Full name must be at least 2 characters.',
      'يجب أن يتكون الاسم بالكامل من حرفين على الأقل.'
    );
  }

  const phoneCheck = validateAndNormalizeEgyptianMobile(body.customer.phone);
  if (!phoneCheck.valid || !phoneCheck.normalizedLocal || !phoneCheck.normalizedE164) {
    return fail(
      400,
      'INVALID_EGYPTIAN_PHONE',
      phoneCheck.reasonEn || 'Invalid Egyptian mobile number.',
      phoneCheck.reasonAr || 'رقم الموبايل المصري غير صالح.'
    );
  }

  const gov = resolveEgyptGovernorate(body.customer.governorate);
  if (!gov) {
    return invalidOrderInput(
      'Please select a valid Egyptian governorate.',
      'يرجى اختيار محافظة مصرية صالحة.'
    );
  }

  if (typeof body.customer.city !== 'string') {
    return invalidOrderInput('City / area is required.', 'المدينة أو المنطقة مطلوبة.');
  }
  const city = sanitizeControlChars(body.customer.city, 80);
  if (city.length < 2) {
    return invalidOrderInput(
      'City / area must be at least 2 characters.',
      'يجب إدخال اسم المدينة أو المنطقة بشكل واضح.'
    );
  }

  if (typeof body.customer.addressLine !== 'string') {
    return invalidOrderInput('Detailed delivery address is required.', 'عنوان التوصيل بالتفصيل مطلوب.');
  }
  const addressLine = sanitizeControlChars(body.customer.addressLine, 300);
  if (addressLine.length < 8) {
    return invalidOrderInput(
      'Please enter a detailed delivery address (at least 8 characters including street/building).',
      'يرجى كتابة عنوان التوصيل بالتفصيل (8 أحرف على الأقل شامل الشارع ورقم المبنى/الشقة).'
    );
  }

  let notes: string | undefined;
  if (body.customer.notes !== undefined && body.customer.notes !== null) {
    if (typeof body.customer.notes !== 'string') {
      return invalidOrderInput('Delivery notes must be text.', 'ملاحظات التوصيل يجب أن تكون نصاً.');
    }
    const cleanNotes = sanitizeControlChars(body.customer.notes, 300);
    if (cleanNotes) notes = cleanNotes;
  }

  return {
    ok: true,
    data: {
      language,
      idempotencyKey,
      items,
      customer: {
        fullName,
        phone: phoneCheck.normalizedLocal,
        phoneE164: phoneCheck.normalizedE164,
        governorateId: gov.id,
        governorateEn: gov.nameEn,
        governorateAr: gov.nameAr,
        city,
        addressLine,
        ...(notes ? { notes } : {}),
      },
    },
  };
}

export function validateAdminOrderStatusUpdateBody(body: unknown): ValidationResult<{
  status: CodOrderStatus;
  note?: string;
  trackingNumber?: string;
}> {
  if (!isPlainObject(body)) {
    return invalidOrderInput('Request body must be a JSON object.', 'تنسيق الطلب غير صالح.');
  }
  for (const key of Object.keys(body)) {
    if (!STATUS_UPDATE_ALLOWED_KEYS.has(key)) {
      return invalidOrderInput(`Unexpected field "${key}".`, `الحقل "${key}" غير مسموح به.`);
    }
  }
  if (typeof body.status !== 'string' || !COD_ORDER_STATUS_SET.has(body.status)) {
    return invalidOrderInput(
      'Invalid order lifecycle status.',
      'حالة الطلب المحددة غير صالحة.'
    );
  }
  let note: string | undefined;
  if (body.note !== undefined && body.note !== null) {
    if (typeof body.note !== 'string') {
      return invalidOrderInput('Field "note" must be a string.', 'حقل الملاحظة يجب أن يكون نصاً.');
    }
    const clean = sanitizeControlChars(body.note, 300);
    if (clean) note = clean;
  }
  let trackingNumber: string | undefined;
  if (body.trackingNumber !== undefined && body.trackingNumber !== null) {
    if (typeof body.trackingNumber !== 'string') {
      return invalidOrderInput('Field "trackingNumber" must be a string.', 'رقم التتبع يجب أن يكون نصاً.');
    }
    const clean = sanitizeControlChars(body.trackingNumber, 64);
    if (clean) trackingNumber = clean;
  }

  return {
    ok: true,
    data: {
      status: body.status as CodOrderStatus,
      ...(note ? { note } : {}),
      ...(trackingNumber ? { trackingNumber } : {}),
    },
  };
}

export function validateAdminShippingConfigBody(body: unknown): ValidationResult<{
  shippingFeeEgp: number;
  codEnabled: boolean;
}> {
  if (!isPlainObject(body)) {
    return invalidOrderInput('Request body must be a JSON object.', 'تنسيق الطلب غير صالح.');
  }
  for (const key of Object.keys(body)) {
    if (!SHIPPING_CONFIG_ALLOWED_KEYS.has(key)) {
      return invalidOrderInput(`Unexpected field "${key}".`, `الحقل "${key}" غير مسموح به.`);
    }
  }
  if (
    typeof body.shippingFeeEgp !== 'number' ||
    !Number.isFinite(body.shippingFeeEgp) ||
    body.shippingFeeEgp < 0 ||
    body.shippingFeeEgp > 10000
  ) {
    return invalidOrderInput(
      'Field "shippingFeeEgp" must be a finite number between 0 and 10000.',
      'قيمة رسوم الشحن غير صالحة.'
    );
  }
  if (typeof body.codEnabled !== 'boolean') {
    return invalidOrderInput(
      'Field "codEnabled" must be a boolean.',
      'حقل تفعيل الدفع عند الاستلام غير صالح.'
    );
  }
  return {
    ok: true,
    data: {
      shippingFeeEgp: Math.round(body.shippingFeeEgp * 100) / 100,
      codEnabled: body.codEnabled,
    },
  };
}
