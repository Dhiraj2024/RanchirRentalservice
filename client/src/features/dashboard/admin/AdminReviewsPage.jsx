import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Check, Star, Trash2, X } from 'lucide-react';
import { api } from '../../../services/api.js';
import { Loader } from '../../../components/common/Loader.jsx';

export default function AdminReviewsPage() {
  const qc = useQueryClient();
  const [statusFilter, setStatusFilter] = useState('');
  const [ratingFilter, setRatingFilter] = useState('');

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
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin', 'reviews'] });
      qc.invalidateQueries({ queryKey: ['reviews', 'featured'] });
    }
  });

  const reviews = data?.data || [];

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Reviews Management</h1>
          <p className="text-sm text-slate-500">
            Approve, reject, feature on homepage, or remove inappropriate reviews.
          </p>
        </div>
        <div className="flex gap-2">
          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
          >
            <option value="">All Statuses</option>
            <option value="PENDING">PENDING</option>
            <option value="APPROVED">APPROVED</option>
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

      {isLoading ? (
        <Loader />
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100">
          {reviews.map((r) => (
            <div key={r._id} className="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="space-y-1">
                <div className="flex items-center gap-2">
                  <span className="font-bold text-slate-900 text-sm">{r.user?.name}</span>
                  <span className="text-xs text-slate-500">on {r.property?.name}</span>
                  <span className="inline-flex items-center gap-0.5 text-xs font-semibold text-amber-600">
                    <Star className="w-3.5 h-3.5 fill-amber-400" /> {r.rating}
                  </span>
                  <span className="px-2 py-0.5 rounded-full text-[11px] font-semibold bg-slate-100">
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
                  {new Date(r.createdAt).toLocaleString()}
                </p>
              </div>
              <div className="flex gap-1.5 shrink-0">
                <button
                  type="button"
                  onClick={() => actionMutation.mutate({ id: r._id, action: 'approve' })}
                  className="p-1.5 rounded-lg bg-emerald-50 text-emerald-700"
                  title="Approve"
                >
                  <Check className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => actionMutation.mutate({ id: r._id, action: 'reject' })}
                  className="p-1.5 rounded-lg bg-amber-50 text-amber-700"
                  title="Reject"
                >
                  <X className="w-4 h-4" />
                </button>
                {r.status === 'APPROVED' && (
                  <button
                    type="button"
                    onClick={() => actionMutation.mutate({ id: r._id, action: 'feature' })}
                    className="p-1.5 rounded-lg border border-amber-300 text-amber-600"
                    title="Toggle Featured"
                  >
                    <Star className={`w-4 h-4 ${r.isFeatured ? 'fill-amber-400' : ''}`} />
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => actionMutation.mutate({ id: r._id, action: 'delete' })}
                  className="p-1.5 rounded-lg bg-red-50 text-red-600"
                  title="Delete"
                >
                  <Trash2 className="w-4 h-4" />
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
