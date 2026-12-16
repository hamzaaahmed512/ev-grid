import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import HelpCentre from '@/components/HelpCentre';
import { portalRole, readRolesCached } from '@/lib/roles';
import { createClient } from '@/lib/supabase/server';
import { getVerifiedUser } from '@/lib/supabase/verified-user';

export const metadata: Metadata = { title: 'Help & support | EV Grid', robots: { index: false } };

export default async function Page() {
  const client = await createClient();
  const user = await getVerifiedUser(client);
  if (!user) redirect('/login?next=/help');
  const roles = await readRolesCached(client, user.id).catch(() => []);
  const { full_name, name } = user.user_metadata;
  return <HelpCentre role={portalRole(roles)} name={full_name || name} email={user.email} />;
}
