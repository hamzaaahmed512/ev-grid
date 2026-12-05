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
import { useAuth } from '@/lib/auth-context';
import {
  deliverySummary,
  formatKarachiDateTime,
  formatServicePrice,
  PublicServiceProvider,
  resolveServiceMediaUrl,
  ServiceDeliveryMode,
  ServiceListing,
  ServiceReview,
  servicesApi,
  ServicesApiError,
  ServiceSlot,
  SUPPORTED_EV_TYPES,
  todayKarachiDateString,
} from '@/lib/api/services';
import { VerificationStatusPill } from './ProviderCard';
import { ServiceListingCard } from './ServiceListingCard';

export function ProviderProfileView({ providerId }: { providerId: number }) {
  const searchParams = useSearchParams();
  const highlightedServiceId = Number(searchParams?.get('service') || 0) || null;
  const { user } = useAuth();

  const [provider, setProvider] = useState<PublicServiceProvider | null>(null);
  const [listings, setListings] = useState<ServiceListing[]>([]);
  const [reviews, setReviews] = useState<ServiceReview[]>([]);
  const [selectedServiceId, setSelectedServiceId] = useState<number | null>(highlightedServiceId);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Appointment booking form state
  const [selectedDate, setSelectedDate] = useState<string>(todayKarachiDateString);
  const [slots, setSlots] = useState<ServiceSlot[]>([]);
  const [workingHoursLabel, setWorkingHoursLabel] = useState<string | null>(null);
  const [isWorkingDay, setIsWorkingDay] = useState(true);
  const [loadingSlots, setLoadingSlots] = useState(false);
  const [selectedSlotUtc, setSelectedSlotUtc] = useState<string>('');
  const [deliveryMode, setDeliveryMode] = useState<ServiceDeliveryMode>('WORKSHOP');
  const [serviceAddress, setServiceAddress] = useState('');
  const [evMake, setEvMake] = useState('');
  const [evModel, setEvModel] = useState('');
  const [evYear, setEvYear] = useState('');
  const [evType, setEvType] = useState<string>(SUPPORTED_EV_TYPES[0]);
  const [evRegistration, setEvRegistration] = useState('');
  const [problemDescription, setProblemDescription] = useState('');
  const [submittingBooking, setSubmittingBooking] = useState(false);
  const [bookingError, setBookingError] = useState<string | null>(null);
  const [bookedId, setBookedId] = useState<number | null>(null);

  const loadProfile = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [profileData, listingsPage, reviewsRes] = await Promise.all([
        servicesApi.getPublicProvider(providerId),
        servicesApi.getProviderListings(providerId, 1, 50),
        servicesApi.getProviderReviews(providerId).catch(() => ({
          provider_id: providerId,
          average_rating: 0,
          reviews_count: 0,
          items: [],
        })),
      ]);
      setProvider(profileData);
      setListings(listingsPage.items);
      setReviews(reviewsRes.items);

      const initialService =
        listingsPage.items.find((l) => l.id === highlightedServiceId) ||
        listingsPage.items[0] ||
        null;
      if (initialService) {
        setSelectedServiceId(initialService.id);
        setDeliveryMode(
          initialService.offers_workshop
            ? 'WORKSHOP'
            : initialService.offers_onsite
              ? 'ONSITE'
              : 'WORKSHOP',
        );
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

  const selectedService = listings.find((l) => l.id === selectedServiceId) || listings[0] || null;

  // Sync delivery mode whenever selected service changes
  useEffect(() => {
    if (!selectedService) return;
    if (deliveryMode === 'WORKSHOP' && !selectedService.offers_workshop && selectedService.offers_onsite) {
      setDeliveryMode('ONSITE');
    } else if (
      deliveryMode === 'ONSITE' &&
      !selectedService.offers_onsite &&
      selectedService.offers_workshop
    ) {
      setDeliveryMode('WORKSHOP');
    }
  }, [deliveryMode, selectedService]);

  const loadSlots = useCallback(async () => {
    if (!provider || provider.verification_status !== 'VERIFIED' || !selectedDate) return;
    setLoadingSlots(true);
    setBookingError(null);
    try {
      const res = await servicesApi.getProviderSlots(
        provider.id,
        selectedDate,
        selectedService?.id,
      );
      setSlots(res.slots);
      setIsWorkingDay(res.is_working_day);
      setWorkingHoursLabel(res.working_hours);
      const firstOpen = res.slots.find((s) => s.available);
      setSelectedSlotUtc(firstOpen ? firstOpen.start_utc : '');
    } catch {
      setSlots([]);
      setSelectedSlotUtc('');
    } finally {
      setLoadingSlots(false);
    }
  }, [provider, selectedDate, selectedService?.id]);

  useEffect(() => {
    void loadSlots();
  }, [loadSlots]);

  async function handleBookAppointment(e: React.FormEvent) {
    e.preventDefault();
    if (!provider || !selectedService) return;
    setBookingError(null);
    setBookedId(null);

    if (!user) {
      setBookingError('Please sign in to submit an EV service appointment request.');
      return;
    }
    if (!selectedSlotUtc) {
      setBookingError('Choose an available Pakistan time slot for your appointment.');
      return;
    }
    if (!evMake.trim() || !evModel.trim() || problemDescription.trim().length < 5) {
      setBookingError('Enter your EV make, model, and at least 5 characters describing the issue.');
      return;
    }
    if (deliveryMode === 'ONSITE' && !serviceAddress.trim()) {
      setBookingError('Enter the service address for on-site mobile EV dispatch.');
      return;
    }

    setSubmittingBooking(true);
    try {
      const created = await servicesApi.createAppointment({
        provider_id: provider.id,
        service_id: selectedService.id,
        scheduled_start: selectedSlotUtc,
        delivery_mode: deliveryMode,
        service_address: deliveryMode === 'ONSITE' ? serviceAddress.trim() : null,
        ev_make: evMake.trim(),
        ev_model: evModel.trim(),
        ev_year: evYear ? Number(evYear) : null,
        ev_type: evType || null,
        ev_registration: evRegistration.trim() || null,
        problem_description: problemDescription.trim(),
      });
      setBookedId(created.id);
      setProblemDescription('');
      await loadSlots();
    } catch (err) {
      setBookingError(
        err instanceof ServicesApiError
          ? err.message
          : 'Could not submit appointment request.',
      );
    } finally {
      setSubmittingBooking(false);
    }
  }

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
  const startingPrice = listings.reduce<number | null>((min, l) => {
    if (
      l.price == null ||
      l.price <= 0 ||
      l.pricing_type === 'QUOTE' ||
      l.pricing_type === 'QUOTE_REQUIRED'
    ) {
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

              <div
                style={{
                  display: 'flex',
                  flexWrap: 'wrap',
                  gap: '10px 18px',
                  fontSize: '0.88rem',
                  color: '#475569',
                }}
              >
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

          <div
            style={{
              minWidth: 220,
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'space-between',
              alignItems: 'flex-end',
              gap: 12,
            }}
          >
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
                      <span
                        key={cat.id}
                        className="svc-chip"
                        style={{
                          background: '#ecfdf5',
                          borderColor: '#a7f3d0',
                          color: '#065f46',
                        }}
                      >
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
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  marginBottom: 14,
                  flexWrap: 'wrap',
                  gap: 10,
                }}
              >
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

            {/* Ratings & Verified Reviews */}
            <section className="svc-panel">
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  flexWrap: 'wrap',
                  gap: 10,
                  marginBottom: 14,
                }}
              >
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

              {reviews.length === 0 ? (
                <p style={{ margin: 0, color: '#64748b', fontSize: '0.9rem', lineHeight: 1.55 }}>
                  No customer reviews yet. Verified reviews appear here automatically after completed
                  EV service appointments.
                </p>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {reviews.map((rev) => (
                    <article
                      key={rev.id}
                      style={{
                        padding: 14,
                        borderRadius: 12,
                        border: '1px solid #e2e8f0',
                        background: '#f8fafc',
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          flexWrap: 'wrap',
                          gap: 8,
                        }}
                      >
                        <strong style={{ color: '#0f172a' }}>{rev.customer_name}</strong>
                        <span className="svc-badge svc-badge-verified">
                          <Star size={12} />
                          <span>{rev.rating} / 5</span>
                        </span>
                      </div>
                      {rev.service_title ? (
                        <div style={{ fontSize: '0.78rem', color: '#047857', marginTop: 3 }}>
                          Service: {rev.service_title}
                        </div>
                      ) : null}
                      <p style={{ margin: '8px 0 6px', fontSize: '0.9rem', color: '#334155' }}>
                        {rev.comment}
                      </p>
                      <span style={{ fontSize: '0.75rem', color: '#64748b' }}>
                        {rev.created_at_pkt || formatKarachiDateTime(rev.created_at)}
                      </span>
                    </article>
                  ))}
                </div>
              )}
            </section>
          </div>

          {/* Sidebar: Live Appointment Booking Form + Workshop Areas */}
          <aside>
            <section id="booking-action" className="svc-panel">
              <h2 style={{ fontSize: '1.12rem' }}>Book EV Service Appointment</h2>

              {!isVerified || !selectedService ? (
                <div
                  style={{
                    background: '#f8fafc',
                    border: '1px solid #e2e8f0',
                    borderRadius: 12,
                    padding: 14,
                    fontSize: '0.88rem',
                    color: '#475569',
                  }}
                >
                  {!isVerified
                    ? 'Booking is unavailable until this EV specialist completes verification.'
                    : 'No active EV service packages are currently open for booking.'}
                </div>
              ) : (
                <form onSubmit={handleBookAppointment} style={{ display: 'grid', gap: 12 }}>
                  {bookingError ? (
                    <div className="svc-status-alert is-rejected" role="alert" style={{ marginBottom: 4 }}>
                      <div style={{ display: 'flex', gap: 8, alignItems: 'center', fontSize: '0.84rem' }}>
                        <AlertTriangle size={16} />
                        <span>{bookingError}</span>
                      </div>
                    </div>
                  ) : null}

                  {bookedId ? (
                    <div className="svc-status-alert is-verified" role="status" style={{ marginBottom: 4 }}>
                      <div style={{ fontSize: '0.85rem' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: 6, fontWeight: 700 }}>
                          <CheckCircle2 size={16} />
                          <span>Appointment request #{bookedId} submitted!</span>
                        </div>
                        <div style={{ marginTop: 6 }}>
                          <Link href="/services/appointments" style={{ color: '#047857', fontWeight: 700 }}>
                            Track in My Appointments →
                          </Link>
                        </div>
                      </div>
                    </div>
                  ) : null}

                  <div className="mp-field">
                    <label htmlFor="svc-booking-select">Select EV Service *</label>
                    <select
                      id="svc-booking-select"
                      className="mp-select"
                      value={selectedService.id}
                      onChange={(e) => setSelectedServiceId(Number(e.target.value))}
                    >
                      {listings.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.title} ({formatServicePrice(item.pricing_type, item.price)})
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="mp-field">
                    <label htmlFor="svc-booking-delivery">Service Delivery Mode *</label>
                    <select
                      id="svc-booking-delivery"
                      className="mp-select"
                      value={deliveryMode}
                      onChange={(e) => setDeliveryMode(e.target.value as ServiceDeliveryMode)}
                    >
                      {selectedService.offers_workshop ? (
                        <option value="WORKSHOP">Workshop drop-off</option>
                      ) : null}
                      {selectedService.offers_onsite || selectedService.is_mobile ? (
                        <option value="ONSITE">On-site mobile EV dispatch</option>
                      ) : null}
                    </select>
                  </div>

                  {deliveryMode === 'ONSITE' ? (
                    <div className="mp-field">
                      <label htmlFor="svc-booking-address">On-site Service Address *</label>
                      <input
                        id="svc-booking-address"
                        className="mp-input"
                        required
                        value={serviceAddress}
                        onChange={(e) => setServiceAddress(e.target.value)}
                        placeholder="House / Street / Sector / City"
                      />
                    </div>
                  ) : null}

                  <div className="mp-field">
                    <label htmlFor="svc-booking-date">Choose Date (Pakistan Time) *</label>
                    <input
                      id="svc-booking-date"
                      className="mp-input"
                      type="date"
                      min={todayKarachiDateString()}
                      value={selectedDate}
                      onChange={(e) => setSelectedDate(e.target.value)}
                    />
                  </div>

                  <div className="mp-field">
                    <label>
                      Available Time Slots (PKT)
                      {workingHoursLabel ? ` • ${workingHoursLabel}` : ''}
                    </label>
                    {loadingSlots ? (
                      <div className="mp-skeleton-box" style={{ height: 48 }} />
                    ) : !isWorkingDay ? (
                      <p style={{ margin: 0, fontSize: '0.83rem', color: '#b45309' }}>
                        Provider does not operate on this day. Pick another date.
                      </p>
                    ) : slots.filter((s) => s.available).length === 0 ? (
                      <p style={{ margin: 0, fontSize: '0.83rem', color: '#b45309' }}>
                        No open time slots on {selectedDate}. Try another day.
                      </p>
                    ) : (
                      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: 8 }}>
                        {slots.map((slot) => {
                          const selected = selectedSlotUtc === slot.start_utc;
                          return (
                            <button
                              key={slot.start_utc}
                              type="button"
                              disabled={!slot.available}
                              onClick={() => setSelectedSlotUtc(slot.start_utc)}
                              title={slot.reason || slot.label_pkt}
                              className={selected ? 'mp-btn-primary' : 'mp-btn-outline'}
                              style={{
                                fontSize: '0.78rem',
                                padding: '8px 6px',
                                opacity: slot.available ? 1 : 0.45,
                              }}
                            >
                              {slot.start_time_pkt} PKT
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                    <div className="mp-field">
                      <label htmlFor="svc-ev-make">EV Make *</label>
                      <input
                        id="svc-ev-make" maxLength={80}
                        className="mp-input"
                        required
                        value={evMake}
                        onChange={(e) => setEvMake(e.target.value)}
                        placeholder="BYD, MG, Tesla..."
                      />
                    </div>
                    <div className="mp-field">
                      <label htmlFor="svc-ev-model">EV Model *</label>
                      <input
                        id="svc-ev-model" maxLength={80}
                        className="mp-input"
                        required
                        value={evModel}
                        onChange={(e) => setEvModel(e.target.value)}
                        placeholder="Atto 3, ZS EV..."
                      />
                    </div>
                  </div>

                  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                    <div className="mp-field">
                      <label htmlFor="svc-ev-type">EV Type</label>
                      <select
                        id="svc-ev-type"
                        className="mp-select"
                        value={evType}
                        onChange={(e) => setEvType(e.target.value)}
                      >
                        {SUPPORTED_EV_TYPES.map((t) => (
                          <option key={t} value={t}>
                            {t}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="mp-field">
                      <label htmlFor="svc-ev-year">Year (Optional)</label>
                      <input
                        id="svc-ev-year"
                        className="mp-input"
                        type="number"
                        min={1995}
                        max={2035}
                        value={evYear}
                        onChange={(e) => setEvYear(e.target.value)}
                        placeholder="2024"
                      />
                    </div>
                  </div>

                  <div className="mp-field">
                    <label htmlFor="svc-ev-reg">Registration / Plate (Optional)</label>
                    <input
                      id="svc-ev-reg" maxLength={40}
                      className="mp-input"
                      value={evRegistration}
                      onChange={(e) => setEvRegistration(e.target.value)}
                      placeholder="LEA-2025"
                    />
                  </div>

                  <div className="mp-field">
                    <label htmlFor="svc-problem">Describe the EV Issue *</label>
                    <textarea
                      id="svc-problem" minLength={5} maxLength={2500}
                      className="mp-textarea"
                      rows={3}
                      required
                      value={problemDescription}
                      onChange={(e) => setProblemDescription(e.target.value)}
                      placeholder="Battery SOH check, BMS warning light, AC port slow charge..."
                    />
                  </div>

                  {!user ? (
                    <Link
                      href={`/login?redirect=${encodeURIComponent(`/services/${provider.id}`)}`}
                      className="mp-btn-primary"
                      style={{ textAlign: 'center' }}
                    >
                      Sign in to Book Appointment
                    </Link>
                  ) : (
                    <button
                      type="submit"
                      className="mp-btn-primary"
                      disabled={submittingBooking || !selectedSlotUtc}
                    >
                      <CalendarClock size={16} />
                      <span>
                        {submittingBooking ? 'Submitting Request...' : 'Request EV Appointment'}
                      </span>
                    </button>
                  )}
                </form>
              )}
            </section>

            {/* Workshop & Coverage Areas */}
            <section className="svc-panel">
              <h2 style={{ fontSize: '1.08rem' }}>Workshop &amp; Service Areas</h2>
              <div
                style={{
                  display: 'flex',
                  flexDirection: 'column',
                  gap: 10,
                  fontSize: '0.88rem',
                  color: '#334155',
                }}
              >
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
