'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, MessageCircle, RefreshCw } from 'lucide-react';
import { useState } from 'react';
import { Conversation } from './BookingConversation';
import { EmptyState, ErrorNotice, LoadingState, PageHeading, StatusBadge } from './Interface';
import PortalFrame from './PortalFrame';
import { bookingApi } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { partnerRequest } from '@/lib/partner-request';
import type { WorkspaceData } from '@/lib/workspace-types';

type Role = 'driver' | 'host' | 'station_operator';

type Reservation = {
  id: number;
  title: string;
  subtitle?: string;
  status: string;
  start: string;
};

async function listReservations(role: Role, page: number, signal: AbortSignal) {
  if (role === 'driver') {
    const bookings = await bookingApi.list();
    const rows: Reservation[] = bookings.map(booking => ({
      id: booking.id, title: booking.station.name, status: booking.status, start: booking.start_time,
    }));
    rows.sort((a, b) => Date.parse(b.start) - Date.parse(a.start) || b.id - a.id);
    return { rows, pages: 1 };
  }

  const kind = role === 'host' ? 'host' : 'station';
  const data: WorkspaceData = await partnerRequest(`/api/workspaces/${kind}?page=${page}`, { signal });
  const { bookings, totals, pageSize } = data.operations;
  const rows: Reservation[] = bookings.map(booking => ({
    id: booking.id, title: booking.driver_name || 'Driver', subtitle: booking.station_name,
    status: booking.status, start: booking.start_time,
  }));
  return { rows, pages: Math.max(1, Math.ceil(totals.filtered / pageSize)) };
}

const date = new Intl.DateTimeFormat('en-PK', {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Karachi',
});

export default function MessagesInbox({ role }: { role: Role }) {
  const auth = useAuth();
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState<number | null>(null);
  const query = useQuery({
    queryKey: ['message-reservations', auth.user?.id, role, page],
    queryFn: ({ signal }) => listReservations(role, page, signal),
    enabled: !!auth.user,
    staleTime: 15_000,
  });
  const rows = query.data?.rows ?? [];
  const selected = rows.find(row => row.id === selectedId);
  const bookingsHref = role === 'driver' ? '/dashboard/bookings'
    : role === 'host' ? '/dashboard/host/bookings' : '/dashboard/station/bookings';

  return <PortalFrame role={role} title="Messages">
    <PageHeading title="Messages" description="Talk to the other person on a reservation."
      action={<button className="btn btn-outline" disabled={query.isFetching || !auth.user}
        onClick={() => void query.refetch()}><RefreshCw size={16} aria-hidden="true"/> Refresh reservations</button>}/>
    {query.isError && <ErrorNotice message={query.error.message} retry={() => void query.refetch()}/>}
    {query.isPending ? <LoadingState label="Loading reservation conversations…"/> : query.data && (
      rows.length ? <div className="messages-layout" data-conversation-open={!!selected}>
        <section className="partner-panel messages-reservations" aria-label="Reservation conversations">
          <h2>Reservations</h2>
          <ul className="messages-reservation-list">
            {rows.map(row => <li key={row.id}>
              <button type="button" aria-pressed={row.id === selectedId} onClick={() => setSelectedId(row.id)}>
                <strong>{row.title}</strong>
                {row.subtitle && <span>{row.subtitle}</span>}
                <small>#{row.id} · {date.format(new Date(row.start))}</small>
                <StatusBadge status={row.status}/>
              </button>
            </li>)}
          </ul>
          {query.data.pages > 1 && <div className="admin-pagination">
            <button type="button" className="btn btn-outline" disabled={page <= 1}
              onClick={() => { setSelectedId(null); setPage(page - 1); }}>Previous</button>
            <span>{page} of {query.data.pages}</span>
            <button type="button" className="btn btn-outline" disabled={page >= query.data.pages}
              onClick={() => { setSelectedId(null); setPage(page + 1); }}>Next</button>
          </div>}
        </section>
        <section className="partner-panel messages-thread" aria-label="Selected conversation">
          {selected ? <>
            <button type="button" className="link-button messages-back" onClick={() => setSelectedId(null)}>
              <ArrowLeft size={16} aria-hidden="true"/> Back to reservations
            </button>
            <h2>{selected.title}</h2>
            <p className="small-note">Reservation #{selected.id}</p>
            <Conversation key={selected.id} booking={selected.id} contact={selected.title}/>
          </> : <p><MessageCircle size={20} aria-hidden="true"/> Select a reservation to open its conversation.</p>}
        </section>
      </div> : <EmptyState title="No reservation conversations yet"
        description="Conversations are available from existing reservations."
        action={<Link className="btn btn-outline" href={bookingsHref}>View bookings</Link>}/>
    )}
  </PortalFrame>;
}
