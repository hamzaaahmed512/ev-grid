import { redirect } from 'next/navigation';
import { getServerRoles, getServerUser } from '@/lib/server-auth';
import MessagesInbox from '@/components/MessagesInbox';

export default async function MessagesPage() {
  const user = await getServerUser();
  if (!user) redirect('/login');

  const [role] = await getServerRoles(user.id);
  if (role === 'admin') redirect('/admin/applications');
  if (role !== 'driver' && role !== 'host' && role !== 'station_operator') redirect('/application-status');

  return <MessagesInbox role={role}/>;
}
