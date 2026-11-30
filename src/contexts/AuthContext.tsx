import React, { createContext, useContext, useEffect, useState, useCallback, useMemo, useRef } from 'react';
import {
  User,
  onAuthStateChanged,
  createUserWithEmailAndPassword,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  sendEmailVerification,
  sendPasswordResetEmail,
  updateProfile,
  reauthenticateWithCredential,
  EmailAuthProvider,
  reauthenticateWithPopup,
} from 'firebase/auth';
import { auth, db, googleProvider, testFirestoreConnection } from '../services/firebase';
import {
  FirestoreUserProfile,
  formatJoinedDate,
  normalizeProfileSlug,
  syncUserProfileOnAuth,
  updateUserProfileInFirestore,
} from '../services/userProfileService';
import {
  AccountWithAuthDeleteResult,
  clearPendingAuthDeletionMarker,
  clearUidScopedStorage,
  getAccountDeletionTombstone,
  hasPendingAuthDeletionMarker,
  resumePendingDeletions,
  setPendingAuthDeletionMarker,
} from '../services/firestoreDeletionService';
import {
  requestServerAccountDeletionWithDeps,
  ServerAccountDeletionResult,
} from '../services/accountDeletionClient';
import { resolveUserScope, setActiveStorageScope } from '../services/userStorage';
import { zawqStore } from '../services/store';
import { UserProfile } from '../types';

export interface AuthActionResult {
  ok: boolean;
  error?: string;
  needsEmailVerification?: boolean;
}

export interface PendingDeletionState {
  status: 'none' | 'cleanup_pending' | 'auth_pending';
  error?: string;
}

interface AuthContextValue {
  firebaseUser: User | null;
  firestoreProfile: FirestoreUserProfile | null;
  userProfile: UserProfile;
  authLoading: boolean;
  isAuthenticated: boolean;
  isEmailVerified: boolean;
  profileSyncPendingRules: boolean;
  profileSyncedToFirestore: boolean;
  pendingDeletionState: PendingDeletionState;
  retryProfileSync: () => Promise<boolean>;
  registerWithEmail: (params: {
    name: string;
    email: string;
    password: string;
  }) => Promise<AuthActionResult>;
  loginWithEmail: (params: { email: string; password: string }) => Promise<AuthActionResult>;
  loginWithGoogle: () => Promise<AuthActionResult>;
  resendVerificationEmail: () => Promise<AuthActionResult>;
  refreshAuthUser: () => Promise<boolean>;
  sendPasswordReset: (email: string) => Promise<AuthActionResult>;
  logout: () => Promise<void>;
  deleteAccount: (params?: { currentPassword?: string }) => Promise<AccountWithAuthDeleteResult>;
  completePendingAccountDeletion: (params?: {
    currentPassword?: string;
  }) => Promise<AccountWithAuthDeleteResult>;
  updateProfileSettings: (updates: {
    displayName?: string;
    bio?: string;
    username?: string;
    isLibraryPublic?: boolean;
    shareWishlist?: boolean;
    shareShelves?: boolean;
  }) => Promise<{ ok: boolean; syncedToFirestore: boolean; error?: string }>;
}

const GUEST_VISITOR_PROFILE: UserProfile = {
  uid: undefined,
  name: 'Guest Visitor',
  email: '',
  points: 0,
  isGuest: true,
  emailVerified: false,
  joinedDate: '',
  redeemedVouchers: [],
  username: '',
  bio: '',
  avatarUrl: '',
  isLibraryPublic: false,
  shareWishlist: false,
  shareShelves: false,
};

const AuthContext = createContext<AuthContextValue | null>(null);

export function validatePasswordStrength(password: string): {
  valid: boolean;
  hasMinLength: boolean;
  hasLetter: boolean;
  hasNumber: boolean;
} {
  const hasMinLength = password.length >= 8;
  const hasLetter = /[A-Za-z]/.test(password);
  const hasNumber = /\d/.test(password);
  return {
    valid: hasMinLength && hasLetter && hasNumber,
    hasMinLength,
    hasLetter,
    hasNumber,
  };
}

export function mapFirebaseAuthError(error: unknown, language: 'en' | 'ar' = 'en'): string {
  const code =
    error && typeof error === 'object' && 'code' in error && typeof (error as { code: unknown }).code === 'string'
      ? (error as { code: string }).code
      : '';

  const isAr = language === 'ar';

  switch (code) {
    case 'auth/email-already-in-use':
      return isAr
        ? 'هذا البريد الإلكتروني مسجل بالفعل. يرجى تسجيل الدخول أو استعادة كلمة المرور.'
        : 'This email is already registered. Please sign in or reset your password.';
    case 'auth/invalid-email':
      return isAr ? 'صيغة البريد الإلكتروني غير صحيحة.' : 'Please enter a valid email address.';
    case 'auth/weak-password':
      return isAr
        ? 'كلمة المرور ضعيفة. يجب أن تحتوي على 8 أحرف على الأقل وتتضمن حروفاً وأرقاماً.'
        : 'Password is too weak. Use at least 8 characters including letters and numbers.';
    case 'auth/invalid-credential':
    case 'auth/wrong-password':
    case 'auth/user-not-found':
      return isAr
        ? 'البريد الإلكتروني أو كلمة المرور غير صحيحة.'
        : 'Incorrect email or password.';
    case 'auth/user-disabled':
      return isAr ? 'تم تعطيل هذا الحساب. يرجى التواصل مع الدعم.' : 'This account has been disabled.';
    case 'auth/too-many-requests':
      return isAr
        ? 'تم حظر المحاولات مؤقتاً بسبب كثرة الطلبات. يرجى الانتظار والمحاولة لاحقاً.'
        : 'Too many attempts. Please wait a few minutes and try again.';
    case 'auth/popup-closed-by-user':
      return isAr ? 'تم إغلاق نافذة تسجيل الدخول قبل إتمام العملية.' : 'Sign-in popup was closed before completing.';
    case 'auth/popup-blocked':
      return isAr
        ? 'تم حظر النافذة المنبثقة من المتصفح. يرجى السماح بالنوافذ المنبثقة لهذا الموقع.'
        : 'Browser blocked the sign-in popup. Please allow popups for this site and try again.';
    case 'auth/operation-not-allowed':
      return isAr
        ? 'طريقة تسجيل الدخول هذه غير مفعلة حالياً في إعدادات Firebase.'
        : 'Email/Password sign-in is not yet enabled in Firebase Console -> Authentication -> Sign-in method.';
    case 'auth/network-request-failed':
      return isAr
        ? 'تعذر الاتصال بالشبكة. يرجى التحقق من الإنترنت والمحاولة مجدداً.'
        : 'Network error while connecting to authentication service. Check your connection and retry.';
    default:
      return error instanceof Error
        ? error.message
        : isAr
        ? 'حدث خطأ غير متوقع أثناء المصادقة.'
        : 'An unexpected authentication error occurred.';
  }
}

export interface UnifiedAccountDeletionFlowUser {
  uid: string;
  email?: string | null;
  isAnonymous?: boolean;
  providerData?: ReadonlyArray<{ providerId?: string | null } | null>;
  getIdToken: (forceRefresh?: boolean) => Promise<string>;
}

export interface UnifiedAccountDeletionFlowDeps {
  getCurrentUser: () => UnifiedAccountDeletionFlowUser | null;
  previousPendingStatus?: PendingDeletionState['status'];
  reauthenticatePassword: (
    user: UnifiedAccountDeletionFlowUser,
    email: string,
    password: string
  ) => Promise<void>;
  reauthenticateGoogle: (user: UnifiedAccountDeletionFlowUser) => Promise<void>;
  requestServerDeletion: (options?: {
    language?: 'en' | 'ar';
  }) => Promise<ServerAccountDeletionResult>;
  clearUidStorage: (uid: string) => number;
  setPendingMarker: (uid: string) => void;
  clearPendingMarker: (uid: string) => void;
  signOutLocal: () => Promise<void>;
  mapAuthError?: (err: unknown) => string;
}

export async function executeAccountDeletionFlowWithDeps(
  deps: UnifiedAccountDeletionFlowDeps,
  params?: { currentPassword?: string; language?: 'en' | 'ar' }
): Promise<{
  result: AccountWithAuthDeleteResult;
  nextPendingState: PendingDeletionState;
  signedOut: boolean;
}> {
  const previousStatus: PendingDeletionState['status'] = deps.previousPendingStatus ?? 'none';
  const currentUser = deps.getCurrentUser();

  const buildFailureCleanup = (
    failedStages: string[],
    error: string,
    cleanupOk = false,
    localKeysRemoved = 0
  ) => ({
    ok: cleanupOk,
    deletedDocs: 0,
    pagesCommitted: 0,
    userDocDeleted: cleanupOk,
    sharedLibraryDeleted: cleanupOk,
    localKeysRemoved,
    failedStages,
    error,
  });

  if (!currentUser || currentUser.isAnonymous || !currentUser.uid) {
    const error = 'Authentication required.';
    return {
      result: {
        ok: false,
        authDeleted: false,
        requiresRecentLogin: false,
        dataCleanup: buildFailureCleanup(['auth_missing'], error),
        error,
      },
      nextPendingState: previousStatus === 'none' ? { status: 'none' } : { status: previousStatus, error },
      signedOut: false,
    };
  }

  const providerIds = (currentUser.providerData || [])
    .map((p) => p?.providerId)
    .filter((id): id is string => typeof id === 'string');
  const hasPasswordProvider = providerIds.includes('password');
  const hasGoogleProvider = providerIds.includes('google.com');

  try {
    if (hasPasswordProvider) {
      if (params?.currentPassword && currentUser.email) {
        await deps.reauthenticatePassword(currentUser, currentUser.email, params.currentPassword);
      } else {
        const msg = 'Please enter your current password to confirm account deletion.';
        return {
          result: {
            ok: false,
            authDeleted: false,
            requiresRecentLogin: true,
            dataCleanup: buildFailureCleanup(['reauth_required'], msg),
            error: msg,
          },
          nextPendingState: previousStatus === 'none' ? { status: 'none' } : { status: previousStatus, error: msg },
          signedOut: false,
        };
      }
    } else if (hasGoogleProvider) {
      await deps.reauthenticateGoogle(currentUser);
    } else {
      const unsupportedMsg =
        'In-app re-authentication only supports Email/Password and Google accounts. Please sign out and sign in freshly before completing account deletion.';
      return {
        result: {
          ok: false,
          authDeleted: false,
          requiresRecentLogin: true,
          dataCleanup: buildFailureCleanup(['reauth_unsupported_provider'], unsupportedMsg),
          error: unsupportedMsg,
        },
        nextPendingState:
          previousStatus === 'none'
            ? { status: 'none' }
            : { status: previousStatus, error: unsupportedMsg },
        signedOut: false,
      };
    }
  } catch (reauthErr) {
    const msg = (deps.mapAuthError ?? mapFirebaseAuthError)(reauthErr, params?.language ?? 'en');
    return {
      result: {
        ok: false,
        authDeleted: false,
        requiresRecentLogin: true,
        dataCleanup: buildFailureCleanup(['reauth_failed'], msg),
        error: msg,
      },
      nextPendingState: previousStatus === 'none' ? { status: 'none' } : { status: previousStatus, error: msg },
      signedOut: false,
    };
  }

  // Unified authoritative server-side deletion endpoint (/api/account/delete);
  // NEVER falls back silently to legacy client-side deletion if server IAM is unavailable.
  const serverRes = await deps.requestServerDeletion({ language: params?.language });

  if (serverRes.ok && serverRes.authDeleted) {
    const localKeysRemoved = deps.clearUidStorage(currentUser.uid);
    deps.clearPendingMarker(currentUser.uid);
    await deps.signOutLocal().catch(() => undefined);
    return {
      result: {
        ok: true,
        authDeleted: true,
        requiresRecentLogin: false,
        dataCleanup: {
          ok: true,
          deletedDocs: 0,
          pagesCommitted: 0,
          userDocDeleted: true,
          sharedLibraryDeleted: true,
          localKeysRemoved,
          failedStages: [],
        },
      },
      nextPendingState: { status: 'none' },
      signedOut: true,
    };
  }

  if (serverRes.tombstoneStatus === 'auth_pending' || serverRes.firestoreCleanupCompleted) {
    deps.setPendingMarker(currentUser.uid);
    const localKeysRemoved = deps.clearUidStorage(currentUser.uid);
    return {
      result: {
        ok: false,
        authDeleted: false,
        requiresRecentLogin: serverRes.requiresRecentLogin,
        iamLimitation: serverRes.iamLimitation,
        dataCleanup: buildFailureCleanup(
          [serverRes.errorCode || 'AUTH_DELETE_FAILED'],
          serverRes.error || 'Account data was removed, but authentication removal failed.',
          true,
          localKeysRemoved
        ),
        error: serverRes.error,
      },
      nextPendingState: {
        status: 'auth_pending',
        error: serverRes.error,
      },
      signedOut: false,
    };
  }

  if (serverRes.requiresRecentLogin) {
    return {
      result: {
        ok: false,
        authDeleted: false,
        requiresRecentLogin: true,
        iamLimitation: false,
        dataCleanup: buildFailureCleanup(
          [serverRes.errorCode || 'RECENT_AUTH_REQUIRED'],
          serverRes.error || 'Recent authentication is required.'
        ),
        error: serverRes.error,
      },
      nextPendingState:
        previousStatus === 'none'
          ? { status: 'none' }
          : { status: previousStatus, error: serverRes.error },
      signedOut: false,
    };
  }

  return {
    result: {
      ok: false,
      authDeleted: false,
      requiresRecentLogin: false,
      iamLimitation: serverRes.iamLimitation,
      dataCleanup: buildFailureCleanup(
        [serverRes.errorCode || 'ACCOUNT_CLEANUP_FAILED'],
        serverRes.error || 'Server account deletion failed.'
      ),
      error: serverRes.error,
    },
    nextPendingState: {
      status: previousStatus === 'auth_pending' ? 'auth_pending' : 'cleanup_pending',
      error: serverRes.error,
    },
    signedOut: false,
  };
}

export const AuthProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [firebaseUser, setFirebaseUser] = useState<User | null>(null);
  const [firestoreProfile, setFirestoreProfile] = useState<FirestoreUserProfile | null>(null);
  const [authLoading, setAuthLoading] = useState<boolean>(true);
  const [profileSyncPendingRules, setProfileSyncPendingRules] = useState<boolean>(false);
  const [profileSyncedToFirestore, setProfileSyncedToFirestore] = useState<boolean>(false);
  const [pendingDeletionState, setPendingDeletionState] = useState<PendingDeletionState>({
    status: 'none',
  });

  // Epoch & UID refs prevent stale async profile requests from repopulating state after logout/switch
  const activeAuthEpochRef = useRef<number>(0);
  const activeUidRef = useRef<string | null>(null);

  const applyScopeForUid = useCallback((uid: string | null) => {
    const scope = resolveUserScope(uid);
    setActiveStorageScope(scope);
    zawqStore.setScope(scope);
  }, []);

function isTransientFirestoreProbeError(errOrMessage: unknown): boolean {
  const code =
    errOrMessage &&
    typeof errOrMessage === 'object' &&
    'code' in errOrMessage &&
    typeof (errOrMessage as { code: unknown }).code === 'string'
      ? (errOrMessage as { code: string }).code.toLowerCase()
      : '';
  if (code === 'unavailable' || code === 'permission-denied' || code === 'failed-precondition') {
    return true;
  }
  const msg =
    errOrMessage instanceof Error
      ? errOrMessage.message.toLowerCase()
      : typeof errOrMessage === 'string'
      ? errOrMessage.toLowerCase()
      : '';
  return (
    msg.includes('client is offline') ||
    msg.includes('permission_denied') ||
    msg.includes('permission-denied') ||
    msg.includes('missing or insufficient permissions') ||
    msg.includes('unavailable')
  );
}

  const syncUser = useCallback(async (user: User | null, expectedEpoch?: number): Promise<boolean> => {
    const epoch = expectedEpoch ?? activeAuthEpochRef.current;
    const targetUid = user?.uid ?? null;

    if (!user) {
      if (epoch === activeAuthEpochRef.current && activeUidRef.current === null) {
        setFirestoreProfile(null);
        setProfileSyncPendingRules(false);
        setProfileSyncedToFirestore(false);
        setPendingDeletionState({ status: 'none' });
      }
      return false;
    }

    const res = await syncUserProfileOnAuth(user);
    if (
      epoch !== activeAuthEpochRef.current ||
      activeUidRef.current !== targetUid
    ) {
      return false;
    }

    // Resume any interrupted Stage 2 non-account deletions and read durable account deletion state.
    let resumeOk = true;
    let resumeError: string | undefined;
    let resumeUserAccountResumed = false;
    let resumeParentsCount = 0;
    let resumeOnlyTransientUnavailable = false;
    let pendingAuthDeletion = hasPendingAuthDeletionMarker(user.uid);
    let tombstoneStatus: 'none' | 'cleanup_pending' | 'auth_pending' = 'none';
    try {
      const [tombstone, resumeRes] = await Promise.all([
        getAccountDeletionTombstone(db, user.uid),
        resumePendingDeletions(db, user.uid, {
          includeStage2: true,
          skipAccountDeletion: true,
          clearLocalScope: false,
          sharedLibraryUsername: res.profile?.username || undefined,
        }),
      ]);
      if (tombstone) {
        tombstoneStatus = tombstone.status;
      }
      resumeOk = resumeRes.ok;
      resumeUserAccountResumed = resumeRes.userAccountResumed;
      resumeParentsCount = resumeRes.resumedParents;
      pendingAuthDeletion =
        pendingAuthDeletion ||
        tombstone?.status === 'auth_pending' ||
        Boolean(resumeRes.pendingAuthDeletion);
      if (!resumeRes.ok) {
        resumeError =
          resumeRes.errors.filter(Boolean).join('; ') ||
          'Interrupted account deletion cleanup failed. Please retry from your account settings.';
        resumeOnlyTransientUnavailable =
          resumeRes.errors.length > 0 &&
          resumeRes.errors.every((e) => isTransientFirestoreProbeError(e));
      }
    } catch (resumeErr) {
      resumeOk = false;
      resumeOnlyTransientUnavailable = isTransientFirestoreProbeError(resumeErr);
      resumeError =
        resumeErr instanceof Error
          ? resumeErr.message
          : 'Could not verify or resume pending deletion tasks.';
    }

    if (
      epoch !== activeAuthEpochRef.current ||
      activeUidRef.current !== targetUid
    ) {
      return false;
    }

    const hasConfirmedDeletionSignal =
      tombstoneStatus === 'cleanup_pending' ||
      res.syncErrorCode === 'deleting' ||
      resumeUserAccountResumed ||
      resumeParentsCount > 0;
    const isOfflineWithoutConfirmedDeletion =
      !hasConfirmedDeletionSignal &&
      (resumeOnlyTransientUnavailable ||
        res.syncErrorCode === 'unavailable' ||
        res.syncErrorCode === 'permission-denied');

    if (
      tombstoneStatus === 'auth_pending' ||
      res.syncErrorCode === 'pending-auth-deletion' ||
      pendingAuthDeletion
    ) {
      setPendingDeletionState({
        status: 'auth_pending',
        ...(resumeOk || isOfflineWithoutConfirmedDeletion ? {} : { error: resumeError }),
      });
    } else if (
      hasConfirmedDeletionSignal ||
      (!resumeOk && !isOfflineWithoutConfirmedDeletion)
    ) {
      setPendingDeletionState({
        status: 'cleanup_pending',
        error: resumeError,
      });
    } else {
      setPendingDeletionState({ status: 'none' });
    }

    setFirestoreProfile(res.profile);
    setProfileSyncedToFirestore(res.syncedToFirestore);
    setProfileSyncPendingRules(!res.syncedToFirestore && res.syncErrorCode === 'permission-denied');
    return res.syncedToFirestore;
  }, []);

  const retryProfileSync = useCallback(async (): Promise<boolean> => {
    if (!auth.currentUser) return false;
    return syncUser(auth.currentUser, activeAuthEpochRef.current);
  }, [syncUser]);

  useEffect(() => {
    testFirestoreConnection();

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      const nextUid = user?.uid ?? null;
      activeAuthEpochRef.current += 1;
      const callEpoch = activeAuthEpochRef.current;
      activeUidRef.current = nextUid;

      applyScopeForUid(nextUid);
      setFirebaseUser(user);
      setProfileSyncedToFirestore(false);
      if (!user) {
        setFirestoreProfile(null);
        setProfileSyncPendingRules(false);
        setPendingDeletionState({ status: 'none' });
      } else {
        setFirestoreProfile(null);
      }

      await syncUser(user, callEpoch);
      if (callEpoch === activeAuthEpochRef.current) {
        setAuthLoading(false);
      }
    });

    return () => unsubscribe();
  }, [applyScopeForUid, syncUser]);

  const registerWithEmail: AuthContextValue['registerWithEmail'] = useCallback(
    async ({ name, email, password }) => {
      const trimmedName = name.trim();
      const trimmedEmail = email.trim();
      if (!trimmedName) {
        return { ok: false, error: 'Display name is required.' };
      }
      const pwCheck = validatePasswordStrength(password);
      if (!pwCheck.valid) {
        return {
          ok: false,
          error: 'Password must be at least 8 characters and include at least one letter and one number.',
        };
      }

      try {
        const cred = await createUserWithEmailAndPassword(auth, trimmedEmail, password);
        await updateProfile(cred.user, { displayName: trimmedName });
        try {
          await sendEmailVerification(cred.user);
        } catch (verifyErr) {
          console.warn('Could not send initial verification email:', verifyErr);
        }
        activeAuthEpochRef.current += 1;
        const callEpoch = activeAuthEpochRef.current;
        activeUidRef.current = cred.user.uid;
        applyScopeForUid(cred.user.uid);
        setFirebaseUser(cred.user);
        await syncUser(cred.user, callEpoch);
        return { ok: true, needsEmailVerification: !cred.user.emailVerified };
      } catch (err) {
        return { ok: false, error: mapFirebaseAuthError(err) };
      }
    },
    [applyScopeForUid, syncUser]
  );

  const loginWithEmail: AuthContextValue['loginWithEmail'] = useCallback(
    async ({ email, password }) => {
      try {
        const cred = await signInWithEmailAndPassword(auth, email.trim(), password);
        activeAuthEpochRef.current += 1;
        const callEpoch = activeAuthEpochRef.current;
        activeUidRef.current = cred.user.uid;
        applyScopeForUid(cred.user.uid);
        setFirebaseUser(cred.user);
        await syncUser(cred.user, callEpoch);
        return { ok: true, needsEmailVerification: !cred.user.emailVerified };
      } catch (err) {
        return { ok: false, error: mapFirebaseAuthError(err) };
      }
    },
    [applyScopeForUid, syncUser]
  );

  const loginWithGoogle: AuthContextValue['loginWithGoogle'] = useCallback(async () => {
    try {
      const cred = await signInWithPopup(auth, googleProvider);
      activeAuthEpochRef.current += 1;
      const callEpoch = activeAuthEpochRef.current;
      activeUidRef.current = cred.user.uid;
      applyScopeForUid(cred.user.uid);
      setFirebaseUser(cred.user);
      await syncUser(cred.user, callEpoch);
      return { ok: true, needsEmailVerification: false };
    } catch (err) {
      return { ok: false, error: mapFirebaseAuthError(err) };
    }
  }, [applyScopeForUid, syncUser]);

  const resendVerificationEmail: AuthContextValue['resendVerificationEmail'] = useCallback(async () => {
    if (!auth.currentUser) {
      return { ok: false, error: 'You must be signed in to resend verification.' };
    }
    try {
      await sendEmailVerification(auth.currentUser);
      return { ok: true };
    } catch (err) {
      return { ok: false, error: mapFirebaseAuthError(err) };
    }
  }, []);

  const refreshAuthUser = useCallback(async (): Promise<boolean> => {
    if (!auth.currentUser) return false;
    const targetUid = auth.currentUser.uid;
    const callEpoch = activeAuthEpochRef.current;
    await auth.currentUser.reload();
    const refreshed = auth.currentUser;
    if (
      !refreshed ||
      refreshed.uid !== targetUid ||
      callEpoch !== activeAuthEpochRef.current ||
      activeUidRef.current !== targetUid
    ) {
      return false;
    }
    setFirebaseUser(refreshed);
    await syncUser(refreshed, callEpoch);
    return Boolean(refreshed.emailVerified);
  }, [syncUser]);

  const sendPasswordReset: AuthContextValue['sendPasswordReset'] = useCallback(async (email: string) => {
    if (!email.trim()) {
      return { ok: false, error: 'Please enter your email address.' };
    }
    try {
      await sendPasswordResetEmail(auth, email.trim());
      return { ok: true };
    } catch (err) {
      return { ok: false, error: mapFirebaseAuthError(err) };
    }
  }, []);

  const logout = useCallback(async () => {
    activeAuthEpochRef.current += 1;
    activeUidRef.current = null;
    applyScopeForUid(null);
    setFirebaseUser(null);
    setFirestoreProfile(null);
    setProfileSyncPendingRules(false);
    setProfileSyncedToFirestore(false);
    setPendingDeletionState({ status: 'none' });
    await signOut(auth);
  }, [applyScopeForUid]);

  const executeAccountDeletion = useCallback(
    async (params?: { currentPassword?: string }): Promise<AccountWithAuthDeleteResult> => {
      const outcome = await executeAccountDeletionFlowWithDeps(
        {
          getCurrentUser: () => auth.currentUser,
          previousPendingStatus: pendingDeletionState.status,
          reauthenticatePassword: async (user, email, password) => {
            const credential = EmailAuthProvider.credential(email, password);
            await reauthenticateWithCredential(user as User, credential);
          },
          reauthenticateGoogle: async (user) => {
            await reauthenticateWithPopup(user as User, googleProvider);
          },
          requestServerDeletion: (reqOptions) =>
            requestServerAccountDeletionWithDeps(
              {
                getCurrentUser: () => auth.currentUser,
                fetchImpl: (...args) => fetch(...args),
              },
              reqOptions
            ),
          clearUidStorage: (uid) => clearUidScopedStorage(uid),
          setPendingMarker: (uid) => setPendingAuthDeletionMarker(uid),
          clearPendingMarker: (uid) => clearPendingAuthDeletionMarker(uid),
          signOutLocal: () => signOut(auth),
          mapAuthError: mapFirebaseAuthError,
        },
        params
      );

      if (outcome.signedOut) {
        activeAuthEpochRef.current += 1;
        activeUidRef.current = null;
        applyScopeForUid(null);
        setFirebaseUser(null);
        setFirestoreProfile(null);
        setProfileSyncPendingRules(false);
        setProfileSyncedToFirestore(false);
      }
      setPendingDeletionState(outcome.nextPendingState);
      return outcome.result;
    },
    [applyScopeForUid, pendingDeletionState.status]
  );

  const deleteAccount: AuthContextValue['deleteAccount'] = useCallback(
    (params) => executeAccountDeletion(params),
    [executeAccountDeletion]
  );

  const completePendingAccountDeletion: AuthContextValue['completePendingAccountDeletion'] = useCallback(
    (params) => executeAccountDeletion(params),
    [executeAccountDeletion]
  );

  const updateProfileSettings: AuthContextValue['updateProfileSettings'] = useCallback(
    async (updates) => {
      if (!firebaseUser) {
        return { ok: false, syncedToFirestore: false, error: 'Authentication required.' };
      }
      const targetUid = firebaseUser.uid;
      const callEpoch = activeAuthEpochRef.current;

      const normalizedUpdates = {
        ...updates,
        ...(typeof updates.username === 'string'
          ? { username: normalizeProfileSlug(updates.username) }
          : {}),
      };

      if (typeof normalizedUpdates.displayName === 'string' && normalizedUpdates.displayName.trim()) {
        try {
          await updateProfile(firebaseUser, { displayName: normalizedUpdates.displayName.trim() });
        } catch (err) {
          console.warn('Could not update Firebase Auth displayName:', err);
        }
      }

      if (callEpoch !== activeAuthEpochRef.current || activeUidRef.current !== targetUid) {
        return { ok: false, syncedToFirestore: false, error: 'Session changed during update.' };
      }

      let previousProfile: FirestoreUserProfile | null = null;
      setFirestoreProfile((prev) => {
        previousProfile = prev;
        if (!prev || prev.uid !== targetUid) return prev;
        return {
          ...prev,
          ...normalizedUpdates,
          updatedAt: new Date().toISOString(),
        };
      });

      try {
        const firestoreSyncPromise = updateUserProfileInFirestore(targetUid, normalizedUpdates);
        void firestoreSyncPromise.catch(() => undefined);
        const res = await Promise.race([
          firestoreSyncPromise,
          new Promise<{ synced: boolean; errorCode?: string }>((resolve) => {
            setTimeout(() => resolve({ synced: false, errorCode: 'unavailable' }), 2000);
          }),
        ]);
        if (callEpoch !== activeAuthEpochRef.current || activeUidRef.current !== targetUid) {
          return { ok: false, syncedToFirestore: false, error: 'Session changed during update.' };
        }
        if (!res.synced && res.errorCode === 'permission-denied') {
          setProfileSyncPendingRules(true);
        }
        return { ok: true, syncedToFirestore: res.synced };
      } catch (err) {
        if (callEpoch === activeAuthEpochRef.current && activeUidRef.current === targetUid && previousProfile) {
          setFirestoreProfile(previousProfile);
        }
        return {
          ok: false,
          syncedToFirestore: false,
          error: err instanceof Error ? err.message : 'Could not update profile in Firestore.',
        };
      }
    },
    [firebaseUser]
  );

  const userProfile: UserProfile = useMemo(() => {
    if (!firebaseUser) {
      return GUEST_VISITOR_PROFILE;
    }
    return {
      uid: firebaseUser.uid,
      name: firestoreProfile?.displayName || firebaseUser.displayName || 'Zawq Member',
      email: firestoreProfile?.email || firebaseUser.email || '',
      points: 0,
      isGuest: false,
      emailVerified: Boolean(firebaseUser.emailVerified),
      joinedDate: formatJoinedDate(firestoreProfile?.createdAt, firebaseUser.metadata?.creationTime),
      redeemedVouchers: [],
      username: firestoreProfile?.username || '',
      bio: firestoreProfile?.bio || '',
      avatarUrl: firestoreProfile?.photoURL || firebaseUser.photoURL || '',
      isLibraryPublic: Boolean(firestoreProfile?.isLibraryPublic ?? false),
      shareWishlist: Boolean(firestoreProfile?.shareWishlist ?? false),
      shareShelves: Boolean(firestoreProfile?.shareShelves ?? false),
    };
  }, [firebaseUser, firestoreProfile]);

  const value: AuthContextValue = {
    firebaseUser,
    firestoreProfile,
    userProfile,
    authLoading,
    isAuthenticated: Boolean(firebaseUser && !firebaseUser.isAnonymous),
    isEmailVerified: Boolean(firebaseUser?.emailVerified),
    profileSyncPendingRules,
    profileSyncedToFirestore,
    pendingDeletionState,
    retryProfileSync,
    registerWithEmail,
    loginWithEmail,
    loginWithGoogle,
    resendVerificationEmail,
    refreshAuthUser,
    sendPasswordReset,
    logout,
    deleteAccount,
    completePendingAccountDeletion,
    updateProfileSettings,
  };

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
};

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside an AuthProvider');
  }
  return ctx;
}
