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
  deleteAccountWithAuthOrderSafely,
  hasPendingAuthDeletionMarker,
  resumePendingDeletions,
} from '../services/firestoreDeletionService';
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

    // Resume any interrupted two-phase parent or account deletion and surface errors cleanly.
    let resumeOk = true;
    let resumeError: string | undefined;
    let pendingAuthDeletion = hasPendingAuthDeletionMarker(user.uid);
    let userAccountResumed = false;
    try {
      const resumeRes = await resumePendingDeletions(db, user.uid, {
        includeStage2: true,
        clearLocalScope: false,
        sharedLibraryUsername: res.profile?.username || undefined,
      });
      resumeOk = resumeRes.ok;
      userAccountResumed = resumeRes.userAccountResumed;
      pendingAuthDeletion = pendingAuthDeletion || Boolean(resumeRes.pendingAuthDeletion);
      if (!resumeRes.ok) {
        resumeError =
          resumeRes.errors.filter(Boolean).join('; ') ||
          'Interrupted account deletion cleanup failed. Please retry from your account settings.';
      }
    } catch (resumeErr) {
      resumeOk = false;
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

    if (!resumeOk) {
      setPendingDeletionState({ status: 'cleanup_pending', error: resumeError });
    } else if (
      res.syncErrorCode === 'deleting' ||
      res.syncErrorCode === 'pending-auth-deletion' ||
      pendingAuthDeletion ||
      userAccountResumed
    ) {
      setPendingDeletionState({ status: 'auth_pending' });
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
      const currentUser = auth.currentUser;
      if (!currentUser || currentUser.isAnonymous) {
        return {
          ok: false,
          authDeleted: false,
          requiresRecentLogin: false,
          dataCleanup: {
            ok: false,
            deletedDocs: 0,
            pagesCommitted: 0,
            userDocDeleted: false,
            sharedLibraryDeleted: false,
            localKeysRemoved: 0,
            failedStages: ['auth_missing'],
            error: 'Authentication required.',
          },
          error: 'Authentication required.',
        };
      }

      const providerIds = (currentUser.providerData || [])
        .map((p) => p?.providerId)
        .filter((id): id is string => typeof id === 'string');
      const hasPasswordProvider = providerIds.includes('password');
      const hasGoogleProvider = providerIds.includes('google.com');

      // Re-authenticate BEFORE wiping Firestore data so users never lose data on auth/requires-recent-login.
      try {
        if (hasPasswordProvider) {
          if (params?.currentPassword && currentUser.email) {
            const credential = EmailAuthProvider.credential(currentUser.email, params.currentPassword);
            await reauthenticateWithCredential(currentUser, credential);
          } else {
            return {
              ok: false,
              authDeleted: false,
              requiresRecentLogin: true,
              dataCleanup: {
                ok: false,
                deletedDocs: 0,
                pagesCommitted: 0,
                userDocDeleted: false,
                sharedLibraryDeleted: false,
                localKeysRemoved: 0,
                failedStages: ['reauth_required'],
                error: 'Please enter your current password to confirm account deletion.',
              },
              error: 'Please enter your current password to confirm account deletion.',
            };
          }
        } else if (hasGoogleProvider) {
          await reauthenticateWithPopup(currentUser, googleProvider);
        } else {
          const unsupportedMsg =
            'In-app re-authentication only supports Email/Password and Google accounts. Please sign out and sign in freshly before completing account deletion.';
          return {
            ok: false,
            authDeleted: false,
            requiresRecentLogin: true,
            dataCleanup: {
              ok: false,
              deletedDocs: 0,
              pagesCommitted: 0,
              userDocDeleted: false,
              sharedLibraryDeleted: false,
              localKeysRemoved: 0,
              failedStages: ['reauth_unsupported_provider'],
              error: unsupportedMsg,
            },
            error: unsupportedMsg,
          };
        }
      } catch (reauthErr) {
        return {
          ok: false,
          authDeleted: false,
          requiresRecentLogin: true,
          dataCleanup: {
            ok: false,
            deletedDocs: 0,
            pagesCommitted: 0,
            userDocDeleted: false,
            sharedLibraryDeleted: false,
            localKeysRemoved: 0,
            failedStages: ['reauth_failed'],
            error: mapFirebaseAuthError(reauthErr),
          },
          error: mapFirebaseAuthError(reauthErr),
        };
      }

      const sharedSlug = firestoreProfile?.username || undefined;
      const result = await deleteAccountWithAuthOrderSafely({
        dbOrBackend: db,
        authUser: currentUser,
        options: {
          includeStage2: true,
          includePublicContent: true,
          clearLocalScope: true,
          sharedLibraryUsername: sharedSlug,
        },
      });

      if (result.ok) {
        clearPendingAuthDeletionMarker(currentUser.uid);
        activeAuthEpochRef.current += 1;
        activeUidRef.current = null;
        applyScopeForUid(null);
        setFirebaseUser(null);
        setFirestoreProfile(null);
        setProfileSyncPendingRules(false);
        setProfileSyncedToFirestore(false);
        setPendingDeletionState({ status: 'none' });
      } else if (result.dataCleanup.ok) {
        setPendingDeletionState({
          status: 'auth_pending',
          error: result.error,
        });
      } else {
        setPendingDeletionState({
          status: 'cleanup_pending',
          error: result.error,
        });
      }

      return result;
    },
    [applyScopeForUid, firestoreProfile?.username]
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
        const res = await updateUserProfileInFirestore(targetUid, normalizedUpdates);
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
