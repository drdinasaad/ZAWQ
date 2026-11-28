import React, { useState, useRef, useEffect } from 'react';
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
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { Product, ProductStatus } from '../types';
import { analyzeActiveConflicts } from '../services/ingredientRules';
import { postAuthenticatedJson } from '../services/apiClient';
import { auth } from '../services/firebase';
import { sanitizeImageUrl } from '../services/catalogSanitizer';

interface DetectedShelfItem {
  name: string;
  brand: string;
  category: string;
  activeIngredient?: string;
  matchedProductId?: string;
}

interface RoutineGap {
  gap: string;
  reason: string;
  urgency: 'High' | 'Medium';
}

export interface ShelfScanResult {
  detectedItems: DetectedShelfItem[];
  routineGaps: RoutineGap[];
  diagnosisSummary: string;
  recommendedProductIds: string[];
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

export function normalizeShelfScanResult(
  raw: unknown,
  trustedCatalogIds?: ReadonlySet<string>
): ShelfScanResult | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return null;
  }
  const obj = raw as Record<string, unknown>;
  if (obj.aiUnavailable === true || (typeof obj.error === 'string' && !('detectedItems' in obj))) {
    return null;
  }

  const hasUsableDetected = Array.isArray(obj.detectedItems);
  const hasUsableGaps = Array.isArray(obj.routineGaps);
  const hasUsableRecommended = Array.isArray(obj.recommendedProductIds);
  const hasUsableSummary =
    typeof obj.diagnosisSummary === 'string' && obj.diagnosisSummary.trim().length > 0;

  if (!(hasUsableDetected || hasUsableGaps || hasUsableRecommended || hasUsableSummary)) {
    return null;
  }

  const detectedItems: DetectedShelfItem[] = Array.isArray(obj.detectedItems)
    ? obj.detectedItems
        .filter((it): it is Record<string, unknown> => Boolean(it && typeof it === 'object' && !Array.isArray(it)))
        .filter((it) => {
          const hasName = typeof it.name === 'string' && it.name.trim().length > 0;
          const hasBrand = typeof it.brand === 'string' && it.brand.trim().length > 0;
          return hasName || hasBrand;
        })
        .map((it) => {
          const rawMatchedId =
            typeof it.matchedProductId === 'string' && it.matchedProductId.trim()
              ? it.matchedProductId.trim()
              : undefined;
          const safeMatchedId =
            rawMatchedId && (!trustedCatalogIds || trustedCatalogIds.has(rawMatchedId))
              ? rawMatchedId
              : undefined;
          return {
            name: typeof it.name === 'string' && it.name.trim() ? it.name.trim() : 'Unidentified Product',
            brand: typeof it.brand === 'string' && it.brand.trim() ? it.brand.trim() : 'Unknown Brand',
            category: typeof it.category === 'string' && it.category.trim() ? it.category.trim() : 'Skincare',
            activeIngredient:
              typeof it.activeIngredient === 'string' && it.activeIngredient.trim()
                ? it.activeIngredient.trim()
                : undefined,
            matchedProductId: safeMatchedId,
          };
        })
    : [];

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

  return {
    detectedItems,
    routineGaps,
    diagnosisSummary,
    recommendedProductIds,
  };
}

export function matchDetectedItemToTrustedProduct(
  rawItem: unknown,
  catalog: Product[]
): Product | undefined {
  if (!rawItem || typeof rawItem !== 'object' || Array.isArray(rawItem) || !Array.isArray(catalog)) {
    return undefined;
  }
  const item = rawItem as Partial<DetectedShelfItem>;
  if (typeof item.matchedProductId === 'string' && item.matchedProductId.trim()) {
    const direct = catalog.find((p) => p.id === item.matchedProductId);
    if (direct) return direct;
  }

  const itemNameLower = typeof item.name === 'string' ? item.name.trim().toLowerCase() : '';
  const itemBrandLower = typeof item.brand === 'string' ? item.brand.trim().toLowerCase() : '';
  if (!itemNameLower && !itemBrandLower) return undefined;

  return catalog.find((p) => {
    const prodNameLower = typeof p.name === 'string' ? p.name.trim().toLowerCase() : '';
    const prodBrandLower = typeof p.brand === 'string' ? p.brand.trim().toLowerCase() : '';
    return (
      (Boolean(itemNameLower) &&
        Boolean(prodNameLower) &&
        (prodNameLower.includes(itemNameLower) || itemNameLower.includes(prodNameLower))) ||
      (Boolean(itemBrandLower) && Boolean(prodBrandLower) && prodBrandLower.includes(itemBrandLower))
    );
  });
}

interface BathroomShelfScannerProps {
  products: Product[];
  onAddToLibrary?: (productId: string, status: ProductStatus) => void;
  onMarkOwned?: (productId: string) => void;
  onOpenProductDetail?: (product: Product) => void;
  onScanComplete?: (result: ShelfScanResult) => void;
  onContinueInAdvisor?: (result: ShelfScanResult) => void;
  language: 'en' | 'ar';
  theme: 'dark' | 'light';
  isAuthenticated?: boolean;
  onClose?: () => void;
  onOpenAuth?: () => void;
}

export const BathroomShelfScanner: React.FC<BathroomShelfScannerProps> = ({
  products,
  onAddToLibrary,
  onMarkOwned,
  onOpenProductDetail,
  onScanComplete,
  onContinueInAdvisor,
  language,
  theme,
  isAuthenticated,
  onClose,
  onOpenAuth,
}) => {
  const isDark = theme === 'dark';
  const effectiveAuthenticated =
    typeof isAuthenticated === 'boolean'
      ? isAuthenticated
      : Boolean(auth.currentUser && !auth.currentUser.isAnonymous);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [stream, setStream] = useState<MediaStream | null>(null);
  const [cameraActive, setCameraActive] = useState<boolean>(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [capturedImage, setCapturedImage] = useState<string | null>(null);
  const [isAnalyzing, setIsAnalyzing] = useState<boolean>(false);
  const [analysisStep, setAnalysisStep] = useState<string>('');
  const [scanResult, setScanResult] = useState<ShelfScanResult | null>(null);
  const [scanError, setScanError] = useState<string | null>(null);
  const [addedProductIds, setAddedProductIds] = useState<string[]>([]);
  const [allDetectedAdded, setAllDetectedAdded] = useState<boolean>(false);

  // User manual correction and selection states
  const [selectedIndices, setSelectedIndices] = useState<number[]>([]);
  const [itemStatuses, setItemStatuses] = useState<Record<number, ProductStatus>>({});
  const [showConfirmModal, setShowConfirmModal] = useState<boolean>(false);
  const [editingIdx, setEditingIdx] = useState<number | null>(null);
  const [editDraft, setEditDraft] = useState<{ brand: string; name: string; activeIngredient: string }>({
    brand: '',
    name: '',
    activeIngredient: '',
  });

  // Stop camera stream cleanly
  const stopCamera = () => {
    if (stream) {
      stream.getTracks().forEach((track) => track.stop());
      setStream(null);
    }
    setCameraActive(false);
  };

  useEffect(() => {
    return () => {
      stopCamera();
    };
  }, []);

  useEffect(() => {
    if (!effectiveAuthenticated && cameraActive) {
      stopCamera();
    }
  }, [effectiveAuthenticated, cameraActive]);

  // Start live webcam / rear camera (authenticated users only)
  const startCamera = async () => {
    if (!effectiveAuthenticated) {
      onOpenAuth?.();
      return;
    }
    try {
      setCameraError(null);
      stopCamera();

      const constraints: MediaStreamConstraints = {
        video: {
          facingMode: { ideal: 'environment' },
          width: { ideal: 1280 },
          height: { ideal: 720 },
        },
      };

      const mediaStream = await navigator.mediaDevices.getUserMedia(constraints);
      setStream(mediaStream);
      setCameraActive(true);

      if (videoRef.current) {
        videoRef.current.srcObject = mediaStream;
        videoRef.current.play().catch((e) => console.warn('Video play error:', e));
      }
    } catch (err: any) {
      console.warn('Camera access denied or unavailable:', err);
      setCameraError(
        language === 'ar'
          ? 'تعذر الوصول إلى الكاميرا. يمكنكِ رفع صورة من جهازكِ أو تجربة الرف التوضيحي.'
          : 'Camera access unavailable. You can upload a photo or use our demo vanity shelf.'
      );
      setCameraActive(false);
    }
  };

  // Capture frame from active video stream
  const capturePhoto = () => {
    if (!effectiveAuthenticated) {
      onOpenAuth?.();
      return;
    }
    if (!videoRef.current) return;
    const video = videoRef.current;
    const canvas = canvasRef.current || document.createElement('canvas');
    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 480;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    const dataUrl = canvas.toDataURL('image/jpeg', 0.85);
    setCapturedImage(dataUrl);
    stopCamera();
    analyzeShelfImage(dataUrl);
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

  // Backend shelf scanning call (requires valid authenticated session & image; removes unused imageUrl)
  const analyzeShelfImage = async (imageDataUrl: string) => {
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

    setIsAnalyzing(true);
    setScanResult(null);
    setScanError(null);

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
      const apiRes = await postAuthenticatedJson<ShelfScanResult & { messageEn?: string; messageAr?: string }>(
        '/api/ai/scan-shelf',
        {
          imageBase64: imageDataUrl,
          mimeType: declaredMime,
          language,
        },
        { language }
      );

      clearInterval(stepInterval);
      const rawData = (apiRes.data ?? {}) as Partial<ShelfScanResult> & {
        messageEn?: string;
        messageAr?: string;
      };

      if (apiRes.authRequired) {
        setScanError(
          language === 'ar'
            ? 'يرجى تسجيل الدخول لاستخدام ماسح رف المنتجات بالذكاء الاصطناعي.'
            : 'Please sign in to analyze your shelf photo with AI.'
        );
        onOpenAuth?.();
        return;
      }

      if (!apiRes.ok) {
        setScanError(
          language === 'ar'
            ? rawData.messageAr || 'عذراً، خدمة تحليل الصور بالذكاء الاصطناعي غير متاحة حالياً. يمكنكِ إضافة منتجاتكِ يدوياً من المكتبة.'
            : rawData.messageEn || 'Vision AI analysis is currently unavailable. You can still add products you already own directly in your Library.'
        );
        return;
      }

      const trustedCatalogIds = new Set(
        (Array.isArray(products) ? products : []).map((p) => p.id)
      );
      const finalResult = normalizeShelfScanResult(apiRes.data, trustedCatalogIds);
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

      confetti({
        particleCount: 70,
        spread: 60,
        origin: { y: 0.5 },
        colors: ['#D4AF37', '#10B981', '#FFFFFF'],
      });
    } catch (err) {
      clearInterval(stepInterval);
      console.warn('Shelf scan network error:', err);
      setScanError(
        language === 'ar'
          ? 'تعذر الاتصال بخدمة مسح الرف بالذكاء الاصطناعي. يرجى المحاولة مرة أخرى لاحقاً.'
          : 'Could not reach the AI shelf scanner service. Please try again later.'
      );
    } finally {
      setIsAnalyzing(false);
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

  // Add individual product to user library
  const handleAddProductToLibrary = (product: Product, status: ProductStatus = 'favorite') => {
    if (onAddToLibrary) {
      onAddToLibrary(product.id, status);
    }
    setAddedProductIds((prev) => [...prev, product.id]);
    confetti({
      particleCount: 30,
      spread: 40,
      origin: { y: 0.7 },
      colors: ['#D4AF37', '#10B981'],
    });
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

  // Explicit confirmation workflow: save only verified user-checked items and mark matched items Owned
  const handleConfirmSaveSelected = () => {
    if (!scanResult || selectedIndices.length === 0) return;

    const safeDetected = Array.isArray(scanResult.detectedItems) ? scanResult.detectedItems : [];
    const safeCatalog = Array.isArray(products) ? products : [];
    selectedIndices.forEach((idx) => {
      const item = safeDetected[idx];
      if (!item) return;
      const targetStatus = itemStatuses[idx] || 'favorite';
      const match = matchDetectedItemToTrustedProduct(item, safeCatalog);
      if (match) {
        onAddToLibrary?.(match.id, targetStatus);
        onMarkOwned?.(match.id);
      }
    });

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
            onClick={onClose}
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
                  autoPlay
                  playsInline
                  muted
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
                        {language === 'ar' ? 'ضعي عبوات المستحضرات داخل الإطار' : 'Align bottles inside frame'}
                      </span>
                    </div>
                  </div>

                  {/* Laser Scan Sweep Animation */}
                  <div className="absolute left-0 right-0 h-0.5 bg-gradient-to-r from-transparent via-[#D4AF37] to-transparent animate-pulse top-1/2 -translate-y-1/2 shadow-[0_0_15px_#D4AF37]" />
                </div>

                {/* Floating Snap Button */}
                <div className="absolute bottom-4 start-0 end-0 flex flex-wrap items-center justify-center gap-2 sm:gap-3 px-2 z-20">
                  <button
                    onClick={capturePhoto}
                    className="flex items-center gap-2 px-6 py-3 rounded-full bg-gradient-to-r from-[#D4AF37] to-[#F3E5AB] text-slate-950 font-bold text-xs sm:text-sm shadow-2xl hover:scale-105 active:scale-95 transition-all cursor-pointer font-arabic"
                  >
                    <Zap className="w-4 h-4 fill-slate-950" />
                    <span>{language === 'ar' ? 'التقاط وتحليل الرف فوراً' : 'Snap & Analyze Shelf'}</span>
                  </button>
                  <button
                    onClick={stopCamera}
                    className="p-3 rounded-full bg-slate-900/80 border border-slate-700 text-slate-300 hover:text-white cursor-pointer"
                    title="Stop Camera"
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
                  <p className="text-xs text-rose-400 bg-rose-500/10 border border-rose-500/30 p-2 rounded-xl font-arabic">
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
                onClick={startCamera}
                className="flex items-center gap-2 px-6 py-3 rounded-full bg-gradient-to-r from-[#D4AF37] to-[#C79448] text-slate-950 font-bold text-xs sm:text-sm shadow-xl shadow-[#D4AF37]/20 hover:brightness-105 active:scale-95 transition-all cursor-pointer font-arabic"
              >
                <Camera className="w-4 h-4" />
                <span>{language === 'ar' ? 'تشغيل الكاميرا المباشرة' : 'Open Live Camera'}</span>
              </button>

              <button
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
        <div className={`p-6 rounded-2xl border text-center space-y-4 animate-in fade-in duration-200 ${
          isDark ? 'bg-rose-950/20 border-rose-500/40 text-rose-200' : 'bg-rose-50 border-rose-200 text-rose-900'
        }`}>
          <AlertCircle className="w-10 h-10 text-rose-500 mx-auto" />
          <div className="space-y-1.5 max-w-md mx-auto">
            <h4 className="text-base font-bold font-arabic">
              {language === 'ar' ? 'تعذر تحليل الصورة حالياً' : 'Shelf Vision Analysis Unavailable'}
            </h4>
            <p className="text-xs leading-relaxed font-arabic opacity-90">{scanError}</p>
          </div>
          <div className="flex items-center justify-center gap-3">
            <button
              onClick={handleReset}
              className="px-5 py-2.5 rounded-xl bg-[#D4AF37] text-slate-950 font-bold text-xs cursor-pointer hover:brightness-105 font-arabic flex items-center gap-1.5"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>{language === 'ar' ? 'العودة والمحاولة لاحقاً' : 'Try Another Photo'}</span>
            </button>
          </div>
        </div>
      )}

      {/* STEP 3: SCAN RESULTS & SUGGESTED LIBRARY ADDITIONS */}
      {scanResult && !isAnalyzing && (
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
              <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-3">
                {detectedItems.map((item, idx) => {
                  const isChecked = selectedIndices.includes(idx);
                  const currentStatus = itemStatuses[idx] || 'favorite';
                  const isEditing = editingIdx === idx;

                  return (
                    <div
                      key={`detected-${idx}`}
                      className={`p-3 rounded-2xl border transition-all flex flex-col justify-between gap-2.5 ${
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
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex items-start gap-2.5 min-w-0">
                            <input
                              type="checkbox"
                              checked={isChecked}
                              onChange={() => handleToggleSelectItem(idx)}
                              className="mt-1 w-4 h-4 rounded text-[#D4AF37] accent-[#D4AF37] cursor-pointer"
                              aria-label={`Select ${item.name}`}
                            />
                            <div className="min-w-0">
                              <span className="text-[10px] font-bold text-[#8C6D1F] dark:text-[#D4AF37] uppercase tracking-wider block truncate">
                                {item.brand}
                              </span>
                              <h5 className={`text-xs font-bold truncate ${isDark ? 'text-white' : 'text-[#0A1128]'}`}>
                                {item.name}
                              </h5>
                              <p className={`text-[10px] truncate ${isDark ? 'text-slate-400' : 'text-slate-600'}`}>
                                {item.category} • {item.activeIngredient || 'Active'}
                              </p>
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

          {/* SECTION C: CURATED PRODUCTS TO COMPLETE LIBRARY & FILL GAPS */}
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
        </div>
      )}
    </div>
  );
};
