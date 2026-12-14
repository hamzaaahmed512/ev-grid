import { createClient } from './supabase/server';
import { json } from './partner-server';
import { friendlyDbMessage } from './friendly-errors';
import { getVerifiedUser } from '@/lib/supabase/verified-user';
export async function platformSession(request: Request) {
  const origin = request.headers.get('origin');
  if (request.method !== 'GET' && origin && origin !== new URL(request.url).origin) throw new Response('Invalid request origin.', { status: 403 });
  const client = await createClient();
  const user = await getVerifiedUser(client);
  if (!user) throw new Response('Please sign in to continue.', { status: 401 });
  return { client, user };
}
type Area = 'reviews' | 'messages' | 'notifications' | 'stations' | 'listings' | 'payments' | 'admin' | 'testing';
const fallbacks: Record<Area, { invalid: string; denied: string; conflict: string; down: string }> = {
  reviews: { invalid: 'Check the rating and text, then try again.', denied: 'You can only review stations after a completed charging session.', conflict: 'This review changed in the meantime. Reload and try again.', down: 'Reviews aren’t available right now. Please try again shortly.' },
  messages: { invalid: 'Your message couldn’t be sent. Keep it under 1,000 characters and try again.', denied: 'You can only message about your own reservations.', conflict: 'This conversation changed. Reload and try again.', down: 'Messages aren’t available right now. Please try again shortly.' },
  notifications: { invalid: 'That notification couldn’t be updated.', denied: 'Please sign in again to see your notifications.', conflict: 'Your notifications changed. Reload and try again.', down: 'Notifications aren’t available right now. Please try again shortly.' },
  stations: { invalid: 'That station search couldn’t be run. Adjust the filters and try again.', denied: 'You don’t have access to this station.', conflict: 'This station changed. Reload and try again.', down: 'Station information isn’t available right now. Please try again shortly.' },
  listings: { invalid: 'Check the location and its chargers, then try again.', denied: 'You can only change your own locations.', conflict: 'This location changed in another tab. Reload and try again.', down: 'Publishing isn’t available right now. Please try again shortly.' },
  payments: { invalid: 'Check the amount and try again.', denied: 'You don’t have access to these payments.', conflict: 'These payments changed. Reload and try again.', down: 'Payment information isn’t available right now. Please try again shortly.' },
  admin: { invalid: 'Check the details and try again.', denied: 'Administrator access is required.', conflict: 'This item changed in the meantime. Reload and try again.', down: 'This admin tool isn’t available right now. Please try again shortly.' },
  testing: { invalid: 'Choose a valid test reservation and action.', denied: 'This only works for your own test reservations.', conflict: 'This test reservation changed. Reload and try again.', down: 'Test tools aren’t available right now.' },
};
export function platformFailure(error: unknown, area: Area = 'stations') {
  if (error instanceof Response) return error;
  const code = (error as { code?: string }).code;
  const text = fallbacks[area];
  const specific = friendlyDbMessage(error);
  if (code === '42501') return json({ error: specific || text.denied }, 403);
  if (code === 'P0002') return json({ error: specific || 'We couldn’t find this item. It may have been removed.' }, 404);
  if (['23505','23514','40001','40P01','23P01'].includes(code || '')) return json({ error: specific || text.conflict }, 409);
  if (['22023','22P02','P0001'].includes(code || '')) return json({ error: specific || text.invalid }, 400);
  return json({ error: text.down }, 503);
}
