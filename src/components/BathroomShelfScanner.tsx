import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  Camera,
  Upload,
  Sparkles,
  CheckCircle2,
  AlertCircle,
  Plus,
  Bookmark,
  RotateCcw,
  Eye,
  ShieldCheck,
  Zap,
  Layers,
  ArrowRight,
  X,
  Trash2,
  Check,
  HelpCircle,
  Info,
  Edit3,
  ShieldAlert,
  Globe,
  ExternalLink,
  Package,
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { Category, Product, ProductStatus } from '../types';
import { analyzeActiveConflicts } from '../services/ingredientRules';
import { AuthenticatedApiResult, postAuthenticatedJson } from '../services/apiClient';
import { auth } from '../services/firebase';
import { sanitizeImageUrl } from '../services/catalogSanitizer';
import { normalizeAndValidateBarcode } from '../shared/barcodeUtils';
import type {
  ExternalDiscoveryProvider,
  ExternalObfCandidate,
  OpenBeautyFactsIncompleteField,
  ShelfDetectionSource,
  ShelfItemExternalDiscovery,
  ShelfProductMatchType,
  ShelfVerificationStatus,
} from '../shared/openBeautyFactsTypes';
import {
  evaluateShelfConfidencePolicy,
  findStrictCatalogMatch,
  isPlaceholderOrGenericLabel,
  normalizeIdentityText,
} from '../shared/catalogMatcher';
import {
  attachMediaStreamToVideo,
  checkCameraEnvironmentSupport,
  classifyCameraError,
  isVideoElementReadyForCapture,
  REAR_CAMERA_CONSTRAINTS,
  stopMediaStreamTracks,
} from '../services/shelfCamera';

export type ShelfScanAnalysisStatus = 'MATCHES_FOUND' | 'NO_MATCHES' | 'PARTIAL_MATCHES';

export interface DetectedShelfItem {
  name: string;
  brand: string;
  category: string;
  variant?: string;
  size?: string;
  activeIngredient?: string;
  barcode?: string;
  normalizedBarcode?: string;
  confidence?: 'high' | 'medium';
  confidenceScore?: number;
  detectionSource?: ShelfDetectionSource;
  verificationStatus?: ShelfVerificationStatus;
  inCatalog?: boolean;
  matchedProductId?: string;
  matchType?: ShelfProductMatchType;
  externalDiscovery?: ShelfItemExternalDiscovery;
}

interface RoutineGap {
  gap: string;
  reason: string;
  urgency: 'High' | 'Medium';
}

export interface ShelfScanResult {
  analysisStatus: ShelfScanAnalysisStatus;
  detectedItems: DetectedShelfItem[];
  products?: DetectedShelfItem[];
  unidentifiedCount: number;
  unidentifiedNotes?: string[];
  routineGaps: RoutineGap[];
  diagnosisSummary: string;
  recommendedProductIds: string[];
}

export interface ManualShelfItem {
  key: string;
  name: string;
  brand: string;
  category: Category;
  activeIngredient?: string;
  status: ProductStatus;
  matchedCatalogProductId?: string;
}

export type SupportedUploadMime = 'image/jpeg' | 'image/png' | 'image/webp';

export const MAX_SCANNER_IMAGE_BYTES = 6 * 1024 * 1024;

export function detectSupportedImageMimeFromBytes(bytes: Uint8Array): SupportedUploadMime | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return 'image/jpeg';
  }
  if (
    bytes.length >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return 'image/png';
  }
  if (
    bytes.length >= 12 &&
    bytes[0] === 0x52 &&
    bytes[1] === 0x49 &&
    bytes[2] === 0x46 &&
    bytes[3] === 0x46 &&
    bytes[8] === 0x57 &&
    bytes[9] === 0x45 &&
    bytes[10] === 0x42 &&
    bytes[11] === 0x50
  ) {
    return 'image/webp';
  }
  return null;
}

export function normalizeUploadedFileMime(rawMime: string | undefined | null): SupportedUploadMime | null {
  const normalized = (rawMime || '').trim().toLowerCase();
  if (normalized === 'image/jpeg' || normalized === 'image/jpg') return 'image/jpeg';
  if (normalized === 'image/png') return 'image/png';
  if (normalized === 'image/webp') return 'image/webp';
  return null;
}

export type UploadFileValidationOutcome =
  | { ok: true; mimeType: SupportedUploadMime }
  | {
      ok: false;
      error:
        | 'ZERO_BYTE_FILE'
        | 'FILE_TOO_LARGE'
        | 'UNSUPPORTED_MIME'
        | 'UNRECOGNIZED_SIGNATURE'
        | 'MIME_SIGNATURE_MISMATCH';
      messageEn: string;
      messageAr: string;
    };

export async function validateAndNormalizeUploadedShelfFile(file: {
  size: number;
  type?: string;
  slice: (start?: number, end?: number) => Blob;
}): Promise<UploadFileValidationOutcome> {
  if (!file || typeof file.size !== 'number' || file.size <= 0) {
    return {
      ok: false,
      error: 'ZERO_BYTE_FILE',
      messageEn: 'The selected image file is empty. Please choose a valid JPEG, PNG, or WebP photo.',
      messageAr: 'ملف الصورة المحدد فارغ. يرجى اختيار صورة صالحة بصيغة JPEG أو PNG أو WebP.',
    };
  }

  if (file.size > MAX_SCANNER_IMAGE_BYTES) {
    return {
      ok: false,
      error: 'FILE_TOO_LARGE',
      messageEn: 'Image file exceeds the 6 MB maximum limit. Please choose a smaller photo.',
      messageAr: 'حجم الصورة يتجاوز الحد الأقصى المسموح به (6 ميجابايت). يرجى اختيار صورة أصغر.',
    };
  }

  const rawDeclaredType = typeof file.type === 'string' ? file.type.trim() : '';
  const declaredMime = rawDeclaredType ? normalizeUploadedFileMime(rawDeclaredType) : null;
  if (rawDeclaredType && !declaredMime) {
    return {
      ok: false,
      error: 'UNSUPPORTED_MIME',
      messageEn: 'Unsupported image format. Please choose a JPEG, PNG, or WebP photo.',
      messageAr: 'صيغة الصورة غير مدعومة. يرجى اختيار صورة JPEG أو PNG أو WebP.',
    };
  }

  let signatureMime: SupportedUploadMime | null = null;
  try {
    const headerBuf = await file.slice(0, 12).arrayBuffer();
    signatureMime = detectSupportedImageMimeFromBytes(new Uint8Array(headerBuf));
  } catch {
    signatureMime = null;
  }

  if (!signatureMime) {
    return {
      ok: false,
      error: 'UNRECOGNIZED_SIGNATURE',
      messageEn: 'Unsupported or unrecognized image file. Please choose a valid JPEG, PNG, or WebP photo.',
      messageAr: 'صيغة الصورة غير مدعومة أو غير صالحة. يرجى اختيار صورة JPEG أو PNG أو WebP.',
    };
  }

  if (declaredMime && declaredMime !== signatureMime) {
    return {
      ok: false,
      error: 'MIME_SIGNATURE_MISMATCH',
      messageEn: 'Image file content does not match its declared format. Please choose an unmodified JPEG, PNG, or WebP photo.',
      messageAr: 'محتوى ملف الصورة لا يتطابق مع صيغته المعلنة. يرجى اختيار صورة JPEG أو PNG أو WebP صالحة.',
    };
  }

  return {
    ok: true,
    mimeType: signatureMime,
  };
}

function decodeBase64HeaderBytes(cleanBase64: string): Uint8Array | null {
  try {
    const prefix = cleanBase64.slice(0, 24);
    const padded = prefix.slice(0, Math.floor(prefix.length / 4) * 4);
    if (!padded) return null;
    const bin = atob(padded);
    const bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i += 1) {
      bytes[i] = bin.charCodeAt(i);
    }
    return bytes;
  } catch {
    return null;
  }
}

function normalizeCatalogMatchString(val: unknown): string {
  return normalizeIdentityText(val);
}

function isGenericBrandLabel(val: string): boolean {
  return isPlaceholderOrGenericLabel(val);
}

const VALID_OBF_INCOMPLETE_FIELDS = new Set<OpenBeautyFactsIncompleteField>([
  'productName',
  'productNameAr',
  'brand',
  'imageUrl',
  'ingredients',
  'quantity',
  'categories',
]);

export function sanitizeClientExternalObfUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed.toLowerCase().startsWith('https://')) return null;
  const clean = sanitizeImageUrl(trimmed);
  if (!clean || !clean.toLowerCase().startsWith('https://')) return null;
  try {
    const parsed = new URL(clean);
    const host = parsed.hostname.toLowerCase();
    if (host === 'openbeautyfacts.org' || host.endsWith('.openbeautyfacts.org')) {
      return clean;
    }
    return null;
  } catch {
    return null;
  }
}

export function sanitizeClientExternalWebUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 2000 || /[\u0000-\u0020]/.test(trimmed)) return null;
  if (!trimmed.toLowerCase().startsWith('https://')) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    if (parsed.username || parsed.password) return null;
    const host = parsed.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (
      !host ||
      !host.includes('.') ||
      host === 'localhost' ||
      host.endsWith('.localhost') ||
      host.endsWith('.local') ||
      host.endsWith('.internal') ||
      host.includes(':')
    ) {
      return null;
    }
    if (/^\d+\.\d+\.\d+\.\d+$/.test(host)) {
      const parts = host.split('.').map(Number);
      if (parts.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return null;
      const [a, b] = parts;
      if (a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 192 && b === 168) || (a === 172 && b >= 16 && b <= 31)) {
        return null;
      }
    }
    return parsed.toString();
  } catch {
    return null;
  }
}

function sanitizeClientObfCandidate(
  raw: unknown,
  providerHint: ExternalDiscoveryProvider = 'open_beauty_facts'
): ExternalObfCandidate | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const c = raw as Record<string, unknown>;
  const source: ExternalDiscoveryProvider =
    c.source === 'web_search' || providerHint === 'web_search'
      ? 'web_search'
      : 'open_beauty_facts';

  const productName = typeof c.productName === 'string' && c.productName.trim() ? c.productName.trim().slice(0, 200) : null;
  const productNameAr = typeof c.productNameAr === 'string' && c.productNameAr.trim() ? c.productNameAr.trim().slice(0, 200) : null;
  const sourceTitle = typeof c.sourceTitle === 'string' && c.sourceTitle.trim() ? c.sourceTitle.trim().slice(0, 180) : null;
  if (!productName && !productNameAr && !sourceTitle) return null;

  const rawBarcode = typeof c.barcode === 'string' && c.barcode.trim() ? c.barcode.trim().slice(0, 32) : null;
  const barcodeCheck = rawBarcode ? normalizeAndValidateBarcode(rawBarcode) : { valid: false as const };
  const imageUrl = source === 'open_beauty_facts' ? sanitizeClientExternalObfUrl(c.imageUrl) : null;
  const externalProductUrl =
    source === 'web_search'
      ? sanitizeClientExternalWebUrl(c.externalProductUrl)
      : sanitizeClientExternalObfUrl(c.externalProductUrl);

  return {
    source,
    barcode: barcodeCheck.valid && barcodeCheck.normalizedBarcode ? barcodeCheck.normalizedBarcode : rawBarcode,
    gtinValid: Boolean(barcodeCheck.valid && c.gtinValid !== false),
    productName: productName || sourceTitle,
    productNameAr,
    brand: typeof c.brand === 'string' && c.brand.trim() ? c.brand.trim().slice(0, 120) : null,
    variant: typeof c.variant === 'string' && c.variant.trim() ? c.variant.trim().slice(0, 80) : null,
    quantity: typeof c.quantity === 'string' && c.quantity.trim() ? c.quantity.trim().slice(0, 64) : null,
    categories: Array.isArray(c.categories)
      ? c.categories.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).slice(0, 15)
      : [],
    ingredients: Array.isArray(c.ingredients)
      ? c.ingredients.filter((x): x is string => typeof x === 'string' && x.trim().length > 0).slice(0, 60)
      : [],
    ingredientsTextRaw:
      typeof c.ingredientsTextRaw === 'string' && c.ingredientsTextRaw.trim()
        ? c.ingredientsTextRaw.trim().slice(0, 1500)
        : null,
    imageUrl,
    imageLicense:
      typeof c.imageLicense === 'string' && c.imageLicense.trim()
        ? c.imageLicense.trim().slice(0, 200)
        : imageUrl
        ? 'CC-BY-SA'
        : null,
    externalProductUrl,
    ...(sourceTitle ? { sourceTitle } : {}),
    ...(typeof c.snippet === 'string' && c.snippet.trim()
      ? { snippet: c.snippet.trim().slice(0, 240) }
      : {}),
    incompleteFields: Array.isArray(c.incompleteFields)
      ? c.incompleteFields.filter((f): f is OpenBeautyFactsIncompleteField =>
          typeof f === 'string' && VALID_OBF_INCOMPLETE_FIELDS.has(f as OpenBeautyFactsIncompleteField)
        )
      : [],
    attribution:
      typeof c.attribution === 'string' && c.attribution.trim()
        ? c.attribution.trim().slice(0, 240)
        : source === 'web_search'
        ? 'Web Search Candidate (unverified external source)'
        : 'Data © Open Beauty Facts contributors (ODbL).',
    matchedVia:
      c.matchedVia === 'barcode'
        ? 'barcode'
        : c.matchedVia === 'web_search' || source === 'web_search'
        ? 'web_search'
        : 'name_search',
    ...(Array.isArray(c.verificationNotes)
      ? {
          verificationNotes: c.verificationNotes.filter((n): n is string => typeof n === 'string').slice(0, 10),
        }
      : {}),
  };
}

function sanitizeClientExternalDiscovery(raw: unknown): ShelfItemExternalDiscovery | undefined {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return undefined;
  const d = raw as Record<string, unknown>;
  if (d.provider !== 'open_beauty_facts' && d.provider !== 'web_search') return undefined;
  const provider: ExternalDiscoveryProvider = d.provider;

  const selectedMatch = sanitizeClientObfCandidate(d.selectedMatch, provider) ?? undefined;
  let candidates = Array.isArray(d.candidates)
    ? d.candidates
        .map((c) => sanitizeClientObfCandidate(c, provider))
        .filter((c): c is ExternalObfCandidate => Boolean(c))
        .slice(0, 4)
    : undefined;

  const rawLicensing =
    d.licensing && typeof d.licensing === 'object' && !Array.isArray(d.licensing)
      ? (d.licensing as Record<string, unknown>)
      : {};

  const lookupMethod =
    d.lookupMethod === 'barcode' ||
    d.lookupMethod === 'name_search' ||
    d.lookupMethod === 'barcode_then_name_search' ||
    d.lookupMethod === 'web_search' ||
    d.lookupMethod === 'barcode_then_name_search_then_web' ||
    d.lookupMethod === 'skipped' ||
    d.lookupMethod === 'unavailable'
      ? d.lookupMethod
      : provider === 'web_search'
      ? 'web_search'
      : 'name_search';

  let status: ShelfItemExternalDiscovery['status'] =
    d.status === 'matched' ||
    d.status === 'ambiguous_candidates' ||
    d.status === 'not_found' ||
    d.status === 'error_fallback'
      ? d.status
      : 'not_found';

  // Web search candidates must never arrive auto-confirmed as a verified database match
  if (provider === 'web_search' && status === 'matched') {
    if (selectedMatch && (!candidates || candidates.length === 0)) {
      candidates = [selectedMatch];
    }
    status = candidates && candidates.length > 0 ? 'ambiguous_candidates' : 'not_found';
  }

  if (status === 'matched' && !selectedMatch) {
    status = candidates && candidates.length > 0 ? 'ambiguous_candidates' : 'not_found';
  }
  if (status === 'ambiguous_candidates' && (!candidates || candidates.length === 0)) {
    status = 'not_found';
  }

  const licensingUrl =
    provider === 'web_search'
      ? sanitizeClientExternalWebUrl(rawLicensing.externalProductUrl)
      : sanitizeClientExternalObfUrl(rawLicensing.externalProductUrl);

  return {
    provider,
    lookupMethod,
    status,
    attribution:
      typeof d.attribution === 'string' && d.attribution.trim()
        ? d.attribution.trim().slice(0, 240)
        : provider === 'web_search'
        ? 'Web Search Candidate (unverified external source)'
        : 'Data © Open Beauty Facts contributors (ODbL); images subject to CC-BY-SA.',
    licensing: {
      dataLicense:
        typeof rawLicensing.dataLicense === 'string' && rawLicensing.dataLicense.trim()
          ? rawLicensing.dataLicense.trim().slice(0, 120)
          : provider === 'web_search'
          ? 'Public Web Index (Candidate Only)'
          : 'Open Database License (ODbL)',
      imageLicense:
        typeof rawLicensing.imageLicense === 'string' && rawLicensing.imageLicense.trim()
          ? rawLicensing.imageLicense.trim().slice(0, 160)
          : provider === 'web_search'
          ? 'External product link only'
          : 'Creative Commons Attribution-ShareAlike (CC-BY-SA)',
      attributionText:
        typeof rawLicensing.attributionText === 'string' && rawLicensing.attributionText.trim()
          ? rawLicensing.attributionText.trim().slice(0, 260)
          : provider === 'web_search'
          ? 'Web Search Candidate (unverified external source)'
          : 'Data © Open Beauty Facts contributors (ODbL).',
      externalProductUrl: licensingUrl,
    },
    disclaimer:
      typeof d.disclaimer === 'string' && d.disclaimer.trim()
        ? d.disclaimer.trim().slice(0, 320)
        : provider === 'web_search'
        ? 'Candidate discovered via web search (unverified). Please confirm identity before saving.'
        : 'External community-sourced metadata (unverified). Does not guarantee availability for purchase on ZAWQ.',
    ...(status === 'matched' && selectedMatch ? { selectedMatch } : {}),
    ...(status === 'ambiguous_candidates' && candidates ? { candidates } : {}),
    ...(typeof d.noteEn === 'string' && d.noteEn.trim() ? { noteEn: d.noteEn.trim().slice(0, 240) } : {}),
    ...(typeof d.noteAr === 'string' && d.noteAr.trim() ? { noteAr: d.noteAr.trim().slice(0, 240) } : {}),
  };
}

export function normalizeShelfScanResult(
  raw: unknown,
  trustedCatalogOrIds?: ReadonlySet<string> | ReadonlyArray<Product>
): ShelfScanResult | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  if (
    obj.aiUnavailable === true ||
    (typeof obj.error === 'string' && !('detectedItems' in obj) && !('products' in obj))
  ) {
    return null;
  }

  if ('detectedItems' in obj && !Array.isArray(obj.detectedItems)) {
    return null;
  }
  if ('products' in obj && !Array.isArray(obj.products)) {
    return null;
  }

  const rawStatusField =
    'analysisStatus' in obj
      ? obj.analysisStatus
      : 'status' in obj
      ? obj.status
      : undefined;
  const hasExplicitStatus =
    rawStatusField === 'MATCHES_FOUND' ||
    rawStatusField === 'NO_MATCHES' ||
    rawStatusField === 'PARTIAL_MATCHES';

  if (rawStatusField !== undefined && !hasExplicitStatus) {
    return null;
  }

  const hasUsableDetected = Array.isArray(obj.detectedItems);
  const hasUsableProducts = Array.isArray(obj.products);
  const hasUsableRecommended = Array.isArray(obj.recommendedProductIds);
  const hasUsableSummary =
    typeof obj.diagnosisSummary === 'string' && obj.diagnosisSummary.trim().length > 0;

  if (
    !(
      hasExplicitStatus ||
      hasUsableDetected ||
      hasUsableProducts ||
      hasUsableRecommended ||
      hasUsableSummary
    )
  ) {
    return null;
  }

  const trustedProductsList = Array.isArray(trustedCatalogOrIds) ? trustedCatalogOrIds : undefined;
  const trustedCatalogIds =
    trustedCatalogOrIds instanceof Set
      ? trustedCatalogOrIds
      : trustedProductsList
      ? new Set(trustedProductsList.map((p) => p.id))
      : undefined;

  const rawItemsArray = hasUsableDetected
    ? (obj.detectedItems as unknown[])
    : hasUsableProducts
    ? (obj.products as unknown[])
    : [];

  let filteredInvalidConfidenceCount = 0;
  const detectedItems: DetectedShelfItem[] = [];

  for (const rawIt of rawItemsArray) {
    if (!rawIt || typeof rawIt !== 'object' || Array.isArray(rawIt)) {
      continue;
    }
    const it = rawIt as Record<string, unknown>;
    const rawName = typeof it.name === 'string' ? it.name.trim() : '';
    const rawBrand = typeof it.brand === 'string' ? it.brand.trim() : '';
    if (!rawName && !rawBrand) {
      continue;
    }

    if (isPlaceholderOrGenericLabel(rawName)) {
      filteredInvalidConfidenceCount += 1;
      continue;
    }

    const hasConfidenceScoreField = Object.prototype.hasOwnProperty.call(it, 'confidenceScore');
    const confidenceCheck = evaluateShelfConfidencePolicy(
      it.confidenceScore,
      it.confidence,
      it.recognized
    );

    // If an explicit confidenceScore/confidence=low/recognized=false is present and fails policy,
    // exclude from automatic recognition cleanly.
    if (
      it.recognized === false ||
      (typeof it.confidence === 'string' && it.confidence.trim().toLowerCase() === 'low') ||
      (hasConfidenceScoreField && !confidenceCheck.validForRecognition)
    ) {
      filteredInvalidConfidenceCount += 1;
      continue;
    }

    const cleanName = rawName || 'Unidentified Product';
    const cleanBrand = !isPlaceholderOrGenericLabel(rawBrand) ? rawBrand : 'Unknown Brand';
    const cleanVariant =
      typeof it.variant === 'string' && it.variant.trim() && !isPlaceholderOrGenericLabel(it.variant)
        ? it.variant.trim()
        : undefined;
    const cleanSize = typeof it.size === 'string' && it.size.trim() ? it.size.trim() : undefined;
    const rawBarcode =
      typeof it.barcode === 'string' && it.barcode.trim() ? it.barcode.trim().slice(0, 32) : undefined;
    const barcodeCheck = rawBarcode ? normalizeAndValidateBarcode(rawBarcode) : { valid: false as const };
    const cleanNormalizedBarcode =
      barcodeCheck.valid && barcodeCheck.normalizedBarcode ? barcodeCheck.normalizedBarcode : undefined;

    // Independent frontend catalog verification:
    // - Never allow an automatic catalog match if valid numeric confidenceScore (>= 0.6) is missing.
    // - Never trust server-provided matchedProductId without verifying name + brand + size against trusted catalog.
    let verifiedMatchedId: string | undefined;
    if (confidenceCheck.validForRecognition) {
      if (trustedProductsList) {
        const verifiedProd = findStrictCatalogMatch(
          {
            name: cleanName,
            brand: cleanBrand,
            variant: cleanVariant,
            size: cleanSize,
            matchedProductId: it.matchedProductId,
          },
          trustedProductsList
        );
        verifiedMatchedId = verifiedProd?.id;
      } else if (
        typeof it.matchedProductId === 'string' &&
        it.matchedProductId.trim() &&
        !isPlaceholderOrGenericLabel(cleanBrand) &&
        (!trustedCatalogIds || trustedCatalogIds.has(it.matchedProductId.trim()))
      ) {
        verifiedMatchedId = it.matchedProductId.trim();
      }
    }

    const inCatalog = Boolean(verifiedMatchedId);
    const sanitizedDiscovery = inCatalog ? undefined : sanitizeClientExternalDiscovery(it.externalDiscovery);
    let resolvedMatchType: ShelfProductMatchType = 'recognized_not_in_catalog';
    let verificationStatus: ShelfVerificationStatus = 'unverified_visual_detection';
    if (inCatalog) {
      resolvedMatchType = 'catalog_match';
      verificationStatus = 'verified_catalog';
    } else if (sanitizedDiscovery?.status === 'matched' && sanitizedDiscovery.selectedMatch) {
      resolvedMatchType = 'external_match';
      verificationStatus =
        sanitizedDiscovery.provider === 'web_search'
          ? 'external_web_confirmed'
          : 'verified_external_database';
    } else if (
      sanitizedDiscovery?.status === 'ambiguous_candidates' &&
      sanitizedDiscovery.candidates &&
      sanitizedDiscovery.candidates.length > 0
    ) {
      resolvedMatchType = 'external_candidate';
      verificationStatus = 'external_candidate_pending';
    }

    detectedItems.push({
      name: cleanName,
      brand: cleanBrand,
      category: typeof it.category === 'string' && it.category.trim() ? it.category.trim() : 'Skincare',
      ...(cleanVariant ? { variant: cleanVariant } : {}),
      ...(cleanSize ? { size: cleanSize } : {}),
      activeIngredient:
        typeof it.activeIngredient === 'string' && it.activeIngredient.trim()
          ? it.activeIngredient.trim()
          : undefined,
      ...(rawBarcode ? { barcode: rawBarcode } : {}),
      ...(cleanNormalizedBarcode ? { normalizedBarcode: cleanNormalizedBarcode } : {}),
      ...(confidenceCheck.validForRecognition
        ? {
            confidence: confidenceCheck.normalizedLabel,
            confidenceScore: confidenceCheck.normalizedScore,
          }
        : {}),
      detectionSource: 'image_ocr',
      verificationStatus,
      inCatalog,
      matchedProductId: verifiedMatchedId,
      matchType: resolvedMatchType,
      ...(sanitizedDiscovery ? { externalDiscovery: sanitizedDiscovery } : {}),
    });
  }

  const routineGaps: RoutineGap[] = Array.isArray(obj.routineGaps)
    ? obj.routineGaps
        .filter((g): g is Record<string, unknown> => Boolean(g && typeof g === 'object' && !Array.isArray(g)))
        .map((g) => ({
          gap: typeof g.gap === 'string' ? g.gap.trim() : '',
          reason: typeof g.reason === 'string' ? g.reason.trim() : '',
          urgency: (g.urgency === 'High' ? 'High' : 'Medium') as 'High' | 'Medium',
        }))
        .filter((g) => g.gap.length > 0 || g.reason.length > 0)
    : [];

  const diagnosisSummary = typeof obj.diagnosisSummary === 'string' ? obj.diagnosisSummary : '';

  const recommendedProductIds: string[] = Array.isArray(obj.recommendedProductIds)
    ? obj.recommendedProductIds.filter(
        (id): id is string =>
          typeof id === 'string' &&
          id.trim().length > 0 &&
          (!trustedCatalogIds || trustedCatalogIds.has(id))
      )
    : [];

  const parsedUnidentifiedCount =
    typeof obj.unidentifiedCount === 'number' &&
    Number.isFinite(obj.unidentifiedCount) &&
    Number.isInteger(obj.unidentifiedCount) &&
    obj.unidentifiedCount >= 0
      ? Math.min(50, obj.unidentifiedCount)
      : 0;
  const parsedAdditionalUnidentifiedCount =
    typeof obj.additionalUnidentifiedCount === 'number' &&
    Number.isFinite(obj.additionalUnidentifiedCount) &&
    Number.isInteger(obj.additionalUnidentifiedCount) &&
    obj.additionalUnidentifiedCount >= 0
      ? Math.min(50, obj.additionalUnidentifiedCount)
      : undefined;

  const unidentifiedCount =
    parsedAdditionalUnidentifiedCount !== undefined
      ? Math.max(
          parsedAdditionalUnidentifiedCount + filteredInvalidConfidenceCount,
          parsedUnidentifiedCount
        )
      : Math.max(parsedUnidentifiedCount, filteredInvalidConfidenceCount);

  const unidentifiedNotes = Array.isArray(obj.unidentifiedNotes)
    ? obj.unidentifiedNotes.filter((n): n is string => typeof n === 'string' && n.trim().length > 0)
    : undefined;

  let analysisStatus: ShelfScanAnalysisStatus;
  if (detectedItems.length === 0) {
    analysisStatus = 'NO_MATCHES';
  } else if (rawStatusField === 'PARTIAL_MATCHES' || unidentifiedCount > 0) {
    analysisStatus = 'PARTIAL_MATCHES';
  } else {
    analysisStatus = 'MATCHES_FOUND';
  }

  return {
    analysisStatus,
    detectedItems,
    products: detectedItems,
    unidentifiedCount,
    ...(unidentifiedNotes && unidentifiedNotes.length > 0 ? { unidentifiedNotes } : {}),
    routineGaps,
    diagnosisSummary,
    recommendedProductIds,
  };
}

export function matchDetectedItemToTrustedProduct(
  rawItem: unknown,
  catalog: Product[],
  options: { requireValidConfidence?: boolean } = {}
): Product | undefined {
  if (!rawItem || typeof rawItem !== 'object' || Array.isArray(rawItem) || !Array.isArray(catalog)) {
    return undefined;
  }
  const item = rawItem as Partial<DetectedShelfItem> & { recognized?: unknown };

  // Enforce confidence policy when matching AI-detected items (explicit manual entry may opt out).
  const isAiDetectedShape =
    options.requireValidConfidence === true ||
    Object.prototype.hasOwnProperty.call(item, 'confidenceScore') ||
    Object.prototype.hasOwnProperty.call(item, 'inCatalog') ||
    Object.prototype.hasOwnProperty.call(item, 'matchType') ||
    Object.prototype.hasOwnProperty.call(item, 'matchedProductId');

  if (options.requireValidConfidence !== false && isAiDetectedShape) {
    const conf = evaluateShelfConfidencePolicy(item.confidenceScore, item.confidence, item.recognized);
    if (!conf.validForRecognition) {
      return undefined;
    }
  }

  return findStrictCatalogMatch(
    {
      name: item.name,
      brand: item.brand,
      variant: item.variant,
      size: item.size,
      matchedProductId: item.matchedProductId,
    },
    catalog
  );
}

interface BathroomShelfScannerProps {
  products: Product[];
  onAddToLibrary?: (productId: string, status: ProductStatus) => void;
  onMarkOwned?: (productId: string) => void;
  onAddManualProduct?: (item: ManualShelfItem) => void;
  onOpenProductDetail?: (product: Product) => void;
  onScanComplete?: (result: ShelfScanResult) => void;
  onContinueInAdvisor?: (result: ShelfScanResult) => void;
  language: 'en' | 'ar';
  theme: 'dark' | 'light';
  isAuthenticated?: boolean;
  onClose?: () => void;
  onOpenAuth?: () => void;
  initialScanResult?: ShelfScanResult | null;
  initialCapturedImage?: string | null;
  analyzeRequest?: (payload: {
    imageBase64: string;
    mimeType: SupportedUploadMime;
    language: 'en' | 'ar';
  }) => Promise<AuthenticatedApiResult<ShelfScanResult>>;
}

export const BathroomShelfScanner: React.FC<BathroomShelfScannerProps> = ({
  products,
  onAddToLibrary,
  onMarkOwned,
  onAddManualProduct,
  onOpenProductDetail,
  onScanComplete,
  onContinueInAdvisor,
  language,
  theme,
  isAuthenticated,
  onClose,
  onOpenAuth,
  initialScanResult = null,
  initialCapturedImage = null,
  analyzeRequest,
}) => {
  const isDark = theme === 'dark';
  const effectiveAuthenticated =
    typeof isAuthenticated === 'boolean'
      ? isAuthenticated
      : Boolean(auth.currentUser && !auth.currentUser.isAnonymous);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const isMountedRef = useRef<boolean>(true);
  const isStartingCameraRef = useRef<boolean>(false);
  const isAnalyzingRef = useRef<boolean>(false);
  const cameraRequestTokenRef = useRef<number>(0);

  const [stream, setStream] = useState<MediaStream | null>(null);
  const [cameraActive, setCameraActive] = useState<boolean>(false);
  const [isStartingCamera, setIsStartingCamera] = useState<boolean>(false);
  const [isVideoReady, setIsVideoReady] = useState<boolean>(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [capturedImage, setCapturedImage] = useState<string | null>(initialCapturedImage);
  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  const [analysisStep, setAnalysisStep] = useState<string>('');
  const [scanResult, setScanResult] = useState<ShelfScanResult | null>(() =>
    initialScanResult
      ? normalizeShelfScanResult(initialScanResult, Array.isArray(products) ? products : [])
      : null
  );
  const [scanError, setScanError] = useState<string | null>(null);
  const [addedProductIds, setAddedProductIds] = useState<string[]>([]);
  const [allDetectedAdded, setAllDetectedAdded] = useState<boolean>(false);
  const [manualAddedItems, setManualAddedItems] = useState<ManualShelfItem[]>([]);
  const [isManualModalOpen, setIsManualModalOpen] = useState<boolean>(false);
  const [manualName, setManualName] = useState<string>('');
  const [manualBrand, setManualBrand] = useState<string>('');
  const [manualCategory, setManualCategory] = useState<Category>('Skincare');
  const [manualActiveIngredient, setManualActiveIngredient] = useState<string>('');
  const [manualStatus, setManualStatus] = useState<ProductStatus>('favorite');
  const [manualFormError, setManualFormError] = useState<string | null>(null);
  const [manualFeedback, setManualFeedback] = useState<string | null>(null);

  // User manual correction and selection states
  const [selectedIndices, setSelectedIndices] = useState<number[]>(() =>
    initialScanResult?.detectedItems ? initialScanResult.detectedItems.map((_, i) => i) : []
  );
  const [itemStatuses, setItemStatuses] = useState<Record<number, ProductStatus>>({});
  const [showConfirmModal, setShowConfirmModal] = useState<boolean>(false);
  const [editingIdx, setEditingIdx] = useState<number | null>(null);
  const [editDraft, setEditDraft] = useState<{ brand: string; name: string; activeIngredient: string }>({
    brand: '',
    name: '',
    activeIngredient: '',
  });
  const [failedExternalImages, setFailedExternalImages] = useState<Record<string, true>>({});

  // Stop camera stream cleanly (safe from stale closures & async races)
  const stopCamera = useCallback(() => {
    cameraRequestTokenRef.current += 1;
    isStartingCameraRef.current = false;

    const activeStream = streamRef.current;
    streamRef.current = null;
    stopMediaStreamTracks(activeStream);

    const videoEl = videoRef.current;
    if (videoEl) {
      const attachedStream = videoEl.srcObject as MediaStream | null;
      if (attachedStream && attachedStream !== activeStream) {
        stopMediaStreamTracks(attachedStream);
      }
      videoEl.srcObject = null;
    }

    if (isMountedRef.current) {
      setStream(null);
      setCameraActive(false);
      setIsStartingCamera(false);
      setIsVideoReady(false);
    }
  }, []);

  // Guarantee all media tracks stop on component unmount (even if getUserMedia resolves mid-unmount)
  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      cameraRequestTokenRef.current += 1;
      isStartingCameraRef.current = false;
      stopMediaStreamTracks(streamRef.current);
      streamRef.current = null;
      const videoEl = videoRef.current;
      if (videoEl) {
        stopMediaStreamTracks(videoEl.srcObject as MediaStream | null);
        videoEl.srcObject = null;
      }
    };
  }, []);

  // Stop camera immediately if authentication is lost
  useEffect(() => {
    if (!effectiveAuthenticated) {
      stopCamera();
    }
  }, [effectiveAuthenticated, stopCamera]);

  // Attach MediaStream to <video> ONLY after <video> mounts with cameraActive=true
  useEffect(() => {
    if (!cameraActive || !stream) return;
    const video = videoRef.current;
    if (!video) return;

    let effectCancelled = false;
    if (isVideoElementReadyForCapture(video)) {
      setIsVideoReady(true);
    }

    void attachMediaStreamToVideo(video, stream).then((res) => {
      if (effectCancelled || !isMountedRef.current) return;
      if (!res.ok && !res.aborted) {
        stopCamera();
        setCameraError(
          language === 'ar'
            ? res.messageAr || 'تعذر بدء معاينة الكاميرا المباشرة.'
            : res.messageEn || 'Could not start the live camera preview.'
        );
      }
    });

    return () => {
      effectCancelled = true;
    };
  }, [cameraActive, stream, language, stopCamera]);

  const syncVideoReadiness = useCallback(() => {
    if (isVideoElementReadyForCapture(videoRef.current)) {
      setIsVideoReady(true);
    }
  }, []);

  const handleCloseScanner = useCallback(() => {
    stopCamera();
    onClose?.();
  }, [stopCamera, onClose]);

  // Start live webcam / rear camera (authenticated users only)
  const startCamera = async () => {
    if (!effectiveAuthenticated) {
      onOpenAuth?.();
      return;
    }
    if (isStartingCameraRef.current || streamRef.current) {
      return;
    }

    const envCheck = checkCameraEnvironmentSupport();
    if (!envCheck.supported) {
      setCameraError(
        language === 'ar'
          ? envCheck.messageAr || 'تعذر الوصول إلى الكاميرا.'
          : envCheck.messageEn || 'Camera access unavailable.'
      );
      setCameraActive(false);
      return;
    }

    const requestToken = cameraRequestTokenRef.current + 1;
    cameraRequestTokenRef.current = requestToken;
    isStartingCameraRef.current = true;
    setIsStartingCamera(true);
    setCameraError(null);
    setIsVideoReady(false);

    try {
      const mediaStream = await navigator.mediaDevices.getUserMedia(REAR_CAMERA_CONSTRAINTS);

      // If scanner was closed, stopped, unmounted, superseded, or signed out while waiting for permission:
      if (
        !isMountedRef.current ||
        cameraRequestTokenRef.current !== requestToken ||
        !effectiveAuthenticated
      ) {
        stopMediaStreamTracks(mediaStream);
        return;
      }

      isStartingCameraRef.current = false;
      streamRef.current = mediaStream;
      setIsStartingCamera(false);
      setStream(mediaStream);
      setCameraActive(true);
    } catch (err: unknown) {
      if (!isMountedRef.current || cameraRequestTokenRef.current !== requestToken) {
        return;
      }
      isStartingCameraRef.current = false;
      setIsStartingCamera(false);
      setCameraActive(false);
      setStream(null);
      streamRef.current = null;
      const classified = classifyCameraError(err, 'acquire');
      console.warn('Camera access failed:', classified.errorCode);
      setCameraError(language === 'ar' ? classified.messageAr : classified.messageEn);
    }
  };

  // Capture frame from active video stream only once frames/dimensions are ready
  const capturePhoto = () => {
    if (!effectiveAuthenticated) {
      onOpenAuth?.();
      return;
    }
    const video = videoRef.current;
    if (!isVideoElementReadyForCapture(video) || !video) {
      setCameraError(
        language === 'ar'
          ? 'الكاميرا لا تزال قيد التهيئة. يرجى الانتظار لحظة حتى تظهر الصورة ثم إعادة المحاولة.'
          : 'Camera feed is still initializing. Please wait a moment for the video frame before snapping.'
      );
      return;
    }

    const canvas = canvasRef.current || document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
    if (!dataUrl || !dataUrl.startsWith('data:image/')) {
      setCameraError(
        language === 'ar'
          ? 'تعذر التقاط إطار صالح من الكاميرا. يرجى المحاولة مرة أخرى.'
          : 'Could not capture a valid frame from the camera. Please try again.'
      );
      return;
    }

    setCapturedImage(dataUrl);
    stopCamera();
    void analyzeShelfImage(dataUrl);
  };

  // Handle uploaded file
  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!effectiveAuthenticated) {
      e.target.value = '';
      onOpenAuth?.();
      return;
    }
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;

    const fileCheck = await validateAndNormalizeUploadedShelfFile(file);
    if (!fileCheck.ok) {
      setScanError(language === 'ar' ? fileCheck.messageAr : fileCheck.messageEn);
      return;
    }
    const resolvedMime = fileCheck.mimeType;

    const reader = new FileReader();
    reader.onload = (event) => {
      const rawDataUrl = typeof event.target?.result === 'string' ? event.target.result : '';
      const commaIdx = rawDataUrl.indexOf(',');
      if (!rawDataUrl || commaIdx === -1) {
        setScanError(
          language === 'ar'
            ? 'تعذر قراءة ملف الصورة. يرجى المحاولة بصورة أخرى.'
            : 'Could not read the selected image file. Please try another photo.'
        );
        return;
      }

      const base64Part = rawDataUrl.slice(commaIdx + 1).trim();
      if (!base64Part) {
        setScanError(
          language === 'ar'
            ? 'بيانات الصورة فارغة. يرجى اختيار صورة صالحة.'
            : 'Image file appears to be empty. Please choose a valid photo.'
        );
        return;
      }

      const normalizedDataUrl = `data:${resolvedMime};base64,${base64Part}`;
      setCapturedImage(normalizedDataUrl);
      stopCamera();
      analyzeShelfImage(normalizedDataUrl);
    };
    reader.onerror = () => {
      setScanError(
        language === 'ar'
          ? 'تعذر قراءة ملف الصورة من جهازكِ. يرجى المحاولة مرة أخرى.'
          : 'Failed to read the selected image file from your device. Please try again.'
      );
    };
    reader.readAsDataURL(file);
  };

  // Backend shelf scanning call (requires valid authenticated session & image; deduplicates in-flight retries)
  const analyzeShelfImage = async (imageDataUrl: string) => {
    if (isAnalyzingRef.current) {
      return;
    }

    if (!effectiveAuthenticated) {
      setScanError(
        language === 'ar'
          ? 'يرجى تسجيل الدخول لاستخدام ماسح رف المنتجات بالذكاء الاصطناعي.'
          : 'Please sign in to analyze your shelf photo with AI.'
      );
      onOpenAuth?.();
      return;
    }

    const mimeMatch = /^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/=\r\n\s]+)$/i.exec(
      (imageDataUrl || '').trim()
    );
    const cleanedBase64 = mimeMatch ? mimeMatch[2].replace(/[\r\n\s]/g, '') : '';
    if (!mimeMatch || !cleanedBase64) {
      setScanError(
        language === 'ar'
          ? 'صيغة الصورة غير مدعومة أو فارغة. يرجى اختيار صورة JPEG أو PNG أو WebP صالحة.'
          : 'Unsupported or empty image payload. Please choose a valid JPEG, PNG, or WebP photo.'
      );
      return;
    }

    const declaredMime = mimeMatch[1].toLowerCase() as SupportedUploadMime;
    const headerBytes = decodeBase64HeaderBytes(cleanedBase64);
    const signatureMime = headerBytes ? detectSupportedImageMimeFromBytes(headerBytes) : null;
    if (!signatureMime || signatureMime !== declaredMime) {
      setScanError(
        language === 'ar'
          ? 'توقيع ملف الصورة لا يتطابق مع النوع المعلن. يرجى اختيار صورة JPEG أو PNG أو WebP صالحة.'
          : 'Image file signature does not match its declared format. Please choose a valid JPEG, PNG, or WebP photo.'
      );
      return;
    }

    isAnalyzingRef.current = true;
    setIsAnalyzing(true);
    setScanResult(null);
    setScanError(null);
    setAllDetectedAdded(false);
    setFailedExternalImages({});

    const stepsEn = [
      'Uploading vanity shelf photo securely...',
      'Analyzing bottle silhouettes & brand labels with Gemini 4 Hydrogen...',
      'Checking active ingredients & routine balance...',
    ];
    const stepsAr = [
      'جارٍ رفع صورة رف الحمام بأمان...',
      'تحليل أشكال العبوات والماركات عبر Gemini 4 Hydrogen...',
      'فحص المكونات الفعالة وتوازن الروتين...',
    ];

    const steps = language === 'ar' ? stepsAr : stepsEn;
    setAnalysisStep(steps[0]);

    const stepInterval = setInterval(() => {
      setAnalysisStep((prev) => {
        const idx = steps.indexOf(prev);
        if (idx < steps.length - 1) return steps[idx + 1];
        return prev;
      });
    }, 600);

    try {
      const apiRes = analyzeRequest
        ? await analyzeRequest({
            imageBase64: imageDataUrl,
            mimeType: declaredMime,
            language,
          })
        : await postAuthenticatedJson<
            ShelfScanResult & { error?: string; messageEn?: string; messageAr?: string }
          >(
            '/api/ai/scan-shelf',
            {
              imageBase64: imageDataUrl,
              mimeType: declaredMime,
              language,
            },
            { language }
          );

      clearInterval(stepInterval);
      if (!isMountedRef.current) return;

      const rawData = (apiRes.data ?? {}) as Partial<ShelfScanResult> & {
        error?: string;
        messageEn?: string;
        messageAr?: string;
      };

      if (apiRes.authRequired) {
        setScanError(
          language === 'ar'
            ? rawData.messageAr || 'يرجى تسجيل الدخول لاستخدام ماسح رف المنتجات بالذكاء الاصطناعي.'
            : rawData.messageEn || 'Please sign in to analyze your shelf photo with AI.'
        );
        onOpenAuth?.();
        return;
      }

      if (!apiRes.ok) {
        const msgEn = rawData.messageEn || apiRes.messageEn;
        const msgAr = rawData.messageAr || apiRes.messageAr;
        setScanError(
          language === 'ar'
            ? msgAr || 'عذراً، خدمة تحليل الصور بالذكاء الاصطناعي غير متاحة حالياً. يمكنكِ إضافة منتجاتكِ يدوياً من المكتبة.'
            : msgEn || 'Vision AI analysis is currently unavailable. You can still add products you already own directly in your Library.'
        );
        return;
      }

      const finalResult = normalizeShelfScanResult(
        apiRes.data,
        Array.isArray(products) ? products : []
      );
      if (!finalResult) {
        setScanError(
          language === 'ar'
            ? 'تعذر قراءة نتائج تحليل الصورة من الخادم. يرجى المحاولة مرة أخرى.'
            : 'Could not parse shelf analysis results from the server. Please try again.'
        );
        return;
      }

      setScanResult(finalResult);
      onScanComplete?.(finalResult);
      const indices = finalResult.detectedItems.map((_, i) => i);
      setSelectedIndices(indices);
      const statuses: Record<number, ProductStatus> = {};
      indices.forEach((i) => {
        statuses[i] = 'favorite';
      });
      setItemStatuses(statuses);

      if (finalResult.detectedItems.length > 0) {
        confetti({
          particleCount: 70,
          spread: 60,
          origin: { y: 0.5 },
          colors: ['#D4AF37', '#10B981', '#FFFFFF'],
        });
      }
    } catch (err: unknown) {
      clearInterval(stepInterval);
      if (!isMountedRef.current) return;
      const isTimeoutErr =
        err instanceof Error && (err.name === 'AbortError' || /timeout|aborted/i.test(err.message));
      console.warn('Shelf scan request error:', isTimeoutErr ? 'timeout' : 'network');
      setScanError(
        isTimeoutErr
          ? language === 'ar'
            ? 'انتهت مهلة تحليل الصورة بالذكاء الاصطناعي. يرجى المحاولة بصورة أوضح أو بعد قليل.'
            : 'The AI shelf image analysis request timed out. Please try again shortly.'
          : language === 'ar'
          ? 'تعذر الاتصال بخدمة مسح الرف بالذكاء الاصطناعي. يرجى التحقق من الاتصال والمحاولة مرة أخرى.'
          : 'Could not reach the AI shelf scanner service. Check your connection and try again.'
      );
    } finally {
      clearInterval(stepInterval);
      isAnalyzingRef.current = false;
      if (isMountedRef.current) {
        setIsAnalyzing(false);
      }
    }
  };

  // Toggle selection for an individual detected item
  const handleToggleSelectItem = (idx: number) => {
    setSelectedIndices((prev) =>
      prev.includes(idx) ? prev.filter((i) => i !== idx) : [...prev, idx]
    );
  };

  // Discard falsely recognized item
  const handleRemoveDetectedItem = (idx: number) => {
    if (!scanResult) return;
    const safeDetected = Array.isArray(scanResult.detectedItems) ? scanResult.detectedItems : [];
    const updated = safeDetected.filter((_, i) => i !== idx);
    setScanResult({
      ...scanResult,
      detectedItems: updated,
    });
    setSelectedIndices((prev) => prev.filter((i) => i !== idx).map((i) => (i > idx ? i - 1 : i)));
  };

  // Change tier classification for an item
  const handleChangeItemStatus = (idx: number, status: ProductStatus) => {
    setItemStatuses((prev) => ({
      ...prev,
      [idx]: status,
    }));
  };

  // Add individual product to user library (deduplicated)
  const handleAddProductToLibrary = (product: Product, status: ProductStatus = 'favorite') => {
    if (addedProductIds.includes(product.id)) {
      return;
    }
    if (onAddToLibrary) {
      onAddToLibrary(product.id, status);
    }
    setAddedProductIds((prev) => (prev.includes(product.id) ? prev : [...prev, product.id]));
    confetti({
      particleCount: 30,
      spread: 40,
      origin: { y: 0.7 },
      colors: ['#D4AF37', '#10B981'],
    });
  };

  const handleOpenManualAdd = (prefill?: Partial<DetectedShelfItem>) => {
    setManualName(prefill?.name || '');
    setManualBrand(prefill?.brand && !isGenericBrandLabel(prefill.brand) ? prefill.brand : '');
    setManualCategory((prefill?.category as Category) || 'Skincare');
    setManualActiveIngredient(prefill?.activeIngredient || '');
    setManualStatus('favorite');
    setManualFormError(null);
    setManualFeedback(null);
    setIsManualModalOpen(true);
  };

  const handleSubmitManualProduct = (e: React.FormEvent) => {
    e.preventDefault();
    const cleanName = manualName.trim().slice(0, 120);
    const cleanBrand = manualBrand.trim().slice(0, 80) || 'Custom Shelf';
    const cleanIngredient = manualActiveIngredient.trim().slice(0, 100);

    if (!cleanName) {
      setManualFormError(
        language === 'ar' ? 'يرجى إدخال اسم المنتج للمتابعة.' : 'Please enter the product name.'
      );
      return;
    }

    const dedupeKey = `${normalizeCatalogMatchString(cleanBrand)}::${normalizeCatalogMatchString(cleanName)}`;
    if (manualAddedItems.some((item) => item.key === dedupeKey)) {
      setManualFormError(null);
      setManualFeedback(
        language === 'ar'
          ? 'هذا المنتج مضاف بالفعل في قائمتكِ.'
          : 'This product is already added to your list.'
      );
      setIsManualModalOpen(false);
      return;
    }

    const catalogMatch = matchDetectedItemToTrustedProduct(
      { name: cleanName, brand: cleanBrand },
      Array.isArray(products) ? products : [],
      { requireValidConfidence: false }
    );

    const newItem: ManualShelfItem = {
      key: dedupeKey,
      name: cleanName,
      brand: cleanBrand,
      category: manualCategory,
      ...(cleanIngredient ? { activeIngredient: cleanIngredient } : {}),
      status: manualStatus,
      ...(catalogMatch ? { matchedCatalogProductId: catalogMatch.id } : {}),
    };

    if (catalogMatch && !addedProductIds.includes(catalogMatch.id)) {
      onAddToLibrary?.(catalogMatch.id, manualStatus);
      onMarkOwned?.(catalogMatch.id);
      setAddedProductIds((prev) =>
        prev.includes(catalogMatch.id) ? prev : [...prev, catalogMatch.id]
      );
    }

    setManualAddedItems((prev) => (prev.some((i) => i.key === dedupeKey) ? prev : [...prev, newItem]));
    onAddManualProduct?.(newItem);
    setManualFormError(null);
    setManualFeedback(
      language === 'ar'
        ? `تمت إضافة «${cleanName}» إلى رفكِ يدوياً.`
        : `Added "${cleanName}" to your shelf manually.`
    );
    setIsManualModalOpen(false);
    setManualName('');
    setManualBrand('');
    setManualActiveIngredient('');
  };

  const handleRetryScan = () => {
    if (isAnalyzingRef.current || isAnalyzing) {
      return;
    }
    setManualFeedback(null);
    if (capturedImage) {
      void analyzeShelfImage(capturedImage);
      return;
    }
    handleReset();
  };

  const handleStartEditItem = (idx: number) => {
    const safeDetected = Array.isArray(scanResult?.detectedItems) ? scanResult.detectedItems : [];
    const item = safeDetected[idx];
    if (!item) return;
    setEditingIdx(idx);
    setEditDraft({
      brand: item.brand || '',
      name: item.name || '',
      activeIngredient: item.activeIngredient || '',
    });
  };

  const handleSaveEditItem = (idx: number) => {
    if (!scanResult) return;
    const safeDetected = Array.isArray(scanResult.detectedItems) ? scanResult.detectedItems : [];
    const updated = safeDetected.map((it, i) =>
      i === idx
        ? {
            ...it,
            brand: editDraft.brand.trim() || it.brand,
            name: editDraft.name.trim() || it.name,
            activeIngredient: editDraft.activeIngredient.trim() || it.activeIngredient,
          }
        : it
    );
    setScanResult({ ...scanResult, detectedItems: updated });
    setEditingIdx(null);
  };

  const handleConfirmExternalCandidate = (itemIdx: number, candidate: ExternalObfCandidate) => {
    if (!scanResult) return;
    const safeDetected = Array.isArray(scanResult.detectedItems) ? scanResult.detectedItems : [];
    const updated = safeDetected.map((it, i) => {
      if (i !== itemIdx) return it;
      const provider: ExternalDiscoveryProvider =
        candidate.source === 'web_search' || it.externalDiscovery?.provider === 'web_search'
          ? 'web_search'
          : 'open_beauty_facts';
      const baseDiscovery: ShelfItemExternalDiscovery = it.externalDiscovery ?? {
        provider,
        lookupMethod:
          candidate.matchedVia === 'barcode'
            ? 'barcode'
            : provider === 'web_search'
            ? 'web_search'
            : 'name_search',
        status: 'matched',
        attribution: candidate.attribution,
        licensing: {
          dataLicense:
            provider === 'web_search'
              ? 'Public Web Index (Candidate Only)'
              : 'Open Database License (ODbL)',
          imageLicense:
            candidate.imageLicense ||
            (provider === 'web_search'
              ? 'External product link only'
              : 'Creative Commons Attribution-ShareAlike (CC-BY-SA) — external URL only'),
          attributionText: candidate.attribution,
          externalProductUrl: candidate.externalProductUrl,
        },
        disclaimer:
          provider === 'web_search'
            ? 'User-confirmed candidate from public web search. Not in verified ZAWQ catalog.'
            : 'External community-sourced metadata (unverified). Does not guarantee availability for purchase on ZAWQ.',
      };
      return {
        ...it,
        name: candidate.productName || it.name,
        brand: candidate.brand || it.brand,
        size: candidate.quantity || it.size,
        activeIngredient: it.activeIngredient || candidate.ingredients?.[0],
        ...(candidate.barcode ? { barcode: candidate.barcode } : {}),
        ...(candidate.gtinValid && candidate.barcode ? { normalizedBarcode: candidate.barcode } : {}),
        detectionSource: 'image_ocr' as const,
        verificationStatus:
          provider === 'web_search'
            ? ('external_web_confirmed' as const)
            : ('verified_external_database' as const),
        inCatalog: false,
        matchedProductId: undefined,
        matchType: 'external_match' as const,
        externalDiscovery: {
          ...baseDiscovery,
          provider,
          status: 'matched' as const,
          selectedMatch: candidate,
          candidates: undefined,
          licensing: {
            ...baseDiscovery.licensing,
            externalProductUrl: candidate.externalProductUrl,
          },
          noteEn: undefined,
          noteAr: undefined,
        },
      };
    });
    setScanResult({ ...scanResult, detectedItems: updated, products: updated });
    setSelectedIndices((prev) => (prev.includes(itemIdx) ? prev : [...prev, itemIdx]));
  };

  const handleRejectExternalCandidates = (itemIdx: number) => {
    if (!scanResult) return;
    const safeDetected = Array.isArray(scanResult.detectedItems) ? scanResult.detectedItems : [];
    const updated = safeDetected.map((it, i) => {
      if (i !== itemIdx) return it;
      const wasWeb = it.externalDiscovery?.provider === 'web_search';
      return {
        ...it,
        detectionSource: 'image_ocr' as const,
        verificationStatus: 'unverified_visual_detection' as const,
        inCatalog: false,
        matchedProductId: undefined,
        matchType: 'recognized_not_in_catalog' as const,
        externalDiscovery: it.externalDiscovery
          ? {
              ...it.externalDiscovery,
              status: 'not_found' as const,
              selectedMatch: undefined,
              candidates: undefined,
              noteEn: wasWeb
                ? 'Suggested web search candidates declined. Keeping visual label only (unverified).'
                : 'Suggested Open Beauty Facts matches declined. Keeping visual label only (unverified).',
              noteAr: wasWeb
                ? 'تم رفض نتائج البحث المقترحة والاحتفاظ بالتعرف البصري فقط (غير مؤكّد).'
                : 'تم رفض الترشيحات المقترحة من Open Beauty Facts والاحتفاظ بالتعرف البصري فقط.',
            }
          : undefined,
      };
    });
    setScanResult({ ...scanResult, detectedItems: updated, products: updated });
  };

  // Explicit confirmation workflow: save only verified user-checked items and mark matched items Owned (deduplicated)
  const handleConfirmSaveSelected = () => {
    if (!scanResult || selectedIndices.length === 0) return;

    const safeDetected = Array.isArray(scanResult.detectedItems) ? scanResult.detectedItems : [];
    const safeCatalog = Array.isArray(products) ? products : [];
    const newlySavedIds: string[] = [];

    selectedIndices.forEach((idx) => {
      const item = safeDetected[idx];
      if (!item) return;
      const targetStatus = itemStatuses[idx] || 'favorite';
      const match = matchDetectedItemToTrustedProduct(item, safeCatalog);
      if (match) {
        if (!addedProductIds.includes(match.id) && !newlySavedIds.includes(match.id)) {
          onAddToLibrary?.(match.id, targetStatus);
          onMarkOwned?.(match.id);
          newlySavedIds.push(match.id);
        }
      } else {
        const cleanName = item.name.trim().slice(0, 120);
        const cleanBrand = !isGenericBrandLabel(item.brand) ? item.brand.trim().slice(0, 80) : 'Custom Shelf';
        const dedupeKey = `${normalizeCatalogMatchString(cleanBrand)}::${normalizeCatalogMatchString(cleanName)}`;
        if (!manualAddedItems.some((m) => m.key === dedupeKey)) {
          const customEntry: ManualShelfItem = {
            key: dedupeKey,
            name: cleanName,
            brand: cleanBrand,
            category: (item.category as Category) || 'Skincare',
            ...(item.activeIngredient ? { activeIngredient: item.activeIngredient } : {}),
            status: targetStatus,
          };
          setManualAddedItems((prev) =>
            prev.some((m) => m.key === dedupeKey) ? prev : [...prev, customEntry]
          );
          onAddManualProduct?.(customEntry);
        }
      }
    });

    if (newlySavedIds.length > 0) {
      setAddedProductIds((prev) => Array.from(new Set([...prev, ...newlySavedIds])));
    }

    setAllDetectedAdded(true);
    setShowConfirmModal(false);

    confetti({
      particleCount: 90,
      spread: 80,
      origin: { y: 0.5 },
      colors: ['#D4AF37', '#F3E5AB', '#10B981'],
    });
  };

  // Reset scanner
  const handleReset = () => {
    stopCamera();
    setCapturedImage(null);
    setScanResult(null);
    setScanError(null);
    setCameraError(null);
    setAddedProductIds([]);
    setAllDetectedAdded(false);
    setSelectedIndices([]);
    setItemStatuses({});
    setShowConfirmModal(false);
    setIsManualModalOpen(false);
    setManualFormError(null);
    setManualFeedback(null);
    setFailedExternalImages({});
  };

  const detectedItems = Array.isArray(scanResult?.detectedItems) ? scanResult.detectedItems : [];
  const routineGaps = Array.isArray(scanResult?.routineGaps) ? scanResult.routineGaps : [];
  const recommendedProductIds = Array.isArray(scanResult?.recommendedProductIds)
    ? scanResult.recommendedProductIds
    : [];

  // Filter recommendations matching trusted catalog
  const recommendedProducts = scanResult
    ? (Array.isArray(products) ? products : []).filter((p) => recommendedProductIds.includes(p.id))
    : [];

  return (
    <div
      className={`rounded-3xl border p-3.5 sm:p-7 transition-all duration-300 relative overflow-hidden ${
        isDark
          ? 'bg-gradient-to-b from-[#101932] via-[#0A1128] to-[#070D1E] border-[#D4AF37]/40 shadow-2xl shadow-black/50'
          : 'bg-gradient-to-b from-white via-[#FAF9F5] to-[#F3F2EA] border-[#E5E5DF] shadow-[0_10px_35px_rgba(10,17,40,0.06)]'
      }`}
    >
      {/* Decorative ambient lighting */}
      <div className="absolute top-0 right-0 w-72 h-72 bg-[#D4AF37]/10 rounded-full blur-3xl pointer-events-none" />

      {/* Header */}
      <div className="flex items-center justify-between gap-2 pb-4 border-b border-slate-700/30 mb-6">
        <div className="flex items-center gap-3 min-w-0">
          <div className="w-10 h-10 rounded-2xl bg-gradient-to-tr from-[#D4AF37] to-[#F3E5AB] text-slate-950 flex items-center justify-center shadow-lg font-bold shrink-0">
            <Camera className="w-5 h-5" />
          </div>
          <div className="min-w-0">
            <h3
              className={`text-lg sm:text-xl font-bold font-serif-brand ${
                isDark ? 'text-[#F5F5F0]' : 'text-[#0A1128]'
              }`}
            >
              {language === 'ar' ? 'ماسح رف المنتجات' : 'Smart Shelf Scanner'}
            </h3>
            <p className={`text-xs font-arabic ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
              {language === 'ar'
                ? 'صوّري منتجاتكِ الحالية للتعرف عليها، فحص تعارض المكونات، ومتابعة النقاش مع خبيرة زوق'
                : 'Capture or upload a shelf photo to identify items, check ingredient conflicts, and continue discussing in Advisor'}
            </p>
          </div>
        </div>

        {onClose && (
          <button
            type="button"
            onClick={handleCloseScanner}
            aria-label={language === 'ar' ? 'إغلاق ماسح الرف' : 'Close shelf scanner'}
            data-testid="shelf-scanner-close-btn"
            className={`p-2 rounded-xl transition-colors cursor-pointer shrink-0 ${
              isDark
                ? 'text-slate-400 hover:text-white hover:bg-slate-800'
                : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <X className="w-5 h-5" />
          </button>
        )}
      </div>

      {/* Hidden file input & canvas */}
      <input
        type="file"
        ref={fileInputRef}
        accept="image/jpeg,image/png,image/webp"
        onChange={handleFileUpload}
        className="hidden"
      />
      <canvas ref={canvasRef} className="hidden" />

      {/* AUTHENTICATION GATE FOR GUESTS / DIRECT ENTRY POINTS */}
      {!effectiveAuthenticated && (
        <div
          className={`p-6 sm:p-8 rounded-2xl border text-center space-y-4 ${
            isDark
              ? 'bg-[#0F172A]/85 border-[#D4AF37]/30 text-slate-200'
              : 'bg-[#FAF9F5] border-[#E5E5DF] text-slate-800'
          }`}
        >
          <div className="w-14 h-14 rounded-2xl bg-[#D4AF37]/15 border border-[#D4AF37]/40 flex items-center justify-center text-[#D4AF37] mx-auto">
            <ShieldAlert className="w-7 h-7" />
          </div>
          <div className="space-y-1.5 max-w-md mx-auto">
            <h4 className="text-base font-bold font-serif-brand font-arabic">
              {language === 'ar'
                ? 'تسجيل الدخول مطلوب لاستخدام ماسح الرف'
                : 'Sign In to Scan Your Shelf'}
            </h4>
            <p className={`text-xs font-arabic ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
              {language === 'ar'
                ? 'سجلي الدخول لحماية خصوصيتكِ وحفظ نتائج تحليل منتجاتكِ قبل تشغيل الكاميرا أو رفع الصور.'
                : 'Sign in first before accessing your camera or uploading a shelf photo for AI analysis.'}
            </p>
          </div>
          {onOpenAuth && (
            <button
              type="button"
              onClick={onOpenAuth}
              className="px-6 py-2.5 rounded-full bg-[#D4AF37] text-slate-950 font-bold text-xs sm:text-sm hover:brightness-105 cursor-pointer font-arabic shadow-md"
            >
              {language === 'ar' ? 'تسجيل الدخول للمتابعة' : 'Sign In to Continue'}
            </button>
          )}
        </div>
      )}

      {/* STEP 1: CAMERA VIEWFINDER & CAPTURE CONTROLS */}
      {effectiveAuthenticated && !capturedImage && !isAnalyzing && (
        <div className="space-y-6">
          {/* Scanning Guidance & Best Practices Banner */}
          <div
            className={`p-3.5 rounded-2xl border text-xs font-arabic ${
              isDark
                ? 'bg-[#0F172A]/80 border-slate-700/80 text-slate-300'
                : 'bg-[#FAF9F5] border-[#E5E5DF] text-slate-700'
            }`}
          >
            <div className="flex items-center gap-2 text-[#8C6D1F] dark:text-[#D4AF37] font-bold mb-1.5 text-xs">
              <Sparkles className="w-4 h-4" />
              <span>{language === 'ar' ? 'إرشادات للحصول على أدق نتيجة مسح:' : 'Tips for Best Scanning Accuracy:'}</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-[11px]">
              <div
                className={`flex items-center gap-2 p-1.5 rounded-lg ${
                  isDark ? 'bg-black/20 text-slate-300' : 'bg-white border border-[#E5E5DF] text-slate-700'
                }`}
              >
                <span className="w-4 h-4 rounded-full bg-[#D4AF37]/20 text-[#8C6D1F] flex items-center justify-center font-bold text-[10px]">
                  1
                </span>
                <span>{language === 'ar' ? 'إضاءة واضحة ومباشرة' : 'Bright, even lighting'}</span>
              </div>
              <div
                className={`flex items-center gap-2 p-1.5 rounded-lg ${
                  isDark ? 'bg-black/20 text-slate-300' : 'bg-white border border-[#E5E5DF] text-slate-700'
                }`}
              >
                <span className="w-4 h-4 rounded-full bg-[#D4AF37]/20 text-[#8C6D1F] flex items-center justify-center font-bold text-[10px]">
                  2
                </span>
                <span>{language === 'ar' ? 'توجيه واجهة العبوات للكاميرا' : 'Front labels facing camera'}</span>
              </div>
              <div
                className={`flex items-center gap-2 p-1.5 rounded-lg ${
                  isDark ? 'bg-black/20 text-slate-300' : 'bg-white border border-[#E5E5DF] text-slate-700'
                }`}
              >
                <span className="w-4 h-4 rounded-full bg-[#D4AF37]/20 text-[#8C6D1F] flex items-center justify-center font-bold text-[10px]">
                  3
                </span>
                <span>{language === 'ar' ? 'مراجعة النتائج قبل الحفظ' : 'Review before saving'}</span>
              </div>
            </div>
          </div>

          {/* Viewfinder Window */}
          <div
            className={`relative w-full max-w-xl mx-auto h-[320px] sm:h-[380px] rounded-3xl overflow-hidden border-2 flex flex-col items-center justify-center p-4 transition-all ${
              cameraActive
                ? 'border-[#D4AF37] bg-black shadow-2xl'
                : isDark
                ? 'border-slate-800 bg-[#070D1E]'
                : 'border-slate-300 bg-slate-50'
            }`}
          >
            {cameraActive ? (
              <>
                <video
                  ref={videoRef}
                  data-testid="shelf-scanner-video"
                  autoPlay
                  playsInline
                  muted
                  onLoadedMetadata={syncVideoReadiness}
                  onLoadedData={syncVideoReadiness}
                  onCanPlay={syncVideoReadiness}
                  className="absolute inset-0 w-full h-full object-cover"
                />

                {/* Reticle Viewfinder Corners in Gold */}
                <div className="absolute inset-6 pointer-events-none">
                  <div className="absolute top-0 left-0 w-8 h-8 border-t-4 border-l-4 border-[#D4AF37] rounded-tl-xl" />
                  <div className="absolute top-0 right-0 w-8 h-8 border-t-4 border-r-4 border-[#D4AF37] rounded-tr-xl" />
                  <div className="absolute bottom-0 left-0 w-8 h-8 border-b-4 border-l-4 border-[#D4AF37] rounded-bl-xl" />
                  <div className="absolute bottom-0 right-0 w-8 h-8 border-b-4 border-r-4 border-[#D4AF37] rounded-br-xl" />

                  {/* Pulsing Center Guide */}
                  <div className="absolute inset-0 flex items-center justify-center">
                    <div className="w-48 max-w-[75%] h-32 border border-[#D4AF37]/50 rounded-2xl flex items-center justify-center text-center p-2 bg-[#D4AF37]/5 backdrop-blur-[0.5px]">
                      <span className="text-xs text-[#D4AF37] font-bold font-arabic drop-shadow-md">
                        {isVideoReady
                          ? language === 'ar'
                            ? 'ضعي عبوات المستحضرات داخل الإطار'
                            : 'Align bottles inside frame'
                          : language === 'ar'
                          ? 'جارٍ تهيئة بث الكاميرا...'
                          : 'Initializing camera feed...'}
                      </span>
                    </div>
                  </div>

                  {/* Laser Scan Sweep Animation */}
                  <div className="absolute left-0 right-0 h-0.5 bg-gradient-to-r from-transparent via-[#D4AF37] to-transparent animate-pulse top-1/2 -translate-y-1/2 shadow-[0_0_15px_#D4AF37]" />
                </div>

                {/* Floating Snap Button */}
                <div className="absolute bottom-4 start-0 end-0 flex flex-wrap items-center justify-center gap-2 sm:gap-3 px-2 z-20">
                  <button
                    type="button"
                    data-testid="shelf-scanner-snap-btn"
                    onClick={capturePhoto}
                    disabled={!isVideoReady}
                    className={`flex items-center gap-2 px-6 py-3 rounded-full bg-gradient-to-r from-[#D4AF37] to-[#F3E5AB] text-slate-950 font-bold text-xs sm:text-sm shadow-2xl transition-all font-arabic ${
                      isVideoReady
                        ? 'hover:scale-105 active:scale-95 cursor-pointer'
                        : 'opacity-60 cursor-not-allowed'
                    }`}
                  >
                    <Zap className="w-4 h-4 fill-slate-950" />
                    <span>
                      {isVideoReady
                        ? language === 'ar'
                          ? 'التقاط وتحليل الرف فوراً'
                          : 'Snap & Analyze Shelf'
                        : language === 'ar'
                        ? 'جارٍ تجهيز الكاميرا...'
                        : 'Preparing Camera...'}
                    </span>
                  </button>
                  <button
                    type="button"
                    data-testid="shelf-scanner-stop-camera-btn"
                    onClick={stopCamera}
                    className="p-3 rounded-full bg-slate-900/80 border border-slate-700 text-slate-300 hover:text-white cursor-pointer"
                    title="Stop Camera"
                    aria-label={language === 'ar' ? 'إيقاف الكاميرا' : 'Stop Camera'}
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>
              </>
            ) : (
              <div className="text-center max-w-sm space-y-3 p-4">
                <div className="w-16 h-16 rounded-3xl bg-[#D4AF37]/15 border border-[#D4AF37]/40 flex items-center justify-center text-[#D4AF37] mx-auto">
                  <Camera className="w-8 h-8" />
                </div>
                <h4
                  className={`text-base font-bold font-serif-brand ${
                    isDark ? 'text-white' : 'text-[#0A1128]'
                  }`}
                >
                  {language === 'ar' ? 'افحصي روتينكِ بضغطة زر' : 'Scan Your Real-World Skincare Shelf'}
                </h4>
                <p className={`text-xs font-arabic ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                  {language === 'ar'
                    ? 'الذكاء الاصطناعي في زوق يتعرف على عبواتكِ الحالية، ويحلل توازن الأحماض، ويقترح مستحضرات مناسبة لإكمال روتينكِ.'
                    : 'Our vision AI identifies existing bottles on your vanity, balances your actives, and suggests catalog products to complete your routine.'}
                </p>

                {cameraError && (
                  <p
                    data-testid="shelf-scanner-camera-error"
                    role="alert"
                    className="text-xs text-rose-400 bg-rose-500/10 border border-rose-500/30 p-2.5 rounded-xl font-arabic"
                  >
                    {cameraError}
                  </p>
                )}
              </div>
            )}
          </div>

          {/* Action Trigger Buttons */}
          {!cameraActive && (
            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                data-testid="shelf-scanner-open-camera-btn"
                onClick={startCamera}
                disabled={isStartingCamera}
                className={`flex items-center gap-2 px-6 py-3 rounded-full bg-gradient-to-r from-[#D4AF37] to-[#C79448] text-slate-950 font-bold text-xs sm:text-sm shadow-xl shadow-[#D4AF37]/20 transition-all font-arabic ${
                  isStartingCamera
                    ? 'opacity-70 cursor-wait'
                    : 'hover:brightness-105 active:scale-95 cursor-pointer'
                }`}
              >
                <Camera className="w-4 h-4" />
                <span>
                  {isStartingCamera
                    ? language === 'ar'
                      ? 'جارٍ تشغيل الكاميرا...'
                      : 'Starting Camera...'
                    : language === 'ar'
                    ? 'تشغيل الكاميرا المباشرة'
                    : 'Open Live Camera'}
                </span>
              </button>

              <button
                type="button"
                data-testid="shelf-scanner-upload-btn"
                onClick={() => fileInputRef.current?.click()}
                className={`flex items-center gap-2 px-5 py-3 rounded-full border text-xs sm:text-sm font-semibold transition-all cursor-pointer font-arabic ${
                  isDark
                    ? 'bg-[#1C2541] border-slate-700 text-slate-200 hover:border-[#D4AF37]'
                    : 'bg-white border-[#E5E5DF] text-slate-800 hover:border-[#D4AF37] shadow-sm'
                }`}
              >
                <Upload className="w-4 h-4 text-[#8C6D1F] dark:text-[#D4AF37]" />
                <span>{language === 'ar' ? 'رفع صورة من الجهاز' : 'Upload Shelf Photo'}</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* STEP 2: ANALYZING STATE ANIMATION */}
      {isAnalyzing && (
        <div className="py-12 flex flex-col items-center justify-center text-center space-y-4 animate-in fade-in duration-200">
          <div className="relative w-24 h-24">
            <div className="w-24 h-24 border-4 border-[#D4AF37]/30 border-t-[#D4AF37] rounded-full animate-spin" />
            <div className="absolute inset-0 flex items-center justify-center">
              <Sparkles className="w-8 h-8 text-[#D4AF37] animate-pulse" />
            </div>
          </div>

          <div>
            <h4 className={`text-base font-bold font-serif-brand mb-1 ${isDark ? 'text-white' : 'text-[#0A1128]'}`}>
              {language === 'ar' ? 'جارٍ تحليل رف مستحضراتكِ...' : 'Analyzing Your Bathroom Shelf with AI...'}
            </h4>
            <p className="text-xs text-[#D4AF37] font-mono animate-pulse">{analysisStep}</p>
          </div>

          {capturedImage && (
            <div className="w-32 h-20 rounded-xl overflow-hidden border border-[#D4AF37]/40 opacity-70 mt-2 shadow-lg">
              <img src={capturedImage} alt="Shelf being scanned" className="w-full h-full object-cover" />
            </div>
          )}
        </div>
      )}

      {/* STEP 2B: HONEST UNAVAILABLE / ERROR STATE */}
      {scanError && !isAnalyzing && (
        <div
          data-testid="shelf-scanner-scan-error"
          role="alert"
          className={`p-6 rounded-2xl border text-center space-y-4 animate-in fade-in duration-200 ${
            isDark ? 'bg-rose-950/20 border-rose-500/40 text-rose-200' : 'bg-rose-50 border-rose-200 text-rose-900'
          }`}
        >
          <AlertCircle className="w-10 h-10 text-rose-500 mx-auto" />
          <div className="space-y-1.5 max-w-md mx-auto">
            <h4 className="text-base font-bold font-arabic">
              {language === 'ar' ? 'تعذر تحليل الصورة حالياً' : 'Shelf Vision Analysis Unavailable'}
            </h4>
            <p className="text-xs leading-relaxed font-arabic opacity-90">{scanError}</p>
          </div>
          <div className="flex items-center justify-center gap-3">
            <button
              type="button"
              onClick={handleReset}
              className="px-5 py-2.5 rounded-xl bg-[#D4AF37] text-slate-950 font-bold text-xs cursor-pointer hover:brightness-105 font-arabic flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{language === 'ar' ? 'العودة والمحاولة لاحقاً' : 'Try Another Photo'}</span>
            </button>
          </div>
        </div>
      )}

      {/* STEP 3A: NO_MATCHES OUTCOME (SUCCESSFUL ANALYSIS, NO RECOGNIZABLE PRODUCTS) */}
      {scanResult && !isAnalyzing && scanResult.analysisStatus === 'NO_MATCHES' && (
        <div
          data-testid="shelf-scanner-no-matches"
          className={`p-5 sm:p-6 rounded-2xl border space-y-5 animate-in fade-in duration-300 ${
            isDark
              ? 'bg-[#0A1128] border-[#D4AF37]/35 text-[#F5F5F0]'
              : 'bg-white border-[#E5E5DF] text-[#0A1128] shadow-sm'
          }`}
        >
          <div className="flex flex-col sm:flex-row items-center gap-4 text-center sm:text-start">
            {capturedImage && (
              <img
                src={capturedImage}
                alt="Scanned shelf"
                className="w-24 h-24 rounded-2xl object-cover border border-[#D4AF37]/40 shrink-0 shadow-md"
              />
            )}
            <div className="space-y-2 flex-1 min-w-0">
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                <span className="px-2.5 py-0.5 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-300 border border-amber-500/40 text-[11px] font-bold flex items-center gap-1 font-arabic">
                  <HelpCircle className="w-3.5 h-3.5" />
                  <span>{language === 'ar' ? 'نتيجة الفحص' : 'Scan Complete · No Match'}</span>
                </span>
              </div>
              <h4 className="text-base sm:text-lg font-bold font-arabic">
                {language === 'ar'
                  ? 'لم نتمكن من التعرّف على منتجات معروفة في الصورة.'
                  : "We couldn't identify known products in this photo."}
              </h4>
              <p className={`text-xs sm:text-sm leading-relaxed font-arabic ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                {language === 'ar'
                  ? 'قد يكون المنتج جديدًا أو غير موجود في مكتبتنا بعد. يمكنكِ إضافته يدويًا أو تجربة صورة أوضح.'
                  : 'The product may be new or not in our library yet. You can add it manually or try a clearer photo.'}
              </p>
              {scanResult.unidentifiedNotes && scanResult.unidentifiedNotes.length > 0 && (
                <p className={`text-[11px] font-arabic ${isDark ? 'text-slate-400' : 'text-slate-500'}`}>
                  {scanResult.unidentifiedNotes.join(' · ')}
                </p>
              )}
            </div>
          </div>

          {manualFeedback && (
            <div
              data-testid="shelf-scanner-manual-feedback"
              className={`p-3 rounded-xl border text-xs font-arabic flex items-center gap-2 ${
                isDark
                  ? 'bg-emerald-950/30 border-emerald-500/40 text-emerald-200'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-900'
              }`}
            >
              <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
              <span>{manualFeedback}</span>
            </div>
          )}

          {manualAddedItems.length > 0 && (
            <div
              data-testid="shelf-scanner-manual-saved-list"
              className="space-y-2"
            >
              <h5 className={`text-xs font-bold font-arabic ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                {language === 'ar' ? 'المنتجات المضافة يدوياً:' : 'Manually Added Products:'}
              </h5>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {manualAddedItems.map((item) => (
                  <div
                    key={item.key}
                    className={`p-3 rounded-xl border flex items-center justify-between gap-2 text-xs ${
                      isDark
                        ? 'bg-[#0E1736] border-[#D4AF37]/40 text-white'
                        : 'bg-amber-50/50 border-[#D4AF37]/50 text-[#0A1128]'
                    }`}
                  >
                    <div className="min-w-0">
                      <span className="text-[10px] font-bold uppercase text-[#8C6D1F] dark:text-[#D4AF37] block truncate">
                        {item.brand}
                      </span>
                      <p className="font-bold truncate">{item.name}</p>
                      <p className={`text-[10px] ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                        {item.category}
                        {item.activeIngredient ? ` · ${item.activeIngredient}` : ''}
                      </p>
                    </div>
                    <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border border-emerald-500/30 text-[10px] font-bold shrink-0 font-arabic">
                      {language === 'ar' ? 'مضاف' : 'Saved'}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {isManualModalOpen && (
            <form
              data-testid="shelf-scanner-manual-form"
              onSubmit={handleSubmitManualProduct}
              className={`p-4 rounded-2xl border space-y-3 font-arabic ${
                isDark ? 'bg-[#0E1736] border-[#D4AF37]/40' : 'bg-[#FAF9F5] border-[#D4AF37]/40'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <h5 className="text-sm font-bold">
                  {language === 'ar' ? 'إضافة منتج يدوياً إلى رفكِ' : 'Add Product Manually to Your Shelf'}
                </h5>
                <button
                  type="button"
                  onClick={() => setIsManualModalOpen(false)}
                  aria-label={language === 'ar' ? 'إغلاق النموذج' : 'Close manual form'}
                  className="p-1 rounded-lg text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  data-testid="manual-product-name-input"
                  value={manualName}
                  onChange={(e) => setManualName(e.target.value)}
                  placeholder={language === 'ar' ? 'اسم المنتج *' : 'Product name *'}
                  className={`px-3 py-2 rounded-xl border text-xs ${
                    isDark ? 'bg-[#0A1128] border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
                  }`}
                />
                <input
                  type="text"
                  data-testid="manual-product-brand-input"
                  value={manualBrand}
                  onChange={(e) => setManualBrand(e.target.value)}
                  placeholder={language === 'ar' ? 'اسم الماركة' : 'Brand name'}
                  className={`px-3 py-2 rounded-xl border text-xs ${
                    isDark ? 'bg-[#0A1128] border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
                  }`}
                />
                <select
                  data-testid="manual-product-category-select"
                  value={manualCategory}
                  onChange={(e) => setManualCategory(e.target.value as Category)}
                  className={`px-3 py-2 rounded-xl border text-xs ${
                    isDark ? 'bg-[#0A1128] border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
                  }`}
                >
                  <option value="Skincare">{language === 'ar' ? 'العناية بالبشرة (Skincare)' : 'Skincare'}</option>
                  <option value="Haircare">{language === 'ar' ? 'العناية بالشعر (Haircare)' : 'Haircare'}</option>
                  <option value="Bodycare">{language === 'ar' ? 'العناية بالجسم (Bodycare)' : 'Bodycare'}</option>
                  <option value="Makeup">{language === 'ar' ? 'المكياج (Makeup)' : 'Makeup'}</option>
                  <option value="Fragrance">{language === 'ar' ? 'العطور (Fragrance)' : 'Fragrance'}</option>
                </select>
                <input
                  type="text"
                  data-testid="manual-product-ingredient-input"
                  value={manualActiveIngredient}
                  onChange={(e) => setManualActiveIngredient(e.target.value)}
                  placeholder={language === 'ar' ? 'المكون الأساسي (اختياري)' : 'Key ingredient (optional)'}
                  className={`px-3 py-2 rounded-xl border text-xs ${
                    isDark ? 'bg-[#0A1128] border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
                  }`}
                />
              </div>
              {manualFormError && (
                <p className="text-xs text-rose-500 font-arabic">{manualFormError}</p>
              )}
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsManualModalOpen(false)}
                  className={`px-3.5 py-2 rounded-xl border text-xs font-semibold cursor-pointer ${
                    isDark ? 'border-slate-700 text-slate-300' : 'border-slate-300 text-slate-700'
                  }`}
                >
                  {language === 'ar' ? 'إلغاء' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  data-testid="manual-product-submit-btn"
                  className="px-4 py-2 rounded-xl bg-[#D4AF37] text-slate-950 font-bold text-xs cursor-pointer hover:brightness-105"
                >
                  {language === 'ar' ? 'حفظ المنتج' : 'Save Product'}
                </button>
              </div>
            </form>
          )}

          <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2.5 pt-1">
            <button
              type="button"
              data-testid="shelf-scanner-manual-add-btn"
              onClick={() => handleOpenManualAdd()}
              className="px-4 py-2.5 rounded-xl bg-[#D4AF37] text-slate-950 font-bold text-xs cursor-pointer hover:brightness-105 font-arabic flex items-center gap-1.5"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>{language === 'ar' ? 'إضافة المنتج يدوياً' : 'Add Product Manually'}</span>
            </button>

            <button
              type="button"
              data-testid="shelf-scanner-retry-btn"
              onClick={handleRetryScan}
              disabled={isAnalyzing}
              className={`px-4 py-2.5 rounded-xl border text-xs font-semibold cursor-pointer font-arabic flex items-center gap-1.5 transition-colors ${
                isDark
                  ? 'bg-[#1C2541] border-slate-700 text-slate-200 hover:border-[#D4AF37]'
                  : 'bg-slate-100 border-slate-300 text-slate-800 hover:border-[#D4AF37]'
              }`}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{language === 'ar' ? 'إعادة الفحص' : 'Retry Scanning'}</span>
            </button>

            <button
              type="button"
              data-testid="shelf-scanner-return-btn"
              onClick={handleReset}
              className={`px-4 py-2.5 rounded-xl border text-xs font-semibold cursor-pointer font-arabic flex items-center gap-1.5 transition-colors ${
                isDark
                  ? 'border-slate-700 text-slate-400 hover:text-white'
                  : 'border-slate-300 text-slate-600 hover:text-slate-900'
              }`}
            >
              <Camera className="w-3.5 h-3.5" />
              <span>{language === 'ar' ? 'العودة للماسح' : 'Return to Scanner'}</span>
            </button>
          </div>
        </div>
      )}

      {/* STEP 3B: MATCHES_FOUND / PARTIAL_MATCHES RESULTS & SUGGESTED LIBRARY ADDITIONS */}
      {scanResult && !isAnalyzing && scanResult.analysisStatus !== 'NO_MATCHES' && (
        <div className="space-y-6 animate-in fade-in duration-300">
          {/* Top Banner with Image Thumbnail & Diagnosis Summary */}
          <div
            className={`p-4 sm:p-5 rounded-2xl border flex flex-col sm:flex-row items-center gap-4 ${
              isDark ? 'bg-[#0A1128] border-[#D4AF37]/30' : 'bg-white border-[#E5E5DF] shadow-sm'
            }`}
          >
            {capturedImage && (
              <img
                src={capturedImage}
                alt="Scanned shelf"
                className="w-24 h-24 sm:w-28 sm:h-28 rounded-2xl object-cover border border-[#D4AF37]/40 shrink-0 shadow-md"
              />
            )}
            <div className="space-y-1.5 text-center sm:text-start flex-1 min-w-0">
              <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2">
                <span className="px-2.5 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 border border-emerald-500/40 text-[11px] font-bold flex items-center gap-1 font-arabic">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{language === 'ar' ? 'اكتمل الفحص بنجاح' : 'Scan Analysis Complete'}</span>
                </span>
                <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                  {detectedItems.length} {language === 'ar' ? 'مستحضر مرصود' : 'items detected'}
                </span>
              </div>
              <p className={`text-xs sm:text-sm font-medium leading-relaxed font-arabic ${isDark ? 'text-slate-200' : 'text-slate-700'}`}>
                {scanResult.diagnosisSummary || ''}
              </p>
            </div>
            <div className="flex flex-col gap-2 shrink-0">
              {onContinueInAdvisor && (
                <button
                  type="button"
                  onClick={() => onContinueInAdvisor(scanResult)}
                  className="px-3.5 py-2 rounded-xl bg-[#D4AF37] text-slate-950 font-bold text-xs flex items-center justify-center gap-1.5 hover:brightness-105 transition-all cursor-pointer font-arabic"
                >
                  <ArrowRight className={`w-3.5 h-3.5 ${language === 'ar' ? 'rotate-180' : ''}`} />
                  <span>{language === 'ar' ? 'متابعة النقاش مع الخبيرة' : 'Discuss in Advisor'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={handleReset}
                className={`px-3 py-2 rounded-xl border text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors cursor-pointer ${
                  isDark
                    ? 'bg-[#1C2541] border-slate-700 text-slate-300 hover:text-white'
                    : 'bg-slate-100 border-slate-300 text-slate-700 hover:text-black'
                }`}
                title="Rescan another shelf"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>{language === 'ar' ? 'إعادة الفحص' : 'Rescan'}</span>
              </button>
            </div>
          </div>

          {/* PARTIAL_MATCHES Notice Banner */}
          {scanResult.analysisStatus === 'PARTIAL_MATCHES' && (
            <div
              data-testid="shelf-scanner-partial-notice"
              className={`p-3.5 rounded-2xl border flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs ${
                isDark
                  ? 'bg-amber-500/10 border-amber-500/40 text-amber-100'
                  : 'bg-amber-50 border-amber-300 text-amber-950'
              }`}
            >
              <div className="flex items-start gap-2.5">
                <HelpCircle className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
                <div className="space-y-0.5 font-arabic">
                  <p className="font-bold">
                    {language === 'ar'
                      ? `تم التعرّف على المنتجات الواضحة، بينما تعذّر تحديد ${scanResult.unidentifiedCount} ${
                          scanResult.unidentifiedCount === 1 ? 'عبوة أخرى' : 'عبوات أخرى'
                        } بوضوح.`
                      : `Some products were identified, while ${scanResult.unidentifiedCount} other visible item(s) could not be reliably recognized.`}
                  </p>
                  {scanResult.unidentifiedNotes && scanResult.unidentifiedNotes.length > 0 && (
                    <p className="text-[11px] opacity-85">{scanResult.unidentifiedNotes.join(' · ')}</p>
                  )}
                </div>
              </div>
              <button
                type="button"
                data-testid="shelf-scanner-manual-add-btn"
                onClick={() => handleOpenManualAdd()}
                className="px-3.5 py-2 rounded-xl bg-[#D4AF37] text-slate-950 font-bold text-xs cursor-pointer hover:brightness-105 font-arabic flex items-center gap-1.5 shrink-0"
              >
                <Plus className="w-3.5 h-3.5" />
                <span>{language === 'ar' ? 'إضافة منتج غير معروف يدوياً' : 'Add Unknown Item Manually'}</span>
              </button>
            </div>
          )}

          {/* Uncertainty Disclaimer Banner */}
          <div
            className={`p-3 rounded-2xl border flex items-start gap-2.5 text-xs ${
              isDark ? 'bg-amber-500/10 border-amber-500/30 text-amber-200/90' : 'bg-amber-50 border-amber-200 text-amber-900'
            }`}
          >
            <Info className="w-4 h-4 text-amber-500 shrink-0 mt-0.5" />
            <p className="font-arabic leading-relaxed text-[11px]">
              {language === 'ar'
                ? 'تنبيه: التعرف البصري بالذكاء الاصطناعي أداة مساعدة وقد لا يقرأ كل عبوة بدقة 100%. يمكنكِ تعديل الاسم أو إزالة أي عنصر غير مطابق قبل الحفظ.'
                : 'Notice: AI visual recognition is an assistive tool and may not identify every bottle with 100% precision. You can edit any name or discard items below before confirming to save.'}
            </p>
          </div>

          {manualFeedback && (
            <div
              data-testid="shelf-scanner-manual-feedback"
              className={`p-3 rounded-xl border text-xs font-arabic flex items-center gap-2 ${
                isDark
                  ? 'bg-emerald-950/30 border-emerald-500/40 text-emerald-200'
                  : 'bg-emerald-50 border-emerald-200 text-emerald-900'
              }`}
            >
              <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0" />
              <span>{manualFeedback}</span>
            </div>
          )}

          {isManualModalOpen && (
            <form
              data-testid="shelf-scanner-manual-form"
              onSubmit={handleSubmitManualProduct}
              className={`p-4 rounded-2xl border space-y-3 font-arabic ${
                isDark ? 'bg-[#0E1736] border-[#D4AF37]/40' : 'bg-[#FAF9F5] border-[#D4AF37]/40'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <h5 className="text-sm font-bold">
                  {language === 'ar' ? 'إضافة منتج يدوياً إلى رفكِ' : 'Add Product Manually to Your Shelf'}
                </h5>
                <button
                  type="button"
                  onClick={() => setIsManualModalOpen(false)}
                  aria-label={language === 'ar' ? 'إغلاق النموذج' : 'Close manual form'}
                  className="p-1 rounded-lg text-slate-400 hover:text-white cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <input
                  type="text"
                  data-testid="manual-product-name-input"
                  value={manualName}
                  onChange={(e) => setManualName(e.target.value)}
                  placeholder={language === 'ar' ? 'اسم المنتج *' : 'Product name *'}
                  className={`px-3 py-2 rounded-xl border text-xs ${
                    isDark ? 'bg-[#0A1128] border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
                  }`}
                />
                <input
                  type="text"
                  data-testid="manual-product-brand-input"
                  value={manualBrand}
                  onChange={(e) => setManualBrand(e.target.value)}
                  placeholder={language === 'ar' ? 'اسم الماركة' : 'Brand name'}
                  className={`px-3 py-2 rounded-xl border text-xs ${
                    isDark ? 'bg-[#0A1128] border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
                  }`}
                />
                <select
                  data-testid="manual-product-category-select"
                  value={manualCategory}
                  onChange={(e) => setManualCategory(e.target.value as Category)}
                  className={`px-3 py-2 rounded-xl border text-xs ${
                    isDark ? 'bg-[#0A1128] border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
                  }`}
                >
                  <option value="Skincare">{language === 'ar' ? 'العناية بالبشرة (Skincare)' : 'Skincare'}</option>
                  <option value="Haircare">{language === 'ar' ? 'العناية بالشعر (Haircare)' : 'Haircare'}</option>
                  <option value="Bodycare">{language === 'ar' ? 'العناية بالجسم (Bodycare)' : 'Bodycare'}</option>
                  <option value="Makeup">{language === 'ar' ? 'المكياج (Makeup)' : 'Makeup'}</option>
                  <option value="Fragrance">{language === 'ar' ? 'العطور (Fragrance)' : 'Fragrance'}</option>
                </select>
                <input
                  type="text"
                  data-testid="manual-product-ingredient-input"
                  value={manualActiveIngredient}
                  onChange={(e) => setManualActiveIngredient(e.target.value)}
                  placeholder={language === 'ar' ? 'المكون الأساسي (اختياري)' : 'Key ingredient (optional)'}
                  className={`px-3 py-2 rounded-xl border text-xs ${
                    isDark ? 'bg-[#0A1128] border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
                  }`}
                />
              </div>
              {manualFormError && (
                <p className="text-xs text-rose-500 font-arabic">{manualFormError}</p>
              )}
              <div className="flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setIsManualModalOpen(false)}
                  className={`px-3.5 py-2 rounded-xl border text-xs font-semibold cursor-pointer ${
                    isDark ? 'border-slate-700 text-slate-300' : 'border-slate-300 text-slate-700'
                  }`}
                >
                  {language === 'ar' ? 'إلغاء' : 'Cancel'}
                </button>
                <button
                  type="submit"
                  data-testid="manual-product-submit-btn"
                  className="px-4 py-2 rounded-xl bg-[#D4AF37] text-slate-950 font-bold text-xs cursor-pointer hover:brightness-105"
                >
                  {language === 'ar' ? 'حفظ المنتج' : 'Save Product'}
                </button>
              </div>
            </form>
          )}

          {/* SECTION A: DETECTED OWNED PRODUCTS ON SHELF WITH MANUAL REVIEW */}
          <div>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-3">
              <div>
                <h4
                  className={`text-sm font-bold font-serif-brand flex items-center gap-2 ${
                    isDark ? 'text-white' : 'text-[#0A1128]'
                  }`}
                >
                  <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                  <span>{language === 'ar' ? 'مراجعة وتأكيد المستحضرات المرصودة' : 'Review & Confirm Detected Products'}</span>
                </h4>
                <p className="text-[11px] text-slate-400 font-arabic">
                  {language === 'ar'
                    ? `حددي المستحضرات الصحيحة واختاري تصنيف الرف (${selectedIndices.length} محددة)`
                    : `Check accurate items and pick your shelf tier (${selectedIndices.length} selected)`}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => handleOpenManualAdd()}
                  className={`text-[11px] font-medium px-2.5 py-1 rounded-lg border transition-all cursor-pointer font-arabic flex items-center gap-1 ${
                    isDark ? 'border-slate-700 text-slate-300 hover:border-[#D4AF37]' : 'border-slate-300 text-slate-700'
                  }`}
                >
                  <Plus className="w-3 h-3" />
                  <span>{language === 'ar' ? 'إضافة يدوية' : 'Add Manually'}</span>
                </button>

                <button
                  onClick={() => {
                    if (selectedIndices.length === detectedItems.length) {
                      setSelectedIndices([]);
                    } else {
                      setSelectedIndices(detectedItems.map((_, i) => i));
                    }
                  }}
                  className={`text-[11px] font-medium px-2.5 py-1 rounded-lg border transition-all cursor-pointer font-arabic ${
                    isDark ? 'border-slate-700 text-slate-300 hover:text-white' : 'border-slate-300 text-slate-700'
                  }`}
                >
                  {selectedIndices.length === detectedItems.length
                    ? language === 'ar' ? 'إلغاء تحديد الكل' : 'Deselect All'
                    : language === 'ar' ? 'تحديد الكل' : 'Select All'}
                </button>

                <button
                  onClick={() => setShowConfirmModal(true)}
                  disabled={allDetectedAdded || selectedIndices.length === 0}
                  className={`text-xs font-bold px-3.5 py-1.5 rounded-xl transition-all font-arabic cursor-pointer flex items-center gap-1.5 ${
                    allDetectedAdded
                      ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 cursor-default'
                      : selectedIndices.length === 0
                      ? 'bg-slate-800 text-slate-500 border border-slate-700 cursor-not-allowed'
                      : 'bg-gradient-to-r from-[#D4AF37] to-[#F3E5AB] text-slate-950 shadow-md hover:brightness-105 active:scale-95'
                  }`}
                >
                  <Check className="w-3.5 h-3.5" />
                  <span>
                    {allDetectedAdded
                      ? language === 'ar'
                        ? '✓ تم الحفظ بالمكتبة'
                        : '✓ Saved to Library'
                      : language === 'ar'
                      ? `تأكيد وحفظ المحدد (${selectedIndices.length})`
                      : `Confirm & Save (${selectedIndices.length})`}
                  </span>
                </button>
              </div>
            </div>

            {detectedItems.length === 0 ? (
              <div className="p-4 rounded-xl border border-slate-800 text-center text-xs text-slate-400 font-arabic">
                {language === 'ar' ? 'لم يتم العثور على مستحضرات أو قمتِ بحذف جميع العناصر.' : 'No items remaining. All items discarded.'}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {detectedItems.map((item, idx) => {
                  const isChecked = selectedIndices.includes(idx);
                  const currentStatus = itemStatuses[idx] || 'favorite';
                  const isEditing = editingIdx === idx;
                  const catalogMatched = matchDetectedItemToTrustedProduct(item, products);
                  const isWebProvider = item.externalDiscovery?.provider === 'web_search';
                  const isExternalMatch =
                    !catalogMatched &&
                    item.matchType === 'external_match' &&
                    Boolean(item.externalDiscovery?.selectedMatch);
                  const isExternalCandidate =
                    !catalogMatched &&
                    item.matchType === 'external_candidate' &&
                    Boolean(item.externalDiscovery?.candidates && item.externalDiscovery.candidates.length > 0);
                  const extMatch = isExternalMatch ? item.externalDiscovery!.selectedMatch! : null;
                  const extCandidates = isExternalCandidate ? item.externalDiscovery!.candidates! : [];

                  const extImgUrl =
                    extMatch?.imageUrl && extMatch.source === 'open_beauty_facts'
                      ? sanitizeClientExternalObfUrl(extMatch.imageUrl)
                      : null;
                  const extImgKey = extImgUrl ? `match-${idx}-${extImgUrl}` : '';
                  const showExtImg = Boolean(extImgUrl && extImgKey && !failedExternalImages[extImgKey]);
                  const catalogImgUrl = catalogMatched ? sanitizeImageUrl(catalogMatched.imageUrl) : '';

                  return (
                    <div
                      key={`detected-${idx}`}
                      data-testid={`shelf-detected-card-${idx}`}
                      className={`p-3.5 rounded-2xl border transition-all flex flex-col justify-between gap-2.5 ${
                        isExternalCandidate && extCandidates.length > 1 ? 'sm:col-span-2 lg:col-span-2' : ''
                      } ${
                        isChecked
                          ? isDark
                            ? 'bg-[#0E1736] border-[#D4AF37]/50 shadow-md'
                            : 'bg-amber-50/50 border-[#D4AF37] shadow-sm'
                          : isDark
                          ? 'bg-[#070D1E]/80 border-slate-800 opacity-60'
                          : 'bg-slate-50 border-slate-200 opacity-60'
                      }`}
                    >
                      {isEditing ? (
                        <div className="space-y-1.5">
                          <input
                            type="text"
                            value={editDraft.brand}
                            onChange={(e) => setEditDraft((prev) => ({ ...prev, brand: e.target.value }))}
                            placeholder={language === 'ar' ? 'الماركة' : 'Brand'}
                            className={`w-full px-2 py-1 rounded-lg border text-[11px] font-arabic ${
                              isDark ? 'bg-[#0A1128] border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
                            }`}
                          />
                          <input
                            type="text"
                            value={editDraft.name}
                            onChange={(e) => setEditDraft((prev) => ({ ...prev, name: e.target.value }))}
                            placeholder={language === 'ar' ? 'اسم المنتج' : 'Product name'}
                            className={`w-full px-2 py-1 rounded-lg border text-[11px] font-arabic ${
                              isDark ? 'bg-[#0A1128] border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
                            }`}
                          />
                          <input
                            type="text"
                            value={editDraft.activeIngredient}
                            onChange={(e) => setEditDraft((prev) => ({ ...prev, activeIngredient: e.target.value }))}
                            placeholder={language === 'ar' ? 'المكون الأساسي' : 'Key ingredient'}
                            className={`w-full px-2 py-1 rounded-lg border text-[11px] font-arabic ${
                              isDark ? 'bg-[#0A1128] border-slate-700 text-white' : 'bg-white border-slate-300 text-slate-900'
                            }`}
                          />
                          <div className="flex items-center justify-end gap-1.5 pt-1">
                            <button
                              type="button"
                              onClick={() => setEditingIdx(null)}
                              className={`px-2 py-1 rounded-lg text-[10px] font-semibold cursor-pointer ${
                                isDark ? 'text-slate-400 hover:text-white' : 'text-slate-600 hover:text-slate-900'
                              }`}
                            >
                              {language === 'ar' ? 'إلغاء' : 'Cancel'}
                            </button>
                            <button
                              type="button"
                              onClick={() => handleSaveEditItem(idx)}
                              className="px-2.5 py-1 rounded-lg bg-[#D4AF37] text-slate-950 text-[10px] font-bold cursor-pointer"
                            >
                              {language === 'ar' ? 'حفظ' : 'Save'}
                            </button>
                          </div>
                        </div>
                      ) : (
                        <div className="space-y-2.5">
                          <div className="flex items-start justify-between gap-2">
                            <div className="flex items-start gap-2.5 min-w-0">
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={() => handleToggleSelectItem(idx)}
                                className="mt-1 w-4 h-4 rounded text-[#D4AF37] accent-[#D4AF37] cursor-pointer shrink-0"
                                aria-label={`Select ${item.name}`}
                              />

                              {catalogMatched && catalogImgUrl ? (
                                <img
                                  src={catalogImgUrl}
                                  alt={catalogMatched.name}
                                  className="w-11 h-11 rounded-xl object-cover border border-emerald-500/30 shrink-0"
                                />
                              ) : isExternalMatch && showExtImg ? (
                                <img
                                  src={extImgUrl!}
                                  alt={extMatch?.productName || item.name}
                                  referrerPolicy="no-referrer"
                                  loading="lazy"
                                  onError={() =>
                                    setFailedExternalImages((prev) => ({ ...prev, [extImgKey]: true }))
                                  }
                                  className="w-11 h-11 rounded-xl object-cover border border-sky-400/40 shrink-0 bg-white/80"
                                />
                              ) : isExternalMatch ? (
                                <div
                                  data-testid="external-image-placeholder"
                                  className={`w-11 h-11 rounded-xl border flex items-center justify-center shrink-0 ${
                                    isDark
                                      ? 'bg-slate-900/70 border-sky-500/30 text-sky-300'
                                      : 'bg-sky-50 border-sky-200 text-sky-700'
                                  }`}
                                >
                                  {isWebProvider ? <Globe className="w-5 h-5" /> : <Package className="w-5 h-5" />}
                                </div>
                              ) : null}

                              <div className="min-w-0">
                                <span className="text-[10px] font-bold text-[#8C6D1F] dark:text-[#D4AF37] uppercase tracking-wider block truncate">
                                  {(extMatch && extMatch.brand) || item.brand}
                                </span>
                                <h5 className={`text-xs font-bold truncate ${isDark ? 'text-white' : 'text-[#0A1128]'}`}>
                                  {language === 'ar' && extMatch?.productNameAr
                                    ? extMatch.productNameAr
                                    : extMatch?.productName || item.name}
                                </h5>
                                <p className={`text-[10px] truncate ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                                  {item.category}
                                  {extMatch?.quantity || item.size ? ` · ${extMatch?.quantity || item.size}` : ''}
                                  {item.activeIngredient ? ` · ${item.activeIngredient}` : ''}
                                </p>

                                {catalogMatched ? (
                                  <span
                                    data-testid="shelf-item-badge-catalog"
                                    className="inline-block mt-1 px-1.5 py-0.5 rounded-md text-[9px] font-semibold font-arabic bg-emerald-500/15 text-emerald-600 dark:text-emerald-300"
                                  >
                                    {language === 'ar' ? 'في كتالوج ذوق · موثّق' : 'In ZAWQ Catalog · Verified'}
                                  </span>
                                ) : isExternalMatch && isWebProvider ? (
                                  <span
                                    data-testid="shelf-item-badge-external-web-confirmed"
                                    className="inline-flex items-center gap-1 mt-1 px-1.5 py-0.5 rounded-md text-[9px] font-semibold font-arabic bg-indigo-500/15 text-indigo-700 dark:text-indigo-300"
                                  >
                                    <Globe className="w-2.5 h-2.5" />
                                    <span>
                                      {language === 'ar'
                                        ? 'مؤكّد من نتائج البحث الخارجي'
                                        : 'Confirmed via Web Search'}
                                    </span>
                                  </span>
                                ) : isExternalMatch ? (
                                  <span
                                    data-testid="shelf-item-badge-external-match"
                                    className="inline-flex items-center gap-1 mt-1 px-1.5 py-0.5 rounded-md text-[9px] font-semibold font-arabic bg-sky-500/15 text-sky-700 dark:text-sky-300"
                                  >
                                    <Globe className="w-2.5 h-2.5" />
                                    <span>
                                      {language === 'ar'
                                        ? 'موجود في Open Beauty Facts'
                                        : 'Found in Open Beauty Facts'}
                                    </span>
                                  </span>
                                ) : isExternalCandidate ? (
                                  <span
                                    data-testid="shelf-item-badge-external-candidate"
                                    className="inline-flex items-center gap-1 mt-1 px-1.5 py-0.5 rounded-md text-[9px] font-semibold font-arabic bg-amber-500/15 text-amber-700 dark:text-amber-300"
                                  >
                                    <HelpCircle className="w-2.5 h-2.5" />
                                    <span>
                                      {isWebProvider
                                        ? language === 'ar'
                                          ? 'مرشح من البحث الخارجي · يرجى التأكيد'
                                          : 'Web Search Candidate · Confirm'
                                        : language === 'ar'
                                        ? 'نتائج محتملة في Open Beauty Facts · يرجى التأكيد'
                                        : 'Possible Open Beauty Facts Match · Confirm'}
                                    </span>
                                  </span>
                                ) : (
                                  <span
                                    data-testid="shelf-item-badge-recognized-only"
                                    className="inline-block mt-1 px-1.5 py-0.5 rounded-md text-[9px] font-semibold font-arabic bg-slate-500/15 text-slate-600 dark:text-slate-300"
                                  >
                                    {language === 'ar'
                                      ? 'تم الرصد من الصورة · غير مؤكّد بعد'
                                      : 'Detected from Image · Not Yet Verified'}
                                  </span>
                                )}
                              </div>
                            </div>

                            <div className="flex items-center gap-0.5 shrink-0">
                              <button
                                type="button"
                                onClick={() => handleStartEditItem(idx)}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-[#D4AF37] hover:bg-[#D4AF37]/10 transition-colors cursor-pointer"
                                title={language === 'ar' ? 'تعديل الاسم أو الماركة' : 'Edit detected item'}
                                aria-label={language === 'ar' ? 'تعديل' : 'Edit'}
                              >
                                <Edit3 className="w-3.5 h-3.5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => handleRemoveDetectedItem(idx)}
                                className="p-1.5 rounded-lg text-slate-400 hover:text-rose-400 hover:bg-rose-500/10 transition-colors cursor-pointer"
                                title={language === 'ar' ? 'حذف من القائمة' : 'Discard item'}
                                aria-label={language === 'ar' ? 'حذف' : 'Delete'}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                              </button>
                            </div>
                          </div>

                          {/* Verified / Confirmed External Product Details */}
                          {isExternalMatch && extMatch && (
                            <div
                              data-testid="obf-external-match-details"
                              className={`p-2.5 rounded-xl border text-[10px] space-y-1.5 font-arabic ${
                                isDark
                                  ? 'bg-[#091229] border-sky-500/30 text-slate-200'
                                  : 'bg-sky-50/70 border-sky-200 text-slate-800'
                              }`}
                            >
                              <div className="grid grid-cols-2 gap-x-2 gap-y-1">
                                <div>
                                  <span className="opacity-70">{language === 'ar' ? 'الباركود:' : 'Barcode:'}</span>{' '}
                                  <span className="font-mono">
                                    {extMatch.barcode || (language === 'ar' ? 'غير متوفر' : 'Unavailable')}
                                  </span>
                                </div>
                                <div>
                                  <span className="opacity-70">{language === 'ar' ? 'الحجم:' : 'Size:'}</span>{' '}
                                  <span>
                                    {extMatch.quantity || (language === 'ar' ? 'غير متوفر' : 'Unavailable')}
                                  </span>
                                </div>
                              </div>

                              <div>
                                <span className="opacity-70">{language === 'ar' ? 'الفئات:' : 'Categories:'}</span>{' '}
                                <span>
                                  {extMatch.categories.length > 0
                                    ? extMatch.categories.slice(0, 3).join(', ')
                                    : language === 'ar'
                                    ? 'غير متوفر'
                                    : 'Unavailable'}
                                </span>
                              </div>

                              <div>
                                <span className="opacity-70">{language === 'ar' ? 'المكونات:' : 'Ingredients:'}</span>{' '}
                                <span className="line-clamp-2">
                                  {extMatch.ingredients.length > 0
                                    ? extMatch.ingredients.slice(0, 6).join(', ')
                                    : extMatch.ingredientsTextRaw ||
                                      (language === 'ar' ? 'غير متوفر' : 'Unavailable')}
                                </span>
                              </div>

                              {extMatch.snippet && (
                                <p className="text-[9.5px] opacity-85 line-clamp-2">{extMatch.snippet}</p>
                              )}

                              <p
                                data-testid="obf-external-availability-notice"
                                className={`text-[9.5px] leading-snug pt-1 border-t ${
                                  isDark ? 'border-sky-500/20 text-sky-200/85' : 'border-sky-200 text-sky-900'
                                }`}
                              >
                                {isWebProvider
                                  ? language === 'ar'
                                    ? 'مرشح بحث خارجي مؤكّد بواسطتكِ — غير مدرج في كتالوج ذوق الموثق ولا يضمن توفره للشراء.'
                                    : 'User-confirmed external web result — not in ZAWQ verified catalog; purchase availability is not guaranteed.'
                                  : language === 'ar'
                                  ? 'بيانات مجتمعية من Open Beauty Facts — غير مدرج في كتالوج ذوق الموثق ولا يضمن توفره للشراء.'
                                  : 'External Open Beauty Facts record — not in ZAWQ verified catalog; purchase availability is not guaranteed.'}
                              </p>

                              <div className="flex items-center justify-between gap-2 text-[9px] opacity-75">
                                <span className="truncate">{extMatch.attribution}</span>
                                {extMatch.externalProductUrl && (
                                  <a
                                    href={extMatch.externalProductUrl}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="inline-flex items-center gap-0.5 text-[#D4AF37] hover:underline shrink-0"
                                  >
                                    <span>{isWebProvider ? (language === 'ar' ? 'المصدر' : 'Source') : 'OBF'}</span>
                                    <ExternalLink className="w-2.5 h-2.5" />
                                  </a>
                                )}
                              </div>
                            </div>
                          )}

                          {/* Ambiguous OBF / Web Search Candidate Selection UI */}
                          {isExternalCandidate && extCandidates.length > 0 && (
                            <div
                              data-testid="obf-external-candidates-panel"
                              className={`p-2.5 rounded-xl border text-[10px] space-y-2 font-arabic ${
                                isDark
                                  ? 'bg-[#091229] border-amber-500/35 text-slate-200'
                                  : 'bg-amber-50/70 border-amber-200 text-slate-800'
                              }`}
                            >
                              <p className="text-[10px] leading-snug">
                                {language === 'ar'
                                  ? item.externalDiscovery?.noteAr ||
                                    (isWebProvider
                                      ? 'تم العثور على نتائج بحث خارجية محتملة. راجعي المصدر وأكدي المنتج الصحيح أو ارفضي الكل:'
                                      : 'تم العثور على نتائج محتملة من Open Beauty Facts. اختاري المنتج الصحيح أو ارفضي الكل:')
                                  : item.externalDiscovery?.noteEn ||
                                    (isWebProvider
                                      ? 'Possible external web search matches found. Review and confirm the exact product or choose "None of these":'
                                      : 'Possible Open Beauty Facts matches found. Confirm the right product or choose "None of these":')}
                              </p>

                              <div className="space-y-1.5">
                                {extCandidates.map((cand, cIdx) => {
                                  const candImg =
                                    cand.imageUrl && cand.source === 'open_beauty_facts'
                                      ? sanitizeClientExternalObfUrl(cand.imageUrl)
                                      : null;
                                  const candImgKey = candImg ? `cand-${idx}-${cIdx}-${candImg}` : '';
                                  const showCandImg = Boolean(
                                    candImg && candImgKey && !failedExternalImages[candImgKey]
                                  );

                                  return (
                                    <div
                                      key={`cand-${idx}-${cIdx}`}
                                      data-testid="external-candidate-option"
                                      className={`p-2 rounded-lg border flex flex-col gap-1.5 ${
                                        isDark
                                          ? 'bg-[#0E1736] border-slate-700'
                                          : 'bg-white border-amber-200'
                                      }`}
                                    >
                                      <div className="flex items-center justify-between gap-2">
                                        <div className="flex items-center gap-2 min-w-0">
                                          {showCandImg ? (
                                            <img
                                              src={candImg!}
                                              alt={cand.productName || 'Candidate'}
                                              referrerPolicy="no-referrer"
                                              loading="lazy"
                                              onError={() =>
                                                setFailedExternalImages((prev) => ({
                                                  ...prev,
                                                  [candImgKey]: true,
                                                }))
                                              }
                                              className="w-8 h-8 rounded-lg object-cover border border-slate-600/30 shrink-0 bg-white"
                                            />
                                          ) : (
                                            <div className="w-8 h-8 rounded-lg border border-slate-600/30 flex items-center justify-center shrink-0 opacity-60">
                                              {cand.source === 'web_search' ? (
                                                <Globe className="w-3.5 h-3.5" />
                                              ) : (
                                                <Package className="w-3.5 h-3.5" />
                                              )}
                                            </div>
                                          )}
                                          <div className="min-w-0">
                                            <p className="font-bold truncate">
                                              {language === 'ar' && cand.productNameAr
                                                ? cand.productNameAr
                                                : cand.productName || cand.sourceTitle || 'Unnamed Product'}
                                            </p>
                                            <p className="text-[9.5px] opacity-80 truncate">
                                              {cand.brand || (language === 'ar' ? 'ماركة غير محددة' : 'Unknown Brand')}
                                              {cand.quantity ? ` · ${cand.quantity}` : ''}
                                              {cand.barcode ? ` · ${cand.barcode}` : ''}
                                            </p>
                                          </div>
                                        </div>

                                        <button
                                          type="button"
                                          data-testid="confirm-external-candidate-btn"
                                          onClick={() => handleConfirmExternalCandidate(idx, cand)}
                                          className="px-2 py-1 rounded-lg bg-[#D4AF37] text-slate-950 font-bold text-[9.5px] cursor-pointer hover:brightness-105 shrink-0"
                                        >
                                          {language === 'ar' ? 'تأكيد هذا المنتج' : 'Confirm This Product'}
                                        </button>
                                      </div>
                                      {(cand.snippet || cand.externalProductUrl) && (
                                        <div className="flex items-center justify-between gap-2 text-[9px] opacity-80 ps-10">
                                          <span className="truncate">{cand.snippet || cand.sourceTitle}</span>
                                          {cand.externalProductUrl && (
                                            <a
                                              href={cand.externalProductUrl}
                                              target="_blank"
                                              rel="noopener noreferrer"
                                              className="inline-flex items-center gap-0.5 text-[#D4AF37] hover:underline shrink-0"
                                            >
                                              <span>{language === 'ar' ? 'عرض' : 'Link'}</span>
                                              <ExternalLink className="w-2.5 h-2.5" />
                                            </a>
                                          )}
                                        </div>
                                      )}
                                    </div>
                                  );
                                })}
                              </div>

                              <div className="flex items-center justify-between gap-2 pt-1">
                                <span className="text-[9px] opacity-75 truncate">
                                  {item.externalDiscovery?.attribution}
                                </span>
                                <button
                                  type="button"
                                  data-testid="reject-external-candidates-btn"
                                  onClick={() => handleRejectExternalCandidates(idx)}
                                  className={`px-2 py-1 rounded-lg border text-[9.5px] font-semibold cursor-pointer shrink-0 ${
                                    isDark
                                      ? 'border-slate-700 text-slate-300 hover:text-white'
                                      : 'border-slate-300 text-slate-700 hover:text-slate-950'
                                  }`}
                                >
                                  {language === 'ar' ? 'ليس أياً منها' : 'None of These'}
                                </button>
                              </div>
                            </div>
                          )}

                          {/* Notice when external databases found no match / unverified OCR detection */}
                          {!catalogMatched &&
                            !isExternalMatch &&
                            !isExternalCandidate && (
                              <div
                                data-testid="obf-fallback-note"
                                className={`text-[9.5px] leading-snug px-2 py-1.5 rounded-lg border font-arabic space-y-1 ${
                                  isDark
                                    ? 'bg-slate-900/50 border-slate-800 text-slate-400'
                                    : 'bg-slate-50 border-slate-200 text-slate-600'
                                }`}
                              >
                                {item.normalizedBarcode && (
                                  <p className="font-mono text-[9px] opacity-85">
                                    {language === 'ar' ? 'باركود مرصود:' : 'Scanned barcode:'} {item.normalizedBarcode}
                                  </p>
                                )}
                                <p>
                                  {item.externalDiscovery?.noteEn
                                    ? language === 'ar'
                                      ? item.externalDiscovery.noteAr || item.externalDiscovery.noteEn
                                      : item.externalDiscovery.noteEn
                                    : language === 'ar'
                                    ? 'تم رصد اسم المنتج من العبوة؛ لم يتم التحقق منه في قواعد البيانات بعد.'
                                    : 'Detected from packaging text; not yet verified in external databases.'}
                                </p>
                              </div>
                            )}
                        </div>
                      )}

                      {/* Tier Selector */}
                      <div className={`pt-2 border-t flex items-center justify-between gap-2 text-[10px] font-arabic ${isDark ? 'border-slate-700/50' : 'border-slate-200'}`}>
                        <span className={isDark ? 'text-slate-400' : 'text-slate-600'}>{language === 'ar' ? 'التصنيف:' : 'Tier:'}</span>
                        <select
                          value={currentStatus}
                          onChange={(e) => handleChangeItemStatus(idx, e.target.value as ProductStatus)}
                          disabled={!isChecked}
                          className={`px-2 py-1 rounded-lg border text-[11px] font-medium outline-hidden cursor-pointer max-w-full min-w-0 ${
                            isDark
                              ? 'bg-[#0A1128] border-slate-700 text-slate-200'
                              : 'bg-white border-slate-300 text-slate-800'
                          }`}
                        >
                          <option value="favorite">{language === 'ar' ? 'المفضلة (Favorite)' : 'Favorite'}</option>
                          <option value="recommend">{language === 'ar' ? 'أنصح به (Recommend)' : 'Recommend'}</option>
                          <option value="maybe">{language === 'ar' ? 'ربما (Maybe)' : 'Maybe'}</option>
                          <option value="skip">{language === 'ar' ? 'تخطي (Skip)' : 'Skip'}</option>
                        </select>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {manualAddedItems.length > 0 && (
              <div
                data-testid="shelf-scanner-manual-saved-list"
                className="mt-4 space-y-2"
              >
                <h5 className={`text-xs font-bold font-arabic ${isDark ? 'text-slate-300' : 'text-slate-700'}`}>
                  {language === 'ar' ? 'المنتجات المضافة يدوياً:' : 'Manually Added Products:'}
                </h5>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
                  {manualAddedItems.map((item) => (
                    <div
                      key={item.key}
                      className={`p-3 rounded-xl border flex items-center justify-between gap-2 text-xs ${
                        isDark
                          ? 'bg-[#0E1736] border-[#D4AF37]/40 text-white'
                          : 'bg-amber-50/50 border-[#D4AF37]/50 text-[#0A1128]'
                      }`}
                    >
                      <div className="min-w-0">
                        <span className="text-[10px] font-bold uppercase text-[#8C6D1F] dark:text-[#D4AF37] block truncate">
                          {item.brand}
                        </span>
                        <p className="font-bold truncate">{item.name}</p>
                        <p className={`text-[10px] ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                          {item.category}
                          {item.activeIngredient ? ` · ${item.activeIngredient}` : ''}
                        </p>
                      </div>
                      <span className="px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-300 border border-emerald-500/30 text-[10px] font-bold shrink-0 font-arabic">
                        {language === 'ar' ? 'مضاف' : 'Saved'}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Deterministic Ingredient Layering Conflict Check */}
            {(() => {
              const selectedItems = selectedIndices
                .map((i) => detectedItems[i])
                .filter(Boolean)
                .map((it) => ({
                  name: `${it.brand} ${it.name}`,
                  ingredients: it.activeIngredient ? [it.activeIngredient] : [],
                }));
              const conflicts = analyzeActiveConflicts({ items: selectedItems });
              if (conflicts.length === 0) return null;
              return (
                <div className="mt-3 space-y-2">
                  {conflicts.map((c) => (
                    <div
                      key={c.id}
                      className={`p-3 rounded-xl border flex items-start gap-2.5 text-xs font-arabic ${
                        isDark
                          ? 'bg-rose-950/20 border-rose-500/40 text-rose-200'
                          : 'bg-rose-50 border-rose-200 text-rose-900'
                      }`}
                    >
                      <ShieldAlert className="w-4 h-4 text-rose-500 shrink-0 mt-0.5" />
                      <div>
                        <p className="font-bold">{language === 'ar' ? c.titleAr : c.titleEn}</p>
                        <p className="text-[11px] opacity-90 mt-0.5 leading-relaxed">
                          {language === 'ar' ? c.detailAr : c.detailEn}
                        </p>
                      </div>
                    </div>
                  ))}
                </div>
              );
            })()}
          </div>

          {/* Explicit Save Confirmation Modal */}
          {showConfirmModal && (
            <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs animate-in fade-in duration-200">
              <div
                className={`max-w-md w-full p-5 rounded-3xl border shadow-2xl space-y-4 text-center font-arabic ${
                  isDark ? 'bg-[#0E162E] border-[#D4AF37]/50 text-white' : 'bg-white border-slate-300 text-slate-900'
                }`}
              >
                <div className="w-12 h-12 rounded-2xl bg-[#D4AF37]/20 text-[#D4AF37] flex items-center justify-center mx-auto">
                  <ShieldCheck className="w-6 h-6" />
                </div>

                <div>
                  <h4 className="text-base font-bold mb-1">
                    {language === 'ar' ? 'تأكيد حفظ المستحضرات في مكتبتكِ' : 'Confirm Saving Products to Library'}
                  </h4>
                  <p className={`text-xs leading-relaxed ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>
                    {language === 'ar'
                      ? `سيتم حفظ (${selectedIndices.length}) مستحضرات مؤكدة في مكتبتكِ وتحديد العناصر المطابقة كمملوكة (Already Owned).`
                      : `You are about to save (${selectedIndices.length}) confirmed items to your library and mark matching products as Already Owned.`}
                  </p>
                </div>

                <div className="flex items-center justify-center gap-3 pt-2">
                  <button
                    onClick={() => setShowConfirmModal(false)}
                    className={`px-4 py-2 rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${
                      isDark
                        ? 'border-slate-700 text-slate-300 hover:text-white'
                        : 'border-[#D5D5CE] text-slate-700 hover:text-slate-950 bg-white hover:bg-slate-50'
                    }`}
                  >
                    {language === 'ar' ? 'مراجعة وتعديل' : 'Review & Edit'}
                  </button>

                  <button
                    onClick={handleConfirmSaveSelected}
                    className="px-5 py-2 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#F3E5AB] text-slate-950 font-bold text-xs shadow-md hover:brightness-105 active:scale-95 cursor-pointer"
                  >
                    {language === 'ar' ? 'تأكيد الحفظ الآن' : 'Confirm & Save Now'}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* SECTION B: NEUTRAL ROUTINE BALANCE OBSERVATIONS */}
          {routineGaps.length > 0 && (
            <div
              className={`p-4 rounded-2xl border ${
                isDark ? 'bg-amber-950/20 border-amber-500/40' : 'bg-amber-50/70 border-amber-200'
              }`}
            >
              <div className="flex items-center gap-2 mb-2">
                <AlertCircle className="w-4 h-4 text-amber-500 shrink-0" />
                <h4 className={`text-xs sm:text-sm font-bold font-arabic ${isDark ? 'text-amber-300' : 'text-amber-900'}`}>
                  {language === 'ar' ? 'ملاحظات توازن الروتين والخطوات:' : 'Routine Balance & Step Observations:'}
                </h4>
              </div>

              <div className="space-y-2 mt-2">
                {routineGaps.map((gap, gIdx) => (
                  <div
                    key={`gap-${gIdx}`}
                    className={`flex flex-col sm:flex-row sm:items-center justify-between gap-1.5 p-2.5 rounded-xl border text-xs ${
                      isDark ? 'bg-black/20 border-amber-500/20' : 'bg-white border-amber-200'
                    }`}
                  >
                    <div className="flex items-center gap-2">
                      <span
                        className={`text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider shrink-0 ${
                          gap.urgency === 'High'
                            ? 'bg-rose-500/15 text-rose-600 dark:text-rose-300 border border-rose-500/30'
                            : 'bg-amber-500/15 text-amber-700 dark:text-amber-300 border border-amber-500/30'
                        }`}
                      >
                        {gap.urgency} Priority
                      </span>
                      <span className={`font-bold ${isDark ? 'text-white' : 'text-[#0A1128]'}`}>{gap.gap}</span>
                    </div>
                    <p className={`text-[11px] font-arabic ${isDark ? 'text-slate-300' : 'text-slate-600'}`}>{gap.reason}</p>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* SECTION C: CURATED PRODUCTS TO COMPLETE LIBRARY & FILL GAPS */}
          {recommendedProducts.length > 0 && (
            <div>
              <div className="flex items-center justify-between mb-3">
                <div>
                  <h4
                    className={`text-sm sm:text-base font-bold font-serif-brand flex items-center gap-2 ${
                      isDark ? 'text-white' : 'text-[#0A1128]'
                    }`}
                  >
                    <Sparkles className="w-4 h-4 text-[#D4AF37]" />
                    <span>
                      {language === 'ar' ? 'مستحضرات مقترحة لإكمال مكتبتكِ وعلاج النواقص' : 'Recommended Products to Add to Your Library'}
                    </span>
                  </h4>
                  <p className={`text-xs font-arabic ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                    {language === 'ar'
                      ? 'أضيفي هذه المستحضرات لمكتبتكِ أو استعرضي التفاصيل والمكونات.'
                      : 'Add directly to your library or inspect ingredients and full-size details.'}
                  </p>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3.5">
                {recommendedProducts.map((prod) => {
                  const isAdded = addedProductIds.includes(prod.id);
                  return (
                    <div
                      key={`rec-${prod.id}`}
                      onClick={() => onOpenProductDetail && onOpenProductDetail(prod)}
                      className={`group p-3.5 rounded-2xl border transition-all cursor-pointer flex flex-col justify-between ${
                        isDark
                          ? 'bg-[#0A1128] hover:bg-[#121c35] border-slate-700/80 hover:border-[#D4AF37]'
                          : 'bg-white hover:bg-white border-[#E5E5DF] hover:border-[#D4AF37] shadow-sm'
                      }`}
                    >
                      <div className="flex items-center gap-3 mb-3">
                        {sanitizeImageUrl(prod.imageUrl) ? (
                          <img
                            src={sanitizeImageUrl(prod.imageUrl)}
                            alt={prod.name}
                            className="w-14 h-14 rounded-xl object-cover border border-slate-700/50 group-hover:scale-105 transition-transform shrink-0"
                            referrerPolicy="no-referrer"
                          />
                        ) : (
                          <div className="w-14 h-14 rounded-xl border border-slate-700/50 bg-[#EFEAE0]/10 flex items-center justify-center shrink-0">
                            <Sparkles className="w-5 h-5 text-[#D4AF37]/70" />
                          </div>
                        )}
                        <div className="min-w-0 flex-1">
                          <span className={`text-[10px] font-bold uppercase tracking-wider block truncate ${isDark ? 'text-[#D4AF37]' : 'text-[#8C6D1F]'}`}>
                            {prod.brand}
                          </span>
                          <h5 className={`text-xs font-bold truncate line-clamp-1 group-hover:text-[#D4AF37] transition-colors ${isDark ? 'text-white' : 'text-[#0A1128]'}`}>
                            {language === 'ar' && prod.nameAr ? prod.nameAr : prod.name}
                          </h5>
                          <p className={`text-[10px] mt-0.5 ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                            {prod.category}
                            {typeof prod.rating === 'number' ? ` • ★ ${prod.rating.toFixed(1)}` : ''}
                          </p>
                          <div className="flex items-center gap-2 mt-1">
                            <span className={`text-[11px] font-bold font-mono ${isDark ? 'text-[#D4AF37]' : 'text-[#8C6D1F]'}`}>
                              {typeof prod.priceEgp === 'number' && prod.priceEgp > 0
                                ? `${prod.priceEgp.toLocaleString()} EGP${prod.priceVerified ? '' : language === 'ar' ? ' (تقديري)' : ' (est.)'}${prod.size ? ` · ${prod.size}` : ''}`
                                : language === 'ar'
                                ? 'السعر غير متوفر'
                                : 'Price unavailable'}
                            </span>
                          </div>
                        </div>
                      </div>

                      {/* Action Buttons */}
                      <div className="flex items-center gap-2 pt-2 border-t border-slate-700/30" onClick={(e) => e.stopPropagation()}>
                        <button
                          onClick={() => handleAddProductToLibrary(prod, 'wishlist')}
                          disabled={isAdded}
                          className={`flex-1 flex items-center justify-center gap-1.5 py-2 px-3 rounded-xl border text-xs font-semibold transition-all font-arabic cursor-pointer ${
                            isAdded
                              ? isDark
                                ? 'bg-emerald-500/20 border-emerald-500/50 text-emerald-300'
                                : 'bg-emerald-50 border-emerald-300 text-emerald-700'
                              : isDark
                              ? 'bg-[#1C2541] border-[#D4AF37]/50 text-[#D4AF37] hover:bg-[#D4AF37]/20'
                              : 'bg-slate-100 border-slate-300 text-slate-800 hover:border-[#D4AF37]'
                          }`}
                        >
                          <Bookmark className="w-3.5 h-3.5" />
                          <span>{isAdded ? (language === 'ar' ? 'في مكتبتكِ' : 'In Library') : (language === 'ar' ? 'إضافة للمكتبة' : 'Add to Shelf')}</span>
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
