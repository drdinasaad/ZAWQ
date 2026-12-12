import type { ExternalMetadataSourceRecord, GtinBarcodeType } from './barcodeUtils';

export type OpenBeautyFactsLookupStatus = 'found' | 'incomplete' | 'not_found';

export type OpenBeautyFactsIncompleteField =
  | 'productName'
  | 'productNameAr'
  | 'brand'
  | 'imageUrl'
  | 'ingredients'
  | 'quantity'
  | 'categories';

export interface OpenBeautyFactsCatalogConflict {
  id: string;
  canonicalId: string;
  name: string;
  brand: string;
  normalizedBarcode: string;
}

export interface OpenBeautyFactsLicensingInfo {
  dataLicense: string;
  imageLicense: string;
  attributionText: string;
  externalProductUrl: string | null;
}

export interface OpenBeautyFactsProductMetadata {
  productName: string | null;
  productNameAr: string | null;
  brand: string | null;
  imageUrl: string | null;
  ingredients: string[];
  ingredientsTextRaw: string | null;
  quantity: string | null;
  categories: string[];
  languageCode: string | null;
}

export interface OpenBeautyFactsLookupResult {
  found: boolean;
  status: OpenBeautyFactsLookupStatus;
  normalizedBarcode: string;
  gtinType: GtinBarcodeType;
  cached: boolean;
  product: OpenBeautyFactsProductMetadata | null;
  incompleteFields: OpenBeautyFactsIncompleteField[];
  catalogConflicts: OpenBeautyFactsCatalogConflict[];
  externalMetadataSource: ExternalMetadataSourceRecord;
  licensing: OpenBeautyFactsLicensingInfo;
  disclaimer: string;
  messageEn: string;
  messageAr: string;
}

export type ShelfProductMatchType =
  | 'catalog_match'
  | 'external_match'
  | 'external_candidate'
  | 'recognized_not_in_catalog';

export type ShelfDetectionSource = 'image_ocr';

export type ShelfVerificationStatus =
  | 'verified_catalog'
  | 'verified_external_database'
  | 'external_candidate_pending'
  | 'external_web_confirmed'
  | 'unverified_visual_detection';

export type ExternalDiscoveryProvider = 'open_beauty_facts' | 'web_search';

export type ExternalDiscoveryLookupMethod =
  | 'barcode'
  | 'name_search'
  | 'barcode_then_name_search'
  | 'web_search'
  | 'barcode_then_name_search_then_web'
  | 'skipped'
  | 'unavailable';

export type ExternalDiscoveryStatus =
  | 'matched'
  | 'ambiguous_candidates'
  | 'not_found'
  | 'error_fallback';

export interface ExternalObfCandidate {
  source: ExternalDiscoveryProvider;
  barcode: string | null;
  gtinValid: boolean;
  productName: string | null;
  productNameAr: string | null;
  brand: string | null;
  variant: string | null;
  quantity: string | null;
  categories: string[];
  ingredients: string[];
  ingredientsTextRaw: string | null;
  imageUrl: string | null;
  imageLicense: string | null;
  externalProductUrl: string | null;
  sourceTitle?: string | null;
  snippet?: string | null;
  incompleteFields: OpenBeautyFactsIncompleteField[];
  attribution: string;
  matchedVia: 'barcode' | 'name_search' | 'web_search';
  verificationNotes?: string[];
}

export interface ShelfItemExternalDiscovery {
  provider: ExternalDiscoveryProvider;
  lookupMethod: ExternalDiscoveryLookupMethod;
  status: ExternalDiscoveryStatus;
  attribution: string;
  licensing: OpenBeautyFactsLicensingInfo;
  disclaimer: string;
  selectedMatch?: ExternalObfCandidate;
  candidates?: ExternalObfCandidate[];
  noteEn?: string;
  noteAr?: string;
}

export interface OpenBeautyFactsSearchResponse {
  ok: true;
  status: 200;
  cached: boolean;
  query: string;
  products: ExternalObfCandidate[];
  licensing: OpenBeautyFactsLicensingInfo;
  disclaimer: string;
}

