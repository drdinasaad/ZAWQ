import { auth } from './firebase';

export interface AuthTokenSourceUser {
  uid: string;
  isAnonymous?: boolean;
  getIdToken: (forceRefresh?: boolean) => Promise<string>;
}

export interface ApiClientDeps {
  getCurrentUser: () => AuthTokenSourceUser | null;
  fetchImpl: typeof fetch;
  onAuthRequired?: () => void;
}

export interface AuthenticatedApiResult<T = unknown> {
  ok: boolean;
  status: number;
  data: T | null;
  authRequired: boolean;
  errorCode?: string;
  messageEn?: string;
  messageAr?: string;
}

const defaultDeps: ApiClientDeps = {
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

function getAuthenticatedNonAnonymousUser(
  deps: ApiClientDeps
): AuthTokenSourceUser | null {
  const user = deps.getCurrentUser();
  if (!user || user.isAnonymous || !user.uid) {
    return null;
  }
  return user;
}

function buildAuthRequiredResult<T>(
  language: 'en' | 'ar' = 'en',
  errorCode = 'AUTH_REQUIRED',
  messageEn = 'Sign in to use AI-powered beauty features.',
  messageAr = 'سجلي الدخول لاستخدام ميزات الذكاء الاصطناعي.'
): AuthenticatedApiResult<T> {
  return {
    ok: false,
    status: 401,
    data: null,
    authRequired: true,
    errorCode,
    messageEn: language === 'en' ? messageEn : messageEn,
    messageAr,
  };
}

async function sendAuthenticatedJsonWithDeps<T = Record<string, unknown>>(
  method: 'POST' | 'DELETE',
  url: string,
  payload: Record<string, unknown> | undefined,
  deps: ApiClientDeps,
  options?: { language?: 'en' | 'ar'; signal?: AbortSignal; forceRefreshToken?: boolean }
): Promise<AuthenticatedApiResult<T>> {
  const language: 'en' | 'ar' =
    options?.language === 'ar' || payload?.language === 'ar' ? 'ar' : 'en';

  const user = getAuthenticatedNonAnonymousUser(deps);
  if (!user) {
    deps.onAuthRequired?.();
    return buildAuthRequiredResult<T>(language);
  }

  let token: string;
  try {
    token = await user.getIdToken(Boolean(options?.forceRefreshToken));
  } catch {
    deps.onAuthRequired?.();
    return buildAuthRequiredResult<T>(language, 'AUTH_TOKEN_UNAVAILABLE');
  }

  if (!token || typeof token !== 'string') {
    deps.onAuthRequired?.();
    return buildAuthRequiredResult<T>(language, 'AUTH_TOKEN_UNAVAILABLE');
  }

  const executeRequest = (bearerToken: string) =>
    deps.fetchImpl(url, {
      method,
      headers: {
        ...(payload !== undefined ? { 'Content-Type': 'application/json' } : {}),
        Authorization: `Bearer ${bearerToken}`,
      },
      ...(payload !== undefined ? { body: JSON.stringify(payload) } : {}),
      signal: options?.signal,
    });

  let response = await executeRequest(token);

  // Retry at most once with a refreshed token if the cached token just expired
  if (response.status === 401 && !options?.forceRefreshToken) {
    try {
      const freshToken = await user.getIdToken(true);
      if (freshToken && freshToken !== token) {
        response = await executeRequest(freshToken);
      }
    } catch {
      // Do not retry further; fall through to 401 handling
    }
  }

  const data = await safeParseJson<T & { error?: string; messageEn?: string; messageAr?: string }>(
    response
  );

  if (response.status === 401) {
    deps.onAuthRequired?.();
    return {
      ok: false,
      status: 401,
      data: data ?? null,
      authRequired: true,
      errorCode: data?.error || 'AUTH_REQUIRED',
      messageEn: data?.messageEn || 'Please sign in again to continue.',
      messageAr: data?.messageAr || 'يرجى تسجيل الدخول مرة أخرى للمتابعة.',
    };
  }

  if (response.ok && (data === null || typeof data !== 'object' || Array.isArray(data))) {
    return {
      ok: false,
      status: response.status,
      data: null,
      authRequired: false,
      errorCode: 'INVALID_JSON_RESPONSE',
      messageEn: 'Unexpected empty or invalid response from the server. Please try again.',
      messageAr: 'استجابة غير صالحة أو فارغة من الخادم. يرجى المحاولة مرة أخرى.',
    };
  }

  return {
    ok: response.ok,
    status: response.status,
    data: data ?? null,
    authRequired: false,
    errorCode: !response.ok ? data?.error : undefined,
    messageEn: !response.ok ? data?.messageEn : undefined,
    messageAr: !response.ok ? data?.messageAr : undefined,
  };
}

/**
 * Sends a POST JSON request with a verified Firebase ID token in `Authorization: Bearer`.
 * Retries at most ONCE with `getIdToken(true)` when the server returns HTTP 401.
 * Never logs tokens or Authorization headers.
 */
export async function postAuthenticatedJsonWithDeps<T = Record<string, unknown>>(
  url: string,
  payload: Record<string, unknown>,
  deps: ApiClientDeps,
  options?: { language?: 'en' | 'ar'; signal?: AbortSignal; forceRefreshToken?: boolean }
): Promise<AuthenticatedApiResult<T>> {
  return sendAuthenticatedJsonWithDeps<T>('POST', url, payload, deps, options);
}

export async function postAuthenticatedJson<T = Record<string, unknown>>(
  url: string,
  payload: Record<string, unknown>,
  options?: {
    language?: 'en' | 'ar';
    signal?: AbortSignal;
    forceRefreshToken?: boolean;
    onAuthRequired?: () => void;
  }
): Promise<AuthenticatedApiResult<T>> {
  return postAuthenticatedJsonWithDeps<T>(
    url,
    payload,
    {
      ...defaultDeps,
      onAuthRequired: options?.onAuthRequired,
    },
    options
  );
}

export async function deleteAuthenticatedJsonWithDeps<T = Record<string, unknown>>(
  url: string,
  deps: ApiClientDeps,
  options?: { language?: 'en' | 'ar'; signal?: AbortSignal }
): Promise<AuthenticatedApiResult<T>> {
  return sendAuthenticatedJsonWithDeps<T>('DELETE', url, undefined, deps, options);
}

export async function deleteAuthenticatedJson<T = Record<string, unknown>>(
  url: string,
  options?: {
    language?: 'en' | 'ar';
    signal?: AbortSignal;
    onAuthRequired?: () => void;
  }
): Promise<AuthenticatedApiResult<T>> {
  return deleteAuthenticatedJsonWithDeps<T>(
    url,
    {
      ...defaultDeps,
      onAuthRequired: options?.onAuthRequired,
    },
    options
  );
}
