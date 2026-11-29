import PortalFrame from '@/components/PortalFrame';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { dashboardDestination } from '@/lib/navigation';
import { readRoles } from '@/lib/roles';

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const client = await createClient();
  const { data: { user } } = await client.auth.getUser();
  if (!user) redirect('/login');
  let allowed = false;
  try { allowed = (await readRoles(client, user.id)).includes('admin'); }
  catch { return <main className="partner-shell"><h1>Permissions unavailable</h1><p>Please try again shortly.</p></main>; }
  if (!allowed) redirect(dashboardDestination(await readRoles(client,user.id)) || '/application-status');
  return <PortalFrame role="admin">{children}</PortalFrame>;
}
