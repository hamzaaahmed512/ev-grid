'use client';

import React from 'react';
import Link from 'next/link';
import {
  AlertTriangle,
  Award,
  Clock,
  MapPin,
  ShieldAlert,
  ShieldCheck,
  Star,
  Truck,
  Wrench,
} from 'lucide-react';
import {
  deliverySummary,
  formatServicePrice,
  PublicServiceProvider,
  resolveServiceMediaUrl,
  verificationBadgeLabel,
} from '@/lib/api/services';

function initialsForName(name: string): string {
  const parts = (name || 'EV').trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return 'EV';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

export function VerificationStatusPill({ status }: { status: string }) {
  const label = verificationBadgeLabel(status);
  if (status === 'VERIFIED' || status === 'APPROVED') {
    return (
      <span className="svc-badge svc-badge-verified">
        <ShieldCheck size={13} />
        <span>{label}</span>
      </span>
    );
  }
  if (status === 'PENDING') {
    return (
      <span className="svc-badge svc-badge-pending">
        <Clock size={13} />
        <span>{label}</span>
      </span>
    );
  }
  if (status === 'REJECTED') {
    return (
      <span className="svc-badge svc-badge-rejected">
        <AlertTriangle size={13} />
        <span>{label}</span>
      </span>
    );
  }
  if (status === 'SUSPENDED') {
    return (
      <span className="svc-badge svc-badge-suspended">
        <ShieldAlert size={13} />
        <span>{label}</span>
      </span>
    );
  }
  return (
    <span className="svc-badge svc-badge-unverified">
      <span>{label}</span>
    </span>
  );
}

export function ProviderCard({
  provider,
  startingPrice,
}: {
  provider: PublicServiceProvider;
  startingPrice?: number | null;
}) {
  const avatarUrl = resolveServiceMediaUrl(provider.profile_image_url);
  const locationText = provider.area ? `${provider.area}, ${provider.city}` : provider.city;
  const ratingText =
    provider.reviews_count > 0
      ? `${provider.average_rating.toFixed(1)} (${provider.reviews_count})`
      : 'New specialist';

  return (
    <article className="svc-provider-card" data-testid={`provider-card-${provider.id}`}>
      <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
        <div className="svc-provider-head">
          <div className="svc-avatar">
            {avatarUrl ? (
              <img src={avatarUrl} alt={provider.display_name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
            ) : (
              <span>{initialsForName(provider.display_name)}</span>
            )}
          </div>
          <div style={{ minWidth: 0, flex: 1 }}>
            <h3 className="svc-provider-title">{provider.display_name}</h3>
            {provider.business_name ? (
              <p className="svc-provider-subtitle">{provider.business_name}</p>
            ) : null}
            <div className="svc-badge-row" style={{ marginTop: 8 }}>
              <VerificationStatusPill status={provider.verification_status} />
            </div>
          </div>
        </div>

        {provider.specializations.length > 0 ? (
          <div className="svc-chip-list">
            {provider.specializations.slice(0, 3).map((cat) => (
              <span key={cat.id} className="svc-chip">
                <Wrench size={11} />
                <span>{cat.name}</span>
              </span>
            ))}
            {provider.specializations.length > 3 ? (
              <span className="svc-chip">+{provider.specializations.length - 3} more</span>
            ) : null}
          </div>
        ) : null}

        {provider.bio ? (
          <p
            style={{
              margin: 0,
              fontSize: '0.86rem',
              color: '#475569',
              lineHeight: 1.5,
              display: '-webkit-box',
              WebkitLineClamp: 2,
              WebkitBoxOrient: 'vertical',
              overflow: 'hidden',
            }}
          >
            {provider.bio}
          </p>
        ) : null}

        <div className="svc-meta-grid">
          <div className="svc-meta-item" title={locationText}>
            <MapPin size={14} />
            <span>{locationText}</span>
          </div>
          <div className="svc-meta-item">
            <Award size={14} />
            <span>
              {provider.years_experience != null
                ? `${provider.years_experience}+ yrs exp.`
                : 'EV specialist'}
            </span>
          </div>
          <div className="svc-meta-item">
            <Star size={14} />
            <span>{ratingText}</span>
          </div>
          <div className="svc-meta-item" title={deliverySummary(provider)}>
            <Truck size={14} />
            <span>
              {provider.offers_workshop && provider.offers_onsite
                ? 'Workshop & On-site'
                : provider.offers_onsite || provider.is_mobile
                  ? 'On-site EV service'
                  : 'Workshop only'}
            </span>
          </div>
        </div>
      </div>

      <div className="svc-card-footer">
        <div>
          <span style={{ display: 'block', fontSize: '0.73rem', color: '#64748b' }}>
            {startingPrice != null ? 'Starting from' : 'Service pricing'}
          </span>
          <span className="svc-price-tag">
            {startingPrice != null
              ? formatServicePrice('STARTING_FROM', startingPrice)
              : 'View service rates'}
          </span>
        </div>
        <Link href={`/services/${provider.id}`} className="mp-btn-primary">
          View profile
        </Link>
      </div>
    </article>
  );
}

export function ProviderCardSkeleton() {
  return (
    <div className="svc-provider-card" aria-hidden="true">
      <div className="svc-provider-head">
        <div className="mp-skeleton-box" style={{ width: 58, height: 58, borderRadius: 14 }} />
        <div style={{ flex: 1 }}>
          <div className="mp-skeleton-box" style={{ width: '72%', height: 18, marginBottom: 8 }} />
          <div className="mp-skeleton-box" style={{ width: '48%', height: 14 }} />
        </div>
      </div>
      <div className="mp-skeleton-box" style={{ width: '100%', height: 34 }} />
      <div className="mp-skeleton-box" style={{ width: '85%', height: 16 }} />
      <div className="mp-skeleton-box" style={{ width: '100%', height: 38 }} />
    </div>
  );
}
