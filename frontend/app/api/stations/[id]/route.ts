import { createClient } from '@/lib/supabase/server';
import { json } from '@/lib/partner-server';
import { platformFailure } from '@/lib/platform-server';
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const station = Number((await params).id); if (!Number.isSafeInteger(station) || station < 1) return json({ error: 'Invalid station ID.' }, 400);
    const client = await createClient(); const result = await client.rpc('catalog_discovery', { station_filter: station, city_filter: null });
    if (result.error) throw result.error;
    return result.data?.length ? json(result.data[0]) : json({ error: 'Station not found.' }, 404);
  } catch (error) { return platformFailure(error); }
}
