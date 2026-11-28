import Link from 'next/link';
import { redirect } from 'next/navigation';
import { createClient } from '@/lib/supabase/server';
import { readRoles } from '@/lib/roles';

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const client = await createClient();
  const { data: { user } } = await client.auth.getUser();
  if (!user) redirect('/login');
  let allowed = false;
  try { allowed = (await readRoles(client, user.id)).includes('admin'); }
  catch { return <main className="partner-shell"><h1>Permissions unavailable</h1><p>Please try again shortly.</p></main>; }
  if (!allowed) return <main className="partner-shell"><h1>Administrator access required</h1><Link href="/dashboard/driver">Return to driver dashboard</Link></main>;
  return children;
}
