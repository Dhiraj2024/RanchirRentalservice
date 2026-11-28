import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { Plus, Trash2 } from 'lucide-react';
import { api } from '../../../services/api.js';

const MASTER_TABS = [
  { key: 'localities', label: 'Localities' },
  { key: 'property-types', label: 'Property Types' },
  { key: 'suitable-for', label: 'Suitable For' },
  { key: 'amenities', label: 'Amenities' },
  { key: 'owner-professions', label: 'Owner Professions' }
];

export default function AdminMasterDataPage() {
  const qc = useQueryClient();
  const [activeTab, setActiveTab] = useState('localities');
  const [newName, setNewName] = useState('');
  const [error, setError] = useState('');

  const { data: items = [] } = useQuery({
    queryKey: ['admin', 'master', activeTab],
    queryFn: async () => (await api.get(`/admin/master/${activeTab}`)).data.data
  });

  const createMutation = useMutation({
    mutationFn: (name) => api.post(`/admin/master/${activeTab}`, { name }),
    onSuccess: () => {
      setNewName('');
      setError('');
      qc.invalidateQueries({ queryKey: ['admin', 'master', activeTab] });
      qc.invalidateQueries({ queryKey: ['localities'] });
      qc.invalidateQueries({ queryKey: ['master'] });
    },
    onError: (err) => setError(err.message)
  });

  const toggleMutation = useMutation({
    mutationFn: ({ id, isActive }) =>
      api.put(`/admin/master/${activeTab}/${id}`, { isActive }),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['admin', 'master', activeTab] });
      qc.invalidateQueries({ queryKey: ['localities'] });
      qc.invalidateQueries({ queryKey: ['master'] });
    }
  });

  const deleteMutation = useMutation({
    mutationFn: (id) => api.delete(`/admin/master/${activeTab}/${id}`),
    onSuccess: () => {
      setError('');
      qc.invalidateQueries({ queryKey: ['admin', 'master', activeTab] });
      qc.invalidateQueries({ queryKey: ['localities'] });
      qc.invalidateQueries({ queryKey: ['master'] });
    },
    onError: (err) => setError(err.message)
  });

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-2xl font-bold text-slate-900">Master Data Management</h1>
        <p className="text-sm text-slate-500">
          Dynamically manage Ranchi localities, property types, suitable-for options, amenities, and owner professions.
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        {MASTER_TABS.map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => {
              setActiveTab(tab.key);
              setError('');
            }}
            className={`px-3.5 py-2 rounded-xl text-sm font-medium border transition ${
              activeTab === tab.key
                ? 'bg-brand-600 text-white border-brand-600'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {error && (
        <div className="rounded-xl bg-red-50 border border-red-200 px-4 py-2.5 text-sm text-red-700">
          {error}
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!newName.trim()) return;
          createMutation.mutate(newName.trim());
        }}
        className="flex gap-2 bg-white p-4 rounded-2xl border border-slate-200"
      >
        <input
          type="text"
          value={newName}
          onChange={(e) => setNewName(e.target.value)}
          placeholder={`Add new ${MASTER_TABS.find((t) => t.key === activeTab)?.label}...`}
          className="flex-1 px-3.5 py-2 rounded-lg border border-slate-300 text-sm"
        />
        <button
          type="submit"
          disabled={createMutation.isPending}
          className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-brand-600 text-white text-sm font-semibold hover:bg-brand-700"
        >
          <Plus className="w-4 h-4" />
          Add
        </button>
      </form>

      <div className="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100">
        {items.map((item) => (
          <div key={item._id} className="flex items-center justify-between px-4 py-3">
            <span className="font-medium text-sm text-slate-900">{item.name}</span>
            <div className="flex items-center gap-3">
              <button
                type="button"
                onClick={() => toggleMutation.mutate({ id: item._id, isActive: !item.isActive })}
                className={`text-xs font-semibold px-2.5 py-1 rounded-full ${
                  item.isActive
                    ? 'bg-emerald-50 text-emerald-700'
                    : 'bg-slate-100 text-slate-500'
                }`}
              >
                {item.isActive ? 'Active' : 'Inactive'}
              </button>
              <button
                type="button"
                onClick={() => deleteMutation.mutate(item._id)}
                className="p-1.5 rounded-lg text-red-600 hover:bg-red-50"
              >
                <Trash2 className="w-4 h-4" />
              </button>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
