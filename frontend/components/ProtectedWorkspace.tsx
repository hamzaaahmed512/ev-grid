import { redirect } from 'next/navigation';
import App from './App';
import PartnerWorkspace from './PartnerWorkspace';
import { dashboardDestination } from '@/lib/navigation';
import { needsDriverSetup } from '@/lib/driver-setup';
import { getServerRoles, getServerUser } from '@/lib/server-auth';
import type { AccountRole } from '@/lib/roles';
import type { WorkspaceSection } from '@/lib/workspace-types';

export default async function ProtectedWorkspace({ role, section, driverView }: {
  role: AccountRole;
  section?: WorkspaceSection;
  driverView?: 'explore' | 'saved';
}) {
  const user = await getServerUser();
  if (!user) redirect('/login');
  let roles: AccountRole[];
  try { roles = await getServerRoles(user.id); }
  catch { return <main className="container standalone-page"><h1>Permissions unavailable</h1><p>We could not verify your dashboard access. Please try again shortly.</p><a href="/">Back to EV Grid</a></main>; }
  if (!roles.includes(role)) redirect(dashboardDestination(roles) || '/application-status');
  if (role === 'host' || role === 'station_operator') return <PartnerWorkspace kind={role === 'host' ? 'host' : 'station'} section={section} />;
  if (role === 'admin') redirect('/admin/applications');
  if (needsDriverSetup(user.user_metadata, user.phone)) {
    const here = driverView ? `/dashboard/driver?view=${driverView}` : '/dashboard/driver';
    redirect(`/dashboard/welcome?next=${encodeURIComponent(here)}`);
  }
  return <App key={driverView ?? 'overview'} initialRole={role} driverView={driverView} />;
}
