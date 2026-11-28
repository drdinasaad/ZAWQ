import React, { useEffect, useState } from 'react';
import {
  X,
  Mail,
  Lock,
  User,
  Check,
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  RefreshCw,
  KeyRound,
} from 'lucide-react';
import {
  useAuth,
  validatePasswordStrength,
  mapFirebaseAuthError,
} from '../contexts/AuthContext';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess?: (info?: { isNewUser?: boolean }) => void;
  initialMode?: 'welcome' | 'signup' | 'login';
  language: 'en' | 'ar';
  theme: 'dark' | 'light';
}

type AuthMode = 'welcome' | 'signup' | 'login' | 'reset' | 'verify-pending';

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  initialMode = 'welcome',
  language,
  theme,
}) => {
  const {
    registerWithEmail,
    loginWithEmail,
    loginWithGoogle,
    resendVerificationEmail,
    refreshAuthUser,
    sendPasswordReset,
    firebaseUser,
    isEmailVerified,
  } = useAuth();

  const isAr = language === 'ar';
  const isDark = theme === 'dark';

  const [mode, setMode] = useState<AuthMode>(initialMode);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  useEffect(() => {
    if (isOpen) {
      setMode(initialMode);
      setErrorMsg(null);
      setStatusMsg(null);
      setPassword('');
      setConfirmPassword('');
    }
  }, [isOpen, initialMode]);

  if (!isOpen) return null;

  const pwStrength = validatePasswordStrength(password);

  const handleSwitchMode = (next: AuthMode) => {
    setErrorMsg(null);
    setStatusMsg(null);
    setMode(next);
  };

  const handleGoogleLogin = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    setLoading(true);
    try {
      const res = await loginWithGoogle();
      if (!res.ok) {
        setErrorMsg(
          res.error ||
            (isAr
              ? 'تعذر تسجيل الدخول عبر Google.'
              : 'Could not complete Google sign-in.')
        );
        return;
      }
      onSuccess?.({ isNewUser: false });
      onClose();
    } catch (err) {
      setErrorMsg(mapFirebaseAuthError(err, language));
    } finally {
      setLoading(false);
    }
  };

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);

    if (!name.trim()) {
      setErrorMsg(isAr ? 'يرجى إدخال الاسم الكامل.' : 'Please enter your display name.');
      return;
    }
    if (!email.trim()) {
      setErrorMsg(isAr ? 'يرجى إدخال البريد الإلكتروني.' : 'Please enter your email address.');
      return;
    }
    if (!pwStrength.valid) {
      setErrorMsg(
        isAr
          ? 'كلمة المرور يجب أن لا تقل عن 8 أحرف وتحتوي على حروف وأرقام.'
          : 'Password must be at least 8 characters and include at least one letter and one number.'
      );
      return;
    }
    if (password !== confirmPassword) {
      setErrorMsg(
        isAr
          ? 'كلمتا المرور غير متطابقتين.'
          : 'Passwords do not match. Please re-enter them.'
      );
      return;
    }

    setLoading(true);
    const res = await registerWithEmail({
      name: name.trim(),
      email: email.trim(),
      password,
    });
    setLoading(false);

    if (!res.ok) {
      setErrorMsg(res.error || (isAr ? 'فشل إنشاء الحساب.' : 'Registration failed.'));
      return;
    }

    onSuccess?.({ isNewUser: true });
    if (res.needsEmailVerification) {
      setMode('verify-pending');
      setStatusMsg(
        isAr
          ? 'تم إنشاء حسابكِ وإرسال رابط التفعيل إلى بريدكِ الإلكتروني.'
          : 'Account created! A verification link has been sent to your email.'
      );
    } else {
      onClose();
    }
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);

    if (!email.trim() || !password) {
      setErrorMsg(
        isAr
          ? 'يرجى إدخال البريد الإلكتروني وكلمة المرور.'
          : 'Please enter both email and password.'
      );
      return;
    }

    setLoading(true);
    const res = await loginWithEmail({ email: email.trim(), password });
    setLoading(false);

    if (!res.ok) {
      setErrorMsg(res.error || (isAr ? 'فشل تسجيل الدخول.' : 'Sign-in failed.'));
      return;
    }

    onSuccess?.({ isNewUser: false });
    onClose();
  };

  const handlePasswordReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setStatusMsg(null);
    if (!email.trim()) {
      setErrorMsg(isAr ? 'يرجى إدخال البريد الإلكتروني.' : 'Please enter your email address.');
      return;
    }
    setLoading(true);
    const res = await sendPasswordReset(email.trim());
    setLoading(false);

    if (!res.ok) {
      setErrorMsg(res.error || (isAr ? 'تعذر إرسال رابط استعادة كلمة المرور.' : 'Could not send reset email.'));
      return;
    }

    setStatusMsg(
      isAr
        ? 'تم إرسال رابط إعادة تعيين كلمة المرور إلى بريدكِ الإلكتروني. يرجى مراجعة البريد الوارد أو الرسائل غير المرغوب فيها.'
        : 'Password reset link sent. Please check your inbox (and spam folder).'
    );
  };

  const handleResendVerification = async () => {
    setErrorMsg(null);
    setStatusMsg(null);
    setLoading(true);
    const res = await resendVerificationEmail();
    setLoading(false);
    if (!res.ok) {
      setErrorMsg(res.error || (isAr ? 'تعذر إعادة إرسال رابط التفعيل.' : 'Could not resend verification email.'));
      return;
    }
    setStatusMsg(
      isAr
        ? 'تمت إعادة إرسال رسالة التفعيل إلى بريدكِ الإلكتروني.'
        : 'Verification email re-sent. Please check your inbox.'
    );
  };

  const handleRefreshVerification = async () => {
    setErrorMsg(null);
    setLoading(true);
    const verifiedNow = await refreshAuthUser();
    setLoading(false);
    if (verifiedNow) {
      onClose();
    } else {
      setStatusMsg(
        isAr
          ? 'لم يتم تأكيد البريد بعد. اضغطي على الرابط داخل بريدكِ ثم أعيدي المحاولة.'
          : 'Email is not verified yet. Open the link in your email, then click refresh again.'
      );
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-200 overflow-y-auto"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        dir={isAr ? 'rtl' : 'ltr'}
        className="relative w-full max-w-sm rounded-[36px] overflow-hidden shadow-2xl border border-[#D4AF37]/40 bg-[#070D1E] text-[#F5F5F0] flex flex-col p-4 min-[360px]:p-6 animate-in zoom-in-95 duration-200 my-auto justify-between"
      >
        <div className="absolute inset-0 pointer-events-none opacity-30 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-amber-900/40 via-rose-950/20 to-slate-950" />
        <div
          className="absolute inset-0 pointer-events-none opacity-20 mix-blend-screen bg-cover bg-center"
          style={{
            backgroundImage:
              'radial-gradient(circle at 50% 20%, rgba(212, 175, 55, 0.15) 0%, transparent 60%)',
          }}
        />

        <button
          type="button"
          onClick={onClose}
          className={`absolute top-4 end-4 p-2 rounded-full transition-colors z-20 cursor-pointer ${
            isDark
              ? 'text-slate-400 hover:text-white hover:bg-white/10'
              : 'text-slate-300 hover:text-white hover:bg-white/10'
          }`}
          aria-label={isAr ? 'إغلاق' : 'Close'}
        >
          <X className="w-5 h-5" />
        </button>

        <div className="relative z-10 flex flex-col items-center text-center mt-2">
          <h3 className="font-serif-brand text-2xl font-bold tracking-tight text-[#D4AF37] mb-5">
            Zawq<span className="text-white">.</span>
          </h3>

          {errorMsg && (
            <div className="w-full mb-4 p-3 rounded-2xl bg-rose-500/15 border border-rose-500/40 text-rose-200 text-xs flex items-start gap-2 text-start font-arabic">
              <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
              <span>{errorMsg}</span>
            </div>
          )}

          {statusMsg && (
            <div className="w-full mb-4 p-3 rounded-2xl bg-emerald-500/15 border border-emerald-500/40 text-emerald-200 text-xs flex items-start gap-2 text-start font-arabic">
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0 mt-0.5" />
              <span>{statusMsg}</span>
            </div>
          )}

          {mode === 'welcome' && (
            <div className="flex flex-col items-center w-full animate-in fade-in duration-300">
              <h2 className="text-2xl sm:text-3xl font-bold text-white font-arabic tracking-wide leading-snug">
                {isAr ? (
                  <>
                    احفظي مكتبتكِ
                    <br />
                    وشاركي اختياراتكِ
                  </>
                ) : (
                  <>
                    Save Your Library
                    <br />
                    &amp; Beauty Taste
                  </>
                )}
              </h2>

              <p className="text-xs sm:text-sm text-slate-300 font-arabic mt-3 max-w-xs leading-relaxed opacity-90">
                {isAr
                  ? 'سجلي بحسابكِ لحفظ تقييماتكِ ومكتبتكِ الشخصية بأمان عبر أجهزتكِ.'
                  : 'Create an account or sign in to securely sync your personal beauty library across devices.'}
              </p>

              <div className="w-full space-y-3 mt-7">
                <button
                  type="button"
                  onClick={() => handleSwitchMode('signup')}
                  className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-[#D4AF37] via-[#E2C366] to-[#D4AF37] text-slate-950 font-bold text-sm shadow-xl shadow-[#D4AF37]/20 hover:brightness-110 active:scale-[0.99] transition-all cursor-pointer font-arabic"
                >
                  {isAr ? 'إنشاء حساب جديد' : 'Create Account'}
                </button>

                <button
                  type="button"
                  onClick={() => handleSwitchMode('login')}
                  className="w-full py-3.5 rounded-2xl bg-[#0B142E] border border-[#D4AF37]/50 hover:border-[#D4AF37] text-[#F5F5F0] font-semibold text-sm hover:bg-[#121E42] active:scale-[0.99] transition-all cursor-pointer font-arabic"
                >
                  {isAr ? 'تسجيل الدخول' : 'Sign In'}
                </button>
              </div>

              <div className="flex items-center gap-3 w-full my-5">
                <span className="flex-1 h-px bg-slate-800" />
                <span className="text-xs text-slate-400 font-arabic">
                  {isAr ? 'أو متابعة سريعاً عبر' : 'Or continue with'}
                </span>
                <span className="flex-1 h-px bg-slate-800" />
              </div>

              <button
                type="button"
                disabled={loading}
                onClick={handleGoogleLogin}
                className="w-full py-3 px-4 rounded-2xl bg-[#0F1A3A] border border-slate-700 hover:border-[#D4AF37] flex items-center justify-center gap-2.5 text-slate-100 text-sm font-semibold hover:bg-[#14234D] transition-all cursor-pointer shadow-md disabled:opacity-60 font-arabic"
              >
                <svg className="w-4 h-4 fill-current" viewBox="0 0 24 24">
                  <path d="M12.24 10.285V13.8h6.887C18.2 16.14 15.65 17.8 12.24 17.8c-3.66 0-6.63-2.97-6.63-6.63s2.97-6.63 6.63-6.63c1.7 0 3.24.64 4.43 1.7l2.67-2.67C17.58 2.05 15.06 1.17 12.24 1.17 6.48 1.17 1.8 5.85 1.8 11.61s4.68 10.44 10.44 10.44c5.76 0 10.44-4.68 10.44-10.44 0-.7-.07-1.37-.2-2.025l-10.24.69z" />
                </svg>
                <span>{isAr ? 'المتابعة بحساب Google' : 'Continue with Google'}</span>
              </button>

              <button
                type="button"
                onClick={onClose}
                className="mt-4 text-xs text-slate-400 hover:text-[#D4AF37] transition-colors cursor-pointer font-arabic"
              >
                {isAr ? 'تصفح الكتالوج بدون حساب (زائر)' : 'Continue browsing catalog without an account'}
              </button>
            </div>
          )}

          {mode === 'signup' && (
            <form
              onSubmit={handleSignup}
              className="w-full text-start font-arabic space-y-3 animate-in fade-in duration-200"
            >
              <h3 className="text-xl font-bold text-center text-white mb-1">
                {isAr ? 'إنشاء حساب جديد' : 'Create Account'}
              </h3>

              <div>
                <label className="block text-xs text-slate-300 mb-1">
                  {isAr ? 'الاسم الكامل' : 'Display Name'}
                </label>
                <div className="relative">
                  <input
                    type="text"
                    required
                    maxLength={80}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder={isAr ? 'اكتبي اسمكِ' : 'Your name'}
                    className="w-full py-2.5 px-3 pe-9 bg-[#0E1733] border border-slate-700 rounded-xl text-sm text-white focus:outline-none focus:border-[#D4AF37]"
                  />
                  <User className="absolute end-3 top-3 w-4 h-4 text-slate-500" />
                </div>
              </div>

              <div>
                <label className="block text-xs text-slate-300 mb-1">
                  {isAr ? 'البريد الإلكتروني' : 'Email Address'}
                </label>
                <div className="relative">
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@example.com"
                    dir="ltr"
                    className="w-full py-2.5 px-3 pe-9 bg-[#0E1733] border border-slate-700 rounded-xl text-sm text-white focus:outline-none focus:border-[#D4AF37]"
                  />
                  <Mail className="absolute end-3 top-3 w-4 h-4 text-slate-500" />
                </div>
              </div>

              <div>
                <label className="block text-xs text-slate-300 mb-1">
                  {isAr ? 'كلمة المرور' : 'Password'}
                </label>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    dir="ltr"
                    className="w-full py-2.5 px-3 pe-16 bg-[#0E1733] border border-slate-700 rounded-xl text-sm text-white focus:outline-none focus:border-[#D4AF37]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute end-8 top-2.5 p-0.5 text-slate-400 hover:text-white cursor-pointer"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                  <Lock className="absolute end-3 top-3 w-4 h-4 text-slate-500" />
                </div>

                <div className="mt-2 space-y-1 text-[11px]">
                  <div className={`flex items-center gap-1.5 ${pwStrength.hasMinLength ? 'text-emerald-400' : 'text-slate-400'}`}>
                    <Check className="w-3 h-3" />
                    <span>{isAr ? '8 أحرف على الأقل' : 'At least 8 characters'}</span>
                  </div>
                  <div className={`flex items-center gap-1.5 ${pwStrength.hasLetter && pwStrength.hasNumber ? 'text-emerald-400' : 'text-slate-400'}`}>
                    <Check className="w-3 h-3" />
                    <span>{isAr ? 'تتضمن حروفاً وأرقاماً' : 'Includes letters and numbers'}</span>
                  </div>
                </div>
              </div>

              <div>
                <label className="block text-xs text-slate-300 mb-1">
                  {isAr ? 'تأكيد كلمة المرور' : 'Confirm Password'}
                </label>
                <input
                  type={showPassword ? 'text' : 'password'}
                  required
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="••••••••"
                  dir="ltr"
                  className="w-full py-2.5 px-3 bg-[#0E1733] border border-slate-700 rounded-xl text-sm text-white focus:outline-none focus:border-[#D4AF37]"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 mt-2 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E2C366] text-slate-950 font-bold text-sm hover:brightness-110 active:scale-[0.99] transition-all cursor-pointer disabled:opacity-60"
              >
                {loading
                  ? isAr ? 'جاري إنشاء الحساب...' : 'Creating account...'
                  : isAr ? 'تأكيد إنشاء الحساب' : 'Create Account'}
              </button>

              <button
                type="button"
                disabled={loading}
                onClick={handleGoogleLogin}
                className="w-full py-2.5 rounded-xl bg-[#0F1A3A] border border-slate-700 hover:border-[#D4AF37] text-xs font-semibold text-slate-200 transition-colors cursor-pointer"
              >
                {isAr ? 'أو التسجيل السريع عبر Google' : 'Or sign up with Google'}
              </button>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400 pt-1">
                <button
                  type="button"
                  onClick={() => handleSwitchMode('login')}
                  className="text-[#D4AF37] hover:underline cursor-pointer"
                >
                  {isAr ? 'لديكِ حساب بالفعل؟ سجلي الدخول' : 'Already have an account? Sign in'}
                </button>
                <button
                  type="button"
                  onClick={() => handleSwitchMode('welcome')}
                  className="text-slate-400 hover:text-white cursor-pointer"
                >
                  {isAr ? 'رجوع' : 'Back'}
                </button>
              </div>
            </form>
          )}

          {mode === 'login' && (
            <form
              onSubmit={handleLogin}
              className="w-full text-start font-arabic space-y-3 animate-in fade-in duration-200"
            >
              <h3 className="text-xl font-bold text-center text-white mb-1">
                {isAr ? 'تسجيل الدخول' : 'Sign In'}
              </h3>

              <div>
                <label className="block text-xs text-slate-300 mb-1">
                  {isAr ? 'البريد الإلكتروني' : 'Email Address'}
                </label>
                <div className="relative">
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@example.com"
                    dir="ltr"
                    className="w-full py-2.5 px-3 pe-9 bg-[#0E1733] border border-slate-700 rounded-xl text-sm text-white focus:outline-none focus:border-[#D4AF37]"
                  />
                  <Mail className="absolute end-3 top-3 w-4 h-4 text-slate-500" />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1">
                  <label className="text-xs text-slate-300">
                    {isAr ? 'كلمة المرور' : 'Password'}
                  </label>
                  <button
                    type="button"
                    onClick={() => handleSwitchMode('reset')}
                    className="text-[11px] text-[#D4AF37] hover:underline cursor-pointer"
                  >
                    {isAr ? 'نسيتِ كلمة المرور؟' : 'Forgot password?'}
                  </button>
                </div>
                <div className="relative">
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    dir="ltr"
                    className="w-full py-2.5 px-3 pe-16 bg-[#0E1733] border border-slate-700 rounded-xl text-sm text-white focus:outline-none focus:border-[#D4AF37]"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    className="absolute end-8 top-2.5 p-0.5 text-slate-400 hover:text-white cursor-pointer"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                  <Lock className="absolute end-3 top-3 w-4 h-4 text-slate-500" />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 mt-2 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E2C366] text-slate-950 font-bold text-sm hover:brightness-110 active:scale-[0.99] transition-all cursor-pointer disabled:opacity-60"
              >
                {loading
                  ? isAr ? 'جاري التحقق...' : 'Signing in...'
                  : isAr ? 'دخول' : 'Sign In'}
              </button>

              <button
                type="button"
                disabled={loading}
                onClick={handleGoogleLogin}
                className="w-full py-2.5 rounded-xl bg-[#0F1A3A] border border-slate-700 hover:border-[#D4AF37] text-xs font-semibold text-slate-200 transition-colors cursor-pointer"
              >
                {isAr ? 'المتابعة بحساب Google' : 'Continue with Google'}
              </button>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400 pt-1">
                <button
                  type="button"
                  onClick={() => handleSwitchMode('signup')}
                  className="text-[#D4AF37] hover:underline cursor-pointer"
                >
                  {isAr ? 'ليس لديكِ حساب؟ سجلي الآن' : 'New to Zawq? Create account'}
                </button>
                <button
                  type="button"
                  onClick={() => handleSwitchMode('welcome')}
                  className="text-slate-400 hover:text-white cursor-pointer"
                >
                  {isAr ? 'رجوع' : 'Back'}
                </button>
              </div>
            </form>
          )}

          {mode === 'reset' && (
            <form
              onSubmit={handlePasswordReset}
              className="w-full text-start font-arabic space-y-3 animate-in fade-in duration-200"
            >
              <div className="flex flex-col items-center text-center mb-1">
                <div className="w-11 h-11 rounded-2xl bg-[#D4AF37]/15 border border-[#D4AF37]/40 flex items-center justify-center text-[#D4AF37] mb-2">
                  <KeyRound className="w-5 h-5" />
                </div>
                <h3 className="text-lg font-bold text-white">
                  {isAr ? 'استعادة كلمة المرور' : 'Reset Password'}
                </h3>
                <p className="text-xs text-slate-400 mt-1">
                  {isAr
                    ? 'أدخلي بريدكِ الإلكتروني وسنرسل لكِ رابط إعادة تعيين كلمة المرور.'
                    : 'Enter your email and we will send you a password reset link.'}
                </p>
              </div>

              <div>
                <label className="block text-xs text-slate-300 mb-1">
                  {isAr ? 'البريد الإلكتروني' : 'Email Address'}
                </label>
                <input
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@example.com"
                  dir="ltr"
                  className="w-full py-2.5 px-3 bg-[#0E1733] border border-slate-700 rounded-xl text-sm text-white focus:outline-none focus:border-[#D4AF37]"
                />
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E2C366] text-slate-950 font-bold text-sm hover:brightness-110 transition-all cursor-pointer disabled:opacity-60"
              >
                {loading
                  ? isAr ? 'جاري الإرسال...' : 'Sending...'
                  : isAr ? 'إرسال رابط التعيين' : 'Send Reset Link'}
              </button>

              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-400 pt-1">
                <button
                  type="button"
                  onClick={() => handleSwitchMode('login')}
                  className="text-[#D4AF37] hover:underline cursor-pointer"
                >
                  {isAr ? 'العودة لتسجيل الدخول' : 'Back to Sign In'}
                </button>
              </div>
            </form>
          )}

          {mode === 'verify-pending' && (
            <div className="w-full text-center font-arabic space-y-4 animate-in fade-in duration-200">
              <div className="w-12 h-12 rounded-2xl bg-[#D4AF37]/15 border border-[#D4AF37]/40 flex items-center justify-center text-[#D4AF37] mx-auto">
                <Mail className="w-6 h-6" />
              </div>

              <div>
                <h3 className="text-lg font-bold text-white">
                  {isAr ? 'فعّلي بريدكِ الإلكتروني' : 'Verify Your Email'}
                </h3>
                <p className="text-xs text-slate-300 mt-1.5 leading-relaxed">
                  {isAr
                    ? `أرسلنا رسالة تفعيل إلى ${firebaseUser?.email || email}. يرجى فتح الرابط لتأمين حسابكِ ومزامنة مكتبتكِ.`
                    : `We sent a verification link to ${firebaseUser?.email || email}. Click the link in your inbox to verify your account.`}
                </p>
              </div>

              <div className="space-y-2.5">
                <button
                  type="button"
                  disabled={loading}
                  onClick={handleRefreshVerification}
                  className="w-full py-3 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E2C366] text-slate-950 font-bold text-xs flex items-center justify-center gap-2 hover:brightness-110 cursor-pointer disabled:opacity-60"
                >
                  <RefreshCw className={`w-4 h-4 ${loading ? 'animate-spin' : ''}`} />
                  <span>
                    {isAr ? 'تم التفعيل — تحديث الحالة' : "I've Verified — Refresh Status"}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={loading}
                  onClick={handleResendVerification}
                  className="w-full py-2.5 rounded-xl bg-[#0F1A3A] border border-slate-700 hover:border-[#D4AF37] text-slate-200 font-semibold text-xs cursor-pointer disabled:opacity-60"
                >
                  {isAr ? 'إعادة إرسال رابط التفعيل' : 'Resend Verification Email'}
                </button>

                <button
                  type="button"
                  onClick={onClose}
                  className="w-full py-2 text-xs text-slate-400 hover:text-white cursor-pointer"
                >
                  {isAr ? 'متابعة التصفح الآن' : 'Continue to App'}
                </button>
              </div>
            </div>
          )}
        </div>

        <p className="text-[10px] text-center text-slate-500 font-sans mt-5 relative z-10">
          {isAr
            ? 'بتسجيلكِ فإنكِ توافقين على شروط الاستخدام وسياسة الخصوصية لمنصة ذوق.'
            : "By signing up, you agree to Zawq's Terms of Service & Privacy Policy."}
        </p>
      </div>
    </div>
  );
};
