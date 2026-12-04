'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  Archive,
  CarFront,
  CheckCircle2,
  Eye,
  Package,
  PauseCircle,
  Pencil,
  PlayCircle,
  PlusCircle,
} from 'lucide-react';
import { EmptyState, ErrorNotice, LoadingState, PageHeading } from '@/components/Interface';
import { ConfirmActionDialog, MarketplaceAuthPrompt } from './MarketplaceShell';
import {
  conditionLabel,
  formatPkr,
  marketplaceApi,
  MarketplaceApiError,
  resolveListingImageUrl,
  statusLabel,
  type ListingStatus,
  type MarketplaceListing,
} from '@/lib/api/marketplace';
import { useAuth } from '@/lib/auth-context';

type PendingAction = {
  type: 'activate' | 'pause' | 'sold' | 'archive';
  listing: MarketplaceListing;
};

const STATUS_TABS: { value: 'ALL' | ListingStatus; label: string }[] = [
  { value: 'ALL', label: 'All' },
  { value: 'ACTIVE', label: 'Active' },
  { value: 'DRAFT', label: 'Drafts' },
  { value: 'PAUSED', label: 'Paused' },
  { value: 'SOLD', label: 'Sold' },
  { value: 'ARCHIVED', label: 'Archived' },
];

export default function SellerListingsView() {
  const { user, loading: authLoading } = useAuth();

  const [tab, setTab] = useState<'ALL' | ListingStatus>('ALL');
  const [listings, setListings] = useState<MarketplaceListing[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [actionError, setActionError] = useState('');
  const [actionSuccess, setActionSuccess] = useState('');
  const [pendingAction, setPendingAction] = useState<PendingAction | null>(null);
  const [actionBusy, setActionBusy] = useState(false);

  const loadListings = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError('');
    try {
      const rows = await marketplaceApi.getMyListings(undefined, true);
      setListings(rows);
    } catch (err) {
      setError(
        err instanceof MarketplaceApiError
          ? err.message
          : 'Could not load your seller listings.',
      );
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (!authLoading && user) {
      void loadListings();
    } else if (!authLoading) {
      setLoading(false);
    }
  }, [authLoading, user, loadListings]);

  const visibleListings = useMemo(() => {
    if (tab === 'ALL') return listings.filter(l => l.status !== 'ARCHIVED');
    return listings.filter(l => l.status === tab);
  }, [listings, tab]);

  async function executePendingAction() {
    if (!pendingAction) return;
    setActionBusy(true);
    setActionError('');
    setActionSuccess('');
    const { type, listing } = pendingAction;
    try {
      if (type === 'activate') {
        await marketplaceApi.activateListing(listing.id);
        setActionSuccess(`"${listing.title}" is now active.`);
      } else if (type === 'pause') {
        await marketplaceApi.pauseListing(listing.id);
        setActionSuccess(`"${listing.title}" has been paused.`);
      } else if (type === 'sold') {
        await marketplaceApi.markListingSold(listing.id);
        setActionSuccess(`"${listing.title}" is marked as sold.`);
      } else {
        await marketplaceApi.archiveListing(listing.id);
        setActionSuccess(`"${listing.title}" has been archived.`);
      }
      setPendingAction(null);
      await loadListings();
    } catch (err) {
      setActionError(
        err instanceof MarketplaceApiError
          ? err.message
          : 'Could not update the listing.',
      );
      setPendingAction(null);
    } finally {
      setActionBusy(false);
    }
  }

  if (authLoading) {
    return (
      <section className="mp-wrap mp-page">
        <LoadingState label="Loading seller listings" />
      </section>
    );
  }

  if (!user) {
    return (
      <MarketplaceAuthPrompt
        title="Sign in to manage your listings"
        description="Log in to create, edit, pause, activate, archive, or mark your marketplace listings as sold."
        nextPath="/marketplace/seller/listings"
      />
    );
  }

  if (loading) {
    return (
      <section className="mp-wrap mp-page">
        <LoadingState label="Loading seller listings" />
      </section>
    );
  }

  const dialogCopy = pendingAction
    ? {
        activate: {
          title: 'Activate listing?',
          description: `Make "${pendingAction.listing.title}" publicly visible to buyers on the EV Grid Marketplace.`,
          confirmLabel: 'Activate listing',
          danger: false,
        },
        pause: {
          title: 'Pause listing?',
          description: `Temporarily hide "${pendingAction.listing.title}" from public search results. You can re-activate it anytime.`,
          confirmLabel: 'Pause listing',
          danger: false,
        },
        sold: {
          title: 'Mark listing as sold?',
          description: `Confirm "${pendingAction.listing.title}" has been sold. Buyers will no longer see it in active discovery.`,
          confirmLabel: 'Mark sold',
          danger: false,
        },
        archive: {
          title: 'Archive & delete listing?',
          description: `Move "${pendingAction.listing.title}" to Archived. It will be removed from public discovery and active listings.`,
          confirmLabel: 'Archive listing',
          danger: true,
        },
      }[pendingAction.type]
    : null;

  return (
    <section className="mp-wrap mp-page">
      <PageHeading
        eyebrow="Seller Hub"
        title="My marketplace listings"
        description="Create, edit, pause, activate, mark sold, or archive your vehicle and parts listings."
        action={
          <Link href="/marketplace/sell" className="btn btn-primary">
            <PlusCircle size={16} aria-hidden="true" /> Create listing
          </Link>
        }
      />

      <div className="tab-row" role="tablist" aria-label="Filter listings by status">
        {STATUS_TABS.map(item => (
          <button
            key={item.value}
            type="button"
            role="tab"
            aria-selected={tab === item.value}
            className={`tab ${tab === item.value ? 'active' : ''}`}
            onClick={() => setTab(item.value)}
          >
            {item.label}
          </button>
        ))}
      </div>

      {actionError && (
        <div style={{ marginBottom: 16 }}>
          <ErrorNotice message={actionError} />
        </div>
      )}
      {actionSuccess && (
        <div className="ui-notice" role="status" style={{ marginBottom: 16 }}>
          {actionSuccess}
        </div>
      )}

      {error ? (
        <ErrorNotice message={error} retry={loadListings} />
      ) : visibleListings.length === 0 ? (
        <EmptyState
          title={`No ${tab === 'ALL' ? '' : statusLabel(tab).toLowerCase() + ' '}listings found`}
          description="Create a new electric vehicle or component listing to get started."
          action={
            <Link href="/marketplace/sell" className="btn btn-primary">
              Create your first listing
            </Link>
          }
        />
      ) : (
        <div style={{ display: 'grid', gap: 14 }}>
          {visibleListings.map(listing => {
            const primary =
              listing.images.find(img => img.is_primary) || listing.images[0] || null;
            const imgUrl = primary ? resolveListingImageUrl(primary) : null;
            const isArchived = listing.status === 'ARCHIVED';

            return (
              <article key={listing.id} className="mp-seller-item">
                <div className="mp-seller-thumb">
                  {imgUrl ? (
                    <img src={imgUrl} alt={primary?.alt_text || listing.title} />
                  ) : listing.listing_type === 'vehicle' ? (
                    <CarFront size={28} color="var(--green)" aria-hidden="true" />
                  ) : (
                    <Package size={28} color="var(--green)" aria-hidden="true" />
                  )}
                </div>

                <div style={{ minWidth: 0, display: 'grid', gap: 6 }}>
                  <div className="inline-actions">
                    <span className={`badge ${listing.status === 'ACTIVE' ? '' : listing.status === 'SOLD' ? 'amber' : 'gray'}`}>
                      {statusLabel(listing.status)}
                    </span>
                    <span className="badge gray">{conditionLabel(listing.condition)}</span>
                    {listing.category && (
                      <span style={{ fontSize: 12, color: 'var(--muted)' }}>
                        {listing.category.name}
                      </span>
                    )}
                  </div>

                  <h2 style={{ fontSize: '1.1rem', margin: 0 }}>
                    <Link href={`/marketplace/${listing.id}`}>{listing.title}</Link>
                  </h2>

                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 14, fontSize: 13, color: 'var(--muted)' }}>
                    <strong style={{ color: 'var(--dark)' }}>{formatPkr(listing.price)}</strong>
                    <span>{listing.city}</span>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                      <Eye size={13} aria-hidden="true" /> {listing.views_count} views
                    </span>
                  </div>
                </div>

                <div className="inline-actions">
                  {!isArchived && (
                    <Link
                      href={`/marketplace/sell?edit=${listing.id}`}
                      className="btn btn-outline btn-sm"
                    >
                      <Pencil size={14} aria-hidden="true" /> Edit
                    </Link>
                  )}

                  {(listing.status === 'DRAFT' ||
                    listing.status === 'PAUSED' ||
                    listing.status === 'REJECTED') &&
                    !isArchived && (
                      <button
                        type="button"
                        className="btn btn-primary btn-sm"
                        onClick={() => setPendingAction({ type: 'activate', listing })}
                      >
                        <PlayCircle size={14} aria-hidden="true" /> Activate
                      </button>
                    )}

                  {listing.status === 'ACTIVE' && (
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => setPendingAction({ type: 'pause', listing })}
                    >
                      <PauseCircle size={14} aria-hidden="true" /> Pause
                    </button>
                  )}

                  {(listing.status === 'ACTIVE' || listing.status === 'PAUSED') && (
                    <button
                      type="button"
                      className="btn btn-outline btn-sm"
                      onClick={() => setPendingAction({ type: 'sold', listing })}
                    >
                      <CheckCircle2 size={14} aria-hidden="true" /> Mark sold
                    </button>
                  )}

                  {!isArchived && (
                    <button
                      type="button"
                      className="btn btn-danger-quiet btn-sm"
                      onClick={() => setPendingAction({ type: 'archive', listing })}
                    >
                      <Archive size={14} aria-hidden="true" /> Archive
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}

      <ConfirmActionDialog
        open={Boolean(pendingAction && dialogCopy)}
        title={dialogCopy?.title || ''}
        description={dialogCopy?.description || ''}
        confirmLabel={dialogCopy?.confirmLabel || 'Confirm'}
        danger={dialogCopy?.danger}
        busy={actionBusy}
        onConfirm={executePendingAction}
        onCancel={() => setPendingAction(null)}
      />
    </section>
  );
}
