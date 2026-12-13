# ZAWQ Deployment & Non-Destructive Migration Guide

This document describes the production deployment, Firebase/Firestore setup, security rules, composite indexes, environment variables, and non-destructive migration guarantees for ZAWQ's verified supplier, batch inventory, and Cash-on-Delivery (COD) commerce architecture.

---

## 1. Core Collections & Separation Boundaries

| Collection | Authority & Access | Purpose |
| --- | --- | --- |
| `products/{productId}` | Public read; verified Admin write | Master product catalog (canonical IDs, verified/estimated pricing, metadata, barcode). Never modified by inventory receiving or store-only fallback flags. |
| `product_offers/{offerId}` | Public read; verified Admin write | External merchant & affiliate comparison links (kept strictly separate from ZAWQ warehouse batches). |
| `suppliers/{supplierId}` | Verified Admin read; Server/Admin SDK write only | Private verified supplier directory (legal name, contact person, phone, email, address, compliance documents, verification workflow). Client reads for non-admins and all direct client writes are denied. |
| `inventory_batches/{batchId}` | Verified Admin read; Server/Admin SDK write only | Physical stock lots (`productId`, `supplierId`, `supplierInvoiceReference`, `batchNumber`, `expiryDate`, `quantityReceived`, `quantityAvailable`, `quantityReserved`, `quantityDispatched`, `quantityQuarantined`, `purchaseCostEgp`, inspection status). Never exposes `purchaseCostEgp` or supplier PII publicly. |
| `inventory_movements/{movementId}` | Verified Admin read; Server/Admin SDK write only | Append-only audit ledger (`stock_received`, `stock_reserved`, `stock_released`, `stock_dispatched`, `stock_adjusted`, `stock_returned`, `stock_quarantined`, `stock_rejected`). |
| `inventory_reservations/{reservationId}` | Verified Admin read; Server/Admin SDK write only | Atomic COD order holds with 48-hour expiry (`DEFAULT_RESERVATION_TTL_HOURS = 48`) preventing double allocation. |
| `return_inspections/{inspectionId}` | Verified Admin read; Server/Admin SDK write only | Quarantine and restock inspection records for `returned` / `delivery_failed` COD orders. |
| `orders/{orderId}` | Owner (`customerUid`) / Admin read; Server/Admin SDK write only | Cash-on-Delivery orders with server-computed pricing, shipping fees, and batch allocation references. |
| `order_idempotency/{keyHash}` | Server/Admin SDK only | Prevents duplicate COD order creation and double stock deduction on retries. |
| `store_settings/shipping` | Public `get` (read shipping fee / COD state); Admin write (`create`/`update`) | Server-authoritative shipping fee (`shippingFeeEgp`) and COD kill switch (`codEnabled`). |
| `admins/{uid}` | Owner (`get`) / Admin read/write | Secondary admin directory alongside verified primary admin email (`dinasaad808@gmail.com`). |

---

## 2. Non-Destructive Backward-Compatibility & Migration Rules

1. **Legacy `inStock` / `availabilityStatus` Flags Are Not Converted Into Synthetic Stock**:
   - Existing catalog records remain completely untouched (IDs, aliases in `src/services/productIdentity.ts`, verified prices, `product_offers`, and `amazonUrl` are preserved).
   - Once `/api/inventory/availability` loads in the storefront (`inventoryAvailabilityLoaded === true`), `evaluateFullSizeCodEligibility` requires verified physical batch units (`availableUnits > 0`) rather than trusting legacy `inStock: true`.
   - Conversely, canonical catalog items whose legacy `availabilityStatus === 'unavailable'` become purchasable via COD as soon as an Admin adds an approved batch from a verified active supplier (as long as `priceVerified === true` and `availabilityStatus !== 'out_of_stock'`).
2. **Legacy COD Orders**:
   - Historical COD orders created before batch inventory rollout remain readable in `orders/{orderId}` (`untracked_legacy` / missing `inventoryStatus`). Transitioning or cancelling legacy orders does not fail if no `inventory_reservations` records exist for them.
3. **Returns Never Auto-Restock Sellable Inventory**:
   - Moving a shipped/fulfilled order to `returned` or `delivery_failed` places the dispatched batch units into `quantityQuarantined` and creates a `pending_inspection` record in `return_inspections`. Units return to `quantityAvailable` only after an explicit Admin approval (`approved_for_restock`).

---

## 3. Firestore Rules & Composite Indexes Deployment

### Target Database
Check `firebase.json`:
- Named Firestore database: `ai-studio-zawqskincaredisc-689f95a0-a7aa-4b71-a1ef-efca92733c80`
- Rules file: `firestore.rules`
- Indexes file: `firestore.indexes.json`

### Required Composite Indexes (`firestore.indexes.json`)
`firestore.indexes.json` defines 12 composite indexes used by backend queries and FEFO batch allocation:
- `inventory_batches`: `(productId ASC, expiryDate ASC)`, `(productId ASC, status ASC, inspectionStatus ASC, expiryDate ASC)`, `(supplierId ASC, createdAt DESC)`, `(status ASC, expiryDate ASC)`
- `inventory_movements`: `(batchId ASC, createdAt DESC)`, `(productId ASC, createdAt DESC)`, `(orderId ASC, createdAt DESC)`
- `inventory_reservations`: `(orderId ASC, status ASC)`, `(status ASC, expiresAt ASC)`, `(batchId ASC, status ASC)`
- `return_inspections`: `(orderId ASC, createdAt DESC)`, `(status ASC, createdAt DESC)`

### Validation & Deployment Commands
```bash
# 1. Static rules lint
npm run lint:rules

# 2. Local Firestore & Storage Emulator rules test suites (requires Java 21+ and firebase-tools)
npm run test:rules

# 3. Real Firebase Emulator Suite Storage upload integration tests (Auth + Firestore + Storage)
npm run test:integration:storage

# 4. Deploy security rules and composite indexes to Firebase project (only with explicit approval)
firebase deploy --only firestore:rules,firestore:indexes,storage
```

### Firebase Cloud Functions Setup (Blaze Plan — Account Deletion + Storage Cleanup)
The standalone Cloud Functions v2 implementation resides in `functions/src/index.ts` (`deleteMyAccount`), providing self-only, `auth_time`-verified deletion of `feed_posts/{uid}/` Storage objects, Firestore user records, and Firebase Auth accounts via `firebase-admin`.

To enable and deploy `functions/` on a Firebase Blaze-plan project:
1. Ensure the Firebase project `alert-cascade-78f9p` is upgraded to the **Blaze (Pay-as-you-go)** plan in Firebase Console (required for Cloud Functions v2 / Cloud Build / Artifact Registry).
2. Add `"functions": { "source": "functions" }` to `firebase.json`.
3. Grant the Cloud Functions runtime service account `roles/datastore.user`, `roles/firebaseauth.admin`, and `roles/storage.objectAdmin` (if not already covered by the default editor/admin role).
4. Build and deploy explicitly when ready:
```bash
cd functions && npm install && npm run build && cd ..
firebase deploy --only functions:deleteMyAccount
```

> **CI Note**: GitHub Actions (`.github/workflows/test.yml`) runs `node scripts/generate-ci-firebase-config.mjs` (generating a temporary non-production `demo-zawq-ci-nonprod` config because `firebase-applet-config.json` is gitignored) and deletes it afterward. Never commit production `firebase-applet-config.json` into Git, and do not deploy CI dummy configs to production.

---

## 4. Environment Variables

Configure these server-side environment variables in Cloud Run / hosting secrets (never commit `.env` or secret values to Git):

- `GEMINI_API_KEY`: Server-side Gemini API key for `/api/ai/*` endpoints.
- `APP_URL`: Deployed public origin URL.
- `ZAWQ_SHIPPING_FEE_EGP` *(optional override, non-production/default fallback `65`)*: Note that in production (`NODE_ENV=production`), `resolveServerShippingConfig` fails closed (`503`) if `store_settings/shipping` cannot be read from Firestore due to IAM/network errors; if the document genuinely does not exist in Firestore, `ZAWQ_SHIPPING_FEE_EGP` (or safe fallback `65 EGP`) is used until Admin configures `store_settings/shipping`.
- `OPENROUTER_API_KEY`, `GROQ_API_KEY`, `OPENROUTER_ADVISOR_MODEL`, `GROQ_ADVISOR_MODEL` *(optional)*: Beauty Advisor LLM fallback providers.
- `TRUST_PROXY_HOPS` *(optional, `1`..`5`)*: Enable when behind a reverse proxy for accurate per-IP rate limiting.
- `ORDER_NOTIFICATION_WEBHOOK_URL` *(optional)*: HTTPS webhook invoked on new COD orders (`notificationStatus`).

---

## 5. Reservation Expiry Cleanup & Production Server Verification

- **Automatic Background Sweep**: `server.ts` runs `releaseExpiredReservationsServerSide()` every **15 minutes** (`EXPIRY_SWEEP_INTERVAL_MS = 15 * 60 * 1000`) when running persistently via `npm start` (`tsx server.ts`).
- **On-Demand Admin Trigger**: Admins can also trigger cleanup manually via `POST /api/admin/inventory/reservations/release-expired` (available in Admin Console → **Inventory** → **Reservations** → **Release Expired Holds**).
- **Cloud Run / Serverless Tip**: Because Cloud Run instances may scale to zero between requests, invoke `POST /api/admin/inventory/reservations/release-expired` on a Cloud Scheduler job (or keep `min-instances >= 1` for long-lived Express timers) if abandoned COD holds must release within a strict SLA.

---

## 6. Post-Deployment Admin & Storefront Verification Checklist

1. **Firebase Applet Config Present**: Ensure `firebase-applet-config.json` is provisioned in the runtime environment with the production `projectId` and named `firestoreDatabaseId` before running `npm run build` / `npm start`.
2. **Initialize `store_settings/shipping` (Production COD Gate)**:
   - Sign in as verified Admin (`/admin` → **Orders**) and save shipping fee + `COD Enabled = true`. This writes `store_settings/shipping` so `GET /api/orders/shipping-config` and `POST /api/orders` pass fail-closed production checks.
3. **Bootstrap Verified Suppliers & Physical Batches**:
   - In Admin Console → **Suppliers**, create your real distributor/supplier and transition verification status through **Pending Review → Verified** (ensuring `isActive = true`).
   - In Admin Console → **Inventory**, receive a stock batch (supplier invoice number, lot/batch number, expiry date, unit purchase cost EGP, inspection status `approved`) for each catalog product you want live for Cash on Delivery.
4. **Verify Storefront Behavior**:
   - Confirm `GET /api/inventory/availability` returns only the sanitized `{ productId, availableUnits, hasVerifiedStock, nearestExpiryDate }` list (zero `purchaseCostEgp`, zero supplier PII).
   - Confirm products with approved physical batches display `Verified warehouse stock: N unit(s)` in `ProductDetailModal`, enforce quantity caps in `CartCheckoutDrawer`, and atomically reserve/decrement units on `POST /api/orders`.
   - Confirm products with `0` approved batches remain unpurchasable for COD even if legacy `inStock: true` is present in catalog metadata, while external `product_offers` / affiliate links continue working independently.
