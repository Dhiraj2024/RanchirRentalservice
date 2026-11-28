import { useState } from 'react';
import { Download } from 'lucide-react';
import { api } from '../../../services/api.js';

const CATEGORIES = [
  { key: 'customers', label: 'Customers' },
  { key: 'properties', label: 'Properties' },
  { key: 'visits', label: 'Property Visits' },
  { key: 'bookings', label: 'Room Bookings' },
  { key: 'visit-payments', label: 'Visit Payments' },
  { key: 'room-payments', label: 'Room Payments' },
  { key: 'refunds', label: 'Refunds' },
  { key: 'reviews', label: 'Reviews' },
  { key: 'notifications', label: 'Notifications' },
  { key: 'complete', label: 'Complete Application Backup' }
];

const RANGES = [
  { key: 'today', label: 'Today' },
  { key: 'yesterday', label: 'Yesterday' },
  { key: 'last7', label: 'Last 7 Days' },
  { key: 'last30', label: 'Last 30 Days' },
  { key: 'month', label: 'Current Month' },
  { key: 'custom', label: 'Custom Date Range' },
  { key: 'all', label: 'All Records' }
];

export default function AdminReportsPage() {
  const [type, setType] = useState('bookings');
  const [range, setRange] = useState('all');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [downloading, setDownloading] = useState('');
  const [error, setError] = useState('');

  const handleDownload = async (format) => {
    setError('');
    setDownloading(format);
    try {
      const res = await api.get('/admin/reports/export', {
        params: {
          type,
          format,
          range,
          ...(range === 'custom' ? { from, to } : {})
        },
        responseType: 'blob'
      });

      const disposition = res.headers['content-disposition'] || '';
      const match = disposition.match(/filename="([^"]+)"/);
      const filename = match ? match[1] : `${type}_export.${format}`;

      const url = URL.createObjectURL(res.data);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (err) {
      setError(err.message || 'Export failed');
    } finally {
      setDownloading('');
    }
  };

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Backup &amp; Reports</h1>
        <p className="text-sm text-slate-500">
          Export Excel-ready CSV/XLSX reports or structured JSON complete backups with date filters.
        </p>
      </div>

      {error && (
        <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-2.5 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-5">
        <div className="grid sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">
              Export Category
            </label>
            <select
              value={type}
              onChange={(e) => setType(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm bg-white"
            >
              {CATEGORIES.map((c) => (
                <option key={c.key} value={c.key}>
                  {c.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-600 mb-1">Date Filter</label>
            <select
              value={range}
              onChange={(e) => setRange(e.target.value)}
              className="w-full px-3 py-2.5 rounded-xl border border-slate-300 text-sm bg-white"
            >
              {RANGES.map((r) => (
                <option key={r.key} value={r.key}>
                  {r.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        {range === 'custom' && (
          <div className="grid sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">From Date</label>
              <input
                type="date"
                value={from}
                onChange={(e) => setFrom(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">To Date</label>
              <input
                type="date"
                value={to}
                onChange={(e) => setTo(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>
          </div>
        )}

        <div className="flex flex-wrap gap-3 pt-2">
          {type !== 'complete' && (
            <button
              type="button"
              disabled={Boolean(downloading)}
              onClick={() => handleDownload('csv')}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700 disabled:opacity-60"
            >
              <Download className="w-4 h-4" />
              {downloading === 'csv' ? 'Exporting CSV...' : 'Download CSV (Excel)'}
            </button>
          )}
          <button
            type="button"
            disabled={Boolean(downloading)}
            onClick={() => handleDownload('xlsx')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-brand-600 text-white text-sm font-semibold hover:bg-brand-700 disabled:opacity-60"
          >
            <Download className="w-4 h-4" />
            {downloading === 'xlsx' ? 'Exporting XLSX...' : 'Download XLSX (Excel)'}
          </button>
          <button
            type="button"
            disabled={Boolean(downloading)}
            onClick={() => handleDownload('json')}
            className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-slate-900 text-white text-sm font-semibold hover:bg-slate-800 disabled:opacity-60"
          >
            <Download className="w-4 h-4" />
            {downloading === 'json' ? 'Exporting JSON...' : 'Download JSON Backup'}
          </button>
        </div>
      </div>
    </div>
  );
}
