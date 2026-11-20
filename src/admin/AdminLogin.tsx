import React, { useEffect, useState } from 'react';
import {
  Lock,
  Mail,
  ShieldCheck,
  ArrowRight,
  LogOut,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
} from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { PRIMARY_ADMIN_EMAIL, verifyFirebaseAdminAccess } from '../services/adminAuthService';

interface AdminLoginProps {
  onLoginSuccess: () => void;
  onExit: () => void;
}

export const AdminLogin: React.FC<AdminLoginProps> = ({ onLoginSuccess, onExit }) => {
  const {
    firebaseUser,
    isAuthenticated,
    isEmailVerified,
    loginWithEmail,
    loginWithGoogle,
    resendVerificationEmail,
    refreshAuthUser,
    logout,
  } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [infoMessage, setInfoMessage] = useState('');
  const [loading, setLoading] = useState(false);
  const [checkingRole, setCheckingRole] = useState(false);

  useEffect(() => {
    let active = true;

    async function checkAdmin() {
      if (!firebaseUser) return;
      setCheckingRole(true);
      const result = await verifyFirebaseAdminAccess(firebaseUser);
      if (!active) return;
      setCheckingRole(false);

      if (result.isAdmin) {
        onLoginSuccess();
      } else if (result.reason === 'email-not-verified') {
        setError(
          'Your Firebase email is not verified yet. Verify your email address before accessing Admin Console.'
        );
      } else if (result.reason === 'not-authorized') {
        setError(
          `Access denied for ${firebaseUser.email || 'this account'}. Admin access requires a verified authorized administrator account (${PRIMARY_ADMIN_EMAIL} or /admins/{uid}).`
        );
      }
    }

    checkAdmin();
    return () => {
      active = false;
    };
  }, [firebaseUser, isEmailVerified, onLoginSuccess]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    setInfoMessage('');

    const res = await loginWithEmail({ email, password });
    setLoading(false);
    if (!res.ok) {
      setError(res.error || 'Authentication failed.');
    }
  };

  const handleGoogleAdminSignIn = async () => {
    setLoading(true);
    setError('');
    setInfoMessage('');
    const res = await loginWithGoogle();
    setLoading(false);
    if (!res.ok) {
      setError(res.error || 'Google sign-in failed.');
    }
  };

  const handleResendVerification = async () => {
    setError('');
    const res = await resendVerificationEmail();
    if (res.ok) {
      setInfoMessage('Verification email sent. Check your inbox and click "I have verified my email".');
    } else {
      setError(res.error || 'Could not resend verification email.');
    }
  };

  const handleRefreshStatus = async () => {
    setCheckingRole(true);
    setError('');
    await refreshAuthUser();
    setCheckingRole(false);
  };

  return (
    <div className="min-h-screen bg-[#F1F5F9] text-slate-800 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-3xl border border-slate-200 shadow-[0_10px_35px_rgba(0,0,0,0.06)] p-8">
        <div className="flex flex-col items-center text-center mb-6">
          <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center text-[#D4AF37] mb-3 shadow-sm">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <h2 className="font-serif-brand text-2xl font-bold tracking-tight text-slate-900">
            Zawq<span className="text-[#D4AF37]">.</span> Admin Console
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Firebase Verified Administrator Access
          </p>
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs flex items-start gap-2 font-medium">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{error}</span>
          </div>
        )}

        {infoMessage && (
          <div className="mb-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-700 text-xs flex items-start gap-2 font-medium">
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{infoMessage}</span>
          </div>
        )}

        {isAuthenticated && firebaseUser ? (
          <div className="space-y-4">
            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1">
              <div className="text-slate-500">Signed in with Firebase Auth as:</div>
              <div className="font-semibold text-slate-900">{firebaseUser.email || firebaseUser.uid}</div>
              <div className="text-[11px] text-slate-500">
                Email verification: {isEmailVerified ? 'Verified' : 'Pending verification'}
              </div>
            </div>

            {!isEmailVerified && (
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  onClick={handleRefreshStatus}
                  disabled={checkingRole}
                  className="w-full py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold text-xs flex items-center justify-center gap-2 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${checkingRole ? 'animate-spin' : ''}`} />
                  <span>I have verified my email</span>
                </button>
                <button
                  type="button"
                  onClick={handleResendVerification}
                  className="w-full py-2.5 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 font-semibold text-xs cursor-pointer"
                >
                  Resend verification email
                </button>
              </div>
            )}

            <button
              type="button"
              onClick={() => {
                setError('');
                setInfoMessage('');
                logout();
              }}
              className="w-full py-2.5 rounded-xl border border-rose-200 bg-rose-50 hover:bg-rose-100 text-rose-700 font-semibold text-xs flex items-center justify-center gap-2 cursor-pointer"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out &amp; Switch Account</span>
            </button>
          </div>
        ) : (
          <div className="space-y-4">
            <button
              type="button"
              onClick={handleGoogleAdminSignIn}
              disabled={loading || checkingRole}
              className="w-full py-2.5 px-4 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-800 font-semibold text-xs shadow-sm transition-all flex items-center justify-center gap-2 cursor-pointer"
            >
              <span>Continue with Google (Admin)</span>
            </button>

            <div className="relative flex items-center justify-center">
              <div className="border-t border-slate-200 w-full" />
              <span className="bg-white px-2.5 text-[11px] text-slate-400">or</span>
              <div className="border-t border-slate-200 w-full" />
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Administrator Email
                </label>
                <div className="relative">
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="Enter administrator email"
                    autoComplete="email"
                    className="w-full py-2.5 pl-10 pr-3 rounded-xl border border-slate-200 text-xs focus:outline-none focus:border-[#D4AF37] focus:ring-1 focus:ring-[#D4AF37]"
                  />
                  <Mail className="absolute left-3.5 top-3 w-4 h-4 text-slate-400" />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">
                  Password
                </label>
                <div className="relative">
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password"
                    autoComplete="current-password"
                    className="w-full py-2.5 pl-10 pr-3 rounded-xl border border-slate-200 text-xs focus:outline-none focus:border-[#D4AF37] focus:ring-1 focus:ring-[#D4AF37]"
                  />
                  <Lock className="absolute left-3.5 top-3 w-4 h-4 text-slate-400" />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading || checkingRole}
                className="w-full py-3 rounded-xl bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white font-bold text-xs shadow-lg transition-all flex items-center justify-center gap-2 cursor-pointer"
              >
                <span>{loading || checkingRole ? 'Verifying Firebase Admin...' : 'Sign In to Admin Console'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </form>
          </div>
        )}

        <div className="mt-6 pt-4 border-t border-slate-100 flex justify-center">
          <button
            onClick={onExit}
            className="text-xs text-slate-400 hover:text-slate-700 font-medium cursor-pointer"
          >
            &larr; Return to Zawq Storefront
          </button>
        </div>
      </div>
    </div>
  );
};
