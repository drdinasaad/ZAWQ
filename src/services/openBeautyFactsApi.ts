import type { OpenBeautyFactsLookupResult } from '../shared/openBeautyFactsTypes';
import type { AuthTokenSourceUser } from './apiClient';
import { auth } from './firebase';

export interface OpenBeautyFactsApiClientDeps {
  getCurrentUser: () => AuthTokenSourceUser | null;
  fetchImpl: typeof fetch;
}

export interface OpenBeautyFactsApiResponse {
  ok: boolean;
  status: number;
  authRequired: boolean;
  adminRequired: boolean;
  errorCode?: string;
  messageEn?: string;
  messageAr?: string;
  retryAfterSeconds?: number;
  data: OpenBeautyFactsLookupResult | null;
}

const defaultDeps: OpenBeautyFactsApiClientDeps = {
  getCurrentUser: () => auth.currentUser,
  fetchImpl: (...args) => fetch(...args),
};

async function safeParseJson<T>(response: Response): Promise<T | null> {
  try {
    const rawText = await response.text();
    if (!rawText || !rawText.trim()) {
      return null;
    }
    return JSON.parse(rawText) as T;
  } catch {
    return null;
  }
}

export async function lookupOpenBeautyFactsByBarcodeWithDeps(
  barcode: string,
  deps: OpenBeautyFactsApiClientDeps,
  options?: { excludeProductId?: string; signal?: AbortSignal }
): Promise<OpenBeautyFactsApiResponse> {
  const user = deps.getCurrentUser();
  if (!user || user.isAnonymous || !user.uid) {
    return {
      ok: false,
      status: 401,
      authRequired: true,
      adminRequired: false,
      errorCode: 'AUTH_REQUIRED',
      messageEn: 'Sign in with a verified administrator account to look up barcodes.',
      messageAr: 'يرجى تسجيل الدخول بحساب مدير موثق للبحث بالباركود.',
      data: null,
    };
  }

  let token: string;
  try {
    token = await user.getIdToken(false);
  } catch {
    return {
      ok: false,
      status: 401,
      authRequired: true,
      adminRequired: false,
      errorCode: 'AUTH_TOKEN_UNAVAILABLE',
      messageEn: 'Authentication token unavailable. Please sign in again.',
      messageAr: 'تعذر التحقق من جلسة الدخول. يرجى تسجيل الدخول مرة أخرى.',
      data: null,
    };
  }

  if (!token) {
    return {
      ok: false,
      status: 401,
      authRequired: true,
      adminRequired: false,
      errorCode: 'AUTH_TOKEN_UNAVAILABLE',
      messageEn: 'Authentication token unavailable. Please sign in again.',
      messageAr: 'تعذر التحقق من جلسة الدخول. يرجى تسجيل الدخول مرة أخرى.',
      data: null,
    };
  }

  const cleanBarcode = barcode.trim();
  const query = options?.excludeProductId
    ? `?excludeProductId=${encodeURIComponent(options.excludeProductId)}`
    : '';
  const url = `/api/admin/catalog/open-beauty-facts/${encodeURIComponent(cleanBarcode)}${query}`;

  const runFetch = (bearer: string) =>
    deps.fetchImpl(url, {
      method: 'GET',
      headers: {
        Accept: 'application/json',
        Authorization: `Bearer ${bearer}`,
      },
      signal: options?.signal,
    });

  let response: Response;
  try {
    response = await runFetch(token);
    if (response.status === 401) {
      const freshToken = await user.getIdToken(true);
      if (freshToken && freshToken !== token) {
        response = await runFetch(freshToken);
      }
    }
  } catch (err) {
    const isAbort = err instanceof Error && err.name === 'AbortError';
    return {
      ok: false,
      status: isAbort ? 504 : 502,
      authRequired: false,
      adminRequired: false,
      errorCode: isAbort ? 'REQUEST_ABORTED' : 'NETWORK_ERROR',
      messageEn: isAbort
        ? 'Barcode lookup request timed out or was cancelled.'
        : 'Network error while contacting the ZAWQ barcode lookup service.',
      messageAr: isAbort
        ? 'انتهت مهلة طلب البحث بالباركود أو تم إلغاؤه.'
        : 'تعذر الاتصال بخدمة البحث بالباركود.',
      data: null,
    };
  }

  const body = await safeParseJson<
    OpenBeautyFactsLookupResult & {
      error?: string;
      messageEn?: string;
      messageAr?: string;
      retryAfterSeconds?: number;
    }
  >(response);

  if (response.status === 401) {
    return {
      ok: false,
      status: 401,
      authRequired: true,
      adminRequired: false,
      errorCode: body?.error || 'AUTH_REQUIRED',
      messageEn: body?.messageEn || 'Please sign in again to continue.',
      messageAr: body?.messageAr || 'يرجى تسجيل الدخول مرة أخرى للمتابعة.',
      data: null,
    };
  }

  if (response.status === 403) {
    return {
      ok: false,
      status: 403,
      authRequired: false,
      adminRequired: true,
      errorCode: body?.error || 'ADMIN_REQUIRED',
      messageEn: body?.messageEn || 'Verified administrator access is required.',
      messageAr: body?.messageAr || 'يلزم صلاحية مدير موثق للبحث.',
      data: null,
    };
  }

  if (!response.ok || !body || typeof body !== 'object' || Array.isArray(body)) {
    return {
      ok: false,
      status: response.status,
      authRequired: false,
      adminRequired: false,
      errorCode: body?.error || 'OBF_LOOKUP_FAILED',
      messageEn:
        body?.messageEn || 'Open Beauty Facts lookup failed. Please try again later.',
      messageAr:
        body?.messageAr || 'تعذر إتمام البحث في Open Beauty Facts حالياً.',
      retryAfterSeconds: body?.retryAfterSeconds,
      data: null,
    };
  }

  return {
    ok: true,
    status: response.status,
    authRequired: false,
    adminRequired: false,
    data: body,
  };
}

export async function lookupOpenBeautyFactsByBarcode(
  barcode: string,
  options?: { excludeProductId?: string; signal?: AbortSignal }
): Promise<OpenBeautyFactsApiResponse> {
  return lookupOpenBeautyFactsByBarcodeWithDeps(barcode, defaultDeps, options);
}
