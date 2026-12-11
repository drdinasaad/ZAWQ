export type CatalogAuditAction = 'create' | 'update' | 'bulk_obf_enrichment';

export interface CatalogAuditFieldDiff {
  before: unknown;
  after: unknown;
}

export interface CatalogAuditExternalSource {
  provider: string;
  externalId?: string;
  attribution?: string;
  syncedAt?: string;
}

export interface CatalogAuditEntry {
  id: string;
  action: CatalogAuditAction;
  productId: string;
  productName: string;
  actorUid: string;
  actorEmail: string;
  approvedBy: string;
  timestamp: string;
  changedFields: string[];
  fieldDiffs: Record<string, CatalogAuditFieldDiff>;
  externalSource: CatalogAuditExternalSource | null;
}

export interface CreateCatalogAuditPayload {
  action: CatalogAuditAction;
  productId: string;
  productName: string;
  changedFields: string[];
  fieldDiffs?: Record<string, CatalogAuditFieldDiff>;
  externalSource?: CatalogAuditExternalSource | null;
  timestamp?: string;
}
