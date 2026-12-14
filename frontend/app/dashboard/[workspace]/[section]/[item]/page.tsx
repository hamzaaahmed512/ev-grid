import { notFound } from 'next/navigation';
import ProtectedWorkspace from '@/components/ProtectedWorkspace';

// Full-page editor for one location or charger: /dashboard/station/locations/<id> or /new.
export default async function Page({ params, searchParams }: {
  params: Promise<{ workspace: string; section: string; item: string }>;
  searchParams: Promise<{ location?: string }>;
}) {
  const { workspace, section, item } = await params;
  const { location } = await searchParams;
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (!['host', 'station'].includes(workspace) || !['locations', 'chargers'].includes(section) || (item !== 'new' && !uuid.test(item))) notFound();
  return <ProtectedWorkspace role={workspace === 'host' ? 'host' : 'station_operator'} section={section as 'locations' | 'chargers'}
    editing={{ id: item, parent: location && uuid.test(location) ? location : undefined }} />;
}
