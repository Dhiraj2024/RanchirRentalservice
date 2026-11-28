import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { api } from '../../../services/api.js';
import { Loader } from '../../../components/common/Loader.jsx';

export default function AdminAuditLogsPage() {
  const [page, setPage] = useState(1);
  const [entityType, setEntityType] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['admin', 'audit-logs', page, entityType],
    queryFn: async () =>
      (
        await api.get('/admin/audit-logs', {
          params: { page, limit: 30, entityType: entityType || undefined }
        })
      ).data
  });

  const logs = data?.data || [];
  const meta = data?.meta || { page: 1, totalPages: 1 };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Audit Logs</h1>
          <p className="text-sm text-slate-500">
            Immutable history of approvals, rejections, overrides, refunds, and admin changes.
          </p>
        </div>
        <select
          value={entityType}
          onChange={(e) => {
            setEntityType(e.target.value);
            setPage(1);
          }}
          className="px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
        >
          <option value="">All Entities</option>
          {['User', 'Property', 'Visit', 'VisitPayment', 'RoomBooking', 'RoomPayment', 'Refund', 'UtrRegistry', 'Report'].map(
            (e) => (
              <option key={e} value={e}>
                {e}
              </option>
            )
          )}
        </select>
      </div>

      {isLoading ? (
        <Loader />
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
          <table className="w-full text-left text-xs sm:text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="p-3">Time</th>
                <th className="p-3">Actor</th>
                <th className="p-3">Action</th>
                <th className="p-3">Entity</th>
                <th className="p-3">Reason / Note</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {logs.map((l) => (
                <tr key={l._id}>
                  <td className="p-3 text-xs text-slate-500 whitespace-nowrap">
                    {new Date(l.createdAt).toLocaleString()}
                  </td>
                  <td className="p-3">
                    <div className="font-medium text-slate-900">{l.actor?.name || 'System'}</div>
                    <div className="text-[11px] text-slate-500">{l.actorRole}</div>
                  </td>
                  <td className="p-3 font-mono text-xs font-semibold text-brand-700">{l.action}</td>
                  <td className="p-3 text-xs">
                    {l.entityType} ({l.entityId})
                  </td>
                  <td className="p-3 text-xs text-slate-600">{l.reason || '—'}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {meta.totalPages > 1 && (
        <div className="flex justify-end gap-2">
          <button
            type="button"
            disabled={page <= 1}
            onClick={() => setPage((p) => p - 1)}
            className="px-3 py-1.5 rounded-lg border border-slate-300 text-sm bg-white disabled:opacity-40"
          >
            Prev
          </button>
          <button
            type="button"
            disabled={page >= meta.totalPages}
            onClick={() => setPage((p) => p + 1)}
            className="px-3 py-1.5 rounded-lg border border-slate-300 text-sm bg-white disabled:opacity-40"
          >
            Next
          </button>
        </div>
      )}
    </div>
  );
}
