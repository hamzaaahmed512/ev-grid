'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, ChevronRight, MessageCircle, RefreshCw, Search } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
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

export default function MessagesInbox({ role, initialBooking }: { role: Role; initialBooking: number | null }) {
  const auth = useAuth();
  const [page, setPage] = useState(1);
  const [selectedId, setSelectedId] = useState(initialBooking);
  const [search, setSearch] = useState('');
  const threadHeading = useRef<HTMLHeadingElement>(null);
  const searchInput = useRef<HTMLInputElement>(null);
  const query = useQuery({
    queryKey: ['message-reservations', auth.user?.id, role, page],
    queryFn: ({ signal }) => listReservations(role, page, signal),
    enabled: !!auth.user,
    staleTime: 15_000,
  });
  const rows = query.data?.rows ?? [];
  const term = search.trim().toLowerCase();
  const visibleRows = rows.filter(row => `${row.title} ${row.subtitle ?? ''} ${row.id}`.toLowerCase().includes(term));
  const selected = rows.find(row => row.id === selectedId);
  const activeBooking = selected?.id;
  useEffect(() => {
    if (activeBooking && window.matchMedia('(max-width: 700px)').matches) threadHeading.current?.focus();
  }, [activeBooking]);
  const bookingsHref = role === 'driver' ? '/dashboard/bookings'
    : role === 'host' ? '/dashboard/host/bookings' : '/dashboard/station/bookings';

  return <PortalFrame role={role} title="Messages">
    <PageHeading title="Messages" description="Coordinate arrival and charging details for your reservations."
      action={<button className="btn btn-outline" disabled={query.isFetching || !auth.user}
        onClick={() => void query.refetch()}><RefreshCw size={16} aria-hidden="true"/> Refresh reservations</button>}/>
    {query.isError && <ErrorNotice message={query.error.message} retry={() => void query.refetch()}/>}
    {query.isPending ? <LoadingState label="Loading reservation conversations…"/> : query.data && (
      rows.length ? <div className="messages-layout" data-conversation-open={!!selected}>
        <section className="partner-panel messages-reservations" aria-label="Reservation conversations">
          <div className="messages-list-heading"><h2>Conversations</h2>
            <label className="ui-search"><Search size={17} aria-hidden="true"/>
              <span className="sr-only">Search conversations on this page</span>
              <input ref={searchInput} type="search" placeholder="Search conversations" value={search} onChange={event => setSearch(event.target.value)}/>
            </label>
          </div>
          {!visibleRows.length && <p className="messages-search-empty">No conversations match this search.</p>}
          <ul className="messages-reservation-list">
            {visibleRows.map(row => <li key={row.id}>
              <button type="button" aria-pressed={row.id === selectedId} onClick={() => setSelectedId(row.id)}>
                <span className="messages-row-icon"><MessageCircle size={18} aria-hidden="true"/></span>
                <span className="messages-row-info">
                  <strong>{row.title}</strong>
                  {row.subtitle && <span>{row.subtitle}</span>}
                  <small>#{row.id} · {date.format(new Date(row.start))}</small>
                </span>
                <ChevronRight size={16} className="messages-row-chevron" aria-hidden="true"/>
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
            <button type="button" className="link-button messages-back" onClick={() => {
              setSelectedId(null);
              requestAnimationFrame(() => searchInput.current?.focus());
            }}>
              <ArrowLeft size={16} aria-hidden="true"/> Back to reservations
            </button>
            <header className="messages-thread-header">
              <div><h2 ref={threadHeading} tabIndex={-1}>{selected.title}</h2><p>Reservation #{selected.id}</p></div>
              <StatusBadge status={selected.status}/>
            </header>
            <Conversation key={selected.id} booking={selected.id} contact={selected.title}/>
          </> : <div className="messages-select-empty">
            <span><MessageCircle size={26} aria-hidden="true"/></span>
            <h2>Choose a conversation</h2>
            <p>Select a reservation to read or send a message.</p>
          </div>}
        </section>
      </div> : <EmptyState title="No reservation conversations yet"
        description="Conversations are available from existing reservations."
        action={<Link className="btn btn-outline" href={bookingsHref}>View bookings</Link>}/>
    )}
  </PortalFrame>;
}
