import { useEffect, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, MessageCircle, Phone, Plus, X } from 'lucide-react';
import { api } from '../../../services/api.js';
import { AdminDateFilter } from '../../../components/common/AdminDateFilter.jsx';
import { Loader } from '../../../components/common/Loader.jsx';
import { useDebouncedValue } from '../../../hooks/useDebouncedValue.js';
import {
  isValidIndianMobile,
  MOBILE_VALIDATION_MESSAGE,
  sanitizeMobileInput
} from '../../../utils/mobileValidation.js';

const SLOT_LABELS = [
  '9 AM – 10 AM',
  '10 AM – 11 AM',
  '11 AM – 12 PM',
  '12 PM – 1 PM',
  '1 PM – 2 PM',
  '2 PM – 3 PM',
  '3 PM – 4 PM',
  '4 PM – 5 PM',
  '5 PM – 6 PM'
];

const INITIAL_OFFLINE_FORM = {
  userId: '',
  propertyId: '',
  additionalPropertyIds: [],
  date: new Date().toISOString().slice(0, 10),
  slot: 1,
  status: 'APPROVED',
  customer: {
    name: '',
    email: '',
    mobile: '',
    profession: 'Student',
    peopleCount: 1,
    finalBookingAround: ''
  },
  offlinePayment: {
    method: 'CASH',
    amount: 0,
    status: 'PAID',
    notes: ''
  }
};

export default function AdminVisitsPage({ source = 'ONLINE' }) {
  const isOffline = source === 'OFFLINE';
  const qc = useQueryClient();
  const [statusFilter, setStatusFilter] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, 300);
  const [modalOpen, setModalOpen] = useState(false);
  const [offlineForm, setOfflineForm] = useState(INITIAL_OFFLINE_FORM);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['admin', 'visits', source, statusFilter, dateFilter, debouncedSearch],
    queryFn: async () =>
      (
        await api.get('/admin/visits', {
          params: {
            source,
            status: statusFilter || undefined,
            date: dateFilter || undefined,
            q: debouncedSearch.trim() || undefined
          }
        })
      ).data
  });

  const { data: customersData = [] } = useQuery({
    queryKey: ['admin', 'customers', 'visit-select'],
    enabled: modalOpen,
    queryFn: async () => (await api.get('/admin/customers', { params: { limit: 100 } })).data.data
  });

  const { data: propertiesData = [] } = useQuery({
    queryKey: ['admin', 'properties', 'visit-select'],
    enabled: modalOpen,
    queryFn: async () => (await api.get('/admin/properties', { params: { limit: 100 } })).data.data
  });

  const selectedPropCount =
    (offlineForm.propertyId ? 1 : 0) + (offlineForm.additionalPropertyIds?.length || 0);

  const { data: offlineQuote } = useQuery({
    queryKey: [
      'visits',
      'cart-pricing',
      'offline-modal',
      selectedPropCount,
      offlineForm.offlinePayment.method
    ],
    enabled: modalOpen && selectedPropCount > 0 && offlineForm.offlinePayment.method !== 'NONE',
    queryFn: async () =>
      (
        await api.get('/visits/cart-pricing', {
          params: {
            count: selectedPropCount,
            method: offlineForm.offlinePayment.method
          }
        })
      ).data.data
  });

  useEffect(() => {
    if (!modalOpen) return;
    if (offlineForm.offlinePayment.method === 'NONE') {
      setOfflineForm((f) => ({
        ...f,
        offlinePayment: { ...f.offlinePayment, amount: 0 }
      }));
      return;
    }
    if (offlineQuote?.allowed) {
      setOfflineForm((f) => ({
        ...f,
        offlinePayment: { ...f.offlinePayment, amount: offlineQuote.finalAmount }
      }));
    }
  }, [modalOpen, offlineQuote, offlineForm.offlinePayment.method]);

  const createOfflineMutation = useMutation({
    mutationFn: (payload) => api.post('/admin/visits/offline', payload),
    onSuccess: (res) => {
      setModalOpen(false);
      setOfflineForm(INITIAL_OFFLINE_FORM);
      setError('');
      setNotice(res.data.message || 'Offline visit registered.');
      qc.invalidateQueries({ queryKey: ['admin', 'visits'] });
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

  const toggleAdditionalProperty = (propId) => {
    setOfflineForm((prev) => {
      const exists = prev.additionalPropertyIds.includes(propId);
      return {
        ...prev,
        additionalPropertyIds: exists
          ? prev.additionalPropertyIds.filter((x) => x !== propId)
          : [...prev.additionalPropertyIds, propId]
      };
    });
  };

  const visits = data?.data || [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            {isOffline ? 'Offline Visits' : 'Property Visits'}
          </h1>
          <p className="text-sm text-slate-500">
            {isOffline
              ? 'Manually register walk-in or phone customer visits and assign one or more properties.'
              : 'All online property & visit cart bookings submitted through the website.'}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {isOffline && (
            <button
              type="button"
              onClick={() => {
                setError('');
                setModalOpen(true);
              }}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand-600 text-white text-sm font-semibold hover:bg-brand-700"
            >
              <Plus className="w-4 h-4" />
              Register Offline Visit
            </button>
          )}
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search ID, customer, UTR, property..."
            className="px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white min-w-[220px]"
          />
          <AdminDateFilter value={dateFilter} onChange={setDateFilter} />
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

      {notice && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-sm text-emerald-700">
          {notice}
        </div>
      )}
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
                <th className="p-3">Customer / User Details</th>
                <th className="p-3">Selected Property Details</th>
                <th className="p-3">Date &amp; Time</th>
                <th className="p-3">Payment / Package</th>
                <th className="p-3">Status</th>
                <th className="p-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {visits.map((v) => {
                const displayName = v.user?.name || v.customer?.name || 'Customer';
                const displayEmail = v.user?.email || v.customer?.email || '—';
                const displayMobile = v.customer?.mobile || v.user?.mobile || '';
                const allProps = v.properties?.length
                  ? v.properties
                  : [v.property, ...(v.additionalProperties || [])].filter(Boolean);
                const propCount = v.propertyCount || allProps.length || 1;
                const totalAmount =
                  v.totalCharges ?? v.visitPayment?.finalAmount ?? v.offlinePayment?.amount ?? 0;

                return (
                  <tr key={v._id}>
                    <td className="p-3 font-mono text-xs">
                      <div>{v.code}</div>
                      <div className="mt-1 flex flex-wrap gap-1">
                        <span className="inline-block px-2 py-0.5 rounded bg-slate-100 text-[10px] font-semibold">
                          {v.visitSource || 'ONLINE'}
                        </span>
                        <span className="inline-block px-2 py-0.5 rounded bg-brand-50 text-brand-700 text-[10px] font-semibold">
                          {propCount} {propCount === 1 ? 'Property' : 'Properties'}
                        </span>
                      </div>
                    </td>
                    <td className="p-3">
                      <div className="font-semibold text-slate-900">{displayName}</div>
                      {v.customer?.name && v.user?.name && v.customer.name !== v.user.name && (
                        <div className="text-xs text-slate-600">Visitor: {v.customer.name}</div>
                      )}
                      <div className="text-xs text-slate-500">{displayEmail}</div>
                      <div className="text-xs text-slate-500">
                        {displayMobile} • {v.customer?.profession} • {v.customer?.peopleCount} pax
                      </div>
                      {v.customer?.finalBookingAround && (
                        <div className="text-[11px] text-slate-400">
                          Move-in around: {v.customer.finalBookingAround}
                        </div>
                      )}
                    </td>
                    <td className="p-3">
                      <div className="space-y-1.5">
                        {allProps.map((prop, idx) => (
                          <div key={prop._id || idx} className="leading-snug">
                            <div className="font-medium text-slate-900">
                              {idx + 1}. {prop.name}
                            </div>
                            <div className="text-xs text-slate-500">
                              {prop.locality?.name} • {prop.propertyType?.name}
                              {prop.pricePerDay ? ` • ₹${prop.pricePerDay}/day` : ''}
                            </div>
                          </div>
                        ))}
                      </div>
                    </td>
                    <td className="p-3">
                      <div className="font-medium">{v.date}</div>
                      <div className="text-xs text-slate-500">{v.slotLabel}</div>
                    </td>
                    <td className="p-3 text-xs">
                      {v.visitPayment ? (
                        <>
                          <div>{v.visitPayment.packageName}</div>
                          <div className="font-semibold text-brand-700">
                            {v.visitPayment.status} • ₹{totalAmount}
                          </div>
                          {v.visitPayment.utr && (
                            <div className="font-mono text-[11px] text-slate-600">
                              UTR: {v.visitPayment.utr}
                            </div>
                          )}
                        </>
                      ) : (
                        <div>
                          <div className="font-medium">
                            {v.offlinePayment?.method || 'NONE'} ({v.offlinePayment?.status || 'UNPAID'})
                          </div>
                          <div className="text-slate-500">₹{totalAmount}</div>
                        </div>
                      )}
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
                        {displayMobile && (
                          <>
                            <a
                              href={`tel:${displayMobile}`}
                              className="p-1.5 rounded-lg border border-slate-200 text-slate-600"
                              title="Call Customer"
                            >
                              <Phone className="w-3.5 h-3.5" />
                            </a>
                            <a
                              href={`https://wa.me/91${String(displayMobile).replace(/\D/g, '')}`}
                              target="_blank"
                              rel="noreferrer"
                              className="p-1.5 rounded-lg border border-emerald-200 text-emerald-700"
                              title="WhatsApp Customer"
                            >
                              <MessageCircle className="w-3.5 h-3.5" />
                            </a>
                          </>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
              {visits.length === 0 && (
                <tr>
                  <td colSpan="7" className="p-8 text-center text-slate-500">
                    No {isOffline ? 'offline' : 'online'} visits recorded yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-4">
            <div className="flex justify-between items-center border-b border-slate-100 pb-3">
              <h2 className="font-bold text-slate-900">Register Offline Visit</h2>
              <button type="button" onClick={() => setModalOpen(false)}>
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!isValidIndianMobile(offlineForm.customer.mobile)) {
                  setError(MOBILE_VALIDATION_MESSAGE);
                  return;
                }
                createOfflineMutation.mutate({
                  ...offlineForm,
                  slot: Number(offlineForm.slot),
                  customer: {
                    ...offlineForm.customer,
                    peopleCount: Number(offlineForm.customer.peopleCount)
                  },
                  offlinePayment: {
                    ...offlineForm.offlinePayment,
                    amount: Number(offlineForm.offlinePayment.amount)
                  }
                });
              }}
              className="space-y-4"
            >
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Link Registered User (Optional — auto-fills details)
                </label>
                <select
                  value={offlineForm.userId}
                  onChange={(e) => {
                    const cust = customersData.find((c) => c._id === e.target.value);
                    setOfflineForm((f) => ({
                      ...f,
                      userId: e.target.value,
                      customer: cust
                        ? {
                            ...f.customer,
                            name: cust.name,
                            email: cust.email,
                            mobile: cust.mobile
                          }
                        : f.customer
                    }));
                  }}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                >
                  <option value="">Walk-in / New Customer (no website user)</option>
                  {customersData.map((c) => (
                    <option key={c._id} value={c._id}>
                      {c.name} ({c.email} • {c.mobile})
                    </option>
                  ))}
                </select>
              </div>

              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Customer Name *
                  </label>
                  <input
                    required
                    value={offlineForm.customer.name}
                    onChange={(e) =>
                      setOfflineForm((f) => ({
                        ...f,
                        customer: { ...f.customer, name: e.target.value }
                      }))
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Mobile Number *
                  </label>
                  <input
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    pattern="[6-9][0-9]{9}"
                    title={MOBILE_VALIDATION_MESSAGE}
                    placeholder="10-digit Indian mobile"
                    required
                    value={offlineForm.customer.mobile}
                    onChange={(e) =>
                      setOfflineForm((f) => ({
                        ...f,
                        customer: {
                          ...f.customer,
                          mobile: sanitizeMobileInput(e.target.value)
                        }
                      }))
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Email (Optional)
                  </label>
                  <input
                    type="email"
                    value={offlineForm.customer.email}
                    onChange={(e) =>
                      setOfflineForm((f) => ({
                        ...f,
                        customer: { ...f.customer, email: e.target.value }
                      }))
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Profession *
                  </label>
                  <input
                    required
                    value={offlineForm.customer.profession}
                    onChange={(e) =>
                      setOfflineForm((f) => ({
                        ...f,
                        customer: { ...f.customer, profession: e.target.value }
                      }))
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    People Count *
                  </label>
                  <input
                    type="number"
                    min="1"
                    max="20"
                    required
                    value={offlineForm.customer.peopleCount}
                    onChange={(e) =>
                      setOfflineForm((f) => ({
                        ...f,
                        customer: { ...f.customer, peopleCount: e.target.value }
                      }))
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Final Booking Around (Optional)
                  </label>
                  <input
                    type="date"
                    value={offlineForm.customer.finalBookingAround}
                    onChange={(e) =>
                      setOfflineForm((f) => ({
                        ...f,
                        customer: { ...f.customer, finalBookingAround: e.target.value }
                      }))
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Primary Property *
                </label>
                <select
                  required
                  value={offlineForm.propertyId}
                  onChange={(e) =>
                    setOfflineForm((f) => ({
                      ...f,
                      propertyId: e.target.value,
                      additionalPropertyIds: f.additionalPropertyIds.filter(
                        (id) => id !== e.target.value
                      )
                    }))
                  }
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                >
                  <option value="">Select Property</option>
                  {propertiesData.map((p) => (
                    <option key={p._id} value={p._id}>
                      {p.name} — {p.locality?.name} ({p.propertyType?.name} • ₹{p.pricePerDay}/day)
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Additional Properties (Optional)
                </label>
                <div className="max-h-32 overflow-y-auto border border-slate-200 rounded-xl p-2.5 space-y-1.5 bg-slate-50">
                  {propertiesData
                    .filter((p) => p._id !== offlineForm.propertyId)
                    .map((p) => (
                      <label key={p._id} className="flex items-center gap-2 text-xs text-slate-700 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={offlineForm.additionalPropertyIds.includes(p._id)}
                          onChange={() => toggleAdditionalProperty(p._id)}
                        />
                        <span>
                          {p.name} ({p.locality?.name} • ₹{p.pricePerDay}/day)
                        </span>
                      </label>
                    ))}
                </div>
              </div>

              <div className="grid sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Visit Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={offlineForm.date}
                    onChange={(e) => setOfflineForm((f) => ({ ...f, date: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Time Slot *
                  </label>
                  <select
                    value={offlineForm.slot}
                    onChange={(e) => setOfflineForm((f) => ({ ...f, slot: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                  >
                    {SLOT_LABELS.map((label, idx) => (
                      <option key={label} value={idx + 1}>
                        {label}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Visit Status
                  </label>
                  <select
                    value={offlineForm.status}
                    onChange={(e) => setOfflineForm((f) => ({ ...f, status: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                  >
                    <option value="APPROVED">APPROVED</option>
                    <option value="PENDING">PENDING</option>
                    <option value="COMPLETED">COMPLETED</option>
                  </select>
                </div>
              </div>

              <div className="grid sm:grid-cols-3 gap-3 bg-slate-50 p-3 rounded-xl border border-slate-200">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Payment Method
                  </label>
                  <select
                    value={offlineForm.offlinePayment.method}
                    onChange={(e) =>
                      setOfflineForm((f) => ({
                        ...f,
                        offlinePayment: { ...f.offlinePayment, method: e.target.value }
                      }))
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                  >
                    <option value="CASH">CASH</option>
                    <option value="ONLINE_UPI">ONLINE_UPI</option>
                    <option value="BANK_TRANSFER">BANK_TRANSFER</option>
                    <option value="NONE">NONE</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Visit Fee (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={offlineForm.offlinePayment.amount}
                    onChange={(e) =>
                      setOfflineForm((f) => ({
                        ...f,
                        offlinePayment: { ...f.offlinePayment, amount: e.target.value }
                      }))
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Payment Status
                  </label>
                  <select
                    value={offlineForm.offlinePayment.status}
                    onChange={(e) =>
                      setOfflineForm((f) => ({
                        ...f,
                        offlinePayment: { ...f.offlinePayment, status: e.target.value }
                      }))
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                  >
                    <option value="PAID">PAID</option>
                    <option value="UNPAID">UNPAID</option>
                  </select>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={createOfflineMutation.isPending}
                  className="px-5 py-2 rounded-lg bg-brand-600 text-white text-xs font-semibold hover:bg-brand-700"
                >
                  {createOfflineMutation.isPending ? 'Saving...' : 'Save Offline Visit'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
