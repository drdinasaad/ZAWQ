import React, { useState } from 'react';
import { X, Star, Recycle, CheckCircle, Video, ShieldCheck } from 'lucide-react';
import confetti from 'canvas-confetti';
import { UserProfile } from '../types';

interface EcoPointsModalProps {
  isOpen: boolean;
  onClose: () => void;
  userProfile: UserProfile;
  onRedeemPoints: (pointsCost: number, discountEgp: number) => void;
  language: 'en' | 'ar';
  theme: 'dark' | 'light';
}

export const EcoPointsModal: React.FC<EcoPointsModalProps> = ({
  isOpen,
  onClose,
  userProfile,
  onRedeemPoints,
  language,
  theme,
}) => {
  const [activeTab, setActiveTab] = useState<'redeem' | 'recycle'>('redeem');
  const [recyclingSuccess, setRecyclingSuccess] = useState(false);
  const [isSimulatingUpload, setIsSimulatingUpload] = useState(false);
  const [selectedMachine, setSelectedMachine] = useState('Can Bank - Cairo Festival City');
  const isDark = theme === 'dark';

  if (!isOpen) return null;

  const handleSimulateRecycling = () => {
    setIsSimulatingUpload(true);
    setTimeout(() => {
      setIsSimulatingUpload(false);
      setRecyclingSuccess(true);
      confetti({
        particleCount: 70,
        spread: 60,
        origin: { y: 0.6 },
        colors: ['#10b981', '#34d399', '#D4AF37'],
      });
      onRedeemPoints(-150, 0);
    }, 1800);
  };

  const handleRedeem = (cost: number, discount: number) => {
    if (userProfile.points >= cost) {
      confetti({
        particleCount: 90,
        spread: 70,
        origin: { y: 0.6 },
        colors: ['#D4AF37', '#F59E0B', '#FFFFFF'],
      });
      onRedeemPoints(cost, discount);
    } else {
      alert(language === 'ar' ? 'رصيد نقاطك غير كافٍ' : 'Not enough Eco Points for this voucher');
    }
  };

  return (
    <div
      onClick={onClose}
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-6 bg-slate-950/80 backdrop-blur-md animate-in fade-in duration-200"
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className={`relative w-full max-w-lg rounded-3xl border shadow-2xl p-4 sm:p-8 overflow-hidden ${
          isDark
            ? 'bg-[#1C2541] border-[#D4AF37]/30 text-[#F5F5F0]'
            : 'bg-white border-[#E5E5DF] text-[#0A1128] shadow-[0_12px_45px_rgba(10,17,40,0.12)]'
        }`}
      >
        {/* Glow */}
        <div className="absolute -top-20 -right-20 w-44 h-44 bg-emerald-500/10 rounded-full blur-3xl pointer-events-none" />

        {/* Top Header */}
        <div className={`flex items-center justify-between gap-2 pb-4 border-b mb-6 ${isDark ? 'border-slate-800' : 'border-[#E5E5DF]'}`}>
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-full bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-500 shrink-0">
              <Recycle className="w-5 h-5" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base sm:text-lg font-bold font-serif-brand font-arabic truncate">
                {language === 'ar' ? 'نقاط ذوق البيئية (Eco Points)' : 'Zawq Eco Points & Profile'}
              </h3>
              <p className="text-xs text-slate-400 truncate">
                {userProfile.name} · {userProfile.email}
              </p>
            </div>
          </div>
          <button
            onClick={onClose}
            className={`p-1.5 rounded-lg transition-colors cursor-pointer shrink-0 ${
              isDark
                ? 'text-slate-400 hover:text-white hover:bg-slate-800'
                : 'text-slate-500 hover:text-slate-900 hover:bg-slate-100'
            }`}
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Current Points Balance Box */}
        <div
          className={`p-4 rounded-2xl border flex items-center justify-between mb-6 ${
            isDark
              ? 'bg-[#10192d] border-emerald-500/30'
              : 'bg-[#F5F5F0] border-emerald-500/30'
          }`}
        >
          <div>
            <span className="text-[11px] uppercase tracking-wider text-emerald-500 font-semibold block mb-0.5">
              {language === 'ar' ? 'رصيدك الحالي من النقاط' : 'Current Eco Points'}
            </span>
            <div className="flex items-center gap-2">
              <span className="text-3xl font-extrabold font-mono tabular-nums">
                {userProfile.points.toLocaleString()}
              </span>
              <span className="text-xs text-[#D4AF37] font-bold">pts</span>
            </div>
          </div>
          <div
            className={`w-12 h-12 rounded-2xl border border-emerald-500/40 flex items-center justify-center text-[#D4AF37] ${
              isDark ? 'bg-[#0A1128]' : 'bg-white'
            }`}
          >
            <Star className="w-6 h-6 fill-[#D4AF37]" />
          </div>
        </div>

        {/* Navigation Tabs */}
        <div className={`flex items-center p-1 rounded-xl border mb-6 ${isDark ? 'bg-[#10192d] border-slate-800' : 'bg-[#EAEAE4] border-[#D5D5CE]'}`}>
          <button
            onClick={() => setActiveTab('redeem')}
            className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
              activeTab === 'redeem'
                ? isDark
                  ? 'bg-[#1C2541] text-[#D4AF37] shadow-sm'
                  : 'bg-white text-[#0A1128] font-bold shadow-sm'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            {language === 'ar' ? 'استبدال النقاط بخصومات' : 'Redeem Vouchers'}
          </button>
          <button
            onClick={() => setActiveTab('recycle')}
            className={`flex-1 py-2 text-xs font-semibold rounded-lg transition-all cursor-pointer ${
              activeTab === 'recycle'
                ? isDark
                  ? 'bg-[#1C2541] text-emerald-400 shadow-sm'
                  : 'bg-white text-emerald-600 font-bold shadow-sm'
                : 'text-slate-500 hover:text-slate-800'
            }`}
          >
            {language === 'ar' ? 'تدوير العبوات (Can Bank)' : 'Circular Recycling'}
          </button>
        </div>

        {/* TAB 1: REDEEM OPTIONS */}
        {activeTab === 'redeem' && (
          <div className="space-y-3">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2">
              {language === 'ar' ? 'خيارات الاستبدال المتاحة' : 'Redemption Options'}
            </h4>

            {[
              { points: 100, discount: 10, label: '10 EGP off (applied at checkout)' },
              { points: 500, discount: 50, label: '50 EGP off sample box or order' },
              { points: 1000, discount: 100, label: '100 EGP off full size order' },
            ].map((opt) => {
              const canAfford = userProfile.points >= opt.points;
              return (
                <div
                  key={opt.points}
                  className={`p-3.5 rounded-xl border flex flex-wrap sm:flex-nowrap items-center justify-between gap-2 ${
                    isDark ? 'bg-[#10192d] border-slate-800' : 'bg-[#F5F5F0] border-[#E5E5DF]'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2 flex-wrap">
                      <span className="text-sm font-bold font-mono tabular-nums">
                        {opt.points} pts
                      </span>
                      <span className="text-slate-400">=</span>
                      <span className="text-sm font-bold text-[#D4AF37] font-mono tabular-nums">
                        {opt.discount} EGP off
                      </span>
                    </div>
                    <p className="text-[11px] text-slate-400">{opt.label}</p>
                  </div>

                  <button
                    onClick={() => handleRedeem(opt.points, opt.discount)}
                    disabled={!canAfford}
                    className={`px-4 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer shrink-0 ${
                      canAfford
                        ? 'bg-gradient-to-r from-[#D4AF37] to-[#C79448] text-slate-950 shadow-md hover:brightness-105 active:scale-95'
                        : 'opacity-40 cursor-not-allowed'
                    }`}
                  >
                    {language === 'ar' ? 'استبدال' : 'Redeem'}
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {/* TAB 2: RECYCLING */}
        {activeTab === 'recycle' && (
          <div className="space-y-4">
            <div className="p-3.5 rounded-xl bg-emerald-500/10 border border-emerald-500/30 flex items-start gap-3">
              <ShieldCheck className="w-5 h-5 text-emerald-500 shrink-0 mt-0.5" />
              <div>
                <h5 className="text-xs font-bold text-emerald-500">
                  {language === 'ar' ? 'مبادرة الاستدامة والاقتصاد الدائري' : 'Can Bank Partnership & ESG Verified'}
                </h5>
                <p className="text-[11px] text-slate-400 leading-relaxed font-arabic">
                  {language === 'ar'
                    ? 'أعيدي تدوير عبوات السيروم الزجاجية الفارغة في ماكينات Can Bank الذكية بمصر واكسبي 150 نقطة فورية لكل عبوة!'
                    : 'Drop your empty cosmetic glass dropper bottles in smart Can Bank vending machines in Cairo/Giza to earn 150 Eco Points per bottle.'}
                </p>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-400 mb-1">
                {language === 'ar' ? 'اختر أقرب ماكينة إيداع' : 'Select Smart Vending Station'}
              </label>
              <select
                value={selectedMachine}
                onChange={(e) => setSelectedMachine(e.target.value)}
                className={`w-full max-w-full min-w-0 text-xs p-2.5 rounded-xl border focus:border-emerald-500 focus:outline-none ${
                  isDark ? 'bg-[#10192d] text-slate-200 border-slate-700' : 'bg-[#F5F5F0] text-[#0A1128] border-[#E5E5DF]'
                }`}
              >
                <option>Can Bank - Cairo Festival City (New Cairo)</option>
                <option>Can Bank - Mall of Arabia (6th of October)</option>
                <option>Can Bank - Arkan Plaza (Sheikh Zayed)</option>
                <option>Can Bank - Citystars (Nasr City)</option>
              </select>
            </div>

            <div
              className={`p-4 rounded-2xl border border-dashed flex flex-col items-center text-center ${
                isDark ? 'bg-[#0A1128] border-slate-700' : 'bg-[#F5F5F0] border-[#D5D5CE]'
              }`}
            >
              <Video className="w-8 h-8 text-[#D4AF37] mb-2" />
              <p className="text-xs font-semibold mb-1">
                {language === 'ar' ? 'تسجيل إيداع العبوة بالفيديو' : 'Verify Video Recycling Drop'}
              </p>
              <p className="text-[11px] text-slate-400 max-w-xs mb-3">
                {language === 'ar'
                  ? 'سجلي 5 ثوانٍ لإسقاط العبوة الفارغة في الماكينة للتحقق التلقائي'
                  : 'Quick 5-second video drop verification for brand ESG transparency'}
              </p>

              <button
                onClick={handleSimulateRecycling}
                disabled={isSimulatingUpload}
                className="flex items-center gap-2 px-6 py-2.5 rounded-full bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-bold text-xs transition-all cursor-pointer shadow-md"
              >
                {isSimulatingUpload ? (
                  <span>Verifying Video with AI...</span>
                ) : (
                  <>
                    <Recycle className="w-4 h-4" />
                    <span>{language === 'ar' ? 'تأكيد الإيداع واكتساب 150 نقطة' : 'Deposit & Claim +150 Points'}</span>
                  </>
                )}
              </button>
            </div>

            {recyclingSuccess && (
              <div className="p-3 rounded-xl bg-emerald-500/15 border border-emerald-500/30 text-emerald-500 text-xs flex items-center gap-2 animate-in fade-in">
                <CheckCircle className="w-4 h-4 shrink-0 text-emerald-500" />
                <span>
                  {language === 'ar'
                    ? 'تم توثيق الإيداع بنجاح! أضيفت 150 نقطة لحسابك'
                    : 'Deposit verified! 150 Eco Points added to your balance.'}
                </span>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
};
