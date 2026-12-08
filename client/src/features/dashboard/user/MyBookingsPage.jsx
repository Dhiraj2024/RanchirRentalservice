import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Download, FileText, MessageCircle, Phone, RotateCcw, XCircle } from 'lucide-react';
import { api } from '../../../services/api.js';
import { usePublicSettings } from '../../../queries/useMasterData.js';
import { Loader } from '../../../components/common/Loader.jsx';
import { optimizeImageUrl } from '../../../utils/imageUrl.js';
import { UpiPaymentCard } from '../../payments/components/UpiPaymentCard.jsx';

export default function MyBookingsPage() {
  const qc = useQueryClient();
  const { data: settings } = usePublicSettings();
  const [payingBooking, setPayingBooking] = useState(null);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['bookings', 'my'],
    queryFn: async () => (await api.get('/bookings/my')).data
  });

  const submitUtrMutation = useMutation({
    mutationFn: ({ id, utr }) => api.post(`/bookings/${id}/payment`, { utr }),
    onSuccess: () => {
      setPayingBooking(null);
      setError('');
      setNotice('Payment UTR submitted for admin verification.');
      qc.invalidateQueries({ queryKey: ['bookings', 'my'] });
    },
    onError: (err) => setError(err.message)
  });

  const cancelMutation = useMutation({
    mutationFn: ({ id, reason }) => api.post(`/bookings/${id}/cancel`, { reason }),
    onSuccess: (res) => {
      setNotice(res.data.message);
      qc.invalidateQueries({ queryKey: ['bookings', 'my'] });
    },
    onError: (err) => setError(err.message)
  });

  const refundMutation = useMutation({
    mutationFn: ({ id, notes }) => api.post(`/bookings/${id}/refund-request`, { notes }),
    onSuccess: (res) => {
      setNotice(res.data.message);
      qc.invalidateQueries({ queryKey: ['bookings', 'my'] });
    },
    onError: (err) => setError(err.message)
  });

  const downloadConfirmation = async (booking, ext) => {
    try {
      const res = await api.get(`/bookings/${booking._id}/confirmation.${ext}`, {
        responseType: 'blob'
      });
      const url = URL.createObjectURL(res.data);
      const link = document.createElement('a');
      link.href = url;
      link.download = `${booking.code}_confirmation.${ext}`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err.message);
    }
  };

  if (isLoading) return <Loader label="Loading your bookings..." />;

  const bookings = data?.data || [];
  const contact = settings?.contact || {};

  return (
    <div className="max-w-5xl mx-auto px-4 py-8 space-y-6">
      <h1 className="text-2xl font-bold text-slate-900">My Bookings</h1>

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

      {payingBooking && (
        <div className="space-y-2">
          <div className="flex justify-between items-center">
            <span className="text-sm font-semibold text-slate-700">
              Submit / Correct UTR for Booking {payingBooking.code}
            </span>
            <button
              type="button"
              onClick={() => setPayingBooking(null)}
              className="text-xs text-slate-500 hover:underline"
            >
              Close
            </button>
          </div>
          <UpiPaymentCard
            amount={payingBooking.totalAmount}
            referenceCode={payingBooking.code}
            onSubmitUtr={(utr) => submitUtrMutation.mutate({ id: payingBooking._id, utr })}
            submitting={submitUtrMutation.isPending}
            serverError={error}
          />
        </div>
      )}

      {bookings.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-slate-500">
          You have not created any room bookings yet.
        </div>
      ) : (
        <div className="space-y-4">
          {bookings.map((b) => {
            const canSubmitUtr =
              b.status === 'PENDING' && (!b.roomPayment || b.roomPayment.status === 'REJECTED');

            return (
              <div
                key={b._id}
                className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 flex flex-col sm:flex-row gap-4"
              >
                <img
                  src={optimizeImageUrl(b.property?.images?.[0]?.url, 320) || 'https://placehold.co/160x110?text=Room'}
                  alt=""
                  loading="lazy"
                  decoding="async"
                  className="w-full sm:w-40 h-28 rounded-xl object-contain bg-slate-100 shrink-0"
                />
                <div className="flex-1 space-y-2">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <span className="text-xs font-mono text-slate-500">{b.code}</span>
                      <h2 className="font-bold text-slate-900">{b.property?.name}</h2>
                      <p className="text-xs text-slate-500">
                        {b.property?.locality?.name} • {b.checkIn} ({b.checkInTime}) to {b.checkOut}{' '}
                        ({b.checkOutTime})
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2 text-xs font-semibold">
                      <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-700">
                        Booking: {b.status}
                      </span>
                      {b.roomPayment && (
                        <span className="px-2.5 py-1 rounded-full bg-brand-50 text-brand-700">
                          Pay: {b.roomPayment.status}
                        </span>
                      )}
                    </div>
                  </div>

                  <p className="text-xs text-slate-600">
                    {b.days} day(s) × ₹{b.pricePerDay}/day = <strong>₹{b.totalAmount}</strong>
                    {b.roomPayment?.utr ? ` • UTR: ${b.roomPayment.utr}` : ''}
                  </p>

                  {b.roomPayment?.status === 'REFUND_REQUIRED' && (
                    <div className="rounded-lg bg-rose-50 border border-rose-200 px-3 py-2 text-xs text-rose-800">
                      <strong>Refund Required:</strong> The property was already booked for overlapping
                      dates. Our admin team will process your refund of ₹{b.totalAmount}.
                    </div>
                  )}

                  {b.roomPayment?.rejectionReason && (
                    <p className="text-xs text-red-600">
                      Payment Rejected: {b.roomPayment.rejectionReason}
                    </p>
                  )}

                  <div className="flex flex-wrap gap-2 pt-2">
                    {canSubmitUtr && (
                      <button
                        type="button"
                        onClick={() => {
                          setError('');
                          setPayingBooking(b);
                        }}
                        className="px-3 py-1.5 rounded-lg bg-brand-600 text-white text-xs font-semibold hover:bg-brand-700"
                      >
                        {b.roomPayment?.status === 'REJECTED'
                          ? 'Resubmit Corrected UTR'
                          : 'Pay via UPI / Submit UTR'}
                      </button>
                    )}

                    {b.status === 'BOOKED' && (
                      <>
                        <button
                          type="button"
                          onClick={() => downloadConfirmation(b, 'pdf')}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 text-white text-xs font-semibold hover:bg-emerald-700"
                        >
                          <Download className="w-3.5 h-3.5" />
                          Confirmation PDF
                        </button>
                        <button
                          type="button"
                          onClick={() => downloadConfirmation(b, 'txt')}
                          className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-emerald-200 text-emerald-700 text-xs font-semibold hover:bg-emerald-50"
                        >
                          <FileText className="w-3.5 h-3.5" />
                          Confirmation TXT
                        </button>
                      </>
                    )}

                    {['PENDING', 'BOOKED'].includes(b.status) && (
                      <button
                        type="button"
                        onClick={() => {
                          const reason = window.prompt('Reason for cancellation:');
                          if (reason && reason.trim().length >= 3) {
                            cancelMutation.mutate({ id: b._id, reason: reason.trim() });
                          }
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-red-200 text-red-600 text-xs font-semibold hover:bg-red-50"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        Cancel Request
                      </button>
                    )}

                    {b.roomPayment && ['CANCELLED', 'CANCEL_REQUESTED', 'REJECTED'].includes(b.status) && (
                      <button
                        type="button"
                        onClick={() => {
                          const notes = window.prompt('Refund request note:', 'Requesting refund');
                          if (notes && notes.trim().length >= 3) {
                            refundMutation.mutate({ id: b._id, notes: notes.trim() });
                          }
                        }}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-amber-300 text-amber-800 text-xs font-semibold hover:bg-amber-50"
                      >
                        <RotateCcw className="w-3.5 h-3.5" />
                        Refund Request
                      </button>
                    )}

                    {contact.whatsapp && (
                      <a
                        href={`https://wa.me/${String(contact.whatsapp).replace(/\D/g, '')}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-emerald-200 text-emerald-700 text-xs font-semibold"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        WhatsApp Admin
                      </a>
                    )}
                    {contact.phone && (
                      <a
                        href={`tel:${contact.phone}`}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 text-slate-700 text-xs font-semibold"
                      >
                        <Phone className="w-3.5 h-3.5" />
                        Call Admin
                      </a>
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
