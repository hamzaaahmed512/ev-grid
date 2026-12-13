"use client";
import { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { BatteryCharging, ChevronDown, Clock, Gauge, PlugZap, RefreshCw, Search, Wallet, X, Zap } from 'lucide-react';
import { sessionApi, ApiError, type ApiChargingSession } from '@/lib/api';
import { useAuth } from '@/lib/auth-context';
import { EmptyState, ErrorNotice, LoadingState, StatusBadge } from '@/components/Interface';
import styles from './sessions.module.css';

type Filter = 'all' | ApiChargingSession['status'];
const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'COMPLETED', label: 'Completed' },
  { id: 'ACTIVE', label: 'Charging' },
  { id: 'FAULTED', label: 'Interrupted' },
];

const num = (value: unknown) => Number(value) || 0;
const kwh = (value: number) => value.toLocaleString('en-PK', { maximumFractionDigits: value < 10 ? 2 : 1 });
const pkr = (value: number, digits = 0) => `PKR ${value.toLocaleString('en-PK', { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;
const dateTime = (value: string) => new Date(value).toLocaleString('en-PK', { weekday: 'short', day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' });
const time = (value: string) => new Date(value).toLocaleTimeString('en-PK', { hour: 'numeric', minute: '2-digit' });
const month = (value: string) => new Date(value).toLocaleDateString('en-PK', { month: 'long', year: 'numeric' });

function duration(session: ApiChargingSession) {
  const minutes = session.duration_minutes ?? (session.status === 'ACTIVE' ? Math.round((Date.now() - Date.parse(session.started_at)) / 60_000) : null);
  if (minutes == null) return '—';
  if (minutes < 60) return `${minutes} min`;
  const hours = Math.floor(minutes / 60), rest = minutes % 60;
  if (hours >= 24) return `${Math.floor(hours / 24)} d ${hours % 24} h`;
  return rest ? `${hours} h ${rest} min` : `${hours} h`;
}

export default function SessionsHistoryPage() {
  const { user, loading: authLoading } = useAuth();
  const [rows, setRows] = useState<ApiChargingSession[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState<Filter>('all');
  const [search, setSearch] = useState('');
  const [open, setOpen] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try { setRows(await sessionApi.me()); }
    catch (e) { setError(e instanceof ApiError ? e.detail : 'Your charging records could not be loaded.'); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { if (!authLoading && user?.id) load(); else if (!authLoading) setLoading(false); }, [authLoading, user?.id, load]);

  const totals = useMemo(() => {
    const energy = rows.reduce((sum, s) => sum + num(s.kwh_delivered), 0);
    const cost = rows.reduce((sum, s) => sum + num(s.cost), 0);
    const thisMonth = month(new Date().toISOString());
    const monthEnergy = rows.filter(s => month(s.started_at) === thisMonth).reduce((sum, s) => sum + num(s.kwh_delivered), 0);
    return { energy, cost, perKwh: energy > 0 ? cost / energy : null, monthEnergy };
  }, [rows]);

  const counts = useMemo(() => Object.fromEntries(FILTERS.map(({ id }) => [id, id === 'all' ? rows.length : rows.filter(s => s.status === id).length])) as Record<Filter, number>, [rows]);

  const groups = useMemo(() => {
    const term = search.trim().toLowerCase();
    const list = rows
      .filter(s => (filter === 'all' || s.status === filter) && (!term || `${s.station_name ?? ''} ${s.connector_type ?? ''} ${s.id}`.toLowerCase().includes(term)))
      .sort((a, b) => Date.parse(b.started_at) - Date.parse(a.started_at));
    const map = new Map<string, ApiChargingSession[]>();
    for (const session of list) map.set(month(session.started_at), [...(map.get(month(session.started_at)) ?? []), session]);
    return [...map.entries()].map(([label, items]) => ({
      label, items,
      energy: items.reduce((sum, s) => sum + num(s.kwh_delivered), 0),
      cost: items.reduce((sum, s) => sum + num(s.cost), 0),
    }));
  }, [rows, filter, search]);

  return <div className={styles.page}>
    <header className={styles.header}>
      <div>
        <h1>Charging history</h1>
        <p>Every session you&apos;ve charged, with energy used and what it cost.</p>
      </div>
      <button type="button" className={styles.iconButton} disabled={loading} onClick={load} aria-label="Refresh charging history" title="Refresh">
        <RefreshCw size={18} aria-hidden="true" className={loading ? styles.spin : undefined} />
      </button>
    </header>

    {error && <ErrorNotice message={error} retry={load} />}

    {(rows.length > 0 || !loading) && <ul className={styles.stats} aria-label="Charging totals">
      <li><span className={styles.statIcon}><BatteryCharging size={18} aria-hidden="true" /></span><strong>{rows.length}</strong><small>Sessions</small></li>
      <li><span className={styles.statIcon}><Zap size={18} aria-hidden="true" /></span><strong>{kwh(totals.energy)}<em> kWh</em></strong><small>Energy charged · {kwh(totals.monthEnergy)} kWh this month</small></li>
      <li><span className={styles.statIcon}><Wallet size={18} aria-hidden="true" /></span><strong>{pkr(totals.cost)}</strong><small>Total recorded cost</small></li>
      <li><span className={styles.statIcon}><Gauge size={18} aria-hidden="true" /></span><strong>{totals.perKwh != null ? pkr(totals.perKwh, 1) : '—'}</strong><small>Average per kWh</small></li>
    </ul>}

    {rows.length > 0 && <div className={styles.toolbar}>
      <div className={styles.tabs} role="tablist" aria-label="Filter sessions">
        {FILTERS.map(({ id, label }) => <button key={id} type="button" role="tab" aria-selected={filter === id} className={styles.tab} onClick={() => setFilter(id)}>
          {label}<span>{counts[id]}</span>
        </button>)}
      </div>
      <label className={styles.search}>
        <Search size={17} aria-hidden="true" />
        <span className="sr-only">Search sessions</span>
        <input type="search" placeholder="Search station or connector" value={search} onChange={e => setSearch(e.target.value)} />
        {search && <button type="button" onClick={() => setSearch('')} aria-label="Clear search"><X size={14} /></button>}
      </label>
    </div>}

    {loading && !rows.length ? <LoadingState label="Loading your charging history…" />
      : !groups.length ? <EmptyState
        title={rows.length ? 'No sessions match' : 'No charging sessions yet'}
        description={rows.length ? 'Try a different filter or search.' : 'Once you charge at an EV Grid station, each session will appear here with its energy and cost.'}
        action={rows.length
          ? <button type="button" className="btn btn-outline" onClick={() => { setFilter('all'); setSearch(''); }}>Clear filters</button>
          : <Link className="btn btn-primary" href="/dashboard/driver?view=explore">Find a charger</Link>} />
      : <div className={styles.groups}>
        {groups.map(group => <section key={group.label} className={styles.group} aria-label={group.label}>
          <h2>
            <span>{group.label}</span>
            <small>{group.items.length} {group.items.length === 1 ? 'session' : 'sessions'} · {kwh(group.energy)} kWh · {pkr(group.cost)}</small>
          </h2>
          <ul>
            {group.items.map(session => <SessionRow key={session.id} session={session}
              open={open === session.id} onToggle={() => setOpen(current => current === session.id ? null : session.id)} />)}
          </ul>
        </section>)}
      </div>}

    <p className={styles.footnote}><Clock size={14} aria-hidden="true" />Times are shown in your local time. Recorded costs aren&apos;t a payment receipt.</p>
  </div>;
}

function SessionRow({ session, open, onToggle }: { session: ApiChargingSession; open: boolean; onToggle: () => void }) {
  const energy = num(session.kwh_delivered), cost = num(session.cost);
  const simulated = session.stop_reason?.includes('SIM');
  const socStart = session.soc_start, socEnd = session.soc_end;
  const hasSoc = socStart != null && socEnd != null;
  const panel = `session-${session.id}`;
  return <li className={styles.row} data-open={open || undefined} data-status={session.status.toLowerCase()}>
    <button type="button" className={styles.rowHead} aria-expanded={open} aria-controls={panel} onClick={onToggle}>
      <span className={styles.rowIcon} aria-hidden="true">{session.status === 'ACTIVE' ? <Zap size={20} /> : <PlugZap size={20} />}</span>
      <span className={styles.rowMain}>
        <span className={styles.rowTitle}>{session.station_name || 'Charging location'}</span>
        <span className={styles.rowMeta}>
          {dateTime(session.started_at)} · {duration(session)}{session.connector_type ? ` · ${session.connector_type}` : ''}
          {simulated && <span className={styles.sim}>Simulation</span>}
        </span>
      </span>
      <span className={styles.rowFigures}>
        <strong>{kwh(energy)} kWh</strong>
        <small>{pkr(cost, cost % 1 ? 2 : 0)}</small>
      </span>
      <StatusBadge status={session.status === 'FAULTED' ? 'INTERRUPTED' : session.status} />
      <ChevronDown size={18} className={styles.chevron} aria-hidden="true" />
    </button>
    {open && <div id={panel} className={styles.panel}>
      {hasSoc && <div className={styles.soc}>
        <div className={styles.socLabels}><span>Battery</span><strong>{socStart}% → {socEnd}%</strong></div>
        <div className={styles.socBar} role="img" aria-label={`Battery went from ${socStart}% to ${socEnd}%`}>
          <span style={{ left: `${Math.min(100, Math.max(0, socStart!))}%`, width: `${Math.max(0, Math.min(100, socEnd!) - Math.max(0, socStart!))}%` }} />
        </div>
      </div>}
      <dl className={styles.facts}>
        <div><dt>Started</dt><dd>{dateTime(session.started_at)}</dd></div>
        <div><dt>Ended</dt><dd>{session.ended_at ? time(session.ended_at) : session.status === 'ACTIVE' ? 'In progress' : '—'}</dd></div>
        <div><dt>Duration</dt><dd>{duration(session)}</dd></div>
        <div><dt>Energy</dt><dd>{kwh(energy)} kWh</dd></div>
        <div><dt>Peak power</dt><dd>{num(session.peak_power_kw).toFixed(1)} kW</dd></div>
        <div><dt>Cost</dt><dd>{pkr(cost, 2)}</dd></div>
        <div><dt>Price per kWh</dt><dd>{energy > 0 ? pkr(cost / energy, 2) : '—'}</dd></div>
        <div><dt>Session</dt><dd>#{session.id}{session.connector_type ? ` · ${session.connector_type}` : ''}</dd></div>
      </dl>
      {session.booking_id && <div className={styles.panelActions}>
        <Link className={styles.secondary} href="/dashboard/bookings">View booking #{session.booking_id}</Link>
        <Link className={styles.secondary} href={`/messages?booking=${session.booking_id}`}>Message station</Link>
      </div>}
    </div>}
  </li>;
}
