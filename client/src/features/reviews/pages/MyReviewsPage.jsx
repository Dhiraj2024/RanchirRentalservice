import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Edit3, Star } from 'lucide-react';
import { api } from '../../../services/api.js';
import { reviewSchema } from '../../../validations/bookingVisit.schema.js';
import { Loader } from '../../../components/common/Loader.jsx';

export default function MyReviewsPage() {
  const qc = useQueryClient();
  const [targetType, setTargetType] = useState('booking'); // 'booking' | 'visit'
  const [targetId, setTargetId] = useState('');
  const [rating, setRating] = useState(5);
  const [comment, setComment] = useState('');
  const [editingId, setEditingId] = useState(null);
  const [editRating, setEditRating] = useState(5);
  const [editComment, setEditComment] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const { data: reviews = [], isLoading } = useQuery({
    queryKey: ['reviews', 'my'],
    queryFn: async () => (await api.get('/reviews/my')).data.data
  });

  const { data: bookingsData } = useQuery({
    queryKey: ['bookings', 'my'],
    queryFn: async () => (await api.get('/bookings/my')).data
  });

  const { data: visitsData } = useQuery({
    queryKey: ['visits', 'my'],
    queryFn: async () => (await api.get('/visits/my')).data
  });

  const submitMutation = useMutation({
    mutationFn: (payload) => api.post('/reviews', payload),
    onSuccess: () => {
      setComment('');
      setTargetId('');
      setMessage('Review submitted for admin moderation.');
      setError('');
      qc.invalidateQueries({ queryKey: ['reviews', 'my'] });
      qc.invalidateQueries({ queryKey: ['properties', 'reviews'] });
      qc.invalidateQueries({ queryKey: ['properties', 'public'] });
    },
    onError: (err) => setError(err.message)
  });

  const updateMutation = useMutation({
    mutationFn: ({ id, ...payload }) => api.put(`/reviews/${id}`, payload),
    onSuccess: () => {
      setEditingId(null);
      setMessage('Review updated successfully.');
      setError('');
      qc.invalidateQueries({ queryKey: ['reviews', 'my'] });
      qc.invalidateQueries({ queryKey: ['properties', 'reviews'] });
      qc.invalidateQueries({ queryKey: ['properties', 'public'] });
    },
    onError: (err) => setError(err.message)
  });

  if (isLoading) return <Loader label="Loading your reviews..." />;

  const reviewedBookingIds = new Set(reviews.map((r) => r.booking).filter(Boolean));
  const reviewedVisitIds = new Set(reviews.map((r) => r.visit).filter(Boolean));

  const eligibleBookings = (bookingsData?.data || []).filter(
    (b) => b.status === 'BOOKED' && !reviewedBookingIds.has(b._id)
  );
  const eligibleVisits = (visitsData?.data || []).filter(
    (v) => v.status === 'COMPLETED' && !reviewedVisitIds.has(v._id)
  );

  const options = targetType === 'booking' ? eligibleBookings : eligibleVisits;

  return (
    <div className="max-w-4xl mx-auto px-4 py-8 space-y-6">
      <h1 className="text-2xl font-bold text-slate-900">My Reviews</h1>

      {message && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-sm text-emerald-700">
          {message}
        </div>
      )}
      {error && (
        <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-2.5 text-sm text-red-700">
          {error}
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!targetId) {
            setError('Please select an eligible confirmed booking or completed visit.');
            return;
          }
          submitMutation.mutate({
            ...(targetType === 'booking' ? { bookingId: targetId } : { visitId: targetId }),
            rating: Number(rating),
            comment
          });
        }}
        className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4"
      >
        <h2 className="font-bold text-slate-900">Write a Review</h2>
        <div className="grid sm:grid-cols-3 gap-3">
          <select
            value={targetType}
            onChange={(e) => {
              setTargetType(e.target.value);
              setTargetId('');
            }}
            className="px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
          >
            <option value="booking">Confirmed Room Booking</option>
            <option value="visit">Completed Property Visit</option>
          </select>

          <select
            value={targetId}
            onChange={(e) => setTargetId(e.target.value)}
            className="px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white sm:col-span-2"
          >
            <option value="">
              {options.length
                ? 'Select eligible property stay/visit...'
                : 'No eligible unreviewed records'}
            </option>
            {options.map((item) => (
              <option key={item._id} value={item._id}>
                {item.code} — {item.property?.name}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center gap-2">
          <span className="text-sm font-medium text-slate-700">Rating:</span>
          {[1, 2, 3, 4, 5].map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => setRating(n)}
              className="p-1"
              aria-label={`Rate ${n} stars`}
            >
              <Star
                className={`w-5 h-5 ${
                  n <= rating ? 'fill-amber-400 text-amber-400' : 'text-slate-300'
                }`}
              />
            </button>
          ))}
        </div>

        <textarea
          rows="3"
          required
          minLength={3}
          value={comment}
          onChange={(e) => setComment(e.target.value)}
          placeholder="Share your honest experience with this property..."
          className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
        />

        <button
          type="submit"
          disabled={submitMutation.isPending || !targetId}
          className="px-5 py-2 rounded-xl bg-brand-600 text-white text-sm font-semibold hover:bg-brand-700 disabled:opacity-50"
        >
          Submit Review
        </button>
      </form>

      <div className="space-y-3">
        {reviews.map((r) => {
          const isEditing = editingId === r._id;
          return (
            <div key={r._id} className="bg-white rounded-2xl border border-slate-200 p-4 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="font-bold text-slate-900">{r.property?.name}</div>
                <div className="flex items-center gap-2">
                  <span className="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-700">
                    {r.status}
                  </span>
                  {!isEditing && (
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(r._id);
                        setEditRating(Number(r.rating || 5));
                        setEditComment(r.comment || '');
                        setError('');
                        setMessage('');
                      }}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-slate-200 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                    >
                      <Edit3 className="w-3.5 h-3.5" /> Edit
                    </button>
                  )}
                </div>
              </div>

              {isEditing ? (
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const parsed = reviewSchema.safeParse({
                      rating: editRating,
                      comment: editComment
                    });
                    if (!parsed.success) {
                      setError(parsed.error.errors[0].message);
                      return;
                    }
                    updateMutation.mutate({ id: r._id, ...parsed.data });
                  }}
                  className="space-y-2 pt-1"
                >
                  <div className="flex items-center gap-1">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setEditRating(n)}
                        className="p-0.5"
                      >
                        <Star
                          className={`w-4 h-4 ${
                            n <= editRating ? 'fill-amber-400 text-amber-400' : 'text-slate-300'
                          }`}
                        />
                      </button>
                    ))}
                  </div>
                  <textarea
                    rows="2"
                    value={editComment}
                    onChange={(e) => setEditComment(e.target.value)}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                  <div className="flex gap-2">
                    <button
                      type="submit"
                      disabled={updateMutation.isPending}
                      className="px-3 py-1.5 rounded-lg bg-brand-600 text-white text-xs font-semibold"
                    >
                      {updateMutation.isPending ? 'Saving...' : 'Save Changes'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setEditingId(null)}
                      className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700"
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              ) : (
                <>
                  <div className="flex items-center gap-1 text-amber-500 text-xs font-semibold">
                    <Star className="w-4 h-4 fill-amber-400" /> {r.rating} / 5
                  </div>
                  <p className="text-sm text-slate-700">{r.comment}</p>
                </>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
