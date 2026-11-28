import { useState } from 'react';
import { useNavigate, useParams } from 'react-router-dom';
import { AlertCircle, Calendar, Clock } from 'lucide-react';
import { api } from '../../../services/api.js';
import { usePropertyAvailability, usePublicProperty } from '../../../queries/useProperties.js';
import { UpiPaymentCard } from '../../payments/components/UpiPaymentCard.jsx';
import { Loader } from '../../../components/common/Loader.jsx';

const getTodayStr = () => new Date().toISOString().slice(0, 10);

export default function BookRoomPage() {
  const { propertyId } = useParams();
  const navigate = useNavigate();
  const { data: property, isLoading } = usePublicProperty(propertyId);
  const { data: availability } = usePropertyAvailability(propertyId);

  const [checkIn, setCheckIn] = useState(getTodayStr);
  const [checkOut, setCheckOut] = useState(getTodayStr);
  const [quote, setQuote] = useState(null);
  const [booking, setBooking] = useState(null);
  const [error, setError] = useState('');
  const [loadingQuote, setLoadingQuote] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  if (isLoading) return <Loader label="Loading room booking..." />;
  if (!property) return <div className="p-8 text-center">Property not found.</div>;

  const handleCalculateQuote = async (e) => {
    e.preventDefault();
    setError('');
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

  const handleCreateBooking = async () => {
    setError('');
    setSubmitting(true);
    try {
      const res = await api.post('/bookings', { propertyId, checkIn, checkOut });
      setBooking(res.data.data.booking);
    } catch (err) {
      setError(err.message);
    } finally {
      setSubmitting(false);
    }
  };

  const handleSubmitUtr = async (utr) => {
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
        <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-5">
          <form onSubmit={handleCalculateQuote} className="grid sm:grid-cols-3 gap-4 items-end">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Check-in Date
              </label>
              <input
                type="date"
                min={getTodayStr()}
                required
                value={checkIn}
                onChange={(e) => {
                  setCheckIn(e.target.value);
                  setQuote(null);
                }}
                className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Check-out Date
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
              className="py-2.5 px-4 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800"
            >
              {loadingQuote ? 'Checking...' : 'Check Availability & Price'}
            </button>
          </form>

          {quote && (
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
              <button
                type="button"
                onClick={handleCreateBooking}
                disabled={submitting}
                className="w-full py-3 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-semibold text-sm"
              >
                {submitting ? 'Creating Booking...' : 'Proceed to Direct UPI Payment'}
              </button>
            </div>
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
