'use client';
import { useState, useEffect, type FormEvent } from 'react';
import { partnerRequest } from './PartnerOnboarding';
import type { CalendarRecord, WeeklyHours, UnavailablePeriod, PartnerBooking } from '@/lib/workspace-types';
const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export default function PartnerAvailability({ kind, calendar, target, busy, save, bookings }: { kind: string; calendar?: CalendarRecord; target: { resource: string | null; station: number | null }; busy: boolean; save: (body: object) => Promise<boolean>; bookings: PartnerBooking[] }) {
  const [week, setWeek] = useState<WeeklyHours>(calendar?.week || days.map((_, day) => ({ day, start: '09:00', end: '17:00' })));
  const [blocks, setBlocks] = useState<UnavailablePeriod[]>(calendar?.blocks || []);
  const [from, setFrom] = useState(''); const [to, setTo] = useState(''); const [reason, setReason] = useState(''); const [error, setError] = useState('');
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
  const visibleBookings=target.station?monthBookings:bookings;
  const countDays = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  function shiftMonth(amount: number) { const date = new Date(Date.UTC(year, monthNumber - 1 + amount, 1)); setMonth(date.toISOString().slice(0, 7)); }
  function addBlock() {
    if (!from || !to || to <= from) { setError('Choose a valid start and end for this unavailable period.'); return; }
    if (blocks.length >= 100) { setError('A calendar supports up to 100 unavailable periods. Remove older periods first.'); return; }
    setBlocks([...blocks, { start: from + ':00+05:00', end: to + ':00+05:00', reason }]); setFrom(''); setTo(''); setReason(''); setError('');
  }
  async function submit(event: FormEvent) { event.preventDefault(); await save({ action: 'calendar', ...target, version: calendar?.version || 0, week, blocks }); }
  return <section className="partner-panel"><h2>Availability calendar</h2><p className="small-note">All hours use Pakistan time (Asia/Karachi). Saving checks future reservations; confirmed bookings cannot be displaced by changing hours or adding a block.</p>{!calendar && <p className="small-note">This schedule is unsaved. The suggested 09:00–17:00 hours take effect only after saving.</p>}
    <form onSubmit={submit}><fieldset disabled={busy}>
      <div className="workspace-month-toolbar"><button className="btn btn-outline" type="button" disabled={year <= 2000 && monthNumber === 1} onClick={() => shiftMonth(-1)}>Previous month</button><h3>{new Date(Date.UTC(year, monthNumber - 1, 1)).toLocaleString('en-PK', { month: 'long', year: 'numeric', timeZone: 'UTC' })}</h3><button className="btn btn-outline" type="button" disabled={year >= 2200 && monthNumber === 12} onClick={() => shiftMonth(1)}>Next month</button></div>
      <p className="small-note">Select a day to prepare an unavailable period. The grid previews your current edits; press Save availability to apply them.</p>
      {calendarLoading && <p role="status">Loading this month’s reservations…</p>}{calendarError && <p className="partner-alert" role="alert">{calendarError}</p>}{more && <p className="partner-alert">The first 500 reservations are shown. Use Bookings to inspect the remaining reservations.</p>}
      <div className="workspace-month" role="group" aria-label="Monthly availability preview">{days.map(day => <strong key={day} aria-label={day}>{day.slice(0, 3)}</strong>)}{Array.from({ length: firstWeekday }, (_, index) => <span key={'empty' + index} />)}{Array.from({ length: countDays }, (_, index) => {
        const iso = `${month}-${String(index + 1).padStart(2, '0')}`;
        const nextDate = new Date(Date.UTC(year, monthNumber - 1, index + 2)).toISOString().slice(0, 10);
        const start = new Date(iso + 'T00:00:00+05:00'), end = new Date(nextDate + 'T00:00:00+05:00');
        const reserved = monthBookings.filter(booking => new Date(booking.start_time) < end && new Date(booking.end_time) > start).length;
        const blocked = blocks.some(block => new Date(block.start) < end && new Date(block.end) > start);
        const open = week.some(item => item.day === (firstWeekday + index) % 7);
        return <button key={iso} type="button" className={blocked ? 'blocked' : open ? 'open' : 'closed'} aria-pressed={from.startsWith(iso)} aria-label={`${iso}: ${blocked ? 'unavailable period' : open ? 'scheduled hours' : 'closed'}${reserved ? `, ${reserved} reservations` : ''}`} onClick={() => { setFrom(iso + 'T00:00'); setTo(nextDate + 'T00:00'); setReason(''); }}><span>{index + 1}</span><small>{blocked ? 'Blocked period' : open ? 'Scheduled' : 'Closed'}</small>{reserved > 0 && <b>{reserved} booking{reserved === 1 ? '' : 's'}</b>}</button>;
      })}</div>
      <div className="workspace-week-heading"><h3>Weekly hours</h3><button type="button" className="btn btn-outline" onClick={() => setWeek(days.map((_, day) => ({ day, start: '00:00', end: '24:00' })))}>Set 24/7</button><button type="button" className="btn btn-outline" onClick={() => setWeek([])}>Close all days</button></div>
      <div className="workspace-week">{days.map((name, day) => { const slot = week.find(item => item.day === day); return <div key={day}><label className="workspace-check"><input type="checkbox" checked={!!slot} onChange={e => setWeek(e.target.checked ? [...week, { day, start: '09:00', end: '17:00' }].sort((a, b) => a.day - b.day) : week.filter(item => item.day !== day))} />{name}</label>{slot ? <><input aria-label={`${name} opening time`} type="time" required value={slot.start} onChange={e => setWeek(week.map(item => item.day === day ? { ...item, start: e.target.value } : item))} /><select aria-label={`${name} closing time`} value={slot.end === '24:00' ? '24:00' : 'custom'} onChange={e => setWeek(week.map(item => item.day === day ? { ...item, end: e.target.value === '24:00' ? '24:00' : '17:00' } : item))}><option value="custom">Closing time</option><option value="24:00">Midnight (24:00)</option></select>{slot.end !== '24:00' && <input type="time" aria-label={`${name} closing time value`} required value={slot.end} onChange={e => setWeek(week.map(item => item.day === day ? { ...item, end: e.target.value } : item))} />}</> : <span className="small-note">Closed</span>}</div>; })}</div>
      <h3>Unavailable periods</h3>{error && <p className="partner-alert" role="alert">{error}</p>}<div className="workspace-fields"><label>From (Pakistan time)<input id="unavailable-from" type="datetime-local" value={from} onChange={e => setFrom(e.target.value)} /></label><label>To (Pakistan time)<input type="datetime-local" value={to} min={from} data-validation-after="unavailable-from" data-validation-message="Choose an end time after the start time." onChange={e => setTo(e.target.value)} /></label><label>Reason<input value={reason} maxLength={500} onChange={e => setReason(e.target.value)} /></label><button className="btn btn-outline" type="button" onClick={addBlock}>Add unavailable period</button></div>
      {blocks.length ? <ul className="workspace-blocks">{blocks.map((block, index) => <li key={index}><span>{new Date(block.start).toLocaleString('en-PK', { timeZone: 'Asia/Karachi' })} → {new Date(block.end).toLocaleString('en-PK', { timeZone: 'Asia/Karachi' })}<small>{block.reason}</small></span><button className="btn btn-outline" type="button" onClick={() => setBlocks(blocks.filter((_, i) => i !== index))}>Remove</button></li>)}</ul> : <p className="small-note">No unavailable periods.</p>}
      <button className="btn btn-primary">{busy ? 'Saving…' : 'Save availability'}</button>
    </fieldset></form>
    <h3>Reservations for this month</h3>{visibleBookings.length ? visibleBookings.map(booking => <div className="partner-event" key={booking.id}><strong>#{booking.id} · {booking.status}</strong><p>{new Date(booking.start_time).toLocaleString('en-PK', { timeZone: 'Asia/Karachi' })} – {new Date(booking.end_time).toLocaleString('en-PK', { timeZone: 'Asia/Karachi' })}</p></div>) : <p className="small-note">No active reservations for this location in the selected month. Open Bookings for the full history.</p>}
  </section>;
}
