import { createClient } from '@/lib/supabase/server';
import { json } from '@/lib/partner-server';
import { platformFailure } from '@/lib/platform-server';
export async function GET(request: Request) {
  try {
    const client = await createClient(); const query = new URL(request.url).searchParams;
    const result = await client.rpc('catalog_discovery', { station_filter: null, city_filter: query.get('city') || null });
    if (result.error) throw result.error;
    const status = query.get('status')?.toUpperCase();
    return json(status ? (result.data || []).filter((s: { status: string }) => s.status === status) : result.data || []);
  } catch (error) { return platformFailure(error); }
}
