import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MessageCircle, Phone, Plus, X } from 'lucide-react';
import { api } from '../../../services/api.js';
import { AdminDateFilter } from '../../../components/common/AdminDateFilter.jsx';
import { Loader } from '../../../components/common/Loader.jsx';
import {
  isValidIndianMobile,
  MOBILE_VALIDATION_MESSAGE,
  sanitizeMobileInput
} from '../../../utils/mobileValidation.js';

const INITIAL_OFFLINE_BOOKING = {
  userId: '',
  propertyId: '',
  additionalPropertyIds: [],
  checkIn: new Date().toISOString().slice(0, 10),
  checkOut: new Date().toISOString().slice(0, 10),
  status: 'BOOKED',
  customer: {
    name: '',
    email: '',
    mobile: '',
    peopleCount: 1,
    notes: ''
  },
  offlinePayment: {
    method: 'CASH',
    amountPaid: 0,
    status: 'PAID',
    reference: ''
  }
};

export default function AdminBookingsPage({ source = 'ONLINE' }) {
  const isOffline = source === 'OFFLINE';
  const qc = useQueryClient();
  const [statusFilter, setStatusFilter] = useState('');
  const [dateFilter, setDateFilter] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [offlineForm, setOfflineForm] = useState(INITIAL_OFFLINE_BOOKING);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['admin', 'bookings', source, statusFilter, dateFilter],
    queryFn: async () =>
      (
        await api.get('/admin/bookings', {
          params: {
            source,
            status: statusFilter || undefined,
            date: dateFilter || undefined
          }
        })
      ).data
  });

  const { data: customersData = [] } = useQuery({
    queryKey: ['admin', 'customers', 'booking-select'],
    enabled: modalOpen,
    queryFn: async () => (await api.get('/admin/customers', { params: { limit: 100 } })).data.data
  });

  const { data: propertiesData = [] } = useQuery({
    queryKey: ['admin', 'properties', 'booking-select'],
    enabled: modalOpen,
    queryFn: async () => (await api.get('/admin/properties', { params: { limit: 100 } })).data.data
  });

  const createOfflineMutation = useMutation({
    mutationFn: (payload) => api.post('/admin/bookings/offline', payload),
    onSuccess: (res) => {
      setModalOpen(false);
      setOfflineForm(INITIAL_OFFLINE_BOOKING);
      setError('');
      setNotice(res.data.message || 'Offline booking created.');
      qc.invalidateQueries({ queryKey: ['admin', 'bookings'] });
      qc.invalidateQueries({ queryKey: ['admin', 'properties'] });
    },
    onError: (err) => setError(err.message)
  });

  const cancellationMutation = useMutation({
    mutationFn: ({ id, decision, createRefund, adminNote }) =>
      api.patch(`/admin/bookings/${id}/cancellation`, { decision, createRefund, adminNote }),
    onSuccess: (res) => {
      setNotice(res.data.message);
      setError('');
      qc.invalidateQueries({ queryKey: ['admin', 'bookings'] });
      qc.invalidateQueries({ queryKey: ['admin', 'refunds'] });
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

  const selectedPrimary = propertiesData.find((p) => p._id === offlineForm.propertyId);
  const selectedExtras = propertiesData.filter((p) =>
    offlineForm.additionalPropertyIds.includes(p._id)
  );
  const combinedDailyRate = [selectedPrimary, ...selectedExtras]
    .filter(Boolean)
    .reduce((sum, p) => sum + Number(p.pricePerDay || 0), 0);

  const bookings = data?.data || [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">
            {isOffline ? 'Offline Room Bookings' : 'Online Room Bookings'}
          </h1>
          <p className="text-sm text-slate-500">
            {isOffline
              ? 'Manually create room bookings for direct walk-in or phone customers.'
              : 'All room bookings placed directly by customers on the website.'}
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
              Create Offline Booking
            </button>
          )}
          <AdminDateFilter value={dateFilter} onChange={setDateFilter} />
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
          >
            <option value="">All Statuses</option>
            {['PENDING', 'BOOKED', 'CANCEL_REQUESTED', 'CANCELLED', 'REJECTED', 'EXPIRED'].map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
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
                <th className="p-3">Booking ID</th>
                <th className="p-3">Customer Details</th>
                <th className="p-3">Selected Property</th>
                <th className="p-3">Dates &amp; Duration</th>
                <th className="p-3">Payment Details</th>
                <th className="p-3">Status</th>
                <th className="p-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {bookings.map((b) => {
                const displayName = b.user?.name || b.customer?.name || 'Customer';
                const displayEmail = b.user?.email || b.customer?.email || '—';
                const displayMobile = b.user?.mobile || b.customer?.mobile || '';

                return (
                  <tr key={b._id}>
                    <td className="p-3 font-mono text-xs">
                      <div>{b.code}</div>
                      <span className="inline-block mt-1 px-2 py-0.5 rounded bg-slate-100 text-[10px] font-semibold">
                        {b.bookingSource || 'ONLINE'}
                      </span>
                    </td>
                    <td className="p-3">
                      <div className="font-semibold text-slate-900">{displayName}</div>
                      <div className="text-xs text-slate-500">{displayEmail}</div>
                      <div className="text-xs text-slate-500">
                        {displayMobile}
                        {b.customer?.profession ? ` • ${b.customer.profession}` : ''}
                        {b.customer?.peopleCount ? ` • ${b.customer.peopleCount} pax` : ''}
                      </div>
                    </td>
                    <td className="p-3">
                      <div className="font-medium text-slate-900">{b.property?.name}</div>
                      <div className="text-xs text-slate-500">
                        {b.property?.locality?.name} • {b.property?.propertyType?.name}
                      </div>
                      {(b.additionalProperties || []).length > 0 && (
                        <div className="mt-1 space-y-0.5">
                          <span className="text-[10px] font-semibold uppercase text-brand-700">
                            Additional Properties:
                          </span>
                          {b.additionalProperties.map((ap) => (
                            <div key={ap._id} className="text-xs text-slate-600">
                              + {ap.name} ({ap.locality?.name})
                            </div>
                          ))}
                        </div>
                      )}
                    </td>
                    <td className="p-3 text-xs">
                      <div>
                        {b.checkIn} to {b.checkOut}
                      </div>
                      <div className="text-slate-500">
                        {b.days} day(s) @ ₹{b.pricePerDay}/day
                      </div>
                      <div className="text-slate-400">
                        {b.checkInTime} – {b.checkOutTime}
                      </div>
                    </td>
                    <td className="p-3 text-xs">
                      <div className="font-semibold text-slate-900">₹{b.totalAmount}</div>
                      {b.roomPayment ? (
                        <div className="font-mono text-slate-500">
                          {b.roomPayment.utr || 'No UTR'} ({b.roomPayment.status})
                        </div>
                      ) : (
                        <div className="text-slate-500">
                          {b.offlinePayment?.method || 'NONE'} ({b.offlinePayment?.status || 'PENDING'})
                          {b.offlinePayment?.reference ? ` • ${b.offlinePayment.reference}` : ''}
                        </div>
                      )}
                    </td>
                    <td className="p-3">
                      <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-700">
                        {b.status}
                      </span>
                    </td>
                    <td className="p-3 text-right space-x-1.5">
                      {b.status === 'CANCEL_REQUESTED' && (
                        <>
                          <button
                            type="button"
                            onClick={() =>
                              cancellationMutation.mutate({
                                id: b._id,
                                decision: 'APPROVED',
                                createRefund: true,
                                adminNote: 'Approved by admin'
                              })
                            }
                            className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-xs font-semibold"
                          >
                            Approve Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              cancellationMutation.mutate({
                                id: b._id,
                                decision: 'DENIED',
                                createRefund: false,
                                adminNote: 'Denied per policy'
                              })
                            }
                            className="px-2.5 py-1 rounded-lg bg-red-600 text-white text-xs font-semibold"
                          >
                            Deny
                          </button>
                        </>
                      )}
                      {displayMobile && (
                        <>
                          <a
                            href={`tel:${displayMobile}`}
                            className="inline-flex p-1.5 rounded-lg border border-slate-200 text-slate-600"
                            title="Call Customer"
                          >
                            <Phone className="w-3.5 h-3.5" />
                          </a>
                          <a
                            href={`https://wa.me/91${String(displayMobile).replace(/\D/g, '')}`}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex p-1.5 rounded-lg border border-emerald-200 text-emerald-700"
                            title="WhatsApp Customer"
                          >
                            <MessageCircle className="w-3.5 h-3.5" />
                          </a>
                        </>
                      )}
                    </td>
                  </tr>
                );
              })}
              {bookings.length === 0 && (
                <tr>
                  <td colSpan="7" className="p-8 text-center text-slate-500">
                    No {isOffline ? 'offline' : 'online'} room bookings found.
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
              <h2 className="font-bold text-slate-900">Create Offline Room Booking</h2>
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
                  customer: {
                    ...offlineForm.customer,
                    peopleCount: Number(offlineForm.customer.peopleCount)
                  },
                  offlinePayment: {
                    ...offlineForm.offlinePayment,
                    amountPaid: Number(offlineForm.offlinePayment.amountPaid)
                  }
                });
              }}
              className="space-y-4"
            >
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Link Registered User (Optional)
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
                  <option value="">Walk-in / Direct Customer (no website user)</option>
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
                      {p.name} — {p.locality?.name} (₹{p.pricePerDay}/day)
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
                {combinedDailyRate > 0 && (
                  <p className="text-xs text-brand-700 font-semibold mt-1">
                    Combined Daily Rate: ₹{combinedDailyRate}/day
                  </p>
                )}
              </div>

              <div className="grid sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Check-in Date *
                  </label>
                  <input
                    type="date"
                    required
                    value={offlineForm.checkIn}
                    onChange={(e) => setOfflineForm((f) => ({ ...f, checkIn: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Check-out Date *
                  </label>
                  <input
                    type="date"
                    min={offlineForm.checkIn}
                    required
                    value={offlineForm.checkOut}
                    onChange={(e) => setOfflineForm((f) => ({ ...f, checkOut: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Booking Status
                  </label>
                  <select
                    value={offlineForm.status}
                    onChange={(e) => setOfflineForm((f) => ({ ...f, status: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                  >
                    <option value="BOOKED">BOOKED (Confirm Dates)</option>
                    <option value="PENDING">PENDING</option>
                  </select>
                </div>
              </div>

              <div className="grid sm:grid-cols-4 gap-3 bg-slate-50 p-3 rounded-xl border border-slate-200">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Method</label>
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
                    Amount Paid (₹)
                  </label>
                  <input
                    type="number"
                    min="0"
                    value={offlineForm.offlinePayment.amountPaid}
                    onChange={(e) =>
                      setOfflineForm((f) => ({
                        ...f,
                        offlinePayment: { ...f.offlinePayment, amountPaid: e.target.value }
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
                    <option value="PENDING">PENDING</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Reference
                  </label>
                  <input
                    placeholder="Cash receipt / Ref"
                    value={offlineForm.offlinePayment.reference}
                    onChange={(e) =>
                      setOfflineForm((f) => ({
                        ...f,
                        offlinePayment: { ...f.offlinePayment, reference: e.target.value }
                      }))
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                  />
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
                  {createOfflineMutation.isPending ? 'Saving...' : 'Save Offline Booking'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
