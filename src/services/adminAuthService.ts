import { User } from 'firebase/auth';
import { doc, getDoc } from 'firebase/firestore';
import { db } from './firebase';

export const PRIMARY_ADMIN_EMAIL = 'dinasaad808@gmail.com';

export interface AdminAccessCheckResult {
  isAdmin: boolean;
  reason?: 'not-signed-in' | 'email-not-verified' | 'not-authorized';
}

export async function verifyFirebaseAdminAccess(
  user: User | null
): Promise<AdminAccessCheckResult> {
  if (!user || user.isAnonymous) {
    return { isAdmin: false, reason: 'not-signed-in' };
  }

  if (!user.emailVerified) {
    return { isAdmin: false, reason: 'email-not-verified' };
  }

  if (user.email?.trim().toLowerCase() === PRIMARY_ADMIN_EMAIL) {
    return { isAdmin: true };
  }

  try {
    const adminSnap = await getDoc(doc(db, 'admins', user.uid));
    if (adminSnap.exists() && adminSnap.data()?.role === 'admin') {
      return { isAdmin: true };
    }
  } catch (err) {
    console.warn('Admin role lookup skipped:', err);
  }

  return { isAdmin: false, reason: 'not-authorized' };
}
