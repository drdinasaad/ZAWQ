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
