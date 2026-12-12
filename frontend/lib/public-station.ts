import 'server-only';
import { cache } from 'react';
import type { ApiStation } from './api';

export const publicStation = cache(async (id: number): Promise<ApiStation | null> => {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return null;
  try {
    const response = await fetch(new URL('/rest/v1/rpc/catalog_discovery', url), {
      method: 'POST',
      headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' },
      body: JSON.stringify({ station_filter: id, city_filter: null }),
      signal: AbortSignal.timeout(1500),
      next: { revalidate: 60 },
    });
    if (!response.ok) return null;
    const stations = await response.json() as ApiStation[];
    return stations.find(station => station.id === id) ?? null;
  } catch {
    return null;
  }
});
