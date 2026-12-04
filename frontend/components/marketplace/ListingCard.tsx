'use client';

import Link from 'next/link';
import { CarFront, Eye, Heart, MapPin, Package, Sparkles } from 'lucide-react';
import {
  conditionLabel,
  formatPkr,
  resolveListingImageUrl,
  statusLabel,
  type MarketplaceListing,
} from '@/lib/api/marketplace';

function primaryListingImage(listing: MarketplaceListing) {
  if (!listing.images?.length) return null;
  return listing.images.find(img => img.is_primary) || listing.images[0];
}

function summarySpecs(listing: MarketplaceListing): string[] {
  const chips: string[] = [];
  if (listing.listing_type === 'vehicle' && listing.vehicle_spec) {
    const v = listing.vehicle_spec;
    if (v.model_year) chips.push(String(v.model_year));
    if (v.range_km != null) chips.push(`${v.range_km} km range`);
    if (v.battery_capacity_kwh != null) chips.push(`${v.battery_capacity_kwh} kWh`);
    if (v.motor_power_kw != null && chips.length < 3) chips.push(`${v.motor_power_kw} kW`);
  } else if (listing.listing_type === 'part' && listing.part_spec) {
    if (listing.brand) chips.push(listing.brand);
    if (listing.part_spec.compatibility) {
      const comp = listing.part_spec.compatibility;
      chips.push(comp.length > 26 ? `${comp.slice(0, 24)}…` : comp);
    }
    chips.push(`Qty ${listing.part_spec.quantity}`);
  } else if (listing.brand) {
    chips.push(listing.brand);
  }
  return chips.slice(0, 3);
}

export function ListingCard({
  listing,
  favorited = false,
  favoriteBusy = false,
  onToggleFavorite,
  showStatus = false,
}: {
  listing: MarketplaceListing;
  favorited?: boolean;
  favoriteBusy?: boolean;
  onToggleFavorite?: (listingId: number, currentlyFavorited: boolean) => void;
  showStatus?: boolean;
}) {
  const primary = primaryListingImage(listing);
  const imageUrl = primary ? resolveListingImageUrl(primary) : null;
  const specs = summarySpecs(listing);

  return (
    <article className="mp-card">
      <div className="mp-card-media">
        <Link href={`/marketplace/${listing.id}`} aria-label={`View ${listing.title}`}>
          {imageUrl ? (
            <img
              src={imageUrl}
              alt={primary?.alt_text || listing.title}
              loading="lazy"
              decoding="async"
            />
          ) : (
            <div className="mp-card-placeholder">
              {listing.listing_type === 'vehicle' ? (
                <CarFront size={42} strokeWidth={1.5} aria-hidden="true" />
              ) : (
                <Package size={42} strokeWidth={1.5} aria-hidden="true" />
              )}
            </div>
          )}
        </Link>
        <div className="mp-card-badges">
          {listing.is_featured && (
            <span className="badge amber">
              <Sparkles size={11} aria-hidden="true" /> Featured
            </span>
          )}
          <span className="badge gray">{conditionLabel(listing.condition)}</span>
          {showStatus && listing.status !== 'ACTIVE' && (
            <span className="badge blue">{statusLabel(listing.status)}</span>
          )}
        </div>
        {onToggleFavorite && (
          <button
            type="button"
            className="mp-card-fav"
            aria-label={favorited ? 'Remove from favorites' : 'Save to favorites'}
            aria-pressed={favorited}
            disabled={favoriteBusy}
            onClick={() => onToggleFavorite(listing.id, favorited)}
          >
            <Heart size={17} fill={favorited ? 'currentColor' : 'none'} aria-hidden="true" />
          </button>
        )}
      </div>

      <div className="mp-card-body">
        <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8, alignItems: 'baseline' }}>
          <strong className="mp-card-price">{formatPkr(listing.price)}</strong>
          {listing.category && (
            <small style={{ color: 'var(--muted)', fontSize: 12, fontWeight: 700 }}>
              {listing.category.name}
            </small>
          )}
        </div>

        <h3 className="mp-card-title">
          <Link href={`/marketplace/${listing.id}`}>{listing.title}</Link>
        </h3>

        {specs.length > 0 && (
          <div className="mp-card-specs">
            {specs.map(item => (
              <span key={item}>{item}</span>
            ))}
          </div>
        )}

        <div className="mp-card-foot">
          <span>
            <MapPin size={13} aria-hidden="true" />
            {[listing.area, listing.city].filter(Boolean).join(', ')}
          </span>
          <span>
            <Eye size={13} aria-hidden="true" />
            {listing.views_count}
          </span>
        </div>
      </div>
    </article>
  );
}

export function ListingGridSkeleton({ count = 6 }: { count?: number }) {
  return (
    <div className="mp-listing-grid" aria-busy="true" aria-label="Loading marketplace listings">
      {Array.from({ length: count }).map((_, idx) => (
        <div key={idx} className="mp-card" aria-hidden="true">
          <div className="mp-card-media mp-skeleton-box" style={{ borderRadius: 0 }} />
          <div className="mp-card-body">
            <div className="mp-skeleton-box" style={{ height: 22, width: '48%' }} />
            <div className="mp-skeleton-box" style={{ height: 18, width: '90%' }} />
            <div style={{ display: 'flex', gap: 6 }}>
              <div className="mp-skeleton-box" style={{ height: 24, width: 70 }} />
              <div className="mp-skeleton-box" style={{ height: 24, width: 82 }} />
            </div>
            <div className="mp-skeleton-box" style={{ height: 14, width: '60%', marginTop: 8 }} />
          </div>
        </div>
      ))}
    </div>
  );
}
