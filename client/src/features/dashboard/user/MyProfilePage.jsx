import { useState } from 'react';
import { useAuth } from '../../../context/AuthContext.jsx';
import { api } from '../../../services/api.js';
import { changePasswordSchema, updateProfileSchema } from '../../../validations/auth.schema.js';

export default function MyProfilePage() {
  const { user, isAdmin, refreshUser } = useAuth();
  const [profileForm, setProfileForm] = useState({
    name: user?.name || '',
    mobile: user?.mobile || ''
  });
  const [passwordForm, setPasswordForm] = useState({
    currentPassword: '',
    newPassword: '',
    confirmPassword: ''
  });
  const [emailChange, setEmailChange] = useState({
    step: 'request',
    currentPassword: '',
    newEmail: '',
    otp: ''
  });
  const [status, setStatus] = useState({ type: '', text: '' });

  const saveProfile = async (e) => {
    e.preventDefault();
    setStatus({ type: '', text: '' });
    const parsed = updateProfileSchema.safeParse(profileForm);
    if (!parsed.success) {
      setStatus({ type: 'error', text: parsed.error.errors[0].message });
      return;
    }
    try {
      await api.put('/users/me', parsed.data);
      await refreshUser();
      setStatus({ type: 'success', text: 'Profile updated successfully.' });
    } catch (err) {
      setStatus({ type: 'error', text: err.message });
    }
  };

  const savePassword = async (e) => {
    e.preventDefault();
    setStatus({ type: '', text: '' });
    const parsed = changePasswordSchema.safeParse(passwordForm);
    if (!parsed.success) {
      setStatus({ type: 'error', text: parsed.error.errors[0].message });
      return;
    }
    try {
      await api.put('/users/me/password', parsed.data);
      setPasswordForm({ currentPassword: '', newPassword: '', confirmPassword: '' });
      setStatus({ type: 'success', text: 'Password changed successfully.' });
    } catch (err) {
      setStatus({ type: 'error', text: err.message });
    }
  };

  const requestAdminEmailOtp = async (e) => {
    e.preventDefault();
    setStatus({ type: '', text: '' });
    try {
      const res = await api.post('/admin/email-change/request', {
        currentPassword: emailChange.currentPassword,
        newEmail: emailChange.newEmail
      });
      setEmailChange((prev) => ({ ...prev, step: 'confirm' }));
      setStatus({ type: 'success', text: res.data.message });
    } catch (err) {
      setStatus({ type: 'error', text: err.message });
    }
  };

  const confirmAdminEmailChange = async (e) => {
    e.preventDefault();
    setStatus({ type: '', text: '' });
    try {
      await api.post('/admin/email-change/confirm', {
        newEmail: emailChange.newEmail,
        otp: emailChange.otp
      });
      await refreshUser();
      setEmailChange({ step: 'request', currentPassword: '', newEmail: '', otp: '' });
      setStatus({ type: 'success', text: 'Admin email updated successfully.' });
    } catch (err) {
      setStatus({ type: 'error', text: err.message });
    }
  };

  return (
    <div className="max-w-3xl mx-auto px-4 py-8 space-y-6">
      <h1 className="text-2xl font-bold text-slate-900">My Profile</h1>

      {status.text && (
        <div
          className={`rounded-xl border px-4 py-3 text-sm ${
            status.type === 'error'
              ? 'bg-red-50 border-red-200 text-red-700'
              : 'bg-emerald-50 border-emerald-200 text-emerald-700'
          }`}
        >
          {status.text}
        </div>
      )}

      <form onSubmit={saveProfile} className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
        <h2 className="text-lg font-semibold text-slate-900">Personal Details</h2>
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Full Name</label>
            <input
              type="text"
              value={profileForm.name}
              onChange={(e) => setProfileForm((p) => ({ ...p, name: e.target.value }))}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-sm font-medium text-slate-700 mb-1">Mobile Number</label>
            <input
              type="tel"
              value={profileForm.mobile}
              onChange={(e) => setProfileForm((p) => ({ ...p, mobile: e.target.value }))}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
        </div>
        <div>
          <label className="block text-sm font-medium text-slate-700 mb-1">Email Address</label>
          <input
            type="email"
            disabled
            value={user?.email || ''}
            className="w-full px-3 py-2 rounded-lg border border-slate-200 bg-slate-50 text-sm text-slate-500"
          />
        </div>
        <button
          type="submit"
          className="px-5 py-2 rounded-lg bg-brand-600 text-white text-sm font-semibold hover:bg-brand-700"
        >
          Save Changes
        </button>
      </form>

      <form onSubmit={savePassword} className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
        <h2 className="text-lg font-semibold text-slate-900">Change Password</h2>
        <div className="grid sm:grid-cols-3 gap-4">
          <input
            type="password"
            placeholder="Current password"
            value={passwordForm.currentPassword}
            onChange={(e) => setPasswordForm((p) => ({ ...p, currentPassword: e.target.value }))}
            className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
          />
          <input
            type="password"
            placeholder="New password"
            value={passwordForm.newPassword}
            onChange={(e) => setPasswordForm((p) => ({ ...p, newPassword: e.target.value }))}
            className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
          />
          <input
            type="password"
            placeholder="Confirm password"
            value={passwordForm.confirmPassword}
            onChange={(e) => setPasswordForm((p) => ({ ...p, confirmPassword: e.target.value }))}
            className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
          />
        </div>
        <button
          type="submit"
          className="px-5 py-2 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800"
        >
          Update Password
        </button>
      </form>

      {isAdmin && (
        <div className="bg-amber-50/50 rounded-2xl border border-amber-200 p-6 space-y-4">
          <h2 className="text-lg font-semibold text-slate-900">Admin Secure Email Change</h2>
          {emailChange.step === 'request' ? (
            <form onSubmit={requestAdminEmailOtp} className="grid sm:grid-cols-2 gap-4">
              <input
                type="password"
                required
                placeholder="Current password"
                value={emailChange.currentPassword}
                onChange={(e) => setEmailChange((p) => ({ ...p, currentPassword: e.target.value }))}
                className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
              />
              <input
                type="email"
                required
                placeholder="New admin email"
                value={emailChange.newEmail}
                onChange={(e) => setEmailChange((p) => ({ ...p, newEmail: e.target.value }))}
                className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm"
              />
              <button
                type="submit"
                className="sm:col-span-2 w-fit px-5 py-2 rounded-lg bg-amber-600 text-white text-sm font-semibold hover:bg-amber-700"
              >
                Send Verification OTP
              </button>
            </form>
          ) : (
            <form onSubmit={confirmAdminEmailChange} className="flex flex-wrap gap-3">
              <input
                type="text"
                maxLength={6}
                required
                placeholder="6-digit OTP"
                value={emailChange.otp}
                onChange={(e) => setEmailChange((p) => ({ ...p, otp: e.target.value.replace(/\D/g, '') }))}
                className="px-3 py-2 rounded-lg border border-slate-300 bg-white text-sm tracking-widest"
              />
              <button
                type="submit"
                className="px-5 py-2 rounded-lg bg-amber-600 text-white text-sm font-semibold hover:bg-amber-700"
              >
                Confirm Email Change
              </button>
            </form>
          )}
        </div>
      )}
    </div>
  );
}
