import {
  ApiClientDeps,
  postAuthenticatedJsonWithDeps,
} from './apiClient';
import { auth } from './firebase';

export interface ServerAccountDeleteSuccessPayload {
  ok: true;
  uid: string;
  firestoreCleanupCompleted: boolean;
  authDeleted: true;
  alreadyDeleted?: boolean;
  deletedSharedLibraries?: number;
  deletedFeedPosts?: number;
  deletedComments?: number;
  deletedLikes?: number;
}

export interface ServerAccountDeleteErrorPayload {
  ok?: false;
  error?: string;
  iamLimitation?: boolean;
  requiresRecentLogin?: boolean;
  authRequired?: boolean;
  firestoreCleanupCompleted?: boolean;
  authDeleted?: boolean;
  tombstoneStatus?: 'cleanup_pending' | 'auth_pending';
  messageEn?: string;
  messageAr?: string;
}

export type ServerAccountDeleteResponsePayload =
  | ServerAccountDeleteSuccessPayload
  | ServerAccountDeleteErrorPayload;

export interface ServerAccountDeletionResult {
  ok: boolean;
  status: number;
  authDeleted: boolean;
  firestoreCleanupCompleted: boolean;
  requiresRecentLogin: boolean;
  iamLimitation: boolean;
  tombstoneStatus: 'none' | 'cleanup_pending' | 'auth_pending';
  errorCode?: string;
  error?: string;
}

const defaultDeps: ApiClientDeps = {
  getCurrentUser: () => auth.currentUser,
  fetchImpl: (...args) => fetch(...args),
};

export async function requestServerAccountDeletionWithDeps(
  deps: ApiClientDeps,
  options?: { language?: 'en' | 'ar'; signal?: AbortSignal }
): Promise<ServerAccountDeletionResult> {
  const isAr = options?.language === 'ar';

  try {
    // Derive UID exclusively from the Authorization Bearer ID token — never send uid/targetUid in body.
    const res = await postAuthenticatedJsonWithDeps<{
      ok?: boolean;
      uid?: string;
      error?: string;
      iamLimitation?: boolean;
      requiresRecentLogin?: boolean;
      authRequired?: boolean;
      firestoreCleanupCompleted?: boolean;
      authDeleted?: boolean;
      alreadyDeleted?: boolean;
      tombstoneStatus?: 'cleanup_pending' | 'auth_pending';
      messageEn?: string;
      messageAr?: string;
    }>('/api/account/delete', {}, deps, {
      language: options?.language,
      signal: options?.signal,
      forceRefreshToken: true,
    });

    const payload = res.data;

    if (res.ok && payload) {
      const authDeleted = payload.authDeleted === true;
      const firestoreCleanupCompleted = payload.firestoreCleanupCompleted !== false;
      if (payload.ok === true && authDeleted && firestoreCleanupCompleted) {
        return {
          ok: true,
          status: res.status,
          authDeleted: true,
          firestoreCleanupCompleted: true,
          requiresRecentLogin: false,
          iamLimitation: false,
          tombstoneStatus: 'none',
        };
      }

      const inferredStatus = firestoreCleanupCompleted ? 'auth_pending' : 'cleanup_pending';
      return {
        ok: false,
        status: res.status,
        authDeleted,
        firestoreCleanupCompleted,
        requiresRecentLogin: false,
        iamLimitation: false,
        tombstoneStatus: inferredStatus,
        errorCode: 'INCOMPLETE_DELETION_RESPONSE',
        error: isAr
          ? 'لم تؤكد الاستجابة اكتمال حذف الحساب والمصادقة. أعيدي المحاولة للمتابعة.'
          : 'Server response did not confirm complete data and authentication deletion. Please retry.',
      };
    }

    const errorCode = res.errorCode || payload?.error || 'ACCOUNT_DELETE_FAILED';
    const iamLimitation =
      payload?.iamLimitation === true || errorCode === 'ADMIN_IAM_UNAVAILABLE';
    const requiresRecentLogin =
      payload?.requiresRecentLogin === true || errorCode === 'RECENT_AUTH_REQUIRED';
    const firestoreCleanupCompleted = payload?.firestoreCleanupCompleted === true;

    let tombstoneStatus: 'none' | 'cleanup_pending' | 'auth_pending' = 'cleanup_pending';
    if (payload?.tombstoneStatus === 'auth_pending' || firestoreCleanupCompleted) {
      tombstoneStatus = 'auth_pending';
    } else if (requiresRecentLogin || res.status === 401) {
      tombstoneStatus = 'none';
    }

    const errorMsg =
      (isAr ? payload?.messageAr || res.messageAr : payload?.messageEn || res.messageEn) ||
      payload?.messageEn ||
      res.messageEn ||
      (isAr
        ? 'تعذر إتمام حذف الحساب من الخادم. يمكنكِ المحاولة مجدداً.'
        : 'Could not complete server-side account deletion. You can safely retry.');

    return {
      ok: false,
      status: res.status,
      authDeleted: false,
      firestoreCleanupCompleted,
      requiresRecentLogin,
      iamLimitation,
      tombstoneStatus,
      errorCode,
      error: errorMsg,
    };
  } catch (err) {
    const message =
      err instanceof Error && err.message.trim()
        ? err.message
        : isAr
        ? 'تعذر الاتصال بخادم حذف الحساب. تحققي من الاتصال بالإنترنت وأعيدي المحاولة.'
        : 'Network error while reaching the account deletion endpoint. Please check your connection and retry.';
    return {
      ok: false,
      status: 0,
      authDeleted: false,
      firestoreCleanupCompleted: false,
      requiresRecentLogin: false,
      iamLimitation: false,
      tombstoneStatus: 'cleanup_pending',
      errorCode: 'NETWORK_ERROR',
      error: message,
    };
  }
}

export async function requestServerAccountDeletion(options?: {
  language?: 'en' | 'ar';
  signal?: AbortSignal;
}): Promise<ServerAccountDeletionResult> {
  return requestServerAccountDeletionWithDeps(defaultDeps, options);
}
