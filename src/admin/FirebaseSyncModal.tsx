import React, { useState } from 'react';
import {
  X,
  Database,
  CloudUpload,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Terminal,
  Copy,
  Check,
  Sparkles,
  RefreshCw,
  Layers,
} from 'lucide-react';
import {
  syncProductsToLocalCatalog,
  uploadProductsToFirestoreClient,
  validateCatalogUploadPayloads,
  convertRawJsonToAppProducts,
  PHASE_17B_VALIDATION_ONLY,
} from '../services/firebaseUploader';
import { db as defaultAppDb, auth, FIRESTORE_DATABASE_ID } from '../services/firebase';
import { verifyFirebaseAdminAccess } from '../services/adminAuthService';

interface FirebaseSyncModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (count: number, target?: 'local' | 'firestore') => void;
}

type SyncBannerState =
  | { kind: 'local_saved'; message: string }
  | { kind: 'validated_only'; message: string }
  | { kind: 'firestore_uploaded'; message: string }
  | { kind: 'error'; message: string };

export const FirebaseSyncModal: React.FC<FirebaseSyncModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
}) => {
  const [activeTab, setActiveTab] = useState<'quick' | 'client' | 'admin'>('quick');
  const [isProcessing, setIsProcessing] = useState(false);
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [uploadLog, setUploadLog] = useState<string[]>([]);
  const [statusBanner, setStatusBanner] = useState<SyncBannerState | null>(null);

  if (!isOpen) return null;

  const rawProducts = convertRawJsonToAppProducts();
  const samplePricedCount = rawProducts.filter(
    (p) => typeof p.samplePriceEgp === 'number' && p.samplePriceEgp > 0
  ).length;
  const uniqueBrandCount = new Set(rawProducts.map((p) => p.brand).filter(Boolean)).size;

  const handleQuickSync = () => {
    setIsProcessing(true);
    try {
      const res = syncProductsToLocalCatalog();
      setStatusBanner({
        kind: 'local_saved',
        message: `Saved ${res.count} products to your local browser catalog cache only (stored in localStorage; not uploaded to Firestore).`,
      });
      onSuccess(res.count, 'local');
    } catch (e) {
      setStatusBanner({
        kind: 'error',
        message: `Local catalog sync failed: ${e instanceof Error ? e.message : String(e)}`,
      });
    } finally {
      setIsProcessing(false);
    }
  };

  const handleClientFirestoreUpload = async () => {
    setIsProcessing(true);
    setStatusBanner(null);
    setUploadLog(['Checking Firebase verified administrator session...']);

    try {
      const adminCheck = await verifyFirebaseAdminAccess(auth.currentUser);
      if (!adminCheck.isAdmin) {
        const reasonMsg =
          adminCheck.reason === 'email-not-verified'
            ? 'Your Firebase account email is not verified. Verify your email before writing catalog data.'
            : 'Verified Firebase admin session required (dinasaad808@gmail.com or /admins/{uid}).';
        setUploadLog((prev) => [...prev, `Blocked: ${reasonMsg}`]);
        setStatusBanner({ kind: 'error', message: `Authorization failed: ${reasonMsg}` });
        return;
      }

      setUploadLog((prev) => [
        ...prev,
        `Verified admin: ${auth.currentUser?.email || auth.currentUser?.uid}`,
        `Target Firestore database '${FIRESTORE_DATABASE_ID}'.`,
        `Validating ${rawProducts.length} canonical catalog payloads...`,
      ]);

      const validation = validateCatalogUploadPayloads();
      setUploadLog((prev) => [
        ...prev,
        `Validated ${validation.count} canonical payloads successfully.`,
      ]);

      if (PHASE_17B_VALIDATION_ONLY) {
        setUploadLog((prev) => [
          ...prev,
          'Validation-only safeguard active: zero Firestore writes executed.',
        ]);
        setStatusBanner({
          kind: 'validated_only',
          message: `Validated ${validation.count} canonical product payloads successfully. Browser Firestore writes are locked in validation-only mode — no Firestore documents were modified.`,
        });
        return;
      }

      const res = await uploadProductsToFirestoreClient(defaultAppDb, (current, total, lastItem) => {
        setUploadLog((prev) => [...prev, `[Batch committed] ${current}/${total}: ${lastItem}`]);
      });

      setStatusBanner({
        kind: 'firestore_uploaded',
        message: `Uploaded ${res.totalUploaded} products to Firestore 'products' collection.`,
      });
      onSuccess(res.totalUploaded, 'firestore');
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setUploadLog((prev) => [...prev, `Error: ${msg}`]);
      setStatusBanner({
        kind: 'error',
        message: `Failed to synchronize with Firestore: ${msg}`,
      });
    } finally {
      setIsProcessing(false);
    }
  };

  const adminCliCommand = `node scripts/upload-products-admin.js ./serviceAccountKey.json`;

  const handleCopyCli = () => {
    navigator.clipboard.writeText(adminCliCommand);
    setCopiedCmd(true);
    setTimeout(() => setCopiedCmd(false), 2500);
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-900/60 backdrop-blur-sm animate-in fade-in duration-200 overflow-y-auto"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-2xl rounded-3xl bg-white border border-slate-200 shadow-2xl p-4 sm:p-6 text-slate-800 animate-in zoom-in-95 duration-200 my-auto"
      >
        {/* Close Button */}
        <button
          onClick={onClose}
          className="absolute top-4 sm:top-5 end-4 sm:end-5 p-2 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Header */}
        <div className="flex items-start sm:items-center gap-3 mb-5 pe-8">
          <div className="w-11 h-11 sm:w-12 sm:h-12 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center text-[#D4AF37] shrink-0">
            <Database className="w-5 h-5 sm:w-6 sm:h-6" />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-lg sm:text-xl font-bold font-serif-brand text-slate-900">
                Products Uploader & Sync
              </h2>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800 shrink-0">
                {rawProducts.length} Products Found
              </span>
            </div>
            <p className="text-xs text-slate-500">
              Sync {rawProducts.length} catalog records locally or validate canonical payloads for Firestore <span className="font-mono text-slate-700">'products'</span>.
            </p>
          </div>
        </div>

        {/* Tab Switcher */}
        <div className="flex items-center gap-1.5 p-1 bg-slate-100 rounded-2xl mb-5 text-xs font-semibold overflow-x-auto no-scrollbar max-w-full">
          <button
            onClick={() => setActiveTab('quick')}
            className={`flex-1 py-2 px-3 rounded-xl transition-all flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === 'quick'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-500 hover:text-slate-900'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 text-[#D4AF37]" />
            <span>Local Cache Sync</span>
          </button>
          <button
            onClick={() => setActiveTab('admin')}
            className={`flex-1 py-2 px-3 rounded-xl transition-all flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === 'admin'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-500 hover:text-slate-900'
            }`}
          >
            <Terminal className="w-3.5 h-3.5 text-blue-600" />
            <span>Node.js Admin SDK</span>
          </button>
          <button
            onClick={() => setActiveTab('client')}
            className={`flex-1 py-2 px-3 rounded-xl transition-all flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
              activeTab === 'client'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-500 hover:text-slate-900'
            }`}
          >
            <CloudUpload className="w-3.5 h-3.5 text-sky-600" />
            <span>Firestore Validation</span>
          </button>
        </div>

        {/* Status Banner */}
        {statusBanner && (
          <div
            data-testid={`sync-status-${statusBanner.kind}`}
            className={`mb-4 p-3.5 rounded-2xl border text-xs flex items-center gap-2.5 ${
              statusBanner.kind === 'firestore_uploaded'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                : statusBanner.kind === 'local_saved'
                ? 'bg-amber-50 border-amber-200 text-amber-950'
                : statusBanner.kind === 'validated_only'
                ? 'bg-sky-50 border-sky-200 text-sky-950'
                : 'bg-rose-50 border-rose-200 text-rose-800'
            }`}
          >
            {statusBanner.kind === 'error' ? (
              <XCircle className="w-4 h-4 text-rose-600 shrink-0" />
            ) : statusBanner.kind === 'local_saved' || statusBanner.kind === 'validated_only' ? (
              <AlertTriangle className="w-4 h-4 text-amber-600 shrink-0" />
            ) : (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            )}
            <span className="font-medium">{statusBanner.message}</span>
          </div>
        )}

        {/* TAB 1: Local Browser Cache Sync */}
        {activeTab === 'quick' && (
          <div className="space-y-4">
            <div className="p-4 rounded-2xl bg-amber-50/70 border border-amber-200/80">
              <h3 className="text-sm font-bold text-amber-950 mb-1 flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#D4AF37]" />
                <span>Local Browser Catalog Cache Activation</span>
              </h3>
              <p className="text-xs text-amber-900/80 leading-relaxed">
                Updates this browser&apos;s localStorage catalog cache with all <strong>{rawProducts.length} catalog products</strong> (sanitized metadata and estimated reference prices; unverified merchant and placeholder URLs stripped). Does <strong>not</strong> write to Firestore.
              </p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center text-xs">
              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                <div className="text-base font-bold text-slate-900">{rawProducts.length}</div>
                <div className="text-[10px] text-slate-500">Products</div>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                <div className="text-base font-bold text-slate-900">{uniqueBrandCount}</div>
                <div className="text-[10px] text-slate-500">Brands</div>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                <div className="text-base font-bold text-slate-900">
                  {samplePricedCount}/{rawProducts.length}
                </div>
                <div className="text-[10px] text-slate-500">With Sample Prices</div>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                <div className="text-base font-bold text-slate-900">Sanitized</div>
                <div className="text-[10px] text-slate-500">Merchant Links Pending</div>
              </div>
            </div>

            <button
              onClick={handleQuickSync}
              disabled={isProcessing}
              className="w-full py-3.5 rounded-2xl bg-[#0A1128] hover:bg-slate-800 text-white font-bold text-xs shadow-lg hover:shadow-xl transition-all flex items-center justify-center gap-2 cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 text-[#D4AF37] ${isProcessing ? 'animate-spin' : ''}`} />
              <span>{isProcessing ? 'Saving Locally...' : 'Save 109 Products to Local Browser Cache'}</span>
            </button>
          </div>
        )}

        {/* TAB 2: Node.js Admin SDK Script Instructions */}
        {activeTab === 'admin' && (
          <div className="space-y-4">
            <div className="p-4 rounded-2xl bg-blue-50/70 border border-blue-200 text-xs text-blue-950 space-y-2">
              <div className="font-bold text-sm text-blue-900 flex items-center gap-1.5">
                <Terminal className="w-4 h-4 text-blue-600" />
                <span>Automated Node.js Firebase Admin Script</span>
              </div>
              <p className="text-blue-900/80">
                We generated a turnkey script in your project at <code className="font-mono bg-blue-100/70 px-1.5 py-0.5 rounded text-blue-950">scripts/upload-products-admin.js</code>. It parses all 109 items, maps both camelCase and snake_case properties, and uses Firestore <code className="font-mono font-semibold">db.batch()</code> for atomic writes.
              </p>
            </div>

            <div className="space-y-2 text-xs">
              <div className="font-semibold text-slate-700">3 Easy Steps to Run:</div>
              <ol className="list-decimal list-inside space-y-1.5 text-slate-600 pl-1">
                <li>
                  Go to <strong>Firebase Console &rarr; Project Settings &rarr; Service Accounts</strong>.
                </li>
                <li>
                  Click <strong>"Generate new private key"</strong> and save the file as <code className="font-mono bg-slate-100 px-1 py-0.5 rounded text-slate-800">serviceAccountKey.json</code> in this project root.
                </li>
                <li>Run the upload command in your terminal:</li>
              </ol>

              {/* Terminal Snippet */}
              <div className="relative rounded-2xl bg-slate-950 text-slate-100 p-3.5 font-mono text-xs flex items-center justify-between gap-2 border border-slate-800 shadow-inner">
                <span className="text-emerald-400 select-all min-w-0 flex-1 overflow-x-auto whitespace-nowrap no-scrollbar">$ {adminCliCommand}</span>
                <button
                  onClick={handleCopyCli}
                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors cursor-pointer shrink-0"
                  title="Copy command"
                >
                  {copiedCmd ? <Check className="w-4 h-4 text-emerald-400" /> : <Copy className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div className="pt-2 flex items-center justify-between text-[11px] text-slate-500 border-t border-slate-100">
              <span>Collection Target: <strong>'products'</strong></span>
              <span className="text-emerald-600 font-medium">Batch limit: 450 per request</span>
            </div>
          </div>
        )}

        {/* TAB 3: Client Web SDK Validation & Status */}
        {activeTab === 'client' && (
          <div className="space-y-4">
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 text-xs text-slate-700 space-y-2">
              <div className="font-bold text-sm text-slate-900 flex items-center gap-1.5">
                <CloudUpload className="w-4 h-4 text-sky-600" />
                <span>Validate Canonical Firestore Payloads (Read-Only Check)</span>
              </div>
              <p className="text-slate-600 leading-relaxed">
                Verifies your signed-in, email-verified Firebase administrator session for Firestore database <code className="font-mono text-slate-800">{FIRESTORE_DATABASE_ID}</code> and validates all {rawProducts.length} canonical payloads. Browser-side Firestore writes are locked in validation-only mode.
              </p>
            </div>

            {uploadLog.length > 0 && (
              <div className="max-h-28 overflow-y-auto p-2.5 rounded-xl bg-slate-900 text-slate-200 font-mono text-[10px] space-y-1 border border-slate-800">
                {uploadLog.map((log, i) => (
                  <div key={i} className="leading-tight">&bull; {log}</div>
                ))}
              </div>
            )}

            <button
              onClick={handleClientFirestoreUpload}
              disabled={isProcessing}
              className="w-full py-3.5 rounded-2xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer"
            >
              <CloudUpload className="w-4 h-4" />
              <span>{isProcessing ? 'Validating Payloads...' : 'Validate Payloads (No Firestore Write)'}</span>
            </button>
          </div>
        )}

        {/* Footer */}
        <div className="mt-6 pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500">
          <span className="flex flex-wrap items-center gap-1 min-w-0">
            <Layers className="w-3.5 h-3.5 text-[#D4AF37] shrink-0" />
            <span>Source file:</span> <span className="font-mono text-slate-700 break-all">products_images_real_updated_final...json</span>
          </span>
          <button
            onClick={onClose}
            className="px-4 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 font-semibold cursor-pointer shrink-0"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
