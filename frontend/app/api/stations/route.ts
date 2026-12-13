import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';
import { platformFailure } from '@/lib/platform-server';

function createAnonClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co';
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-key';
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

/**
 * The public catalog is the same for everyone, so each server instance keeps it
 * for 30 seconds (the same window the CDN header allows). Live charger status
 * still reaches open pages through the realtime connection.
 */
const CATALOG_MS = 30_000;
const catalogCache = new Map<string, { expires: number; rows: Promise<{ status: string }[]> }>();

function catalog(city: string | null) {
  const key = city ?? '';
  const hit = catalogCache.get(key);
  if (hit && hit.expires > Date.now()) return hit.rows;
  const rows = (async () => {
    const result = await createAnonClient().rpc('catalog_discovery', { station_filter: null, city_filter: city });
    if (result.error) throw result.error;
    return (result.data || []) as { status: string }[];
  })();
  // Don't keep failures: the next request tries again.
  rows.catch(() => catalogCache.delete(key));
  if (catalogCache.size > 200) catalogCache.clear();
  catalogCache.set(key, { expires: Date.now() + CATALOG_MS, rows });
  return rows;
}

export async function GET(request: Request) {
  try {
    const query = new URL(request.url).searchParams;
    const rows = await catalog(query.get('city') || null);
    const status = query.get('status')?.toUpperCase();
    const data = status ? rows.filter((s: { status: string }) => s.status === status) : rows;
    return NextResponse.json(data, {
      status: 200,
      headers: { 'Cache-Control': 'public, s-maxage=30, stale-while-revalidate=60' },
    });
  } catch (error) { return platformFailure(error); }
}
