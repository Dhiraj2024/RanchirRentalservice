import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, EyeOff, Star, Trash2 } from 'lucide-react';
import { api } from '../../../services/api.js';
import { Loader } from '../../../components/common/Loader.jsx';

const STATUS_BADGE = {
  APPROVED: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  PENDING: 'bg-amber-50 text-amber-700 border-amber-200',
  HIDDEN: 'bg-slate-100 text-slate-600 border-slate-200',
  REJECTED: 'bg-rose-50 text-rose-700 border-rose-200'
};

export default function AdminReviewsPage() {
  const qc = useQueryClient();
  const [statusFilter, setStatusFilter] = useState('');
  const [ratingFilter, setRatingFilter] = useState('');
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['admin', 'reviews', statusFilter, ratingFilter],
    queryFn: async () =>
      (
        await api.get('/admin/reviews', {
          params: {
            status: statusFilter || undefined,
            rating: ratingFilter || undefined
          }
        })
      ).data
  });

  const actionMutation = useMutation({
    mutationFn: ({ id, action }) =>
      action === 'delete'
        ? api.delete(`/admin/reviews/${id}`)
        : api.patch(`/admin/reviews/${id}/${action}`, {}),
    onSuccess: (_res, vars) => {
      setError('');
      const msgMap = {
        approve: 'Review approved and rating updated.',
        hide: 'Review hidden from public view and rating updated.',
        delete: 'Review deleted and rating updated.',
        feature: 'Featured status toggled.'
      };
      setMessage(msgMap[vars.action] || 'Review updated.');
      qc.invalidateQueries({ queryKey: ['admin', 'reviews'] });
      qc.invalidateQueries({ queryKey: ['reviews', 'featured'] });
      qc.invalidateQueries({ queryKey: ['reviews', 'my'] });
      qc.invalidateQueries({ queryKey: ['properties', 'reviews'] });
      qc.invalidateQueries({ queryKey: ['properties', 'public'] });
    },
    onError: (err) => setError(err.message)
  });

  const reviews = data?.data || [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Manage Reviews</h1>
          <p className="text-sm text-slate-500">
            Approve, hide, feature, or delete customer property reviews. Only approved reviews
            appear publicly and count toward property ratings.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
          >
            <option value="">All Statuses</option>
            <option value="APPROVED">APPROVED</option>
            <option value="PENDING">PENDING</option>
            <option value="HIDDEN">HIDDEN</option>
            <option value="REJECTED">REJECTED</option>
          </select>
          <select
            value={ratingFilter}
            onChange={(e) => setRatingFilter(e.target.value)}
            className="px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
          >
            <option value="">All Ratings</option>
            {[5, 4, 3, 2, 1].map((r) => (
              <option key={r} value={r}>
                {r} Stars
              </option>
            ))}
          </select>
        </div>
      </div>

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

      {isLoading ? (
        <Loader />
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100">
          {reviews.map((r) => (
            <div
              key={r._id}
              className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="font-bold text-slate-900 text-sm">
                    {r.user?.name || 'Customer'}
                  </span>
                  <span className="text-xs text-slate-500">on {r.property?.name || 'Property'}</span>
                  <span className="inline-flex items-center gap-0.5 text-xs font-semibold text-amber-600">
                    <Star className="w-3.5 h-3.5 fill-amber-400" /> {r.rating} / 5
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[11px] font-semibold border ${
                      STATUS_BADGE[r.status] || STATUS_BADGE.PENDING
                    }`}
                  >
                    {r.status}
                  </span>
                  {r.isFeatured && (
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-amber-100 text-amber-800">
                      Featured
                    </span>
                  )}
                </div>
                <p className="text-sm text-slate-700">{r.comment}</p>
                <p className="text-[11px] text-slate-400">
                  {new Date(r.createdAt).toLocaleString('en-IN')}
                </p>
              </div>
              <div className="flex flex-wrap gap-1.5 shrink-0">
                {r.status !== 'APPROVED' && (
                  <button
                    type="button"
                    disabled={actionMutation.isPending}
                    onClick={() => actionMutation.mutate({ id: r._id, action: 'approve' })}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-50 text-emerald-700 hover:bg-emerald-100 text-xs font-semibold"
                    title="Approve Review"
                  >
                    <Check className="w-3.5 h-3.5" /> Approve
                  </button>
                )}
                {r.status !== 'HIDDEN' && (
                  <button
                    type="button"
                    disabled={actionMutation.isPending}
                    onClick={() => actionMutation.mutate({ id: r._id, action: 'hide' })}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-amber-50 text-amber-800 hover:bg-amber-100 text-xs font-semibold"
                    title="Hide Review"
                  >
                    <EyeOff className="w-3.5 h-3.5" /> Hide
                  </button>
                )}
                {r.status === 'APPROVED' && (
                  <button
                    type="button"
                    disabled={actionMutation.isPending}
                    onClick={() => actionMutation.mutate({ id: r._id, action: 'feature' })}
                    className="p-1.5 rounded-lg border border-amber-300 text-amber-600 hover:bg-amber-50"
                    title="Toggle Featured on Homepage"
                  >
                    <Star className={`w-4 h-4 ${r.isFeatured ? 'fill-amber-400' : ''}`} />
                  </button>
                )}
                <button
                  type="button"
                  disabled={actionMutation.isPending}
                  onClick={() => actionMutation.mutate({ id: r._id, action: 'delete' })}
                  className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-red-50 text-red-600 hover:bg-red-100 text-xs font-semibold"
                  title="Delete Review"
                >
                  <Trash2 className="w-3.5 h-3.5" /> Delete
                </button>
              </div>
            </div>
          ))}
          {reviews.length === 0 && (
            <div className="p-8 text-center text-slate-500 text-sm">No reviews found.</div>
          )}
        </div>
      )}
    </div>
  );
}
