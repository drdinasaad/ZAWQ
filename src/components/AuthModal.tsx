import React, { useState } from 'react';
import { X, Sparkles, Mail, Lock, User, ArrowRight, Check } from 'lucide-react';
import { UserProfile } from '../types';

interface AuthModalProps {
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (profile: Partial<UserProfile>) => void;
  language: 'en' | 'ar';
  theme: 'dark' | 'light';
}

export const AuthModal: React.FC<AuthModalProps> = ({
  isOpen,
  onClose,
  onSuccess,
  language,
  theme,
}) => {
  const [mode, setMode] = useState<'welcome' | 'signup' | 'login'>('welcome');
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  if (!isOpen) return null;

  const isDark = theme === 'dark';

  const handleGuestContinue = () => {
    onSuccess({
      name: language === 'ar' ? 'ضيفة ذوق' : 'Guest Explorer',
      isGuest: true,
    });
    onClose();
  };

  const handleSocialLogin = (provider: string) => {
    setLoading(true);
    setTimeout(() => {
      setLoading(false);
      onSuccess({
        name: provider === 'apple' ? 'Dina Saad' : 'Sarah Ahmed',
        email: `user@${provider.toLowerCase()}.com`,
        isGuest: false,
      });
      onClose();
    }, 600);
  };

  const handleSubmitForm = (e: React.FormEvent) => {
    e.preventDefault();
    if (!email) return;
    setLoading(true);
    setTimeout(() => {
      setLoading(false);
      onSuccess({
        name: name || (language === 'ar' ? 'جميلة ذوق' : 'Zawq Member'),
        email,
        isGuest: false,
      });
      onClose();
    }, 700);
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in duration-200"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="relative w-full max-w-sm rounded-[36px] overflow-hidden shadow-2xl border border-[#D4AF37]/40 bg-[#070D1E] text-[#F5F5F0] flex flex-col p-6 animate-in zoom-in-95 duration-200 min-h-[520px] justify-between"
      >
        {/* Moody Floral Background Texture matching 1__00290797.png right */}
        <div className="absolute inset-0 pointer-events-none opacity-30 bg-[radial-gradient(ellipse_at_top,_var(--tw-gradient-stops))] from-amber-900/40 via-rose-950/20 to-slate-950" />
        <div
          className="absolute inset-0 pointer-events-none opacity-20 mix-blend-screen bg-cover bg-center"
          style={{
            backgroundImage:
              'radial-gradient(circle at 50% 20%, rgba(212, 175, 55, 0.15) 0%, transparent 60%)',
          }}
        />

        {/* Close Button */}
        <button
          onClick={onClose}
          className={`absolute top-4 right-4 p-2 rounded-full transition-colors z-20 cursor-pointer ${
            isDark
              ? 'text-slate-400 hover:text-white hover:bg-white/10'
              : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
          }`}
          aria-label="Close"
        >
          <X className="w-5 h-5" />
        </button>

        {/* Content Body */}
        <div className="relative z-10 flex flex-col items-center text-center mt-2">
          {/* Logo */}
          <h3 className="font-serif-brand text-2xl font-bold tracking-tight text-[#D4AF37] mb-6">
            Zawq<span className="text-white">.</span>
          </h3>

          {mode === 'welcome' && (
            <div className="flex flex-col items-center animate-in fade-in duration-300">
              {/* Arabic Heading matching 1__00290797.png */}
              <h2 className="text-2xl sm:text-3xl font-bold text-white font-arabic tracking-wide leading-snug">
                احفظي مكتبتكِ
                <br />
                و شاركيها
              </h2>

              <p className="text-xs sm:text-sm text-slate-300 font-arabic mt-3 max-w-xs leading-relaxed opacity-90">
                سجلي لحفظ تفضيلاتكِ ومشاركتها مع مجتمع الجمال واحصلي على عينات مجانية
              </p>

              {/* Action Buttons */}
              <div className="w-full space-y-3 mt-8">
                {/* Sign Up Button (Solid Gold) */}
                <button
                  onClick={() => setMode('signup')}
                  className="w-full py-3.5 rounded-2xl bg-gradient-to-r from-[#D4AF37] via-[#E2C366] to-[#D4AF37] text-slate-950 font-bold text-sm shadow-xl shadow-[#D4AF37]/20 hover:brightness-110 active:scale-[0.99] transition-all cursor-pointer font-arabic"
                >
                  إنشاء حساب
                </button>

                {/* Continue as Guest Button (Dark with Gold outline) */}
                <button
                  onClick={handleGuestContinue}
                  className="w-full py-3.5 rounded-2xl bg-[#0B142E] border border-[#D4AF37]/50 hover:border-[#D4AF37] text-[#F5F5F0] font-semibold text-sm hover:bg-[#121E42] active:scale-[0.99] transition-all cursor-pointer font-arabic"
                >
                  متابعة كضيف
                </button>
              </div>

              {/* Divider Text */}
              <div className="flex items-center gap-3 w-full my-6">
                <span className="flex-1 h-px bg-slate-800" />
                <span className="text-xs text-slate-400 font-arabic">أو سجلي باستخدام</span>
                <span className="flex-1 h-px bg-slate-800" />
              </div>

              {/* 3 Social Buttons matching 1__00290797.png */}
              <div className="flex items-center justify-center gap-4">
                {/* Google */}
                <button
                  onClick={() => handleSocialLogin('Google')}
                  className="w-12 h-12 rounded-full bg-[#0F1A3A] border border-slate-700 hover:border-[#D4AF37] flex items-center justify-center text-slate-200 hover:scale-110 transition-all cursor-pointer shadow-md"
                  title="Google"
                >
                  <svg className="w-5 h-5 fill-current" viewBox="0 0 24 24">
                    <path d="M12.24 10.285V13.8h6.887C18.2 16.14 15.65 17.8 12.24 17.8c-3.66 0-6.63-2.97-6.63-6.63s2.97-6.63 6.63-6.63c1.7 0 3.24.64 4.43 1.7l2.67-2.67C17.58 2.05 15.06 1.17 12.24 1.17 6.48 1.17 1.8 5.85 1.8 11.61s4.68 10.44 10.44 10.44c5.76 0 10.44-4.68 10.44-10.44 0-.7-.07-1.37-.2-2.025l-10.24.69z"/>
                  </svg>
                </button>

                {/* Apple */}
                <button
                  onClick={() => handleSocialLogin('Apple')}
                  className="w-12 h-12 rounded-full bg-[#0F1A3A] border border-slate-700 hover:border-[#D4AF37] flex items-center justify-center text-slate-200 hover:scale-110 transition-all cursor-pointer shadow-md"
                  title="Apple"
                >
                  <svg className="w-5 h-5 fill-current" viewBox="0 0 24 24">
                    <path d="M18.71 19.5c-.83 1.24-1.71 2.45-3.05 2.47-1.34.03-1.77-.79-3.29-.79-1.53 0-2 .77-3.27.82-1.31.05-2.3-1.32-3.14-2.53C4.25 17 2.94 12.45 4.7 9.39c.87-1.52 2.43-2.48 4.12-2.51 1.28-.02 2.5.87 3.29.87.78 0 2.26-1.07 3.81-.91.65.03 2.47.26 3.64 1.98-.09.06-2.17 1.28-2.15 3.81.03 3.02 2.65 4.03 2.68 4.04-.03.07-.42 1.44-1.38 2.83M15.97 6.37c.62-.75 1.04-1.8 1.01-2.87-.9.04-2 .6-2.65 1.36-.58.68-.99 1.74-.93 2.78 1.02.08 2.06-.52 2.57-1.27z"/>
                  </svg>
                </button>

                {/* Email */}
                <button
                  onClick={() => setMode('signup')}
                  className="w-12 h-12 rounded-full bg-[#0F1A3A] border border-slate-700 hover:border-[#D4AF37] flex items-center justify-center text-slate-200 hover:scale-110 transition-all cursor-pointer shadow-md"
                  title="Email"
                >
                  <Mail className="w-5 h-5 text-[#D4AF37]" />
                </button>
              </div>
            </div>
          )}

          {(mode === 'signup' || mode === 'login') && (
            <form onSubmit={handleSubmitForm} className="w-full text-right font-arabic space-y-3 animate-in fade-in duration-200">
              <h3 className="text-xl font-bold text-center text-white mb-2">
                {mode === 'signup' ? 'إنشاء حساب جديد' : 'تسجيل الدخول'}
              </h3>

              {mode === 'signup' && (
                <div>
                  <label className="block text-xs text-slate-300 mb-1">الاسم الكامل</label>
                  <div className="relative">
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="دينا سعد"
                      className="w-full py-2.5 px-3 bg-[#0E1733] border border-slate-700 rounded-xl text-sm text-white focus:outline-none focus:border-[#D4AF37]"
                    />
                    <User className="absolute left-3 top-3 w-4 h-4 text-slate-500" />
                  </div>
                </div>
              )}

              <div>
                <label className="block text-xs text-slate-300 mb-1">البريد الإلكتروني</label>
                <div className="relative">
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@example.com"
                    className="w-full py-2.5 px-3 bg-[#0E1733] border border-slate-700 rounded-xl text-sm text-white focus:outline-none focus:border-[#D4AF37]"
                  />
                  <Mail className="absolute left-3 top-3 w-4 h-4 text-slate-500" />
                </div>
              </div>

              <div>
                <label className="block text-xs text-slate-300 mb-1">كلمة المرور</label>
                <div className="relative">
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="••••••••"
                    className="w-full py-2.5 px-3 bg-[#0E1733] border border-slate-700 rounded-xl text-sm text-white focus:outline-none focus:border-[#D4AF37]"
                  />
                  <Lock className="absolute left-3 top-3 w-4 h-4 text-slate-500" />
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full py-3 mt-4 rounded-xl bg-gradient-to-r from-[#D4AF37] to-[#E2C366] text-slate-950 font-bold text-sm hover:brightness-110 active:scale-[0.99] transition-all cursor-pointer"
              >
                {loading ? 'جاري التحميل...' : mode === 'signup' ? 'تأكيد التسجيل ✨' : 'دخول'}
              </button>

              <div className="flex items-center justify-between text-xs text-slate-400 pt-2">
                <button
                  type="button"
                  onClick={() => setMode(mode === 'signup' ? 'login' : 'signup')}
                  className="text-[#D4AF37] hover:underline"
                >
                  {mode === 'signup' ? 'لديكِ حساب بالفعل؟ سجلي الدخول' : 'ليس لديكِ حساب؟ سجلي الآن'}
                </button>
                <button
                  type="button"
                  onClick={() => setMode('welcome')}
                  className={`cursor-pointer transition-colors ${
                    isDark ? 'text-slate-400 hover:text-white' : 'text-slate-600 hover:text-slate-950 font-medium'
                  }`}
                >
                  {language === 'ar' ? 'الرجوع' : 'Back'}
                </button>
              </div>
            </form>
          )}
        </div>

        {/* Footer info */}
        <p className="text-[10px] text-center text-slate-500 font-sans mt-4 relative z-10">
          By signing up, you agree to Zawq's Terms of Service & Privacy Policy.
        </p>
      </div>
    </div>
  );
};
