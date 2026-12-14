'use client';

import Link from 'next/link';
import { useQuery } from '@tanstack/react-query';
import { ArrowLeft, CalendarDays, Lock, MessageCircle, RefreshCw, Search, Send, X } from 'lucide-react';
import { Fragment, useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent } from 'react';
import { useBookingConversation } from './BookingConversation';
import { EmptyState, ErrorNotice, LoadingState, StatusBadge } from './Interface';
import PortalFrame from './PortalFrame';
import { bookingApi } from '@/lib/api';
import { avatarSource } from '@/lib/navigation';
import { useAuth } from '@/lib/auth-context';
import { partnerRequest } from '@/lib/partner-request';
import type { WorkspaceData } from '@/lib/workspace-types';
import styles from './MessagesInbox.module.css';

type Role = 'driver' | 'host' | 'station_operator';

type Reservation = {
  id: number;
  title: string;
  subtitle?: string;
  status: string;
  start: string;
};

const CURRENT = ['REQUESTED', 'CONFIRMED', 'ACTIVE', 'IN_PROGRESS'];
const MAX_LENGTH = 1000;

async function listReservations(role: Role, page: number, signal: AbortSignal) {
  if (role === 'driver') {
    const bookings = await bookingApi.list();
    const rows: Reservation[] = bookings.map(booking => ({
      id: booking.id, title: booking.station.name, subtitle: booking.station.city ?? undefined,
      status: booking.status, start: booking.start_time,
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

const zone = 'Asia/Karachi';
const longDate = new Intl.DateTimeFormat('en-PK', { dateStyle: 'medium', timeStyle: 'short', timeZone: zone });
const shortDate = new Intl.DateTimeFormat('en-PK', { day: 'numeric', month: 'short', timeZone: zone });
const clock = new Intl.DateTimeFormat('en-PK', { hour: 'numeric', minute: '2-digit', timeZone: zone });
const dayKey = new Intl.DateTimeFormat('en-CA', { timeZone: zone });

function dayHeading(value: string) {
  const key = dayKey.format(new Date(value));
  if (key === dayKey.format(new Date())) return 'Today';
  if (key === dayKey.format(new Date(Date.now() - 86_400_000))) return 'Yesterday';
  return new Intl.DateTimeFormat('en-PK', { weekday: 'long', day: 'numeric', month: 'long', timeZone: zone }).format(new Date(value));
}

function initials(name: string) {
  const words = name.replace(/[^\p{L}\p{N} ]/gu, '').split(/\s+/).filter(Boolean);
  return ((words[0]?.[0] ?? '') + (words[1]?.[0] ?? '')).toUpperCase() || '?';
}

/** A stable soft colour per conversation, so avatars are easy to tell apart. */
function tone(id: number) {
  return ['#ddf5ef', '#e6efff', '#fdf0dc', '#f1e8fd', '#fde8ec', '#e3f4fb'][id % 6];
}

function Avatar({ name, photo, background }: { name: string; photo?: string; background: string }) {
  const [failed, setFailed] = useState(false);
  return <span className={styles.avatar} style={{ background }} aria-hidden="true">
    {photo && !failed
      // eslint-disable-next-line @next/next/no-img-element -- profile photo or preset avatar
      ? <img src={photo} alt="" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
      : initials(name)}
  </span>;
}

const QUICK_REPLIES: Record<'driver' | 'partner', string[]> = {
  driver: ['I’m on my way.', 'I’ll be about 10 minutes late.', 'Is the charger free right now?', 'Where exactly should I park?'],
  partner: ['Your charger is ready.', 'Please park in the marked EV bay.', 'Let me know when you arrive.', 'Thanks for charging with us!'],
};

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
  // Profile photos of the other person on each reservation; initials show until (or unless) one exists.
  const photoIds = rows.map(row => row.id).join(',');
  const photoQuery = useQuery({
    queryKey: ['booking-photos', auth.user?.id, photoIds],
    queryFn: async ({ signal }) => (await fetch(`/api/booking-photos?ids=${photoIds}`, { signal }).then(r => r.ok ? r.json() : { photos: {} })).photos as Record<string, string>,
    enabled: !!auth.user && !!photoIds,
    staleTime: 5 * 60_000,
  });
  const photoFor = (id: number) => avatarSource(photoQuery.data?.[id]);
  const term = search.trim().toLowerCase();
  const visibleRows = rows.filter(row => `${row.title} ${row.subtitle ?? ''} ${row.id}`.toLowerCase().includes(term));
  const sections = [
    { label: 'Current reservations', items: visibleRows.filter(row => CURRENT.includes(row.status)) },
    { label: 'Earlier', items: visibleRows.filter(row => !CURRENT.includes(row.status)) },
  ].filter(section => section.items.length);
  const selected = rows.find(row => row.id === selectedId);
  const activeBooking = selected?.id;
  useEffect(() => {
    if (activeBooking && window.matchMedia('(max-width: 760px)').matches) threadHeading.current?.focus();
  }, [activeBooking]);
  const bookingsHref = role === 'driver' ? '/dashboard/bookings'
    : role === 'host' ? '/dashboard/host/bookings' : '/dashboard/station/bookings';

  return <PortalFrame role={role} title="Messages">
    <div className={styles.page}>
      <header className={styles.header}>
        <div>
          <h1>Messages</h1>
          <p>{role === 'driver' ? 'Chat with stations and hosts about your reservations.' : 'Chat with drivers about their reservations.'}</p>
        </div>
        <button type="button" className={styles.iconButton} disabled={query.isFetching || !auth.user}
          onClick={() => void query.refetch()} aria-label="Refresh conversations" title="Refresh">
          <RefreshCw size={18} aria-hidden="true" className={query.isFetching ? styles.spin : undefined}/>
        </button>
      </header>

      {query.isError && <ErrorNotice message={query.error.message} retry={() => void query.refetch()}/>}

      {query.isPending ? <LoadingState label="Loading conversations…"/> : query.data && (
        rows.length ? <div className={styles.shell} data-open={!!selected || undefined}>
          <aside className={styles.sidebar} aria-label="Conversations">
            <div className={styles.sidebarTop}>
              <label className={styles.search}>
                <Search size={17} aria-hidden="true"/>
                <span className="sr-only">Search conversations</span>
                <input ref={searchInput} type="search" placeholder="Search conversations" value={search}
                  onChange={event => setSearch(event.target.value)}/>
                {search && <button type="button" onClick={() => setSearch('')} aria-label="Clear search"><X size={14}/></button>}
              </label>
            </div>
            <div className={styles.list}>
              {!visibleRows.length && <p className={styles.searchEmpty}>No conversations match “{search}”.</p>}
              {sections.map(section => <section key={section.label} aria-label={section.label}>
                <h2 className={styles.sectionLabel}>{section.label}</h2>
                <ul>
                  {section.items.map(row => <li key={row.id}>
                    <button type="button" className={styles.item} aria-current={row.id === selectedId || undefined}
                      onClick={() => setSelectedId(row.id)}>
                      <Avatar name={row.title} photo={photoFor(row.id)} background={tone(row.id)} />
                      <span className={styles.itemText}>
                        <span className={styles.itemTop}>
                          <strong>{row.title}</strong>
                          <time dateTime={row.start}>{shortDate.format(new Date(row.start))}</time>
                        </span>
                        <span className={styles.itemSub}>
                          <span className={styles.dot} data-status={row.status.toLowerCase()} aria-hidden="true"/>
                          {[row.subtitle, `#${row.id}`].filter(Boolean).join(' · ')}
                          <span className="sr-only">, {row.status.toLowerCase().replace('_', ' ')}</span>
                        </span>
                      </span>
                    </button>
                  </li>)}
                </ul>
              </section>)}
            </div>
            {query.data.pages > 1 && <div className={styles.pager}>
              <button type="button" disabled={page <= 1} onClick={() => { setSelectedId(null); setPage(page - 1); }}>Previous</button>
              <span>Page {page} of {query.data.pages}</span>
              <button type="button" disabled={page >= query.data.pages} onClick={() => { setSelectedId(null); setPage(page + 1); }}>Next</button>
            </div>}
          </aside>

          <section className={styles.thread} aria-label="Selected conversation">
            {selected ? <>
              <header className={styles.threadHeader}>
                <button type="button" className={styles.back} aria-label="Back to conversations" onClick={() => {
                  setSelectedId(null);
                  requestAnimationFrame(() => searchInput.current?.focus());
                }}><ArrowLeft size={20} aria-hidden="true"/></button>
                <Avatar name={selected.title} photo={photoFor(selected.id)} background={tone(selected.id)} />
                <div className={styles.threadTitle}>
                  <h2 ref={threadHeading} tabIndex={-1}>{selected.title}</h2>
                  <p><CalendarDays size={13} aria-hidden="true"/>Reservation #{selected.id} · {longDate.format(new Date(selected.start))}</p>
                </div>
                <StatusBadge status={selected.status}/>
                <Link className={styles.viewBooking} href={bookingsHref}>View booking</Link>
                <button type="button" className={styles.closeThread} aria-label="Close conversation" title="Close" onClick={() => {
                  setSelectedId(null);
                  requestAnimationFrame(() => searchInput.current?.focus());
                }}><X size={20} aria-hidden="true"/></button>
              </header>
              <Chat key={selected.id} booking={selected.id} contact={selected.title}
                quickReplies={QUICK_REPLIES[role === 'driver' ? 'driver' : 'partner']}/>
            </> : <div className={styles.placeholder}>
              <span><MessageCircle size={28} aria-hidden="true"/></span>
              <h2>Select a conversation</h2>
              <p>Pick a reservation on the left to read or send messages.</p>
            </div>}
          </section>
        </div> : <EmptyState title="No conversations yet"
          description="Each reservation gets its own chat with the station. Book a charger to start one."
          action={<Link className="btn btn-primary" href={role === 'driver' ? '/dashboard/driver?view=explore' : bookingsHref}>
            {role === 'driver' ? 'Find a charger' : 'View bookings'}</Link>}/>
      )}
    </div>
  </PortalFrame>;
}

function Chat({ booking, contact, quickReplies }: { booking: number; contact: string; quickReplies: string[] }) {
  const { messages, draft, sending, readError, sendError, history, retry, send, setDraft, onScroll } = useBookingConversation(booking);
  const input = useRef<HTMLTextAreaElement>(null);

  // Grow the composer with its text, up to a few lines.
  useLayoutEffect(() => {
    const box = input.current;
    if (!box) return;
    box.style.height = 'auto';
    box.style.height = `${Math.min(box.scrollHeight, 140)}px`;
    box.style.overflowY = box.scrollHeight > 140 ? 'auto' : 'hidden';
  }, [draft]);

  function onKeyDown(event: KeyboardEvent<HTMLTextAreaElement>) {
    if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      void send();
    }
  }

  let lastDay = '';
  return <div className={styles.chat}>
    <ol className={styles.messages} aria-label={`Messages with ${contact}`} aria-live="polite"
      ref={history} onScroll={event => onScroll(event.currentTarget)}>
      <li className={styles.privacy}><Lock size={13} aria-hidden="true"/>Messages are encrypted and only visible to you and {contact}.</li>
      {readError ? <li className={styles.state}>{readError} <button type="button" onClick={retry}>Try again</button></li>
        : messages === null ? <li className={styles.state}>Loading messages…</li>
        : !messages.length && <li className={styles.emptyChat}>
          <span><MessageCircle size={24} aria-hidden="true"/></span>
          <strong>Start the conversation</strong>
          <p>Say hello or use a quick reply below.</p>
        </li>}
      {messages?.length === 50 && <li className={styles.state}>Showing the latest 50 messages.</li>}
      {messages?.map(message => {
        const day = dayHeading(message.sentAt);
        const divider = day !== lastDay;
        lastDay = day;
        return <Fragment key={message.id}>
          {divider && <li className={styles.dayDivider} aria-hidden="true"><span>{day}</span></li>}
          <li className={styles.bubbleRow} data-mine={message.fromMe || undefined}>
            <div className={styles.bubble}>
              <span className="sr-only">{message.fromMe ? 'You' : contact}: </span>
              <p>{message.text}</p>
              <time dateTime={message.sentAt}>{clock.format(new Date(message.sentAt))}</time>
            </div>
          </li>
        </Fragment>;
      })}
    </ol>

    {messages !== null && <form className={styles.composer} onSubmit={event => void send(event)}>
      {!messages.length && !draft && <div className={styles.quick} role="group" aria-label="Quick replies">
        {quickReplies.map(text => <button type="button" key={text} onClick={() => { setDraft(text); input.current?.focus(); }}>{text}</button>)}
      </div>}
      {sendError && <p className={styles.sendError} role="alert">{sendError}</p>}
      <div className={styles.composerRow}>
        <label className={styles.field}>
          <span className="sr-only">Message {contact}</span>
          <textarea ref={input} rows={1} value={draft} maxLength={MAX_LENGTH} disabled={sending} required
            placeholder="Write a message…" onKeyDown={onKeyDown}
            onChange={event => setDraft(event.target.value)}/>
          {draft.length > MAX_LENGTH - 150 && <small>{MAX_LENGTH - draft.length}</small>}
        </label>
        <button type="submit" className={styles.send} disabled={sending || !draft.trim()} aria-label={sending ? 'Sending' : 'Send message'}>
          <Send size={18} aria-hidden="true"/>
        </button>
      </div>
      <p className={styles.hint}>Enter to send · Shift + Enter for a new line</p>
    </form>}
  </div>;
}
