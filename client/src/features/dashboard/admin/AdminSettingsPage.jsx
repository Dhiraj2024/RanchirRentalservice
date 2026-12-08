import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../../services/api.js';
import { Loader } from '../../../components/common/Loader.jsx';
import { AdminEmailChangeSection } from './components/AdminEmailChangeSection.jsx';
import {
  isValidIndianMobile,
  MOBILE_VALIDATION_MESSAGE,
  sanitizeMobileInput
} from '../../../utils/mobileValidation.js';

export default function AdminSettingsPage() {
  const qc = useQueryClient();
  const [form, setForm] = useState({
    about: '',
    contact: { phone: '', email: '', whatsapp: '' },
    social: { instagram: '', facebook: '', youtube: '', others: [] },
    cancellationPolicy: '',
    visitHoldMinutes: 15,
    pendingBookingExpiryMinutes: 30
  });
  const [saved, setSaved] = useState('');
  const [error, setError] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['admin', 'settings'],
    queryFn: async () => (await api.get('/admin/settings')).data.data
  });

  useEffect(() => {
    if (data) {
      setForm({
        about: data.about || '',
        contact: data.contact || { phone: '', email: '', whatsapp: '' },
        social: data.social || { instagram: '', facebook: '', youtube: '', others: [] },
        cancellationPolicy: data.cancellationPolicy || '',
        visitHoldMinutes: data.visitHoldMinutes || 15,
        pendingBookingExpiryMinutes: data.pendingBookingExpiryMinutes || 30
      });
    }
  }, [data]);

  const saveMutation = useMutation({
    mutationFn: (payload) => api.put('/admin/settings', payload),
    onSuccess: () => {
      setError('');
      setSaved('Application settings saved.');
      qc.invalidateQueries({ queryKey: ['admin', 'settings'] });
      qc.invalidateQueries({ queryKey: ['settings', 'public'] });
    },
    onError: (err) => {
      setSaved('');
      setError(err.message);
    }
  });

  if (isLoading) return <Loader />;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Contact, Social &amp; Platform Settings</h1>
        <p className="text-sm text-slate-500">
          Manage footer contact info, social media links, policy configurations, and admin login email.
        </p>
      </div>

      {saved && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-sm text-emerald-700">
          {saved}
        </div>
      )}
      {error && (
        <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-2.5 text-sm text-red-700">
          {error}
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          setError('');
          setSaved('');
          if (form.contact.phone && !isValidIndianMobile(form.contact.phone)) {
            setError(`Phone: ${MOBILE_VALIDATION_MESSAGE}`);
            return;
          }
          if (form.contact.whatsapp && !isValidIndianMobile(form.contact.whatsapp)) {
            setError(`WhatsApp: ${MOBILE_VALIDATION_MESSAGE}`);
            return;
          }
          saveMutation.mutate({
            ...form,
            visitHoldMinutes: Number(form.visitHoldMinutes),
            pendingBookingExpiryMinutes: Number(form.pendingBookingExpiryMinutes)
          });
        }}
        className="bg-white rounded-2xl border border-slate-200 p-6 space-y-5"
      >
        <div>
          <label className="block text-xs font-semibold text-slate-600 mb-1">
            About Ranchi Rental Service (Footer)
          </label>
          <textarea
            rows="3"
            value={form.about}
            onChange={(e) => setForm((f) => ({ ...f, about: e.target.value }))}
            className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
          />
        </div>

        <div className="grid sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Phone</label>
            <input
              type="tel"
              inputMode="numeric"
              maxLength={10}
              placeholder="10-digit Indian mobile"
              value={form.contact.phone}
              onChange={(e) =>
                setForm((f) => ({
                  ...f,
                  contact: { ...f.contact, phone: sanitizeMobileInput(e.target.value) }
                }))
              }
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">WhatsApp</label>
            <input
              type="tel"
              inputMode="numeric"
              maxLength={10}
              placeholder="10-digit Indian mobile"
              value={form.contact.whatsapp}
              onChange={(e) =>
                setForm((f) => ({
                  ...f,
                  contact: { ...f.contact, whatsapp: sanitizeMobileInput(e.target.value) }
                }))
              }
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Email</label>
            <input
              value={form.contact.email}
              onChange={(e) =>
                setForm((f) => ({ ...f, contact: { ...f.contact, email: e.target.value } }))
              }
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
        </div>

        <div className="grid sm:grid-cols-3 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Instagram URL
            </label>
            <input
              value={form.social.instagram}
              onChange={(e) =>
                setForm((f) => ({ ...f, social: { ...f.social, instagram: e.target.value } }))
              }
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Facebook URL</label>
            <input
              value={form.social.facebook}
              onChange={(e) =>
                setForm((f) => ({ ...f, social: { ...f.social, facebook: e.target.value } }))
              }
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">YouTube URL</label>
            <input
              value={form.social.youtube}
              onChange={(e) =>
                setForm((f) => ({ ...f, social: { ...f.social, youtube: e.target.value } }))
              }
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
        </div>

        <button
          type="submit"
          className="px-5 py-2.5 rounded-xl bg-brand-600 text-white text-sm font-semibold hover:bg-brand-700"
        >
          Save Settings
        </button>
      </form>

      <AdminEmailChangeSection />
    </div>
  );
}
