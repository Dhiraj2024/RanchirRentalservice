import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import {
  ArrowLeft,
  ArrowRight,
  CalendarOff,
  Edit3,
  MessageCircle,
  Phone,
  Plus,
  Share2,
  Star,
  Trash2,
  Upload,
  X
} from 'lucide-react';
import { api } from '../../../services/api.js';
import {
  useAmenities,
  useLocalities,
  useOwnerProfessions,
  usePropertyTypes,
  useSuitableFor
} from '../../../queries/useMasterData.js';
import { Loader } from '../../../components/common/Loader.jsx';
import { useDebouncedValue } from '../../../hooks/useDebouncedValue.js';
import { optimizeImageUrl } from '../../../utils/imageUrl.js';
import {
  isValidIndianMobile,
  MOBILE_VALIDATION_MESSAGE,
  sanitizeMobileInput
} from '../../../utils/mobileValidation.js';

const EMPTY_FORM = {
  name: '',
  locality: '',
  propertyType: '',
  suitableFor: [],
  amenities: [],
  images: [],
  description: '',
  rating: 4.5,
  pricePerDay: '',
  checkInTime: '6:00 AM',
  checkOutTime: '6:00 PM',
  availabilityStatus: 'AVAILABLE',
  isFeatured: false,
  owner: {
    name: '',
    mobile: '',
    profession: ''
  }
};

const SHARE_FIELD_OPTIONS = [
  { key: 'name', label: 'Property Name', defaultChecked: true },
  { key: 'locality', label: 'Locality', defaultChecked: true },
  { key: 'propertyType', label: 'Property Type', defaultChecked: true },
  { key: 'suitableFor', label: 'Suitable For', defaultChecked: true },
  { key: 'amenities', label: 'Amenities', defaultChecked: false },
  { key: 'pricePerDay', label: 'Daily Price', defaultChecked: false },
  { key: 'timings', label: 'Check-in / Check-out Timings', defaultChecked: false },
  { key: 'availabilityStatus', label: 'Availability Status', defaultChecked: false },
  { key: 'url', label: 'Property Link', defaultChecked: true }
];

const DEFAULT_SHARE_FIELDS = Object.fromEntries(
  SHARE_FIELD_OPTIONS.map((f) => [f.key, f.defaultChecked])
);

const formatShareText = (items, fields) =>
  items
    .map((p) => {
      const lines = [];
      if (fields.name && p.name) lines.push(`Property: ${p.name}`);
      if (fields.locality && p.locality) lines.push(`Locality: ${p.locality}`);
      if (fields.propertyType && p.propertyType) lines.push(`Property Type: ${p.propertyType}`);
      if (fields.suitableFor) {
        lines.push(`Suitable For: ${p.suitableFor?.length ? p.suitableFor.join(', ') : 'All'}`);
      }
      if (fields.amenities) {
        lines.push(`Amenities: ${p.amenities?.length ? p.amenities.join(', ') : 'None listed'}`);
      }
      if (fields.pricePerDay && p.pricePerDay !== undefined) {
        lines.push(`Daily Price: ₹${p.pricePerDay}/day`);
      }
      if (fields.timings && (p.checkInTime || p.checkOutTime)) {
        lines.push(
          `Timings: Check-in ${p.checkInTime || '—'} / Check-out ${p.checkOutTime || '—'}`
        );
      }
      if (fields.availabilityStatus && p.availabilityStatus) {
        lines.push(`Availability Status: ${p.availabilityStatus}`);
      }
      if (fields.url && p.url) lines.push(`Property Link: ${p.url}`);
      return lines.join('\n');
    })
    .filter(Boolean)
    .join('\n\n');

export default function AdminPropertiesPage() {
  const qc = useQueryClient();
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const debouncedSearch = useDebouncedValue(search, 300);
  const [localityFilter, setLocalityFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [modalOpen, setModalOpen] = useState(false);
  const [shareModalOpen, setShareModalOpen] = useState(false);
  const [shareFields, setShareFields] = useState(() => ({ ...DEFAULT_SHARE_FIELDS }));
  const [sharing, setSharing] = useState(false);
  const [blockedModalProp, setBlockedModalProp] = useState(null);
  const [blockedRanges, setBlockedRanges] = useState([]);
  const [newRange, setNewRange] = useState({ from: '', to: '', reason: 'Unavailable' });
  const [editingId, setEditingId] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [selectedIds, setSelectedIds] = useState([]);
  const [uploading, setUploading] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const { data: localities = [] } = useLocalities();
  const { data: propertyTypes = [] } = usePropertyTypes();
  const { data: suitableForList = [] } = useSuitableFor();
  const { data: amenities = [] } = useAmenities();
  const { data: ownerProfessions = [] } = useOwnerProfessions();

  const { data, isLoading } = useQuery({
    queryKey: ['admin', 'properties', page, debouncedSearch, localityFilter, statusFilter],
    queryFn: async () =>
      (
        await api.get('/admin/properties', {
          params: {
            page,
            limit: 15,
            q: debouncedSearch || undefined,
            locality: localityFilter || undefined,
            status: statusFilter || undefined
          }
        })
      ).data
  });

  const saveBlockedDatesMutation = useMutation({
    mutationFn: ({ id, ranges }) =>
      api.put(`/admin/properties/${id}/blocked-dates`, { blockedRanges: ranges }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin', 'properties'] });
      setBlockedModalProp(null);
      setNotice('Blocked dates updated.');
    },
    onError: (err) => setError(err.message)
  });

  const saveMutation = useMutation({
    mutationFn: async (payload) => {
      if (editingId) {
        return api.put(`/admin/properties/${editingId}`, payload);
      }
      return api.post('/admin/properties', payload);
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin', 'properties'] });
      qc.invalidateQueries({ queryKey: ['properties'] });
      setModalOpen(false);
      setEditingId(null);
      setForm(EMPTY_FORM);
      setNotice('Property saved successfully.');
    },
    onError: (err) => setError(err.message)
  });

  const deleteMutation = useMutation({
    mutationFn: (id) => api.delete(`/admin/properties/${id}`),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin', 'properties'] });
      qc.invalidateQueries({ queryKey: ['properties'] });
      qc.invalidateQueries({ queryKey: ['localities'] });
      qc.invalidateQueries({ queryKey: ['admin', 'stats'] });
      setNotice('Property deleted.');
    },
    onError: (err) => setError(err.message)
  });

  const statusMutation = useMutation({
    mutationFn: ({ id, availabilityStatus }) =>
      api.patch(`/admin/properties/${id}/status`, { availabilityStatus }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin', 'properties'] })
  });

  const featuredMutation = useMutation({
    mutationFn: ({ id, isFeatured }) =>
      api.patch(`/admin/properties/${id}/featured`, { isFeatured }),
    onSuccess: () => qc.invalidateQueries({ queryKey: ['admin', 'properties'] })
  });

  const openCreate = () => {
    setEditingId(null);
    setForm({
      ...EMPTY_FORM,
      locality: localities[0]?._id || '',
      propertyType: propertyTypes[0]?._id || '',
      owner: {
        name: '',
        mobile: '',
        profession: ownerProfessions[0]?.name || 'Uncle'
      }
    });
    setError('');
    setModalOpen(true);
  };

  const openEdit = (p) => {
    setEditingId(p._id);
    setForm({
      name: p.name || '',
      locality: p.locality?._id || '',
      propertyType: p.propertyType?._id || '',
      suitableFor: (p.suitableFor || []).map((s) => s._id),
      amenities: (p.amenities || []).map((a) => a._id),
      images: p.images || [],
      description: p.description || '',
      rating: p.rating ?? 4.5,
      pricePerDay: p.pricePerDay || '',
      checkInTime: p.checkInTime || '6:00 AM',
      checkOutTime: p.checkOutTime || '6:00 PM',
      availabilityStatus: p.availabilityStatus || 'AVAILABLE',
      isFeatured: Boolean(p.isFeatured),
      owner: {
        name: p.owner?.name || '',
        mobile: p.owner?.mobile || '',
        profession: p.owner?.profession || ''
      }
    });
    setError('');
    setModalOpen(true);
  };

  const handleFileUpload = async (e) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    setError('');
    setUploading(true);
    try {
      const fd = new FormData();
      files.forEach((f) => fd.append('images', f));
      const res = await api.post('/admin/uploads/images', fd, {
        headers: { 'Content-Type': 'multipart/form-data' }
      });
      const uploaded = res.data.data.map((img, i) => ({
        ...img,
        order: form.images.length + i
      }));
      setForm((prev) => ({ ...prev, images: [...prev.images, ...uploaded] }));
    } catch (err) {
      setError(err.message);
    } finally {
      setUploading(false);
    }
  };

  const moveImage = (index, dir) => {
    const next = [...form.images];
    const target = index + dir;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    setForm((prev) => ({
      ...prev,
      images: next.map((img, i) => ({ ...img, order: i }))
    }));
  };

  const removeImage = (index) => {
    setForm((prev) => ({
      ...prev,
      images: prev.images.filter((_, i) => i !== index).map((img, i) => ({ ...img, order: i }))
    }));
  };

  const toggleIdInArray = (field, id) => {
    setForm((prev) => {
      const exists = prev[field].includes(id);
      return {
        ...prev,
        [field]: exists ? prev[field].filter((x) => x !== id) : [...prev[field], id]
      };
    });
  };

  const handleShareSelected = () => {
    if (!selectedIds.length) return;
    setError('');
    setShareFields({ ...DEFAULT_SHARE_FIELDS });
    setShareModalOpen(true);
  };

  const executeShare = async (preferCopyOnly = false) => {
    if (!selectedIds.length) return;
    const hasSelectedField = Object.values(shareFields).some(Boolean);
    if (!hasSelectedField) {
      setError('Select at least one property field to share.');
      return;
    }

    setSharing(true);
    setError('');
    try {
      const res = await api.post('/admin/properties/share-links', { propertyIds: selectedIds });
      const items = res.data.data || [];
      const text = formatShareText(items, shareFields);

      if (!preferCopyOnly && navigator.share) {
        await navigator.share({ title: 'Ranchi Rental Service Properties', text });
      } else {
        await navigator.clipboard.writeText(text);
        setNotice(`Copied selected share details for ${items.length} property(s).`);
      }
      setShareModalOpen(false);
    } catch (err) {
      if (err?.name !== 'AbortError') {
        setError(err.message || 'Failed to share property details');
      }
    } finally {
      setSharing(false);
    }
  };

  const properties = data?.data || [];
  const meta = data?.meta || { page: 1, totalPages: 1 };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Manage Properties</h1>
          <p className="text-sm text-slate-500">
            Add, edit, upload images, and manage private owner details.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {selectedIds.length > 0 && (
            <button
              type="button"
              onClick={handleShareSelected}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-emerald-600 text-white text-sm font-semibold hover:bg-emerald-700"
            >
              <Share2 className="w-4 h-4" />
              Share Selected ({selectedIds.length})
            </button>
          )}
          <button
            type="button"
            onClick={openCreate}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-brand-600 text-white text-sm font-semibold hover:bg-brand-700"
          >
            <Plus className="w-4 h-4" />
            Add Property
          </button>
        </div>
      </div>

      {notice && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-2.5 text-sm text-emerald-700">
          {notice}
        </div>
      )}
      {error && (
        <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-2.5 text-sm text-red-700">
          {error}
        </div>
      )}

      <div className="bg-white rounded-2xl border border-slate-200 p-4 flex flex-wrap gap-3">
        <input
          type="text"
          value={search}
          onChange={(e) => {
            setSearch(e.target.value);
            setPage(1);
          }}
          placeholder="Search by property name, owner name, or mobile..."
          className="w-full sm:w-72 px-3.5 py-2 rounded-lg border border-slate-300 text-sm"
        />
        <select
          value={localityFilter}
          onChange={(e) => {
            setLocalityFilter(e.target.value);
            setPage(1);
          }}
          className="px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
        >
          <option value="">All Localities</option>
          {localities.map((l) => (
            <option key={l._id} value={l._id}>
              {l.name}
            </option>
          ))}
        </select>
        <select
          value={statusFilter}
          onChange={(e) => {
            setStatusFilter(e.target.value);
            setPage(1);
          }}
          className="px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
        >
          <option value="">All Statuses</option>
          {['AVAILABLE', 'VISIT', 'BOOKED', 'UPCOMING', 'UNAVAILABLE'].map((st) => (
            <option key={st} value={st}>
              {st}
            </option>
          ))}
        </select>
      </div>

      {isLoading ? (
        <Loader />
      ) : (
        <div className="bg-white rounded-2xl border border-slate-200 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead className="bg-slate-50 border-b border-slate-200 text-xs uppercase text-slate-500">
              <tr>
                <th className="p-3">Share</th>
                <th className="p-3">Property</th>
                <th className="p-3">Locality / Type</th>
                <th className="p-3">Owner (Private)</th>
                <th className="p-3">Pricing &amp; Timings</th>
                <th className="p-3">Status</th>
                <th className="p-3">Featured</th>
                <th className="p-3 text-right">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {properties.map((p) => (
                <tr key={p._id} className="hover:bg-slate-50/70">
                  <td className="p-3">
                    <input
                      type="checkbox"
                      checked={selectedIds.includes(p._id)}
                      onChange={() =>
                        setSelectedIds((prev) =>
                          prev.includes(p._id)
                            ? prev.filter((x) => x !== p._id)
                            : [...prev, p._id]
                        )
                      }
                    />
                  </td>
                  <td className="p-3">
                    <div className="flex items-center gap-3">
                      <img
                        src={optimizeImageUrl(p.images?.[0]?.url, 160) || 'https://placehold.co/80x60?text=Room'}
                        alt=""
                        loading="lazy"
                        decoding="async"
                        className="w-16 h-12 rounded-lg object-contain bg-slate-100 shrink-0"
                      />
                      <div>
                        <div className="font-semibold text-slate-900">{p.name}</div>
                        <div className="text-xs text-slate-500">
                          {(p.suitableFor || []).map((s) => s.name).join(', ')}
                        </div>
                      </div>
                    </div>
                  </td>
                  <td className="p-3">
                    <div className="font-medium text-slate-800">{p.locality?.name}</div>
                    <div className="text-xs text-slate-500">{p.propertyType?.name}</div>
                  </td>
                  <td className="p-3">
                    <div className="font-medium text-slate-900">{p.owner?.name}</div>
                    <div className="text-xs text-slate-500">
                      {p.owner?.profession} • {p.owner?.mobile}
                    </div>
                    <div className="flex gap-1.5 mt-1">
                      <a
                        href={`tel:${p.owner?.mobile}`}
                        className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded bg-blue-50 text-blue-700"
                      >
                        <Phone className="w-3 h-3" /> Call
                      </a>
                      <a
                        href={`https://wa.me/91${String(p.owner?.mobile || '').replace(/\D/g, '')}`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-[11px] px-2 py-0.5 rounded bg-emerald-50 text-emerald-700"
                      >
                        <MessageCircle className="w-3 h-3" /> WA
                      </a>
                    </div>
                  </td>
                  <td className="p-3">
                    <div className="font-semibold text-slate-900">₹{p.pricePerDay}/day</div>
                    <div className="text-xs text-slate-500">
                      {p.checkInTime} – {p.checkOutTime}
                    </div>
                  </td>
                  <td className="p-3">
                    <select
                      value={p.availabilityStatus}
                      onChange={(e) =>
                        statusMutation.mutate({ id: p._id, availabilityStatus: e.target.value })
                      }
                      className="px-2 py-1 rounded-lg border border-slate-300 text-xs bg-white"
                    >
                      {['AVAILABLE', 'VISIT', 'BOOKED', 'UPCOMING', 'UNAVAILABLE'].map((st) => (
                        <option key={st} value={st}>
                          {st}
                        </option>
                      ))}
                    </select>
                  </td>
                  <td className="p-3">
                    <button
                      type="button"
                      onClick={() =>
                        featuredMutation.mutate({ id: p._id, isFeatured: !p.isFeatured })
                      }
                      className={`p-1.5 rounded-lg border ${
                        p.isFeatured
                          ? 'bg-amber-50 border-amber-300 text-amber-600'
                          : 'bg-white border-slate-200 text-slate-400'
                      }`}
                    >
                      <Star className={`w-4 h-4 ${p.isFeatured ? 'fill-amber-400' : ''}`} />
                    </button>
                  </td>
                  <td className="p-3 text-right">
                    <div className="inline-flex gap-1.5">
                      <button
                        type="button"
                        onClick={() => {
                          setBlockedModalProp(p);
                          setBlockedRanges(p.blockedRanges || []);
                          setNewRange({ from: '', to: '', reason: 'Unavailable' });
                        }}
                        className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-amber-700"
                        title="Manage Blocked Dates"
                      >
                        <CalendarOff className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => openEdit(p)}
                        className="p-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700"
                        title="Edit"
                      >
                        <Edit3 className="w-4 h-4" />
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          if (window.confirm(`Delete "${p.name}"?`)) {
                            deleteMutation.mutate(p._id);
                          }
                        }}
                        className="p-1.5 rounded-lg border border-red-200 hover:bg-red-50 text-red-600"
                        title="Delete"
                      >
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
              {properties.length === 0 && (
                <tr>
                  <td colSpan="8" className="p-8 text-center text-slate-500">
                    No properties added yet.
                  </td>
                </tr>
              )}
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

      {modalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-3xl w-full max-h-[90vh] overflow-y-auto p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="text-lg font-bold text-slate-900">
                {editingId ? 'Edit Property' : 'Add New Property'}
              </h2>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!isValidIndianMobile(form.owner.mobile)) {
                  setError(`Owner Mobile: ${MOBILE_VALIDATION_MESSAGE}`);
                  return;
                }
                saveMutation.mutate({
                  ...form,
                  pricePerDay: Number(form.pricePerDay),
                  rating: Number(form.rating)
                });
              }}
              className="space-y-4"
            >
              <div className="grid sm:grid-cols-3 gap-3 bg-slate-50 p-3.5 rounded-xl border border-slate-200">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Owner Name (Private)
                  </label>
                  <input
                    required
                    value={form.owner.name}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, owner: { ...p.owner, name: e.target.value } }))
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Owner Mobile (Private)
                  </label>
                  <input
                    type="tel"
                    inputMode="numeric"
                    maxLength={10}
                    pattern="[6-9][0-9]{9}"
                    title={MOBILE_VALIDATION_MESSAGE}
                    placeholder="10-digit Indian mobile"
                    required
                    value={form.owner.mobile}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        owner: { ...p.owner, mobile: sanitizeMobileInput(e.target.value) }
                      }))
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Owner Profession (Private)
                  </label>
                  <select
                    required
                    value={form.owner.profession}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, owner: { ...p.owner, profession: e.target.value } }))
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                  >
                    <option value="">Select</option>
                    {ownerProfessions.map((op) => (
                      <option key={op._id} value={op.name}>
                        {op.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2">
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Property / Hotel Name
                  </label>
                  <input
                    required
                    value={form.name}
                    onChange={(e) => setForm((p) => ({ ...p, name: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Locality
                  </label>
                  <select
                    required
                    value={form.locality}
                    onChange={(e) => setForm((p) => ({ ...p, locality: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                  >
                    <option value="">Select locality</option>
                    {localities.map((l) => (
                      <option key={l._id} value={l._id}>
                        {l.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="grid sm:grid-cols-4 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Property Type
                  </label>
                  <select
                    required
                    value={form.propertyType}
                    onChange={(e) => setForm((p) => ({ ...p, propertyType: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                  >
                    <option value="">Select type</option>
                    {propertyTypes.map((pt) => (
                      <option key={pt._id} value={pt._id}>
                        {pt.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Price Per Day (₹)
                  </label>
                  <input
                    type="number"
                    min="1"
                    required
                    value={form.pricePerDay}
                    onChange={(e) => setForm((p) => ({ ...p, pricePerDay: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Check-in Time
                  </label>
                  <input
                    required
                    value={form.checkInTime}
                    onChange={(e) => setForm((p) => ({ ...p, checkInTime: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Check-out Time
                  </label>
                  <input
                    required
                    value={form.checkOutTime}
                    onChange={(e) => setForm((p) => ({ ...p, checkOutTime: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Suitable For
                </label>
                <div className="flex flex-wrap gap-2">
                  {suitableForList.map((sf) => {
                    const active = form.suitableFor.includes(sf._id);
                    return (
                      <button
                        key={sf._id}
                        type="button"
                        onClick={() => toggleIdInArray('suitableFor', sf._id)}
                        className={`px-3 py-1 rounded-full text-xs font-medium border ${
                          active
                            ? 'bg-brand-600 text-white border-brand-600'
                            : 'bg-white text-slate-700 border-slate-300'
                        }`}
                      >
                        {sf.name}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">Amenities</label>
                <div className="flex flex-wrap gap-2">
                  {amenities.map((a) => {
                    const active = form.amenities.includes(a._id);
                    return (
                      <button
                        key={a._id}
                        type="button"
                        onClick={() => toggleIdInArray('amenities', a._id)}
                        className={`px-3 py-1 rounded-full text-xs font-medium border ${
                          active
                            ? 'bg-brand-600 text-white border-brand-600'
                            : 'bg-white text-slate-700 border-slate-300'
                        }`}
                      >
                        {a.name}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Description
                </label>
                <textarea
                  rows="3"
                  value={form.description}
                  onChange={(e) => setForm((p) => ({ ...p, description: e.target.value }))}
                  className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                />
              </div>

              <div className="grid sm:grid-cols-3 gap-3 items-center">
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">Rating</label>
                  <input
                    type="number"
                    step="0.1"
                    min="0"
                    max="5"
                    value={form.rating}
                    onChange={(e) => setForm((p) => ({ ...p, rating: e.target.value }))}
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Availability Status
                  </label>
                  <select
                    value={form.availabilityStatus}
                    onChange={(e) =>
                      setForm((p) => ({ ...p, availabilityStatus: e.target.value }))
                    }
                    className="w-full px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
                  >
                    {['AVAILABLE', 'VISIT', 'BOOKED', 'UPCOMING', 'UNAVAILABLE'].map((st) => (
                      <option key={st} value={st}>
                        {st}
                      </option>
                    ))}
                  </select>
                </div>
                <label className="flex items-center gap-2 text-sm font-medium text-slate-700 pt-5">
                  <input
                    type="checkbox"
                    checked={form.isFeatured}
                    onChange={(e) => setForm((p) => ({ ...p, isFeatured: e.target.checked }))}
                  />
                  Featured Property
                </label>
              </div>

              {/* Images Upload & Reorder */}
              <div className="space-y-2 border-t border-slate-100 pt-3">
                <label className="block text-xs font-semibold text-slate-600">
                  Property Images (Portrait &amp; landscape accepted — original aspect ratio preserved)
                </label>
                <label className="inline-flex items-center gap-2 px-4 py-2 rounded-lg border border-dashed border-slate-300 text-sm font-medium text-slate-700 cursor-pointer hover:bg-slate-50">
                  <Upload className="w-4 h-4" />
                  {uploading ? 'Uploading...' : 'Upload Images'}
                  <input
                    type="file"
                    multiple
                    accept="image/jpeg,image/png,image/webp,image/avif"
                    onChange={handleFileUpload}
                    className="hidden"
                  />
                </label>

                {form.images.length > 0 && (
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 pt-2">
                    {form.images.map((img, idx) => (
                      <div key={`${img.url}-${idx}`} className="relative rounded-xl border border-slate-200 overflow-hidden bg-slate-50">
                        <div className="h-28 bg-slate-100 flex items-center justify-center p-1">
                          <img
                            src={optimizeImageUrl(img.url, 320)}
                            alt=""
                            loading="lazy"
                            decoding="async"
                            className="max-w-full max-h-full object-contain"
                          />
                        </div>
                        <div className="flex items-center justify-between p-1 bg-white">
                          <button
                            type="button"
                            onClick={() => moveImage(idx, -1)}
                            disabled={idx === 0}
                            className="p-1 text-slate-600 disabled:opacity-30"
                          >
                            <ArrowLeft className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => removeImage(idx)}
                            className="p-1 text-red-600"
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                          <button
                            type="button"
                            onClick={() => moveImage(idx, 1)}
                            disabled={idx === form.images.length - 1}
                            className="p-1 text-slate-600 disabled:opacity-30"
                          >
                            <ArrowRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="flex justify-end gap-2 pt-3 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setModalOpen(false)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-sm font-medium"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saveMutation.isPending}
                  className="px-5 py-2 rounded-lg bg-brand-600 text-white text-sm font-semibold hover:bg-brand-700 disabled:opacity-60"
                >
                  {saveMutation.isPending ? 'Saving...' : 'Save Property'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {blockedModalProp && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-lg w-full p-6 space-y-4">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <h2 className="font-bold text-slate-900">
                Blocked Dates — {blockedModalProp.name}
              </h2>
              <button type="button" onClick={() => setBlockedModalProp(null)}>
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2">
              <input
                type="date"
                value={newRange.from}
                onChange={(e) => setNewRange((r) => ({ ...r, from: e.target.value }))}
                className="px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
              <input
                type="date"
                min={newRange.from}
                value={newRange.to}
                onChange={(e) => setNewRange((r) => ({ ...r, to: e.target.value }))}
                className="px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
              <input
                placeholder="Reason (e.g. Maintenance)"
                value={newRange.reason}
                onChange={(e) => setNewRange((r) => ({ ...r, reason: e.target.value }))}
                className="col-span-2 px-3 py-2 rounded-lg border border-slate-300 text-sm"
              />
              <button
                type="button"
                onClick={() => {
                  if (!newRange.from || !newRange.to || newRange.to < newRange.from) return;
                  setBlockedRanges((prev) => [...prev, { ...newRange }]);
                  setNewRange({ from: '', to: '', reason: 'Unavailable' });
                }}
                className="col-span-2 py-2 rounded-lg bg-slate-900 text-white text-xs font-semibold"
              >
                + Add Blocked Period
              </button>
            </div>

            <div className="space-y-2 max-h-48 overflow-y-auto">
              {blockedRanges.map((r, i) => (
                <div
                  key={`${r.from}-${r.to}-${i}`}
                  className="flex items-center justify-between px-3 py-2 rounded-lg bg-slate-50 text-xs"
                >
                  <span>
                    {r.from} to {r.to} ({r.reason})
                  </span>
                  <button
                    type="button"
                    onClick={() => setBlockedRanges((prev) => prev.filter((_, idx) => idx !== i))}
                    className="text-red-600 font-semibold"
                  >
                    Remove
                  </button>
                </div>
              ))}
              {blockedRanges.length === 0 && (
                <p className="text-xs text-slate-400 text-center py-2">No blocked periods set.</p>
              )}
            </div>

            <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setBlockedModalProp(null)}
                className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-medium"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() =>
                  saveBlockedDatesMutation.mutate({
                    id: blockedModalProp._id,
                    ranges: blockedRanges.map(({ from, to, reason }) => ({ from, to, reason }))
                  })
                }
                className="px-4 py-2 rounded-lg bg-brand-600 text-white text-xs font-semibold"
              >
                Save Blocked Dates
              </button>
            </div>
          </div>
        </div>
      )}

      {shareModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl max-w-md w-full p-5 space-y-4 shadow-xl">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <h2 className="font-bold text-slate-900">Share Property Details</h2>
                <p className="text-xs text-slate-500">
                  Select which fields to include for {selectedIds.length} selected property(s).
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShareModalOpen(false)}
                className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex items-center justify-between text-xs">
              <button
                type="button"
                onClick={() =>
                  setShareFields(
                    Object.fromEntries(SHARE_FIELD_OPTIONS.map((f) => [f.key, true]))
                  )
                }
                className="text-brand-600 font-semibold hover:underline"
              >
                Select All
              </button>
              <button
                type="button"
                onClick={() => setShareFields({ ...DEFAULT_SHARE_FIELDS })}
                className="text-slate-600 font-medium hover:underline"
              >
                Reset Defaults
              </button>
            </div>

            <div className="grid grid-cols-1 gap-2 max-h-72 overflow-y-auto pr-1">
              {SHARE_FIELD_OPTIONS.map((field) => (
                <label
                  key={field.key}
                  className="flex items-center gap-2.5 px-3 py-2 rounded-lg border border-slate-200 hover:bg-slate-50 cursor-pointer text-sm text-slate-800"
                >
                  <input
                    type="checkbox"
                    checked={Boolean(shareFields[field.key])}
                    onChange={() =>
                      setShareFields((prev) => ({
                        ...prev,
                        [field.key]: !prev[field.key]
                      }))
                    }
                    className="rounded border-slate-300 text-brand-600 focus:ring-brand-500"
                  />
                  <span>{field.label}</span>
                </label>
              ))}
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-3 border-t border-slate-100">
              <button
                type="button"
                onClick={() => setShareModalOpen(false)}
                className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-medium text-slate-700 hover:bg-slate-50"
              >
                Cancel
              </button>
              {typeof navigator !== 'undefined' && typeof navigator.share === 'function' && (
                <button
                  type="button"
                  disabled={sharing || !Object.values(shareFields).some(Boolean)}
                  onClick={() => executeShare(true)}
                  className="px-4 py-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-800 hover:bg-slate-50 disabled:opacity-50"
                >
                  {sharing ? 'Preparing...' : 'Copy Text'}
                </button>
              )}
              <button
                type="button"
                disabled={sharing || !Object.values(shareFields).some(Boolean)}
                onClick={() => executeShare(false)}
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-brand-600 text-white text-xs font-semibold hover:bg-brand-700 disabled:opacity-50"
              >
                <Share2 className="w-3.5 h-3.5" />
                {sharing ? 'Sharing...' : 'Share Selected'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
