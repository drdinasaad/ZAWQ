import React, { useState } from 'react';
import {
  X,
  Database,
  CloudUpload,
  CheckCircle2,
  Terminal,
  Copy,
  Check,
  Sparkles,
  RefreshCw,
  ExternalLink,
  Layers,
  ArrowRight
} from 'lucide-react';
import confetti from 'canvas-confetti';
import {
  syncProductsToLocalCatalog,
  uploadProductsToFirestoreClient,
  convertRawJsonToAppProducts
} from '../services/firebaseUploader';

interface FirebaseSyncModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (count: number) => void;
}

export const FirebaseSyncModal: React.FC<FirebaseSyncModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
}) => {
  const [activeTab, setActiveTab] = useState<'quick' | 'client' | 'admin'>('quick');
  const [isProcessing, setIsProcessing] = useState(false);
  const [progress, setProgress] = useState({ current: 0, total: 109, lastItem: '' });
  const [copiedCmd, setCopiedCmd] = useState(false);
  const [firebaseConfigText, setFirebaseConfigText] = useState('');
  const [uploadLog, setUploadLog] = useState<string[]>([]);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  if (!isOpen) return null;

  const rawProducts = convertRawJsonToAppProducts();

  const handleQuickSync = () => {
    setIsProcessing(true);
    try {
      const res = syncProductsToLocalCatalog();
      confetti({
        particleCount: 80,
        spread: 70,
        origin: { y: 0.6 },
        colors: ['#D4AF37', '#F3E5AB', '#10B981'],
      });
      setStatusMessage(`Successfully imported all ${res.count} products into your live catalog and local cache!`);
      onSuccess(res.count);
    } catch (e) {
      setStatusMessage(`Sync error: ${e instanceof Error ? e.message : String(e)}`);
    } finally {
      setIsProcessing(false);
    }
  };

  const handleClientFirestoreUpload = async () => {
    setIsProcessing(true);
    setUploadLog(['Starting client-side Firestore batch upload...']);

    try {
      // Check if user has entered custom config or if existing app config is present
      const { initializeApp, getApps } = await import('firebase/app');
      const { getFirestore } = await import('firebase/firestore');

      let app;
      if (firebaseConfigText.trim()) {
        const parsed = JSON.parse(firebaseConfigText);
        app = initializeApp(parsed, `zawq-admin-${Date.now()}`);
        setUploadLog((prev) => [...prev, 'Initialized Firebase app from provided credentials.']);
      } else {
        const existing = getApps();
        if (existing.length > 0) {
          app = existing[0];
          setUploadLog((prev) => [...prev, 'Using active Firebase application instance.']);
        } else {
          // If no config provided, run local sync and prompt
          setUploadLog((prev) => [
            ...prev,
            'No Firebase client config detected. Please paste your firebaseConfig JSON or use the Node.js Admin script.'
          ]);
          setIsProcessing(false);
          return;
        }
      }

      const db = getFirestore(app);
      setUploadLog((prev) => [...prev, `Uploading ${rawProducts.length} items to 'products' collection in batches of 400...`]);

      const res = await uploadProductsToFirestoreClient(db, (current, total, lastItem) => {
        setProgress({ current, total, lastItem });
        setUploadLog((prev) => [...prev, `[Batch committed] ${current}/${total}: ${lastItem}`]);
      });

      confetti({
        particleCount: 100,
        spread: 80,
        origin: { y: 0.5 },
      });

      setStatusMessage(`Successfully uploaded ${res.totalUploaded} products directly to Firestore 'products' collection!`);
      onSuccess(res.totalUploaded);
    } catch (err) {
      setUploadLog((prev) => [...prev, `Error: ${err instanceof Error ? err.message : String(err)}`]);
      setStatusMessage(`Upload failed. See log below or use the Node.js Admin script.`);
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
        className="relative w-full max-w-2xl rounded-3xl bg-white border border-slate-200 shadow-2xl p-6 text-slate-800 animate-in zoom-in-95 duration-200 my-auto"
      >
        {/* Close Button */}
        <button
          onClick={onClose}
          className="absolute top-5 right-5 p-2 rounded-full text-slate-400 hover:text-slate-700 hover:bg-slate-100 transition-colors cursor-pointer"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Header */}
        <div className="flex items-center gap-3 mb-5">
          <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center text-[#D4AF37]">
            <Database className="w-6 h-6" />
          </div>
          <div>
            <div className="flex items-center gap-2">
              <h2 className="text-xl font-bold font-serif-brand text-slate-900">
                Products Uploader & Sync
              </h2>
              <span className="px-2 py-0.5 rounded-full text-[10px] font-bold bg-amber-100 text-amber-800">
                {rawProducts.length} Products Found
              </span>
            </div>
            <p className="text-xs text-slate-500">
              Upload all 90+ real products from your JSON file into your Firebase Firestore <span className="font-mono text-slate-700">'products'</span> collection and live catalog.
            </p>
          </div>
        </div>

        {/* Tab Switcher */}
        <div className="flex items-center gap-1.5 p-1 bg-slate-100 rounded-2xl mb-5 text-xs font-semibold">
          <button
            onClick={() => setActiveTab('quick')}
            className={`flex-1 py-2 px-3 rounded-xl transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
              activeTab === 'quick'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-500 hover:text-slate-900'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 text-[#D4AF37]" />
            <span>1-Click Catalog Sync</span>
          </button>
          <button
            onClick={() => setActiveTab('admin')}
            className={`flex-1 py-2 px-3 rounded-xl transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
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
            className={`flex-1 py-2 px-3 rounded-xl transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
              activeTab === 'client'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-500 hover:text-slate-900'
            }`}
          >
            <CloudUpload className="w-3.5 h-3.5 text-emerald-600" />
            <span>Client Web SDK</span>
          </button>
        </div>

        {/* Success / Status Banner */}
        {statusMessage && (
          <div className="mb-4 p-3.5 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs flex items-center gap-2.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span className="font-medium">{statusMessage}</span>
          </div>
        )}

        {/* TAB 1: 1-Click Instant Local/Live Sync */}
        {activeTab === 'quick' && (
          <div className="space-y-4">
            <div className="p-4 rounded-2xl bg-amber-50/70 border border-amber-200/80">
              <h3 className="text-sm font-bold text-amber-950 mb-1 flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[#D4AF37]" />
                <span>Instant App Catalog Activation</span>
              </h3>
              <p className="text-xs text-amber-900/80 leading-relaxed">
                Immediately updates the application's catalog with all <strong>{rawProducts.length} real products</strong> (La Roche-Posay, Kiehl's, SKIN1004, Dior, Chanel, Lattafa, COSRX, Beauty of Joseon, etc.) including high-res photos, 2ml sample prices, full prices in EGP, and affiliate store links.
              </p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-center text-xs">
              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                <div className="text-base font-bold text-slate-900">{rawProducts.length}</div>
                <div className="text-[10px] text-slate-500">Products</div>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                <div className="text-base font-bold text-slate-900">45+</div>
                <div className="text-[10px] text-slate-500">Luxury Brands</div>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                <div className="text-base font-bold text-slate-900">100%</div>
                <div className="text-[10px] text-slate-500">Real Sample Prices</div>
              </div>
              <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                <div className="text-base font-bold text-slate-900">Amazon & Noon</div>
                <div className="text-[10px] text-slate-500">Affiliate Links</div>
              </div>
            </div>

            <button
              onClick={handleQuickSync}
              disabled={isProcessing}
              className="w-full py-3.5 rounded-2xl bg-[#0A1128] hover:bg-slate-800 text-white font-bold text-xs shadow-lg hover:shadow-xl transition-all flex items-center justify-center gap-2 cursor-pointer"
            >
              <RefreshCw className={`w-4 h-4 text-[#D4AF37] ${isProcessing ? 'animate-spin' : ''}`} />
              <span>{isProcessing ? 'Syncing Catalog...' : '⚡ Sync 109 Products to Live Catalog Now'}</span>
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
              <div className="relative rounded-2xl bg-slate-950 text-slate-100 p-3.5 font-mono text-xs flex items-center justify-between border border-slate-800 shadow-inner">
                <span className="text-emerald-400 select-all">$ {adminCliCommand}</span>
                <button
                  onClick={handleCopyCli}
                  className="p-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 hover:text-white transition-colors cursor-pointer"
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

        {/* TAB 3: Client Web SDK Uploader */}
        {activeTab === 'client' && (
          <div className="space-y-4">
            <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 text-xs text-slate-700 space-y-2">
              <div className="font-bold text-sm text-slate-900 flex items-center gap-1.5">
                <CloudUpload className="w-4 h-4 text-emerald-600" />
                <span>Upload from Browser via Firebase Client SDK</span>
              </div>
              <p className="text-slate-600 leading-relaxed">
                Paste your web app Firebase configuration below (from Firebase Console &rarr; Project Settings &rarr; General &rarr; Your apps &rarr; SDK setup and configuration).
              </p>
            </div>

            <div className="space-y-1.5">
              <label className="text-[11px] font-semibold text-slate-700">
                Firebase Web Config JSON (optional if already initialized):
              </label>
              <textarea
                value={firebaseConfigText}
                onChange={(e) => setFirebaseConfigText(e.target.value)}
                placeholder={`{\n  "apiKey": "AIzaSy...",\n  "authDomain": "zawq.firebaseapp.com",\n  "projectId": "zawq-XXXX",\n  "storageBucket": "zawq.appspot.com"\n}`}
                className="w-full h-24 p-3 rounded-xl border border-slate-200 font-mono text-[11px] focus:outline-none focus:border-[#D4AF37] bg-white text-slate-800"
              />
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
              className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-emerald-600 to-teal-700 hover:brightness-110 text-white font-bold text-xs shadow-md transition-all flex items-center justify-center gap-2 cursor-pointer"
            >
              <CloudUpload className={`w-4 h-4 ${isProcessing ? 'animate-bounce' : ''}`} />
              <span>{isProcessing ? 'Uploading in Batches...' : 'Start Browser Upload to Firestore'}</span>
            </button>
          </div>
        )}

        {/* Footer */}
        <div className="mt-6 pt-4 border-t border-slate-100 flex items-center justify-between text-xs text-slate-500">
          <span className="flex items-center gap-1">
            <Layers className="w-3.5 h-3.5 text-[#D4AF37]" />
            Source file: <span className="font-mono text-slate-700">products_images_real_updated_final...json</span>
          </span>
          <button
            onClick={onClose}
            className="px-4 py-1.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 font-semibold cursor-pointer"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
