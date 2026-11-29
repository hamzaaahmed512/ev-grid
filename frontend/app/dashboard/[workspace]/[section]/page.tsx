import { notFound } from 'next/navigation';
import ProtectedWorkspace from '@/components/ProtectedWorkspace';
import type { WorkspaceSection } from '@/lib/workspace-types';
export default async function Page({ params }: { params: Promise<{ workspace: string; section: string }> }) {
  const { workspace, section } = await params;
  if (!['host', 'station'].includes(workspace) || !['locations', 'chargers', 'calendar', 'bookings', 'analytics', 'earnings', 'reviews'].includes(section)) notFound();
  return <ProtectedWorkspace role={workspace === 'host' ? 'host' : 'station_operator'} section={section as WorkspaceSection} />;
}
