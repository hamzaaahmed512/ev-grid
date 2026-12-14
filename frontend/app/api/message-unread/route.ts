import { createClient } from '@supabase/supabase-js';
import { json, uuid } from '@/lib/partner-server';
import { platformFailure, platformSession } from '@/lib/platform-server';

export async function GET(request: Request) {
  try {
    const { client, user } = await platformSession(request);
    const { count, error } = await client.from('platform_notifications')
      .select('id', { count: 'exact', head: true })
      .eq('user_id', user.id).is('read_at', null).like('event_key', 'booking-message:%');
    if (error) throw error;
    return json({ unread: count ?? 0 });
  } catch (error) {
    return platformFailure(error, 'messages');
  }
}

export async function PATCH(request: Request) {
  try {
    const { user } = await platformSession(request);
    const input = await request.json().catch(() => null);
    const ids: unknown = input?.ids;
    if (!Array.isArray(ids) || ids.length === 0 || ids.length > 50
      || !ids.every(id => typeof id === 'string' && uuid(id))) {
      return json({ error: 'Invalid message IDs.' }, 400);
    }

    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (!url || !key) throw new Error('Notification storage is unavailable.');
    const client = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });
    const { error } = await client.from('platform_notifications')
      .update({ read_at: new Date().toISOString() })
      .eq('user_id', user.id).is('read_at', null)
      .in('event_key', ids.map(id => `booking-message:${id.toLowerCase()}`));
    if (error) throw error;
    return json({ success: true });
  } catch (error) {
    return platformFailure(error, 'messages');
  }
}
