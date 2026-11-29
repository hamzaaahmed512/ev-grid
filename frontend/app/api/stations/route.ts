import { createClient } from '@supabase/supabase-js';
import { NextResponse } from 'next/server';
import { platformFailure } from '@/lib/platform-server';

function createAnonClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || 'https://placeholder.supabase.co';
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || 'placeholder-key';
  return createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
}

export async function GET(request: Request) {
  try {
    const client = createAnonClient(); const query = new URL(request.url).searchParams;
    const result = await client.rpc('catalog_discovery', { station_filter: null, city_filter: query.get('city') || null });
    if (result.error) throw result.error;
    const status = query.get('status')?.toUpperCase();
    const data = status ? (result.data || []).filter((s: { status: string }) => s.status === status) : result.data || [];
    return NextResponse.json(data, {
      status: 200,
      headers: { 'Cache-Control': 'public, s-maxage=30, stale-while-revalidate=60' },
    });
  } catch (error) { return platformFailure(error); }
}
