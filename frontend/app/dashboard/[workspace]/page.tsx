import { notFound } from 'next/navigation';
import ProtectedWorkspace from '@/components/ProtectedWorkspace';
import type { AccountRole } from '@/lib/roles';

export default async function DashboardPage({ params }: { params: Promise<{ workspace: string }> }) {
  const { workspace } = await params;
  const roles: Record<string, AccountRole> = { driver: 'driver', host: 'host', station: 'station_operator' };
  if (!roles[workspace]) notFound();
  return <ProtectedWorkspace role={roles[workspace]} />;
}
