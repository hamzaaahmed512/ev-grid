import { readRoles } from '@/lib/roles';
import { getLegacyUserId } from '@/lib/supabase/identity';
import { platformSession, platformFailure } from '@/lib/platform-server';
import { json } from '@/lib/partner-server';

type ReviewRow = {
  id: number | string;
  booking_id: number | null;
  station_id: number;
  author_id: string;
  rating: number;
  body: string | null;
  reply: string | null;
  hidden: boolean | null;
  created_at: string;
  updated_at?: string | null;
};

type StationSummary = {
  id: number;
  name: string | null;
  city: string | null;
  address: string | null;
};

type CompletedBookingRow = {
  id: number;
  user_id: number;
  station_id: number;
  start_time: string;
  end_time: string | null;
  status: string;
  created_at: string | null;
  station: StationSummary | StationSummary[] | null;
};

export async function GET(request: Request) {
  try {
    const { client, user } = await platformSession(request);

    const roles = await readRoles(client, user.id);
    if (!roles.includes('driver')) {
      return json({ error: 'Only driver accounts can access ratings and reviews.' }, 403);
    }

    const legacyUserId = await getLegacyUserId(client, user);
    if (!legacyUserId) {
      console.error('GET /api/reviews/me missing public.users profile for auth user:', user.id);
      return json({ error: 'User profile not provisioned' }, 401);
    }

    const [reviewsResult, bookingsResult] = await Promise.all([
      client
        .from('station_reviews')
        .select('id, booking_id, station_id, author_id, rating, body, reply, hidden, created_at, updated_at')
        .eq('author_id', user.id)
        .order('created_at', { ascending: false }),
      client
        .from('bookings')
        .select(
          'id, user_id, station_id, start_time, end_time, status, created_at, station:stations(id, name, city, address)'
        )
        .eq('user_id', legacyUserId)
        .eq('status', 'COMPLETED')
        .order('start_time', { ascending: false }),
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

    const stationMap = new Map<number, StationSummary>();
    for (const booking of bookingRows) {
      const station = Array.isArray(booking.station) ? booking.station[0] : booking.station;
      if (station && Number.isSafeInteger(Number(station.id))) {
        stationMap.set(Number(station.id), station);
      }
    }

    const missingReviewStationIds = [
      ...new Set(
        reviewRows
          .map(r => Number(r.station_id))
          .filter(id => Number.isSafeInteger(id) && id > 0 && !stationMap.has(id))
      ),
    ];

    if (missingReviewStationIds.length > 0) {
      const { data: stationRows, error: stationsError } = await client
        .from('stations')
        .select('id, name, city, address')
        .in('id', missingReviewStationIds);

      if (stationsError) {
        console.error('GET /api/reviews/me stations lookup failed:', stationsError);
        throw stationsError;
      }

      for (const station of (stationRows ?? []) as StationSummary[]) {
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
      seenPendingStations.add(stationId);
      pending.push({
        booking_id: Number(booking.id),
        station_id: stationId,
        station_name: station?.name?.trim() || `Station #${stationId}`,
        station_city: station?.city?.trim() || null,
        station_address: station?.address?.trim() || null,
        completed_at: booking.end_time ?? booking.start_time,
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
