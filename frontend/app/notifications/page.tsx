import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { getVerifiedUser } from '@/lib/supabase/verified-user';
import { portalRole, readRolesCached } from '@/lib/roles';
import NotificationCenter, { type NotificationInbox } from '@/components/NotificationCenter';

export default async function Page() {
  const client = await createClient();
  const user = await getVerifiedUser(client);
  if (!user) redirect('/login');

  const [rolesResult, inboxResult] = await Promise.all([
    readRolesCached(client, user.id).catch(() => []),
    client.rpc('read_platform_notifications', { requested_page: 1 }),
  ]);

  const initialData = inboxResult.error ? null : (inboxResult.data as NotificationInbox);
  const initialError = inboxResult.error
    ? 'Notifications could not be loaded right now. Please try again.'
    : '';

  return (
    <NotificationCenter
      initialData={initialData}
      initialError={initialError}
      initialRole={portalRole(rolesResult) ?? undefined}
    />
  );
}
