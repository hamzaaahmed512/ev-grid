'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  Calendar,
  CarFront,
  ChevronLeft,
  ChevronRight,
  Eye,
  Flag,
  Heart,
  MapPin,
  MessageSquare,
  Package,
  Pencil,
  Send,
  ShieldAlert,
  Sparkles,
  UserRound,
  X,
} from 'lucide-react';
import { EmptyState, ErrorNotice, LoadingState } from '@/components/Interface';
import {
  conditionLabel,
  formatPkr,
  marketplaceApi,
  MarketplaceApiError,
  resolveListingImageUrl,
  statusLabel,
  type MarketplaceListing,
  type MarketplaceProfile,
  type MarketplaceSpecField,
} from '@/lib/api/marketplace';
import { useAuth } from '@/lib/auth-context';
import { useMarketplaceFavorites } from '@/lib/use-marketplace-favorites';
import { phoneDigits, phoneInputProps } from '@/lib/phone';

const REPORT_REASONS = [
  'Misleading or inaccurate specifications',
  'Suspected scam or fraudulent pricing',
  'Prohibited or unsafe item',
  'Duplicate or spam listing',
  'Item already sold or unavailable',
] as const;

export default function ListingDetailView({ listingId }: { listingId: number }) {
  const { user } = useAuth();
  const { favoriteIds, busyIds, toggleFavorite } = useMarketplaceFavorites();

  const [listing, setListing] = useState<MarketplaceListing | null>(null);
  const [sellerProfile, setSellerProfile] = useState<MarketplaceProfile | null>(null);
  const [specFields, setSpecFields] = useState<MarketplaceSpecField[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [activeImageIndex, setActiveImageIndex] = useState(0);

  // Inquiry form state
  const [inquiryMessage, setInquiryMessage] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [inquiryBusy, setInquiryBusy] = useState(false);
  const [inquiryError, setInquiryError] = useState('');
  const [inquirySuccess, setInquirySuccess] = useState('');

  // Report modal state
  const reportDialogRef = useRef<HTMLDialogElement>(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState<string>(REPORT_REASONS[0]);
  const [reportDetails, setReportDetails] = useState('');
  const [reportBusy, setReportBusy] = useState(false);
  const [reportError, setReportError] = useState('');
  const [reportSuccess, setReportSuccess] = useState('');

  const loadDetail = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const data = await marketplaceApi.getListing(listingId);
      setListing(data);

      const primaryIdx = data.images.findIndex(img => img.is_primary);
      setActiveImageIndex(primaryIdx >= 0 ? primaryIdx : 0);

      const [profileRes, specRes] = await Promise.allSettled([
        marketplaceApi.getPublicProfile(data.seller_id),
        marketplaceApi.getCategorySpecFields(data.category_id),
      ]);
      if (profileRes.status === 'fulfilled') setSellerProfile(profileRes.value);
      if (specRes.status === 'fulfilled') setSpecFields(specRes.value.fields);
    } catch (err) {
      setError(
        err instanceof MarketplaceApiError
          ? err.message
          : 'This listing could not be loaded.',
      );
    } finally {
      setLoading(false);
    }
  }, [listingId]);

  useEffect(() => {
    void loadDetail();
  }, [loadDetail]);

  useEffect(() => {
    const dialog = reportDialogRef.current;
    if (!dialog) return;
    if (reportOpen && !dialog.open) dialog.showModal();
    else if (!reportOpen && dialog.open) dialog.close();
  }, [reportOpen]);

  const isOwner = useMemo(() => {
    if (!listing || !sellerProfile || !user) return false;
    // Also detect via user's own listings when needed; seller_id is integer app user ID.
    return sellerProfile.display_name === user.name && listing.status !== 'ACTIVE';
  }, [listing, sellerProfile, user]);

  const [myListingIds, setMyListingIds] = useState<Set<number>>(new Set());
  useEffect(() => {
    if (!user) {
      setMyListingIds(new Set());
      return;
    }
    marketplaceApi
      .getMyListings(undefined, true)
      .then(rows => setMyListingIds(new Set(rows.map(r => r.id))))
      .catch(() => {});
  }, [user]);

  const callerOwnsListing = Boolean(listing && (myListingIds.has(listing.id) || isOwner));

  const specRows = useMemo(() => {
    if (!listing) return [];
    const rows: { label: string; value: string }[] = [];
    if (listing.brand) rows.push({ label: 'Brand', value: listing.brand });
    if (listing.model) rows.push({ label: 'Model', value: listing.model });
    rows.push({ label: 'Condition', value: conditionLabel(listing.condition) });

    const rawSpec =
      listing.listing_type === 'vehicle' ? listing.vehicle_spec : listing.part_spec;
    const extra = (rawSpec?.extra_attributes ?? {}) as Record<string, unknown>;

    const seenKeys = new Set<string>();
    for (const field of specFields) {
      const value =
        field.storage === 'column'
          ? (rawSpec as Record<string, unknown> | null)?.[field.key]
          : extra[field.key];
      if (value === undefined || value === null || value === '') continue;
      seenKeys.add(field.key);
      rows.push({
        label: field.label,
        value: field.unit ? `${String(value)} ${field.unit}` : String(value),
      });
    }

    // Fallback for any populated field not in current field list
    if (rawSpec) {
      for (const [k, v] of Object.entries(rawSpec)) {
        if (k === 'listing_id' || k === 'extra_attributes' || seenKeys.has(k)) continue;
        if (v === undefined || v === null || v === '') continue;
        rows.push({ label: k.replaceAll('_', ' '), value: String(v) });
      }
    }
    return rows;
  }, [listing, specFields]);

  async function handleInquirySubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!listing) return;
    setInquiryError('');
    setInquirySuccess('');

    if (inquiryMessage.trim().length < 10) {
      setInquiryError('Please write at least 10 characters in your message to the seller.');
      return;
    }

    setInquiryBusy(true);
    try {
      await marketplaceApi.createInquiry(listing.id, {
        message: inquiryMessage.trim(),
        contact_phone: contactPhone.trim() || null,
      });
      setInquirySuccess('Your inquiry has been sent to the seller.');
      setInquiryMessage('');
      setContactPhone('');
    } catch (err) {
      setInquiryError(
        err instanceof MarketplaceApiError
          ? err.message
          : 'Could not send your inquiry.',
      );
    } finally {
      setInquiryBusy(false);
    }
  }

  async function handleReportSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!listing) return;
    setReportError('');
    setReportBusy(true);
    try {
      await marketplaceApi.reportListing(listing.id, {
        reason: reportReason,
        details: reportDetails.trim() || null,
      });
      setReportSuccess('Thank you. This listing has been flagged for moderator review.');
      setReportOpen(false);
      setReportDetails('');
    } catch (err) {
      setReportError(
        err instanceof MarketplaceApiError
          ? err.message
          : 'Could not submit report.',
      );
    } finally {
      setReportBusy(false);
    }
  }

  if (loading) {
    return (
      <section className="mp-wrap mp-page">
        <LoadingState label="Loading marketplace listing" />
      </section>
    );
  }

  if (error || !listing) {
    return (
      <section className="mp-wrap mp-page">
        <ErrorNotice message={error || 'Listing not found.'} retry={loadDetail} />
        <div style={{ marginTop: 16 }}>
          <Link href="/marketplace" className="btn btn-outline">
            <ArrowLeft size={16} /> Back to marketplace
          </Link>
        </div>
      </section>
    );
  }

  const images = listing.images || [];
  const activeImage = images[activeImageIndex] || images[0] || null;
  const activeImageUrl = activeImage ? resolveListingImageUrl(activeImage) : null;
  const favorited = favoriteIds.has(listing.id);

  return (
    <section className="mp-wrap mp-page">
      <div className="mp-toolbar" style={{ marginBottom: 20 }}>
        <Link
          href={listing.listing_type === 'vehicle' ? '/marketplace/vehicles' : '/marketplace/parts'}
          className="back-link"
          style={{ marginBottom: 0 }}
        >
          <ArrowLeft size={16} aria-hidden="true" />
          Back to {listing.listing_type === 'vehicle' ? 'Electric Vehicles' : 'EV Parts'}
        </Link>

        <div className="inline-actions">
          {callerOwnsListing && (
            <Link
              href={`/marketplace/sell?edit=${listing.id}`}
              className="btn btn-outline btn-sm"
            >
              <Pencil size={14} aria-hidden="true" /> Edit listing
            </Link>
          )}
          {!callerOwnsListing && listing.status === 'ACTIVE' && (
            <>
              <button
                type="button"
                className="btn btn-outline btn-sm"
                disabled={busyIds.has(listing.id)}
                aria-pressed={favorited}
                onClick={() => toggleFavorite(listing.id, favorited)}
              >
                <Heart size={15} fill={favorited ? 'currentColor' : 'none'} aria-hidden="true" />
                {favorited ? 'Saved' : 'Save to favorites'}
              </button>
              <button
                type="button"
                className="btn btn-ghost btn-sm"
                onClick={() => {
                  setReportError('');
                  setReportOpen(true);
                }}
              >
                <Flag size={14} aria-hidden="true" /> Report listing
              </button>
            </>
          )}
        </div>
      </div>

      {reportSuccess && (
        <div className="ui-notice" role="status" style={{ marginBottom: 18 }}>
          {reportSuccess}
        </div>
      )}

      <div className="mp-detail-grid">
        {/* Left column: Gallery, Description, Specifications */}
        <div style={{ display: 'grid', gap: 22 }}>
          <div className="mp-gallery">
            <div className="mp-gallery-stage">
              {activeImageUrl ? (
                <img
                  src={activeImageUrl}
                  alt={activeImage?.alt_text || listing.title}
                />
              ) : (
                <div className="mp-card-placeholder" style={{ color: '#3b6a52' }}>
                  {listing.listing_type === 'vehicle' ? (
                    <CarFront size={64} strokeWidth={1.3} aria-hidden="true" />
                  ) : (
                    <Package size={64} strokeWidth={1.3} aria-hidden="true" />
                  )}
                </div>
              )}

              {images.length > 1 && (
                <>
                  <button
                    type="button"
                    className="mp-gallery-nav prev"
                    aria-label="Previous photograph"
                    onClick={() =>
                      setActiveImageIndex(idx => (idx - 1 + images.length) % images.length)
                    }
                  >
                    <ChevronLeft size={20} />
                  </button>
                  <button
                    type="button"
                    className="mp-gallery-nav next"
                    aria-label="Next photograph"
                    onClick={() => setActiveImageIndex(idx => (idx + 1) % images.length)}
                  >
                    <ChevronRight size={20} />
                  </button>
                </>
              )}
            </div>

            {images.length > 1 && (
              <div className="mp-gallery-thumbs" role="group" aria-label="Listing photographs">
                {images.map((img, index) => {
                  const thumbUrl = resolveListingImageUrl(img);
                  return (
                    <button
                      key={img.id}
                      type="button"
                      className="mp-gallery-thumb"
                      aria-label={`View image ${index + 1}`}
                      aria-current={index === activeImageIndex ? 'true' : undefined}
                      onClick={() => setActiveImageIndex(index)}
                    >
                      {thumbUrl ? (
                        <img src={thumbUrl} alt={img.alt_text || `${listing.title} ${index + 1}`} />
                      ) : (
                        <span style={{ fontSize: 11 }}>{index + 1}</span>
                      )}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <article className="partner-panel">
            <h2 style={{ marginBottom: 12 }}>Description</h2>
            <p style={{ whiteSpace: 'pre-wrap', lineHeight: 1.75, margin: 0, color: 'var(--ink)' }}>
              {listing.description}
            </p>
          </article>

          <article className="partner-panel">
            <h2 style={{ marginBottom: 12 }}>
              {listing.listing_type === 'vehicle'
                ? 'Vehicle specifications'
                : 'Component specifications'}
            </h2>
            {specRows.length === 0 ? (
              <EmptyState
                title="No specifications listed"
                description="Contact the seller for additional technical details."
              />
            ) : (
              <dl className="mp-spec-table">
                {specRows.map(row => (
                  <div key={row.label} className="mp-spec-item">
                    <dt>{row.label}</dt>
                    <dd>{row.value}</dd>
                  </div>
                ))}
              </dl>
            )}
          </article>
        </div>

        {/* Right column: Price, Location, Seller Info, Contact Seller */}
        <aside style={{ display: 'grid', gap: 20 }}>
          <div className="partner-panel">
            <div className="inline-actions" style={{ marginBottom: 10 }}>
              {listing.category && <span className="badge">{listing.category.name}</span>}
              <span className="badge gray">{conditionLabel(listing.condition)}</span>
              {listing.is_featured && (
                <span className="badge amber">
                  <Sparkles size={11} aria-hidden="true" /> Featured
                </span>
              )}
              {listing.status !== 'ACTIVE' && (
                <span className="badge blue">{statusLabel(listing.status)}</span>
              )}
            </div>

            <h1 style={{ fontSize: 'clamp(1.5rem, 2.8vw, 2rem)', marginBottom: 10 }}>
              {listing.title}
            </h1>

            <div style={{ fontSize: '1.85rem', fontWeight: 800, color: 'var(--dark)', marginBottom: 14 }}>
              {formatPkr(listing.price)}
            </div>

            <div style={{ display: 'grid', gap: 8, fontSize: 13, color: 'var(--muted)' }}>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                <MapPin size={15} aria-hidden="true" />
                {[listing.area, listing.city].filter(Boolean).join(', ')}
              </span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                <Eye size={15} aria-hidden="true" />
                {listing.views_count} {listing.views_count === 1 ? 'view' : 'views'}
              </span>
              <span style={{ display: 'inline-flex', alignItems: 'center', gap: 7 }}>
                <Calendar size={15} aria-hidden="true" />
                Listed {new Date(listing.published_at || listing.created_at).toLocaleDateString()}
              </span>
            </div>
          </div>

          <div className="partner-panel">
            <h2 style={{ fontSize: '1.1rem', marginBottom: 12 }}>Seller information</h2>
            <div style={{ display: 'flex', alignItems: 'center', gap: 12, marginBottom: 12 }}>
              <div className="avatar" aria-hidden="true">
                <UserRound size={18} />
              </div>
              <div>
                <strong style={{ display: 'block', fontSize: 15 }}>
                  {sellerProfile?.display_name || `Seller #${listing.seller_id}`}
                </strong>
                <small style={{ color: 'var(--muted)', fontSize: 12 }}>
                  Location: {[listing.area, sellerProfile?.city || listing.city].filter(Boolean).join(', ')}
                </small>
              </div>
            </div>
            {sellerProfile?.bio && (
              <p style={{ fontSize: 13, color: 'var(--muted)', lineHeight: 1.65, margin: 0 }}>
                {sellerProfile.bio}
              </p>
            )}
          </div>

          <div className="partner-panel">
            <h2 style={{ fontSize: '1.1rem', marginBottom: 8, display: 'flex', alignItems: 'center', gap: 8 }}>
              <MessageSquare size={18} aria-hidden="true" /> Contact seller
            </h2>

            {callerOwnsListing ? (
              <div style={{ display: 'grid', gap: 12 }}>
                <p className="small-note" style={{ margin: 0 }}>
                  This is your listing. Manage its status, pricing, or buyer inquiries from your seller hub.
                </p>
                <div className="inline-actions">
                  <Link href={`/marketplace/sell?edit=${listing.id}`} className="btn btn-outline btn-sm">
                    Edit listing
                  </Link>
                  <Link href="/marketplace/seller/inquiries" className="btn btn-primary btn-sm">
                    View inquiries
                  </Link>
                </div>
              </div>
            ) : listing.status !== 'ACTIVE' ? (
              <p className="small-note" style={{ margin: 0 }}>
                Inquiries are closed because this listing is currently {statusLabel(listing.status).toLowerCase()}.
              </p>
            ) : !user ? (
              <div style={{ display: 'grid', gap: 12 }}>
                <p className="small-note" style={{ margin: 0 }}>
                  Sign in with your EV Grid account to message this seller directly and track replies.
                </p>
                <Link
                  href={`/login?next=${encodeURIComponent(`/marketplace/${listing.id}`)}`}
                  className="btn btn-primary full"
                >
                  Log in to contact seller
                </Link>
              </div>
            ) : (
              <form onSubmit={handleInquirySubmit} style={{ display: 'grid', gap: 12, marginTop: 10 }}>
                {inquiryError && <ErrorNotice message={inquiryError} />}
                {inquirySuccess && (
                  <div className="ui-notice" role="status">
                    {inquirySuccess}
                  </div>
                )}

                <div className="mp-field">
                  <label htmlFor="mp-inquiry-msg">Message *</label>
                  <textarea
                    id="mp-inquiry-msg"
                    rows={4}
                    required
                    minLength={10}
                    maxLength={2000}
                    value={inquiryMessage}
                    onChange={e => setInquiryMessage(e.target.value)}
                    placeholder="Ask about battery health, inspection availability, or pickup details…"
                  />
                </div>

                <div className="mp-field">
                  <label htmlFor="mp-inquiry-phone">Contact phone (optional)</label>
                  <input
                    id="mp-inquiry-phone"
                    {...phoneInputProps}
                    value={contactPhone}
                    onChange={e => setContactPhone(phoneDigits(e.target.value).slice(0, 11))}
                  />
                </div>

                <button type="submit" className="btn btn-primary full" disabled={inquiryBusy}>
                  <Send size={15} aria-hidden="true" />
                  {inquiryBusy ? 'Sending inquiry…' : 'Send inquiry'}
                </button>
              </form>
            )}
          </div>
        </aside>
      </div>

      {/* Report Listing Modal */}
      <dialog
        ref={reportDialogRef}
        className="platform-dialog"
        style={{ maxWidth: 500 }}
        aria-labelledby="mp-report-title"
        onCancel={event => {
          event.preventDefault();
          if (!reportBusy) setReportOpen(false);
        }}
      >
        <div>
          <button
            type="button"
            className="icon-button platform-dialog-close"
            aria-label="Close report dialog"
            disabled={reportBusy}
            onClick={() => setReportOpen(false)}
          >
            <X size={18} />
          </button>
          <h2 id="mp-report-title" style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <ShieldAlert size={20} aria-hidden="true" /> Report listing
          </h2>
          {!user ? (
            <div style={{ display: 'grid', gap: 14 }}>
              <p style={{ color: 'var(--muted)' }}>
                Please sign in to submit a moderation report.
              </p>
              <Link
                href={`/login?next=${encodeURIComponent(`/marketplace/${listing.id}`)}`}
                className="btn btn-primary"
              >
                Log in to continue
              </Link>
            </div>
          ) : (
            <form onSubmit={handleReportSubmit}>
              {reportError && <ErrorNotice message={reportError} />}
              <label>
                <span>Reason *</span>
                <select
                  value={reportReason}
                  onChange={e => setReportReason(e.target.value)}
                  required
                >
                  {REPORT_REASONS.map(reason => (
                    <option key={reason} value={reason}>
                      {reason}
                    </option>
                  ))}
                </select>
              </label>

              <label>
                <span>Additional details (optional)</span>
                <textarea
                  rows={3}
                  maxLength={1500}
                  value={reportDetails}
                  onChange={e => setReportDetails(e.target.value)}
                  placeholder="Provide specific details to help our moderation team review this listing."
                />
              </label>

              <div className="inline-actions" style={{ justifyContent: 'flex-end' }}>
                <button
                  type="button"
                  className="btn btn-outline"
                  disabled={reportBusy}
                  onClick={() => setReportOpen(false)}
                >
                  Cancel
                </button>
                <button type="submit" className="btn btn-danger" disabled={reportBusy}>
                  {reportBusy ? 'Submitting…' : 'Submit report'}
                </button>
              </div>
            </form>
          )}
        </div>
      </dialog>
    </section>
  );
}
