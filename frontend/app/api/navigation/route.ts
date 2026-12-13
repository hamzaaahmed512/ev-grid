import { createClient } from '@/lib/supabase/server';
import { getVerifiedUser } from '@/lib/supabase/verified-user';
import { readRolesCached } from '@/lib/roles';
import { json } from '@/lib/partner-server';
export async function GET() {
  try {
    const client = await createClient();
    const user = await getVerifiedUser(client);
    if (!user) return json({ error: 'Please sign in to view account navigation.' }, 401);
    const [roles, applications, inbox] = await Promise.all([
      readRolesCached(client, user.id),
      client.from('partner_applications').select('id').eq('user_id', user.id).limit(3),
      client.rpc('read_platform_notifications', { requested_page: 1 }),
    ]);
    return json({ userId: user.id, roles, applicationCount: applications.error ? null : applications.data.length,
      unread: inbox.data?.unread || 0, updates: inbox.data?.items || [], updatesUnavailable: !!inbox.error });
  } catch { return json({ error: 'Account navigation could not be loaded. Please try again.' }, 503); }
}
