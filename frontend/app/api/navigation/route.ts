import { createClient } from '@/lib/supabase/server';
import { readRoles } from '@/lib/roles';
import { json } from '@/lib/partner-server';

export async function GET() {
  try {
    const client = await createClient();
    const { data: { user }, error } = await client.auth.getUser();
    if (error || !user) return json({ error: 'Please sign in to view account navigation.' }, 401);
    const roles = await readRoles(client, user.id);
    // Explicit ownership remains necessary for admins, whose RLS can read other applications.
    const applications = await client.from('partner_applications').select('id').eq('user_id', user.id).limit(3);
    if (applications.error) return json({ userId: user.id, roles, applicationCount: null, updates: [], updatesUnavailable: true });
    if (!applications.data.length) return json({ userId: user.id, roles, applicationCount: 0, updates: [], updatesUnavailable: false });
    const events = await client.from('partner_application_events').select('id,application_id,status,message,created_at')
      .in('application_id', applications.data.map(application => application.id)).order('created_at', { ascending: false }).order('id', { ascending: false }).limit(8);
    return json({ userId: user.id, roles, applicationCount: applications.data.length, updates: events.data || [], updatesUnavailable: !!events.error });
  } catch { return json({ error: 'Account navigation could not be loaded. Please try again.' }, 503); }
}
