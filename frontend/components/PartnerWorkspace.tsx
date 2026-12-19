'use client';
import PortalFrame from './PortalFrame';
import { StatusBadge } from './Interface';
import BookingConversation from './BookingConversation';
import DriverProfileReminder from './DriverProfileReminder';
import { useCallback, useEffect, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Building2, CalendarDays, CalendarClock, LayoutDashboard, PlugZap, Plus, ArrowRight, RefreshCw, ShieldCheck, X, Camera, BarChart3, Wallet, Star, MapPin, Zap, Image as ImageIcon, Lock, CheckCircle2, Clock3, ChevronRight } from 'lucide-react';
import styles from './PartnerWorkspace.module.css';
import { useAuth } from '@/lib/auth-context';
import { partnerRequest } from '@/lib/partner-request';
import type { Resource, WorkspaceKind, WorkspaceSection, WorkspaceData, PartnerBooking } from '@/lib/workspace-types';

const PartnerResourceEditor = dynamic(() => import('./PartnerResourceEditor'), { ssr: false });
const PartnerAvailability = dynamic(() => import('./PartnerAvailability'), { ssr: false });
const PublicationControls = dynamic(() => import('./PublicationControls'), { ssr: false });
const PartnerPlatform = dynamic(() => import('./PartnerPlatform'), { ssr: false });

const sections = { overview: 'Overview', locations: 'Locations', chargers: 'Chargers', calendar: 'Availability', bookings: 'Bookings', analytics: 'Analytics', earnings: 'Earnings', reviews: 'Reviews' };
const icons = { overview: LayoutDashboard, locations: Building2, chargers: PlugZap, calendar: CalendarClock, bookings: CalendarDays, analytics: BarChart3, earnings: Wallet, reviews: Star };
const NOTICE_KEY = 'evgrid-workspace-notice';

export default function PartnerWorkspace({ kind, section = 'overview', editing }: { kind: WorkspaceKind; section?: WorkspaceSection; editing?: { id: string; parent?: string } }) {
  const auth = useAuth();
  const router = useRouter();
  const reportSection = section === 'analytics' || section === 'earnings' || section === 'reviews' ? section : null;
  const [data, setData] = useState<WorkspaceData | null>(null);
  const [loading, setLoading] = useState(true); const [busy, setBusy] = useState(false);
  const [error, setError] = useState(''); const [success, setSuccess] = useState('');
  const [page, setPage] = useState(1); const [station, setStation] = useState(''); const [status, setStatus] = useState('');
  const [calendarTarget, setCalendarTarget] = useState('');
  const [bookingAction, setBookingAction] = useState<{ booking: PartnerBooking; action: string } | null>(null);
  const [reason, setReason] = useState('');
  const [energy, setEnergy] = useState('');
  const [amount, setAmount] = useState('');
  const [preview, setPreview] = useState<string | null>(null); const closeRef = useRef<HTMLButtonElement>(null);
  const base = `/dashboard/${kind}`;
  const endpoint = `/api/workspaces/${kind}`;
  const load = useCallback(async (signal?: AbortSignal, force = false) => {
    const params = new URLSearchParams({ page: String(page), station, status });
    const result = await partnerRequest(endpoint + '?' + params, { signal, cache: force ? 'reload' : undefined });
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
    try {
      const result = await partnerRequest(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const notice = result?.listing === 'needs_attention'
        ? { tone: 'error', text: `Saved, but your live listing couldn’t be updated${result.listingMessage ? `: ${result.listingMessage}` : '.'} Fix it and save again, or republish the location.` }
        : { tone: 'success', text: result?.listing === 'updated' ? 'Saved. Your live listing is updated.' : 'Changes saved.' };
      if (editing) {
        // Back to the list; it shows the result once it has loaded.
        sessionStorage.setItem(NOTICE_KEY, JSON.stringify(notice));
        router.push(`${base}/${section}`);
        return true;
      }
      await load();
      if (notice.tone === 'error') setError(notice.text); else setSuccess(notice.text);
      return true;
    }
    catch (e) { setError((e as Error).message); return false; } finally { setBusy(false); }
  }
  useEffect(() => {
    if (editing) return;
    const saved = sessionStorage.getItem(NOTICE_KEY); if (!saved) return;
    sessionStorage.removeItem(NOTICE_KEY);
    try { const notice = JSON.parse(saved) as { tone: string; text: string }; if (notice.tone === 'error') setError(notice.text); else setSuccess(notice.text); } catch { /* ignore */ }
  }, [editing]);
  async function reload() { setBusy(true); setError(''); try { await load(undefined, true); setBookingAction(null); } catch (e) { setError((e as Error).message); } finally { setBusy(false); } }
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
        setSuccess(listing ? 'Listing photo uploaded.' : 'Photo uploaded privately.');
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
  // Locations that drivers can't see yet: ready ones get a one-tap publish, the rest a hint about what's missing.
  const isLive = (location: Resource) => !!data?.publications?.some(p => p.resource_id === location.id && p.published);
  const usableCharger = (location: Resource) => chargers.some(c => c.parent_id === location.id && c.enabled && c.review.status !== 'rejected');
  const unpublished = locations.filter(location => location.enabled && location.review.status !== 'rejected' && !isLive(location));
  const readyToPublish = unpublished.filter(usableCharger);
  const needsCharger = unpublished.filter(location => !usableCharger(location));
  const [publishing, setPublishing] = useState('');
  async function publishNow(location: Resource) {
    setPublishing(location.id); setError(''); setSuccess('');
    try {
      await partnerRequest(`${endpoint}/platform`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action: 'publish', id: location.id, version: location.version, published: true, existingStation: null }) });
      await load();
      setSuccess(`${String(location.data.name)} is live. Drivers can now find and book it.`);
    } catch (e) { setError((e as Error).message); } finally { setPublishing(''); }
  }
  const legacy = data?.operations.stations || [];
  const calendarOptions = [...locations.map(item => ({ value: 'r:' + item.id, label: String(item.data.name) + '' })), ...legacy.map(item => ({ value: 's:' + item.id, label: item.name + ' · older station' }))];
  const selectedTarget = calendarOptions.some(item => item.value === calendarTarget) ? calendarTarget : calendarOptions[0]?.value || '';
  const selectedStation = selectedTarget.startsWith('s:') ? Number(selectedTarget.slice(2)) : null;
  const selectedResource = selectedTarget.startsWith('r:') ? selectedTarget.slice(2) : null;
  const calendar = data?.calendars.find(item => selectedStation ? item.station_id === selectedStation : item.resource_id === selectedResource);
  const editable = data?.application?.status === 'approved';
  function photoControls(resource: Resource, listing: boolean) {
    const photos = resource.photos.filter(item => item.is_listing_photo === listing);
    return <>
      {photos.length > 0 && <ul className={styles.photoList}>{photos.map(item => <li key={item.id}>
        <ImageIcon size={16} aria-hidden="true" />
        <span>{item.filename}{item.is_primary && <b>Primary</b>}</span>
        <button type="button" className={styles.linkButton} disabled={busy} onClick={() => photo(resource, { type: 'preview', id: item.id })}>Preview</button>
        {listing && !item.is_primary && <button type="button" className={styles.linkButton} disabled={busy || !editable} onClick={() => photo(resource, { type: 'primary', id: item.id })}>Make primary</button>}
        <button type="button" className={`${styles.linkButton} ${styles.danger}`} disabled={busy || !editable} onClick={() => photo(resource, { type: 'remove', id: item.id })}>Remove</button>
      </li>)}</ul>}
      <label className={styles.upload} data-disabled={busy || !editable || photos.length >= 10 || undefined}>
        <Camera size={16} aria-hidden="true" /> {listing ? 'Upload listing photo' : 'Upload verification photo'}
        <input aria-label={`Upload ${listing ? 'listing' : 'verification'} photo for ${resource.data.name}`} type="file" accept="image/jpeg,image/png,image/webp" disabled={busy || !editable || photos.length >= 10} onChange={e => {
          const file = e.target.files?.[0];
          e.target.value = '';
          if (file) photo(resource, { type: 'upload', file, listing });
        }} />
      </label>
    </>;
  }
  const reviewLabel = (value: string) => value === 'rejected' ? 'Taken down by EV Grid' : value === 'approved' ? 'Checked by EV Grid' : 'Ready';
  function resourceCard(resource: Resource) {
    const parent = locations.find(location => location.id === resource.parent_id);
    const originals=resource.review.unit_key.startsWith('workspace:')?[]:(data?.application?.verification_documents||[]).filter(doc=>resource.resource_type==='location'?['stationPhoto','parkingPhoto'].includes(doc.kind):doc.kind==='chargerPhoto'&&(kind==='host'||doc.unit_serial===resource.review.unit_key));
    const isLocation = resource.resource_type === 'location';
    const listingCount = resource.photos.filter(item => item.is_listing_photo).length;
    const privateCount = resource.photos.length - listingCount;
    return <article className={styles.resource} key={resource.id}>
      <header className={styles.resourceHead}>
        <span className={styles.resourceIcon} aria-hidden="true">{isLocation ? <Building2 size={22} /> : <PlugZap size={22} />}</span>
        <div className={styles.resourceTitle}>
          <h3 title={String(resource.data.name)}>{String(resource.data.name)}</h3>
          <p>{isLocation ? <><MapPin size={14} aria-hidden="true" />{`${resource.data.address} · ${resource.data.city}`}</> : parent ? <><Building2 size={14} aria-hidden="true" />{String(parent.data.name)}</> : 'Charging equipment'}</p>
        </div>
        <span className={styles.review} data-status={resource.review.status}>{reviewLabel(resource.review.status)}</span>
      </header>

      {!isLocation && <dl className={styles.specs}>
        <div className={styles.specWide}><dt>Equipment</dt><dd title={`${resource.data.manufacturer} ${resource.data.model}`}>{`${resource.data.manufacturer} ${resource.data.model}`.trim() || '—'}</dd></div>
        <div><dt>Power</dt><dd>{String(resource.data.power)} kW</dd></div>
        <div><dt>Ports</dt><dd>{String(resource.data.ports)}</dd></div>
        <div><dt>Price</dt><dd>PKR {String(resource.data.price)}/kWh</dd></div>
        <div className={styles.specWide}><dt>Connectors</dt><dd>{(resource.data.connectors as string[] || []).join(' · ') || '—'}</dd></div>
      </dl>}

      <div className={styles.stateRow}>
        <span className={styles.state} data-on={resource.enabled || undefined}><span aria-hidden="true" />{resource.enabled ? 'Enabled' : 'Disabled'}</span>
        <span className={styles.stateMeta}>Reported status: {resource.manual_status}</span>
      </div>

      <div className={styles.actions}>
        <button type="button" className={styles.secondary} disabled={busy || !editable} onClick={() => router.push(`${base}/${resource.resource_type === 'location' ? 'locations' : 'chargers'}/${resource.id}`)}>Edit details</button>
        <button type="button" className={styles.secondary} disabled={busy || !editable} onClick={() => save({ action: 'resource', id: resource.id, version: resource.version, type: resource.resource_type, parent: resource.parent_id, data: resource.data, enabled: !resource.enabled, manualStatus: resource.manual_status })}>{resource.enabled ? 'Disable' : 'Enable'}</button>
      </div>

      {isLocation && <div className={styles.publication}><PublicationControls resource={resource} kind={kind} publication={data?.publications?.find(p=>p.resource_id===resource.id)} stations={legacy} refresh={async()=>{await load();}}/></div>}

      {isLocation && <details className={styles.disclosure}>
        <summary><ImageIcon size={16} aria-hidden="true" />Public listing photos<span>{listingCount}/10</span></summary>
        <p className={styles.note}>Published locations show these photos; the primary one appears in Find chargers. JPG, PNG or WebP up to 4 MB. Keep addresses and other private details out of the frame.</p>
        {photoControls(resource, true)}
      </details>}
      <details className={styles.disclosure}>
        <summary><Lock size={16} aria-hidden="true" />Private verification photos<span>{privateCount}</span></summary>
        <p className={styles.note}>Only EV Grid reviewers see these.</p>
        {photoControls(resource, false)}
      </details>
      {originals.length>0&&<details className={styles.disclosure}><summary><ShieldCheck size={16} aria-hidden="true" />Original application photos<span>{originals.length}</span></summary><ul className={styles.photoList}>{originals.map(doc=><li key={doc.id}><ImageIcon size={16} aria-hidden="true" /><span>{doc.filename}</span><button type="button" disabled={busy} className={styles.linkButton} onClick={()=>originalPhoto(doc.id)}>Preview</button></li>)}</ul></details>}
    </article>;
  }
  const actionLabels: Record<string, string> = { accept: 'Accept', reject: 'Reject', cancel: 'Cancel', start: 'Start charging', complete: 'Mark completed', no_show: 'No-show' };
  function actionsFor(booking: PartnerBooking) {
    const now = Date.now(), start = new Date(booking.start_time).getTime(), end = new Date(booking.end_time).getTime();
    const status = booking.status.toUpperCase();
    if (status === 'REQUESTED') return start > now ? ['accept', 'reject'] : [];
    if (status === 'IN_PROGRESS' || status === 'ACTIVE') return ['complete'];
    if (status !== 'CONFIRMED') return [];
    const list: string[] = [];
    // Drivers sometimes arrive early, so partners can start or complete a confirmed booking at any time.
    if (now < end) list.push('start');
    list.push('complete');
    if (now >= start) list.push('no_show');
    if (start > now) list.push('cancel');
    return list;
  }
  function openAction(booking: PartnerBooking, action: string) { setBookingAction({ booking, action }); setReason(''); setEnergy(''); setAmount(''); }
  async function submitAction() {
    if (!bookingAction) return;
    const { booking, action } = bookingAction;
    const progress = ['start', 'complete', 'no_show'].includes(action);
    const ok = progress
      ? await save({ action: 'progress', booking: booking.id, status: booking.status, decision: action, note: reason.trim() || null, energy: action === 'complete' ? Number(energy) : null, amount: action === 'complete' ? Number(amount) : null })
      : await save({ action: 'booking', booking: booking.id, status: booking.status, decision: action, reason });
    if (ok) { setBookingAction(null); setReason(''); setEnergy(''); setAmount(''); }
  }
  const pkr = (value: number) => `PKR ${value.toLocaleString('en-PK', { maximumFractionDigits: 0 })}`;
  const upcoming = (data?.operations.upcomingBookings || []).filter(booking => ['CONFIRMED', 'REQUESTED', 'IN_PROGRESS'].includes(booking.status) && new Date(booking.end_time) > new Date()).sort((a, b) => a.start_time.localeCompare(b.start_time)).slice(0, 5);
  const descriptions: Record<WorkspaceSection, string> = {
    overview: 'Your locations, charging equipment and upcoming reservations.',
    locations: 'Listing details, photos and publication status.',
    chargers: 'Charging equipment, connector types, power and prices.',
    bookings: 'Review and manage reservations across your locations.',
    calendar: 'Set weekly hours and block times when charging is unavailable.',
    analytics: 'Booking activity and charging performance across your locations.',
    earnings: 'Recorded revenue and how it changes over time.',
    reviews: 'Read driver feedback and reply to reviews.',
  };
  const pk = (value: string, options: Intl.DateTimeFormatOptions) => new Date(value).toLocaleString('en-PK', { timeZone: 'Asia/Karachi', ...options });
  const time = (value: string) => pk(value, { hour: 'numeric', minute: '2-digit' });
  const portalName = kind === 'host' ? 'Host portal' : 'Station portal';
  const firstName = auth.user?.name?.split(' ')[0];
  const publishedCount = (data?.publications || []).filter(p => p.published && locations.some(l => l.id === p.resource_id)).length;
  const takenDown = resources.filter(item => item.review.status === 'rejected').length;
  const shortcuts = [
    { label: kind === 'host' ? 'My locations' : 'Locations', note: `${locations.length} ${locations.length === 1 ? 'location' : 'locations'}`, href: `${base}/locations`, Icon: Building2 },
    { label: 'Chargers', note: `${chargers.length} ${chargers.length === 1 ? 'charger' : 'chargers'}`, href: `${base}/chargers`, Icon: PlugZap },
    { label: 'Availability', note: 'Hours and closures', href: `${base}/calendar`, Icon: CalendarClock },
    { label: 'Analytics', note: 'Activity by location', href: `${base}/analytics`, Icon: BarChart3 },
    { label: 'Earnings', note: 'Revenue and payouts', href: `${base}/earnings`, Icon: Wallet },
    { label: 'Reviews', note: 'Driver feedback', href: `${base}/reviews`, Icon: Star },
  ];
  const sectionIcon = icons[section] || LayoutDashboard;
  const SectionIcon = sectionIcon;
  const list = section === 'locations' ? locations : chargers;
  const pages = data ? Math.max(1, Math.ceil(data.operations.totals.filtered / 20)) : 1;

  function editPage() {
    const type = section === 'locations' ? 'location' : 'charger';
    const resource = editing && editing.id !== 'new' ? resources.find(item => item.id === editing.id && item.resource_type === type) : undefined;
    const back = `${base}/${section}`;
    return <>
      <Link href={back} className={styles.backLink}><ChevronRight size={16} aria-hidden="true" style={{ transform: 'rotate(180deg)' }} />Back to {section === 'locations' ? (kind === 'host' ? 'my locations' : 'locations') : 'chargers'}</Link>
      {error && <div className={styles.alert} role="alert">{error}</div>}
      {loading ? <div className={styles.skeletonGrid} role="status" aria-label="Loading"><span /><span /></div>
        : !data ? null
        : !editable ? <div className={styles.notice}><ShieldCheck size={22} aria-hidden="true" /><div><strong>Your partner application needs approval before you can add or edit {section}.</strong></div></div>
        : editing?.id !== 'new' && !resource ? <div className={styles.emptyCard}><h2>We couldn’t find this {type}</h2><p>It may have been removed.</p><Link className={styles.secondary} href={back}>Back</Link></div>
        : type === 'charger' && !locations.length ? <div className={styles.emptyCard}><h2>Add a location first</h2><p>Chargers belong to a location.</p><Link className={styles.primary} href={`${base}/locations/new`}>Add a location</Link></div>
        : <PartnerResourceEditor resource={resource} type={type} locations={locations} parent={editing?.parent} busy={busy} save={save} cancel={() => router.push(back)} />}
    </>;
  }

  return <><PortalFrame role={kind==='host'?'host':'station_operator'} title={sections[section]} active={section==='locations'&&kind==='host'?'My locations':sections[section]}>
    <div className={styles.page}>
      {editing ? editPage() : <>
      {section !== 'overview' && <header className={styles.header}>
        <span className={styles.headerIcon} aria-hidden="true"><SectionIcon size={22} /></span>
        <div><h1>{section === 'locations' && kind === 'host' ? 'My locations' : sections[section]}</h1><p>{descriptions[section]}</p></div>
        <div className={styles.headerActions}>
          {!reportSection && <button type="button" className={styles.iconButton} disabled={busy || loading} onClick={reload} aria-label="Refresh" title="Refresh"><RefreshCw size={18} aria-hidden="true" className={busy ? styles.spin : undefined} /></button>}
          {(section === 'locations' || section === 'chargers') && <button type="button" className={styles.primary} disabled={busy || loading || !editable || section === 'chargers' && !locations.length} onClick={() => router.push(`${base}/${section}/new`)}><Plus size={17} aria-hidden="true" />Add {section === 'locations' ? 'location' : 'charger'}</button>}
        </div>
      </header>}

      {error && <div className={styles.alert} role="alert">{error}</div>}
      {success && <p className={styles.success} role="status"><CheckCircle2 size={18} aria-hidden="true" />{success}</p>}
      {!loading && editable && !reportSection && (section === 'overview' || section === 'locations' || section === 'chargers') && <>
        {readyToPublish.map(location => <div key={location.id} className={styles.golive} role="status">
          <span className={styles.goliveIcon} aria-hidden="true"><Zap size={20} /></span>
          <div><strong>{String(location.data.name)} is ready to go live</strong><p>It has a charger set up. Publish it so drivers can find and book it.</p></div>
          <button type="button" className={styles.primary} disabled={!!publishing || busy} onClick={() => void publishNow(location)}>{publishing === location.id ? 'Publishing…' : 'Publish now'}</button>
        </div>)}
        {section !== 'chargers' && needsCharger.map(location => <div key={location.id} className={styles.golive} data-tone="todo">
          <span className={styles.goliveIcon} aria-hidden="true"><PlugZap size={20} /></span>
          <div><strong>{String(location.data.name)} isn’t visible to drivers yet</strong><p>Add at least one enabled charger, then publish it.</p></div>
          <button type="button" className={styles.secondary} disabled={busy} onClick={() => router.push(`${base}/chargers/new?location=${location.id}`)}>Add a charger</button>
        </div>)}
      </>}

      {reportSection ? <div className={styles.legacy}><PartnerPlatform kind={kind} section={reportSection}/></div>
        : loading ? <div className={styles.skeletonGrid} role="status" aria-label="Loading your workspace"><span /><span /><span /><span /></div>
        : data && <>
        {!editable && <div className={styles.notice}><ShieldCheck size={22} aria-hidden="true" /><div><strong>Your partner application needs approval before you can add or edit locations.</strong><p>Your existing records stay available in the meantime.</p></div><Link href="/application-status">Application status <ArrowRight size={15} aria-hidden="true" /></Link></div>}

        {section === 'overview' && <>
          <DriverProfileReminder profile={auth.user} audience="partner" />
          <section className={styles.hero}>
            <div className={styles.heroText}>
              <span className={styles.eyebrow}>{portalName}</span>
              <h1>{firstName ? `Welcome back, ${firstName}` : 'Your charging workspace'}</h1>
              <p>{upcoming.length ? `You have ${upcoming.length === 5 ? '5+' : upcoming.length} upcoming ${upcoming.length === 1 ? 'reservation' : 'reservations'}.` : 'No upcoming reservations right now.'} {takenDown ? `${takenDown} ${takenDown === 1 ? 'item was' : 'items were'} taken down by EV Grid. Check Locations and Chargers.` : ''}</p>
              <div className={styles.heroActions}>
                <Link className={styles.heroPrimary} href={`${base}/bookings`}><CalendarDays size={17} aria-hidden="true" />View bookings</Link>
                <Link className={styles.heroSecondary} href={`${base}/locations`}><Building2 size={17} aria-hidden="true" />Manage locations</Link>
              </div>
            </div>
            <div className={styles.verify} aria-label="Listings">
              <strong>Listings</strong>
              <div><span data-tone="ok">{publishedCount}</span><small>Live in Find chargers</small></div>
              <div><span data-tone="wait">{Math.max(0, locations.length - publishedCount)}</span><small>Not published yet</small></div>
              <div><span>{data.operations.totals.completed}</span><small>Completed reservations</small></div>
            </div>
          </section>

          <dl className={styles.stats}>
            {([
              { icon: Building2, label: 'Locations', value: locations.length, href: `${base}/locations` },
              { icon: PlugZap, label: 'Chargers', value: chargers.length, href: `${base}/chargers` },
              { icon: CalendarDays, label: 'Reservations', value: data.operations.totals.total, href: `${base}/bookings` },
              { icon: CalendarClock, label: 'Upcoming', value: data.operations.totals.upcoming, href: `${base}/bookings` },
            ] as const).map(({ icon: Icon, label, value, href }) => <Link href={href} className={styles.stat} key={label}>
              <span className={styles.statIcon} aria-hidden="true"><Icon size={20} /></span>
              <dd>{value.toLocaleString('en-PK')}</dd><dt>{label}</dt>
              <ChevronRight size={16} aria-hidden="true" className={styles.statArrow} />
            </Link>)}
          </dl>

          <div className={styles.split}>
            <section className={styles.card} aria-labelledby="upcoming-title">
              <div className={styles.cardHead}><h2 id="upcoming-title">Upcoming reservations</h2><Link href={`${base}/bookings`}>All bookings <ArrowRight size={15} aria-hidden="true" /></Link></div>
              {upcoming.length ? <ul className={styles.upcoming}>{upcoming.map(booking => <li key={booking.id}>
                <span className={styles.dateTile}><small>{pk(booking.start_time, { month: 'short' })}</small><b>{pk(booking.start_time, { day: 'numeric' })}</b></span>
                <div><strong>{booking.station_name}</strong><p><Clock3 size={13} aria-hidden="true" />{time(booking.start_time)} – {time(booking.end_time)}{booking.driver_name ? ` · ${booking.driver_name}` : ''}</p></div>
                <StatusBadge status={booking.status} />
              </li>)}</ul>
                : <div className={styles.empty}><CalendarDays size={28} aria-hidden="true" /><strong>No upcoming reservations</strong><p>New bookings and pending requests will show up here.</p></div>}
            </section>
            <nav className={styles.card} aria-labelledby="manage-title">
              <div className={styles.cardHead}><h2 id="manage-title">Manage</h2></div>
              <ul className={styles.shortcuts}>{shortcuts.map(({ label, note, href, Icon }) => <li key={label}><Link href={href}>
                <span className={styles.shortcutIcon} aria-hidden="true"><Icon size={18} /></span><span><strong>{label}</strong><small>{note}</small></span><ChevronRight size={16} aria-hidden="true" />
              </Link></li>)}</ul>
            </nav>
          </div>

          {!locations.length && <section className={styles.cta}>
            <span className={styles.resourceIcon} aria-hidden="true"><Zap size={22} /></span>
            <div><h2>Add your first charging location</h2><p>Add a location and its chargers, then publish it. Drivers can find and book it right away.</p></div>
            <Link className={styles.primary} href={`${base}/locations`}>Get started <ArrowRight size={16} aria-hidden="true" /></Link>
          </section>}
          <p className={styles.footnote}>Availability is reported manually. Completed reservations don’t confirm delivered energy or paid revenue; see Earnings for recorded transactions.</p>
        </>}

        {(section === 'locations' || section === 'chargers') && <>
          <p className={styles.note}>Your account is verified, so you can publish straight away: add a location, add at least one enabled charger, then publish. Edits to a live location update it automatically. EV Grid may spot-check listings and can take one down if something’s wrong.</p>
          {list.length ? <div className={styles.resourceGrid}>{list.map(resourceCard)}</div>
            : <div className={styles.emptyCard}><span className={styles.resourceIcon} aria-hidden="true"><PlugZap size={24} /></span><h2>{section === 'locations' ? 'No locations yet' : 'No chargers yet'}</h2><p>{section === 'locations' ? 'Approved applications create the first location automatically.' : 'Add a location first, then register its charging units.'}</p></div>}
          {section === 'locations' && legacy.length > 0 && <section className={styles.card}>
            <div className={styles.cardHead}><div><h2>Older station records</h2><p className={styles.note}>Stations you added before this portal. Their bookings, availability and earnings already show here. To manage one fully in this portal, publish a location and choose to link it to that station.</p></div></div>
            <ul className={styles.legacyList}>{legacy.map(item => <li key={item.id}><span className={styles.shortcutIcon} aria-hidden="true"><Building2 size={18} /></span><div><strong>{item.name}</strong><small>{item.address}</small></div>{kind === 'station' ? <Link className={styles.secondary} href={`/business/stations/${item.id}`}>Edit ports</Link> : <Link className={styles.secondary} href={`${base}/bookings`}>View bookings</Link>}</li>)}</ul>
          </section>}
        </>}

        {section === 'calendar' && <>
          <section className={styles.card}>
            <label className={styles.select}><span>Location</span><select value={selectedTarget} onChange={e => setCalendarTarget(e.target.value)}>{!calendarOptions.length && <option value="">No locations available</option>}{calendarOptions.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}</select></label>
          </section>
          {selectedTarget && <div><PartnerAvailability kind={kind} key={selectedTarget + ':' + (calendar?.version || 0)} calendar={calendar} target={{ resource: selectedResource, station: selectedStation }} busy={busy} save={save} bookings={data.operations.upcomingBookings.filter(booking => booking.station_id === selectedStation)} /></div>}
        </>}

        {section === 'bookings' && <section className={styles.bookings}>
          <div className={styles.filters}>
            <label className={styles.select}><span>Station</span><select value={station} onChange={e => { setStation(e.target.value); setPage(1); }}><option value="">All stations</option>{legacy.map(item => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
            <label className={styles.select}><span>Status</span><select value={status} onChange={e => { setStatus(e.target.value); setPage(1); }}><option value="">All statuses</option>{([['REQUESTED', 'Requested'], ['CONFIRMED', 'Confirmed'], ['IN_PROGRESS', 'Charging'], ['COMPLETED', 'Completed'], ['CANCELLED', 'Cancelled']] as const).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
            <span className={styles.count}>{data.operations.totals.filtered.toLocaleString('en-PK')} {data.operations.totals.filtered === 1 ? 'reservation' : 'reservations'}</span>
          </div>

          {bookingAction && <form className={styles.confirm} data-tone={['accept', 'start', 'complete'].includes(bookingAction.action) ? 'positive' : 'danger'} onSubmit={e => { e.preventDefault(); void submitAction(); }}>
            <h3>{bookingAction.action === 'complete' ? `Complete reservation #${bookingAction.booking.id}` : bookingAction.action === 'start' ? `Start charging for #${bookingAction.booking.id}?` : bookingAction.action === 'no_show' ? `Mark #${bookingAction.booking.id} as a no-show?` : `${actionLabels[bookingAction.action]} booking #${bookingAction.booking.id}?`}</h3>
            <p>{bookingAction.booking.station_name} · {pk(bookingAction.booking.start_time, { dateStyle: 'medium', timeStyle: 'short' })}{bookingAction.booking.driver_name ? ` · ${bookingAction.booking.driver_name}` : ''}</p>
            {bookingAction.action === 'complete' && <div className={styles.metrics}>
              <label><span>Energy delivered (kWh)</span><input type="number" inputMode="decimal" required min={0.01} max={1000} step={0.01} value={energy} onChange={e => setEnergy(e.target.value)} placeholder="e.g. 24.5" /></label>
              <label><span>Amount charged (PKR)</span><input type="number" inputMode="decimal" required min={0} max={10000000} step={1} value={amount} onChange={e => setAmount(e.target.value)} placeholder="e.g. 1500" /></label>
              {Number(energy) > 0 && Number(amount) >= 0 && amount !== '' && <p className={styles.note}>That’s PKR {(Number(amount) / Number(energy)).toFixed(2)} per kWh.</p>}
            </div>}
            {bookingAction.action === 'start'
              ? <p className={styles.note}>The driver will see the reservation as charging. Mark it completed when they finish.</p>
              : <label><span>{bookingAction.action === 'complete' ? 'Note (optional)' : bookingAction.action === 'no_show' ? 'Note (shared with the driver)' : 'Reason (shared with the driver)'}</span><textarea required={bookingAction.action !== 'complete'} minLength={bookingAction.action === 'complete' ? undefined : 3} maxLength={900} rows={bookingAction.action === 'complete' ? 2 : 3} value={reason} onChange={e => setReason(e.target.value)} /></label>}
            <div className={styles.actions}><button className={['accept', 'start', 'complete'].includes(bookingAction.action) ? styles.primary : styles.dangerButton} disabled={busy}>{bookingAction.action === 'complete' ? 'Save and complete' : `Confirm ${actionLabels[bookingAction.action].toLowerCase()}`}</button><button className={styles.secondary} type="button" disabled={busy} onClick={() => setBookingAction(null)}>Keep unchanged</button></div>
          </form>}

          {data.operations.bookings.length ? <ul className={styles.bookingList}>{data.operations.bookings.map(booking => {
            const actions = actionsFor(booking);
            const kwh = booking.energy_kwh == null ? null : Number(booking.energy_kwh), paid = booking.amount_pkr == null ? null : Number(booking.amount_pkr);
            return <li key={booking.id} className={styles.booking}>
              <span className={styles.dateTile}><small>{pk(booking.start_time, { month: 'short' })}</small><b>{pk(booking.start_time, { day: 'numeric' })}</b></span>
              <div className={styles.bookingMain}>
                <strong>{booking.station_name}</strong>
                <p><Clock3 size={13} aria-hidden="true" />{pk(booking.start_time, { weekday: 'short' })} · {time(booking.start_time)} – {time(booking.end_time)}</p>
                <small>#{booking.id} · Connector {booking.connector_id} · {booking.driver_name || 'Driver'}</small>
                {kwh !== null && <span className={styles.sessionChip}><Zap size={13} aria-hidden="true" />{kwh.toLocaleString('en-PK', { maximumFractionDigits: 2 })} kWh{paid !== null ? ` · ${pkr(paid)}` : ''}</span>}
              </div>
              <StatusBadge status={booking.status} />
              <div className={styles.bookingActions}>
                {actions.map(action => <button type="button" disabled={busy} className={['accept', 'start', 'complete'].includes(action) ? styles.primarySmall : ['reject', 'cancel', 'no_show'].includes(action) ? styles.dangerSmall : styles.secondary} key={action} onClick={() => openAction(booking, action)}>{actionLabels[action]}</button>)}
                <BookingConversation booking={booking.id} contact="driver" title={booking.driver_name || 'Driver'} details={`#${booking.id} · ${booking.station_name} · ${pk(booking.start_time, { weekday: 'short', day: 'numeric', month: 'short' })}, ${time(booking.start_time)}`}/>
              </div>
            </li>;
          })}</ul> : <div className={styles.emptyCard}><span className={styles.resourceIcon} aria-hidden="true"><CalendarDays size={24} /></span><h2>No reservations match</h2><p>Bookings for your locations will appear here.</p></div>}

          {pages > 1 && <nav className={styles.pager} aria-label="Reservation pages"><button type="button" className={styles.secondary} disabled={busy || page <= 1} onClick={() => setPage(page - 1)}>Previous</button><span>Page {page} of {pages}</span><button type="button" className={styles.secondary} disabled={busy || page >= pages} onClick={() => setPage(page + 1)}>Next</button></nav>}
          <p className={styles.footnote}>Times are in Pakistan time. You can start or complete a confirmed booking at any time, for example when a driver arrives early. Completed sessions feed your Analytics and Earnings.</p>
        </section>}
      </>}
      </>}
    </div>
  </PortalFrame>
    {preview && <div className="partner-preview" role="dialog" aria-modal="true" aria-labelledby="workspace-photo-title"><div><button ref={closeRef} className="btn btn-outline" onClick={() => setPreview(null)}><X size={16} /> Close</button><h2 id="workspace-photo-title">Private location photograph</h2><p className="small-note">This preview closes before its link expires.</p><img src={preview} alt="Location photo" referrerPolicy="no-referrer" /></div></div>}
  </>;
}
