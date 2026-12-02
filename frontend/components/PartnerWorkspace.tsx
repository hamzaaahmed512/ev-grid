'use client';
import PortalFrame from './PortalFrame';
import { StatusBadge } from './Interface';
import BookingConversation from './BookingConversation';
import { useCallback, useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { Building2, CalendarDays, CalendarClock, LayoutDashboard, PlugZap, Plus, ArrowRight, RefreshCw, ShieldCheck, Settings, LogOut, X, Camera } from 'lucide-react';
import { useAuth } from '@/lib/auth-context';
import { partnerRequest } from '@/lib/partner-request';
import WorkspaceSwitcher from './WorkspaceSwitcher';
import type { Resource, WorkspaceKind, WorkspaceSection, WorkspaceData, PartnerBooking } from '@/lib/workspace-types';

const PartnerResourceEditor = dynamic(() => import('./PartnerResourceEditor'), { ssr: false });
const PartnerAvailability = dynamic(() => import('./PartnerAvailability'), { ssr: false });
const PublicationControls = dynamic(() => import('./PublicationControls'), { ssr: false });
const PartnerPlatform = dynamic(() => import('./PartnerPlatform'), { ssr: false });

const sections = { overview: 'Overview', locations: 'Locations', chargers: 'Chargers', calendar: 'Availability', bookings: 'Bookings', analytics: 'Analytics', earnings: 'Earnings', reviews: 'Reviews' };
const icons = { overview: LayoutDashboard, locations: Building2, chargers: PlugZap, calendar: CalendarClock, bookings: CalendarDays, analytics: LayoutDashboard, earnings: PlugZap, reviews: ShieldCheck };
type Editor = { type: 'location' | 'charger'; resource?: Resource };
export default function PartnerWorkspace({ kind, section = 'overview' }: { kind: WorkspaceKind; section?: WorkspaceSection }) {
  const auth = useAuth();
  const reportSection = section === 'analytics' || section === 'earnings' || section === 'reviews' ? section : null;
  const [data, setData] = useState<WorkspaceData | null>(null);
  const [loading, setLoading] = useState(true); const [busy, setBusy] = useState(false);
  const [error, setError] = useState(''); const [success, setSuccess] = useState('');
  const [editor, setEditor] = useState<Editor | null>(null);
  const [page, setPage] = useState(1); const [station, setStation] = useState(''); const [status, setStatus] = useState('');
  const [calendarTarget, setCalendarTarget] = useState('');
  const [bookingAction, setBookingAction] = useState<{ booking: PartnerBooking; action: string } | null>(null);
  const [reason, setReason] = useState('');
  const [preview, setPreview] = useState<string | null>(null); const closeRef = useRef<HTMLButtonElement>(null);
  const base = `/dashboard/${kind}`;
  const endpoint = `/api/workspaces/${kind}`;
  const load = useCallback(async (signal?: AbortSignal) => {
    const params = new URLSearchParams({ page: String(page), station, status });
    const result = await partnerRequest(endpoint + '?' + params, { signal });
    if (!signal?.aborted) setData(result); return result;
  }, [endpoint, page, station, status]);
  useEffect(() => {
    if (reportSection) return;
    const controller = new AbortController(); setLoading(true); setError('');
    load(controller.signal).catch(e => { if (!controller.signal.aborted) setError(e.message); }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [load, reportSection]);
  useEffect(() => {
    if (!preview) return;
    const previous = document.activeElement as HTMLElement | null; closeRef.current?.focus();
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') setPreview(null); if (event.key === 'Tab') { event.preventDefault(); closeRef.current?.focus(); } };
    window.addEventListener('keydown', key); const timer = window.setTimeout(() => setPreview(null), 55000);
    return () => { window.removeEventListener('keydown', key); window.clearTimeout(timer); previous?.focus(); };
  }, [preview]);
  async function save(body: object) {
    setBusy(true); setError(''); setSuccess('');
    try { await partnerRequest(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); await load(); setSuccess('Changes saved to your account.'); return true; }
    catch (e) { setError((e as Error).message); return false; } finally { setBusy(false); }
  }
  async function reload() { setBusy(true); setError(''); try { await load(); setEditor(null); setBookingAction(null); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } }
  async function photo(resource: Resource, action:
    | { type: 'upload'; file: File; listing: boolean }
    | { type: 'preview' | 'primary' | 'remove'; id: string }) {
    setBusy(true); setError(''); setSuccess('');
    try {
      const path = `${endpoint}/resources/${resource.id}/photos`;
      if (action.type === 'upload') {
        const { file, listing } = action;
        if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 4194304) throw new Error('Choose a JPG, PNG or WebP image up to 4 MB.');
        const form = new FormData(); form.set('file', file); form.set('version', String(resource.version));
        if (listing) form.set('listing', 'true');
        await partnerRequest(path, { method: 'POST', body: form });
        await load();
        setSuccess(listing ? 'Listing photo uploaded.' : 'Photograph uploaded privately. Verification is pending.');
      } else {
        const url = `${path}?photo=${action.id}&version=${resource.version}`;
        if (action.type === 'preview') {
          setPreview((await partnerRequest(url)).url);
        } else {
          await partnerRequest(url, { method: action.type === 'primary' ? 'PATCH' : 'DELETE' });
          await load();
          setSuccess(action.type === 'primary' ? 'Primary listing photo updated.' : 'Photograph removed.');
        }
      }
    } catch (e) { setError((e as Error).message); } finally { setBusy(false); }
  }
  async function originalPhoto(document:string){
    if(!data?.application)return;setBusy(true);setError('');
    try{setPreview((await partnerRequest(`/api/partners/${data.application.id}/documents?document=${document}`)).url);}catch(e){setError((e as Error).message);}finally{setBusy(false);}
  }
  const resources = data?.resources || [];
  const locations = resources.filter(item => item.resource_type === 'location');
  const chargers = resources.filter(item => item.resource_type === 'charger');
  const legacy = data?.operations.stations || [];
  const calendarOptions = [...locations.map(item => ({ value: 'r:' + item.id, label: String(item.data.name) + ' · private workspace' })), ...legacy.map(item => ({ value: 's:' + item.id, label: item.name + ' · existing station' }))];
  const selectedTarget = calendarOptions.some(item => item.value === calendarTarget) ? calendarTarget : calendarOptions[0]?.value || '';
  const selectedStation = selectedTarget.startsWith('s:') ? Number(selectedTarget.slice(2)) : null;
  const selectedResource = selectedTarget.startsWith('r:') ? selectedTarget.slice(2) : null;
  const calendar = data?.calendars.find(item => selectedStation ? item.station_id === selectedStation : item.resource_id === selectedResource);
  const editable = data?.application?.status === 'approved';
  function photoControls(resource: Resource, listing: boolean) {
    const photos = resource.photos.filter(item => item.is_listing_photo === listing);
    return <>
      <div className="workspace-photo-list">{photos.map(item => <div key={item.id}>
        <span>{item.filename}{item.is_primary && <strong> · Primary</strong>}</span>
        <button className="link-button" disabled={busy} onClick={() => photo(resource, { type: 'preview', id: item.id })}>Preview</button>
        {listing && !item.is_primary && <button className="link-button" disabled={busy || !editable} onClick={() => photo(resource, { type: 'primary', id: item.id })}>Set as primary</button>}
        <button className="link-button" disabled={busy || !editable} onClick={() => photo(resource, { type: 'remove', id: item.id })}>Remove</button>
      </div>)}</div>
      <label className="btn btn-outline partner-upload workspace-upload">
        <Camera size={16} /> {listing ? 'Upload listing photo' : 'Upload verification photo'}
        <input aria-label={`Upload ${listing ? 'listing' : 'verification'} photo for ${resource.data.name}`} type="file" accept="image/jpeg,image/png,image/webp" disabled={busy || !editable || photos.length >= 10} onChange={e => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) photo(resource, { type: 'upload', file, listing });
        }} />
      </label>
    </>;
  }
  function resourceCard(resource: Resource) {
    const parent = locations.find(location => location.id === resource.parent_id);
    const originals=resource.review.unit_key.startsWith('workspace:')?[]:(data?.application?.verification_documents||[]).filter(doc=>resource.resource_type==='location'?['stationPhoto','parkingPhoto'].includes(doc.kind):doc.kind==='chargerPhoto'&&(kind==='host'||doc.unit_serial===resource.review.unit_key));
    return <article className="partner-panel workspace-resource" key={resource.id}>
      <div className="workspace-resource-top"><span className="workspace-resource-icon">{resource.resource_type === 'location' ? <Building2 size={23} /> : <PlugZap size={23} />}</span><span className={`partner-status ${resource.review.status}`}>{resource.review.status === 'pending' ? 'Verification pending' : resource.review.status === 'approved' ? 'Verified' : 'Review needed'}</span></div>
      <h2>{String(resource.data.name)}</h2>{parent && <p className="small-note">{String(parent.data.name)}</p>}
      <p>{resource.resource_type === 'location' ? `${resource.data.address} · ${resource.data.city}` : `${resource.data.manufacturer} ${resource.data.model} · ${resource.data.power} kW · ${resource.data.ports} port(s)`}</p>
      {resource.resource_type === 'charger' && <p className="small-note">{(resource.data.connectors as string[] || []).join(' / ')} · Proposed PKR {resource.data.price} / kWh</p>}
      <div className="workspace-resource-state"><span className={resource.enabled ? 'workspace-dot enabled' : 'workspace-dot'} />{resource.enabled ? 'Enabled in workspace' : 'Disabled'} · {resource.manual_status}</div>
      <p className="small-note">Manually reported availability · verification gates apply</p>{resource.resource_type==='location'&&<PublicationControls resource={resource} kind={kind} publication={data?.publications?.find(p=>p.resource_id===resource.id)} stations={legacy} refresh={async()=>{await load();}}/>}
      <div className="inline-actions"><button className="btn btn-outline" disabled={busy || !editable} onClick={() => setEditor({ type: resource.resource_type, resource })}>Edit details</button><button className="btn btn-outline" disabled={busy || !editable} onClick={() => save({ action: 'resource', id: resource.id, version: resource.version, type: resource.resource_type, parent: resource.parent_id, data: resource.data, enabled: !resource.enabled, manualStatus: resource.manual_status })}>{resource.enabled ? 'Disable' : 'Enable'}</button></div>
      {originals.length>0&&<details><summary>Original application photographs</summary>{originals.map(doc=><div className="partner-file" key={doc.id}><span>{doc.filename}</span><button disabled={busy} className="link-button" onClick={()=>originalPhoto(doc.id)}>Preview</button></div>)}</details>}
      {resource.resource_type === 'location' && <section>
        <h3>Public listing photos</h3>
        <p className="small-note">Photos appear when this location is published. The primary photo appears in Find Chargers. Upload up to 10 JPG, PNG or WebP photos, 4 MB each. Keep addresses and other private details out of the frame.</p>
        {photoControls(resource, true)}
      </section>}
      <section>
        <h3>Private verification photos</h3>
        {photoControls(resource, false)}
      </section>
    </article>;
  }
  const upcoming = (data?.operations.upcomingBookings || []).filter(booking => ['CONFIRMED', 'REQUESTED'].includes(booking.status) && new Date(booking.end_time) > new Date()).sort((a, b) => a.start_time.localeCompare(b.start_time)).slice(0, 5);
  const descriptions: Record<WorkspaceSection, string> = {
    overview: 'See your locations, charging equipment, and upcoming reservations.',
    locations: 'Manage listing details, photos, and publication status.',
    chargers: 'Manage charging equipment, connector types, power, and tariffs.',
    bookings: 'Review and manage reservations across your locations.',
    calendar: 'Set weekly hours and block times when charging is unavailable.',
    analytics: 'Track booking activity and charging performance across your locations.',
    earnings: 'Review recorded revenue and how it changes over time.',
    reviews: 'Read driver feedback and reply to reviews.',
  };

  return <><PortalFrame role={kind==='host'?'host':'station_operator'} title={sections[section]} active={section==='locations'&&kind==='host'?'My locations':sections[section]}><div className="workspace-content"><div className="workspace-page-heading"><div><h1>{section === 'overview' ? 'Your charging workspace.' : sections[section]}</h1><p>{descriptions[section]}</p></div>{!reportSection && <button className="btn btn-outline" disabled={busy || loading} onClick={reload}><RefreshCw size={16} /> Refresh</button>}</div>
        {error && <div className="partner-alert workspace-message" role="alert">{error}</div>}{success && <p className="partner-success workspace-message" role="status">{success}</p>}
        {reportSection ? <PartnerPlatform kind={kind} section={reportSection}/> : loading ? <div className="partner-panel" role="status">Loading your workspace…</div> : data && <>
          {!editable && <div className="partner-footnote"><ShieldCheck size={24} /><div><h3>Partner application approval is needed for new resources.</h3><p>Your existing records remain available. New location and charger management opens after application approval.</p><Link className="link-button" href="/application-status">View application status <ArrowRight size={15} /></Link></div></div>}
          {editor && <PartnerResourceEditor key={editor.resource?.id || 'new-' + editor.type} resource={editor.resource} type={editor.type} locations={locations} busy={busy} save={save} cancel={() => setEditor(null)} />}
          {section === 'overview' && <>
            <dl className="workspace-stats workspace-overview-metrics" aria-label="Workspace totals">
              {([
                { icon: Building2, label: 'Workspace locations', value: locations.length, tone: 'teal' },
                { icon: PlugZap, label: 'Workspace chargers', value: chargers.length, tone: 'blue' },
                { icon: CalendarDays, label: 'Reservations', value: data.operations.totals.total, tone: 'violet' },
                { icon: CalendarClock, label: 'Upcoming reservations', value: data.operations.totals.upcoming, tone: 'amber' },
              ] as const).map(({ icon: Icon, label, value, tone }) => <div className="workspace-metric" key={label} data-tone={tone}>
                <dt><span className="workspace-metric-icon"><Icon size={22} aria-hidden="true"/></span>{label}</dt>
                <dd>{value.toLocaleString('en-PK')}</dd>
              </div>)}
            </dl>
            <div className="workspace-overview-grid"><section className="partner-panel workspace-overview-intro"><span className="workspace-resource-icon"><PlugZap size={27} /></span><h2>Your next charging location starts here.</h2><p>Add a private location, configure its equipment and submit the details for verification. Publish verified locations when their details and equipment are ready.</p><Link className="btn btn-primary" href={`${base}/locations`}>Manage locations <ArrowRight size={16} /></Link><p className="small-note">Availability shown here is manually reported. No live charger connection is implied.</p></section><section className="partner-panel"><div className="workspace-section-heading"><h2>Upcoming reservations</h2><Link className="link-button" href={`${base}/bookings`}>All bookings <ArrowRight size={16} /></Link></div>{upcoming.length ? upcoming.map(booking => <article className="partner-event" key={booking.id}><strong>{booking.station_name}</strong><p>{new Date(booking.start_time).toLocaleString('en-PK', { timeZone: 'Asia/Karachi' })} · {booking.status}</p></article>) : <div className="workspace-empty"><CalendarDays size={32} /><h3>No upcoming reservations.</h3><p>Your next confirmed bookings and pending requests will appear here.</p></div>}</section></div>
            <section className="partner-panel"><h2>Verification at a glance</h2><p>{resources.filter(item => item.review.status === 'approved').length} verified resources · {resources.filter(item => item.review.status === 'pending').length} waiting for review · {data.operations.totals.completed} completed reservations.</p><p className="small-note">Completed reservations do not establish delivered energy or paid revenue. View recorded transactions and completed-reservation reviews in the dedicated tabs.</p></section>
          </>}
          {(section === 'locations' || section === 'chargers') && <>
            <div className="workspace-section-heading"><div><h2>{section === 'locations' ? 'Private workspace locations' : 'Charging equipment'}</h2><p className="small-note">Verification is separate from publication. Only explicitly published, currently verified locations appear publicly.</p></div><button className="btn btn-primary" disabled={busy || !editable || section === 'chargers' && !locations.length} onClick={() => setEditor({ type: section === 'locations' ? 'location' : 'charger' })}><Plus size={16} /> Add {section === 'locations' ? 'location' : 'charger'}</button></div>
            <div className="workspace-resource-grid">{(section === 'locations' ? locations : chargers).map(resourceCard)}</div>{!(section === 'locations' ? locations : chargers).length && <div className="partner-panel workspace-empty"><PlugZap size={36} /><h2>{section === 'locations' ? 'No workspace locations yet.' : 'No chargers yet.'}</h2><p>{section === 'locations' ? 'Approved applications create the first private location automatically.' : 'Add a location first, then register its charging units.'}</p></div>}
            {section === 'locations' && legacy.length > 0 && <section className="partner-panel"><h2>Existing station records</h2><p className="small-note">These keep their current ownership and IDs. Availability and reservations can be managed here; existing business editing tools remain available.</p>{legacy.map(item => <div className="workspace-existing" key={item.id}><div><strong>{item.name}</strong><p>{item.address}</p></div>{kind === 'station' ? <Link className="btn btn-outline" href={`/business/stations/${item.id}`}>Open station tools</Link> : <Link className="btn btn-outline" href={`${base}/bookings`}>View bookings</Link>}</div>)}</section>}
          </>}
          {section === 'calendar' && <><section className="partner-panel"><label>Choose a location<select value={selectedTarget} onChange={e => setCalendarTarget(e.target.value)}>{!calendarOptions.length && <option value="">No locations available</option>}{calendarOptions.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label></section>{selectedTarget && <PartnerAvailability kind={kind} key={selectedTarget + ':' + (calendar?.version || 0)} calendar={calendar} target={{ resource: selectedResource, station: selectedStation }} busy={busy} save={save} bookings={data.operations.upcomingBookings.filter(booking => booking.station_id === selectedStation)} />}</>}
          {section === 'bookings' && <section className="partner-panel"><div className="workspace-section-heading"><h2>Reservations</h2><span className="small-note">{data.operations.totals.filtered} matching records</span></div><div className="workspace-booking-filters"><label>Station<select value={station} onChange={e => { setStation(e.target.value); setPage(1); }}><option value="">All owned stations</option>{legacy.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label><label>Status<select value={status} onChange={e => { setStatus(e.target.value); setPage(1); }}><option value="">All statuses</option>{['REQUESTED', 'CONFIRMED', 'ACTIVE', 'COMPLETED', 'CANCELLED'].map(value => <option key={value}>{value}</option>)}</select></label></div><p className="small-note">Times use Pakistan time (Asia/Karachi). The existing booking flow confirms reservations immediately. Accept/reject controls appear only for real requested reservations; charging sessions are not inferred from elapsed booking times.</p>
            {bookingAction && <form className="workspace-booking-confirm" onSubmit={async e => { e.preventDefault(); if (await save({ action: 'booking', booking: bookingAction.booking.id, status: bookingAction.booking.status, decision: bookingAction.action, reason })) { setBookingAction(null); setReason(''); } }}><h3>Confirm {bookingAction.action} · booking #{bookingAction.booking.id}</h3><p>{bookingAction.booking.station_name} · {new Date(bookingAction.booking.start_time).toLocaleString('en-PK', { timeZone: 'Asia/Karachi' })}</p><label>Reason<textarea required minLength={3} maxLength={1000} rows={3} value={reason} onChange={e => setReason(e.target.value)} /></label><div className="inline-actions"><button className="btn btn-primary" disabled={busy}>Confirm {bookingAction.action}</button><button className="btn btn-outline" type="button" disabled={busy} onClick={() => setBookingAction(null)}>Keep booking unchanged</button></div></form>}
            {data.operations.bookings.length ? <div className="table-wrap workspace-booking-table ev-table-region" role="region" aria-label="Partner reservations" tabIndex={0}><table className="ev-data-table"><thead><tr><th scope="col">Reservation</th><th scope="col">Driver</th><th scope="col">When</th><th scope="col">Status</th><th scope="col">Actions</th></tr></thead><tbody>{data.operations.bookings.map(booking => <tr key={booking.id}><td><strong>#{booking.id} · {booking.station_name}</strong><small>Connector #{booking.connector_id}</small></td><td>{booking.driver_name || 'Driver'}</td><td>{new Date(booking.start_time).toLocaleString('en-PK', { timeZone: 'Asia/Karachi' })}<small>Until {new Date(booking.end_time).toLocaleString('en-PK', { timeZone: 'Asia/Karachi' })}</small></td><td><StatusBadge status={booking.status}/></td><td>{new Date(booking.start_time) > new Date() && (booking.status === 'REQUESTED' ? ['accept', 'reject'] : booking.status === 'CONFIRMED' ? ['cancel'] : []).map(action => <button disabled={busy} className="btn btn-outline" key={action} onClick={() => { setBookingAction({ booking, action }); setReason(''); }}>{action}</button>)}<BookingConversation booking={booking.id} contact="driver"/></td></tr>)}</tbody></table></div> : <div className="workspace-empty"><CalendarDays size={32} /><h3>No reservations match.</h3><p>Real bookings for your owned locations will appear here.</p></div>}
            <div className="admin-pagination"><button className="btn btn-outline" disabled={busy || page <= 1} onClick={() => setPage(page - 1)}>Previous</button><span>Page {page} of {Math.max(1, Math.ceil(data.operations.totals.filtered / 20))}</span><button className="btn btn-outline" disabled={busy || page * 20 >= data.operations.totals.filtered} onClick={() => setPage(page + 1)}>Next</button></div>
          </section>}
        </>}
      </div></PortalFrame>
    {preview && <div className="partner-preview" role="dialog" aria-modal="true" aria-labelledby="workspace-photo-title"><div><button ref={closeRef} className="btn btn-outline" onClick={() => setPreview(null)}><X size={16} /> Close</button><h2 id="workspace-photo-title">Private location photograph</h2><p className="small-note">This preview closes before its link expires.</p><img src={preview} alt="Private partner resource" referrerPolicy="no-referrer" /></div></div>}
  </>;
}
