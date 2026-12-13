"use client";
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  CalendarDays, Car, ChevronDown, Clock, MapPin, MessageCircle, Navigation, PlugZap, Plus, RefreshCw, Search, X, Zap,
} from 'lucide-react';
import { bookingApi, ApiError, type ApiBooking } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { driverBookingsKey, ownerQueryClient } from '@/lib/query-client';
import { useLiveStations } from '@/lib/useLiveStations';
import { EmptyState, ErrorNotice, LoadingState, StatusBadge } from '@/components/Interface';
import BookingPlatformActions from '@/components/BookingPlatformActions';
import TestingBookingActions from '@/components/TestingBookingActions';
import LiveSessionCard from '@/components/LiveSessionCard';
import BookingTimeline from '@/components/BookingTimeline';
import styles from './bookings.module.css';

type View = 'upcoming' | 'active' | 'history' | 'all';
type Status = ApiBooking['status'] | 'ACTIVE';

const UPCOMING: Status[] = ['CONFIRMED', 'REQUESTED'];
const ACTIVE: Status[] = ['ACTIVE', 'IN_PROGRESS'];
const PAST: Status[] = ['COMPLETED', 'CANCELLED'];
const VIEWS: { id: View; label: string }[] = [
  { id: 'upcoming', label: 'Upcoming' },
  { id: 'active', label: 'Charging' },
  { id: 'history', label: 'Past' },
  { id: 'all', label: 'All' },
];

const fullDate = (value: string) => new Date(value).toLocaleString('en-PK', { weekday: 'short', month: 'short', day: 'numeric', year: 'numeric', hour: 'numeric', minute: '2-digit' });
const time = (value: string) => new Date(value).toLocaleTimeString('en-PK', { hour: 'numeric', minute: '2-digit' });
const dayStart = (value: Date) => new Date(value.getFullYear(), value.getMonth(), value.getDate()).getTime();

function dayLabel(value: string) {
  const date = new Date(value);
  const diff = Math.round((dayStart(date) - dayStart(new Date())) / 86_400_000);
  if (diff === 0) return 'Today';
  if (diff === 1) return 'Tomorrow';
  if (diff === -1) return 'Yesterday';
  return date.toLocaleDateString('en-PK', { weekday: 'long', month: 'long', day: 'numeric', year: date.getFullYear() === new Date().getFullYear() ? undefined : 'numeric' });
}

const monthLabel = (value: string) => new Date(value).toLocaleDateString('en-PK', { month: 'long', year: 'numeric' });

/** "in 3 hours", "tomorrow", "2 days ago" — for the next-booking card. */
function relative(value: string) {
  const minutes = Math.round((Date.parse(value) - Date.now()) / 60_000);
  const format = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
  if (Math.abs(minutes) < 60) return format.format(minutes, 'minute');
  if (Math.abs(minutes) < 60 * 24) return format.format(Math.round(minutes / 60), 'hour');
  return format.format(Math.round(minutes / (60 * 24)), 'day');
}

function directionsUrl(station: ApiBooking['station']) {
  if (station.latitude != null && station.longitude != null) return `https://www.google.com/maps/dir/?api=1&destination=${station.latitude},${station.longitude}`;
  const place = [station.name, station.address, station.city].filter(Boolean).join(', ');
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place)}`;
}

const inView = (status: Status, view: View) =>
  view === 'all' || (view === 'upcoming' ? UPCOMING : view === 'active' ? ACTIVE : PAST).includes(status);

export default function BookingsPage() {
  const { user, loading: authLoading } = useAuth();
  // Show the last known bookings at once (from the overview or an earlier visit), then refresh them.
  const cached = ownerQueryClient.getQueryData<ApiBooking[]>(driverBookingsKey(user?.id));
  const [rows, setRows] = useState<ApiBooking[]>(cached ?? []);
  const [loading, setLoading] = useState(!cached);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [view, setView] = useState<View>('upcoming');
  const [search, setSearch] = useState('');
  const [expanded, setExpanded] = useState<number | null>(null);
  const [cancelling, setCancelling] = useState<ApiBooking | null>(null);
  const [busy, setBusy] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const { bookingStates } = useLiveStations();

  const load = useCallback(async () => {
    setLoading(!ownerQueryClient.getQueryData(driverBookingsKey(user?.id)));
    setRefreshing(true);
    setError('');
    try {
      const fresh = await bookingApi.list();
      setRows(fresh);
      ownerQueryClient.setQueryData(driverBookingsKey(user?.id), fresh);
    } catch (e) {
      setError(e instanceof ApiError ? e.detail : 'Your bookings could not be loaded. Please try again.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [user?.id]);

  useEffect(() => { if (!authLoading && user?.id) load(); else if (!authLoading) setLoading(false); }, [authLoading, user?.id, load]);
  useEffect(() => {
    if (!cancelling) return;
    const previous = document.activeElement as HTMLElement | null;
    dialog.current?.showModal();
    return () => { dialog.current?.close(); previous?.focus(); };
  }, [cancelling]);

  // Live status updates from the realtime connection win over the last fetched status.
  const bookings = useMemo(() => rows.map(b => bookingStates[b.id] ? { ...b, status: bookingStates[b.id] as ApiBooking['status'] } : b), [rows, bookingStates]);
  const counts = useMemo(() => Object.fromEntries(VIEWS.map(({ id }) => [id, bookings.filter(b => inView(b.status, id)).length])) as Record<View, number>, [bookings]);

  // The card at the top: a charge in progress first, otherwise the soonest upcoming booking.
  const spotlight = useMemo(() => {
    const charging = bookings.find(b => ACTIVE.includes(b.status));
    if (charging) return charging;
    return bookings.filter(b => UPCOMING.includes(b.status) && Date.parse(b.end_time) > Date.now())
      .sort((a, b) => Date.parse(a.start_time) - Date.parse(b.start_time))[0];
  }, [bookings]);

  const groups = useMemo(() => {
    const term = search.trim().toLowerCase();
    const list = bookings
      .filter(b => inView(b.status, view) && (!term || `${b.station.name} ${b.station.city ?? ''} ${b.vehicle.name} ${b.id}`.toLowerCase().includes(term)))
      .sort((a, b) => view === 'upcoming' ? Date.parse(a.start_time) - Date.parse(b.start_time) : Date.parse(b.start_time) - Date.parse(a.start_time));
    const byMonth = view === 'history' || view === 'all';
    const map = new Map<string, ApiBooking[]>();
    for (const booking of list) {
      const key = byMonth ? monthLabel(booking.start_time) : dayLabel(booking.start_time);
      map.set(key, [...(map.get(key) ?? []), booking]);
    }
    return [...map.entries()];
  }, [bookings, view, search]);

  function openDetails(booking: ApiBooking) {
    const target = VIEWS.find(v => v.id !== 'all' && inView(booking.status, v.id))?.id ?? 'all';
    setView(target);
    setSearch('');
    setExpanded(booking.id);
    requestAnimationFrame(() => document.getElementById(`booking-${booking.id}`)?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
  }

  async function confirmCancel() {
    if (!cancelling) return;
    setBusy(true);
    try {
      await bookingApi.cancel(cancelling.id);
      setCancelling(null);
      setNotice('Your reservation has been cancelled.');
      await load();
    } catch (e) {
      setError(e instanceof ApiError ? e.detail : 'This booking could not be cancelled.');
      setCancelling(null);
    } finally {
      setBusy(false);
    }
  }

  const total = rows.length;

  return (
    <div className={`driver-reservations ${styles.page}`}>
      <header className={styles.header}>
        <div>
          <h1>My bookings</h1>
          <p>{loading ? 'Loading your reservations…' : total ? `${counts.upcoming} upcoming · ${counts.history} past` : 'Reserve a charger and it will appear here.'}</p>
        </div>
        <div className={styles.headerActions}>
          <button type="button" className={styles.iconButton} onClick={load} disabled={refreshing} aria-label="Refresh bookings" title="Refresh">
            <RefreshCw size={18} aria-hidden="true" className={refreshing ? styles.spin : undefined} />
          </button>
          <Link className={styles.primary} href="/dashboard/driver?view=explore"><Plus size={18} aria-hidden="true" />Book a charger</Link>
        </div>
      </header>

      {error && <ErrorNotice message={error} retry={load} />}
      {notice && <p className="ui-notice success" role="status">{notice}</p>}

      {spotlight && <Spotlight booking={spotlight} onDetails={() => openDetails(spotlight)} />}

      <div className={styles.toolbar}>
        <div className={styles.tabs} role="tablist" aria-label="Filter bookings">
          {VIEWS.map(({ id, label }) => (
            <button key={id} type="button" role="tab" aria-selected={view === id} className={styles.tab} onClick={() => { setView(id); setExpanded(null); }}>
              {label}<span>{counts[id]}</span>
            </button>
          ))}
        </div>
        <label className={styles.search}>
          <Search size={17} aria-hidden="true" />
          <span className="sr-only">Search bookings</span>
          <input type="search" placeholder="Search station, city or vehicle" value={search} onChange={e => setSearch(e.target.value)} />
          {search && <button type="button" onClick={() => setSearch('')} aria-label="Clear search"><X size={15} /></button>}
        </label>
      </div>

      {loading && !rows.length ? <LoadingState label="Loading your reservations…" />
        : !groups.length ? (
          <EmptyState
            title={search ? 'No bookings match your search' : view === 'upcoming' ? 'No upcoming bookings' : view === 'active' ? 'Nothing charging right now' : view === 'history' ? 'No past bookings yet' : 'No bookings yet'}
            description={search ? 'Try a station name, city or booking number.' : 'Find a charger near you and pick a time that works.'}
            action={search
              ? <button type="button" className="btn btn-outline" onClick={() => setSearch('')}>Clear search</button>
              : <Link className="btn btn-primary" href="/dashboard/driver?view=explore">Find a charger</Link>}
          />
        ) : (
          <div className={styles.groups}>
            {groups.map(([label, items]) => (
              <section key={label} className={styles.group} aria-label={label}>
                <h2>{label}<span>{items.length}</span></h2>
                <ul>
                  {items.map(booking => (
                    <BookingRow
                      key={booking.id}
                      booking={booking}
                      open={expanded === booking.id}
                      onToggle={() => setExpanded(current => current === booking.id ? null : booking.id)}
                      onCancel={() => { setCancelling(booking); setError(''); }}
                      onChange={load}
                    />
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}

      <p className={styles.footnote}>Times are shown in your local time zone.</p>

      <dialog ref={dialog} className="platform-dialog ui-confirm-dialog" aria-labelledby="cancel-booking-title"
        onCancel={e => { if (busy) e.preventDefault(); else setCancelling(null); }}
        onClick={e => { if (e.target === e.currentTarget && !busy) setCancelling(null); }}>
        <div>
          <button className="icon-button platform-dialog-close" aria-label="Close confirmation" disabled={busy} onClick={() => setCancelling(null)}><X size={20} /></button>
          <span className="ui-dialog-symbol"><CalendarDays size={26} /></span>
          <h2 id="cancel-booking-title">Cancel this reservation?</h2>
          <p>{cancelling?.station.name}</p>
          {cancelling && <p>{fullDate(cancelling.start_time)} · {cancelling.duration_minutes} minutes</p>}
          <p>This releases your reserved time. You can make another booking whenever you are ready.</p>
          <div className="ui-dialog-actions">
            <button className="btn btn-outline" disabled={busy} autoFocus onClick={() => setCancelling(null)}>Keep reservation</button>
            <button className="btn btn-danger" disabled={busy} onClick={confirmCancel}>{busy ? 'Cancelling…' : 'Cancel reservation'}</button>
          </div>
        </div>
      </dialog>
    </div>
  );
}

function Spotlight({ booking, onDetails }: { booking: ApiBooking; onDetails: () => void }) {
  const charging = ACTIVE.includes(booking.status);
  const started = Date.parse(booking.start_time) <= Date.now();
  return (
    <section className={styles.spotlight} aria-labelledby="spotlight-title">
      <div className={styles.spotlightMain}>
        <p className={styles.eyebrow}>
          {charging ? <><span className={styles.pulse} aria-hidden="true" />Charging now</> : started ? 'Happening now' : `Next booking · ${relative(booking.start_time)}`}
        </p>
        <h2 id="spotlight-title">{booking.station.name}</h2>
        <p className={styles.spotlightPlace}><MapPin size={16} aria-hidden="true" />{booking.station.address || booking.station.city || 'Arrival details available after confirmation'}</p>
        <div className={styles.spotlightActions}>
          <button type="button" className={styles.lightButton} onClick={onDetails}>{charging ? 'View live session' : 'View details'}</button>
          <a className={styles.ghostButton} href={directionsUrl(booking.station)} target="_blank" rel="noreferrer"><Navigation size={16} aria-hidden="true" />Directions</a>
          <Link className={styles.ghostButton} href={`/messages?booking=${booking.id}`}><MessageCircle size={16} aria-hidden="true" />Message</Link>
        </div>
      </div>
      <dl className={styles.spotlightFacts}>
        <div><dt><CalendarDays size={16} aria-hidden="true" />{dayLabel(booking.start_time)}</dt><dd>{time(booking.start_time)} – {time(booking.end_time)}</dd></div>
        <div><dt><Car size={16} aria-hidden="true" />Vehicle</dt><dd>{booking.vehicle.name}</dd></div>
        <div><dt><PlugZap size={16} aria-hidden="true" />Connector</dt><dd>{booking.connector.connector_type} · {booking.connector.max_power_kw} kW</dd></div>
      </dl>
    </section>
  );
}

function BookingRow({ booking, open, onToggle, onCancel, onChange }: {
  booking: ApiBooking; open: boolean; onToggle: () => void; onCancel: () => void; onChange: () => void;
}) {
  const start = new Date(booking.start_time);
  const panel = `booking-panel-${booking.id}`;
  const upcoming = UPCOMING.includes(booking.status);
  const charging = ACTIVE.includes(booking.status);
  return (
    <li id={`booking-${booking.id}`} className={styles.row} data-open={open || undefined} data-status={booking.status.toLowerCase()}>
      <button type="button" className={styles.rowHead} aria-expanded={open} aria-controls={panel} onClick={onToggle}>
        <span className={styles.dateTile} aria-hidden="true">
          <small>{start.toLocaleDateString('en-PK', { month: 'short' })}</small>
          <strong>{start.getDate()}</strong>
        </span>
        <span className={styles.rowMain}>
          <span className={styles.rowTitle}>{booking.station.name}</span>
          <span className={styles.rowMeta}>
            <span><Clock size={14} aria-hidden="true" />{time(booking.start_time)} – {time(booking.end_time)}</span>
            {booking.station.city && <span><MapPin size={14} aria-hidden="true" />{booking.station.city}</span>}
            <span className={styles.hideSmall}><Zap size={14} aria-hidden="true" />{booking.connector.connector_type} · {booking.connector.max_power_kw} kW</span>
          </span>
        </span>
        <StatusBadge status={booking.status} />
        <ChevronDown size={18} className={styles.chevron} aria-hidden="true" />
      </button>

      {open && (
        <div id={panel} className={styles.panel}>
          <BookingTimeline status={booking.status} />
          <dl className={styles.facts}>
            <div><dt>Booking</dt><dd>#{booking.id}</dd></div>
            <div><dt>Date</dt><dd>{fullDate(booking.start_time)}</dd></div>
            <div><dt>Duration</dt><dd>{booking.duration_minutes} min</dd></div>
            <div><dt>Vehicle</dt><dd>{booking.vehicle.name}</dd></div>
            <div><dt>Connector</dt><dd>{booking.connector.connector_type} · {booking.connector.max_power_kw} kW</dd></div>
            <div><dt>Rate</dt><dd>PKR {booking.connector.price_per_kwh}/kWh</dd></div>
          </dl>
          {charging && !booking.testing_dataset_id &&
            <LiveSessionCard bookingId={booking.id} connectorId={booking.connector.id} stationName={booking.station.name} onSessionEnded={onChange} />}
          {booking.testing_dataset_id && <TestingBookingActions booking={booking.id} status={booking.status} onChange={onChange} />}
          <BookingPlatformActions booking={booking.id} status={booking.status} />
          <div className={styles.panelActions}>
            {booking.status === 'COMPLETED' && <Link className={styles.secondary} href="/dashboard/sessions">Charging history</Link>}
            {booking.status !== 'CANCELLED' && <a className={styles.secondary} href={directionsUrl(booking.station)} target="_blank" rel="noreferrer"><Navigation size={16} aria-hidden="true" />Directions</a>}
            <Link className={styles.secondary} href={`/messages?booking=${booking.id}`}><MessageCircle size={16} aria-hidden="true" />Message station</Link>
            {upcoming && <button type="button" className={styles.danger} onClick={onCancel}>Cancel reservation</button>}
          </div>
        </div>
      )}
    </li>
  );
}
