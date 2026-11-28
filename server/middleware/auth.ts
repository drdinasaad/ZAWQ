import type { NextFunction, Request, Response } from 'express';
import type { DecodedIdToken } from 'firebase-admin/auth';
import { verifyFirebaseIdToken } from '../firebaseAdmin';

export interface AuthenticatedFirebaseUser {
  uid: string;
  email: string;
  emailVerified: boolean;
  signInProvider: string | null;
  authTimeSeconds?: number | null;
}

declare global {
  namespace Express {
    interface Request {
      auth?: AuthenticatedFirebaseUser;
    }
  }
}

export type FirebaseTokenVerifier = (idToken: string) => Promise<DecodedIdToken>;

function extractBearerToken(authorizationHeader: unknown): string | null {
  if (typeof authorizationHeader !== 'string') {
    return null;
  }
  const trimmed = authorizationHeader.trim();
  if (!trimmed) {
    return null;
  }

  const match = /^Bearer\s+([^\s]+)$/i.exec(trimmed);
  if (!match || !match[1]) {
    return null;
  }

  const token = match[1].trim();
  // Firebase ID tokens are compact JWS strings (header.payload.signature)
  if (!token || token.split('.').length !== 3) {
    return null;
  }

  return token;
}

function unauthorizedResponse(
  res: Response,
  errorCode: 'AUTH_REQUIRED' | 'AUTH_TOKEN_EXPIRED' | 'AUTH_TOKEN_INVALID' | 'AUTH_NON_ANONYMOUS_REQUIRED',
  messageEn: string,
  messageAr: string
) {
  return res.status(401).json({
    error: errorCode,
    authRequired: true,
    messageEn,
    messageAr,
  });
}

function getFirebaseErrorCode(err: unknown): string {
  if (err && typeof err === 'object' && 'code' in err && typeof (err as { code?: unknown }).code === 'string') {
    return (err as { code: string }).code;
  }
  return '';
}

export function createFirebaseAuthMiddleware(options?: {
  verifyIdToken?: FirebaseTokenVerifier;
}) {
  const verifier: FirebaseTokenVerifier = options?.verifyIdToken ?? verifyFirebaseIdToken;

  return async function requireFirebaseAuth(
    req: Request,
    res: Response,
    next: NextFunction
  ): Promise<void> {
    const token = extractBearerToken(req.headers?.authorization);
    if (!token) {
      unauthorizedResponse(
        res,
        'AUTH_REQUIRED',
        'Authentication required. Please sign in to use AI features.',
        'يلزم تسجيل الدخول لاستخدام ميزات الذكاء الاصطناعي.'
      );
      return;
    }

    try {
      const decoded = await verifier(token);
      const uid = typeof decoded?.uid === 'string' ? decoded.uid.trim() : '';
      const signInProvider =
        typeof decoded?.firebase?.sign_in_provider === 'string'
          ? decoded.firebase.sign_in_provider
          : null;

      if (!uid) {
        unauthorizedResponse(
          res,
          'AUTH_TOKEN_INVALID',
          'Invalid authentication session. Please sign in again.',
          'جلسة المصادقة غير صالحة. يرجى تسجيل الدخول مرة أخرى.'
        );
        return;
      }

      if (signInProvider === 'anonymous') {
        unauthorizedResponse(
          res,
          'AUTH_NON_ANONYMOUS_REQUIRED',
          'Please sign in with a registered account to use AI features.',
          'يرجى تسجيل الدخول بحساب مسجل لاستخدام ميزات الذكاء الاصطناعي.'
        );
        return;
      }

      const authTimeSeconds =
        typeof decoded?.auth_time === 'number' && Number.isFinite(decoded.auth_time)
          ? decoded.auth_time
          : null;

      // Derive identity exclusively from the verified Firebase ID token — never from req.body
      req.auth = {
        uid,
        email: typeof decoded.email === 'string' ? decoded.email : '',
        emailVerified: Boolean(decoded.email_verified),
        signInProvider,
        authTimeSeconds,
      };

      next();
    } catch (err) {
      const code = getFirebaseErrorCode(err);
      if (code === 'auth/id-token-expired' || code === 'auth/id-token-revoked') {
        unauthorizedResponse(
          res,
          'AUTH_TOKEN_EXPIRED',
          'Your session has expired. Please sign in again.',
          'انتهت صلاحية الجلسة. يرجى تسجيل الدخول مجدداً.'
        );
        return;
      }

      unauthorizedResponse(
        res,
        'AUTH_TOKEN_INVALID',
        'Invalid or expired authentication token. Please sign in again.',
        'رمز المصادقة غير صالح أو منتهي الصلاحية. يرجى تسجيل الدخول مرة أخرى.'
      );
    }
  };
}

export const requireFirebaseAuth = createFirebaseAuthMiddleware();
