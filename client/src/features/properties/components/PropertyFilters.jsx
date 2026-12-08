import { useEffect, useState } from 'react';
import { Search, SlidersHorizontal, X } from 'lucide-react';
import {
  useAmenities,
  useLocalities,
  usePropertyTypes,
  useSuitableFor
} from '../../../queries/useMasterData.js';
import { useDebouncedValue } from '../../../hooks/useDebouncedValue.js';

export function PropertyFilters({ filters, onChange, onReset }) {
  const { data: localities = [] } = useLocalities();
  const { data: propertyTypes = [] } = usePropertyTypes();
  const { data: suitableForList = [] } = useSuitableFor();
  const { data: amenities = [] } = useAmenities();

  const [searchInput, setSearchInput] = useState(filters.q || '');
  const debouncedSearch = useDebouncedValue(searchInput, 300);

  useEffect(() => {
    setSearchInput(filters.q || '');
  }, [filters.q]);

  useEffect(() => {
    if (debouncedSearch !== (filters.q || '')) {
      onChange({ ...filters, q: debouncedSearch, page: 1 });
    }
  }, [debouncedSearch]);

  const toggleAmenity = (id) => {
    const current = filters.amenities || [];
    const next = current.includes(id)
      ? current.filter((x) => x !== id)
      : [...current, id];
    onChange({ ...filters, amenities: next, page: 1 });
  };

  return (
    <div className="bg-white rounded-2xl border border-slate-200 p-4 sm:p-5 space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
        <div className="relative lg:col-span-2">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-3" />
          <input
            type="text"
            value={searchInput}
            onChange={(e) => setSearchInput(e.target.value)}
            placeholder="Search room, flat, hostel, or keyword..."
            className="w-full pl-9 pr-3 py-2 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-brand-500"
          />
        </div>

        <select
          value={filters.locality || ''}
          onChange={(e) => onChange({ ...filters, locality: e.target.value, page: 1 })}
          className="px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
        >
          <option value="">All Localities</option>
          {localities.map((loc) => (
            <option key={loc._id} value={loc._id}>
              {loc.name}
            </option>
          ))}
        </select>

        <select
          value={filters.propertyType || ''}
          onChange={(e) => onChange({ ...filters, propertyType: e.target.value, page: 1 })}
          className="px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
        >
          <option value="">All Property Types</option>
          {propertyTypes.map((pt) => (
            <option key={pt._id} value={pt._id}>
              {pt.name}
            </option>
          ))}
        </select>

        <select
          value={filters.suitableFor || ''}
          onChange={(e) => onChange({ ...filters, suitableFor: e.target.value, page: 1 })}
          className="px-3 py-2 rounded-lg border border-slate-300 text-sm bg-white"
        >
          <option value="">Suitable For (All)</option>
          {suitableForList.map((sf) => (
            <option key={sf._id} value={sf._id}>
              {sf.name}
            </option>
          ))}
        </select>
      </div>

      <div className="flex flex-wrap items-center gap-3 pt-1">
        {/* <div className="flex items-center gap-2 text-xs font-medium text-slate-600">
          <SlidersHorizontal className="w-3.5 h-3.5" />
          <span>Price/day:</span>
          <input
            type="number"
            min="0"
            placeholder="Min ₹"
            value={filters.minPrice || ''}
            onChange={(e) => onChange({ ...filters, minPrice: e.target.value, page: 1 })}
            className="w-20 px-2 py-1 rounded-md border border-slate-300 text-xs"
          />
          <span>–</span>
          <input
            type="number"
            min="0"
            placeholder="Max ₹"
            value={filters.maxPrice || ''}
            onChange={(e) => onChange({ ...filters, maxPrice: e.target.value, page: 1 })}
            className="w-20 px-2 py-1 rounded-md border border-slate-300 text-xs"
          />
        </div> */}

        <select
          value={filters.sort || 'newest'}
          onChange={(e) => onChange({ ...filters, sort: e.target.value, page: 1 })}
          className="px-2.5 py-1 rounded-md border border-slate-300 text-xs bg-white"
        >
          <option value="newest">Sort: Featured &amp; Newest</option>
          <option value="price_asc">Price: Low to High</option>
          <option value="price_desc">Price: High to Low</option>
          <option value="rating_desc">Rating: Highest</option>
        </select>

        <button
          type="button"
          onClick={onReset}
          className="ml-auto inline-flex items-center gap-1 text-xs font-semibold text-slate-600 hover:text-red-600"
        >
          <X className="w-3.5 h-3.5" />
          Reset Filters
        </button>
      </div>

      {amenities.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 pt-2 border-t border-slate-100">
          <span className="text-xs font-medium text-slate-500 mr-1">Amenities:</span>
          {amenities.map((a) => {
            const active = (filters.amenities || []).includes(a._id);
            return (
              <button
                key={a._id}
                type="button"
                onClick={() => toggleAmenity(a._id)}
                className={`px-2.5 py-1 rounded-full text-xs font-medium border transition ${
                  active
                    ? 'bg-brand-600 text-white border-brand-600'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
                }`}
              >
                {a.name}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
