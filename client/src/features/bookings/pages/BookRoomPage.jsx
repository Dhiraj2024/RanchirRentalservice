import { useEffect, useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { AlertCircle, Calendar, Clock, UserCheck } from 'lucide-react';
import { api } from '../../../services/api.js';
import { useAuth } from '../../../context/AuthContext.jsx';
import { usePropertyAvailability, usePublicProperty } from '../../../queries/useProperties.js';
import {
  customerDetailsSchema,
  extractFieldErrors
} from '../../../validations/bookingVisit.schema.js';
import { UpiPaymentCard } from '../../payments/components/UpiPaymentCard.jsx';
import { Loader } from '../../../components/common/Loader.jsx';
import { sanitizeMobileInput } from '../../../utils/mobileValidation.js';

const getTodayStr = () => new Date().toISOString().slice(0, 10);

export default function BookRoomPage() {
  const { propertyId } = useParams();
  const navigate = useNavigate();
  const { user } = useAuth();
  const { data: property, isLoading } = usePublicProperty(propertyId);
  const { data: availability } = usePropertyAvailability(propertyId);

  const [checkIn, setCheckIn] = useState(getTodayStr);
  const [checkOut, setCheckOut] = useState(getTodayStr);
  const [customer, setCustomer] = useState({
    name: user?.name || '',
    mobile: user?.mobile || '',
    email: user?.email || '',
    profession: '',
    peopleCount: 1
  });
  const [fieldErrors, setFieldErrors] = useState({});
  const [quote, setQuote] = useState(null);
  const [booking, setBooking] = useState(null);
  const [error, setError] = useState('');
  const [loadingQuote, setLoadingQuote] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  useEffect(() => {
    if (user) {
      setCustomer((prev) => ({
        ...prev,
        name: prev.name || user.name || '',
        mobile: prev.mobile || user.mobile || '',
        email: prev.email || user.email || ''
      }));
    }
  }, [user]);

  if (isLoading) return <Loader label="Loading room booking..." />;
  if (!property) return <div className="p-8 text-center">Property not found.</div>;

  const updateCustomerField = (key, value) => {
    setCustomer((prev) => ({ ...prev, [key]: value }));
    setFieldErrors((prev) => ({ ...prev, [key]: undefined }));
    setError('');
  };

  const handleCalculateQuote = async (e) => {
    e.preventDefault();
    setError('');
    const today = getTodayStr();
    if (!checkIn || checkIn < today) {
      setError('Check-in date must be today or a future date.');
      return;
    }
    if (!checkOut || checkOut < checkIn) {
      setError('Check-out date cannot be before check-in date.');
      return;
    }

    setLoadingQuote(true);
    try {
      const res = await api.post('/bookings/quote', { propertyId, checkIn, checkOut });
      setQuote(res.data.data);
    } catch (err) {
      setQuote(null);
      setError(err.message);
    } finally {
      setLoadingQuote(false);
    }
  };

  const handleCreateBooking = async (e) => {
    e.preventDefault();
    if (submitting) return;
    setError('');

    const parsed = customerDetailsSchema.safeParse(customer);
    if (!parsed.success) {
      setFieldErrors(extractFieldErrors(parsed.error));
      setError('Please complete all required customer details correctly before proceeding to payment.');
      return;
    }

    setFieldErrors({});
    setSubmitting(true);
    try {
      const res = await api.post('/bookings', {
        propertyId,
        checkIn,
        checkOut,
        customer: parsed.data
      });
      setBooking(res.data.data.booking);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitUtr = async (utr) => {
    if (submitting) return;
    setError('');
    setSubmitting(true);
    try {
      await api.post(`/bookings/${booking._id}/payment`, { utr });
      navigate('/my-bookings');
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="max-w-4xl mx-auto px-4 py-8 space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Book Room</h1>
        <p className="text-sm text-slate-600 mt-1">
          {property.name} — {property.locality?.name} (₹{property.pricePerDay}/day)
        </p>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 p-5 flex flex-wrap gap-6 text-sm">
        <div className="flex items-center gap-2">
          <Clock className="w-4 h-4 text-brand-600" />
          <span>
            <strong>Check-in Time:</strong> {property.checkInTime}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <Clock className="w-4 h-4 text-brand-600" />
          <span>
            <strong>Check-out Time:</strong> {property.checkOutTime}
          </span>
        </div>
        <div className="flex items-center gap-2">
          <Calendar className="w-4 h-4 text-brand-600" />
          <span>
            <strong>Daily Rate:</strong> ₹{property.pricePerDay} / day
          </span>
        </div>
      </div>

      {availability &&
        ((availability.blockedRanges || []).length > 0 ||
          (availability.confirmedRanges || []).length > 0) && (
          <div className="rounded-xl bg-amber-50 border border-amber-200 p-4 text-xs text-amber-900">
            <strong>Unavailable / Confirmed Booked Dates:</strong>{' '}
            {[...(availability.blockedRanges || []), ...(availability.confirmedRanges || [])]
              .map((r) => `${r.from} to ${r.to}`)
              .join(' | ')}
          </div>
        )}

      {error && (
        <div className="rounded-xl bg-red-50 border border-red-200 p-3.5 text-sm text-red-700 flex items-center gap-2">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {!booking ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-6">
          <form onSubmit={handleCalculateQuote} className="grid sm:grid-cols-3 gap-4 items-end">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Check-in Date *
              </label>
              <input
                type="date"
                min={getTodayStr()}
                required
                value={checkIn}
                onChange={(e) => {
                  const val = e.target.value;
                  setCheckIn(val);
                  if (checkOut < val) setCheckOut(val);
                  setQuote(null);
                }}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Check-out Date *
              </label>
              <input
                type="date"
                min={checkIn}
                required
                value={checkOut}
                onChange={(e) => {
                  setCheckOut(e.target.value);
                  setQuote(null);
                }}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
            <button
              type="submit"
              disabled={loadingQuote}
              className="py-2.5 px-4 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 disabled:opacity-50"
            >
              {loadingQuote ? 'Checking...' : 'Check Availability & Price'}
            </button>
          </form>

          {quote && (
            <form onSubmit={handleCreateBooking} noValidate className="space-y-5">
              <div className="rounded-2xl bg-brand-50/60 border border-brand-200 p-5 space-y-3">
                <h2 className="font-bold text-slate-900">Booking Price Breakdown</h2>
                <div className="grid sm:grid-cols-2 gap-2 text-sm">
                  <div>Daily Price: ₹{quote.pricePerDay}</div>
                  <div>Booking Duration: {quote.days} day(s)</div>
                  <div>
                    Check-in: {quote.checkIn} ({quote.checkInTime})
                  </div>
                  <div>
                    Check-out: {quote.checkOut} ({quote.checkOutTime})
                  </div>
                </div>
                <div className="pt-2 border-t border-brand-200 flex items-center justify-between">
                  <span className="font-semibold text-slate-800">Total Amount</span>
                  <span className="text-2xl font-extrabold text-brand-700">
                    ₹{Number(quote.totalAmount).toLocaleString('en-IN')}
                  </span>
                </div>
              </div>

              <div className="rounded-2xl border border-slate-200 p-5 space-y-4">
                <div className="flex items-center gap-2">
                  <UserCheck className="w-5 h-5 text-brand-600" />
                  <div>
                    <h2 className="font-bold text-slate-900 text-base">Customer Booking Details</h2>
                    <p className="text-xs text-slate-500">
                      Profile details are pre-filled and editable. Complete all fields before payment.
                    </p>
                  </div>
                </div>

                <div className="grid sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Username / Full Name *
                    </label>
                    <input
                      type="text"
                      value={customer.name}
                      onChange={(e) => updateCustomerField('name', e.target.value)}
                      placeholder="Enter your full name"
                      className={`w-full px-3 py-2 rounded-lg border text-sm ${
                        fieldErrors.name ? 'border-red-400' : 'border-slate-300'
                      }`}
                    />
                    {fieldErrors.name && (
                      <p className="text-xs text-red-600 mt-1">{fieldErrors.name}</p>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Mobile Number (10 digits) *
                    </label>
                    <input
                      type="tel"
                      inputMode="numeric"
                      maxLength={10}
                      value={customer.mobile}
                      onChange={(e) =>
                        updateCustomerField('mobile', sanitizeMobileInput(e.target.value))
                      }
                      placeholder="10-digit Indian mobile number"
                      className={`w-full px-3 py-2 rounded-lg border text-sm ${
                        fieldErrors.mobile ? 'border-red-400' : 'border-slate-300'
                      }`}
                    />
                    {fieldErrors.mobile && (
                      <p className="text-xs text-red-600 mt-1">{fieldErrors.mobile}</p>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Email Address *
                    </label>
                    <input
                      type="email"
                      value={customer.email}
                      onChange={(e) => updateCustomerField('email', e.target.value)}
                      placeholder="you@example.com"
                      className={`w-full px-3 py-2 rounded-lg border text-sm ${
                        fieldErrors.email ? 'border-red-400' : 'border-slate-300'
                      }`}
                    />
                    {fieldErrors.email && (
                      <p className="text-xs text-red-600 mt-1">{fieldErrors.email}</p>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Profession *
                    </label>
                    <input
                      type="text"
                      value={customer.profession}
                      onChange={(e) => updateCustomerField('profession', e.target.value)}
                      placeholder="e.g. Student, Software Engineer, Business"
                      className={`w-full px-3 py-2 rounded-lg border text-sm ${
                        fieldErrors.profession ? 'border-red-400' : 'border-slate-300'
                      }`}
                    />
                    {fieldErrors.profession && (
                      <p className="text-xs text-red-600 mt-1">{fieldErrors.profession}</p>
                    )}
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-slate-700 mb-1">
                      Number of People *
                    </label>
                    <select
                      value={customer.peopleCount}
                      onChange={(e) => updateCustomerField('peopleCount', Number(e.target.value))}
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
              </div>

              <button
                type="submit"
                disabled={submitting}
                className="w-full py-3 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-semibold text-sm disabled:opacity-50"
              >
                {submitting ? 'Creating Booking...' : 'Proceed to Direct UPI Payment'}
              </button>
            </form>
          )}
        </div>
      ) : (
        <UpiPaymentCard
          amount={booking.totalAmount}
          referenceCode={booking.code}
          onSubmitUtr={handleSubmitUtr}
          submitting={submitting}
          serverError={error}
        />
      )}
    </div>
  );
}
