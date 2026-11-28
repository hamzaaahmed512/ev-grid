import { createClient } from '@/lib/supabase/server';
import { readRoles, type AccountRole } from '@/lib/roles';
import { redirect } from 'next/navigation';
import App from './App';
import PartnerWorkspace from './PartnerWorkspace';
import type { WorkspaceSection } from '@/lib/workspace-types';

export default async function ProtectedWorkspace({ role, section }: { role: AccountRole; section?: WorkspaceSection }) {
  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) redirect('/login');
  let roles: AccountRole[];
  try { roles = await readRoles(supabase, user.id); }
  catch { return <main className="container standalone-page"><h1>Permissions unavailable</h1><p>We could not verify your dashboard access. Please try again shortly.</p><a href="/">Back to EV Grid</a></main>; }
  if (!roles.includes(role)) return <main className="container standalone-page"><h1>Access restricted</h1><p>This workspace requires an approved {role.replace('_', ' ')} role.</p><a href="/dashboard/driver">Return to driver dashboard</a></main>;
  if (role === 'host' || role === 'station_operator') return <PartnerWorkspace kind={role === 'host' ? 'host' : 'station'} section={section} />;
  if (role === 'admin') redirect('/admin/applications');
  return <App initialRole={role} />;
}
