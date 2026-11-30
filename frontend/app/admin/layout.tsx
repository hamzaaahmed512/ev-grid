import PortalFrame from '@/components/PortalFrame';
import Link from 'next/link';
import { redirect } from 'next/navigation';
import { dashboardDestination } from '@/lib/navigation';
import { getServerRoles, getServerUser } from '@/lib/server-auth';

export default async function AdminLayout({ children }: { children: React.ReactNode }) {
  const user = await getServerUser();
  if (!user) redirect('/login');
  let roles: Awaited<ReturnType<typeof getServerRoles>>;
  try { roles = await getServerRoles(user.id); }
  catch { return <main className="partner-shell"><h1>Permissions unavailable</h1><p>Please try again shortly.</p></main>; }
  if (!roles.includes('admin')) redirect(dashboardDestination(roles) || '/application-status');
  return <PortalFrame role="admin">{children}</PortalFrame>;
}
