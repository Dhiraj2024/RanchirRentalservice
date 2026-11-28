import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertTriangle, CheckCircle2, XCircle } from 'lucide-react';
import { api } from '../../../services/api.js';
import { Loader } from '../../../components/common/Loader.jsx';

export default function AdminPaymentsPage() {
  const qc = useQueryClient();
  const [tab, setTab] = useState('visit'); // 'visit' | 'room' | 'refunds'
  const [feedback, setFeedback] = useState('');
  const [error, setError] = useState('');

  const { data: visitPaymentsData, isLoading: loadingVisits } = useQuery({
    queryKey: ['admin', 'payments', 'visit'],
    enabled: tab === 'visit',
    queryFn: async () => (await api.get('/admin/payments/visit')).data
  });

  const { data: roomPaymentsData, isLoading: loadingRooms } = useQuery({
    queryKey: ['admin', 'payments', 'room'],
    enabled: tab === 'room',
    queryFn: async () => (await api.get('/admin/payments/room')).data
  });

  const { data: refundsData, isLoading: loadingRefunds } = useQuery({
    queryKey: ['admin', 'refunds'],
    enabled: tab === 'refunds',
    queryFn: async () => (await api.get('/admin/refunds')).data
  });

  const approveVisitPay = useMutation({
    mutationFn: (id) => api.patch(`/admin/payments/visit/${id}/approve`, {}),
    onSuccess: (res) => {
      setFeedback(res.data.message);
      setError('');
      qc.invalidateQueries({ queryKey: ['admin', 'payments'] });
      qc.invalidateQueries({ queryKey: ['admin', 'visits'] });
    },
    onError: (err) => setError(err.message)
  });

  const approveRoomPay = useMutation({
    mutationFn: (id) => api.patch(`/admin/payments/room/${id}/approve`, {}),
    onSuccess: (res) => {
      setFeedback(res.data.message);
      setError('');
      qc.invalidateQueries({ queryKey: ['admin', 'payments'] });
      qc.invalidateQueries({ queryKey: ['admin', 'bookings'] });
    },
    onError: (err) => {
      setError(err.message);
      qc.invalidateQueries({ queryKey: ['admin', 'payments'] });
      qc.invalidateQueries({ queryKey: ['admin', 'refunds'] });
    }
  });

  const rejectPay = useMutation({
    mutationFn: ({ type, id, reason }) =>
      api.patch(`/admin/payments/${type}/${id}/reject`, { reason }),
    onSuccess: (res) => {
      setFeedback(res.data.message);
      setError('');
      qc.invalidateQueries({ queryKey: ['admin', 'payments'] });
    },
    onError: (err) => setError(err.message)
  });

  const initiateRefund = useMutation({
    mutationFn: ({ id, refundReference }) =>
      api.patch(`/admin/refunds/${id}/initiate`, { refundReference }),
    onSuccess: (res) => {
      setFeedback(res.data.message);
      qc.invalidateQueries({ queryKey: ['admin', 'refunds'] });
      qc.invalidateQueries({ queryKey: ['admin', 'payments'] });
    },
    onError: (err) => setError(err.message)
  });

  const completeRefund = useMutation({
    mutationFn: (id) => api.patch(`/admin/refunds/${id}/complete`, {}),
    onSuccess: (res) => {
      setFeedback(res.data.message);
      qc.invalidateQueries({ queryKey: ['admin', 'refunds'] });
      qc.invalidateQueries({ queryKey: ['admin', 'payments'] });
    },
    onError: (err) => setError(err.message)
  });

  const resolveDuplicateUtr = useMutation({
    mutationFn: ({ type, id, utr, reason }) =>
      api.patch(`/admin/payments/${type}/${id}/resolve-duplicate-utr`, { utr, reason }),
    onSuccess: (res) => {
      setFeedback(res.data.message);
      setError('');
    },
    onError: (err) => setError(err.message)
  });

  const visitPayments = visitPaymentsData?.data || [];
  const roomPayments = roomPaymentsData?.data || [];
  const refunds = refundsData?.data || [];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Payment Verification &amp; Refunds</h1>
        <p className="text-sm text-slate-500">
          Manually verify 12-digit UTRs. Overlapping room requests trigger REFUND REQUIRED.
        </p>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-2">
          {[
            { key: 'visit', label: 'Visit Payments' },
            { key: 'room', label: 'Room Payments' },
            { key: 'refunds', label: 'Refunds Queue' }
          ].map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => {
                setTab(t.key);
                setError('');
                setFeedback('');
              }}
              className={`px-4 py-2 rounded-xl text-sm font-semibold border ${
                tab === t.key
                  ? 'bg-brand-600 text-white border-brand-600'
                  : 'bg-white text-slate-700 border-slate-200'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => {
            const utr = window.prompt('Enter 12-digit duplicate UTR to unlock:');
            if (!utr || !/^\d{12}$/.test(utr.trim())) return;
            const reason = window.prompt('Mandatory audit reason for manual override:');
            if (!reason || reason.trim().length < 5) return;
            const refId = visitPayments[0]?._id || roomPayments[0]?._id || '000000000000000000000000';
            resolveDuplicateUtr.mutate({
              type: tab === 'room' ? 'room' : 'visit',
              id: refId,
              utr: utr.trim(),
              reason: reason.trim()
            });
          }}
          className="px-3 py-2 rounded-xl border border-amber-300 bg-amber-50 text-amber-900 text-xs font-semibold hover:bg-amber-100"
        >
          Resolve Duplicate UTR (Override)
        </button>
      </div>

      {feedback && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-sm text-emerald-700">
          {feedback}
        </div>
      )}
      {error && (
        <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-2.5 text-sm text-red-700">
          {error}
        </div>
      )}

      {tab === 'visit' &&
        (loadingVisits ? (
          <Loader />
        ) : (
          <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
                <tr>
                  <th className="p-3">Payment ID</th>
                  <th className="p-3">Customer</th>
                  <th className="p-3">Package</th>
                  <th className="p-3">Amount</th>
                  <th className="p-3">UTR / Method</th>
                  <th className="p-3">Status</th>
                  <th className="p-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {visitPayments.map((p) => (
                  <tr key={p._id}>
                    <td className="p-3 font-mono text-xs">{p.code}</td>
                    <td className="p-3">
                      <div className="font-semibold text-slate-900">{p.user?.name}</div>
                      <div className="text-xs text-slate-500">{p.user?.mobile}</div>
                    </td>
                    <td className="p-3 text-xs">
                      <div className="font-medium">{p.packageName}</div>
                      <div className="text-slate-500">
                        {p.visitsUsed}/{p.visitCount} visits used
                      </div>
                    </td>
                    <td className="p-3 font-semibold">₹{p.finalAmount}</td>
                    <td className="p-3 font-mono text-xs">
                      {p.utr || (p.method === 'CASH' ? 'CASH' : 'Unpaid')}
                    </td>
                    <td className="p-3">
                      <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-700">
                        {p.status}
                      </span>
                    </td>
                    <td className="p-3 text-right space-x-2">
                      {p.status === 'PENDING' && p.utr && (
                        <>
                          <button
                            type="button"
                            onClick={() => approveVisitPay.mutate(p._id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-xs font-semibold"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const reason = window.prompt('Reason:', 'Incorrect UTR');
                              if (reason && reason.trim().length >= 3) {
                                rejectPay.mutate({ type: 'visit', id: p._id, reason: reason.trim() });
                              }
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-600 text-white text-xs font-semibold"
                          >
                            <XCircle className="w-3.5 h-3.5" /> Reject
                          </button>
                        </>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}

      {tab === 'room' &&
        (loadingRooms ? (
          <Loader />
        ) : (
          <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
                <tr>
                  <th className="p-3">Payment / Booking</th>
                  <th className="p-3">Customer</th>
                  <th className="p-3">Property &amp; Dates</th>
                  <th className="p-3">Amount</th>
                  <th className="p-3">UTR</th>
                  <th className="p-3">Status</th>
                  <th className="p-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {roomPayments.map((p) => (
                  <tr key={p._id}>
                    <td className="p-3 font-mono text-xs">
                      <div>{p.code}</div>
                      <div className="text-slate-500">{p.booking?.code}</div>
                    </td>
                    <td className="p-3">
                      <div className="font-semibold text-slate-900">{p.user?.name}</div>
                      <div className="text-xs text-slate-500">{p.user?.mobile}</div>
                    </td>
                    <td className="p-3 text-xs">
                      <div className="font-medium">{p.propertyName}</div>
                      <div className="text-slate-500">
                        {p.checkIn} to {p.checkOut} ({p.days}d)
                      </div>
                    </td>
                    <td className="p-3 font-semibold">₹{p.totalAmount}</td>
                    <td className="p-3 font-mono text-xs">{p.utr || '—'}</td>
                    <td className="p-3">
                      {p.status === 'REFUND_REQUIRED' ? (
                        <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full text-xs font-bold bg-rose-100 text-rose-800">
                          <AlertTriangle className="w-3.5 h-3.5" />
                          REFUND REQUIRED — ALREADY BOOKED
                        </span>
                      ) : (
                        <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-700">
                          {p.status}
                        </span>
                      )}
                    </td>
                    <td className="p-3 text-right space-x-2">
                      {p.status === 'PENDING' && p.utr && (
                        <>
                          <button
                            type="button"
                            onClick={() => approveRoomPay.mutate(p._id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-xs font-semibold"
                          >
                            <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              const reason = window.prompt('Reason:', 'Incorrect UTR');
                              if (reason && reason.trim().length >= 3) {
                                rejectPay.mutate({ type: 'room', id: p._id, reason: reason.trim() });
                              }
                            }}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-600 text-white text-xs font-semibold"
                          >
                            <XCircle className="w-3.5 h-3.5" /> Reject UTR
                          </button>
                        </>
                      )}
                      {p.status === 'REFUND_REQUIRED' && (
                        <button
                          type="button"
                          onClick={() => setTab('refunds')}
                          className="px-2.5 py-1 rounded-lg bg-rose-600 text-white text-xs font-semibold"
                        >
                          Manage Refund
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}

      {tab === 'refunds' &&
        (loadingRefunds ? (
          <Loader />
        ) : (
          <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
                <tr>
                  <th className="p-3">Refund ID</th>
                  <th className="p-3">Customer</th>
                  <th className="p-3">Reason</th>
                  <th className="p-3">Amount</th>
                  <th className="p-3">Reference</th>
                  <th className="p-3">Status</th>
                  <th className="p-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {refunds.map((r) => (
                  <tr key={r._id}>
                    <td className="p-3 font-mono text-xs">{r.code}</td>
                    <td className="p-3">
                      <div className="font-semibold">{r.user?.name}</div>
                      <div className="text-xs text-slate-500">{r.user?.mobile}</div>
                    </td>
                    <td className="p-3 text-xs">{r.reason}</td>
                    <td className="p-3 font-semibold">₹{r.amount}</td>
                    <td className="p-3 font-mono text-xs">{r.refundReference || '—'}</td>
                    <td className="p-3">
                      <span className="px-2.5 py-1 rounded-full text-xs font-semibold bg-slate-100 text-slate-700">
                        {r.status}
                      </span>
                    </td>
                    <td className="p-3 text-right space-x-2">
                      {r.status === 'REQUIRED' && (
                        <button
                          type="button"
                          onClick={() => {
                            const ref = window.prompt('Enter bank/UPI refund reference:');
                            if (ref && ref.trim().length >= 3) {
                              initiateRefund.mutate({ id: r._id, refundReference: ref.trim() });
                            }
                          }}
                          className="px-2.5 py-1 rounded-lg bg-amber-600 text-white text-xs font-semibold"
                        >
                          Mark Refund Initiated
                        </button>
                      )}
                      {r.status === 'PENDING' && (
                        <button
                          type="button"
                          onClick={() => completeRefund.mutate(r._id)}
                          className="px-2.5 py-1 rounded-lg bg-emerald-600 text-white text-xs font-semibold"
                        >
                          Mark Refund Completed
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
    </div>
  );
}
