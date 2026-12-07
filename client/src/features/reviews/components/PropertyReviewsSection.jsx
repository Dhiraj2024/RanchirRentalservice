import { useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { AlertCircle, CheckCircle2, Edit3, MessageSquare, Star, X } from 'lucide-react';
import { api } from '../../../services/api.js';
import { useAuth } from '../../../context/AuthContext.jsx';
import { extractFieldErrors, reviewSchema } from '../../../validations/bookingVisit.schema.js';

export function PropertyReviewsSection({ propertyId, propertyName = '', compact = false }) {
  const { isAuthenticated } = useAuth();
  const location = useLocation();
  const qc = useQueryClient();

  const [rating, setRating] = useState(5);
  const [hoverRating, setHoverRating] = useState(0);
  const [comment, setComment] = useState('');
  const [isEditing, setIsEditing] = useState(false);
  const [fieldErrors, setFieldErrors] = useState({});
  const [serverError, setServerError] = useState('');
  const [successMsg, setSuccessMsg] = useState('');

  const { data: payload, isLoading } = useQuery({
    queryKey: ['properties', 'reviews', propertyId],
    enabled: Boolean(propertyId),
    queryFn: async () => (await api.get(`/properties/${propertyId}/reviews`)).data
  });

  const { data: myReviews = [] } = useQuery({
    queryKey: ['reviews', 'my'],
    enabled: Boolean(isAuthenticated && propertyId),
    queryFn: async () => (await api.get('/reviews/my')).data.data
  });

  const invalidateAllReviewQueries = () => {
    qc.invalidateQueries({ queryKey: ['properties', 'reviews', propertyId] });
    qc.invalidateQueries({ queryKey: ['properties', 'public', propertyId] });
    qc.invalidateQueries({ queryKey: ['properties', 'public'] });
    qc.invalidateQueries({ queryKey: ['reviews', 'my'] });
    qc.invalidateQueries({ queryKey: ['reviews', 'featured'] });
    qc.invalidateQueries({ queryKey: ['admin', 'reviews'] });
  };

  const submitMutation = useMutation({
    mutationFn: (body) => api.post(`/properties/${propertyId}/reviews`, body),
    onSuccess: () => {
      setComment('');
      setRating(5);
      setFieldErrors({});
      setServerError('');
      setSuccessMsg('Thank you! Your review has been published.');
      invalidateAllReviewQueries();
    },
    onError: (err) => {
      setServerError(err.message);
    }
  });

  const updateMutation = useMutation({
    mutationFn: ({ reviewId, body }) => api.put(`/reviews/${reviewId}`, body),
    onSuccess: () => {
      setIsEditing(false);
      setFieldErrors({});
      setServerError('');
      setSuccessMsg('Your review has been updated.');
      invalidateAllReviewQueries();
    },
    onError: (err) => {
      setServerError(err.message);
    }
  });

  const reviews = payload?.data || [];
  const meta = payload?.meta || {};
  const totalReviews = meta.totalReviews ?? reviews.length;
  const averageRating =
    totalReviews > 0
      ? Number(
          meta.averageRating ??
            reviews.reduce((sum, r) => sum + Number(r.rating || 0), 0) / reviews.length
        )
      : 0;

  const myExistingReview = isAuthenticated
    ? myReviews.find((r) => String(r.property?._id || r.property || '') === String(propertyId))
    : null;

  const startEdit = () => {
    if (!myExistingReview) return;
    setRating(Number(myExistingReview.rating || 5));
    setComment(myExistingReview.comment || '');
    setFieldErrors({});
    setServerError('');
    setSuccessMsg('');
    setIsEditing(true);
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    setServerError('');
    setSuccessMsg('');
    const parsed = reviewSchema.safeParse({ rating, comment });
    if (!parsed.success) {
      setFieldErrors(extractFieldErrors(parsed.error));
      return;
    }
    setFieldErrors({});
    if (isEditing && myExistingReview) {
      updateMutation.mutate({ reviewId: myExistingReview._id, body: parsed.data });
    } else {
      submitMutation.mutate(parsed.data);
    }
  };

  const isBusy = submitMutation.isPending || updateMutation.isPending;

  return (
    <section
      aria-label="Reviews and Ratings"
      className={`rounded-2xl border border-slate-200 ${
        compact ? 'bg-slate-50/70 p-3.5 space-y-3' : 'bg-white p-5 sm:p-6 space-y-5'
      }`}
    >
      {/* Header with average stars and total count */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <MessageSquare className="w-5 h-5 text-brand-600 shrink-0" />
          <div>
            <h2 className={`${compact ? 'text-xs sm:text-sm' : 'text-lg'} font-bold text-slate-900`}>
              Reviews &amp; Ratings{propertyName && compact ? ` — ${propertyName}` : ''}
            </h2>
            {!compact && (
              <p className="text-xs text-slate-500">
                Verified ratings and feedback from Ranchi Rental Service users.
              </p>
            )}
          </div>
        </div>

        <div className="inline-flex items-center gap-2 text-xs font-semibold bg-amber-50 border border-amber-200 text-amber-900 px-3 py-1.5 rounded-full">
          <span className="inline-flex items-center gap-0.5" aria-hidden="true">
            {[1, 2, 3, 4, 5].map((n) => (
              <Star
                key={n}
                className={`w-3.5 h-3.5 ${
                  n <= Math.round(averageRating)
                    ? 'fill-amber-400 text-amber-400'
                    : 'text-amber-200'
                }`}
              />
            ))}
          </span>
          <span>{totalReviews > 0 ? `${averageRating.toFixed(1)} / 5` : 'No ratings yet'}</span>
          <span className="text-amber-700/80">
            ({totalReviews} {totalReviews === 1 ? 'review' : 'reviews'})
          </span>
        </div>
      </div>

      {/* Approved Public Reviews List */}
      {isLoading ? (
        <p className="text-xs text-slate-500">Loading reviews...</p>
      ) : reviews.length === 0 ? (
        <p className="text-xs sm:text-sm text-slate-500">
          No approved reviews yet for this property. Be the first to share your experience!
        </p>
      ) : (
        <div className={`space-y-3 ${compact ? 'max-h-60 overflow-y-auto pr-1' : ''}`}>
          {reviews.map((r) => (
            <div
              key={r._id}
              className="rounded-xl bg-slate-50/70 border border-slate-200/80 p-3.5 space-y-1.5"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs sm:text-sm font-bold text-slate-900">
                  {r.user?.name || 'Verified User'}
                </span>
                <div className="flex items-center gap-2">
                  <span className="inline-flex items-center gap-0.5">
                    {[1, 2, 3, 4, 5].map((n) => (
                      <Star
                        key={n}
                        className={`w-3.5 h-3.5 ${
                          n <= Number(r.rating)
                            ? 'fill-amber-400 text-amber-400'
                            : 'text-slate-200'
                        }`}
                      />
                    ))}
                  </span>
                  <span className="text-[11px] text-slate-400">
                    {new Date(r.createdAt).toLocaleDateString('en-IN', {
                      day: 'numeric',
                      month: 'short',
                      year: 'numeric'
                    })}
                  </span>
                </div>
              </div>
              <p className="text-xs sm:text-sm text-slate-700 leading-relaxed">{r.comment}</p>
            </div>
          ))}
        </div>
      )}

      {serverError && (
        <div className="rounded-lg bg-red-50 border border-red-200 px-3 py-2 text-xs text-red-700 flex items-center gap-1.5">
          <AlertCircle className="w-3.5 h-3.5 shrink-0" />
          <span>{serverError}</span>
        </div>
      )}

      {successMsg && (
        <div className="rounded-lg bg-emerald-50 border border-emerald-200 px-3 py-2 text-xs text-emerald-700 flex items-center gap-1.5">
          <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
          <span>{successMsg}</span>
        </div>
      )}

      {/* Logged-in Review Submission or Edit Form */}
      {isAuthenticated ? (
        myExistingReview && !isEditing ? (
          <div className="rounded-xl bg-brand-50/50 border border-brand-200 p-3.5 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <span className="text-xs font-bold text-slate-900">Your Review</span>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-white border border-slate-200 text-slate-700">
                  {myExistingReview.status}
                </span>
              </div>
              <button
                type="button"
                onClick={startEdit}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
              >
                <Edit3 className="w-3.5 h-3.5" />
                Edit Review
              </button>
            </div>
            <div className="flex items-center gap-1">
              {[1, 2, 3, 4, 5].map((n) => (
                <Star
                  key={n}
                  className={`w-4 h-4 ${
                    n <= Number(myExistingReview.rating)
                      ? 'fill-amber-400 text-amber-400'
                      : 'text-slate-300'
                  }`}
                />
              ))}
              <span className="text-xs text-slate-600 ml-1">({myExistingReview.rating}/5)</span>
            </div>
            <p className="text-xs sm:text-sm text-slate-700">{myExistingReview.comment}</p>
            {myExistingReview.status === 'HIDDEN' && (
              <p className="text-[11px] text-amber-700">
                This review is currently hidden from public view by an admin.
              </p>
            )}
          </div>
        ) : (
          <form onSubmit={handleSubmit} noValidate className="space-y-3 pt-3 border-t border-slate-200">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="text-xs sm:text-sm font-semibold text-slate-800">
                {isEditing ? 'Edit Your Review' : 'Write a Review'}
              </span>
              <div className="flex items-center gap-1" role="radiogroup" aria-label="Property rating">
                {[1, 2, 3, 4, 5].map((n) => {
                  const active = n <= (hoverRating || rating);
                  return (
                    <button
                      key={n}
                      type="button"
                      onMouseEnter={() => setHoverRating(n)}
                      onMouseLeave={() => setHoverRating(0)}
                      onClick={() => {
                        setRating(n);
                        setFieldErrors((f) => ({ ...f, rating: undefined }));
                      }}
                      aria-label={`Rate ${n} star${n > 1 ? 's' : ''}`}
                      className="p-0.5 transition-transform hover:scale-110"
                    >
                      <Star
                        className={`w-5 h-5 ${
                          active ? 'fill-amber-400 text-amber-400' : 'text-slate-300'
                        }`}
                      />
                    </button>
                  );
                })}
                <span className="ml-1.5 text-xs font-semibold text-slate-600">{rating} / 5</span>
              </div>
            </div>
            {fieldErrors.rating && (
              <p className="text-xs text-red-600">{fieldErrors.rating}</p>
            )}

            <div>
              <textarea
                rows={compact ? 2 : 3}
                value={comment}
                onChange={(e) => {
                  setComment(e.target.value);
                  setFieldErrors((f) => ({ ...f, comment: undefined }));
                  setServerError('');
                }}
                maxLength={1000}
                placeholder="Share your honest review about cleanliness, location, amenities, or overall experience..."
                className={`w-full px-3 py-2 rounded-lg border text-xs sm:text-sm bg-white ${
                  fieldErrors.comment ? 'border-red-400' : 'border-slate-300'
                }`}
              />
              <div className="flex items-center justify-between mt-1">
                {fieldErrors.comment ? (
                  <p className="text-xs text-red-600">{fieldErrors.comment}</p>
                ) : (
                  <span className="text-[11px] text-slate-400">Minimum 3 characters</span>
                )}
                <span className="text-[11px] text-slate-400">{comment.length}/1000</span>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <button
                type="submit"
                disabled={isBusy}
                className="px-4 py-2 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold disabled:opacity-50"
              >
                {isBusy
                  ? isEditing
                    ? 'Saving...'
                    : 'Submitting...'
                  : isEditing
                    ? 'Save Changes'
                    : 'Submit Review'}
              </button>
              {isEditing && (
                <button
                  type="button"
                  onClick={() => {
                    setIsEditing(false);
                    setFieldErrors({});
                    setServerError('');
                  }}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
                >
                  <X className="w-3.5 h-3.5" />
                  Cancel
                </button>
              )}
            </div>
          </form>
        )
      ) : (
        <div className="pt-3 border-t border-slate-200 flex flex-wrap items-center justify-between gap-2 text-xs">
          <span className="text-slate-600">Sign in to rate and review this property.</span>
          <Link
            to="/auth"
            state={{ from: location }}
            className="px-3.5 py-2 rounded-lg bg-brand-600 text-white font-semibold hover:bg-brand-700 shrink-0"
          >
            Login to Review
          </Link>
        </div>
      )}
    </section>
  );
}
