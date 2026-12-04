import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Edit3, Plus,Save, Trash2, X } from 'lucide-react';
import { api } from '../../../services/api.js';
//import { RichTextEditor } from '../../../components/common/RichTextEditor.jsx';

const computePreview = (price, discountType, discountValue) => {
  const base = Math.max(0, Number(price) || 0);
  const val = Math.max(0, Number(discountValue) || 0);
  const discount =
    discountType === 'PERCENT' ? Math.round((base * val) / 100) : Math.min(base, val);
  return {
    base,
    discount,
    onlineFinal: Math.max(0, base - discount),
    offlineFinal: base
  };
};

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
  const [editingId, setEditingId] = useState(null);
  const [editForm, setEditForm] = useState(null);

  const [policy, setPolicy] = useState({
    enabled: true,
    windowDays: 7,
    action: 'ALLOW_WITH_EXTRA_FEE',
    extraCharge: 50,
    description: ''
  });
  const [cartPolicy, setCartPolicy] = useState({
    extraPropertyMode: 'PER_EXTRA_PROPERTY',
    extraPropertyPrice: 100,
    maxPropertiesPerVisit: 10,
    overThreeMessage: 'Additional properties beyond 3 are charged at ₹100 per extra property.'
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
      setPolicy((prev) => ({ ...prev, ...settings.repeatVisitPolicy }));
    }
    if (settings?.visitCartPricing) {
      setCartPolicy((prev) => ({ ...prev, ...settings.visitCartPricing }));
    }
  }, [settings]);

  const invalidatePricingAndSettings = () => {
    qc.invalidateQueries({ queryKey: ['admin', 'visit-packages'] });
    qc.invalidateQueries({ queryKey: ['visit-packages'] });
    qc.invalidateQueries({ queryKey: ['visits', 'cart-pricing'] });
    qc.invalidateQueries({ queryKey: ['admin', 'settings'] });
    qc.invalidateQueries({ queryKey: ['settings', 'public'] });
  };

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
      setMessage('Visit package saved.');
      setError('');
      invalidatePricingAndSettings();
    },
    onError: (err) => setError(err.message)
  });

  const updatePackageMutation = useMutation({
    mutationFn: ({ id, ...payload }) => api.put(`/admin/visit-packages/${id}`, payload),
    onSuccess: () => {
      setEditingId(null);
      setEditForm(null);
      setMessage('Package updated.');
      setError('');
      invalidatePricingAndSettings();
    },
    onError: (err) => setError(err.message)
  });

  const toggleMutation = useMutation({
    mutationFn: (id) => api.patch(`/admin/visit-packages/${id}/active`, {}),
    onSuccess: () => {
      setError('');
      invalidatePricingAndSettings();
    },
    onError: (err) => setError(err.message)
  });

  const deleteMutation = useMutation({
    mutationFn: (id) => api.delete(`/admin/visit-packages/${id}`),
    onSuccess: () => {
      setMessage('Visit package deleted.');
      setError('');
      invalidatePricingAndSettings();
    },
    onError: (err) => setError(err.message)
  });

  const savePolicyMutation = useMutation({
    mutationFn: (repeatVisitPolicy) => api.put('/admin/settings', { repeatVisitPolicy }),
    onSuccess: () => {
      setMessage('Repeat-visit policy updated and saved.');
      setError('');
      invalidatePricingAndSettings();
    },
    onError: (err) => setError(err.message)
  });

  const saveCartPolicyMutation = useMutation({
    mutationFn: (visitCartPricing) => api.put('/admin/settings', { visitCartPricing }),
    onSuccess: () => {
      setMessage('Visit Cart pricing rule (> 3 properties) saved.');
      setError('');
      invalidatePricingAndSettings();
    },
    onError: (err) => setError(err.message)
  });

  const addPreview = useMemo(
    () =>
      computePreview(pkgForm.price, pkgForm.onlineDiscountType, pkgForm.onlineDiscountValue),
    [pkgForm.price, pkgForm.onlineDiscountType, pkgForm.onlineDiscountValue]
  );

  const startEdit = (pkg) => {
    setError('');
    setEditingId(pkg._id);
    setEditForm({
      name: pkg.name,
      visitCount: pkg.visitCount,
      price: pkg.price,
      onlineDiscountType: pkg.onlineDiscountType || 'FLAT',
      onlineDiscountValue: pkg.onlineDiscountValue || 0
    });
  };

  return (
    <div className="space-y-6">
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

      {/* A. Visit Package Management */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const vc = Number(pkgForm.visitCount);
          createMutation.mutate({
            name: pkgForm.name.trim() || `${vc} ${vc === 1 ? 'Visit' : 'Visits'}`,
            visitCount: vc,
            price: Number(pkgForm.price),
            onlineDiscountType: pkgForm.onlineDiscountType,
            onlineDiscountValue: Number(pkgForm.onlineDiscountValue || 0),
            description: pkgForm.description
          });
        }}
        className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4"
      >
        <div>
          <h2 className="font-semibold text-slate-900">Add Visit Package</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Online Discount applies ONLY to Online UPI payments. Offline payments always charge the
            full Base Price.
          </p>
        </div>
        <div className="grid sm:grid-cols-5 gap-3">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Visit Count *
            </label>
            <input
              type="number"
              min="1"
              required
              placeholder="e.g. 2"
              value={pkgForm.visitCount}
              onChange={(e) => setPkgForm((p) => ({ ...p, visitCount: e.target.value }))}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Base Price (₹) *
            </label>
            <input
              type="number"
              min="0"
              required
              placeholder="e.g. 200"
              value={pkgForm.price}
              onChange={(e) => setPkgForm((p) => ({ ...p, price: e.target.value }))}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Discount Type
            </label>
            <select
              value={pkgForm.onlineDiscountType}
              onChange={(e) => setPkgForm((p) => ({ ...p, onlineDiscountType: e.target.value }))}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
            >
              <option value="FLAT">Flat (₹)</option>
              <option value="PERCENT">Percent (%)</option>
            </select>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Online Discount ({pkgForm.onlineDiscountType === 'PERCENT' ? '%' : '₹'})
            </label>
            <input
              type="number"
              min="0"
              placeholder="e.g. 20"
              value={pkgForm.onlineDiscountValue}
              onChange={(e) => setPkgForm((p) => ({ ...p, onlineDiscountValue: e.target.value }))}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Package Name (Optional)
            </label>
            <input
              placeholder="Auto-named if empty"
              value={pkgForm.name}
              onChange={(e) => setPkgForm((p) => ({ ...p, name: e.target.value }))}
              className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="text-xs text-slate-600 bg-slate-50 border border-slate-200 rounded-lg px-3 py-2">
            Preview → Online UPI Payable:{' '}
            <strong className="text-brand-700">₹{addPreview.onlineFinal}</strong> • Offline / Cash
            Payable: <strong className="text-slate-900">₹{addPreview.offlineFinal}</strong>
          </div>
          <button
            type="submit"
            disabled={createMutation.isPending}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-brand-600 text-white text-sm font-semibold hover:bg-brand-700 disabled:opacity-50"
          >
            <Plus className="w-4 h-4" />
            {createMutation.isPending ? 'Saving...' : 'Add Package'}
          </button>
        </div>
      </form>

      <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
            <tr>
              <th className="p-3">Package</th>
              <th className="p-3">Visit Count</th>
              <th className="p-3">Base Price (₹)</th>
              <th className="p-3">Online Discount</th>
              <th className="p-3">Online UPI Payable</th>
              <th className="p-3">Offline Payable</th>
              <th className="p-3">Status</th>
              <th className="p-3 text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {packages.map((pkg) => {
              const isEditing = editingId === pkg._id;
              const calc = isEditing
                ? computePreview(
                    editForm.price,
                    editForm.onlineDiscountType,
                    editForm.onlineDiscountValue
                  )
                : computePreview(pkg.price, pkg.onlineDiscountType, pkg.onlineDiscountValue);

              return (
                <tr key={pkg._id}>
                  <td className="p-3 font-semibold text-slate-900">
                    {isEditing ? (
                      <input
                        value={editForm.name}
                        onChange={(e) => setEditForm((f) => ({ ...f, name: e.target.value }))}
                        className="w-full min-w-[140px] px-2 py-1 rounded border border-slate-300 text-xs font-normal"
                      />
                    ) : (
                      pkg.name
                    )}
                  </td>
                  <td className="p-3">
                    {isEditing ? (
                      <input
                        type="number"
                        min="1"
                        value={editForm.visitCount}
                        onChange={(e) => setEditForm((f) => ({ ...f, visitCount: e.target.value }))}
                        className="w-16 px-2 py-1 rounded border border-slate-300 text-xs"
                      />
                    ) : (
                      pkg.visitCount
                    )}
                  </td>
                  <td className="p-3">
                    {isEditing ? (
                      <input
                        type="number"
                        min="0"
                        value={editForm.price}
                        onChange={(e) => setEditForm((f) => ({ ...f, price: e.target.value }))}
                        className="w-20 px-2 py-1 rounded border border-slate-300 text-xs"
                      />
                    ) : (
                      `₹${pkg.price}`
                    )}
                  </td>
                  <td className="p-3">
                    {isEditing ? (
                      <div className="flex items-center gap-1">
                        <select
                          value={editForm.onlineDiscountType}
                          onChange={(e) =>
                            setEditForm((f) => ({ ...f, onlineDiscountType: e.target.value }))
                          }
                          className="px-1.5 py-1 rounded border border-slate-300 text-xs bg-white"
                        >
                          <option value="FLAT">₹</option>
                          <option value="PERCENT">%</option>
                        </select>
                        <input
                          type="number"
                          min="0"
                          value={editForm.onlineDiscountValue}
                          onChange={(e) =>
                            setEditForm((f) => ({ ...f, onlineDiscountValue: e.target.value }))
                          }
                          className="w-16 px-2 py-1 rounded border border-slate-300 text-xs"
                        />
                      </div>
                    ) : pkg.onlineDiscountType === 'PERCENT' ? (
                      `${pkg.onlineDiscountValue}%`
                    ) : (
                      `₹${pkg.onlineDiscountValue}`
                    )}
                  </td>
                  <td className="p-3 font-bold text-brand-700">₹{calc.onlineFinal}</td>
                  <td className="p-3 font-semibold text-slate-700">₹{calc.offlineFinal}</td>
                  <td className="p-3">
                    <button
                      type="button"
                      onClick={() => toggleMutation.mutate(pkg._id)}
                      className={`px-2.5 py-1 rounded-full text-xs font-semibold ${
                        pkg.isActive
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-slate-100 text-slate-500'
                      }`}
                    >
                      {pkg.isActive ? 'Active' : 'Inactive'}
                    </button>
                  </td>
                  <td className="p-3 text-right">
                    <div className="inline-flex items-center gap-1.5">
                      {isEditing ? (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              updatePackageMutation.mutate({
                                id: pkg._id,
                                name: editForm.name,
                                visitCount: Number(editForm.visitCount),
                                price: Number(editForm.price),
                                onlineDiscountType: editForm.onlineDiscountType,
                                onlineDiscountValue: Number(editForm.onlineDiscountValue || 0)
                              })
                            }
                            className="p-1.5 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                            title="Save Package"
                          >
                            <Check className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(null);
                              setEditForm(null);
                            }}
                            className="p-1.5 rounded-lg bg-slate-100 text-slate-600 hover:bg-slate-200"
                            title="Cancel"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </>
                      ) : (
                        <>
                          <button
                            type="button"
                            onClick={() => startEdit(pkg)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                          >
                            <Edit3 className="w-3.5 h-3.5" /> Edit
                          </button>
                          <button
                            type="button"
                            onClick={() => deleteMutation.mutate(pkg._id)}
                            className="p-1.5 rounded-lg text-red-600 hover:bg-red-50"
                            title="Delete Package"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </>
                      )}
                    </div>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
{/*  B. Repeat-Visit Policy — Rich Text Editor */}
{/* B. Repeat-Visit Policy — Plain Text */}
<form
  onSubmit={(e) => {
    e.preventDefault();
    // policy ke purane values (windowDays, action, extraCharge) bhi saath jaate hain,
    // taaki backend me wo overwrite/blank na ho jaayen
    savePolicyMutation.mutate({
      ...policy,
      windowDays: Number(policy.windowDays),
      extraCharge: Number(policy.extraCharge)
    });
  }}
  className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4"
>
  <div>
    <h2 className="font-semibold text-slate-900">Repeat-Visit Policy &amp; Terms</h2>
    <p className="text-xs text-slate-500 mt-0.5">
      Yahan text paste ya likho. Spaces, line breaks aur paragraphs Visit Cart page par bilkul
      waise hi dikhenge.
    </p>
  </div>

  <div>
    <label className="block text-xs font-semibold text-slate-600 mb-1.5">
      Policy Content
    </label>
    <textarea
      value={policy.description}
      onChange={(e) => setPolicy((p) => ({ ...p, description: e.target.value }))}
      rows={14}
      placeholder="Repeat-Visit Policy yahan paste ya likho..."
      className="w-full px-4 py-3 rounded-xl border border-slate-300 text-sm leading-relaxed
                 focus:outline-none focus:ring-2 focus:ring-brand-500/30 focus:border-brand-500
                 resize-y"
    />
    <p className="text-[11px] text-slate-400 mt-1 text-right">
      {policy.description?.length || 0} characters
    </p>
  </div>

  <div className="flex justify-end">
    <button
      type="submit"
      disabled={savePolicyMutation.isPending}
      className="inline-flex items-center gap-2 px-6 py-2.5 rounded-xl
                 bg-gradient-to-r from-brand-600 to-brand-700 text-white text-sm font-semibold
                 shadow-md shadow-brand-600/25 hover:shadow-lg hover:shadow-brand-600/30
                 hover:-translate-y-0.5 active:translate-y-0 transition-all duration-200
                 disabled:opacity-50 disabled:cursor-not-allowed disabled:hover:translate-y-0"
    >
      <Save className="w-4 h-4" />
      {savePolicyMutation.isPending ? 'Saving...' : 'Save Policy'}
    </button>
  </div>
</form>
    </div>
  );
}
