import { redirect } from 'next/navigation';
import { getServerRoles, getServerUser } from '@/lib/server-auth';
import MessagesInbox from '@/components/MessagesInbox';

export default async function MessagesPage({ searchParams }: {
  searchParams: Promise<{ booking?: string | string[] }>;
}) {
  const user = await getServerUser();
  if (!user) redirect('/login');

  const [role] = await getServerRoles(user.id);
  if (role === 'admin') redirect('/admin/applications');
  if (role !== 'driver' && role !== 'host' && role !== 'station_operator') redirect('/application-status');

  const { booking } = await searchParams;
  const id = typeof booking === 'string' && /^\d+$/.test(booking) ? Number(booking) : 0;
  const initialBooking = Number.isSafeInteger(id) && id > 0 ? id : null;
  return <MessagesInbox key={initialBooking ?? 'inbox'} role={role} initialBooking={initialBooking}/>;
}
