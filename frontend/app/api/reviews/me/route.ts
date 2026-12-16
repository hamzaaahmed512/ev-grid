import { createClient as createServiceClient } from '@supabase/supabase-js';
import { readRoles } from '@/lib/roles';
import { getLegacyUserId } from '@/lib/supabase/identity';
import { platformSession, platformFailure } from '@/lib/platform-server';
import { json } from '@/lib/partner-server';

type ReviewRow = {
  id: number | string;
  booking_id: number | null;
  station_id: number;
  rating: number;
  body: string | null;
  reply: string | null;
  hidden: boolean | null;
  created_at: string;
  updated_at?: string | null;
};

type CompletedBookingRow = {
  id: number;
  station_id: number;
  end_time: string | null;
  updated_at: string | null;
  start_time: string;
};

type StationLookupRow = {
  id: number;
  name: string | null;
  city: string | null;
  address: string | null;
  owner_id: number | null;
};

function getServiceLookupClient() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    return null;
  }
  return createServiceClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export async function GET(request: Request) {
  try {
    const { client, user } = await platformSession(request);

    const roles = await readRoles(client, user.id);
    if (!roles.includes('driver')) {
      return json({ error: 'Only driver accounts can access ratings and reviews.' }, 403);
    }

    const appUserId = await getLegacyUserId(client, user);
    if (!appUserId) {
      console.error('GET /api/reviews/me missing public.users profile for auth user:', user.id);
      return json(
        { error: 'Your account profile is not set up yet. Please contact support.' },
        403
      );
    }

    const dbReader = getServiceLookupClient() ?? client;

    const [reviewsResult, bookingsResult] = await Promise.all([
      dbReader
        .from('station_reviews')
        .select('id, booking_id, station_id, rating, body, reply, hidden, created_at, updated_at')
        .eq('author_id', user.id)
        .order('created_at', { ascending: false }),
      client
        .from('bookings')
        .select('id, station_id, end_time, updated_at, start_time')
        .eq('user_id', appUserId)
        .ilike('status', 'COMPLETED')
        .order('end_time', { ascending: false }),
    ]);

    if (reviewsResult.error) {
      console.error('GET /api/reviews/me station_reviews query failed:', reviewsResult.error);
      throw reviewsResult.error;
    }

    if (bookingsResult.error) {
      console.error('GET /api/reviews/me bookings query failed:', bookingsResult.error);
      throw bookingsResult.error;
    }

    const reviewRows = (reviewsResult.data ?? []) as ReviewRow[];
    const bookingRows = (bookingsResult.data ?? []) as CompletedBookingRow[];

    const stationIds = [
      ...new Set(
        [...reviewRows.map(r => Number(r.station_id)), ...bookingRows.map(b => Number(b.station_id))].filter(
          id => Number.isSafeInteger(id) && id > 0
        )
      ),
    ];

    const stationMap = new Map<number, StationLookupRow>();
    if (stationIds.length > 0) {
      const { data: stationRows, error: stationsError } = await dbReader
        .from('stations')
        .select('id, name, city, address, owner_id')
        .in('id', stationIds);

      if (stationsError) {
        console.error('GET /api/reviews/me stations lookup failed:', stationsError);
        throw stationsError;
      }

      for (const station of (stationRows ?? []) as StationLookupRow[]) {
        stationMap.set(Number(station.id), station);
      }
    }

    const mine = reviewRows.map(row => {
      const stationId = Number(row.station_id);
      const station = stationMap.get(stationId);
      return {
        id: row.id,
        booking_id: row.booking_id ?? null,
        station_id: stationId,
        station_name: station?.name?.trim() || `Station #${stationId}`,
        station_city: station?.city?.trim() || null,
        station_address: station?.address?.trim() || null,
        rating: Number(row.rating),
        body: row.body ?? null,
        reply: row.reply ?? null,
        hidden: Boolean(row.hidden),
        created_at: row.created_at,
        updated_at: row.updated_at ?? row.created_at,
      };
    });

    const reviewedStationIds = new Set(mine.map(item => item.station_id));
    const seenPendingStations = new Set<number>();
    const pending: Array<{
      booking_id: number;
      station_id: number;
      station_name: string;
      station_city: string | null;
      station_address: string | null;
      completed_at: string;
    }> = [];

    for (const booking of bookingRows) {
      const stationId = Number(booking.station_id);
      if (!Number.isSafeInteger(stationId) || stationId < 1) continue;
      if (reviewedStationIds.has(stationId) || seenPendingStations.has(stationId)) continue;

      const station = stationMap.get(stationId);
      if (station?.owner_id != null && Number(station.owner_id) === appUserId) continue;

      seenPendingStations.add(stationId);
      pending.push({
        booking_id: Number(booking.id),
        station_id: stationId,
        station_name: station?.name?.trim() || `Station #${stationId}`,
        station_city: station?.city?.trim() || null,
        station_address: station?.address?.trim() || null,
        completed_at: booking.end_time ?? booking.updated_at ?? booking.start_time,
      });
    }

    return json({ mine, pending });
  } catch (error) {
    if (!(error instanceof Response)) {
      console.error('GET /api/reviews/me failed:', error);
    }
    return platformFailure(error, 'reviews');
  }
}
