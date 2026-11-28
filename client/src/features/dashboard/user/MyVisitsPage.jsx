import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { MessageCircle, Phone, XCircle } from 'lucide-react';
import { api } from '../../../services/api.js';
import { usePublicSettings } from '../../../queries/useMasterData.js';
import { Loader } from '../../../components/common/Loader.jsx';
import { UpiPaymentCard } from '../../payments/components/UpiPaymentCard.jsx';

export default function MyVisitsPage() {
  const qc = useQueryClient();
  const { data: settings } = usePublicSettings();
  const [payingVisit, setPayingVisit] = useState(null);
  const [error, setError] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['visits', 'my'],
    queryFn: async () => (await api.get('/visits/my')).data
  });

  const cancelMutation = useMutation({
    mutationFn: (id) => api.post(`/visits/${id}/cancel`, { reason: 'Cancelled by customer' }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['visits', 'my'] })
  });

  const submitUtrMutation = useMutation({
    mutationFn: ({ id, utr }) => api.post(`/visits/${id}/payment`, { utr }),
    onSuccess: () => {
      setPayingVisit(null);
      setError('');
      qc.invalidateQueries({ queryKey: ['visits', 'my'] });
    },
    onError: (err) => setError(err.message)
  });

  if (isLoading) return <Loader label="Loading your visits..." />;

  const visits = data?.data || [];
  const contact = settings?.contact || {};

  return (
    <div className="max-w-5xl mx-auto px-4 py-8 space-y-6">
      <h1 className="text-2xl font-bold text-slate-900">My Visits</h1>

      {payingVisit && (
        <div className="space-y-2">
          <div className="flex justify-between items-center">
            <span className="text-sm font-semibold text-slate-700">
              Submit / Correct UTR for Visit {payingVisit.code}
            </span>
            <button
              type="button"
              onClick={() => setPayingVisit(null)}
              className="text-xs text-slate-500 hover:underline"
            >
              Close
            </button>
          </div>
          <UpiPaymentCard
            amount={payingVisit.visitPayment?.finalAmount || 0}
            referenceCode={payingVisit.code}
            onSubmitUtr={(utr) => submitUtrMutation.mutate({ id: payingVisit._id, utr })}
            submitting={submitUtrMutation.isPending}
            serverError={error}
          />
        </div>
      )}

      {visits.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-slate-500">
          You have not booked any property visits yet.
        </div>
      ) : (
        <div className="space-y-4">
          {visits.map((v) => {
            const canSubmitUtr =
              v.status === 'HELD' ||
              (v.status === 'PENDING' && v.visitPayment?.status === 'REJECTED');

            return (
              <div
                key={v._id}
                className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 flex flex-col sm:flex-row gap-4"
              >
                <img
                  src={v.property?.images?.[0]?.url || 'https://placehold.co/160x110?text=Room'}
                  alt=""
                  className="w-full sm:w-40 h-28 rounded-xl object-cover bg-slate-100 shrink-0"
                />
                <div className="flex-1 space-y-2">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <span className="text-xs font-mono text-slate-500">{v.code}</span>
                      <h2 className="font-bold text-slate-900">{v.property?.name}</h2>
                      <p className="text-xs text-slate-500">
                        {v.property?.locality?.name} • {v.date} ({v.slotLabel})
                      </p>
                    </div>
                    <div className="flex gap-2 text-xs font-semibold">
                      <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-700">
                        Visit: {v.status}
                      </span>
                      {v.visitPayment && (
                        <span className="px-2.5 py-1 rounded-full bg-brand-50 text-brand-700">
                          Pay: {v.visitPayment.status} (₹{v.visitPayment.finalAmount})
                        </span>
                      )}
                    </div>
                  </div>

                  <p className="text-xs text-slate-600">
                    Visitor: {v.customer?.name} ({v.customer?.mobile}) • People: {v.customer?.peopleCount}
                    {v.visitPayment?.packageName ? ` • Package: ${v.visitPayment.packageName}` : ''}
                    {v.visitPayment?.utr ? ` • UTR: ${v.visitPayment.utr}` : ''}
                  </p>

                  {v.visitPayment?.rejectionReason && (
                    <p className="text-xs text-red-600">
                      Payment Rejected: {v.visitPayment.rejectionReason}
                    </p>
                  )}

                  <div className="flex flex-wrap gap-2 pt-2">
                    {canSubmitUtr && (
                      <button
                        type="button"
                        onClick={() => {
                          setError('');
                          setPayingVisit(v);
                        }}
                        className="px-3 py-1.5 rounded-lg bg-brand-600 text-white text-xs font-semibold hover:bg-brand-700"
                      >
                        {v.visitPayment?.status === 'REJECTED' ? 'Resubmit Corrected UTR' : 'Complete UPI Payment'}
                      </button>
                    )}

                    {['HELD', 'PENDING', 'APPROVED'].includes(v.status) && (
                      <button
                        type="button"
                        onClick={() => cancelMutation.mutate(v._id)}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-red-200 text-red-600 text-xs font-semibold hover:bg-red-50"
                      >
                        <XCircle className="w-3.5 h-3.5" />
                        Cancel Visit
                      </button>
                    )}

                    {contact.whatsapp && (
                      <a
                        href={`https://wa.me/${String(contact.whatsapp).replace(/\D/g, '')}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-emerald-200 text-emerald-700 text-xs font-semibold hover:bg-emerald-50"
                      >
                        <MessageCircle className="w-3.5 h-3.5" />
                        WhatsApp Admin
                      </a>
                    )}
                    {contact.phone && (
                      <a
                        href={`tel:${contact.phone}`}
                        className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-slate-200 text-slate-700 text-xs font-semibold hover:bg-slate-50"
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
