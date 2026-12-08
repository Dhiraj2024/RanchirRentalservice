import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Calendar, Lock, MapPin, MessageCircle, Phone, ShoppingBag, XCircle } from 'lucide-react';
import { api } from '../../../services/api.js';
import { usePublicSettings } from '../../../queries/useMasterData.js';
import { Loader } from '../../../components/common/Loader.jsx';
import { optimizeImageUrl } from '../../../utils/imageUrl.js';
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
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-bold text-slate-900">My Visits</h1>
        <Link
          to="/visit-cart"
          className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-brand-200 bg-brand-50 text-brand-700 text-xs font-semibold hover:bg-brand-100"
        >
          <ShoppingBag className="w-3.5 h-3.5" />
          New Visit Cart Checkout
        </Link>
      </div>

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
        <div className="space-y-5">
          {visits.map((v) => {
            const canSubmitUtr =
              v.status === 'HELD' ||
              (v.status === 'PENDING' && v.visitPayment?.status === 'REJECTED');
            const allProps = v.properties?.length
              ? v.properties
              : [v.property, ...(v.additionalProperties || [])].filter(Boolean);
            const propCount = v.propertyCount || allProps.length || 1;
            const totalCharges =
              v.totalCharges ?? v.visitPayment?.finalAmount ?? v.offlinePayment?.amount ?? 0;
            const coverImage =
              allProps[0]?.images?.[0]?.url || 'https://placehold.co/160x110?text=Room';
            const canCancel = ['HELD', 'PENDING'].includes(v.status);
            const isVisitLocked =
              v.isLocked ||
              v.visitSource === 'OFFLINE' ||
              v.status !== 'HELD' ||
              v.visitPayment?.status === 'SUCCESS' ||
              Boolean(v.visitPayment?.utr);

            return (
              <div
                key={v._id}
                className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-4"
              >
                <div className="flex flex-col sm:flex-row gap-4">
                  <img
                    src={optimizeImageUrl(coverImage, 320)}
                    alt={allProps[0]?.name || ''}
                    loading="lazy"
                    decoding="async"
                    className="w-full sm:w-40 h-28 rounded-xl object-contain bg-slate-100 shrink-0"
                  />
                  <div className="flex-1 space-y-2.5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-mono text-slate-500">{v.code}</span>
                          <span className="px-2 py-0.5 rounded-full bg-slate-100 text-slate-700 text-[11px] font-semibold">
                            {propCount} {propCount === 1 ? 'Property' : 'Properties'}
                          </span>
                          {isVisitLocked && (
                            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[11px] font-semibold">
                              <Lock className="w-3 h-3" />
                              Locked
                            </span>
                          )}
                        </div>
                        <h2 className="font-bold text-slate-900 mt-0.5">
                          {allProps.map((p) => p.name).join(', ')}
                        </h2>
                        <p className="text-xs text-slate-500 inline-flex items-center gap-1 mt-0.5">
                          <Calendar className="w-3.5 h-3.5 text-brand-600" />
                          {v.date} ({v.slotLabel})
                        </p>
                      </div>
                      <div className="flex flex-wrap gap-2 text-xs font-semibold">
                        <span className="px-2.5 py-1 rounded-full bg-slate-100 text-slate-700">
                          Visit: {v.status}
                        </span>
                        {v.visitPayment && (
                          <span className="px-2.5 py-1 rounded-full bg-brand-50 text-brand-700">
                            Pay: {v.visitPayment.status} (₹{totalCharges})
                          </span>
                        )}
                        {!v.visitPayment && totalCharges > 0 && (
                          <span className="px-2.5 py-1 rounded-full bg-emerald-50 text-emerald-700">
                            Charges: ₹{totalCharges}
                          </span>
                        )}
                      </div>
                    </div>

                    <p className="text-xs text-slate-600">
                      Visitor: {v.customer?.name} ({v.customer?.mobile}) • People:{' '}
                      {v.customer?.peopleCount} • Total Charges: ₹{totalCharges}
                      {v.visitPayment?.packageName ? ` • ${v.visitPayment.packageName}` : ''}
                      {v.visitPayment?.utr ? ` • UTR: ${v.visitPayment.utr}` : ''}
                    </p>

                    {v.visitPayment?.rejectionReason && (
                      <p className="text-xs text-red-600">
                        Payment Rejected: {v.visitPayment.rejectionReason}
                      </p>
                    )}

                    {isVisitLocked && (
                      <p className="text-xs text-slate-500">
                        Selected properties are locked for this visit. To visit more properties, start
                        a new Visit Cart checkout.
                      </p>
                    )}

                    <div className="flex flex-wrap gap-2 pt-1">
                      {canSubmitUtr && (
                        <button
                          type="button"
                          onClick={() => {
                            setError('');
                            setPayingVisit(v);
                          }}
                          className="px-3 py-1.5 rounded-lg bg-brand-600 text-white text-xs font-semibold hover:bg-brand-700"
                        >
                          {v.visitPayment?.status === 'REJECTED'
                            ? 'Resubmit Corrected UTR'
                            : 'Complete UPI Payment'}
                        </button>
                      )}

                      {canCancel && (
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

                {/* Selected Properties */}
                {allProps.length > 0 && (
                  <div className="grid sm:grid-cols-2 gap-2.5 pt-2 border-t border-slate-100">
                    {allProps.map((p) => (
                      <Link
                        key={p._id}
                        to={`/properties/${p._id}`}
                        className="flex items-center gap-3 rounded-xl border border-slate-200 p-2.5 bg-slate-50/70 hover:bg-slate-100/70 transition"
                      >
                        <img
                          src={optimizeImageUrl(p.images?.[0]?.url, 160) || 'https://placehold.co/80x60?text=Room'}
                          alt={p.name}
                          loading="lazy"
                          decoding="async"
                          className="w-14 h-12 rounded-lg object-contain bg-slate-200 shrink-0"
                        />
                        <div className="min-w-0">
                          <p className="text-sm font-bold text-slate-900 truncate">{p.name}</p>
                          <p className="text-xs text-slate-500 flex items-center gap-1 truncate">
                            <MapPin className="w-3.5 h-3.5 shrink-0 text-brand-600" />
                            {p.locality?.name || 'Ranchi'}
                            {p.pricePerDay ? ` • ₹${p.pricePerDay}/day` : ''}
                          </p>
                        </div>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
