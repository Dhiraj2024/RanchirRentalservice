import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { api } from '../../../services/api.js';
import { Loader } from '../../../components/common/Loader.jsx';

export default function AdminBookingsPage() {
  const qc = useQueryClient();
  const [statusFilter, setStatusFilter] = useState('');
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['admin', 'bookings', statusFilter],
    queryFn: async () =>
      (await api.get('/admin/bookings', { params: { status: statusFilter || undefined } })).data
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

  const bookings = data?.data || [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Room Bookings</h1>
          <p className="text-sm text-slate-500">
            Track room bookings, durations, UTR statuses, and cancellation requests.
          </p>
        </div>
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
                <th className="p-3">Customer</th>
                <th className="p-3">Property</th>
                <th className="p-3">Dates &amp; Duration</th>
                <th className="p-3">Total / UTR</th>
                <th className="p-3">Status</th>
                <th className="p-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {bookings.map((b) => (
                <tr key={b._id}>
                  <td className="p-3 font-mono text-xs">{b.code}</td>
                  <td className="p-3">
                    <div className="font-semibold text-slate-900">{b.user?.name}</div>
                    <div className="text-xs text-slate-500">{b.user?.mobile}</div>
                  </td>
                  <td className="p-3">
                    <div className="font-medium">{b.property?.name}</div>
                    <div className="text-xs text-slate-500">{b.property?.locality?.name}</div>
                  </td>
                  <td className="p-3 text-xs">
                    <div>
                      {b.checkIn} to {b.checkOut}
                    </div>
                    <div className="text-slate-500">
                      {b.days} day(s) @ ₹{b.pricePerDay}/day
                    </div>
                  </td>
                  <td className="p-3 text-xs">
                    <div className="font-semibold text-slate-900">₹{b.totalAmount}</div>
                    <div className="font-mono text-slate-500">
                      {b.roomPayment?.utr || 'No UTR'} ({b.roomPayment?.status || 'UNPAID'})
                    </div>
                  </td>
                  <td className="p-3">
                    <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-700">
                      {b.status}
                    </span>
                  </td>
                  <td className="p-3 text-right space-x-2">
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
                  </td>
                </tr>
              ))}
              {bookings.length === 0 && (
                <tr>
                  <td colSpan="7" className="p-8 text-center text-slate-500">
                    No room bookings found.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
