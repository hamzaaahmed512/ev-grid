import { json } from '@/lib/partner-server';
import { platformFailure, platformSession } from '@/lib/platform-server';

// GET /api/booking-photos?ids=1,2,3 → { photos: { "1": "https://…" } } for the other person on each reservation.
export async function GET(request: Request) {
  try {
    const { client } = await platformSession(request);
    const ids = (new URL(request.url).searchParams.get('ids') || '').split(',').map(Number)
      .filter(id => Number.isSafeInteger(id) && id > 0).slice(0, 100);
    if (!ids.length) return json({ photos: {} });
    const { data, error } = await client.rpc('booking_contact_photos', { ids });
    // Photos are a nice-to-have: before the migration runs, just show initials.
    if (error) return json({ photos: {} });
    const photos: Record<string, string> = {};
    for (const row of (data || []) as { booking_id: number; photo: string | null }[]) if (row.photo) photos[row.booking_id] = row.photo;
    return json({ photos });
  } catch (error) { return platformFailure(error, 'messages'); }
}
