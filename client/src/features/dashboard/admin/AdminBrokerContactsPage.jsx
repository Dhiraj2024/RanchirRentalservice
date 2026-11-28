import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { MessageCircle, Phone, Share2 } from 'lucide-react';
import { api } from '../../../services/api.js';
import { Loader } from '../../../components/common/Loader.jsx';

export default function AdminBrokerContactsPage() {
  const [selectedIds, setSelectedIds] = useState([]);
  const [notice, setNotice] = useState('');

  const { data, isLoading } = useQuery({
    queryKey: ['admin', 'broker-contacts'],
    queryFn: async () => (await api.get('/admin/properties', { params: { limit: 100 } })).data
  });

  const properties = data?.data || [];

  const toggleAll = () => {
    if (selectedIds.length === properties.length) setSelectedIds([]);
    else setSelectedIds(properties.map((p) => p._id));
  };

  const shareSelected = async () => {
    if (!selectedIds.length) return;
    const res = await api.post('/admin/properties/share-links', { propertyIds: selectedIds });
    const text = res.data.data
      .map(
        (p) =>
          `${p.name} | ${p.locality} | ${p.propertyType} | ₹${p.pricePerDay}/day\n${p.url}`
      )
      .join('\n\n');

    if (navigator.share) {
      await navigator.share({ title: 'Ranchi Rental Service Properties', text });
    } else {
      await navigator.clipboard.writeText(text);
      setNotice(`Copied public-only details for ${res.data.data.length} selected property(s).`);
    }
  };

  if (isLoading) return <Loader />;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Owner &amp; Broker Contact Directory</h1>
          <p className="text-sm text-slate-500">
            Private owner contacts &amp; bulk public property sharing (private owner info is never shared).
          </p>
        </div>
        <button
          type="button"
          disabled={!selectedIds.length}
          onClick={shareSelected}
          className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-brand-600 text-white text-sm font-semibold disabled:opacity-40"
        >
          <Share2 className="w-4 h-4" />
          Share Selected Properties ({selectedIds.length})
        </button>
      </div>

      {notice && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-sm text-emerald-700">
          {notice}
        </div>
      )}

      <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
            <tr>
              <th className="p-3">
                <input
                  type="checkbox"
                  checked={properties.length > 0 && selectedIds.length === properties.length}
                  onChange={toggleAll}
                />
              </th>
              <th className="p-3">Property</th>
              <th className="p-3">Owner Name</th>
              <th className="p-3">Profession</th>
              <th className="p-3">Mobile</th>
              <th className="p-3">Daily Price</th>
              <th className="p-3">Status</th>
              <th className="p-3 text-right">Contact Owner</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {properties.map((p) => (
              <tr key={p._id}>
                <td className="p-3">
                  <input
                    type="checkbox"
                    checked={selectedIds.includes(p._id)}
                    onChange={() =>
                      setSelectedIds((prev) =>
                        prev.includes(p._id) ? prev.filter((x) => x !== p._id) : [...prev, p._id]
                      )
                    }
                  />
                </td>
                <td className="p-3">
                  <div className="font-semibold text-slate-900">{p.name}</div>
                  <div className="text-xs text-slate-500">
                    {p.locality?.name} • {p.propertyType?.name}
                  </div>
                </td>
                <td className="p-3 font-medium">{p.owner?.name}</td>
                <td className="p-3 text-xs">{p.owner?.profession}</td>
                <td className="p-3 font-mono text-xs">{p.owner?.mobile}</td>
                <td className="p-3 font-semibold">₹{p.pricePerDay}</td>
                <td className="p-3 text-xs">{p.availabilityStatus}</td>
                <td className="p-3 text-right space-x-2">
                  <a
                    href={`tel:${p.owner?.mobile}`}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 text-xs font-semibold"
                  >
                    <Phone className="w-3.5 h-3.5" /> Call Owner
                  </a>
                  <a
                    href={`https://wa.me/91${String(p.owner?.mobile || '').replace(/\D/g, '')}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 text-xs font-semibold"
                  >
                    <MessageCircle className="w-3.5 h-3.5" /> WhatsApp
                  </a>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}
