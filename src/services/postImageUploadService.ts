import {
  ref,
  uploadBytesResumable,
  getDownloadURL,
  deleteObject,
  type FirebaseStorage,
} from 'firebase/storage';
import { storage } from './firebase';
import {
  isLocalFirebaseStorageEmulatorUrl,
  sanitizeImageUrl,
} from './catalogSanitizer';

export const MAX_POST_IMAGE_BYTES = 5 * 1024 * 1024; // 5 MB
export const ALLOWED_POST_IMAGE_MIME_TYPES = new Set([
  'image/jpeg',
  'image/png',
  'image/webp',
]);

export interface PostImageValidationResult {
  ok: boolean;
  errorEn?: string;
  errorAr?: string;
}

export function validatePostImageFile(
  file: Pick<File, 'type' | 'size' | 'name'> | null | undefined
): PostImageValidationResult {
  if (!file) {
    return {
      ok: false,
      errorEn: 'Please choose an image file.',
      errorAr: 'يرجى اختيار ملف صورة.',
    };
  }
  const mime = typeof file.type === 'string' ? file.type.toLowerCase().trim() : '';
  if (!ALLOWED_POST_IMAGE_MIME_TYPES.has(mime)) {
    return {
      ok: false,
      errorEn: 'Only JPEG, PNG, or WebP images are supported.',
      errorAr: 'الصيغ المدعومة هي JPEG أو PNG أو WebP فقط.',
    };
  }
  if (!Number.isFinite(file.size) || file.size <= 0) {
    return {
      ok: false,
      errorEn: 'The selected image file is empty.',
      errorAr: 'ملف الصورة المختار فارغ.',
    };
  }
  if (file.size > MAX_POST_IMAGE_BYTES) {
    return {
      ok: false,
      errorEn: 'Image must be 5 MB or smaller.',
      errorAr: 'يجب أن يكون حجم الصورة 5 ميجابايت أو أقل.',
    };
  }
  return { ok: true };
}

export function isFirebaseStorageDownloadUrl(url: unknown): boolean {
  if (typeof url !== 'string') return false;
  const trimmed = url.trim();
  if (isLocalFirebaseStorageEmulatorUrl(trimmed, 1000)) {
    return true;
  }
  if (!trimmed.startsWith('https://')) return false;
  try {
    const parsed = new URL(trimmed);
    const host = parsed.hostname.toLowerCase();
    return (
      host === 'firebasestorage.googleapis.com' ||
      host.endsWith('.firebasestorage.app') ||
      host === 'storage.googleapis.com'
    );
  } catch {
    return false;
  }
}

export function sanitizeUploadedPostImageUrl(url: unknown): string {
  if (typeof url !== 'string') return '';
  const trimmed = url.trim();
  if (!trimmed || trimmed.startsWith('data:') || trimmed.startsWith('blob:')) {
    return '';
  }
  return sanitizeImageUrl(trimmed);
}

/**
 * Resizes and compresses large browser images into a JPEG/WebP Blob so uploads are fast
 * and never exceed Storage limits. Falls back cleanly to the original File if canvas is unavailable.
 */
export async function preparePostImageUploadBlob(
  file: File,
  maxDimension: number = 1440
): Promise<{ blob: Blob; contentType: string; extension: string }> {
  const originalMime = ALLOWED_POST_IMAGE_MIME_TYPES.has(file.type.toLowerCase())
    ? file.type.toLowerCase()
    : 'image/jpeg';
  const originalExt =
    originalMime === 'image/png' ? 'png' : originalMime === 'image/webp' ? 'webp' : 'jpg';

  if (typeof document === 'undefined' || typeof Image === 'undefined' || typeof URL === 'undefined') {
    return { blob: file, contentType: originalMime, extension: originalExt };
  }

  let objectUrl: string | null = null;
  try {
    objectUrl = URL.createObjectURL(file);
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Could not decode image'));
      el.src = objectUrl!;
    });

    const width = img.naturalWidth || img.width;
    const height = img.naturalHeight || img.height;
    if (!width || !height) {
      return { blob: file, contentType: originalMime, extension: originalExt };
    }

    const longest = Math.max(width, height);
    if (longest <= maxDimension && file.size <= 1.2 * 1024 * 1024) {
      return { blob: file, contentType: originalMime, extension: originalExt };
    }

    const scale = Math.min(1, maxDimension / longest);
    const targetWidth = Math.max(1, Math.round(width * scale));
    const targetHeight = Math.max(1, Math.round(height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = targetWidth;
    canvas.height = targetHeight;
    const ctx = canvas.getContext('2d');
    if (!ctx) {
      return { blob: file, contentType: originalMime, extension: originalExt };
    }
    ctx.drawImage(img, 0, 0, targetWidth, targetHeight);

    const outputMime = originalMime === 'image/webp' ? 'image/webp' : 'image/jpeg';
    const outputExt = outputMime === 'image/webp' ? 'webp' : 'jpg';
    const compressedBlob = await new Promise<Blob | null>((resolve) => {
      canvas.toBlob((b) => resolve(b), outputMime, 0.84);
    });

    if (!compressedBlob || compressedBlob.size <= 0) {
      return { blob: file, contentType: originalMime, extension: originalExt };
    }
    if (compressedBlob.size > MAX_POST_IMAGE_BYTES) {
      return { blob: file, contentType: originalMime, extension: originalExt };
    }
    return { blob: compressedBlob, contentType: outputMime, extension: outputExt };
  } catch {
    return { blob: file, contentType: originalMime, extension: originalExt };
  } finally {
    if (objectUrl) {
      try {
        URL.revokeObjectURL(objectUrl);
      } catch {
        // Ignore cleanup errors
      }
    }
  }
}

export async function uploadPostImageToStorage(params: {
  uid: string;
  postId: string;
  file: File;
  onProgress?: (percent: number) => void;
  storageInstance?: FirebaseStorage;
}): Promise<{ ok: boolean; url?: string; storagePath?: string; error?: string }> {
  const { uid, postId, file, onProgress, storageInstance = storage } = params;
  const cleanUid = (uid || '').trim();
  const cleanPostId = (postId || '').trim();
  if (!cleanUid || !cleanPostId) {
    return { ok: false, error: 'Missing user or post identifier for upload.' };
  }

  const validation = validatePostImageFile(file);
  if (!validation.ok) {
    return { ok: false, error: validation.errorEn || 'Invalid image file.' };
  }

  try {
    const prepared = await preparePostImageUploadBlob(file);
    const safeFileName = `photo-${Date.now()}.${prepared.extension}`;
    const storagePath = `feed_posts/${cleanUid}/${cleanPostId}/${safeFileName}`;
    const fileRef = ref(storageInstance, storagePath);

    onProgress?.(5);
    const task = uploadBytesResumable(fileRef, prepared.blob, {
      contentType: prepared.contentType,
      cacheControl: 'public,max-age=31536000',
    });

    await new Promise<void>((resolve, reject) => {
      task.on(
        'state_changed',
        (snapshot) => {
          if (snapshot.totalBytes > 0) {
            const pct = Math.min(99, Math.max(5, Math.round((snapshot.bytesTransferred / snapshot.totalBytes) * 100)));
            onProgress?.(pct);
          }
        },
        (err) => reject(err),
        () => resolve()
      );
    });

    const downloadUrl = await getDownloadURL(task.snapshot.ref);
    const cleanUrl = sanitizeUploadedPostImageUrl(downloadUrl);
    if (!cleanUrl) {
      return { ok: false, error: 'Uploaded image URL failed validation.' };
    }
    onProgress?.(100);
    return { ok: true, url: cleanUrl, storagePath };
  } catch (error) {
    const code =
      error && typeof error === 'object' && 'code' in error ? String((error as { code: unknown }).code) : '';
    if (code === 'storage/unauthorized') {
      return {
        ok: false,
        error: 'Upload permission denied. Please verify your email and ensure the image is <= 5 MB.',
      };
    }
    return {
      ok: false,
      error: error instanceof Error ? error.message : 'Could not upload image.',
    };
  }
}

export async function deletePostImageFromStorageByUrl(
  imageUrl: string | null | undefined,
  storageInstance: FirebaseStorage = storage
): Promise<void> {
  if (!isFirebaseStorageDownloadUrl(imageUrl)) return;
  try {
    const fileRef = ref(storageInstance, imageUrl!.trim());
    await deleteObject(fileRef);
  } catch {
    // Best-effort cleanup; ignore missing object / permission errors during rollback
  }
}

export async function deletePostImageFromStorageByPath(
  storagePath: string | null | undefined,
  storageInstance: FirebaseStorage = storage
): Promise<void> {
  const cleanPath = typeof storagePath === 'string' ? storagePath.trim() : '';
  if (!cleanPath) return;
  try {
    const fileRef = ref(storageInstance, cleanPath);
    await deleteObject(fileRef);
  } catch {
    // Best-effort cleanup; ignore missing object / permission errors during rollback
  }
}
