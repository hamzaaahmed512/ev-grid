import { redirect } from 'next/navigation';
import App from './App';
import PartnerWorkspace from './PartnerWorkspace';
import { dashboardDestination } from '@/lib/navigation';
import { needsDriverSetup, needsPartnerSetup } from '@/lib/driver-setup';
import { createClient } from '@/lib/supabase/server';
import { getServerRoles, getServerUser } from '@/lib/server-auth';
import type { AccountRole } from '@/lib/roles';
import type { WorkspaceSection } from '@/lib/workspace-types';

export default async function ProtectedWorkspace({ role, section, driverView, editing }: {
  role: AccountRole;
  section?: WorkspaceSection;
  editing?: { id: string; parent?: string };
  driverView?: 'explore' | 'saved';
}) {
  const user = await getServerUser();
  if (!user) redirect('/login');
  let roles: AccountRole[];
  try { roles = await getServerRoles(user.id); }
  catch { return <main className="container standalone-page"><h1>Permissions unavailable</h1><p>We could not verify your dashboard access. Please try again shortly.</p><a href="/">Back to EV Grid</a></main>; }
  if (!roles.includes(role)) redirect(dashboardDestination(roles) || '/application-status');
  if (role === 'host' || role === 'station_operator') {
    const kind = role === 'host' ? 'host' : 'station';
    if (needsPartnerSetup(user.user_metadata, user.phone) && await stillNeedsSetup(true)) {
      redirect(`/dashboard/welcome?next=${encodeURIComponent(`/dashboard/${kind}${section ? `/${section}` : ''}${editing ? `/${editing.id}` : ''}`)}`);
    }
  }
  if (role === 'host' || role === 'station_operator') return <PartnerWorkspace kind={role === 'host' ? 'host' : 'station'} section={section} editing={editing} />;
  if (role === 'admin') redirect('/admin/applications');
  // The session token can predate finishing setup, so confirm with Supabase before redirecting.
  if (needsDriverSetup(user.user_metadata, user.phone) && await stillNeedsSetup(false)) {
    const here = driverView ? `/dashboard/driver?view=${driverView}` : '/dashboard/driver';
    redirect(`/dashboard/welcome?next=${encodeURIComponent(here)}`);
  }
  return <App key={driverView ?? 'overview'} initialRole={role} driverView={driverView} />;
}

async function stillNeedsSetup(partner: boolean) {
  const { data: { user } } = await (await createClient()).auth.getUser();
  return !user || (partner ? needsPartnerSetup : needsDriverSetup)(user.user_metadata, user.phone);
}
