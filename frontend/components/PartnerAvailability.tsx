'use client';
import { useState, useEffect, type FormEvent } from 'react';
import { CalendarOff, ChevronLeft, ChevronRight, Clock3, Copy, Moon, Plus, Save, Trash2 } from 'lucide-react';
import { partnerRequest } from './PartnerOnboarding';
import type { CalendarRecord, WeeklyHours, UnavailablePeriod, PartnerBooking } from '@/lib/workspace-types';
import styles from './PartnerAvailability.module.css';

const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const order = [1, 2, 3, 4, 5, 6, 0]; // Monday first
const pk = (value: string, options: Intl.DateTimeFormatOptions) => new Date(value).toLocaleString('en-PK', { timeZone: 'Asia/Karachi', ...options });
const clock = (value: string) => {
  if (value === '24:00') return 'midnight';
  const [h, m] = value.split(':').map(Number);
  return `${h % 12 || 12}${m ? ':' + String(m).padStart(2, '0') : ''} ${h < 12 ? 'am' : 'pm'}`;
};

export default function PartnerAvailability({ kind, calendar, target, busy, save, bookings }: { kind: string; calendar?: CalendarRecord; target: { resource: string | null; station: number | null }; busy: boolean; save: (body: object) => Promise<boolean>; bookings: PartnerBooking[] }) {
  const initialWeek = calendar?.week || days.map((_, day) => ({ day, start: '09:00', end: '17:00' }));
  const [week, setWeek] = useState<WeeklyHours>(initialWeek);
  const [blocks, setBlocks] = useState<UnavailablePeriod[]>(calendar?.blocks || []);
  const [from, setFrom] = useState(''); const [to, setTo] = useState(''); const [reason, setReason] = useState(''); const [error, setError] = useState('');
  const [selected, setSelected] = useState('');
  const [month, setMonth] = useState(() => {
    const parts = new Intl.DateTimeFormat('en', { timeZone: 'Asia/Karachi', year: 'numeric', month: '2-digit' }).formatToParts(new Date());
    return parts.find(p => p.type === 'year')!.value + '-' + parts.find(p => p.type === 'month')!.value;
  });
  const [monthBookings, setMonthBookings] = useState<PartnerBooking[]>([]);
  const [calendarError, setCalendarError] = useState(''); const [calendarLoading, setCalendarLoading] = useState(false); const [more, setMore] = useState(false);
  useEffect(() => {
    setMonthBookings([]); setCalendarError(''); setMore(false);
    if (!target.station) return;
    const controller = new AbortController(); setCalendarLoading(true);
    partnerRequest(`/api/workspaces/${kind}/calendar?station=${target.station}&month=${month}`, { signal: controller.signal }).then(result => {
      if (!controller.signal.aborted) { setMonthBookings(result.bookings); setMore(result.hasMore); }
    }).catch(e => { if (!controller.signal.aborted) setCalendarError(e.message); }).finally(() => { if (!controller.signal.aborted) setCalendarLoading(false); });
    return () => controller.abort();
  }, [kind, target.station, month, calendar?.version]);

  const [year, monthNumber] = month.split('-').map(Number);
  const firstWeekday = new Date(Date.UTC(year, monthNumber - 1, 1)).getUTCDay();
  const leading = (firstWeekday + 6) % 7; // Monday-first grid
  const countDays = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  const visibleBookings = target.station ? monthBookings : bookings;
  const todayIso = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi' }).format(new Date());
  const dirty = !calendar || JSON.stringify(week) !== JSON.stringify(initialWeek) || JSON.stringify(blocks) !== JSON.stringify(calendar.blocks || []);
  const openDays = week.length;
  const weeklyHours = week.reduce((sum, slot) => { const [sh, sm] = slot.start.split(':').map(Number); const [eh, em] = slot.end.split(':').map(Number); return sum + Math.max(0, (eh * 60 + em) - (sh * 60 + sm)) / 60; }, 0);
  const now = Date.now();
  const upcomingBlocks = blocks.map((block, index) => ({ block, index })).filter(({ block }) => new Date(block.end).getTime() > now);
  const pastBlocks = blocks.length - upcomingBlocks.length;

  function shiftMonth(amount: number) { const date = new Date(Date.UTC(year, monthNumber - 1 + amount, 1)); setMonth(date.toISOString().slice(0, 7)); setSelected(''); }
  function setDay(day: number, change: Partial<WeeklyHours[number]> | null) {
    if (change === null) return setWeek(week.filter(item => item.day !== day));
    const existing = week.find(item => item.day === day);
    setWeek(existing ? week.map(item => item.day === day ? { ...item, ...change } : item) : [...week, { day, start: '09:00', end: '17:00', ...change }].sort((a, b) => a.day - b.day));
  }
  function copyToAll(day: number) { const slot = week.find(item => item.day === day); if (slot) setWeek(days.map((_, d) => ({ day: d, start: slot.start, end: slot.end }))); }
  function addBlock() {
    if (!from || !to || to <= from) { setError('Choose a start and an end time after it.'); return; }
    if (blocks.length >= 100) { setError('You can have up to 100 closures. Remove older ones first.'); return; }
    setBlocks([...blocks, { start: from + ':00+05:00', end: to + ':00+05:00', reason: reason.trim() }]); setFrom(''); setTo(''); setReason(''); setError(''); setSelected('');
  }
  function pickDay(iso: string) {
    const next = new Date(new Date(iso + 'T00:00:00Z').getTime() + 86400000).toISOString().slice(0, 10);
    setSelected(iso); setFrom(iso + 'T00:00'); setTo(next + 'T00:00'); setReason(''); setError('');
  }
  async function submit(event: FormEvent) { event.preventDefault(); await save({ action: 'calendar', ...target, version: calendar?.version || 0, week, blocks }); }

  const pkDate = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi' });
  const dayBookings = selected ? visibleBookings.filter(b => pkDate.format(new Date(b.start_time)) === selected) : visibleBookings;

  return <form className={styles.page} onSubmit={submit}>
    <fieldset disabled={busy} className={styles.fieldset}>
      <div className={styles.summary}>
        <div><Clock3 size={18} aria-hidden="true" /><strong>{openDays === 7 && week.every(s => s.start === '00:00' && s.end === '24:00') ? 'Open 24/7' : `Open ${openDays} ${openDays === 1 ? 'day' : 'days'} a week`}</strong><span>{Math.round(weeklyHours)} hours</span></div>
        <div><CalendarOff size={18} aria-hidden="true" /><strong>{upcomingBlocks.length} upcoming {upcomingBlocks.length === 1 ? 'closure' : 'closures'}</strong><span>Pakistan time</span></div>
        <span className={styles.state} data-dirty={dirty || undefined}>{dirty ? (calendar ? 'Unsaved changes' : 'Not saved yet') : 'All changes saved'}</span>
      </div>

      <div className={styles.grid}>
        <section className={styles.card} aria-labelledby="hours-title">
          <div className={styles.cardHead}>
            <div><h3 id="hours-title">Weekly hours</h3><p>When drivers can book each week.</p></div>
          </div>
          <div className={styles.presets} role="group" aria-label="Quick presets">
            <button type="button" onClick={() => setWeek(days.map((_, day) => ({ day, start: '00:00', end: '24:00' })))}>24/7</button>
            <button type="button" onClick={() => setWeek([1, 2, 3, 4, 5].map(day => ({ day, start: '09:00', end: '17:00' })))}>Weekdays 9–5</button>
            <button type="button" onClick={() => setWeek(days.map((_, day) => ({ day, start: '08:00', end: '22:00' })))}>Every day 8–10</button>
            <button type="button" onClick={() => setWeek([])}>Close all</button>
          </div>
          <ul className={styles.days}>
            {order.map(day => {
              const slot = week.find(item => item.day === day); const name = days[day];
              return <li key={day} data-open={slot ? '' : undefined}>
                <label className={styles.toggle}>
                  <input type="checkbox" checked={!!slot} onChange={e => setDay(day, e.target.checked ? {} : null)} />
                  <span aria-hidden="true" /><b>{name.slice(0, 3)}</b><span className="sr-only">{name} open</span>
                </label>
                {slot ? <div className={styles.times}>
                  <input aria-label={`${name} opening time`} type="time" required value={slot.start} onChange={e => setDay(day, { start: e.target.value })} />
                  <span aria-hidden="true">–</span>
                  {slot.end === '24:00'
                    ? <span className={styles.midnight}>Midnight</span>
                    : <input type="time" aria-label={`${name} closing time`} required value={slot.end} onChange={e => setDay(day, { end: e.target.value })} />}
                  <button type="button" className={styles.chip} aria-pressed={slot.end === '24:00'} onClick={() => setDay(day, { end: slot.end === '24:00' ? '17:00' : '24:00' })} title="Stay open until midnight"><Moon size={13} aria-hidden="true" /><span className="sr-only">Until midnight</span></button>
                  <button type="button" className={styles.iconBtn} onClick={() => copyToAll(day)} title={`Use ${name}’s hours every day`} aria-label={`Use ${name}’s hours every day`}><Copy size={14} aria-hidden="true" /></button>
                </div> : <span className={styles.closed}>Closed</span>}
              </li>;
            })}
          </ul>
        </section>

        <section className={styles.card} aria-labelledby="month-title">
          <div className={styles.cardHead}>
            <div><h3 id="month-title">{new Date(Date.UTC(year, monthNumber - 1, 1)).toLocaleString('en-PK', { month: 'long', year: 'numeric', timeZone: 'UTC' })}</h3><p>Tap a day to close it or see its reservations.</p></div>
            <div className={styles.nav}>
              <button type="button" className={styles.iconBtn} disabled={year <= 2000 && monthNumber === 1} onClick={() => shiftMonth(-1)} aria-label="Previous month"><ChevronLeft size={18} aria-hidden="true" /></button>
              <button type="button" className={styles.iconBtn} disabled={year >= 2200 && monthNumber === 12} onClick={() => shiftMonth(1)} aria-label="Next month"><ChevronRight size={18} aria-hidden="true" /></button>
            </div>
          </div>
          {calendarError && <p className={styles.error} role="alert">{calendarError}</p>}
          {more && <p className={styles.warn}>Showing the first 500 reservations. Open Bookings for the rest.</p>}
          <div className={styles.month} role="group" aria-label="Month overview" aria-busy={calendarLoading}>
            {order.map(day => <strong key={day} aria-hidden="true">{days[day].slice(0, 2)}</strong>)}
            {Array.from({ length: leading }, (_, index) => <span key={'empty' + index} />)}
            {Array.from({ length: countDays }, (_, index) => {
              const iso = `${month}-${String(index + 1).padStart(2, '0')}`;
              const nextDate = new Date(Date.UTC(year, monthNumber - 1, index + 2)).toISOString().slice(0, 10);
              const start = new Date(iso + 'T00:00:00+05:00'), end = new Date(nextDate + 'T00:00:00+05:00');
              const reserved = visibleBookings.filter(booking => new Date(booking.start_time) < end && new Date(booking.end_time) > start).length;
              const blocked = blocks.some(block => new Date(block.start) < end && new Date(block.end) > start);
              const open = week.some(item => item.day === (firstWeekday + index) % 7);
              const state = blocked ? 'blocked' : open ? 'open' : 'closed';
              return <button key={iso} type="button" data-state={state} data-today={iso === todayIso || undefined} data-past={iso < todayIso || undefined} aria-pressed={selected === iso}
                aria-label={`${pk(iso + 'T12:00:00+05:00', { weekday: 'long', day: 'numeric', month: 'long' })}: ${blocked ? 'closed for a period' : open ? 'open' : 'closed'}${reserved ? `, ${reserved} reservations` : ''}`}
                onClick={() => pickDay(iso)}>
                <span>{index + 1}</span>{reserved > 0 && <b>{reserved}</b>}
              </button>;
            })}
          </div>
          <p className={styles.legend}><span data-state="open" />Open<span data-state="closed" />Closed<span data-state="blocked" />Closure<span data-state="booked" />Reservations</p>
        </section>
      </div>

      <div className={styles.grid}>
        <section className={styles.card} aria-labelledby="closures-title">
          <div className={styles.cardHead}><div><h3 id="closures-title">Closures</h3><p>Block time for maintenance, holidays or anything else. Confirmed reservations can’t be closed over.</p></div></div>
          <div className={styles.blockForm}>
            <label><span>From</span><input id="unavailable-from" type="datetime-local" value={from} onChange={e => setFrom(e.target.value)} /></label>
            <label><span>Until</span><input type="datetime-local" value={to} min={from} data-validation-after="unavailable-from" data-validation-message="Choose an end time after the start time." onChange={e => setTo(e.target.value)} /></label>
            <label className={styles.wide}><span>Reason (optional)</span><input value={reason} maxLength={500} placeholder="e.g. Charger maintenance" onChange={e => setReason(e.target.value)} /></label>
            <button className={styles.secondary} type="button" onClick={addBlock}><Plus size={16} aria-hidden="true" />Add closure</button>
          </div>
          {error && <p className={styles.error} role="alert">{error}</p>}
          {upcomingBlocks.length ? <ul className={styles.blocks}>{upcomingBlocks.map(({ block, index }) => <li key={index}>
            <span className={styles.blockIcon} aria-hidden="true"><CalendarOff size={17} /></span>
            <div><strong>{pk(block.start, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })} → {pk(block.end, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' })}</strong>{block.reason && <small>{block.reason}</small>}</div>
            <button className={styles.iconBtn} type="button" onClick={() => setBlocks(blocks.filter((_, i) => i !== index))} aria-label="Remove closure" title="Remove"><Trash2 size={15} aria-hidden="true" /></button>
          </li>)}</ul> : <p className={styles.muted}>No upcoming closures.</p>}
          {pastBlocks > 0 && <button type="button" className={styles.link} onClick={() => setBlocks(blocks.filter(b => new Date(b.end).getTime() > now))}>Clear {pastBlocks} past {pastBlocks === 1 ? 'closure' : 'closures'}</button>}
        </section>

        <section className={styles.card} aria-labelledby="reservations-title">
          <div className={styles.cardHead}>
            <div><h3 id="reservations-title">{selected ? pk(selected + 'T12:00:00+05:00', { weekday: 'long', day: 'numeric', month: 'long' }) : 'Reservations this month'}</h3><p>{calendarLoading ? 'Loading…' : `${dayBookings.length} ${dayBookings.length === 1 ? 'reservation' : 'reservations'}`}</p></div>
            {selected && <button type="button" className={styles.link} onClick={() => setSelected('')}>Show whole month</button>}
          </div>
          {dayBookings.length ? <ul className={styles.bookings}>{dayBookings.slice(0, 30).map(booking => <li key={booking.id}>
            <span className={styles.dateTile}><small>{pk(booking.start_time, { month: 'short' })}</small><b>{pk(booking.start_time, { day: 'numeric' })}</b></span>
            <div><strong>{pk(booking.start_time, { hour: 'numeric', minute: '2-digit' })} – {pk(booking.end_time, { hour: 'numeric', minute: '2-digit' })}</strong><small>#{booking.id}{booking.driver_name ? ` · ${booking.driver_name}` : ''}</small></div>
            <span className={styles.status} data-status={booking.status.toLowerCase()}>{booking.status.toLowerCase().replace('_', ' ')}</span>
          </li>)}</ul> : <p className={styles.muted}>{selected ? 'No reservations on this day.' : 'No reservations this month.'}</p>}
        </section>
      </div>

      <div className={styles.saveBar} data-dirty={dirty || undefined}>
        <p>{dirty ? (calendar ? 'You have unsaved changes.' : 'The suggested hours apply only after you save.') : `Weekly hours: ${week.length ? week.slice(0, 1).map(s => `${clock(s.start)} – ${clock(s.end)}`)[0] + (week.length > 1 && !week.every(s => s.start === week[0].start && s.end === week[0].end) ? ' (varies)' : '') : 'closed'}`}</p>
        <button className={styles.primary} disabled={busy || !dirty}><Save size={16} aria-hidden="true" />{busy ? 'Saving…' : 'Save availability'}</button>
      </div>
    </fieldset>
  </form>;
}
