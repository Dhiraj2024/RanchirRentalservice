import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { api } from '../../../services/api.js';

export default function AdminVisitPackagesPage() {
  const qc = useQueryClient();
  const [pkgForm, setPkgForm] = useState({
    name: '',
    visitCount: '',
    price: '',
    onlineDiscountType: 'FLAT',
    onlineDiscountValue: 0,
    description: ''
  });
  const [policy, setPolicy] = useState({
    enabled: true,
    windowDays: 7,
    action: 'ALLOW_WITH_EXTRA_FEE',
    extraCharge: 50,
    description: ''
  });
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const { data: packages = [] } = useQuery({
    queryKey: ['admin', 'visit-packages'],
    queryFn: async () => (await api.get('/admin/visit-packages')).data.data
  });

  const { data: settings } = useQuery({
    queryKey: ['admin', 'settings'],
    queryFn: async () => (await api.get('/admin/settings')).data.data
  });

  useEffect(() => {
    if (settings?.repeatVisitPolicy) {
      setPolicy(settings.repeatVisitPolicy);
    }
  }, [settings]);

  const createMutation = useMutation({
    mutationFn: (payload) => api.post('/admin/visit-packages', payload),
    onSuccess: () => {
      setPkgForm({
        name: '',
        visitCount: '',
        price: '',
        onlineDiscountType: 'FLAT',
        onlineDiscountValue: 0,
        description: ''
      });
      setMessage('Visit package added.');
      setError('');
      qc.invalidateQueries({ queryKey: ['admin', 'visit-packages'] });
    },
    onError: (err) => setError(err.message)
  });

  const updatePriceMutation = useMutation({
    mutationFn: ({ id, price, onlineDiscountValue }) =>
      api.put(`/admin/visit-packages/${id}`, { price, onlineDiscountValue }),
    onSuccess: () => {
      setMessage('Package pricing updated.');
      qc.invalidateQueries({ queryKey: ['admin', 'visit-packages'] });
    }
  });

  const toggleMutation = useMutation({
    mutationFn: (id) => api.patch(`/admin/visit-packages/${id}/active`, {}),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin', 'visit-packages'] })
  });

  const deleteMutation = useMutation({
    mutationFn: (id) => api.delete(`/admin/visit-packages/${id}`),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin', 'visit-packages'] })
  });

  const savePolicyMutation = useMutation({
    mutationFn: (repeatVisitPolicy) => api.put('/admin/settings', { repeatVisitPolicy }),
    onSuccess: () => {
      setMessage('Repeat-visit policy saved.');
      qc.invalidateQueries({ queryKey: ['admin', 'settings'] });
    }
  });

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Visit Pricing &amp; Policy</h1>
        <p className="text-sm text-slate-500">
          Manage visit count packages, online UPI discounts, and the 7-day repeat-visit policy.
        </p>
      </div>

      {message && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-sm text-emerald-700">
          {message}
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
          createMutation.mutate({
            ...pkgForm,
            visitCount: Number(pkgForm.visitCount),
            price: Number(pkgForm.price),
            onlineDiscountValue: Number(pkgForm.onlineDiscountValue)
          });
        }}
        className="bg-white rounded-2xl border border-slate-200 p-5 space-y-3"
      >
        <h2 className="font-semibold text-slate-900">Add Visit Package</h2>
        <div className="grid sm:grid-cols-5 gap-3">
          <input
            required
            placeholder="Package Name"
            value={pkgForm.name}
            onChange={(e) => setPkgForm((p) => ({ ...p, name: e.target.value }))}
            className="px-3 py-2 rounded-lg border border-slate-300 text-sm sm:col-span-2"
          />
          <input
            type="number"
            min="1"
            required
            placeholder="Visit Count"
            value={pkgForm.visitCount}
            onChange={(e) => setPkgForm((p) => ({ ...p, visitCount: e.target.value }))}
            className="px-3 py-2 rounded-lg border border-slate-300 text-sm"
          />
          <input
            type="number"
            min="0"
            required
            placeholder="Price (₹)"
            value={pkgForm.price}
            onChange={(e) => setPkgForm((p) => ({ ...p, price: e.target.value }))}
            className="px-3 py-2 rounded-lg border border-slate-300 text-sm"
          />
          <input
            type="number"
            min="0"
            placeholder="Online Discount (₹)"
            value={pkgForm.onlineDiscountValue}
            onChange={(e) => setPkgForm((p) => ({ ...p, onlineDiscountValue: e.target.value }))}
            className="px-3 py-2 rounded-lg border border-slate-300 text-sm"
          />
        </div>
        <button
          type="submit"
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-brand-600 text-white text-sm font-semibold hover:bg-brand-700"
        >
          <Plus className="w-4 h-4" /> Add Package
        </button>
      </form>

      <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
            <tr>
              <th className="p-3">Package</th>
              <th className="p-3">Visit Count</th>
              <th className="p-3">Base Price (₹)</th>
              <th className="p-3">Online Discount</th>
              <th className="p-3">Status</th>
              <th className="p-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {packages.map((pkg) => (
              <tr key={pkg._id}>
                <td className="p-3 font-semibold text-slate-900">{pkg.name}</td>
                <td className="p-3">{pkg.visitCount}</td>
                <td className="p-3">₹{pkg.price}</td>
                <td className="p-3">
                  {pkg.onlineDiscountType === 'PERCENT'
                    ? `${pkg.onlineDiscountValue}%`
                    : `₹${pkg.onlineDiscountValue}`}
                </td>
                <td className="p-3">
                  <button
                    type="button"
                    onClick={() => toggleMutation.mutate(pkg._id)}
                    className={`px-2.5 py-1 rounded-full text-xs font-semibold ${
                      pkg.isActive ? 'bg-emerald-50 text-emerald-700' : 'bg-slate-100 text-slate-500'
                    }`}
                  >
                    {pkg.isActive ? 'Active' : 'Inactive'}
                  </button>
                </td>
                <td className="p-3 text-right space-x-2">
                  <button
                    type="button"
                    onClick={() => {
                      const next = window.prompt('Enter new base price (₹):', String(pkg.price));
                      if (next !== null && !Number.isNaN(Number(next))) {
                        updatePriceMutation.mutate({
                          id: pkg._id,
                          price: Number(next),
                          onlineDiscountValue: pkg.onlineDiscountValue
                        });
                      }
                    }}
                    className="text-xs font-semibold text-brand-600 hover:underline"
                  >
                    Edit Price
                  </button>
                  <button
                    type="button"
                    onClick={() => deleteMutation.mutate(pkg._id)}
                    className="p-1.5 rounded-lg text-red-600 hover:bg-red-50"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          savePolicyMutation.mutate({
            ...policy,
            windowDays: Number(policy.windowDays),
            extraCharge: Number(policy.extraCharge)
          });
        }}
        className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4"
      >
        <h2 className="font-semibold text-slate-900">Repeat-Visit Policy (7-Day Rule)</h2>
        <div className="grid sm:grid-cols-3 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Window (Days)</label>
            <input
              type="number"
              min="1"
              value={policy.windowDays}
              onChange={(e) => setPolicy((p) => ({ ...p, windowDays: e.target.value }))}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Action</label>
            <select
              value={policy.action}
              onChange={(e) => setPolicy((p) => ({ ...p, action: e.target.value }))}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
            >
              <option value="ALLOW_WITH_EXTRA_FEE">Allow with Extra Fee</option>
              <option value="ALLOW_FREE">Allow Free</option>
              <option value="BLOCK">Block Repeat Visits</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Extra Charge (₹)
            </label>
            <input
              type="number"
              min="0"
              value={policy.extraCharge}
              onChange={(e) => setPolicy((p) => ({ ...p, extraCharge: e.target.value }))}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
        </div>
        <textarea
          rows="2"
          value={policy.description}
          onChange={(e) => setPolicy((p) => ({ ...p, description: e.target.value }))}
          className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
          placeholder="Policy text displayed to customer before payment"
        />
        <button
          type="submit"
          className="px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800"
        >
          Save Repeat-Visit Policy
        </button>
      </form>
    </div>
  );
}
