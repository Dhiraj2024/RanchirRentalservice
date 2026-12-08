import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Ban, CheckCircle2, Eye, MessageCircle, Phone, Trash2, X } from 'lucide-react';
import { api } from '../../../services/api.js';
import { Loader } from '../../../components/common/Loader.jsx';
import { useDebouncedValue } from '../../../hooks/useDebouncedValue.js';

export default function AdminCustomersPage() {
  const qc = useQueryClient();
  const [q, setQ] = useState('');
  const debouncedQ = useDebouncedValue(q, 300);
  const [historyData, setHistoryData] = useState(null);

  const { data, isLoading } = useQuery({
    queryKey: ['admin', 'customers', debouncedQ],
    queryFn: async () => (await api.get('/admin/customers', { params: { q: debouncedQ } })).data
  });

  const actionMutation = useMutation({
    mutationFn: ({ id, action }) =>
      action === 'delete'
        ? api.delete(`/admin/customers/${id}`)
        : api.patch(`/admin/customers/${id}/${action}`, {}),
    onSuccess: (_res, vars) => {
      qc.invalidateQueries({ queryKey: ['admin', 'customers'] });
      qc.invalidateQueries({ queryKey: ['admin', 'stats'] });
      qc.invalidateQueries({ queryKey: ['admin', 'reviews'] });
      if (vars.action === 'delete' && historyData?.customer?._id === vars.id) {
        setHistoryData(null);
      }
    }
  });

  const openHistory = async (id) => {
    const res = await api.get(`/admin/customers/${id}/history`);
    setHistoryData(res.data.data);
  };

  const customers = data?.data || [];

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Customer Management</h1>
        <p className="text-sm text-slate-500">
          View customers, activity counts, full history, and manage account access.
        </p>
      </div>

      <div className="bg-white rounded-2xl border border-slate-200 p-4">
        <input
          type="text"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search customer by name, email, or mobile..."
          className="w-full sm:w-80 px-3.5 py-2 rounded-lg border border-slate-300 text-sm"
        />
      </div>

      {isLoading ? (
        <Loader />
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="p-3">Customer</th>
                <th className="p-3">Registered</th>
                <th className="p-3">Visits</th>
                <th className="p-3">Bookings</th>
                <th className="p-3">Status</th>
                <th className="p-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {customers.map((c) => (
                <tr key={c._id}>
                  <td className="p-3">
                    <div className="font-semibold text-slate-900">{c.name}</div>
                    <div className="text-xs text-slate-500">
                      {c.email} • {c.mobile}
                    </div>
                  </td>
                  <td className="p-3 text-xs text-slate-600">
                    {new Date(c.createdAt).toLocaleDateString()}
                  </td>
                  <td className="p-3 font-semibold">{c.visitCount}</td>
                  <td className="p-3 font-semibold">{c.bookingCount}</td>
                  <td className="p-3">
                    <span
                      className={`px-2.5 py-0.5 rounded-full text-xs font-semibold ${
                        c.status === 'active'
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'bg-red-50 text-red-700'
                      }`}
                    >
                      {c.status}
                    </span>
                  </td>
                  <td className="p-3 text-right">
                    <div className="inline-flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => openHistory(c._id)}
                        className="p-1.5 rounded-lg border border-slate-200 text-slate-700"
                        title="View History"
                      >
                        <Eye className="w-4 h-4" />
                      </button>
                      <a
                        href={`tel:${c.mobile}`}
                        className="p-1.5 rounded-lg border border-slate-200 text-blue-600"
                        title="Call"
                      >
                        <Phone className="w-4 h-4" />
                      </a>
                      <a
                        href={`https://wa.me/91${String(c.mobile || '').replace(/\D/g, '')}`}
                        target="_blank"
                        rel="noreferrer"
                        className="p-1.5 rounded-lg border border-emerald-200 text-emerald-700"
                        title="WhatsApp"
                      >
                        <MessageCircle className="w-4 h-4" />
                      </a>
                      {c.status === 'active' ? (
                        <button
                          type="button"
                          onClick={() => actionMutation.mutate({ id: c._id, action: 'block' })}
                          className="p-1.5 rounded-lg border border-amber-200 text-amber-700"
                          title="Block"
                        >
                          <Ban className="w-4 h-4" />
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={() => actionMutation.mutate({ id: c._id, action: 'unblock' })}
                          className="p-1.5 rounded-lg border border-emerald-200 text-emerald-700"
                          title="Unblock"
                        >
                          <CheckCircle2 className="w-4 h-4" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => {
                          if (
                            window.confirm(
                              `Delete customer "${c.name}" permanently from the database?`
                            )
                          ) {
                            actionMutation.mutate({ id: c._id, action: 'delete' });
                          }
                        }}
                        className="p-1.5 rounded-lg border border-red-200 text-red-600"
                        title="Delete"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {historyData && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-2xl w-full max-h-[85vh] overflow-y-auto p-6 space-y-4">
            <div className="flex justify-between items-center border-b border-slate-100 pb-3">
              <h2 className="font-bold text-slate-900">
                Activity History — {historyData.customer?.name}
              </h2>
              <button type="button" onClick={() => setHistoryData(null)}>
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="text-xs space-y-3">
              <div>
                <h3 className="font-bold text-slate-800 mb-1">
                  Visits ({historyData.visits?.length || 0})
                </h3>
                {(historyData.visits || []).map((v) => (
                  <div key={v._id} className="py-1 border-b border-slate-100">
                    {v.code} • {v.property?.name} • {v.date} ({v.slotLabel}) • {v.status}
                  </div>
                ))}
              </div>
              <div>
                <h3 className="font-bold text-slate-800 mb-1">
                  Room Bookings ({historyData.bookings?.length || 0})
                </h3>
                {(historyData.bookings || []).map((b) => (
                  <div key={b._id} className="py-1 border-b border-slate-100">
                    {b.code} • {b.property?.name} • {b.checkIn} to {b.checkOut} • ₹{b.totalAmount} •{' '}
                    {b.status}
                  </div>
                ))}
              </div>
              <div>
                <h3 className="font-bold text-slate-800 mb-1">
                  Refunds ({historyData.refunds?.length || 0})
                </h3>
                {(historyData.refunds || []).map((r) => (
                  <div key={r._id} className="py-1 border-b border-slate-100">
                    {r.code} • ₹{r.amount} • {r.reason} • {r.status}
                  </div>
                ))}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
