import { useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Copy, MessageCircle, Phone, Share2, UserCheck, X } from 'lucide-react';
import { api } from '../../../services/api.js';
import { Loader } from '../../../components/common/Loader.jsx';

const OWNER_SHARE_FIELDS = [
  { key: 'ownerName', label: 'Owner Name' },
  { key: 'ownerMobile', label: 'Owner Mobile' },
  { key: 'ownerProfession', label: 'Owner Profession' },
  { key: 'propertyName', label: 'Property Name' },
  { key: 'locality', label: 'Locality' },
  { key: 'propertyType', label: 'Property Type' },
  { key: 'suitableFor', label: 'Suitable For' },
  { key: 'amenities', label: 'Amenities' },
  { key: 'pricePerDay', label: 'Daily Price' },
  { key: 'timings', label: 'Check-in / Check-out Timings' },
  { key: 'availabilityStatus', label: 'Availability Status' },
  { key: 'propertyLink', label: 'Property Link' }
];

const DEFAULT_SELECTED_FIELDS = OWNER_SHARE_FIELDS.reduce((acc, f) => {
  acc[f.key] = true;
  return acc;
}, {});

export default function AdminBrokerContactsPage() {
  const [selectedIds, setSelectedIds] = useState([]);
  const [ownerShareProps, setOwnerShareProps] = useState([]);
  const [selectedFields, setSelectedFields] = useState(DEFAULT_SELECTED_FIELDS);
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

  const sharePublicSelected = async () => {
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

  const openOwnerShareModal = (items) => {
    setSelectedFields({ ...DEFAULT_SELECTED_FIELDS });
    setOwnerShareProps(items);
  };

  const formattedOwnerShareText = useMemo(() => {
    if (!ownerShareProps.length) return '';
    const origin = window.location.origin;

    return ownerShareProps
      .map((p) => {
        const lines = [];
        if (selectedFields.propertyName && p.name) lines.push(`Property: ${p.name}`);
        if (selectedFields.ownerName && p.owner?.name) lines.push(`Owner Name: ${p.owner.name}`);
        if (selectedFields.ownerMobile && p.owner?.mobile)
          lines.push(`Owner Mobile: ${p.owner.mobile}`);
        if (selectedFields.ownerProfession && p.owner?.profession)
          lines.push(`Owner Profession: ${p.owner.profession}`);
        if (selectedFields.locality && p.locality?.name)
          lines.push(`Locality: ${p.locality.name}`);
        if (selectedFields.propertyType && p.propertyType?.name)
          lines.push(`Type: ${p.propertyType.name}`);
        if (selectedFields.suitableFor && (p.suitableFor || []).length)
          lines.push(`Suitable For: ${p.suitableFor.map((s) => s.name).join(', ')}`);
        if (selectedFields.amenities && (p.amenities || []).length)
          lines.push(`Amenities: ${p.amenities.map((a) => a.name).join(', ')}`);
        if (selectedFields.pricePerDay && p.pricePerDay)
          lines.push(`Daily Price: ₹${p.pricePerDay}/day`);
        if (selectedFields.timings && (p.checkInTime || p.checkOutTime))
          lines.push(`Timings: ${p.checkInTime} – ${p.checkOutTime}`);
        if (selectedFields.availabilityStatus && p.availabilityStatus)
          lines.push(`Status: ${p.availabilityStatus}`);
        if (selectedFields.propertyLink) lines.push(`Link: ${origin}/properties/${p._id}`);
        return lines.join('\n');
      })
      .filter(Boolean)
      .join('\n\n---\n\n');
  }, [ownerShareProps, selectedFields]);

  const copyOwnerShare = async () => {
    if (!formattedOwnerShareText) return;
    await navigator.clipboard.writeText(formattedOwnerShareText);
    setNotice('Selected owner contact details copied to clipboard.');
    setOwnerShareProps([]);
  };

  const webShareOwner = async () => {
    if (!formattedOwnerShareText) return;
    if (navigator.share) {
      await navigator.share({
        title: 'Owner Contact Details — Ranchi Rental Service',
        text: formattedOwnerShareText
      });
      setOwnerShareProps([]);
    } else {
      await copyOwnerShare();
    }
  };

  if (isLoading) return <Loader />;

  const selectedPropertiesList = properties.filter((p) => selectedIds.includes(p._id));

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Owner &amp; Broker Contact Directory</h1>
          <p className="text-sm text-slate-500">
            Private owner contacts, selectable owner contact sharing, and public property link sharing.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            disabled={!selectedIds.length}
            onClick={() => openOwnerShareModal(selectedPropertiesList)}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-amber-600 text-white text-sm font-semibold disabled:opacity-40"
          >
            <UserCheck className="w-4 h-4" />
            Share Owner Contact ({selectedIds.length})
          </button>
          <button
            type="button"
            disabled={!selectedIds.length}
            onClick={sharePublicSelected}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-brand-600 text-white text-sm font-semibold disabled:opacity-40"
          >
            <Share2 className="w-4 h-4" />
            Share Public Only ({selectedIds.length})
          </button>
        </div>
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
              <th className="p-3 text-right">Actions</th>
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
                <td className="p-3 text-right space-x-1.5 whitespace-nowrap">
                  <a
                    href={`tel:${p.owner?.mobile}`}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-blue-50 text-blue-700 text-xs font-semibold"
                  >
                    <Phone className="w-3.5 h-3.5" /> Call
                  </a>
                  <a
                    href={`https://wa.me/91${String(p.owner?.mobile || '').replace(/\D/g, '')}`}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-50 text-emerald-700 text-xs font-semibold"
                  >
                    <MessageCircle className="w-3.5 h-3.5" /> WhatsApp
                  </a>
                  <button
                    type="button"
                    onClick={() => openOwnerShareModal([p])}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-amber-50 text-amber-800 text-xs font-semibold hover:bg-amber-100"
                  >
                    <Share2 className="w-3.5 h-3.5" /> Share Info
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {ownerShareProps.length > 0 && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h2 className="font-bold text-slate-900">Share Owner Contact Information</h2>
                <p className="text-xs text-slate-500">
                  Select or deselect individual fields before sharing ({ownerShareProps.length}{' '}
                  selected).
                </p>
              </div>
              <button type="button" onClick={() => setOwnerShareProps([])}>
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex items-center justify-between text-xs">
              <span className="font-semibold text-slate-700">Fields to Include:</span>
              <div className="space-x-3">
                <button
                  type="button"
                  onClick={() => setSelectedFields({ ...DEFAULT_SELECTED_FIELDS })}
                  className="text-brand-600 font-semibold hover:underline"
                >
                  Select All
                </button>
                <button
                  type="button"
                  onClick={() =>
                    setSelectedFields(
                      OWNER_SHARE_FIELDS.reduce((acc, f) => ({ ...acc, [f.key]: false }), {})
                    )
                  }
                  className="text-slate-500 font-semibold hover:underline"
                >
                  Deselect All
                </button>
              </div>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
              {OWNER_SHARE_FIELDS.map((field) => (
                <label
                  key={field.key}
                  className="flex items-center gap-2 p-2 rounded-lg border border-slate-200 text-xs cursor-pointer hover:bg-slate-50"
                >
                  <input
                    type="checkbox"
                    checked={Boolean(selectedFields[field.key])}
                    onChange={(e) =>
                      setSelectedFields((prev) => ({
                        ...prev,
                        [field.key]: e.target.checked
                      }))
                    }
                  />
                  <span>{field.label}</span>
                </label>
              ))}
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-600 mb-1">
                Preview Message
              </label>
              <textarea
                readOnly
                rows={7}
                value={formattedOwnerShareText || 'Select at least one field above.'}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-slate-50 text-xs font-mono"
              />
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                disabled={!formattedOwnerShareText}
                onClick={copyOwnerShare}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-slate-900 text-white text-xs font-semibold disabled:opacity-40"
              >
                <Copy className="w-3.5 h-3.5" />
                Copy
              </button>
              <a
                href={`https://wa.me/?text=${encodeURIComponent(formattedOwnerShareText)}`}
                target="_blank"
                rel="noreferrer"
                className={`inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-xs font-semibold ${
                  !formattedOwnerShareText ? 'pointer-events-none opacity-40' : ''
                }`}
              >
                <MessageCircle className="w-3.5 h-3.5" />
                WhatsApp
              </a>
              <button
                type="button"
                disabled={!formattedOwnerShareText}
                onClick={webShareOwner}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand-600 text-white text-xs font-semibold disabled:opacity-40"
              >
                <Share2 className="w-3.5 h-3.5" />
                Share
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
