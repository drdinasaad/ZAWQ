export type CameraErrorCode =
  | 'INSECURE_CONTEXT'
  | 'CAMERA_UNAVAILABLE'
  | 'PERMISSION_DENIED'
  | 'DEVICE_NOT_FOUND'
  | 'CAMERA_BUSY'
  | 'PLAYBACK_RESTRICTED'
  | 'POLICY_BLOCKED'
  | 'STREAM_FAILED';

export interface CameraErrorInfo {
  errorCode: CameraErrorCode;
  messageEn: string;
  messageAr: string;
}

export const REAR_CAMERA_CONSTRAINTS: MediaStreamConstraints = {
  video: {
    facingMode: { ideal: 'environment' },
    width: { ideal: 1280 },
    height: { ideal: 720 },
  },
  audio: false,
};

export interface CameraEnvironmentCheckResult {
  supported: boolean;
  errorCode?: CameraErrorCode;
  messageEn?: string;
  messageAr?: string;
}

export function checkCameraEnvironmentSupport(
  win: { isSecureContext?: boolean } | undefined =
    typeof window !== 'undefined' ? window : undefined,
  nav: { mediaDevices?: { getUserMedia?: unknown } } | undefined =
    typeof navigator !== 'undefined' ? navigator : undefined
): CameraEnvironmentCheckResult {
  if (win && win.isSecureContext === false) {
    return {
      supported: false,
      errorCode: 'INSECURE_CONTEXT',
      messageEn:
        'Live camera access requires a secure HTTPS connection. Please upload a shelf photo from your device instead.',
      messageAr:
        'تشغيل الكاميرا المباشرة يتطلب اتصالاً آمناً (HTTPS). يمكنكِ رفع صورة من جهازكِ بدلاً من ذلك.',
    };
  }

  if (
    !nav ||
    !nav.mediaDevices ||
    typeof nav.mediaDevices.getUserMedia !== 'function'
  ) {
    return {
      supported: false,
      errorCode: 'CAMERA_UNAVAILABLE',
      messageEn:
        'Live camera access is unavailable in this browser or device. Please upload a shelf photo from your device.',
      messageAr:
        'الوصول إلى الكاميرا المباشرة غير متاح في هذا المتصفح أو الجهاز. يمكنكِ رفع صورة من جهازكِ.',
    };
  }

  return { supported: true };
}

export function classifyCameraError(
  err: unknown,
  context: 'acquire' | 'playback' = 'acquire'
): CameraErrorInfo {
  const errObj = err as { name?: unknown; message?: unknown } | null | undefined;
  const name = typeof errObj?.name === 'string' ? errObj.name : '';
  const message = typeof errObj?.message === 'string' ? errObj.message : '';
  const lower = `${name} ${message}`.toLowerCase();

  if (context === 'playback') {
    if (name === 'NotAllowedError' || lower.includes('notallowed')) {
      return {
        errorCode: 'PLAYBACK_RESTRICTED',
        messageEn:
          'Browser playback settings prevented the live camera preview from starting. Allow media playback or upload a shelf photo instead.',
        messageAr:
          'إعدادات المتصفح منعت تشغيل معاينة الكاميرا المباشرة. يرجى السماح بالتشغيل أو رفع صورة من جهازكِ.',
      };
    }
    return {
      errorCode: 'STREAM_FAILED',
      messageEn:
        'Could not start the live camera preview. Please try again or upload a shelf photo.',
      messageAr:
        'تعذر بدء معاينة الكاميرا المباشرة. يرجى المحاولة مرة أخرى أو رفع صورة من جهازكِ.',
    };
  }

  if (
    name === 'NotAllowedError' ||
    name === 'PermissionDeniedError' ||
    (name === 'SecurityError' && lower.includes('permission'))
  ) {
    return {
      errorCode: 'PERMISSION_DENIED',
      messageEn:
        'Camera permission was denied. Allow camera access in your browser settings and retry, or upload a shelf photo.',
      messageAr:
        'تم رفض إذن الكاميرا. يرجى السماح بالوصول للكاميرا من إعدادات المتصفح والمحاولة مجدداً، أو رفع صورة من جهازكِ.',
    };
  }

  if (name === 'SecurityError') {
    return {
      errorCode: 'POLICY_BLOCKED',
      messageEn:
        'Camera access is blocked by browser security or frame settings. Please upload a shelf photo instead.',
      messageAr:
        'الوصول إلى الكاميرا محظور بسبب إعدادات الأمان في المتصفح. يمكنكِ رفع صورة من جهازكِ بدلاً من ذلك.',
    };
  }

  if (
    name === 'NotFoundError' ||
    name === 'DevicesNotFoundError' ||
    name === 'OverconstrainedError'
  ) {
    return {
      errorCode: 'DEVICE_NOT_FOUND',
      messageEn:
        'No compatible camera was found on this device. Please upload a shelf photo from your device.',
      messageAr:
        'لم يتم العثور على كاميرا متوافقة على هذا الجهاز. يرجى رفع صورة من جهازكِ.',
    };
  }

  if (
    name === 'NotReadableError' ||
    name === 'TrackStartError' ||
    name === 'AbortError'
  ) {
    return {
      errorCode: 'CAMERA_BUSY',
      messageEn:
        'The camera is busy or could not be started. Close other apps using the camera and retry, or upload a photo.',
      messageAr:
        'الكاميرا مشغولة أو تعذر تشغيلها. أغلقي التطبيقات الأخرى التي تستخدم الكاميرا وأعيدي المحاولة، أو ارفعي صورة.',
    };
  }

  return {
    errorCode: 'CAMERA_UNAVAILABLE',
    messageEn:
      'Camera access is unavailable right now. You can upload a shelf photo from your device.',
    messageAr:
      'تعذر الوصول إلى الكاميرا حالياً. يمكنكِ رفع صورة من جهازكِ.',
  };
}

export interface MinimalMediaTrack {
  stop: () => void;
}

export interface MinimalMediaStream {
  getTracks: () => MinimalMediaTrack[];
}

export function stopMediaStreamTracks(
  stream: MinimalMediaStream | null | undefined
): void {
  if (!stream || typeof stream.getTracks !== 'function') return;
  try {
    const tracks = stream.getTracks();
    if (!Array.isArray(tracks)) return;
    for (const track of tracks) {
      try {
        if (track && typeof track.stop === 'function') {
          track.stop();
        }
      } catch {
        // Ignore individual track stop errors during cleanup
      }
    }
  } catch {
    // Ignore stream inspection errors during cleanup
  }
}

export function isVideoElementReadyForCapture(
  video:
    | { readyState?: number; videoWidth?: number; videoHeight?: number }
    | null
    | undefined
): boolean {
  if (!video) return false;
  const readyState = typeof video.readyState === 'number' ? video.readyState : 0;
  const videoWidth = typeof video.videoWidth === 'number' ? video.videoWidth : 0;
  const videoHeight =
    typeof video.videoHeight === 'number' ? video.videoHeight : 0;
  return readyState >= 2 && videoWidth > 0 && videoHeight > 0;
}

export interface AttachVideoElementLike {
  srcObject: unknown;
  play: () => Promise<void> | void;
}

export interface AttachStreamOutcome {
  ok: boolean;
  aborted?: boolean;
  errorCode?: CameraErrorCode;
  messageEn?: string;
  messageAr?: string;
}

export async function attachMediaStreamToVideo(
  video: AttachVideoElementLike,
  stream: unknown
): Promise<AttachStreamOutcome> {
  try {
    if (video.srcObject !== stream) {
      video.srcObject = stream;
    }
    const playResult = video.play();
    if (playResult && typeof (playResult as Promise<void>).then === 'function') {
      await playResult;
    }
    return { ok: true };
  } catch (err) {
    const errName =
      err && typeof err === 'object' && 'name' in err
        ? String((err as { name?: unknown }).name || '')
        : '';
    if (errName === 'AbortError') {
      return { ok: false, aborted: true };
    }
    const classified = classifyCameraError(err, 'playback');
    return {
      ok: false,
      errorCode: classified.errorCode,
      messageEn: classified.messageEn,
      messageAr: classified.messageAr,
    };
  }
}
