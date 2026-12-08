import { useState } from 'react';
import { Link, useParams } from 'react-router-dom';
import { useQuery } from '@tanstack/react-query';
import {
  Calendar,
  Check,
  Clock,
  MapPin,
  Phone,
  Shield,
  ShoppingBag,
  Star,
  Users
} from 'lucide-react';
import { api } from '../../../services/api.js';
import { useVisitCart } from '../../../context/VisitCartContext.jsx';
import { usePublicSettings } from '../../../queries/useMasterData.js';
import { usePropertyAvailability, usePublicProperty } from '../../../queries/useProperties.js';
import { Loader } from '../../../components/common/Loader.jsx';
import { optimizeImageUrl } from '../../../utils/imageUrl.js';
import { PropertyReviewsSection } from '../../reviews/components/PropertyReviewsSection.jsx';

export default function PropertyDetailsPage() {
  const { id } = useParams();
  const { data: property, isLoading } = usePublicProperty(id);
  const { data: availability } = usePropertyAvailability(id);
  const { data: settings } = usePublicSettings();
  const [activeImage, setActiveImage] = useState(0);
  const { hasInCart, addToCart, removeFromCart, count } = useVisitCart();

  const adminPhone = settings?.contact?.phone || '';

  if (isLoading) return <Loader label="Loading property details..." />;
  if (!property) {
    return (
      <div className="max-w-3xl mx-auto px-4 py-16 text-center">
        <h1 className="text-xl font-bold text-slate-900">Property not found</h1>
        <Link to="/properties" className="text-sm text-brand-600 hover:underline mt-2 inline-block">
          Back to Properties
        </Link>
      </div>
    );
  }

  const images = property.images || [];

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-8">
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        <div className="lg:col-span-2 space-y-4">
          <div className="min-h-[16rem] rounded-2xl overflow-hidden bg-slate-100 border border-slate-200 flex items-center justify-center">
            {images[activeImage]?.url ? (
              <img
                src={optimizeImageUrl(images[activeImage].url, 1100)}
                alt={property.name}
                decoding="async"
                className="w-full h-auto max-h-[34rem] object-contain"
              />
            ) : (
              <div className="w-full h-64 flex items-center justify-center text-slate-400">
                No image uploaded
              </div>
            )}
          </div>

          {images.length > 1 && (
            <div className="flex gap-2 overflow-x-auto pb-1">
              {images.map((img, idx) => (
                <button
                  key={`${img.url}-${idx}`}
                  type="button"
                  onClick={() => setActiveImage(idx)}
                  className={`h-16 min-w-[3.5rem] max-w-[7rem] rounded-lg overflow-hidden border-2 shrink-0 bg-slate-100 flex items-center justify-center ${
                    activeImage === idx ? 'border-brand-600' : 'border-transparent'
                  }`}
                >
                  <img
                    src={optimizeImageUrl(img.url, 240)}
                    alt=""
                    loading="lazy"
                    decoding="async"
                    className="h-full w-auto max-w-full object-contain"
                  />
                </button>
              ))}
            </div>
          )}

          <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h1 className="text-2xl sm:text-3xl font-bold text-slate-900">{property.name}</h1>
                <p className="text-sm text-slate-600 flex items-center gap-1.5 mt-1">
                  <MapPin className="w-4 h-4 text-brand-600" />
                  <span>{property.locality?.name}</span>
                  <span>•</span>
                  <span>{property.propertyType?.name}</span>
                </p>
              </div>
              <div className="flex items-center gap-1.5 bg-amber-50 text-amber-700 px-3 py-1.5 rounded-xl font-semibold text-sm">
                <Star className="w-4 h-4 fill-amber-400 text-amber-400" />
                {property.reviewCount > 0 ? (
                  <>
                    <span>{Number(property.rating).toFixed(1)}</span>
                    <span className="text-xs font-normal text-amber-700/80">
                      ({property.reviewCount} {property.reviewCount === 1 ? 'review' : 'reviews'})
                    </span>
                  </>
                ) : (
                  <span className="text-xs">No ratings yet</span>
                )}
              </div>
            </div>

            <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
              {property.description || 'Verified accommodation managed through Ranchi Rental Service.'}
            </p>

            <div>
              <h2 className="text-sm font-semibold text-slate-900 mb-2 flex items-center gap-1.5">
                <Users className="w-4 h-4 text-slate-500" />
                Suitable For
              </h2>
              <div className="flex flex-wrap gap-2">
                {(property.suitableFor || []).map((s) => (
                  <span key={s._id} className="px-3 py-1 rounded-lg bg-slate-100 text-xs font-medium text-slate-800">
                    {s.name}
                  </span>
                ))}
              </div>
            </div>

            <div>
              <h2 className="text-sm font-semibold text-slate-900 mb-2">Amenities</h2>
              <div className="flex flex-wrap gap-2">
                {(property.amenities || []).map((a) => (
                  <span key={a._id} className="px-3 py-1 rounded-lg bg-brand-50 text-xs font-medium text-brand-700">
                    {a.name}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </div>

        <aside className="space-y-4">
          <div className="bg-white rounded-2xl border border-slate-200 p-6 space-y-5 sticky top-20">
            <div>
              <span className="text-xs font-semibold uppercase tracking-wider text-slate-500">
                Daily Pricing
              </span>
              <div className="flex items-baseline gap-1 mt-1">
                <span className="text-3xl font-extrabold text-slate-900">
                  ₹{Number(property.pricePerDay).toLocaleString('en-IN')}
                </span>
                <span className="text-sm text-slate-500">/ day</span>
              </div>
            </div>

            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3.5 space-y-2 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-slate-500 flex items-center gap-1.5">
                  <Clock className="w-4 h-4" /> Check-in Time
                </span>
                <span className="font-semibold text-slate-900">{property.checkInTime}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500 flex items-center gap-1.5">
                  <Clock className="w-4 h-4" /> Check-out Time
                </span>
                <span className="font-semibold text-slate-900">{property.checkOutTime}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500 flex items-center gap-1.5">
                  <Calendar className="w-4 h-4" /> Status
                </span>
                <span className="font-semibold text-brand-700">{property.availabilityStatus}</span>
              </div>
            </div>

            {availability &&
              ((availability.blockedRanges || []).length > 0 ||
                (availability.confirmedRanges || []).length > 0) && (
                <div className="rounded-xl bg-amber-50 border border-amber-200 p-3.5 text-xs text-amber-900 space-y-1">
                  <p className="font-semibold">Unavailable / Booked Dates:</p>
                  {[...(availability.blockedRanges || []), ...(availability.confirmedRanges || [])].map(
                    (r, i) => (
                      <div key={i}>
                        {r.from} to {r.to}
                      </div>
                    )
                  )}
                </div>
              )}

            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() =>
                  hasInCart(property._id) ? removeFromCart(property._id) : addToCart(property)
                }
                className={`w-full flex items-center justify-center gap-2 py-3 rounded-xl border font-semibold text-sm transition ${
                  hasInCart(property._id)
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
                    : 'bg-slate-50 border-slate-300 text-slate-800 hover:bg-slate-100'
                }`}
              >
                {hasInCart(property._id) ? (
                  <>
                    <Check className="w-4 h-4" />
                    In Visit Cart (Click to Remove)
                  </>
                ) : (
                  <>
                    <ShoppingBag className="w-4 h-4" />
                    Add to Visit Cart
                  </>
                )}
              </button>
              {count > 0 && (
                <Link
                  to="/visit-cart"
                  className="block w-full text-center py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold text-xs transition"
                >
                  Go to Visit Cart ({count} selected)
                </Link>
              )}
              <Link
                to={`/bookings/new/${property._id}`}
                className="block w-full text-center py-3 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-semibold text-sm transition"
              >
                Book Room Now
              </Link>
              {adminPhone && (
                <a
                  href={`tel:${adminPhone}`}
                  className="w-full inline-flex items-center justify-center gap-2 py-2.5 rounded-xl border border-slate-300 text-slate-800 hover:bg-slate-50 font-semibold text-sm transition"
                >
                  <Phone className="w-4 h-4 text-brand-600" />
                  Call Admin ({adminPhone})
                </a>
              )}
            </div>

            <div className="flex items-center gap-2 text-xs text-slate-500 pt-2 border-t border-slate-100">
              <Shield className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>Owner privacy protected. Visits and bookings are coordinated by Ranchi Rental Service.</span>
            </div>
          </div>
        </aside>
      </div>

      <PropertyReviewsSection propertyId={property._id} propertyName={property.name} />
    </div>
  );
}
