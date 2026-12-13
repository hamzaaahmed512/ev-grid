import { QueryClient } from '@tanstack/react-query';

/**
 * Shared browser-side query cache for owner (business portal) data.
 *
 * The business pages call the FastAPI backend directly from client effects.
 * Keeping the cache at the API layer lets every existing page benefit without
 * changing its data-fetching style: a repeat visit renders the cached response
 * immediately, and simultaneous requests for the same resource are deduped.
 */
export const ownerQueryClient = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 60_000,
      gcTime: 10 * 60_000,
      retry: false,
      refetchOnWindowFocus: false,
    },
  },
});

export const ownerQueryKeys = {
  all: ['owner'] as const,
  dashboard: () => ['owner', 'dashboard'] as const,
  stations: (page: number, pageSize: number) =>
    ['owner', 'stations', page, pageSize] as const,
  station: (id: number) => ['owner', 'station', id] as const,
  bookings: (query: string) => ['owner', 'bookings', query] as const,
  upcoming: () => ['owner', 'bookings', 'upcoming'] as const,
  earnings: (query: string) => ['owner', 'earnings', query] as const,
};

/** Mark every owner query stale. Active observers refetch; cached pages reload on next visit. */
export function invalidateOwnerQueries(): Promise<void> {
  return ownerQueryClient.invalidateQueries({ queryKey: ownerQueryKeys.all });
}

/** The signed-in driver's bookings, shared by the overview and My Bookings. */
export const driverBookingsKey = (userId: string | number | undefined) => ['driver-bookings', userId] as const;
