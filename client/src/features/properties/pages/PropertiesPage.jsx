import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { usePublicProperties } from '../../../queries/useProperties.js';
import { PropertyCard } from '../components/PropertyCard.jsx';
import { PropertyFilters } from '../components/PropertyFilters.jsx';
import { Loader } from '../../../components/common/Loader.jsx';

const DEFAULT_FILTERS = {
  q: '',
  locality: '',
  propertyType: '',
  suitableFor: '',
  amenities: [],
  minPrice: '',
  maxPrice: '',
  sort: 'newest',
  page: 1,
  limit: 12
};

export default function PropertiesPage() {
  const [searchParams] = useSearchParams();
  const [filters, setFilters] = useState({
    ...DEFAULT_FILTERS,
    locality: searchParams.get('locality') || ''
  });

  const { data, isLoading } = usePublicProperties(filters);
  const properties = data?.data || [];
  const meta = data?.meta || { page: 1, totalPages: 1 };

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">All Properties in Ranchi</h1>
        <p className="text-sm text-slate-500 mt-1">
          Find verified rooms, hostels, flats, and shared accommodations.
        </p>
      </div>

      <PropertyFilters
        filters={filters}
        onChange={setFilters}
        onReset={() => setFilters(DEFAULT_FILTERS)}
      />

      {isLoading ? (
        <Loader label="Fetching properties..." />
      ) : properties.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-slate-500">
          No properties found for these filters.
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {properties.map((p) => (
              <PropertyCard key={p._id} property={p} />
            ))}
          </div>

          {meta.totalPages > 1 && (
            <div className="flex items-center justify-center gap-3 pt-4">
              <button
                type="button"
                disabled={meta.page <= 1}
                onClick={() => setFilters((f) => ({ ...f, page: f.page - 1 }))}
                className="px-4 py-2 rounded-lg border border-slate-300 text-sm font-medium bg-white disabled:opacity-40"
              >
                Previous
              </button>
              <span className="text-sm text-slate-600">
                Page {meta.page} of {meta.totalPages}
              </span>
              <button
                type="button"
                disabled={meta.page >= meta.totalPages}
                onClick={() => setFilters((f) => ({ ...f, page: f.page + 1 }))}
                className="px-4 py-2 rounded-lg border border-slate-300 text-sm font-medium bg-white disabled:opacity-40"
              >
                Next
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}
