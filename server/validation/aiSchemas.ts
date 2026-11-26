import { Product } from '../../src/types';
import { findProductByIdOrAlias, resolveCanonicalProductId } from '../../src/services/productIdentity';
import {
  AdvisorTurn,
  PendingClarificationType,
  ShelfScanContext,
} from '../../src/services/beautyAdvisorEngine';
import { SupportedImageMime, validateShelfImagePayload } from '../imageValidation';

export interface ValidationFailure {
  ok: false;
  status: 400 | 404 | 413 | 415;
  error: string;
  messageEn: string;
  messageAr: string;
}

export interface ValidationSuccess<T> {
  ok: true;
  data: T;
}

export type ValidationResult<T> = ValidationSuccess<T> | ValidationFailure;

const VALID_PENDING_CLARIFICATIONS = new Set<string>([
  'general_subject',
  'product_disambiguation',
  'product_name',
  'product_goal',
  'shine_subject',
  'facial_shine_detail',
  'gaps_area',
  'acne_type',
  'routine_skintype',
  'hair_area',
  'shelf_item',
]);

function fail(
  status: 400 | 404 | 413 | 415,
  error: string,
  messageEn: string,
  messageAr: string
): ValidationFailure {
  return { ok: false, status, error, messageEn, messageAr };
}

function invalidInput(messageEn: string, messageAr = 'بيانات الطلب غير صالحة.'): ValidationFailure {
  return fail(400, 'INVALID_INPUT', messageEn, messageAr);
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function assertAllowedKeys(
  obj: Record<string, unknown>,
  allowed: Set<string>,
  contextLabel: string
): ValidationFailure | null {
  for (const key of Object.keys(obj)) {
    if (!allowed.has(key)) {
      return invalidInput(`Unexpected field "${key}" in ${contextLabel}.`);
    }
  }
  return null;
}

export function sanitizeControlChars(input: string, maxLength: number): string {
  return input
    .replace(/[\u0000-\u001F\u007F]/g, ' ')
    .trim()
    .slice(0, maxLength);
}

function validateLanguageField(raw: unknown): ValidationResult<'en' | 'ar'> {
  if (raw === undefined) {
    return { ok: true, data: 'en' };
  }
  if (raw === 'en' || raw === 'ar') {
    return { ok: true, data: raw };
  }
  return invalidInput('Language must be either "en" or "ar".');
}

function validateRequiredString(
  raw: unknown,
  field: string,
  maxLength: number
): ValidationResult<string> {
  if (typeof raw !== 'string') {
    return invalidInput(`Field "${field}" must be a string.`);
  }
  const cleaned = sanitizeControlChars(raw, maxLength);
  if (!cleaned) {
    return invalidInput(`Field "${field}" is required and cannot be empty.`);
  }
  if (raw.trim().length > maxLength) {
    return invalidInput(`Field "${field}" exceeds maximum length (${maxLength}).`);
  }
  return { ok: true, data: cleaned };
}

function validateOptionalString(
  raw: unknown,
  field: string,
  maxLength: number,
  allowNull = true
): ValidationResult<string | undefined> {
  if (raw === undefined || (allowNull && raw === null)) {
    return { ok: true, data: undefined };
  }
  if (typeof raw !== 'string') {
    return invalidInput(`Field "${field}" must be a string.`);
  }
  if (raw.trim().length > maxLength) {
    return invalidInput(`Field "${field}" exceeds maximum length (${maxLength}).`);
  }
  const cleaned = sanitizeControlChars(raw, maxLength);
  return { ok: true, data: cleaned || undefined };
}

function validateStringArray(
  raw: unknown,
  field: string,
  maxItems: number,
  maxItemLen: number,
  allowNull = false
): ValidationResult<string[]> {
  if (raw === undefined || (allowNull && raw === null)) {
    return { ok: true, data: [] };
  }
  if (!Array.isArray(raw)) {
    return invalidInput(`Field "${field}" must be an array.`);
  }
  if (raw.length > maxItems) {
    return invalidInput(`Field "${field}" exceeds maximum item limit (${maxItems}).`);
  }
  const out: string[] = [];
  for (let i = 0; i < raw.length; i += 1) {
    const item = raw[i];
    if (typeof item !== 'string') {
      return invalidInput(`All items in "${field}" must be strings.`);
    }
    if (item.trim().length > maxItemLen) {
      return invalidInput(`Item ${i} in "${field}" exceeds maximum length (${maxItemLen}).`);
    }
    const cleaned = sanitizeControlChars(item, maxItemLen);
    if (cleaned) out.push(cleaned);
  }
  return { ok: true, data: out };
}

function validateCatalogProductIdArray(
  raw: unknown,
  field: string,
  maxItems: number,
  trustedCatalog: Product[],
  allowNull = false
): ValidationResult<string[]> {
  const arrRes = validateStringArray(raw, field, maxItems, 120, allowNull);
  if (!arrRes.ok) return arrRes;

  const resolvedIds: string[] = [];
  for (const candidateId of arrRes.data) {
    const found = findProductByIdOrAlias(trustedCatalog, candidateId);
    if (!found) {
      return fail(
        400,
        'INVALID_PRODUCT_ID',
        `Product ID "${candidateId}" in "${field}" does not exist in the trusted catalog.`,
        `معرّف المنتج "${candidateId}" غير موجود في الكتالوج الموثق.`
      );
    }
    resolvedIds.push(found.id);
  }
  return { ok: true, data: resolvedIds };
}

interface ParsedTasteDnaInput {
  skinType: string;
  skinConcerns: string[];
  avoidIngredients: string[];
  favoriteBrands: string[];
  budgetMaxEgp: number | null;
}

function validateTasteDnaField(raw: unknown): ValidationResult<ParsedTasteDnaInput> {
  const defaults: ParsedTasteDnaInput = {
    skinType: 'All',
    skinConcerns: [],
    avoidIngredients: [],
    favoriteBrands: [],
    budgetMaxEgp: null,
  };
  if (raw === undefined || raw === null) {
    return { ok: true, data: defaults };
  }
  if (!isPlainObject(raw)) {
    return invalidInput('Field "tasteDna" must be an object.');
  }
  const keyErr = assertAllowedKeys(
    raw,
    new Set(['skinType', 'skinConcerns', 'avoidIngredients', 'favoriteBrands', 'budgetMaxEgp']),
    'tasteDna'
  );
  if (keyErr) return keyErr;

  const skinTypeRes = validateOptionalString(raw.skinType, 'tasteDna.skinType', 40);
  if (!skinTypeRes.ok) return skinTypeRes;

  const concernsRes = validateStringArray(raw.skinConcerns, 'tasteDna.skinConcerns', 12, 60);
  if (!concernsRes.ok) return concernsRes;

  const avoidRes = validateStringArray(raw.avoidIngredients, 'tasteDna.avoidIngredients', 16, 60);
  if (!avoidRes.ok) return avoidRes;

  const brandsRes = validateStringArray(raw.favoriteBrands, 'tasteDna.favoriteBrands', 16, 60);
  if (!brandsRes.ok) return brandsRes;

  let budgetMaxEgp: number | null = null;
  if (raw.budgetMaxEgp !== undefined && raw.budgetMaxEgp !== null) {
    if (
      typeof raw.budgetMaxEgp !== 'number' ||
      !Number.isFinite(raw.budgetMaxEgp) ||
      raw.budgetMaxEgp <= 0 ||
      raw.budgetMaxEgp > 100_000
    ) {
      return invalidInput('Field "tasteDna.budgetMaxEgp" must be a positive number up to 100000.');
    }
    budgetMaxEgp = raw.budgetMaxEgp;
  }

  return {
    ok: true,
    data: {
      skinType: skinTypeRes.data || 'All',
      skinConcerns: concernsRes.data,
      avoidIngredients: avoidRes.data,
      favoriteBrands: brandsRes.data,
      budgetMaxEgp,
    },
  };
}

export function validateRoutineBody(body: unknown): ValidationResult<{
  language: 'en' | 'ar';
  prompt: string;
}> {
  if (!isPlainObject(body)) return invalidInput('Request body must be a JSON object.');
  const keyErr = assertAllowedKeys(body, new Set(['prompt', 'language']), 'routine request');
  if (keyErr) return keyErr;

  const langRes = validateLanguageField(body.language);
  if (!langRes.ok) return langRes;

  const promptRes = validateRequiredString(body.prompt, 'prompt', 1500);
  if (!promptRes.ok) return promptRes;

  return { ok: true, data: { language: langRes.data, prompt: promptRes.data } };
}

export function validateScanShelfBody(body: unknown): ValidationResult<{
  language: 'en' | 'ar';
  mimeType: SupportedImageMime;
  cleanBase64: string;
}> {
  if (!isPlainObject(body)) return invalidInput('Request body must be a JSON object.');
  const keyErr = assertAllowedKeys(body, new Set(['imageBase64', 'mimeType', 'language']), 'scan-shelf request');
  if (keyErr) return keyErr;

  const langRes = validateLanguageField(body.language);
  if (!langRes.ok) return langRes;

  const imgRes = validateShelfImagePayload({
    imageBase64: body.imageBase64,
    mimeType: body.mimeType,
  });
  if (!imgRes.ok) {
    return fail(imgRes.status, imgRes.error, imgRes.messageEn, imgRes.messageAr);
  }

  return {
    ok: true,
    data: {
      language: langRes.data,
      mimeType: imgRes.mimeType,
      cleanBase64: imgRes.base64Data,
    },
  };
}

export function validateBeforeYouBuyBody(
  body: unknown,
  trustedCatalog: Product[]
): ValidationResult<{
  language: 'en' | 'ar';
  product: Product;
  tasteDna: ParsedTasteDnaInput;
  ownedProductIds: string[];
}> {
  if (!isPlainObject(body)) return invalidInput('Request body must be a JSON object.');
  const keyErr = assertAllowedKeys(
    body,
    new Set(['productId', 'language', 'tasteDna', 'ownedProductIds']),
    'before-you-buy request'
  );
  if (keyErr) return keyErr;

  const langRes = validateLanguageField(body.language);
  if (!langRes.ok) return langRes;

  const productIdRes = validateRequiredString(body.productId, 'productId', 120);
  if (!productIdRes.ok) return productIdRes;

  const product = findProductByIdOrAlias(trustedCatalog, productIdRes.data);
  if (!product) {
    return fail(
      404,
      'PRODUCT_NOT_FOUND',
      'Product was not found in the verified catalog.',
      'المنتج غير موجود في الكتالوج الموثق.'
    );
  }

  const dnaRes = validateTasteDnaField(body.tasteDna);
  if (!dnaRes.ok) return dnaRes;

  const ownedRes = validateCatalogProductIdArray(body.ownedProductIds, 'ownedProductIds', 40, trustedCatalog);
  if (!ownedRes.ok) return ownedRes;

  return {
    ok: true,
    data: {
      language: langRes.data,
      product,
      tasteDna: dnaRes.data,
      ownedProductIds: ownedRes.data,
    },
  };
}

export function validateCompareBody(
  body: unknown,
  trustedCatalog: Product[]
): ValidationResult<{
  language: 'en' | 'ar';
  items: Product[];
}> {
  if (!isPlainObject(body)) return invalidInput('Request body must be a JSON object.');
  const keyErr = assertAllowedKeys(body, new Set(['productIds', 'language']), 'compare request');
  if (keyErr) return keyErr;

  const langRes = validateLanguageField(body.language);
  if (!langRes.ok) return langRes;

  if (!Array.isArray(body.productIds)) {
    return invalidInput('Field "productIds" must be an array.');
  }
  if (body.productIds.length < 2 || body.productIds.length > 3) {
    return invalidInput('Field "productIds" must contain 2 or 3 products.');
  }

  const resolvedMap = new Map<string, Product>();
  for (let i = 0; i < body.productIds.length; i += 1) {
    const rawId = body.productIds[i];
    if (typeof rawId !== 'string' || !rawId.trim() || rawId.trim().length > 120) {
      return invalidInput(`Item ${i} in "productIds" must be a valid product ID string.`);
    }
    const found = findProductByIdOrAlias(trustedCatalog, sanitizeControlChars(rawId, 120));
    if (!found) {
      return fail(
        400,
        'INVALID_PRODUCT_ID',
        `Product ID "${rawId}" does not exist in the trusted catalog.`,
        `معرّف المنتج "${rawId}" غير موجود في الكتالوج الموثق.`
      );
    }
    const canonKey = resolveCanonicalProductId(found.id);
    if (!resolvedMap.has(canonKey)) {
      resolvedMap.set(canonKey, found);
    }
  }

  if (resolvedMap.size < 2) {
    return fail(
      400,
      'AT_LEAST_TWO_VALID_PRODUCTS_REQUIRED',
      'At least two distinct catalog products are required for comparison.',
      'يجب اختيار منتجين مختلفين على الأقل للمقارنة.'
    );
  }

  return {
    ok: true,
    data: {
      language: langRes.data,
      items: Array.from(resolvedMap.values()),
    },
  };
}

export function validateEducateBody(
  body: unknown,
  trustedCatalog: Product[]
): ValidationResult<{
  language: 'en' | 'ar';
  topic: string;
  question: string;
  focusProduct: Product | undefined;
}> {
  if (!isPlainObject(body)) return invalidInput('Request body must be a JSON object.');
  const keyErr = assertAllowedKeys(
    body,
    new Set(['topic', 'question', 'productId', 'language']),
    'educate request'
  );
  if (keyErr) return keyErr;

  const langRes = validateLanguageField(body.language);
  if (!langRes.ok) return langRes;

  const topicRes = validateOptionalString(body.topic, 'topic', 60);
  if (!topicRes.ok) return topicRes;

  const questionRes = validateRequiredString(body.question, 'question', 800);
  if (!questionRes.ok) return questionRes;

  const productIdRes = validateOptionalString(body.productId, 'productId', 120);
  if (!productIdRes.ok) return productIdRes;

  let focusProduct: Product | undefined;
  if (productIdRes.data) {
    focusProduct = findProductByIdOrAlias(trustedCatalog, productIdRes.data);
    if (!focusProduct) {
      return fail(
        400,
        'INVALID_PRODUCT_ID',
        `Product ID "${productIdRes.data}" does not exist in the trusted catalog.`,
        `معرّف المنتج "${productIdRes.data}" غير موجود في الكتالوج الموثق.`
      );
    }
  }

  return {
    ok: true,
    data: {
      language: langRes.data,
      topic: topicRes.data || 'ingredients',
      question: questionRes.data,
      focusProduct,
    },
  };
}

export function validateSkinAssistantBody(
  body: unknown,
  trustedCatalog: Product[]
): ValidationResult<{
  language: 'en' | 'ar';
  concern: string;
  skinType: string;
  sensitivities: string[];
  budgetMaxEgp: number | null;
  ownedProductIds: string[];
  freeQuestion: string;
}> {
  if (!isPlainObject(body)) return invalidInput('Request body must be a JSON object.');
  const keyErr = assertAllowedKeys(
    body,
    new Set(['concern', 'skinType', 'sensitivities', 'budgetMaxEgp', 'ownedProductIds', 'freeQuestion', 'language']),
    'skin-assistant request'
  );
  if (keyErr) return keyErr;

  const langRes = validateLanguageField(body.language);
  if (!langRes.ok) return langRes;

  const concernRes = validateOptionalString(body.concern, 'concern', 200);
  if (!concernRes.ok) return concernRes;

  const freeQuestionRes = validateOptionalString(body.freeQuestion, 'freeQuestion', 500);
  if (!freeQuestionRes.ok) return freeQuestionRes;

  if (!concernRes.data && !freeQuestionRes.data) {
    return fail(
      400,
      'CONCERN_OR_QUESTION_REQUIRED',
      'Either "concern" or "freeQuestion" is required.',
      'يرجى إدخال الاهتمام أو السؤال.'
    );
  }

  const skinTypeRes = validateOptionalString(body.skinType, 'skinType', 60);
  if (!skinTypeRes.ok) return skinTypeRes;

  const sensitivitiesRes = validateStringArray(body.sensitivities, 'sensitivities', 8, 80);
  if (!sensitivitiesRes.ok) return sensitivitiesRes;

  let budgetMaxEgp: number | null = null;
  if (body.budgetMaxEgp !== undefined && body.budgetMaxEgp !== null) {
    if (
      typeof body.budgetMaxEgp !== 'number' ||
      !Number.isFinite(body.budgetMaxEgp) ||
      body.budgetMaxEgp < 50 ||
      body.budgetMaxEgp > 20_000
    ) {
      return invalidInput('Field "budgetMaxEgp" must be a finite number between 50 and 20000.');
    }
    budgetMaxEgp = body.budgetMaxEgp;
  }

  const ownedRes = validateCatalogProductIdArray(body.ownedProductIds, 'ownedProductIds', 40, trustedCatalog);
  if (!ownedRes.ok) return ownedRes;

  return {
    ok: true,
    data: {
      language: langRes.data,
      concern: concernRes.data || '',
      skinType: skinTypeRes.data || 'All',
      sensitivities: sensitivitiesRes.data,
      budgetMaxEgp,
      ownedProductIds: ownedRes.data,
      freeQuestion: freeQuestionRes.data || '',
    },
  };
}

function validateLastShelfScanField(
  raw: unknown,
  trustedCatalog: Product[]
): ValidationResult<ShelfScanContext | null> {
  if (raw === undefined || raw === null) {
    return { ok: true, data: null };
  }
  if (!isPlainObject(raw)) {
    return invalidInput('Field "lastShelfScan" must be an object or null.');
  }
  const keyErr = assertAllowedKeys(
    raw,
    new Set(['detectedItems', 'routineGaps', 'diagnosisSummary', 'recommendedProductIds']),
    'lastShelfScan'
  );
  if (keyErr) return keyErr;

  let detectedItems: NonNullable<ShelfScanContext['detectedItems']> = [];
  if (raw.detectedItems !== undefined) {
    if (!Array.isArray(raw.detectedItems) || raw.detectedItems.length > 15) {
      return invalidInput('Field "lastShelfScan.detectedItems" must be an array of at most 15 items.');
    }
    for (let i = 0; i < raw.detectedItems.length; i += 1) {
      const it = raw.detectedItems[i];
      if (!isPlainObject(it)) {
        return invalidInput(`Item ${i} in "lastShelfScan.detectedItems" must be an object.`);
      }
      const itemKeyErr = assertAllowedKeys(
        it,
        new Set(['name', 'brand', 'category', 'activeIngredient', 'matchedProductId']),
        `lastShelfScan.detectedItems[${i}]`
      );
      if (itemKeyErr) return itemKeyErr;

      const nameRes = validateOptionalString(it.name, 'name', 120);
      const brandRes = validateOptionalString(it.brand, 'brand', 80);
      const categoryRes = validateOptionalString(it.category, 'category', 60);
      const activeRes = validateOptionalString(it.activeIngredient, 'activeIngredient', 100);
      const matchedIdRes = validateOptionalString(it.matchedProductId, 'matchedProductId', 120);
      if (!nameRes.ok) return nameRes;
      if (!brandRes.ok) return brandRes;
      if (!categoryRes.ok) return categoryRes;
      if (!activeRes.ok) return activeRes;
      if (!matchedIdRes.ok) return matchedIdRes;

      let matchedProductId: string | undefined;
      if (matchedIdRes.data) {
        const matched = findProductByIdOrAlias(trustedCatalog, matchedIdRes.data);
        if (!matched) {
          return fail(
            400,
            'INVALID_PRODUCT_ID',
            `Invalid matchedProductId "${matchedIdRes.data}" in lastShelfScan.`,
            'معرّف المنتج في مسح الرف غير صالح.'
          );
        }
        matchedProductId = matched.id;
      }

      detectedItems.push({
        name: nameRes.data || '',
        brand: brandRes.data || '',
        category: categoryRes.data || '',
        activeIngredient: activeRes.data,
        matchedProductId,
      });
    }
  }

  let routineGaps: NonNullable<ShelfScanContext['routineGaps']> = [];
  if (raw.routineGaps !== undefined) {
    if (!Array.isArray(raw.routineGaps) || raw.routineGaps.length > 6) {
      return invalidInput('Field "lastShelfScan.routineGaps" must be an array of at most 6 items.');
    }
    for (let i = 0; i < raw.routineGaps.length; i += 1) {
      const g = raw.routineGaps[i];
      if (!isPlainObject(g)) {
        return invalidInput(`Item ${i} in "lastShelfScan.routineGaps" must be an object.`);
      }
      const gKeyErr = assertAllowedKeys(
        g,
        new Set(['gap', 'reason', 'urgency']),
        `lastShelfScan.routineGaps[${i}]`
      );
      if (gKeyErr) return gKeyErr;

      const gapRes = validateRequiredString(g.gap, `lastShelfScan.routineGaps[${i}].gap`, 120);
      const reasonRes = validateOptionalString(g.reason, `lastShelfScan.routineGaps[${i}].reason`, 220);
      if (!gapRes.ok) return gapRes;
      if (!reasonRes.ok) return reasonRes;

      if (g.urgency !== undefined && g.urgency !== 'High' && g.urgency !== 'Medium') {
        return invalidInput(`Field "urgency" in routineGaps[${i}] must be "High" or "Medium".`);
      }

      routineGaps.push({
        gap: gapRes.data,
        reason: reasonRes.data || '',
        urgency: g.urgency === 'High' ? 'High' : 'Medium',
      });
    }
  }

  const diagRes = validateOptionalString(raw.diagnosisSummary, 'lastShelfScan.diagnosisSummary', 400);
  if (!diagRes.ok) return diagRes;

  if (
    detectedItems.length === 0 &&
    routineGaps.length === 0 &&
    !diagRes.data
  ) {
    return { ok: true, data: null };
  }

  return {
    ok: true,
    data: {
      detectedItems,
      routineGaps: routineGaps.length > 0 ? routineGaps : undefined,
      diagnosisSummary: diagRes.data,
    },
  };
}

export function validateAdvisorBody(
  body: unknown,
  trustedCatalog: Product[]
): ValidationResult<{
  uiLanguage: 'en' | 'ar';
  messages: AdvisorTurn[];
  tasteDna: ParsedTasteDnaInput;
  ownedProductIds: string[];
  lastShelfScan: ShelfScanContext | null;
}> {
  if (!isPlainObject(body)) return invalidInput('Request body must be a JSON object.');
  const keyErr = assertAllowedKeys(
    body,
    new Set(['messages', 'language', 'tasteDna', 'ownedProductIds', 'lastShelfScan']),
    'advisor request'
  );
  if (keyErr) return keyErr;

  const langRes = validateLanguageField(body.language);
  if (!langRes.ok) return langRes;

  if (!Array.isArray(body.messages)) {
    return invalidInput('Field "messages" must be an array.');
  }
  if (body.messages.length === 0) {
    return fail(
      400,
      'USER_MESSAGE_REQUIRED',
      'At least one user message is required.',
      'يرجى إدخال رسالة واحدة على الأقل.'
    );
  }
  if (body.messages.length > 16) {
    return invalidInput('Field "messages" exceeds maximum history length (16 messages).');
  }

  const messages: AdvisorTurn[] = [];
  for (let i = 0; i < body.messages.length; i += 1) {
    const m = body.messages[i];
    if (!isPlainObject(m)) {
      return invalidInput(`Message at index ${i} must be an object.`);
    }
    const mKeyErr = assertAllowedKeys(
      m,
      new Set(['role', 'text', 'topic', 'needsClarification', 'pendingClarification', 'recommendedProductIds']),
      `messages[${i}]`
    );
    if (mKeyErr) return mKeyErr;

    if (m.role !== 'user' && m.role !== 'assistant') {
      return invalidInput(`Invalid message role at messages[${i}]. Allowed roles: "user", "assistant".`);
    }

    const textRes = validateRequiredString(m.text, `messages[${i}].text`, 1500);
    if (!textRes.ok) return textRes;

    const topicRes = validateOptionalString(m.topic, `messages[${i}].topic`, 60);
    if (!topicRes.ok) return topicRes;

    if (m.needsClarification !== undefined && typeof m.needsClarification !== 'boolean') {
      return invalidInput(`Field "messages[${i}].needsClarification" must be a boolean.`);
    }

    let pendingClarification: PendingClarificationType | undefined;
    if (m.pendingClarification !== undefined && m.pendingClarification !== null) {
      if (
        typeof m.pendingClarification !== 'string' ||
        !VALID_PENDING_CLARIFICATIONS.has(m.pendingClarification)
      ) {
        return invalidInput(`Invalid "pendingClarification" value in messages[${i}].`);
      }
      pendingClarification = m.pendingClarification as PendingClarificationType;
    }

    const recIdsRes = validateCatalogProductIdArray(
      m.recommendedProductIds,
      `messages[${i}].recommendedProductIds`,
      8,
      trustedCatalog,
      true
    );
    if (!recIdsRes.ok) return recIdsRes;

    messages.push({
      role: m.role,
      text: textRes.data,
      topic: topicRes.data,
      needsClarification: m.needsClarification as boolean | undefined,
      pendingClarification,
      recommendedProductIds: recIdsRes.data.length > 0 ? recIdsRes.data.slice(0, 4) : undefined,
    });
  }

  if (messages[messages.length - 1].role !== 'user') {
    return fail(
      400,
      'USER_MESSAGE_REQUIRED',
      'The latest message in the conversation must belong to the user.',
      'يجب أن تكون آخر رسالة من المستخدم.'
    );
  }

  const dnaRes = validateTasteDnaField(body.tasteDna);
  if (!dnaRes.ok) return dnaRes;

  const ownedRes = validateCatalogProductIdArray(body.ownedProductIds, 'ownedProductIds', 50, trustedCatalog);
  if (!ownedRes.ok) return ownedRes;

  const scanRes = validateLastShelfScanField(body.lastShelfScan, trustedCatalog);
  if (!scanRes.ok) return scanRes;

  return {
    ok: true,
    data: {
      uiLanguage: langRes.data,
      messages,
      tasteDna: dnaRes.data,
      ownedProductIds: ownedRes.data,
      lastShelfScan: scanRes.data,
    },
  };
}
