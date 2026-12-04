'use client';

import { useCallback, useEffect, useState } from 'react';
import { useAuth } from '@/lib/auth-context';
import { marketplaceApi, MarketplaceApiError } from '@/lib/api/marketplace';

export function useMarketplaceFavorites() {
  const { user } = useAuth();
  const [favoriteIds, setFavoriteIds] = useState<Set<number>>(new Set());
  const [busyIds, setBusyIds] = useState<Set<number>>(new Set());
  const [feedback, setFeedback] = useState<string>('');

  const reloadFavorites = useCallback(async () => {
    if (!user) {
      setFavoriteIds(new Set());
      return;
    }
    try {
      const rows = await marketplaceApi.listFavorites();
      setFavoriteIds(new Set(rows.map(row => row.listing_id)));
    } catch {
      // Ignore silent background sync errors when session is hydrating.
    }
  }, [user]);

  useEffect(() => {
    void reloadFavorites();
  }, [reloadFavorites]);

  const toggleFavorite = useCallback(
    async (listingId: number, currentlyFavorited: boolean): Promise<boolean> => {
      if (!user) {
        setFeedback('Sign in to save listings to your favorites.');
        return false;
      }
      setFeedback('');
      setBusyIds(prev => new Set(prev).add(listingId));
      try {
        if (currentlyFavorited) {
          await marketplaceApi.removeFavorite(listingId);
          setFavoriteIds(prev => {
            const next = new Set(prev);
            next.delete(listingId);
            return next;
          });
        } else {
          await marketplaceApi.addFavorite(listingId);
          setFavoriteIds(prev => new Set(prev).add(listingId));
        }
        return true;
      } catch (err) {
        const message =
          err instanceof MarketplaceApiError
            ? err.message
            : 'Could not update favorites.';
        setFeedback(message);
        return false;
      } finally {
        setBusyIds(prev => {
          const next = new Set(prev);
          next.delete(listingId);
          return next;
        });
      }
    },
    [user],
  );

  return {
    favoriteIds,
    busyIds,
    favoriteFeedback: feedback,
    clearFavoriteFeedback: () => setFeedback(''),
    toggleFavorite,
    reloadFavorites,
  };
}
