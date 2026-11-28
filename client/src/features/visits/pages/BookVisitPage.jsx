import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { AlertCircle, Clock, ShieldCheck } from 'lucide-react';
import { api } from '../../../services/api.js';
import { useAuth } from '../../../context/AuthContext.jsx';
import { usePublicProperty } from '../../../queries/useProperties.js';
import { UpiPaymentCard } from '../../payments/components/UpiPaymentCard.jsx';
import { Loader } from '../../../components/common/Loader.jsx';

const getTodayStr = () => new Date().toISOString().slice(0, 10);

export default function BookVisitPage() {
  const { propertyId } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { data: property, isLoading: loadingProp } = usePublicProperty(propertyId);

  const [date, setDate] = useState(getTodayStr);
  const [selectedSlot, setSelectedSlot] = useState(null);
  const [selectedPackageId, setSelectedPackageId] = useState('');
  const [useExistingPaymentId, setUseExistingPaymentId] = useState('');
  const [customer, setCustomer] = useState({
    name: user?.name || '',
    mobile: user?.mobile || '',
    profession: 'Student',
    peopleCount: 1,
    finalBookingAround: ''
  });

  const [heldResult, setHeldResult] = useState(null);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const { data: packagesPayload } = useQuery({
    queryKey: ['visit-packages', 'public'],
    queryFn: async () => (await api.get('/visit-packages')).data
  });

  const { data: activeCredits = [] } = useQuery({
    queryKey: ['visits', 'my-packages'],
    queryFn: async () => (await api.get('/visits/my-packages')).data.data
  });

  const { data: slots = [], refetch: refetchSlots } = useQuery({
    queryKey: ['visits', 'slots', propertyId, date],
    enabled: Boolean(propertyId && date),
    queryFn: async () =>
      (await api.get('/visits/slots', { params: { propertyId, date } })).data.data
  });

  const packages = packagesPayload?.data || [];
  const repeatPolicy = packagesPayload?.meta?.repeatVisitPolicy;

  useEffect(() => {
    if (!selectedPackageId && packages.length > 0) {
      setSelectedPackageId(packages[0]._id);
    }
  }, [packages, selectedPackageId]);

  useEffect(() => {
    if (!heldResult?.visit?.heldUntil) return undefined;
    const updateTimer = () => {
      const diff = Math.max(
        0,
        Math.floor((new Date(heldResult.visit.heldUntil).getTime() - Date.now()) / 1000)
      );
      setSecondsLeft(diff);
    };
    updateTimer();
    const timer = setInterval(updateTimer, 1000);
    return () => clearInterval(timer);
  }, [heldResult]);

  if (loadingProp) return <Loader label="Loading visit scheduler..." />;
  if (!property) return <div className="p-8 text-center">Property not found.</div>;

  const handleHoldSlot = async (e) => {
    e.preventDefault();
    setError('');
    if (!selectedSlot) {
      setError('Please select an available 1-hour visit slot.');
      return;
    }

    setSubmitting(true);
    try {
      const payload = {
        propertyId,
        date,
        slot: selectedSlot,
        customer: {
          ...customer,
          peopleCount: Number(customer.peopleCount)
        },
        ...(useExistingPaymentId
          ? { existingVisitPaymentId: useExistingPaymentId }
          : { packageId: selectedPackageId })
      };

      const res = await api.post('/visits/hold', payload);
      if (res.data.data.usingExistingCredit) {
        navigate('/my-visits');
        return;
      }
      setHeldResult(res.data.data);
      refetchSlots();
    } catch (err) {
      setError(err.message);
      refetchSlots();
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitUtr = async (utr) => {
    setError('');
    setSubmitting(true);
    try {
      await api.post(`/visits/${heldResult.visit._id}/payment`, { utr });
      navigate('/my-visits');
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const formatTimer = (secs) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  return (
    <div className="max-w-4xl mx-auto px-4 py-8 space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Schedule Property Visit</h1>
        <p className="text-sm text-slate-600 mt-1">
          {property.name} — {property.locality?.name}
        </p>
      </div>

      {repeatPolicy?.enabled && (
        <div className="rounded-xl bg-blue-50 border border-blue-200 p-4 text-xs sm:text-sm text-blue-900 flex gap-2.5">
          <ShieldCheck className="w-5 h-5 text-blue-600 shrink-0" />
          <div>
            <strong>Repeat Visit Policy ({repeatPolicy.windowDays} days):</strong>{' '}
            {repeatPolicy.description}
          </div>
        </div>
      )}

      {error && (
        <div className="rounded-xl bg-red-50 border border-red-200 p-3.5 text-sm text-red-700 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {!heldResult ? (
        <form onSubmit={handleHoldSlot} className="space-y-6">
          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
            <h2 className="font-semibold text-slate-900">1. Choose Date &amp; 1-Hour Time Slot</h2>
            <div className="max-w-xs">
              <label className="block text-xs font-semibold text-slate-600 mb-1">Visit Date</label>
              <input
                type="date"
                min={getTodayStr()}
                value={date}
                onChange={(e) => {
                  setDate(e.target.value);
                  setSelectedSlot(null);
                }}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
              {slots.map((s) => {
                const disabled = s.status !== 'available';
                const active = selectedSlot === s.slot;
                return (
                  <button
                    key={s.slot}
                    type="button"
                    disabled={disabled}
                    onClick={() => setSelectedSlot(s.slot)}
                    className={`p-3 rounded-xl border text-left text-xs sm:text-sm transition ${
                      disabled
                        ? 'bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed'
                        : active
                          ? 'bg-brand-600 text-white border-brand-600 font-semibold'
                          : 'bg-white text-slate-800 border-slate-300 hover:border-brand-500'
                    }`}
                  >
                    <div>{s.label}</div>
                    <div className="text-[11px] opacity-80 mt-0.5 capitalize">{s.status}</div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
            <h2 className="font-semibold text-slate-900">2. Select Visit Package</h2>

            {activeCredits.length > 0 && (
              <div className="space-y-2">
                <p className="text-xs font-semibold text-emerald-700">
                  Use Remaining Visits from Your Paid Package:
                </p>
                {activeCredits.map((c) => (
                  <label
                    key={c._id}
                    className="flex items-center justify-between p-3 rounded-xl border border-emerald-200 bg-emerald-50/60 cursor-pointer text-sm"
                  >
                    <div className="flex items-center gap-2">
                      <input
                        type="radio"
                        name="pkgChoice"
                        checked={useExistingPaymentId === c._id}
                        onChange={() => setUseExistingPaymentId(c._id)}
                      />
                      <span className="font-semibold">{c.packageName}</span>
                    </div>
                    <span className="text-xs font-semibold text-emerald-700">
                      {c.visitCount - c.visitsUsed} of {c.visitCount} remaining
                    </span>
                  </label>
                ))}
              </div>
            )}

            <div className="grid sm:grid-cols-2 gap-3">
              {packages.map((pkg) => {
                const selected = !useExistingPaymentId && selectedPackageId === pkg._id;
                return (
                  <label
                    key={pkg._id}
                    className={`p-4 rounded-xl border cursor-pointer transition ${
                      selected
                        ? 'border-brand-600 bg-brand-50/50'
                        : 'border-slate-200 hover:border-slate-300'
                    }`}
                  >
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <input
                          type="radio"
                          name="pkgChoice"
                          checked={selected}
                          onChange={() => {
                            setUseExistingPaymentId('');
                            setSelectedPackageId(pkg._id);
                          }}
                        />
                        <span className="font-bold text-slate-900 text-sm">{pkg.name}</span>
                      </div>
                      <div className="text-right">
                        <span className="font-bold text-brand-700">
                          ₹{pkg.onlinePricing.finalAmount}
                        </span>
                        {pkg.onlinePricing.discount > 0 && (
                          <span className="ml-1.5 text-xs line-through text-slate-400">
                            ₹{pkg.price}
                          </span>
                        )}
                      </div>
                    </div>
                    <p className="text-xs text-slate-500 mt-1">{pkg.description}</p>
                  </label>
                );
              })}
            </div>
          </div>

          <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
            <h2 className="font-semibold text-slate-900">3. Visitor Details</h2>
            <div className="grid sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Customer Name *
                </label>
                <input
                  required
                  value={customer.name}
                  onChange={(e) => setCustomer((c) => ({ ...c, name: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Mobile Number *
                </label>
                <input
                  required
                  value={customer.mobile}
                  onChange={(e) => setCustomer((c) => ({ ...c, mobile: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Profession *
                </label>
                <input
                  required
                  value={customer.profession}
                  onChange={(e) => setCustomer((c) => ({ ...c, profession: e.target.value }))}
                  placeholder="Student / Job / Business"
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Number of People *
                </label>
                <input
                  type="number"
                  min="1"
                  max="20"
                  required
                  value={customer.peopleCount}
                  onChange={(e) => setCustomer((c) => ({ ...c, peopleCount: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Final Booking Date Around (Optional)
                </label>
                <input
                  type="date"
                  min={getTodayStr()}
                  value={customer.finalBookingAround}
                  onChange={(e) =>
                    setCustomer((c) => ({ ...c, finalBookingAround: e.target.value }))
                  }
                  className="w-full sm:w-64 px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={submitting}
              className="w-full py-3 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-semibold text-sm disabled:opacity-60"
            >
              {submitting
                ? 'Reserving Slot...'
                : useExistingPaymentId
                  ? 'Confirm Visit Using Package Credit'
                  : 'Hold Slot for 15 Minutes & Proceed to UPI Payment'}
            </button>
          </div>
        </form>
      ) : (
        <div className="space-y-4">
          <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-amber-900 text-sm font-semibold">
              <Clock className="w-5 h-5 text-amber-600" />
              <span>
                Slot held for {heldResult.visit.date} ({heldResult.visit.slotLabel})
              </span>
            </div>
            <span className="px-3 py-1 rounded-full bg-amber-600 text-white font-mono text-sm font-bold">
              {secondsLeft > 0 ? `Expires in ${formatTimer(secondsLeft)}` : 'Hold Expired'}
            </span>
          </div>

          <UpiPaymentCard
            amount={heldResult.visitPayment.finalAmount}
            referenceCode={heldResult.visit.code}
            onSubmitUtr={handleSubmitUtr}
            submitting={submitting}
            serverError={error}
          />
        </div>
      )}
    </div>
  );
}
