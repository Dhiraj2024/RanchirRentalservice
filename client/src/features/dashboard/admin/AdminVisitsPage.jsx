import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Banknote, Check, MessageCircle, Phone, X } from 'lucide-react';
import { api } from '../../../services/api.js';
import { Loader } from '../../../components/common/Loader.jsx';

export default function AdminVisitsPage() {
  const qc = useQueryClient();
  const [statusFilter, setStatusFilter] = useState('');
  const [cashModalOpen, setCashModalOpen] = useState(false);
  const [cashForm, setCashForm] = useState({
    userId: '',
    propertyId: '',
    packageId: '',
    date: new Date().toISOString().slice(0, 10),
    slot: 1,
    customer: { name: '', mobile: '', profession: 'Student', peopleCount: 1 },
    notes: 'Cash visit recorded by admin'
  });
  const [error, setError] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['admin', 'visits', statusFilter],
    queryFn: async () =>
      (await api.get('/admin/visits', { params: { status: statusFilter || undefined } })).data
  });

  const { data: customersData } = useQuery({
    queryKey: ['admin', 'customers', 'cash-select'],
    enabled: cashModalOpen,
    queryFn: async () => (await api.get('/admin/customers', { params: { limit: 100 } })).data.data
  });

  const { data: propertiesData } = useQuery({
    queryKey: ['admin', 'properties', 'cash-select'],
    enabled: cashModalOpen,
    queryFn: async () => (await api.get('/admin/properties', { params: { limit: 100 } })).data.data
  });

  const { data: packagesData } = useQuery({
    queryKey: ['admin', 'visit-packages', 'cash-select'],
    enabled: cashModalOpen,
    queryFn: async () => (await api.get('/admin/visit-packages')).data.data
  });

  const cashVisitMutation = useMutation({
    mutationFn: (payload) => api.post('/admin/visits/cash', payload),
    onSuccess: () => {
      setCashModalOpen(false);
      setError('');
      qc.invalidateQueries({ queryKey: ['admin', 'visits'] });
      qc.invalidateQueries({ queryKey: ['admin', 'payments'] });
    },
    onError: (err) => setError(err.message)
  });

  const actionMutation = useMutation({
    mutationFn: ({ id, action, reason }) =>
      api.patch(`/admin/visits/${id}/${action}`, reason ? { reason } : {}),
    onSuccess: () => {
      setError('');
      qc.invalidateQueries({ queryKey: ['admin', 'visits'] });
    },
    onError: (err) => setError(err.message)
  });

  const visits = data?.data || [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Property Visits</h1>
          <p className="text-sm text-slate-500">
            Review scheduled visits, verify payment status, approve, reject, or mark completed.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => setCashModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700"
          >
            <Banknote className="w-4 h-4" />
            Record Cash Visit
          </button>
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
          >
            <option value="">All Statuses</option>
            {['HELD', 'PENDING', 'APPROVED', 'COMPLETED', 'REJECTED', 'EXPIRED', 'CANCELLED'].map(
              (st) => (
                <option key={st} value={st}>
                  {st}
                </option>
              )
            )}
          </select>
        </div>
      </div>

      {error && (
        <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-2.5 text-sm text-red-700">
          {error}
        </div>
      )}

      {isLoading ? (
        <Loader />
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="p-3">Visit ID</th>
                <th className="p-3">Customer</th>
                <th className="p-3">Property</th>
                <th className="p-3">Date &amp; Slot</th>
                <th className="p-3">Package / Pay</th>
                <th className="p-3">Visit Status</th>
                <th className="p-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visits.map((v) => (
                <tr key={v._id}>
                  <td className="p-3 font-mono text-xs">{v.code}</td>
                  <td className="p-3">
                    <div className="font-semibold text-slate-900">{v.customer?.name}</div>
                    <div className="text-xs text-slate-500">
                      {v.customer?.mobile} • {v.customer?.profession} • {v.customer?.peopleCount} pax
                    </div>
                  </td>
                  <td className="p-3">
                    <div className="font-medium text-slate-800">{v.property?.name}</div>
                    <div className="text-xs text-slate-500">
                      {v.property?.locality?.name} • {v.property?.propertyType?.name}
                    </div>
                  </td>
                  <td className="p-3">
                    <div className="font-medium">{v.date}</div>
                    <div className="text-xs text-slate-500">{v.slotLabel}</div>
                  </td>
                  <td className="p-3 text-xs">
                    <div>
                      {v.visitPayment?.packageName} ({v.visitPayment?.visitsUsed}/
                      {v.visitPayment?.visitCount})
                    </div>
                    <div className="font-semibold text-brand-700">
                      {v.visitPayment?.status} • ₹{v.visitPayment?.finalAmount}
                    </div>
                  </td>
                  <td className="p-3">
                    <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-700">
                      {v.status}
                    </span>
                  </td>
                  <td className="p-3 text-right">
                    <div className="inline-flex flex-wrap justify-end gap-1.5">
                      {v.status === 'PENDING' && (
                        <>
                          <button
                            type="button"
                            onClick={() => actionMutation.mutate({ id: v._id, action: 'approve' })}
                            className="p-1.5 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100"
                            title="Approve Visit"
                          >
                            <Check className="w-4 h-4" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const reason = window.prompt('Rejection reason:') || 'Rejected by admin';
                              actionMutation.mutate({ id: v._id, action: 'reject', reason });
                            }}
                            className="p-1.5 rounded-lg bg-red-50 text-red-600 hover:bg-red-100"
                            title="Reject Visit"
                          >
                            <X className="w-4 h-4" />
                          </button>
                        </>
                      )}
                      {v.status === 'APPROVED' && (
                        <button
                          type="button"
                          onClick={() => actionMutation.mutate({ id: v._id, action: 'complete' })}
                          className="px-2 py-1 rounded-lg bg-brand-50 text-brand-700 text-xs font-semibold"
                        >
                          Mark Completed
                        </button>
                      )}
                      <a
                        href={`tel:${v.customer?.mobile}`}
                        className="p-1.5 rounded-lg border border-slate-200 text-slate-600"
                        title="Call Customer"
                      >
                        <Phone className="w-3.5 h-3.5" />
                      </a>
                      <a
                        href={`https://wa.me/91${String(v.customer?.mobile || '').replace(/\D/g, '')}`}
                        target="_blank"
                        rel="noreferrer"
                        className="p-1.5 rounded-lg border border-emerald-200 text-emerald-700"
                        title="WhatsApp Customer"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                      </a>
                    </div>
                  </td>
                </tr>
              ))}
              {visits.length === 0 && (
                <tr>
                  <td colSpan="7" className="p-8 text-center text-slate-500">
                    No property visits recorded yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {cashModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-4">
            <div className="flex justify-between items-center border-b border-slate-100 pb-3">
              <h2 className="font-bold text-slate-900">Record Manual Cash Visit (No Online Discount)</h2>
              <button type="button" onClick={() => setCashModalOpen(false)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                cashVisitMutation.mutate({
                  ...cashForm,
                  slot: Number(cashForm.slot),
                  customer: {
                    ...cashForm.customer,
                    peopleCount: Number(cashForm.customer.peopleCount)
                  }
                });
              }}
              className="space-y-3"
            >
              <select
                required
                value={cashForm.userId}
                onChange={(e) => {
                  const cust = (customersData || []).find((c) => c._id === e.target.value);
                  setCashForm((f) => ({
                    ...f,
                    userId: e.target.value,
                    customer: cust
                      ? { ...f.customer, name: cust.name, mobile: cust.mobile }
                      : f.customer
                  }));
                }}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
              >
                <option value="">Select Customer</option>
                {(customersData || []).map((c) => (
                  <option key={c._id} value={c._id}>
                    {c.name} ({c.mobile})
                  </option>
                ))}
              </select>

              <select
                required
                value={cashForm.propertyId}
                onChange={(e) => setCashForm((f) => ({ ...f, propertyId: e.target.value }))}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
              >
                <option value="">Select Property</option>
                {(propertiesData || []).map((p) => (
                  <option key={p._id} value={p._id}>
                    {p.name} ({p.locality?.name})
                  </option>
                ))}
              </select>

              <select
                required
                value={cashForm.packageId}
                onChange={(e) => setCashForm((f) => ({ ...f, packageId: e.target.value }))}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
              >
                <option value="">Select Visit Package (Full Base Price)</option>
                {(packagesData || []).map((pkg) => (
                  <option key={pkg._id} value={pkg._id}>
                    {pkg.name} — ₹{pkg.price}
                  </option>
                ))}
              </select>

              <div className="grid grid-cols-2 gap-2">
                <input
                  type="date"
                  required
                  value={cashForm.date}
                  onChange={(e) => setCashForm((f) => ({ ...f, date: e.target.value }))}
                  className="px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
                <select
                  value={cashForm.slot}
                  onChange={(e) => setCashForm((f) => ({ ...f, slot: e.target.value }))}
                  className="px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                >
                  {[
                    '9 AM – 10 AM',
                    '10 AM – 11 AM',
                    '11 AM – 12 PM',
                    '12 PM – 1 PM',
                    '1 PM – 2 PM',
                    '2 PM – 3 PM',
                    '3 PM – 4 PM',
                    '4 PM – 5 PM',
                    '5 PM – 6 PM'
                  ].map((label, idx) => (
                    <option key={label} value={idx + 1}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <input
                  required
                  placeholder="Visitor Name"
                  value={cashForm.customer.name}
                  onChange={(e) =>
                    setCashForm((f) => ({
                      ...f,
                      customer: { ...f.customer, name: e.target.value }
                    }))
                  }
                  className="px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
                <input
                  required
                  placeholder="Mobile"
                  value={cashForm.customer.mobile}
                  onChange={(e) =>
                    setCashForm((f) => ({
                      ...f,
                      customer: { ...f.customer, mobile: e.target.value }
                    }))
                  }
                  className="px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setCashModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={cashVisitMutation.isPending}
                  className="px-4 py-2 rounded-lg bg-emerald-600 text-white text-xs font-semibold"
                >
                  {cashVisitMutation.isPending ? 'Saving...' : 'Save Cash Visit'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
