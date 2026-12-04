'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  AlertTriangle,
  ArrowLeft,
  Award,
  CalendarClock,
  CheckCircle2,
  Clock,
  Globe,
  MapPin,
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
  ServiceListing,
  servicesApi,
  ServicesApiError,
} from '@/lib/api/services';
import { VerificationStatusPill } from './ProviderCard';
import { ServiceListingCard } from './ServiceListingCard';

export function ProviderProfileView({ providerId }: { providerId: number }) {
  const searchParams = useSearchParams();
  const highlightedServiceId = Number(searchParams?.get('service') || 0) || null;

  const [provider, setProvider] = useState<PublicServiceProvider | null>(null);
  const [listings, setListings] = useState<ServiceListing[]>([]);
  const [selectedServiceId, setSelectedServiceId] = useState<number | null>(highlightedServiceId);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadProfile = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [profileData, listingsPage] = await Promise.all([
        servicesApi.getPublicProvider(providerId),
        servicesApi.getProviderListings(providerId, 1, 50),
      ]);
      setProvider(profileData);
      setListings(listingsPage.items);
      if (highlightedServiceId) {
        setSelectedServiceId(highlightedServiceId);
      } else if (listingsPage.items.length > 0) {
        setSelectedServiceId(listingsPage.items[0].id);
      }
    } catch (err) {
      const msg =
        err instanceof ServicesApiError
          ? err.message
          : 'Could not load EV service provider profile.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [highlightedServiceId, providerId]);

  useEffect(() => {
    void loadProfile();
  }, [loadProfile]);

  if (loading) {
    return (
      <div className="mp-page">
        <div className="mp-wrap">
          <div className="mp-skeleton-box" style={{ height: 180, marginBottom: 22 }} />
          <div className="svc-profile-layout">
            <div className="mp-skeleton-box" style={{ height: 340 }} />
            <div className="mp-skeleton-box" style={{ height: 260 }} />
          </div>
        </div>
      </div>
    );
  }

  if (error || !provider) {
    return (
      <div className="mp-page">
        <div className="mp-wrap">
          <div className="mp-state-card" role="alert">
            <h3>EV specialist profile unavailable</h3>
            <p>{error || 'This provider profile could not be found or is pending verification.'}</p>
            <div style={{ display: 'flex', justifyContent: 'center', gap: 12 }}>
              <Link href="/services" className="mp-btn-primary">
                Back to EV Services
              </Link>
              <button type="button" className="mp-btn-outline" onClick={() => void loadProfile()}>
                Try again
              </button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  const avatarUrl = resolveServiceMediaUrl(provider.profile_image_url);
  const isVerified = provider.verification_status === 'VERIFIED';
  const selectedService = listings.find((l) => l.id === selectedServiceId) || listings[0] || null;
  const startingPrice = listings.reduce<number | null>((min, l) => {
    if (l.price == null || l.price <= 0 || l.pricing_type === 'QUOTE' || l.pricing_type === 'QUOTE_REQUIRED') {
      return min;
    }
    return min == null || l.price < min ? l.price : min;
  }, null);

  return (
    <div className="mp-page">
      <div className="mp-wrap">
        <div style={{ marginBottom: 16 }}>
          <Link href="/services" className="mp-btn-ghost" style={{ paddingLeft: 0 }}>
            <ArrowLeft size={16} />
            <span>Back to verified EV specialists</span>
          </Link>
        </div>

        {!isVerified ? (
          <div className="svc-status-alert is-pending" role="status">
            <div style={{ display: 'flex', gap: 10, alignItems: 'flex-start' }}>
              <AlertTriangle size={18} style={{ flexShrink: 0, marginTop: 2 }} />
              <div>
                <strong>Profile status: {provider.verification_status}</strong>
                <p style={{ margin: '4px 0 0', fontSize: '0.88rem' }}>
                  This provider is not yet verification-approved and is not listed in the verified
                  public directory. Public EV services remain locked until verification passes.
                </p>
              </div>
            </div>
          </div>
        ) : null}

        {/* Profile Banner */}
        <section className="svc-profile-banner">
          <div className="svc-profile-main">
            <div className="svc-avatar svc-avatar-lg">
              {avatarUrl ? (
                <img
                  src={avatarUrl}
                  alt={provider.display_name}
                  style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                />
              ) : (
                <span>{provider.display_name.slice(0, 2).toUpperCase()}</span>
              )}
            </div>
            <div style={{ flex: 1, minWidth: 220 }}>
              <div className="svc-badge-row" style={{ marginBottom: 8 }}>
                <VerificationStatusPill status={provider.verification_status} />
                <span className="svc-badge svc-badge-mode">
                  <Truck size={12} />
                  <span>{deliverySummary(provider)}</span>
                </span>
              </div>
              <h1 style={{ margin: '0 0 4px', fontSize: '1.6rem', color: '#0f172a' }}>
                {provider.display_name}
              </h1>
              {provider.business_name ? (
                <p style={{ margin: '0 0 10px', color: '#475569', fontWeight: 500 }}>
                  {provider.business_name}
                </p>
              ) : null}

              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '10px 18px', fontSize: '0.88rem', color: '#475569' }}>
                <span className="svc-meta-item">
                  <MapPin size={15} />
                  <span>{provider.area ? `${provider.area}, ${provider.city}` : provider.city}</span>
                </span>
                <span className="svc-meta-item">
                  <Award size={15} />
                  <span>
                    {provider.years_experience != null
                      ? `${provider.years_experience}+ years EV experience`
                      : 'EV Technical Specialist'}
                  </span>
                </span>
                <span className="svc-meta-item">
                  <Star size={15} />
                  <span>
                    {provider.reviews_count > 0
                      ? `${provider.average_rating.toFixed(1)} rating (${provider.reviews_count} reviews)`
                      : 'No customer reviews yet'}
                  </span>
                </span>
              </div>
            </div>
          </div>

          <div style={{ minWidth: 220, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', alignItems: 'flex-end', gap: 12 }}>
            <div style={{ textAlign: 'right' }}>
              <span style={{ display: 'block', fontSize: '0.78rem', color: '#64748b' }}>
                Service rates
              </span>
              <strong style={{ fontSize: '1.25rem', color: '#0f172a' }}>
                {startingPrice != null
                  ? formatServicePrice('STARTING_FROM', startingPrice)
                  : 'Quote & package pricing'}
              </strong>
            </div>
            <a href="#booking-action" className="mp-btn-primary">
              <CalendarClock size={16} />
              <span>Book EV Service</span>
            </a>
          </div>
        </section>

        <div className="svc-profile-layout">
          {/* Main Column */}
          <div>
            {/* Biography & Specializations */}
            <section className="svc-panel">
              <h2>About &amp; EV Specializations</h2>
              <p style={{ color: '#334155', lineHeight: 1.65, whiteSpace: 'pre-line' }}>
                {provider.bio || 'This EV specialist has not added a detailed biography yet.'}
              </p>

              {provider.specializations.length > 0 ? (
                <div style={{ marginTop: 16 }}>
                  <h3 style={{ fontSize: '0.94rem', marginBottom: 8 }}>EV Specializations</h3>
                  <div className="svc-chip-list">
                    {provider.specializations.map((cat) => (
                      <span key={cat.id} className="svc-chip" style={{ background: '#ecfdf5', borderColor: '#a7f3d0', color: '#065f46' }}>
                        <Wrench size={12} />
                        <span>{cat.name}</span>
                      </span>
                    ))}
                  </div>
                </div>
              ) : null}

              {provider.skills.length > 0 ? (
                <div style={{ marginTop: 16 }}>
                  <h3 style={{ fontSize: '0.94rem', marginBottom: 8 }}>Technical EV Skills</h3>
                  <div className="svc-chip-list">
                    {provider.skills.map((skill) => (
                      <span key={skill} className="svc-chip">
                        {skill}
                      </span>
                    ))}
                  </div>
                </div>
              ) : null}

              {provider.certifications.length > 0 ? (
                <div style={{ marginTop: 16 }}>
                  <h3 style={{ fontSize: '0.94rem', marginBottom: 8 }}>Certifications</h3>
                  <ul style={{ margin: 0, paddingLeft: 18, color: '#334155', lineHeight: 1.7 }}>
                    {provider.certifications.map((cert) => (
                      <li key={cert}>{cert}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </section>

            {/* Portfolio Gallery */}
            <section className="svc-panel">
              <h2>Workshop &amp; EV Repair Portfolio</h2>
              {provider.portfolio_images.length > 0 ? (
                <div className="svc-portfolio-grid">
                  {provider.portfolio_images.map((img, idx) => {
                    const url = resolveServiceMediaUrl(img);
                    if (!url) return null;
                    return (
                      <div key={`${img}-${idx}`} className="svc-portfolio-tile">
                        <img src={url} alt={`${provider.display_name} portfolio ${idx + 1}`} />
                      </div>
                    );
                  })}
                </div>
              ) : (
                <p style={{ margin: 0, color: '#64748b', fontSize: '0.9rem' }}>
                  No portfolio photos uploaded yet.
                </p>
              )}
            </section>

            {/* Offered Services */}
            <section className="svc-panel">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, flexWrap: 'wrap', gap: 10 }}>
                <h2 style={{ margin: 0 }}>EV Services &amp; Pricing ({listings.length})</h2>
              </div>

              {listings.length === 0 ? (
                <div className="mp-state-card" style={{ padding: 24 }}>
                  <h3>No active EV services published yet</h3>
                  <p style={{ marginBottom: 0 }}>
                    {isVerified
                      ? 'This verified provider has not activated public service packages yet.'
                      : 'Public service packages will appear once verification is approved.'}
                  </p>
                </div>
              ) : (
                <div className="svc-provider-grid">
                  {listings.map((listing) => (
                    <div
                      key={listing.id}
                      style={{
                        borderRadius: 18,
                        outline:
                          selectedService?.id === listing.id ? '2px solid #10b981' : 'none',
                      }}
                    >
                      <ServiceListingCard listing={listing} hideProvider />
                    </div>
                  ))}
                </div>
              )}
            </section>

            {/* Ratings & Reviews */}
            <section className="svc-panel">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 10, marginBottom: 12 }}>
                <h2 style={{ margin: 0 }}>Ratings &amp; Verified Customer Reviews</h2>
                <span className="svc-chip">
                  <Star size={13} />
                  <span>
                    {provider.reviews_count > 0
                      ? `${provider.average_rating.toFixed(1)} / 5 (${provider.reviews_count} reviews)`
                      : '0 reviews'}
                  </span>
                </span>
              </div>
              <p style={{ margin: 0, color: '#64748b', fontSize: '0.9rem', lineHeight: 1.55 }}>
                Verified customer reviews are recorded exclusively after completed EV service
                appointments. Once appointment bookings go live in the next milestone, completed
                reviews will appear here automatically.
              </p>
            </section>
          </div>

          {/* Sidebar: Booking Action + Workshop & Service Areas */}
          <aside>
            <section id="booking-action" className="svc-panel">
              <h2 style={{ fontSize: '1.1rem' }}>Book EV Service</h2>
              {selectedService ? (
                <div
                  style={{
                    background: '#f8fafc',
                    border: '1px solid #e2e8f0',
                    borderRadius: 12,
                    padding: 12,
                    marginBottom: 14,
                  }}
                >
                  <div style={{ fontSize: '0.76rem', color: '#64748b', fontWeight: 600 }}>
                    Selected Service Package
                  </div>
                  <div style={{ fontWeight: 700, color: '#0f172a', margin: '4px 0' }}>
                    {selectedService.title}
                  </div>
                  <div style={{ fontSize: '0.9rem', color: '#047857', fontWeight: 700 }}>
                    {formatServicePrice(selectedService.pricing_type, selectedService.price)}
                  </div>
                </div>
              ) : null}

              {listings.length > 1 ? (
                <div className="mp-filter-group">
                  <label htmlFor="svc-booking-select">Choose service to book</label>
                  <select
                    id="svc-booking-select"
                    className="mp-select"
                    value={selectedService?.id ?? ''}
                    onChange={(e) => setSelectedServiceId(Number(e.target.value))}
                  >
                    {listings.map((item) => (
                      <option key={item.id} value={item.id}>
                        {item.title} ({formatServicePrice(item.pricing_type, item.price)})
                      </option>
                    ))}
                  </select>
                </div>
              ) : null}

              <div
                style={{
                  background: '#ecfdf5',
                  border: '1px solid #a7f3d0',
                  borderRadius: 12,
                  padding: 12,
                  fontSize: '0.84rem',
                  color: '#065f46',
                  marginBottom: 14,
                  lineHeight: 1.5,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700, marginBottom: 4 }}>
                  <CheckCircle2 size={15} />
                  <span>Direct Appointment Scheduling</span>
                </div>
                Online slot selection, workshop/on-site dispatch booking, and appointment tracking
                are being enabled in the Booking &amp; Appointments release (Milestone 6).
              </div>

              {isVerified ? (
                <button
                  type="button"
                  className="mp-btn-primary"
                  style={{ width: '100%' }}
                  disabled
                  title="Appointment booking opens in Milestone 6"
                >
                  <CalendarClock size={16} />
                  <span>Request Appointment (Opening in Booking Release)</span>
                </button>
              ) : (
                <button type="button" className="mp-btn-outline" style={{ width: '100%' }} disabled>
                  Verification required before booking
                </button>
              )}
            </section>

            {/* Workshop & Coverage Areas */}
            <section className="svc-panel">
              <h2 style={{ fontSize: '1.08rem' }}>Workshop &amp; Service Areas</h2>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10, fontSize: '0.88rem', color: '#334155' }}>
                {provider.workshop_address ? (
                  <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                    <MapPin size={15} style={{ flexShrink: 0, marginTop: 2 }} />
                    <span>{provider.workshop_address}</span>
                  </div>
                ) : null}
                {provider.workshop_hours ? (
                  <div style={{ display: 'flex', gap: 8, alignItems: 'flex-start' }}>
                    <Clock size={15} style={{ flexShrink: 0, marginTop: 2 }} />
                    <span>{provider.workshop_hours}</span>
                  </div>
                ) : null}
                {provider.website ? (
                  <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                    <Globe size={15} style={{ flexShrink: 0 }} />
                    <a
                      href={provider.website}
                      target="_blank"
                      rel="noreferrer"
                      style={{ color: '#047857', wordBreak: 'break-all' }}
                    >
                      {provider.website}
                    </a>
                  </div>
                ) : null}
                <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                  <ShieldCheck size={15} style={{ flexShrink: 0 }} />
                  <span>{deliverySummary(provider)}</span>
                </div>
              </div>

              <div style={{ marginTop: 14 }}>
                <h3 style={{ fontSize: '0.9rem', marginBottom: 8 }}>Covered EV Service Areas</h3>
                {provider.areas.length > 0 ? (
                  <div className="svc-chip-list">
                    {provider.areas.map((area) => (
                      <span key={area.id} className="svc-chip">
                        {area.area ? `${area.area}, ${area.city}` : area.city} ({area.radius_km} km)
                      </span>
                    ))}
                  </div>
                ) : (
                  <span className="svc-chip">
                    {provider.area ? `${provider.area}, ${provider.city}` : provider.city}
                  </span>
                )}
              </div>
            </section>
          </aside>
        </div>
      </div>
    </div>
  );
}
