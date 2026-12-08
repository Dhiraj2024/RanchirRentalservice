import { useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import { ArrowRight, MapPin, Star } from 'lucide-react';
import heroRoomImg from '../assets/images/hero-room.jpg';
import { api } from '../services/api.js';
import { useLocalities } from '../queries/useMasterData.js';
import { usePublicProperties } from '../queries/useProperties.js';
import { PropertyCard } from '../features/properties/components/PropertyCard.jsx';
import { PropertyFilters } from '../features/properties/components/PropertyFilters.jsx';
import { Loader } from '../components/common/Loader.jsx';

const INITIAL_FILTERS = {
  q: '',
  locality: '',
  propertyType: '',
  suitableFor: '',
  amenities: [],
  minPrice: '',
  maxPrice: '',
  sort: 'newest',
  page: 1,
  limit: 9
};

export default function HomePage() {
  const [searchParams] = useSearchParams();
  const [filters, setFilters] = useState({
    ...INITIAL_FILTERS,
    locality: searchParams.get('locality') || ''
  });

  const { data: localities = [] } = useLocalities();
  const { data: propertiesPayload, isLoading } = usePublicProperties(filters);
  const { data: featuredReviews = [] } = useQuery({
    queryKey: ['reviews', 'featured'],
    staleTime: 5 * 60_000,
    queryFn: async () => (await api.get('/reviews/featured')).data.data
  });

  const properties = propertiesPayload?.data || [];
  const meta = propertiesPayload?.meta || { page: 1, totalPages: 1 };

  const selectLocality = (localityId) => {
    setFilters((prev) => ({
      ...prev,
      locality: prev.locality === localityId ? '' : localityId,
      page: 1
    }));
    document.getElementById('property-listings')?.scrollIntoView({ behavior: 'smooth' });
  };

  return (
    <div className="space-y-12 pb-16">
      {/* Splash Section */}
      <section className="relative min-h-[420px] sm:min-h-[500px] flex items-center">
        <img
          src={heroRoomImg}
          alt="Furnished rental room in Ranchi"
          decoding="async"
          fetchPriority="high"
          className="absolute inset-0 w-full h-full object-cover"
        />
        <div className="absolute inset-0 bg-gradient-to-r from-slate-950/80 via-slate-900/65 to-slate-900/35" />

        <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 text-white w-full">
          <div className="max-w-2xl space-y-5">
            <span className="inline-block px-3 py-1 rounded-full bg-white/15 backdrop-blur text-xs font-semibold tracking-wide uppercase">
              Verified Rooms, Flats &amp; Hostels in Ranchi
            </span>
            <h1 className="text-3xl sm:text-5xl font-extrabold leading-tight">
              More Than Just a Room, It&apos;s Where Memories Begin.
            </h1>
            <p className="text-slate-200 text-sm sm:text-base max-w-xl">
              Discover verified stays across Lalpur, Kokar, Bariatu, Morabadi, and more. Schedule guided visits or book your room by the day with transparent pricing.
            </p>
            <div className="flex flex-wrap gap-3 pt-2">
              <a
                href="#property-listings"
                className="inline-flex items-center gap-2 rounded-xl bg-brand-600 hover:bg-brand-700 px-5 py-3 text-sm font-semibold text-white transition"
              >
                Explore Rooms
                <ArrowRight className="w-4 h-4" />
              </a>
              <Link
                to="/properties"
                className="inline-flex items-center rounded-xl bg-white/15 hover:bg-white/25 backdrop-blur px-5 py-3 text-sm font-semibold text-white transition"
              >
                All Filters
              </Link>
            </div>
          </div>
        </div>
      </section>

      {/* Property Listings immediately below Splash */}
      <section id="property-listings" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-2">
          <div>
            <h2 className="text-2xl font-bold text-slate-900">Available Properties</h2>
            <p className="text-sm text-slate-500">
              Filter by locality, property type, amenities, or daily budget.
            </p>
          </div>
          <Link to="/properties" className="text-sm font-semibold text-brand-600 hover:underline">
            View Full Catalogue &rarr;
          </Link>
        </div>

        <PropertyFilters
          filters={filters}
          onChange={setFilters}
          onReset={() => setFilters(INITIAL_FILTERS)}
        />

        {isLoading ? (
          <Loader label="Loading Ranchi properties..." />
        ) : properties.length === 0 ? (
          <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-slate-500">
            No properties match your selected filters right now.
          </div>
        ) : (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {properties.map((property) => (
                <PropertyCard key={property._id} property={property} />
              ))}
            </div>

            {meta.totalPages > 1 && (
              <div className="flex items-center justify-center gap-2 pt-4">
                <button
                  type="button"
                  disabled={meta.page <= 1}
                  onClick={() => setFilters((f) => ({ ...f, page: f.page - 1 }))}
                  className="px-3.5 py-1.5 rounded-lg border border-slate-300 text-sm font-medium disabled:opacity-40 bg-white"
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
                  className="px-3.5 py-1.5 rounded-lg border border-slate-300 text-sm font-medium disabled:opacity-40 bg-white"
                >
                  Next
                </button>
              </div>
            )}
          </>
        )}
      </section>

      {/* Locality Section */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-5">
        <div>
          <h2 className="text-2xl font-bold text-slate-900">Browse by Locality</h2>
          <p className="text-sm text-slate-500">
            Click any Ranchi neighbourhood to view available rooms and flats there.
          </p>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 sm:gap-4">
          {localities.map((loc) => {
            const active = filters.locality === loc._id;
            return (
              <button
                key={loc._id}
                type="button"
                onClick={() => selectLocality(loc._id)}
                className={`text-left p-4 rounded-2xl border transition flex flex-col justify-between gap-2 ${
                  active
                    ? 'bg-brand-600 text-white border-brand-600 shadow-sm'
                    : 'bg-white text-slate-900 border-slate-200 hover:border-brand-300 hover:shadow-sm'
                }`}
              >
                <div className="flex items-center justify-between">
                  <MapPin className={`w-4 h-4 ${active ? 'text-white' : 'text-brand-600'}`} />
                  <span
                    className={`text-xs font-semibold px-2 py-0.5 rounded-full ${
                      active ? 'bg-white/20 text-white' : 'bg-slate-100 text-slate-600'
                    }`}
                  >
                    {loc.propertyCount ?? 0}
                  </span>
                </div>
                <span className="font-semibold text-sm">{loc.name}</span>
              </button>
            );
          })}
        </div>
      </section>

      {featuredReviews.length > 0 && (
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-5">
          <div>
            <h2 className="text-2xl font-bold text-slate-900">What Our Tenants Say</h2>
            <p className="text-sm text-slate-500">Verified reviews from Ranchi Rental Service stays.</p>
          </div>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">
            {featuredReviews.map((r) => (
              <div key={r._id} className="bg-white rounded-2xl border border-slate-200 p-5 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-bold text-slate-900 text-sm">{r.user?.name}</span>
                  <span className="inline-flex items-center gap-1 text-xs font-semibold text-amber-600">
                    <Star className="w-3.5 h-3.5 fill-amber-400" /> {r.rating}
                  </span>
                </div>
                <p className="text-xs text-slate-500">{r.property?.name}</p>
                <p className="text-sm text-slate-700">{r.comment}</p>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
