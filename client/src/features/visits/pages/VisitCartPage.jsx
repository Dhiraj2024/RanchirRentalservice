import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  AlertCircle,
  ArrowRight,
  Clock,
  FileText,
  MapPin,
  ShoppingBag,
  Trash2
} from 'lucide-react';
import { api } from '../../../services/api.js';
import { useAuth } from '../../../context/AuthContext.jsx';
import { useVisitCart } from '../../../context/VisitCartContext.jsx';
import { optimizeImageUrl } from '../../../utils/imageUrl.js';
import { sanitizeMobileInput } from '../../../utils/mobileValidation.js';
import { usePublicSettings } from '../../../queries/useMasterData.js';
import { sanitizePolicyHtml } from '../../../utils/sanitizeHtml.js';
import {
  customerDetailsSchema,
  extractFieldErrors
} from '../../../validations/bookingVisit.schema.js';
import { UpiPaymentCard } from '../../payments/components/UpiPaymentCard.jsx';

const getTodayStr = () => new Date().toISOString().slice(0, 10);

export default function VisitCartPage() {
  const { items, removeFromCart, clearCart } = useVisitCart();
  const { user, isAuthenticated } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();

  const [date, setDate] = useState(getTodayStr);
  const [selectedSlot, setSelectedSlot] = useState(null);
  const [customer, setCustomer] = useState({
    name: user?.name || '',
    email: user?.email || '',
    mobile: user?.mobile || '',
    profession: '',
    peopleCount: 1,
    finalBookingAround: ''
  });
  const [fieldErrors, setFieldErrors] = useState({});
  const [heldResult, setHeldResult] = useState(null);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [error, setError] = useState('');
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (user) {
      setCustomer((prev) => ({
        ...prev,
        name: prev.name || user.name || '',
        email: prev.email || user.email || '',
        mobile: prev.mobile || user.mobile || ''
      }));
    }
  }, [user]);

  const propertyIds = items.map((p) => p._id);

  const { data: settings } = usePublicSettings();
  const repeatPolicyHtml = sanitizePolicyHtml(settings?.repeatVisitPolicy?.description || '');

  const { data: pricing } = useQuery({
    queryKey: ['visits', 'cart-pricing', items.length],
    enabled: items.length > 0,
    staleTime: 0,
    queryFn: async () =>
      (
        await api.get('/visits/cart-pricing', {
          params: { count: items.length, method: 'ONLINE_UPI' }
        })
      ).data.data
  });

  const { data: slots = [], refetch: refetchSlots } = useQuery({
    queryKey: ['visits', 'check-availability', propertyIds.join(','), date],
    enabled: items.length > 0 && Boolean(date),
    queryFn: async () =>
      (await api.post('/visits/check-availability', { propertyIds, date })).data.data
  });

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

  const formatTimer = (secs) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const handleProceedOrHold = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setError('');

    if (!isAuthenticated) {
      navigate('/auth', { state: { from: location } });
      return;
    }

    if (pricing && !pricing.allowed) {
      setError(pricing.message);
      return;
    }

    if (!selectedSlot) {
      setError('Please select an available hourly time slot between 9 AM and 6 PM.');
      return;
    }

    const parsedCustomer = customerDetailsSchema.safeParse(customer);
    if (!parsedCustomer.success) {
      setFieldErrors(extractFieldErrors(parsedCustomer.error));
      setError('Please fill in all required customer details correctly before proceeding to payment.');
      return;
    }
    setFieldErrors({});

    setSubmitting(true);
    try {
      const res = await api.post('/visits/cart/hold', {
        propertyIds,
        date,
        slot: selectedSlot,
        customer: {
          ...parsedCustomer.data,
          finalBookingAround: customer.finalBookingAround || ''
        }
      });
      setHeldResult(res.data.data);
      clearCart();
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

  if (heldResult) {
    return (
      <div className="max-w-4xl mx-auto px-4 py-8 space-y-5">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Complete Visit Cart Payment</h1>
          <p className="text-sm text-slate-600 mt-1">
            Visit ID: <span className="font-mono font-semibold">{heldResult.visit.code}</span> •{' '}
            {heldResult.visit.propertyCount} properties on {heldResult.visit.date} (
            {heldResult.visit.slotLabel})
          </p>
        </div>

        <div className="rounded-2xl bg-amber-50 border border-amber-200 p-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-amber-900 text-sm font-semibold">
            <Clock className="w-5 h-5 text-amber-600" />
            <span>
              All {heldResult.visit.propertyCount} properties are temporarily reserved for your visit.
            </span>
          </div>
          <span className="px-3 py-1 rounded-full bg-amber-600 text-white font-mono text-sm font-bold">
            {secondsLeft > 0 ? `Expires in ${formatTimer(secondsLeft)}` : 'Hold Expired'}
          </span>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2">
          <h2 className="text-sm font-bold text-slate-900">Properties Included in This Visit:</h2>
          <div className="grid sm:grid-cols-2 gap-2">
            {(heldResult.visit.properties || []).map((p) => (
              <div key={p._id} className="text-xs p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                <div className="font-semibold text-slate-900">{p.name}</div>
                <div className="text-slate-500">
                  {p.locality?.name} • {p.propertyType?.name}
                </div>
              </div>
            ))}
          </div>
        </div>

        <UpiPaymentCard
          amount={heldResult.visitPayment.finalAmount}
          referenceCode={heldResult.visit.code}
          onSubmitUtr={handleSubmitUtr}
          submitting={submitting}
          serverError={error}
        />
      </div>
    );
  }

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 flex items-center gap-2">
            <ShoppingBag className="w-6 h-6 text-brand-600" />
            Visit Cart
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Add multiple properties to visit in one shared date &amp; 1-hour slot with combined visit charges.
          </p>
        </div>
        <Link to="/properties" className="text-sm font-semibold text-brand-600 hover:underline">
          + Add More Properties
        </Link>
      </div>

      {repeatPolicyHtml && (
        <section
          aria-label="Repeat-Visit Policy"
          className="bg-amber-50/70 rounded-2xl border border-amber-200 p-5 space-y-2.5"
        >
          <div className="flex items-center gap-2 text-amber-900 font-bold text-sm">
            <FileText className="w-4 h-4 text-amber-700 shrink-0" />
            <span>Visit &amp; Repeat-Visit Policy</span>
          </div>
          <div
            className="rich-policy-content text-sm overflow-x-auto"
            dangerouslySetInnerHTML={{ __html: repeatPolicyHtml }}
          />
        </section>
      )}

      {items.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-3">
          <p className="text-slate-600">Your visit cart is currently empty.</p>
          <Link
            to="/properties"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-brand-600 text-white text-sm font-semibold hover:bg-brand-700"
          >
            Browse Properties <ArrowRight className="w-4 h-4" />
          </Link>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
          {/* Selected Properties List */}
          <div className="lg:col-span-2 space-y-4">
            <div className="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100">
              {items.map((p) => (
                <div key={p._id} className="p-4 flex items-center gap-4">
                  <img
                    src={optimizeImageUrl(p.images?.[0]?.url, 240) || 'https://placehold.co/120x90?text=Room'}
                    alt={p.name}
                    loading="lazy"
                    decoding="async"
                    className="w-24 h-20 rounded-xl object-contain bg-slate-100 shrink-0"
                  />
                  <div className="flex-1 min-w-0">
                    <Link
                      to={`/properties/${p._id}`}
                      className="font-bold text-slate-900 hover:text-brand-600 line-clamp-1"
                    >
                      {p.name}
                    </Link>
                    <p className="text-xs text-slate-500 flex items-center gap-1 mt-0.5">
                      <MapPin className="w-3.5 h-3.5 text-brand-600" />
                      <span>{p.locality?.name || 'Ranchi'}</span>
                      <span>•</span>
                      <span>{p.propertyType?.name}</span>
                    </p>
                    <p className="text-xs text-slate-500 mt-1">
                      Rental rate: ₹{Number(p.pricePerDay || 0).toLocaleString('en-IN')}/day (separate from visit fee)
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      removeFromCart(p._id);
                      setSelectedSlot(null);
                    }}
                    className="p-2 rounded-lg border border-red-200 text-red-600 hover:bg-red-50 shrink-0"
                    title="Remove from Visit Cart"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>

            {/* Date & Slot Picker */}
            <div className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
              <h2 className="font-bold text-slate-900">
                Select Shared Visit Date &amp; Time (9 AM – 6 PM)
              </h2>
              <div className="max-w-xs">
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Visit Date
                </label>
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

              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                {slots.map((s) => {
                  const active = selectedSlot === s.slot;
                  return (
                    <button
                      key={s.slot}
                      type="button"
                      disabled={!s.available}
                      onClick={() => setSelectedSlot(s.slot)}
                      className={`p-3 rounded-xl border text-left text-xs transition ${
                        !s.available
                          ? 'bg-rose-50/70 text-rose-800 border-rose-200 cursor-not-allowed'
                          : active
                            ? 'bg-brand-600 text-white border-brand-600 font-semibold'
                            : 'bg-white text-slate-800 border-slate-300 hover:border-brand-500'
                      }`}
                    >
                      <div className="font-semibold">{s.label}</div>
                      {s.available ? (
                        <div className="text-[11px] opacity-80 mt-0.5">Available for all</div>
                      ) : (
                        <div className="text-[11px] text-rose-700 mt-0.5">
                          Unavailable: {(s.conflicts || []).map((c) => c.propertyName).join(', ')}
                        </div>
                      )}
                    </button>
                  );
                })}
              </div>
            </div>
          </div>

          {/* Checkout Summary & Customer Details */}
          <aside className="space-y-4">
            <form
              onSubmit={handleProceedOrHold}
              className="bg-white rounded-2xl border border-slate-200 p-5 space-y-4 sticky top-20"
            >
              <h2 className="font-bold text-slate-900 text-lg">Visit Summary</h2>

              <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-2 text-sm">
                <div className="flex justify-between">
                  <span className="text-slate-600">Selected Properties</span>
                  <span className="font-bold text-slate-900">{items.length}</span>
                </div>
                {pricing?.allowed ? (
                  <>
                    <div className="flex justify-between">
                      <span className="text-slate-600">Visit Tier</span>
                      <span className="font-medium text-slate-800">{pricing.packageName}</span>
                    </div>
                    <div className="flex justify-between">
                      <span className="text-slate-600">Base Visit Price</span>
                      <span className="font-medium text-slate-800">₹{pricing.totalAmount}</span>
                    </div>
                    {pricing.discount > 0 && (
                      <div className="flex justify-between text-emerald-700 font-medium">
                        <span>Online UPI Discount</span>
                        <span>-₹{pricing.discount}</span>
                      </div>
                    )}
                    <div className="flex justify-between pt-2 border-t border-slate-200 text-base font-extrabold text-brand-700">
                      <span>Total Visit Charges</span>
                      <span>₹{pricing.finalAmount}</span>
                    </div>
                  </>
                ) : (
                  pricing && (
                    <div className="text-xs text-rose-700 bg-rose-50 border border-rose-200 p-2.5 rounded-lg">
                      {pricing.message}
                    </div>
                  )
                )}
              </div>

              {items.length > 3 && pricing?.allowed && pricing?.cartPolicy?.overThreeMessage && (
                <p className="text-xs text-amber-800 bg-amber-50 border border-amber-200 p-2.5 rounded-lg">
                  {pricing.cartPolicy.overThreeMessage}
                </p>
              )}

              {error && (
                <div className="rounded-xl bg-red-50 border border-red-200 p-3 text-xs text-red-700 flex items-start gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{error}</span>
                </div>
              )}

              {isAuthenticated ? (
                <div className="space-y-3 pt-1">
                  <h3 className="text-xs font-bold uppercase text-slate-500">Customer Details</h3>
                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Username / Full Name *
                    </label>
                    <input
                      type="text"
                      placeholder="Full Name *"
                      value={customer.name}
                      onChange={(e) => {
                        setCustomer((c) => ({ ...c, name: e.target.value }));
                        setFieldErrors((f) => ({ ...f, name: undefined }));
                      }}
                      className={`w-full px-3 py-2 rounded-lg border text-sm ${
                        fieldErrors.name ? 'border-red-400' : 'border-slate-300'
                      }`}
                    />
                    {fieldErrors.name && (
                      <p className="text-xs text-red-600 mt-1">{fieldErrors.name}</p>
                    )}
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Mobile Number (10 digits) *
                    </label>
                    <input
                      type="tel"
                      inputMode="numeric"
                      maxLength={10}
                      placeholder="10-digit Indian mobile number *"
                      value={customer.mobile}
                      onChange={(e) => {
                        setCustomer((c) => ({
                          ...c,
                          mobile: sanitizeMobileInput(e.target.value)
                        }));
                        setFieldErrors((f) => ({ ...f, mobile: undefined }));
                      }}
                      className={`w-full px-3 py-2 rounded-lg border text-sm ${
                        fieldErrors.mobile ? 'border-red-400' : 'border-slate-300'
                      }`}
                    />
                    {fieldErrors.mobile && (
                      <p className="text-xs text-red-600 mt-1">{fieldErrors.mobile}</p>
                    )}
                  </div>

                  <div>
                    <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                      Email Address *
                    </label>
                    <input
                      type="email"
                      placeholder="Email *"
                      value={customer.email}
                      onChange={(e) => {
                        setCustomer((c) => ({ ...c, email: e.target.value }));
                        setFieldErrors((f) => ({ ...f, email: undefined }));
                      }}
                      className={`w-full px-3 py-2 rounded-lg border text-sm ${
                        fieldErrors.email ? 'border-red-400' : 'border-slate-300'
                      }`}
                    />
                    {fieldErrors.email && (
                      <p className="text-xs text-red-600 mt-1">{fieldErrors.email}</p>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-2">
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        Profession *
                      </label>
                      <input
                        type="text"
                        placeholder="e.g. Student, Job *"
                        value={customer.profession}
                        onChange={(e) => {
                          setCustomer((c) => ({ ...c, profession: e.target.value }));
                          setFieldErrors((f) => ({ ...f, profession: undefined }));
                        }}
                        className={`w-full px-3 py-2 rounded-lg border text-sm ${
                          fieldErrors.profession ? 'border-red-400' : 'border-slate-300'
                        }`}
                      />
                      {fieldErrors.profession && (
                        <p className="text-xs text-red-600 mt-1">{fieldErrors.profession}</p>
                      )}
                    </div>
                    <div>
                      <label className="block text-[11px] font-semibold text-slate-600 mb-1">
                        People Count *
                      </label>
                      <select
                        value={customer.peopleCount}
                        onChange={(e) => {
                          setCustomer((c) => ({ ...c, peopleCount: Number(e.target.value) }));
                          setFieldErrors((f) => ({ ...f, peopleCount: undefined }));
                        }}
                        className={`w-full px-3 py-2 rounded-lg border text-sm bg-white ${
                          fieldErrors.peopleCount ? 'border-red-400' : 'border-slate-300'
                        }`}
                      >
                        {Array.from({ length: 20 }, (_, i) => i + 1).map((n) => (
                          <option key={n} value={n}>
                            {n} {n === 1 ? 'Person' : 'People'}
                          </option>
                        ))}
                      </select>
                      {fieldErrors.peopleCount && (
                        <p className="text-xs text-red-600 mt-1">{fieldErrors.peopleCount}</p>
                      )}
                    </div>
                  </div>
                  <button
                    type="submit"
                    disabled={submitting || (pricing && !pricing.allowed)}
                    className="w-full py-3 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-semibold text-sm disabled:opacity-50"
                  >
                    {submitting
                      ? 'Reserving Slots...'
                      : `Hold Slot & Pay ₹${pricing?.finalAmount ?? ''}`}
                  </button>
                </div>
              ) : (
                <button
                  type="submit"
                  className="w-full py-3 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-semibold text-sm"
                >
                  Login to Checkout Visit Cart
                </button>
              )}
            </form>
          </aside>
        </div>
      )}
    </div>
  );
}
