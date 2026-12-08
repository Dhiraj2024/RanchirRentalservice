import { memo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  CalendarCheck,
  Check,
  ChevronLeft,
  ChevronRight,
  Eye,
  MapPin,
  ShoppingBag,
  Star,
  Users
} from 'lucide-react';
import { useVisitCart } from '../../../context/VisitCartContext.jsx';
import { optimizeImageUrl } from '../../../utils/imageUrl.js';

const STATUS_BADGE = {
  AVAILABLE: 'bg-emerald-50 text-emerald-700 border-emerald-200',
  VISIT: 'bg-blue-50 text-blue-700 border-blue-200',
  BOOKED: 'bg-rose-50 text-rose-700 border-rose-200',
  UPCOMING: 'bg-amber-50 text-amber-700 border-amber-200',
  UNAVAILABLE: 'bg-slate-100 text-slate-600 border-slate-200'
};

export const PropertyCard = memo(function PropertyCard({ property }) {
  const images = property.images || [];
  const [imgIdx, setImgIdx] = useState(0);
  const { hasInCart, addToCart, removeFromCart } = useVisitCart();
  const inCart = hasInCart(property._id);

  const prevImage = (e) => {
    e.preventDefault();
    setImgIdx((prev) => (prev === 0 ? images.length - 1 : prev - 1));
  };

  const nextImage = (e) => {
    e.preventDefault();
    setImgIdx((prev) => (prev === images.length - 1 ? 0 : prev + 1));
  };

  const currentImg = optimizeImageUrl(images[imgIdx]?.url, 720);

  return (
    <article className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm hover:shadow-md transition-shadow flex flex-col">
      <div className="relative min-h-[12rem] bg-slate-100 overflow-hidden flex items-center justify-center">
        {currentImg ? (
          <img
            src={currentImg}
            alt={property.name}
            loading="lazy"
            decoding="async"
            className="w-full h-auto max-h-80 object-contain"
          />
        ) : (
          <div className="w-full h-48 flex items-center justify-center text-slate-400 text-sm">
            No image uploaded
          </div>
        )}

        {images.length > 1 && (
          <>
            <button
              type="button"
              onClick={prevImage}
              aria-label="Previous image"
              className="absolute left-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-black/50 text-white flex items-center justify-center hover:bg-black/70"
            >
              <ChevronLeft className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={nextImage}
              aria-label="Next image"
              className="absolute right-2 top-1/2 -translate-y-1/2 w-7 h-7 rounded-full bg-black/50 text-white flex items-center justify-center hover:bg-black/70"
            >
              <ChevronRight className="w-4 h-4" />
            </button>
          </>
        )}

        <span
          className={`absolute top-3 left-3 text-xs font-semibold px-2.5 py-1 rounded-full border ${
            STATUS_BADGE[property.availabilityStatus] || STATUS_BADGE.AVAILABLE
          }`}
        >
          {property.availabilityStatus}
        </span>

        {property.isFeatured && (
          <span className="absolute top-3 right-3 text-xs font-semibold px-2.5 py-1 rounded-full bg-amber-400 text-slate-900">
            Featured
          </span>
        )}
      </div>

      <div className="p-4 flex-1 flex flex-col gap-3">
        <div className="flex items-start justify-between gap-2">
          <div>
            <h3 className="font-bold text-slate-900 text-base leading-snug line-clamp-1">
              {property.name}
            </h3>
            <p className="text-xs text-slate-500 flex items-center gap-1 mt-1">
              <MapPin className="w-3.5 h-3.5 text-brand-600" />
              <span>{property.locality?.name || 'Ranchi'}</span>
              <span>•</span>
              <span>{property.propertyType?.name}</span>
            </p>
          </div>
          <div className="inline-flex items-center gap-1 text-xs font-semibold bg-amber-50 text-amber-700 px-2 py-1 rounded-lg shrink-0">
            <Star className="w-3.5 h-3.5 fill-amber-400 text-amber-400" />
            {property.reviewCount > 0 ? (
              <>
                <span>{Number(property.rating).toFixed(1)}</span>
                <span className="text-[10px] font-normal text-amber-700/80">
                  ({property.reviewCount})
                </span>
              </>
            ) : (
              <span>New</span>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-1.5 text-xs text-slate-600">
          <Users className="w-3.5 h-3.5 text-slate-400" />
          {(property.suitableFor || []).map((s) => (
            <span key={s._id} className="bg-slate-100 px-2 py-0.5 rounded-md">
              {s.name}
            </span>
          ))}
        </div>

        <div className="flex flex-wrap gap-1.5">
          {(property.amenities || []).slice(0, 4).map((a) => (
            <span
              key={a._id}
              className="text-[11px] font-medium text-brand-700 bg-brand-50 px-2 py-0.5 rounded-md"
            >
              {a.name}
            </span>
          ))}
          {(property.amenities || []).length > 4 && (
            <span className="text-[11px] text-slate-500 px-1.5 py-0.5">
              +{property.amenities.length - 4} more
            </span>
          )}
        </div>

        <div className="mt-auto pt-3 border-t border-slate-100">
          <div className="flex items-baseline justify-between mb-3">
            <div>
              <span className="text-xl font-bold text-slate-900">
                ₹{Number(property.pricePerDay).toLocaleString('en-IN')}
              </span>
              <span className="text-xs text-slate-500"> / day</span>
            </div>
            <span className="text-[11px] text-slate-500">
              {property.checkInTime} – {property.checkOutTime}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2">
            <Link
              to={`/properties/${property._id}`}
              className="inline-flex items-center justify-center gap-1 py-2 px-2 rounded-lg border border-slate-300 text-xs font-semibold text-slate-700 hover:bg-slate-50"
            >
              <Eye className="w-3.5 h-3.5 shrink-0" />
              <span>Details</span>
            </Link>
            <button
              type="button"
              onClick={() => (inCart ? removeFromCart(property._id) : addToCart(property))}
              className={`inline-flex items-center justify-center gap-1 py-2 px-2 rounded-lg border text-xs font-semibold transition ${
                inCart
                  ? 'bg-emerald-50 border-emerald-300 text-emerald-700'
                  : 'bg-amber-50 border-amber-200 text-amber-800 hover:bg-amber-100'
              }`}
            >
              {inCart ? (
                <>
                  <Check className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">In Cart</span>
                </>
              ) : (
                <>
                  <ShoppingBag className="w-3.5 h-3.5 shrink-0" />
                  <span className="truncate">Add to Visit Cart</span>
                </>
              )}
            </button>
            <Link
              to={`/bookings/new/${property._id}`}
              className="inline-flex items-center justify-center gap-1 py-2 px-2 rounded-lg bg-brand-600 text-xs font-semibold text-white hover:bg-brand-700"
            >
              <CalendarCheck className="w-3.5 h-3.5 shrink-0" />
              <span>Book Now</span>
            </Link>
          </div>
        </div>
      </div>
    </article>
  );
});
