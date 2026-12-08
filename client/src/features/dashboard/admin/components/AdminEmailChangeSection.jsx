import { useState } from 'react';
import { MailCheck, ShieldCheck } from 'lucide-react';
import { useAuth } from '../../../../context/AuthContext.jsx';
import { api } from '../../../../services/api.js';
import { PasswordInput } from '../../../../components/common/PasswordInput.jsx';

/**
 * Secure Admin login email change workflow (password + Brevo email OTP verification).
 */
export function AdminEmailChangeSection() {
  const { user, refreshUser } = useAuth();
  const [step, setStep] = useState('request'); // 'request' | 'confirm'
  const [currentPassword, setCurrentPassword] = useState('');
  const [newEmail, setNewEmail] = useState('');
  const [otp, setOtp] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [status, setStatus] = useState({ type: '', text: '' });

  const requestOtp = async (e) => {
    e?.preventDefault?.();
    setStatus({ type: '', text: '' });
    setSubmitting(true);
    try {
      const res = await api.post('/admin/email-change/request', {
        currentPassword,
        newEmail: newEmail.trim()
      });
      setStep('confirm');
      setStatus({ type: 'success', text: res.data.message });
    } catch (err) {
      setStatus({ type: 'error', text: err.message });
    } finally {
      setSubmitting(false);
    }
  };

  const confirmChange = async (e) => {
    e.preventDefault();
    setStatus({ type: '', text: '' });
    setSubmitting(true);
    try {
      const res = await api.post('/admin/email-change/confirm', {
        newEmail: newEmail.trim(),
        otp: otp.trim()
      });
      await refreshUser();
      const updatedEmail = res.data?.data?.email || newEmail.trim();
      setStep('request');
      setCurrentPassword('');
      setNewEmail('');
      setOtp('');
      setStatus({
        type: 'success',
        text: `Admin login email updated to ${updatedEmail}. Use this email on your next login.`
      });
    } catch (err) {
      setStatus({ type: 'error', text: err.message });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="bg-amber-50/50 rounded-2xl border border-amber-200 p-6 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h2 className="text-lg font-semibold text-slate-900 flex items-center gap-2">
            <ShieldCheck className="w-5 h-5 text-amber-600" />
            Admin Login Email Setup
          </h2>
          <p className="text-xs text-slate-600 mt-0.5">
            Current admin email: <strong className="text-slate-900">{user?.email || '—'}</strong>
          </p>
        </div>
      </div>

      {status.text && (
        <div
          className={`rounded-xl border px-4 py-2.5 text-sm ${
            status.type === 'error'
              ? 'bg-red-50 border-red-200 text-red-700'
              : 'bg-emerald-50 border-emerald-200 text-emerald-700'
          }`}
        >
          {status.text}
        </div>
      )}

      {step === 'request' ? (
        <form onSubmit={requestOtp} className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Current Password *
            </label>
            <PasswordInput
              required
              placeholder="Enter current password"
              value={currentPassword}
              onChange={(e) => setCurrentPassword(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              New Admin Email *
            </label>
            <input
              type="email"
              required
              placeholder="newadmin@example.com"
              value={newEmail}
              onChange={(e) => setNewEmail(e.target.value)}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
            />
          </div>
          <div className="sm:col-span-2">
            <button
              type="submit"
              disabled={submitting}
              className="px-5 py-2 rounded-lg bg-amber-600 text-white text-sm font-semibold hover:bg-amber-700 disabled:opacity-60"
            >
              {submitting ? 'Sending Verification OTP...' : 'Send Verification OTP'}
            </button>
          </div>
        </form>
      ) : (
        <form onSubmit={confirmChange} className="space-y-3">
          <p className="text-xs text-slate-700 flex items-center gap-1.5">
            <MailCheck className="w-4 h-4 text-amber-600 shrink-0" />
            <span>
              Enter the 6-digit verification OTP sent to <strong>{newEmail}</strong>.
            </span>
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <input
              type="text"
              inputMode="numeric"
              maxLength={6}
              required
              placeholder="6-digit OTP"
              value={otp}
              onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))}
              className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm tracking-widest w-40"
            />
            <button
              type="submit"
              disabled={submitting || otp.length !== 6}
              className="px-5 py-2 rounded-lg bg-amber-600 text-white text-sm font-semibold hover:bg-amber-700 disabled:opacity-60"
            >
              {submitting ? 'Verifying...' : 'Confirm Email Change'}
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={requestOtp}
              className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-xs font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60"
            >
              Resend OTP
            </button>
            <button
              type="button"
              disabled={submitting}
              onClick={() => {
                setStep('request');
                setOtp('');
                setStatus({ type: '', text: '' });
              }}
              className="text-xs text-slate-500 hover:text-slate-800"
            >
              Cancel
            </button>
          </div>
        </form>
      )}
    </div>
  );
}
