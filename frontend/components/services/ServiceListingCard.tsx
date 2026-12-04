'use client';

import React from 'react';
import Link from 'next/link';
import { Clock, MapPin, ShieldCheck, Truck, Wrench } from 'lucide-react';
import {
  deliverySummary,
  formatServicePrice,
  resolveServiceMediaUrl,
  ServiceListing,
} from '@/lib/api/services';
import { VerificationStatusPill } from './ProviderCard';

export function ServiceListingCard({
  listing,
  hideProvider,
}: {
  listing: ServiceListing;
  hideProvider?: boolean;
}) {
  const thumb = listing.images?.length ? resolveServiceMediaUrl(listing.images[0]) : null;
  const locationText = listing.area ? `${listing.area}, ${listing.city}` : listing.city;

  return (
    <article className="svc-provider-card" data-testid={`service-listing-${listing.id}`}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 11 }}>
        {thumb ? (
          <div
            style={{
              width: '100%',
              height: 150,
              borderRadius: 12,
              overflow: 'hidden',
              border: '1px solid #e2e8f0',
              background: '#f8fafc',
            }}
          >
            <img
              src={thumb}
              alt={listing.title}
              style={{ width: '100%', height: '100%', objectFit: 'cover', display: 'block' }}
            />
          </div>
        ) : null}

        <div className="svc-badge-row">
          {listing.category ? (
            <span className="svc-chip">
              <Wrench size={11} />
              <span>{listing.category.name}</span>
            </span>
          ) : null}
          {listing.provider ? (
            <VerificationStatusPill status={listing.provider.verification_status} />
          ) : null}
        </div>

        <div>
          <h3 className="svc-provider-title">{listing.title}</h3>
          <p
            style={{
              margin: '6px 0 0',
              fontSize: '0.86rem',
              color: '#475569',
              lineHeight: 1.5,
              display: '-webkit-box',
              WebkitLineClamp: 2,
              WebkitBoxOrient: 'vertical',
              overflow: 'hidden',
            }}
          >
            {listing.description}
          </p>
        </div>

        {listing.supported_ev_types?.length ? (
          <div className="svc-chip-list">
            {listing.supported_ev_types.slice(0, 3).map((ev) => (
              <span key={ev} className="svc-chip">
                {ev}
              </span>
            ))}
          </div>
        ) : null}

        <div className="svc-meta-grid">
          <div className="svc-meta-item" title={locationText}>
            <MapPin size={14} />
            <span>{locationText}</span>
          </div>
          <div className="svc-meta-item">
            <Truck size={14} />
            <span>{deliverySummary(listing)}</span>
          </div>
          {listing.duration_minutes ? (
            <div className="svc-meta-item">
              <Clock size={14} />
              <span>~{listing.duration_minutes} mins</span>
            </div>
          ) : null}
          {!hideProvider && listing.provider ? (
            <div className="svc-meta-item" title={listing.provider.display_name}>
              <ShieldCheck size={14} />
              <span>{listing.provider.display_name}</span>
            </div>
          ) : null}
        </div>
      </div>

      <div className="svc-card-footer">
        <div>
          <span style={{ display: 'block', fontSize: '0.73rem', color: '#64748b' }}>
            {listing.pricing_type.replace('_', ' ')}
          </span>
          <span className="svc-price-tag">
            {formatServicePrice(listing.pricing_type, listing.price)}
          </span>
        </div>
        <Link href={`/services/${listing.provider_id}?service=${listing.id}`} className="mp-btn-outline">
          Inspect service
        </Link>
      </div>
    </article>
  );
}
