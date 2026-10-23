import React, { useState } from 'react';
import { Lock, Mail, ShieldCheck, ArrowRight, Sparkles } from 'lucide-react';

interface AdminLoginProps {
  onLoginSuccess: () => void;
  onExit: () => void;
}

export const AdminLogin: React.FC<AdminLoginProps> = ({ onLoginSuccess, onExit }) => {
  const [email, setEmail] = useState('admin@zawq.eg');
  const [password, setPassword] = useState('zawq2026');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');

    setTimeout(() => {
      if (email.trim().toLowerCase() === 'admin@zawq.eg' && password === 'zawq2026') {
        onLoginSuccess();
      } else {
        setError('Invalid credentials. Use demo: admin@zawq.eg / zawq2026');
      }
      setLoading(false);
    }, 600);
  };

  return (
    <div className="min-h-screen bg-[#F1F5F9] text-slate-800 flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-white rounded-3xl border border-slate-200 shadow-[0_10px_35px_rgba(0,0,0,0.06)] p-8">
        {/* Brand Header */}
        <div className="flex flex-col items-center text-center mb-6">
          <div className="w-12 h-12 rounded-2xl bg-amber-50 border border-amber-200 flex items-center justify-center text-[#D4AF37] mb-3 shadow-sm">
            <ShieldCheck className="w-6 h-6" />
          </div>
          <h2 className="font-serif-brand text-2xl font-bold tracking-tight text-slate-900">
            Zawq<span className="text-[#D4AF37]">.</span> Admin Console
          </h2>
          <p className="text-xs text-slate-500 mt-1">
            Operational Management • Protected Access
          </p>
        </div>

        {error && (
          <div className="mb-4 p-3 rounded-xl bg-rose-50 border border-rose-200 text-rose-700 text-xs text-center font-medium">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">
              Admin Email
            </label>
            <div className="relative">
              <input
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@zawq.eg"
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
                placeholder="••••••••"
                className="w-full py-2.5 pl-10 pr-3 rounded-xl border border-slate-200 text-xs focus:outline-none focus:border-[#D4AF37] focus:ring-1 focus:ring-[#D4AF37]"
              />
              <Lock className="absolute left-3.5 top-3 w-4 h-4 text-slate-400" />
            </div>
          </div>

          <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 text-[11px] text-slate-500">
            Demo Credentials: <strong className="text-slate-800">admin@zawq.eg</strong> / <strong className="text-slate-800">zawq2026</strong>
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-bold text-xs shadow-lg transition-all flex items-center justify-center gap-2 cursor-pointer"
          >
            <span>{loading ? 'Authenticating...' : 'Sign In to Admin Console'}</span>
            <ArrowRight className="w-4 h-4" />
          </button>
        </form>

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
