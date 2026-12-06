import { notFound } from 'next/navigation';
import ProtectedWorkspace from '@/components/ProtectedWorkspace';
import type { AccountRole } from '@/lib/roles';

export default async function DashboardPage({ params, searchParams }: {
  params: Promise<{ workspace: string }>;
  searchParams: Promise<{ view?: string | string[] }>;
}) {
  const { workspace } = await params;
  const roles: Record<string, AccountRole> = { driver: 'driver', host: 'host', station: 'station_operator' };
  if (!roles[workspace]) notFound();
  const { view } = await searchParams;
  const driverView = workspace === 'driver' && (view === 'explore' || view === 'saved') ? view : undefined;
  return <ProtectedWorkspace role={roles[workspace]} driverView={driverView} />;
}
