'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { EmptyState, ErrorNotice, PageHeading } from '@/components/Interface';
import { ListingCard, ListingGridSkeleton } from './ListingCard';
import { MarketplaceAuthPrompt } from './MarketplaceShell';
import {
  marketplaceApi,
  MarketplaceApiError,
  type MarketplaceFavorite,
} from '@/lib/api/marketplace';
import { useAuth } from '@/lib/auth-context';

export default function FavoritesView() {
  const { user, loading: authLoading } = useAuth();
  const [favorites, setFavorites] = useState<MarketplaceFavorite[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [removingId, setRemovingId] = useState<number | null>(null);
  const [notice, setNotice] = useState('');

  const loadFavorites = useCallback(async () => {
    if (!user) return;
    setLoading(true);
    setError('');
    try {
      const rows = await marketplaceApi.listFavorites();
      setFavorites(rows);
    } catch (err) {
      setError(
        err instanceof MarketplaceApiError
          ? err.message
          : 'Could not load your saved listings.',
      );
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    if (!authLoading && user) {
      void loadFavorites();
    } else if (!authLoading) {
      setLoading(false);
    }
  }, [authLoading, user, loadFavorites]);

  async function handleRemove(listingId: number) {
    setRemovingId(listingId);
    setNotice('');
    try {
      await marketplaceApi.removeFavorite(listingId);
      setFavorites(prev => prev.filter(item => item.listing_id !== listingId));
      setNotice('Removed listing from your favorites.');
    } catch (err) {
      setNotice(
        err instanceof MarketplaceApiError
          ? err.message
          : 'Could not remove favorite.',
      );
    } finally {
      setRemovingId(null);
    }
  }

  if (authLoading) {
    return (
      <section className="mp-wrap mp-page">
        <PageHeading
          eyebrow="Saved Items"
          title="Your marketplace favorites"
          description="Keep track of electric vehicles and parts you are comparing."
        />
        <ListingGridSkeleton count={3} />
      </section>
    );
  }

  if (!user) {
    return (
      <MarketplaceAuthPrompt
        title="Sign in to view your favorites"
        description="Save electric vehicles and parts while browsing so you can compare specs and contact sellers later."
        nextPath="/marketplace/favorites"
      />
    );
  }

  if (loading) {
    return (
      <section className="mp-wrap mp-page">
        <PageHeading
          eyebrow="Saved Items"
          title="Your marketplace favorites"
          description="Keep track of electric vehicles and parts you are comparing."
        />
        <ListingGridSkeleton count={3} />
      </section>
    );
  }

  const savedWithListings = favorites.filter(f => f.listing !== null);

  return (
    <section className="mp-wrap mp-page">
      <PageHeading
        eyebrow="Saved Items"
        title="Your marketplace favorites"
        description="Electric vehicles and components you saved for quick comparison."
        action={
          <div className="inline-actions">
            <Link href="/marketplace/vehicles" className="btn btn-outline btn-sm">
              Browse Vehicles
            </Link>
            <Link href="/marketplace/parts" className="btn btn-outline btn-sm">
              Browse Parts
            </Link>
          </div>
        }
      />

      {notice && (
        <div className="ui-notice" role="status" style={{ marginBottom: 18 }}>
          {notice}
        </div>
      )}

      {error ? (
        <ErrorNotice message={error} retry={loadFavorites} />
      ) : savedWithListings.length === 0 ? (
        <EmptyState
          title="No saved listings yet"
          description="Tap the heart icon on any vehicle or part listing to save it here."
          action={
            <div className="inline-actions center">
              <Link href="/marketplace/vehicles" className="btn btn-primary">
                Explore Electric Vehicles
              </Link>
              <Link href="/marketplace/parts" className="btn btn-outline">
                Explore EV Parts
              </Link>
            </div>
          }
        />
      ) : (
        <div className="mp-listing-grid">
          {savedWithListings.map(fav => (
            <ListingCard
              key={fav.listing_id}
              listing={fav.listing!}
              favorited
              favoriteBusy={removingId === fav.listing_id}
              onToggleFavorite={id => void handleRemove(id)}
              showStatus
            />
          ))}
        </div>
      )}
    </section>
  );
}
