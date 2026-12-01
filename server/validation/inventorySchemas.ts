import {
  INVENTORY_INSPECTION_STATUS_SET,
  RETURN_INSPECTION_STATUS_SET,
  SUPPLIER_TYPE_SET,
  SUPPLIER_VERIFICATION_STATUS_SET,
} from '../../src/shared/inventoryConstants';
import type {
  InventoryInspectionStatus,
  ReturnInspectionStatus,
  SupplierDocumentRef,
  SupplierType,
  SupplierVerificationStatus,
} from '../../src/types';
import { sanitizeControlChars, ValidationFailure, ValidationResult } from './aiSchemas';

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function invalidInput(messageEn: string, messageAr: string): ValidationFailure {
  return { ok: false, status: 400, error: 'INVALID_INVENTORY_INPUT', messageEn, messageAr };
}

const VALID_ID_REGEX = /^[a-zA-Z0-9_-]{1,128}$/;
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const SUPPLIER_CREATE_KEYS = new Set([
  'name',
  'businessName',
  'contactPerson',
  'phone',
  'email',
  'address',
  'supplierType',
  'verificationNotes',
  'documents',
  'isActive',
]);

const SUPPLIER_UPDATE_KEYS = new Set([
  'name',
  'businessName',
  'contactPerson',
  'phone',
  'email',
  'address',
  'supplierType',
  'verificationNotes',
  'documents',
  'isActive',
]);

const SUPPLIER_VERIFY_KEYS = new Set([
  'verificationStatus',
  'verificationNotes',
  'isActive',
]);

const SUPPLIER_DOC_KEYS = new Set([
  'id',
  'title',
  'referenceNumber',
  'url',
  'notes',
  'uploadedAt',
]);

const RECEIVE_STOCK_KEYS = new Set([
  'productId',
  'supplierId',
  'supplierInvoiceReference',
  'batchNumber',
  'manufactureDate',
  'expiryDate',
  'quantityReceived',
  'purchaseCostEgp',
  'verificationEvidence',
  'inspectionNotes',
  'approveImmediately',
]);

const INSPECT_BATCH_KEYS = new Set([
  'inspectionStatus',
  'quarantine',
  'inspectionNotes',
  'verificationEvidence',
]);

const ADJUST_STOCK_KEYS = new Set([
  'delta',
  'reason',
  'quarantineAction',
]);

const RETURN_INSPECTION_CREATE_KEYS = new Set([
  'orderId',
  'productId',
  'batchId',
  'quantity',
  'reason',
  'inspectionNotes',
]);

const RETURN_INSPECTION_DECIDE_KEYS = new Set([
  'status',
  'inspectionNotes',
]);

function validateDocumentsArray(
  rawDocs: unknown
): ValidationResult<Omit<SupplierDocumentRef, 'uploadedBy'>[]> {
  if (rawDocs === undefined) {
    return { ok: true, data: [] };
  }
  if (!Array.isArray(rawDocs)) {
    return invalidInput('Field "documents" must be an array.', 'حقل المستندات يجب أن يكون قائمة.');
  }
  if (rawDocs.length > 20) {
    return invalidInput(
      'Cannot attach more than 20 documents per supplier.',
      'لا يمكن إرفاق أكثر من 20 مستنداً للمورد.'
    );
  }

  const parsed: Omit<SupplierDocumentRef, 'uploadedBy'>[] = [];
  for (let i = 0; i < rawDocs.length; i += 1) {
    const docItem = rawDocs[i];
    if (!isPlainObject(docItem)) {
      return invalidInput(`Document entry ${i} must be an object.`, 'بيانات المستند غير صالحة.');
    }
    for (const k of Object.keys(docItem)) {
      if (!SUPPLIER_DOC_KEYS.has(k)) {
        return invalidInput(`Unexpected document field "${k}".`, `الحقل "${k}" غير مسموح به في المستند.`);
      }
    }
    const id =
      typeof docItem.id === 'string' && VALID_ID_REGEX.test(docItem.id.trim())
        ? docItem.id.trim()
        : `doc_${i + 1}`;
    if (typeof docItem.title !== 'string') {
      return invalidInput(`Document ${i} title is required.`, 'عنوان المستند مطلوب.');
    }
    const title = sanitizeControlChars(docItem.title, 120);
    if (!title) {
      return invalidInput(`Document ${i} title cannot be empty.`, 'عنوان المستند لا يمكن أن يكون فارغاً.');
    }
    const referenceNumber =
      typeof docItem.referenceNumber === 'string'
        ? sanitizeControlChars(docItem.referenceNumber, 120)
        : undefined;
    let url: string | undefined;
    if (typeof docItem.url === 'string' && docItem.url.trim()) {
      const candidate = docItem.url.trim();
      if (!candidate.startsWith('https://') || candidate.length > 600) {
        return invalidInput(
          'Document URL must be a valid https:// URL (max 600 chars).',
          'رابط المستند يجب أن يبدأ بـ https://'
        );
      }
      url = candidate;
    }
    const notes =
      typeof docItem.notes === 'string' ? sanitizeControlChars(docItem.notes, 300) : undefined;
    const uploadedAt =
      typeof docItem.uploadedAt === 'string' && docItem.uploadedAt.trim()
        ? sanitizeControlChars(docItem.uploadedAt, 64)
        : new Date().toISOString();

    parsed.push({
      id,
      title,
      ...(referenceNumber ? { referenceNumber } : {}),
      ...(url ? { url } : {}),
      ...(notes ? { notes } : {}),
      uploadedAt,
    });
  }

  return { ok: true, data: parsed };
}

function validateOptionalDateString(
  raw: unknown,
  fieldName: string
): ValidationResult<string | null> {
  if (raw === undefined || raw === null || raw === '') {
    return { ok: true, data: null };
  }
  if (typeof raw !== 'string') {
    return invalidInput(
      `Field "${fieldName}" must be a YYYY-MM-DD date string.`,
      `حقل "${fieldName}" يجب أن يكون تاريخاً بصيغة YYYY-MM-DD.`
    );
  }
  const clean = raw.trim();
  if (!ISO_DATE_REGEX.test(clean) || Number.isNaN(Date.parse(`${clean}T00:00:00.000Z`))) {
    return invalidInput(
      `Field "${fieldName}" must be a valid YYYY-MM-DD calendar date.`,
      `حقل "${fieldName}" يجب أن يكون تاريخاً صحيحاً بصيغة YYYY-MM-DD.`
    );
  }
  return { ok: true, data: clean };
}

export interface ValidatedSupplierCreateInput {
  name: string;
  businessName: string;
  contactPerson: string;
  phone: string;
  email: string;
  address: string;
  supplierType: SupplierType;
  verificationNotes?: string;
  documents: Omit<SupplierDocumentRef, 'uploadedBy'>[];
  isActive: boolean;
}

export function validateCreateSupplierBody(
  body: unknown
): ValidationResult<ValidatedSupplierCreateInput> {
  if (!isPlainObject(body)) {
    return invalidInput('Supplier payload must be a JSON object.', 'بيانات المورد غير صالحة.');
  }
  for (const key of Object.keys(body)) {
    if (!SUPPLIER_CREATE_KEYS.has(key)) {
      return invalidInput(
        `Unexpected field "${key}" in supplier create request.`,
        `الحقل "${key}" غير مسموح به. لا يمكن تفعيل حالة التوثيق تلقائياً عند الإنشاء.`
      );
    }
  }

  const name = typeof body.name === 'string' ? sanitizeControlChars(body.name, 120) : '';
  if (name.length < 2) {
    return invalidInput('Supplier name is required (min 2 chars).', 'اسم المورد مطلوب.');
  }

  const businessName =
    typeof body.businessName === 'string' && body.businessName.trim()
      ? sanitizeControlChars(body.businessName, 160)
      : name;
  const contactPerson =
    typeof body.contactPerson === 'string'
      ? sanitizeControlChars(body.contactPerson, 120)
      : '';
  if (contactPerson.length < 2) {
    return invalidInput('Contact person name is required.', 'اسم شخص التواصل مطلوب.');
  }
  const phone = typeof body.phone === 'string' ? sanitizeControlChars(body.phone, 40) : '';
  if (phone.length < 6) {
    return invalidInput('Supplier phone number is required.', 'رقم هاتف المورد مطلوب.');
  }
  const email = typeof body.email === 'string' ? sanitizeControlChars(body.email, 160) : '';
  if (email && !EMAIL_REGEX.test(email)) {
    return invalidInput('Supplier email format is invalid.', 'البريد الإلكتروني للمورد غير صالح.');
  }
  const address = typeof body.address === 'string' ? sanitizeControlChars(body.address, 300) : '';
  if (address.length < 4) {
    return invalidInput('Supplier address is required.', 'عنوان المورد مطلوب.');
  }
  if (typeof body.supplierType !== 'string' || !SUPPLIER_TYPE_SET.has(body.supplierType)) {
    return invalidInput('Valid supplierType is required.', 'نوع المورد غير صالح.');
  }
  const verificationNotes =
    typeof body.verificationNotes === 'string'
      ? sanitizeControlChars(body.verificationNotes, 500)
      : undefined;

  const docsCheck = validateDocumentsArray(body.documents);
  if (!docsCheck.ok) return docsCheck;

  const isActive = body.isActive === undefined ? true : Boolean(body.isActive);

  return {
    ok: true,
    data: {
      name,
      businessName,
      contactPerson,
      phone,
      email,
      address,
      supplierType: body.supplierType as SupplierType,
      ...(verificationNotes ? { verificationNotes } : {}),
      documents: docsCheck.data,
      isActive,
    },
  };
}

export interface ValidatedSupplierUpdateInput {
  name?: string;
  businessName?: string;
  contactPerson?: string;
  phone?: string;
  email?: string;
  address?: string;
  supplierType?: SupplierType;
  verificationNotes?: string;
  documents?: Omit<SupplierDocumentRef, 'uploadedBy'>[];
  isActive?: boolean;
}

export function validateUpdateSupplierBody(
  body: unknown
): ValidationResult<ValidatedSupplierUpdateInput> {
  if (!isPlainObject(body)) {
    return invalidInput('Supplier update payload must be a JSON object.', 'بيانات تحديث المورد غير صالحة.');
  }
  const keys = Object.keys(body);
  if (keys.length === 0) {
    return invalidInput('At least one updatable field is required.', 'يجب إرسال حقل واحد على الأقل للتحديث.');
  }
  for (const key of keys) {
    if (!SUPPLIER_UPDATE_KEYS.has(key)) {
      return invalidInput(
        `Field "${key}" cannot be updated via this endpoint.`,
        `لا يمكن تعديل الحقل "${key}" من هذا المسار.`
      );
    }
  }

  const out: ValidatedSupplierUpdateInput = {};
  if (body.name !== undefined) {
    if (typeof body.name !== 'string' || sanitizeControlChars(body.name, 120).length < 2) {
      return invalidInput('Supplier name must be at least 2 chars.', 'اسم المورد غير صالح.');
    }
    out.name = sanitizeControlChars(body.name, 120);
  }
  if (body.businessName !== undefined) {
    if (typeof body.businessName !== 'string' || sanitizeControlChars(body.businessName, 160).length < 2) {
      return invalidInput('Business name must be at least 2 chars.', 'الاسم التجاري غير صالح.');
    }
    out.businessName = sanitizeControlChars(body.businessName, 160);
  }
  if (body.contactPerson !== undefined) {
    if (typeof body.contactPerson !== 'string' || sanitizeControlChars(body.contactPerson, 120).length < 2) {
      return invalidInput('Contact person must be at least 2 chars.', 'اسم شخص التواصل غير صالح.');
    }
    out.contactPerson = sanitizeControlChars(body.contactPerson, 120);
  }
  if (body.phone !== undefined) {
    if (typeof body.phone !== 'string' || sanitizeControlChars(body.phone, 40).length < 6) {
      return invalidInput('Phone must be at least 6 chars.', 'رقم الهاتف غير صالح.');
    }
    out.phone = sanitizeControlChars(body.phone, 40);
  }
  if (body.email !== undefined) {
    if (typeof body.email !== 'string') {
      return invalidInput('Email must be a string.', 'البريد الإلكتروني غير صالح.');
    }
    const cleanEmail = sanitizeControlChars(body.email, 160);
    if (cleanEmail && !EMAIL_REGEX.test(cleanEmail)) {
      return invalidInput('Supplier email format is invalid.', 'البريد الإلكتروني غير صالح.');
    }
    out.email = cleanEmail;
  }
  if (body.address !== undefined) {
    if (typeof body.address !== 'string' || sanitizeControlChars(body.address, 300).length < 4) {
      return invalidInput('Address must be at least 4 chars.', 'العنوان غير صالح.');
    }
    out.address = sanitizeControlChars(body.address, 300);
  }
  if (body.supplierType !== undefined) {
    if (typeof body.supplierType !== 'string' || !SUPPLIER_TYPE_SET.has(body.supplierType)) {
      return invalidInput('Invalid supplierType.', 'نوع المورد غير صالح.');
    }
    out.supplierType = body.supplierType as SupplierType;
  }
  if (body.verificationNotes !== undefined) {
    if (typeof body.verificationNotes !== 'string') {
      return invalidInput('verificationNotes must be a string.', 'ملاحظات التوثيق غير صالحة.');
    }
    out.verificationNotes = sanitizeControlChars(body.verificationNotes, 500);
  }
  if (body.documents !== undefined) {
    const docsCheck = validateDocumentsArray(body.documents);
    if (!docsCheck.ok) return docsCheck;
    out.documents = docsCheck.data;
  }
  if (body.isActive !== undefined) {
    if (typeof body.isActive !== 'boolean') {
      return invalidInput('Field "isActive" must be a boolean.', 'حقل التفعيل غير صالح.');
    }
    out.isActive = body.isActive;
  }

  return { ok: true, data: out };
}

export function validateSupplierVerificationBody(body: unknown): ValidationResult<{
  verificationStatus: SupplierVerificationStatus;
  verificationNotes?: string;
  isActive?: boolean;
}> {
  if (!isPlainObject(body)) {
    return invalidInput('Verification payload must be a JSON object.', 'بيانات التوثيق غير صالحة.');
  }
  for (const key of Object.keys(body)) {
    if (!SUPPLIER_VERIFY_KEYS.has(key)) {
      return invalidInput(`Unexpected field "${key}".`, `الحقل "${key}" غير مسموح به.`);
    }
  }
  if (
    typeof body.verificationStatus !== 'string' ||
    !SUPPLIER_VERIFICATION_STATUS_SET.has(body.verificationStatus)
  ) {
    return invalidInput('Invalid supplier verificationStatus.', 'حالة توثيق المورد غير صالحة.');
  }
  const verificationNotes =
    typeof body.verificationNotes === 'string'
      ? sanitizeControlChars(body.verificationNotes, 500)
      : undefined;
  if (body.isActive !== undefined && typeof body.isActive !== 'boolean') {
    return invalidInput('Field "isActive" must be a boolean.', 'حقل التفعيل غير صالح.');
  }

  return {
    ok: true,
    data: {
      verificationStatus: body.verificationStatus as SupplierVerificationStatus,
      ...(verificationNotes !== undefined ? { verificationNotes } : {}),
      ...(body.isActive !== undefined ? { isActive: body.isActive } : {}),
    },
  };
}

export interface ValidatedReceiveStockInput {
  productId: string;
  supplierId: string;
  supplierInvoiceReference: string;
  batchNumber: string;
  manufactureDate: string | null;
  expiryDate: string | null;
  quantityReceived: number;
  purchaseCostEgp: number;
  verificationEvidence?: string;
  inspectionNotes?: string;
  approveImmediately: boolean;
}

export function validateReceiveStockBody(
  body: unknown
): ValidationResult<ValidatedReceiveStockInput> {
  if (!isPlainObject(body)) {
    return invalidInput('Receive stock payload must be a JSON object.', 'بيانات استلام المخزون غير صالحة.');
  }
  for (const key of Object.keys(body)) {
    if (!RECEIVE_STOCK_KEYS.has(key)) {
      return invalidInput(`Unexpected field "${key}".`, `الحقل "${key}" غير مسموح به.`);
    }
  }

  if (typeof body.productId !== 'string' || !VALID_ID_REGEX.test(body.productId.trim())) {
    return invalidInput('Valid productId is required.', 'معرّف المنتج غير صالح.');
  }
  if (typeof body.supplierId !== 'string' || !VALID_ID_REGEX.test(body.supplierId.trim())) {
    return invalidInput('Valid supplierId is required.', 'معرّف المورد غير صالح.');
  }

  const supplierInvoiceReference =
    typeof body.supplierInvoiceReference === 'string'
      ? sanitizeControlChars(body.supplierInvoiceReference, 120)
      : '';
  if (supplierInvoiceReference.length < 2) {
    return invalidInput(
      'Supplier invoice / reference is required (min 2 chars).',
      'رقم فاتورة المورد أو المرجع مطلوب.'
    );
  }

  const batchNumber =
    typeof body.batchNumber === 'string' ? sanitizeControlChars(body.batchNumber, 80) : '';
  if (batchNumber.length < 2) {
    return invalidInput('Batch / lot number is required.', 'رقم التشغيلة مطلوب.');
  }

  const mfgCheck = validateOptionalDateString(body.manufactureDate, 'manufactureDate');
  if (!mfgCheck.ok) return mfgCheck;
  const expCheck = validateOptionalDateString(body.expiryDate, 'expiryDate');
  if (!expCheck.ok) return expCheck;

  if (mfgCheck.data && expCheck.data && expCheck.data <= mfgCheck.data) {
    return invalidInput(
      'Expiry date must be later than manufacture date.',
      'تاريخ الانتهاء يجب أن يكون بعد تاريخ التصنيع.'
    );
  }

  if (
    typeof body.quantityReceived !== 'number' ||
    !Number.isInteger(body.quantityReceived) ||
    body.quantityReceived < 1 ||
    body.quantityReceived > 100000
  ) {
    return invalidInput(
      'quantityReceived must be an integer between 1 and 100000.',
      'الكمية المستلمة يجب أن تكون رقماً صحيحاً موجباً.'
    );
  }

  if (
    typeof body.purchaseCostEgp !== 'number' ||
    !Number.isFinite(body.purchaseCostEgp) ||
    body.purchaseCostEgp < 0 ||
    body.purchaseCostEgp > 1000000
  ) {
    return invalidInput(
      'purchaseCostEgp must be a finite non-negative number.',
      'تكلفة الشراء من المورد يجب أن تكون رقماً غير سالب.'
    );
  }

  const verificationEvidence =
    typeof body.verificationEvidence === 'string'
      ? sanitizeControlChars(body.verificationEvidence, 500)
      : undefined;
  const inspectionNotes =
    typeof body.inspectionNotes === 'string'
      ? sanitizeControlChars(body.inspectionNotes, 500)
      : undefined;

  return {
    ok: true,
    data: {
      productId: body.productId.trim(),
      supplierId: body.supplierId.trim(),
      supplierInvoiceReference,
      batchNumber,
      manufactureDate: mfgCheck.data,
      expiryDate: expCheck.data,
      quantityReceived: body.quantityReceived,
      purchaseCostEgp: Math.round(body.purchaseCostEgp * 100) / 100,
      ...(verificationEvidence ? { verificationEvidence } : {}),
      ...(inspectionNotes ? { inspectionNotes } : {}),
      approveImmediately: body.approveImmediately === true,
    },
  };
}

export function validateInspectBatchBody(body: unknown): ValidationResult<{
  inspectionStatus: InventoryInspectionStatus;
  quarantine: boolean;
  inspectionNotes?: string;
  verificationEvidence?: string;
}> {
  if (!isPlainObject(body)) {
    return invalidInput('Inspection payload must be a JSON object.', 'بيانات الفحص غير صالحة.');
  }
  for (const key of Object.keys(body)) {
    if (!INSPECT_BATCH_KEYS.has(key)) {
      return invalidInput(`Unexpected field "${key}".`, `الحقل "${key}" غير مسموح به.`);
    }
  }

  if (
    typeof body.inspectionStatus !== 'string' ||
    !INVENTORY_INSPECTION_STATUS_SET.has(body.inspectionStatus)
  ) {
    return invalidInput('Invalid inspectionStatus.', 'حالة الفحص غير صالحة.');
  }

  const inspectionNotes =
    typeof body.inspectionNotes === 'string'
      ? sanitizeControlChars(body.inspectionNotes, 500)
      : undefined;
  const verificationEvidence =
    typeof body.verificationEvidence === 'string'
      ? sanitizeControlChars(body.verificationEvidence, 500)
      : undefined;

  return {
    ok: true,
    data: {
      inspectionStatus: body.inspectionStatus as InventoryInspectionStatus,
      quarantine: body.quarantine === true,
      ...(inspectionNotes ? { inspectionNotes } : {}),
      ...(verificationEvidence ? { verificationEvidence } : {}),
    },
  };
}

export function validateAdjustStockBody(body: unknown): ValidationResult<{
  delta: number;
  reason: string;
  quarantineAction?: 'quarantine' | 'release_quarantine' | 'none';
}> {
  if (!isPlainObject(body)) {
    return invalidInput('Stock adjustment payload must be a JSON object.', 'بيانات تسوية المخزون غير صالحة.');
  }
  for (const key of Object.keys(body)) {
    if (!ADJUST_STOCK_KEYS.has(key)) {
      return invalidInput(`Unexpected field "${key}".`, `الحقل "${key}" غير مسموح به.`);
    }
  }

  const quarantineAction =
    body.quarantineAction === 'quarantine' || body.quarantineAction === 'release_quarantine'
      ? body.quarantineAction
      : 'none';

  if (typeof body.delta !== 'number' || !Number.isInteger(body.delta)) {
    return invalidInput('Field "delta" must be an integer.', 'قيمة التعديل يجب أن تكون رقماً صحيحاً.');
  }
  if (quarantineAction === 'none' && body.delta === 0) {
    return invalidInput('Adjustment delta cannot be 0.', 'قيمة التعديل لا يمكن أن تكون صفراً.');
  }
  if (Math.abs(body.delta) > 100000) {
    return invalidInput('Adjustment delta exceeds allowed bounds.', 'قيمة التعديل خارج النطاق المسموح.');
  }

  const reason = typeof body.reason === 'string' ? sanitizeControlChars(body.reason, 400) : '';
  if (reason.length < 3) {
    return invalidInput(
      'A clear reason (min 3 chars) is mandatory for every stock adjustment.',
      'يجب إدخال سبب واضح (3 أحرف على الأقل) لكل تسوية مخزون.'
    );
  }

  return {
    ok: true,
    data: {
      delta: body.delta,
      reason,
      quarantineAction,
    },
  };
}

export function validateCreateReturnInspectionBody(body: unknown): ValidationResult<{
  orderId: string;
  productId: string;
  batchId: string;
  quantity: number;
  reason: string;
  inspectionNotes?: string;
}> {
  if (!isPlainObject(body)) {
    return invalidInput('Return inspection payload must be a JSON object.', 'بيانات فحص المرتجع غير صالحة.');
  }
  for (const key of Object.keys(body)) {
    if (!RETURN_INSPECTION_CREATE_KEYS.has(key)) {
      return invalidInput(`Unexpected field "${key}".`, `الحقل "${key}" غير مسموح به.`);
    }
  }

  if (typeof body.orderId !== 'string' || !VALID_ID_REGEX.test(body.orderId.trim())) {
    return invalidInput('Valid orderId is required.', 'معرّف الطلب غير صالح.');
  }
  if (typeof body.productId !== 'string' || !VALID_ID_REGEX.test(body.productId.trim())) {
    return invalidInput('Valid productId is required.', 'معرّف المنتج غير صالح.');
  }
  if (typeof body.batchId !== 'string' || !VALID_ID_REGEX.test(body.batchId.trim())) {
    return invalidInput('Valid batchId is required.', 'معرّف التشغيلة غير صالح.');
  }
  if (
    typeof body.quantity !== 'number' ||
    !Number.isInteger(body.quantity) ||
    body.quantity < 1 ||
    body.quantity > 1000
  ) {
    return invalidInput('Return quantity must be a positive integer.', 'كمية المرتجع غير صالحة.');
  }

  const reason = typeof body.reason === 'string' ? sanitizeControlChars(body.reason, 400) : '';
  if (reason.length < 3) {
    return invalidInput('Return reason is required (min 3 chars).', 'سبب الإرجاع مطلوب.');
  }
  const inspectionNotes =
    typeof body.inspectionNotes === 'string'
      ? sanitizeControlChars(body.inspectionNotes, 500)
      : undefined;

  return {
    ok: true,
    data: {
      orderId: body.orderId.trim(),
      productId: body.productId.trim(),
      batchId: body.batchId.trim(),
      quantity: body.quantity,
      reason,
      ...(inspectionNotes ? { inspectionNotes } : {}),
    },
  };
}

export function validateReturnInspectionDecisionBody(body: unknown): ValidationResult<{
  status: ReturnInspectionStatus;
  inspectionNotes?: string;
}> {
  if (!isPlainObject(body)) {
    return invalidInput('Decision payload must be a JSON object.', 'بيانات قرار الفحص غير صالحة.');
  }
  for (const key of Object.keys(body)) {
    if (!RETURN_INSPECTION_DECIDE_KEYS.has(key)) {
      return invalidInput(`Unexpected field "${key}".`, `الحقل "${key}" غير مسموح به.`);
    }
  }
  if (typeof body.status !== 'string' || !RETURN_INSPECTION_STATUS_SET.has(body.status)) {
    return invalidInput('Invalid return inspection status.', 'حالة فحص المرتجع غير صالحة.');
  }
  const inspectionNotes =
    typeof body.inspectionNotes === 'string'
      ? sanitizeControlChars(body.inspectionNotes, 500)
      : undefined;

  return {
    ok: true,
    data: {
      status: body.status as ReturnInspectionStatus,
      ...(inspectionNotes ? { inspectionNotes } : {}),
    },
  };
}
