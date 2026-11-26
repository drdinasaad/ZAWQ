export const SUPPORTED_IMAGE_MIME_TYPES = [
  'image/jpeg',
  'image/png',
  'image/webp',
] as const;

export type SupportedImageMime = (typeof SUPPORTED_IMAGE_MIME_TYPES)[number];

export const MAX_DECODED_IMAGE_BYTES = 6 * 1024 * 1024; // 6 MB

const SUPPORTED_MIME_SET = new Set<string>(SUPPORTED_IMAGE_MIME_TYPES);

export interface ValidatedImageResult {
  ok: true;
  mimeType: SupportedImageMime;
  base64Data: string;
  byteLength: number;
}

export interface InvalidImageResult {
  ok: false;
  status: 400 | 413 | 415;
  error:
    | 'IMAGE_REQUIRED'
    | 'UNSUPPORTED_IMAGE_TYPE'
    | 'INVALID_IMAGE_BASE64'
    | 'IMAGE_TOO_LARGE'
    | 'INVALID_IMAGE_SIGNATURE'
    | 'IMAGE_MIME_MISMATCH';
  messageEn: string;
  messageAr: string;
}

export type ImageValidationOutcome = ValidatedImageResult | InvalidImageResult;

export function detectImageMimeFromBuffer(buf: Buffer): SupportedImageMime | null {
  // JPEG: FF D8 FF
  if (buf.length >= 3 && buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) {
    return 'image/jpeg';
  }

  // PNG: 89 50 4E 47 0D 0A 1A 0A
  if (
    buf.length >= 8 &&
    buf[0] === 0x89 &&
    buf[1] === 0x50 &&
    buf[2] === 0x4e &&
    buf[3] === 0x47 &&
    buf[4] === 0x0d &&
    buf[5] === 0x0a &&
    buf[6] === 0x1a &&
    buf[7] === 0x0a
  ) {
    return 'image/png';
  }

  // WebP: RIFF....WEBP
  if (
    buf.length >= 12 &&
    buf[0] === 0x52 &&
    buf[1] === 0x49 &&
    buf[2] === 0x46 &&
    buf[3] === 0x46 &&
    buf[8] === 0x57 &&
    buf[9] === 0x45 &&
    buf[10] === 0x42 &&
    buf[11] === 0x50
  ) {
    return 'image/webp';
  }

  return null;
}

function estimateBase64DecodedBytes(cleanedBase64: string): number {
  const padding = cleanedBase64.endsWith('==') ? 2 : cleanedBase64.endsWith('=') ? 1 : 0;
  return Math.floor((cleanedBase64.length * 3) / 4) - padding;
}

export function validateShelfImagePayload(input: {
  imageBase64: unknown;
  mimeType?: unknown;
}): ImageValidationOutcome {
  if (typeof input.imageBase64 !== 'string') {
    return {
      ok: false,
      status: 400,
      error: 'IMAGE_REQUIRED',
      messageEn: 'Please provide an uploaded or captured shelf photo for analysis.',
      messageAr: 'يرجى التقاط أو رفع صورة لرف المنتجات لإجراء التحليل.',
    };
  }

  const trimmedRaw = input.imageBase64.trim();
  if (!trimmedRaw) {
    return {
      ok: false,
      status: 400,
      error: 'IMAGE_REQUIRED',
      messageEn: 'Please provide an uploaded or captured shelf photo for analysis.',
      messageAr: 'يرجى التقاط أو رفع صورة لرف المنتجات لإجراء التحليل.',
    };
  }

  let dataUrlMime: string | null = null;
  let base64Payload = trimmedRaw;

  if (trimmedRaw.toLowerCase().startsWith('data:')) {
    const commaIdx = trimmedRaw.indexOf(',');
    if (commaIdx === -1) {
      return {
        ok: false,
        status: 400,
        error: 'INVALID_IMAGE_BASE64',
        messageEn: 'Malformed image data URL.',
        messageAr: 'صيغة بيانات الصورة غير صالحة.',
      };
    }
    const header = trimmedRaw.slice(5, commaIdx); // after 'data:'
    const base64MarkerMatch = /^([^;]+);base64$/i.exec(header);
    if (!base64MarkerMatch) {
      return {
        ok: false,
        status: 415,
        error: 'UNSUPPORTED_IMAGE_TYPE',
        messageEn: 'Only base64-encoded JPEG, PNG, or WebP images are supported.',
        messageAr: 'يتم دعم صور JPEG وPNG وWebP فقط.',
      };
    }
    dataUrlMime = base64MarkerMatch[1].trim().toLowerCase();
    base64Payload = trimmedRaw.slice(commaIdx + 1);
    if (!SUPPORTED_MIME_SET.has(dataUrlMime)) {
      return {
        ok: false,
        status: 415,
        error: 'UNSUPPORTED_IMAGE_TYPE',
        messageEn: 'Unsupported image format. Please use JPEG, PNG, or WebP.',
        messageAr: 'صيغة الصورة غير مدعومة. يرجى استخدام JPEG أو PNG أو WebP.',
      };
    }
  }

  let explicitMime: string | null = null;
  if (input.mimeType !== undefined) {
    if (typeof input.mimeType !== 'string' || !SUPPORTED_MIME_SET.has(input.mimeType.trim().toLowerCase())) {
      return {
        ok: false,
        status: 415,
        error: 'UNSUPPORTED_IMAGE_TYPE',
        messageEn: 'Unsupported image format. Please use JPEG, PNG, or WebP.',
        messageAr: 'صيغة الصورة غير مدعومة. يرجى استخدام JPEG أو PNG أو WebP.',
      };
    }
    explicitMime = input.mimeType.trim().toLowerCase();
  }

  if (dataUrlMime && explicitMime && dataUrlMime !== explicitMime) {
    return {
      ok: false,
      status: 400,
      error: 'IMAGE_MIME_MISMATCH',
      messageEn: 'Declared image MIME type does not match the image payload.',
      messageAr: 'نوع الصورة المعلن لا يتطابق مع محتوى الصورة.',
    };
  }

  const declaredMime = (dataUrlMime || explicitMime) as SupportedImageMime | null;
  if (!declaredMime) {
    return {
      ok: false,
      status: 415,
      error: 'UNSUPPORTED_IMAGE_TYPE',
      messageEn: 'Please specify a supported image type (JPEG, PNG, or WebP).',
      messageAr: 'يرجى تحديد صيغة صورة مدعومة (JPEG أو PNG أو WebP).',
    };
  }

  const cleanedBase64 = base64Payload.replace(/[\r\n\s]/g, '');
  if (!cleanedBase64) {
    return {
      ok: false,
      status: 400,
      error: 'IMAGE_REQUIRED',
      messageEn: 'Please provide an uploaded or captured shelf photo for analysis.',
      messageAr: 'يرجى التقاط أو رفع صورة لرف المنتجات لإجراء التحليل.',
    };
  }

  if (cleanedBase64.length % 4 !== 0 || !/^[A-Za-z0-9+/]+={0,2}$/.test(cleanedBase64)) {
    return {
      ok: false,
      status: 400,
      error: 'INVALID_IMAGE_BASE64',
      messageEn: 'Invalid base64 image encoding.',
      messageAr: 'ترميز الصورة غير صالح.',
    };
  }

  if (estimateBase64DecodedBytes(cleanedBase64) > MAX_DECODED_IMAGE_BYTES) {
    return {
      ok: false,
      status: 413,
      error: 'IMAGE_TOO_LARGE',
      messageEn: 'Image file exceeds the 6 MB maximum limit.',
      messageAr: 'حجم الصورة يتجاوز الحد الأقصى المسموح به (6 ميجابايت).',
    };
  }

  const decodedBuffer = Buffer.from(cleanedBase64, 'base64');
  if (decodedBuffer.length === 0) {
    return {
      ok: false,
      status: 400,
      error: 'IMAGE_REQUIRED',
      messageEn: 'Image payload cannot be empty.',
      messageAr: 'بيانات الصورة فارغة.',
    };
  }

  if (decodedBuffer.length > MAX_DECODED_IMAGE_BYTES) {
    return {
      ok: false,
      status: 413,
      error: 'IMAGE_TOO_LARGE',
      messageEn: 'Image file exceeds the 6 MB maximum limit.',
      messageAr: 'حجم الصورة يتجاوز الحد الأقصى المسموح به (6 ميجابايت).',
    };
  }

  const detectedMime = detectImageMimeFromBuffer(decodedBuffer);
  if (!detectedMime) {
    return {
      ok: false,
      status: 400,
      error: 'INVALID_IMAGE_SIGNATURE',
      messageEn: 'The uploaded file is not a valid JPEG, PNG, or WebP image.',
      messageAr: 'الملف المرفق ليس صورة JPEG أو PNG أو WebP صالحة.',
    };
  }

  if (detectedMime !== declaredMime) {
    return {
      ok: false,
      status: 400,
      error: 'IMAGE_MIME_MISMATCH',
      messageEn: 'Image file signature does not match the declared MIME type.',
      messageAr: 'توقيع ملف الصورة لا يتطابق مع النوع المعلن.',
    };
  }

  return {
    ok: true,
    mimeType: declaredMime,
    base64Data: cleanedBase64,
    byteLength: decodedBuffer.length,
  };
}
