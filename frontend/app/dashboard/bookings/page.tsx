"use client";
import {useCallback,useEffect,useMemo,useRef,useState} from 'react';
import Link from 'next/link';
import {CalendarDays,Car,Clock,MapPin,MessageCircle,PlugZap,Plus,RefreshCw,Search,X} from 'lucide-react';
import {bookingApi,ApiError,type ApiBooking} from '@/lib/api';
import {useAuth} from '@/lib/auth-context';
import {driverBookingsKey,ownerQueryClient} from '@/lib/query-client';
import {useLiveStations} from '@/lib/useLiveStations';
import {EmptyState,ErrorNotice,LoadingState,PageHeading,StatusBadge} from '@/components/Interface';
import BookingPlatformActions from '@/components/BookingPlatformActions';
import TestingBookingActions from '@/components/TestingBookingActions';
import LiveSessionCard from '@/components/LiveSessionCard';
import BookingTimeline from '@/components/BookingTimeline';
type View='upcoming'|'active'|'history'|'all';
const date=(value:string)=>new Date(value).toLocaleString('en-PK',{month:'short',day:'numeric',year:'numeric',hour:'numeric',minute:'2-digit'});
export default function BookingsPage(){
 const {user,loading:authLoading}=useAuth();
 // Show the last known bookings at once (from the overview or an earlier visit), then refresh them.
 const cached=ownerQueryClient.getQueryData<ApiBooking[]>(driverBookingsKey(user?.id));
 const [rows,setRows]=useState<ApiBooking[]>(cached??[]),[loading,setLoading]=useState(!cached),[error,setError]=useState(''),[notice,setNotice]=useState(''),[view,setView]=useState<View>('upcoming'),[search,setSearch]=useState(''),[cancelling,setCancelling]=useState<ApiBooking|null>(null),[busy,setBusy]=useState(false);
 const dialog=useRef<HTMLDialogElement>(null),{bookingStates}=useLiveStations();
 const load=useCallback(async()=>{setLoading(!ownerQueryClient.getQueryData(driverBookingsKey(user?.id)));setError('');try{const fresh=await bookingApi.list();setRows(fresh);ownerQueryClient.setQueryData(driverBookingsKey(user?.id),fresh);}catch(e){setError(e instanceof ApiError?e.detail:'Your bookings could not be loaded. Please try again.');}finally{setLoading(false);}},[user?.id]);
 useEffect(()=>{if(!authLoading&&user?.id)load();else if(!authLoading)setLoading(false);},[authLoading,user?.id,load]);
 useEffect(()=>{if(!cancelling)return;const previous=document.activeElement as HTMLElement|null;dialog.current?.showModal();return()=>{dialog.current?.close();previous?.focus();};},[cancelling]);
 const bookings=useMemo(()=>rows.map(b=>bookingStates[b.id]?{...b,status:bookingStates[b.id] as ApiBooking['status']}:b),[rows,bookingStates]);
 const counts={upcoming:bookings.filter(b=>['CONFIRMED','REQUESTED'].includes(b.status)).length,active:bookings.filter(b=>['ACTIVE','IN_PROGRESS'].includes(b.status)).length,history:bookings.filter(b=>['COMPLETED','CANCELLED'].includes(b.status)).length,all:bookings.length};
 const filtered=bookings.filter(b=>(view==='all'||view==='upcoming'&&['CONFIRMED','REQUESTED'].includes(b.status)||view==='active'&&['ACTIVE','IN_PROGRESS'].includes(b.status)||view==='history'&&['COMPLETED','CANCELLED'].includes(b.status))&&`${b.station.name} ${b.vehicle.name} ${b.id}`.toLowerCase().includes(search.toLowerCase())).sort((a,b)=>view==='upcoming'?Date.parse(a.start_time)-Date.parse(b.start_time):Date.parse(b.start_time)-Date.parse(a.start_time));
 return <div className="driver-reservations"><PageHeading title="My bookings" description="View charging times, arrival details, and reservation updates." action={<><button className="btn btn-outline" disabled={loading} onClick={load} aria-label="Refresh bookings"><RefreshCw size={16}/>Refresh</button><Link className="btn btn-primary" href="/dashboard/driver?view=explore"><Plus size={17}/>Find a charger</Link></>}/><section className="ui-summary-strip" aria-label="Booking summary"><div><CalendarDays/><span>Upcoming reservations<strong>{counts.upcoming}</strong></span></div><div><PlugZap/><span>Charging now<strong>{counts.active}</strong></span></div><div><Clock/><span>Past reservations<strong>{counts.history}</strong></span></div></section>{error&&<ErrorNotice message={error} retry={load}/>} {notice&&<p className="ui-notice success" role="status">{notice}</p>}<div className="ui-toolbar reservation-toolbar">
   <div className="ui-segments" role="group" aria-label="Filter bookings">
     {(['upcoming','active','history','all'] as View[]).map(tab => <button key={tab} type="button"
       aria-pressed={view === tab} onClick={() => setView(tab)}>
       {tab === 'all' ? 'All bookings' : tab[0].toUpperCase() + tab.slice(1)}<span>{counts[tab]}</span>
     </button>)}
   </div>
   <label className="ui-search"><Search size={17} aria-hidden="true"/><span className="sr-only">Search bookings</span>
     <input type="search" placeholder="Search station, vehicle or booking" value={search}
       onChange={event => setSearch(event.target.value)}/>
   </label>
 </div>
 {loading && !rows.length ? <LoadingState label="Loading your reservations…"/> : !filtered.length
   ? <EmptyState title={search ? 'No bookings match your search' : `No ${view === 'all' ? '' : view + ' '}bookings yet`}
       description={search ? 'Try a station name or a different booking number.' : 'Find a charger and choose a time that works for you.'}
       action={search ? <button type="button" className="btn btn-outline" onClick={() => setSearch('')}>Clear search</button>
         : <Link className="btn btn-primary" href="/dashboard/driver?view=explore">Explore chargers</Link>}/>
   : <div className="ui-booking-grid">{filtered.map(booking => <article className="ui-booking-card reservation-card" key={booking.id}>
       <header className="reservation-card-header">
         <span className="reservation-card-icon"><PlugZap size={23} aria-hidden="true"/></span>
         <div><h2>{booking.station.name}</h2>
           <p className="ui-location-line"><MapPin size={15} aria-hidden="true"/>
             {booking.station.city || booking.station.address || 'See arrival details'}
           </p>
         </div>
         <StatusBadge status={booking.status}/>
       </header>
       <div className="reservation-card-time">
         <CalendarDays size={20} aria-hidden="true"/>
         <div><small>Reservation #{booking.id}</small><strong>{date(booking.start_time)}</strong></div>
         <span><Clock size={15} aria-hidden="true"/> {booking.duration_minutes} min</span>
       </div>
       <dl className="ui-booking-details reservation-card-specs">
         <div><Car aria-hidden="true"/><dt>Vehicle</dt><dd>{booking.vehicle.name}</dd></div>
         <div><PlugZap aria-hidden="true"/><dt>Connector</dt><dd>{booking.connector.connector_type} · {booking.connector.max_power_kw} kW</dd></div>
       </dl>
       <BookingTimeline status={booking.status}/>
       {['ACTIVE','IN_PROGRESS'].includes(booking.status) && !booking.testing_dataset_id &&
         <LiveSessionCard bookingId={booking.id} connectorId={booking.connector.id} stationName={booking.station.name} onSessionEnded={load}/>}
       {booking.testing_dataset_id && <TestingBookingActions booking={booking.id} status={booking.status} onChange={load}/>}
       <BookingPlatformActions booking={booking.id} status={booking.status}/>
       <footer className="reservation-card-actions">
         {booking.status === 'COMPLETED' && <Link className="btn btn-primary" href="/dashboard/sessions">View charging history</Link>}
         <Link className="btn btn-outline" href={`/messages?booking=${booking.id}`}>
           <MessageCircle size={17} aria-hidden="true"/> Message station
         </Link>
         {['CONFIRMED','REQUESTED'].includes(booking.status) &&
           <button type="button" className="btn btn-danger-quiet" onClick={() => { setCancelling(booking); setError(''); }}>
             Cancel reservation
           </button>}
       </footer>
     </article>)}</div>}
 <p className="ui-footnote">Reservation times are shown in your local time.</p><dialog ref={dialog} className="platform-dialog ui-confirm-dialog" aria-labelledby="cancel-booking-title" onCancel={e=>{if(busy)e.preventDefault();else setCancelling(null);}} onClick={e=>{if(e.target===e.currentTarget&&!busy)setCancelling(null);}}><div><button className="icon-button platform-dialog-close" aria-label="Close confirmation" disabled={busy} onClick={()=>setCancelling(null)}><X size={20}/></button><span className="ui-dialog-symbol"><CalendarDays size={26}/></span><h2 id="cancel-booking-title">Cancel this reservation?</h2><p>{cancelling?.station.name}</p>{cancelling&&<p>{date(cancelling.start_time)} · {cancelling.duration_minutes} minutes</p>}<p>This releases your reserved time. You can make another booking whenever you are ready.</p><div className="ui-dialog-actions"><button className="btn btn-outline" disabled={busy} autoFocus onClick={()=>setCancelling(null)}>Keep reservation</button><button className="btn btn-danger" disabled={busy} onClick={async()=>{if(!cancelling)return;setBusy(true);try{await bookingApi.cancel(cancelling.id);setCancelling(null);setNotice('Your reservation has been cancelled.');await load();}catch(e){setError(e instanceof ApiError?e.detail:'This booking could not be cancelled.');setCancelling(null);}finally{setBusy(false);}}}>{busy?'Cancelling…':'Cancel reservation'}</button></div></div></dialog></div>;
}
