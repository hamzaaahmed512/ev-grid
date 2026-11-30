'use client';
import { createClient as createAuthClient } from '@/lib/supabase/client';
import {useQuery} from '@tanstack/react-query';
import {LoadingState} from './Interface';
import PortalFrame from './PortalFrame';
import PublicSiteHeader from './PublicSiteHeader';
import PublicDiscovery from './PublicDiscovery';
import MarketplaceHome, {lowestConnectorRate, MarketplaceInfo, Pricing} from './MarketplaceHome';
import { useSavedStations } from '@/lib/use-saved-stations';
import WorkspaceSwitcher from './WorkspaceSwitcher';
import { preferredWorkspace } from '../lib/workspace-preference';
import { workspaceRole } from '../lib/roles';
import { currentPartnerReturn } from '../lib/partner-return';
import {useCallback,useMemo,useState,useEffect,useRef, type FormEvent, type ReactNode} from 'react';
import dynamic from 'next/dynamic';
import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import GoogleSignIn from './GoogleSignIn';
import {ArrowRight,ArrowLeft,Zap,MapPin,Search,CalendarDays,Heart,LayoutDashboard,Settings,User,Menu,X,PlugZap,Clock,Wallet,BarChart3,Users,Building2,Plus,Check,Star,ShieldCheck,Leaf,Navigation,SlidersHorizontal,BatteryCharging,ChevronRight,Mail,Phone,Eye,EyeOff,LogOut,TrendingUp,Filter,Trash2,Edit3,CheckCircle,AlertCircle,Home,Info,HelpCircle,Map,Car,CalendarCheck,Power,Download,Send,Lock,ChevronDown,ExternalLink} from 'lucide-react';
import type {LucideIcon} from 'lucide-react';
import {nav,money,type Role,type Station,type Booking} from '../lib/data';
import {useAuth} from '../lib/auth-context';
import {ApiError, stationApi, bookingApi, type ApiStation} from '../lib/api';
import {ownerApi} from '../lib/api/owner';

/** Map an ApiStation (backend shape) to the frontend Station type used by UI components */
function mapApiStation(s: ApiStation): Station {
  return {
    id: s.id,
    name: s.name,
    city: s.city ?? '',
    address: s.address ?? '',
    type: s.type || 'B2P',
    power: Math.max(0,...(s.connectors||[]).map(c=>Number(c.max_power_kw)||0)),
    price: s.price_per_kwh ?? 0,
    connectors: [...new Set((s.connectors||[]).map(c=>c.connector_type))],
    available: (s.connectors||[]).filter(c=>c.status==='AVAILABLE').length,
    total: s.connectors?.length||0,
    rating: Number(s.rating)||0,
    lat: s.latitude ?? 0,
    lng: s.longitude ?? 0,
    amenities: s.amenities||[],
    host: '',
    hours: s.hours?.length?'See weekly schedule':'Hours not listed',
  };
}
const BookingModal=dynamic(()=>import('./BookingModal'),{ssr:false});
const VehiclesView=dynamic(()=>import('./VehiclesView'),{ssr:false});
const StationMap=dynamic(()=>import('./StationMap'),{ssr:false,loading:()=><div className="map-loading">Loading interactive map…</div>});
const icons:Record<string,LucideIcon>={home:LayoutDashboard,map:MapPin,calendar:CalendarDays,heart:Heart,user:User,settings:Settings,zap:Zap,plus:Plus,clock:Clock,wallet:Wallet,chart:BarChart3,building:Building2,users:Users,car:Car};
const Logo=({compact=false}:{compact?:boolean})=><div className="brand"><Image src="/ev-grid-logo.webp" alt="EV Grid logo" width={47} height={33} sizes="47px" loading={compact?'eager':'lazy'} className="brand-symbol"/><div className="brand-words"><strong>EV Grid</strong>{!compact&&<small>Charge. Share. Go.</small>}</div></div>;
const IconButton=({children,onClick,title}:{children:ReactNode;onClick:()=>void;title:string})=><button className="icon-button" onClick={onClick} title={title} aria-label={title}>{children}</button>;
const Badge=({children,tone='green'}:{children:ReactNode;tone?:'green'|'gray'|'amber'|'blue'|'red'})=><span className={'badge '+tone}>{children}</span>;
function SectionTitle({eyebrow,title,desc,action}:{eyebrow?:string;title:string;desc?:string;action?:ReactNode}){return <div className="section-title"><div>{eyebrow&&<div className="eyebrow">{eyebrow}</div>}<h2>{title}</h2>{desc&&<p>{desc}</p>}</div>{action}</div>}
function Stat({icon:Icon,label,value,detail}:{icon:LucideIcon;label:string;value:string;detail:string}){return <div className="stat card"><div className="stat-top"><span>{label}</span><div className="icon-tile"><Icon size={19}/></div></div><strong>{value}</strong><small>{detail}</small></div>}
function StationCard({station:s,onDetails,onBook,isFav,onFav,listedPrice=s.price}:{station:Station;listedPrice?:number|null;onDetails:()=>void;onBook:()=>void;isFav:boolean;onFav:()=>void}){return <article className="station-card card"><div className="station-visual"><div className="charger-graphic"><Zap size={32} strokeWidth={1.7}/></div></div><div className="station-content"><div className="station-title"><div><h3>{s.name}</h3><Badge tone="gray">{s.type==='P2P'?'Community host':'Commercial'}</Badge><p><MapPin size={16}/>{s.address}</p></div><IconButton title={isFav?'Remove favorite':'Add favorite'} onClick={onFav}><Heart size={18} fill={isFav?'#16a34a':'none'} color={isFav?'#16a34a':'currentColor'}/></IconButton></div><div className="station-tags"><Badge>{s.available} of {s.total} available</Badge><Badge tone="gray">{s.power} kW</Badge><Badge tone="gray">{s.connectors.join(' · ')}</Badge></div><div className="station-foot"><div><strong>{listedPrice == null ? 'Price not listed' : 'PKR '+listedPrice.toLocaleString('en-PK')}</strong>{listedPrice != null&&<small> / kWh</small>}{s.rating>0&&<span className="rating"><Star size={13} fill="currentColor"/>{s.rating}</span>}</div><div className="inline-actions"><button className="btn btn-light btn-sm" onClick={onDetails}>Details</button><button className="btn btn-primary btn-sm" onClick={onBook}>Book <ArrowRight size={14}/></button></div></div></div></article>}
function TextField({label,value,onChange,type='text',placeholder='',required=false}:{label:string;value:string;onChange:(x:string)=>void;type?:string;placeholder?:string;required?:boolean}){return <label className="form-field"><span>{label}</span><input required={required} type={type} autoComplete={type==='email'?'email':label==='Full name'?'name':undefined} value={value} placeholder={placeholder} onChange={e=>onChange(e.target.value)}/></label>}
export default function App({initialRole,initialAuth=false,initialSection='Home',discoveryQuery='',nearby=false,featuredStation}:{initialRole?:Role;initialAuth?:boolean;initialSection?:string;discoveryQuery?:string;nearby?:boolean;featuredStation?:number}={}){
 const router=useRouter();
 const auth=useAuth();
 const [mode,setMode]=useState<'public'|'auth'|'app'>(initialAuth?'auth':initialRole?'app':'public');const [publicPage,setPublicPage]=useState(initialSection);const [authPage,setAuthPage]=useState('Login');const [role,setRole]=useState<Role>(initialRole||'driver');const [page,setPage]=useState(initialRole==='admin'?'Overview':'Dashboard');const [mobile,setMobile]=useState(false);
 const [narrow,setNarrow]=useState(false);const publicMenuCollapsed=useRef(true);
 const [authError,setAuthError]=useState('');const [authNotice,setAuthNotice]=useState('');const [authSubmitting,setAuthSubmitting]=useState(false);
 const menuRef=useRef<HTMLElement>(null);
 const menuTrigger=useRef<HTMLButtonElement>(null);
 useEffect(()=>{const media=window.matchMedia(mode==='public'?'(width < 1280px)':'(width < 1024px)');const sync=()=>{const collapsed=mode==='public'?window.innerWidth<80*parseFloat(getComputedStyle(document.documentElement).fontSize):media.matches;publicMenuCollapsed.current=collapsed;if(mode==='app')setNarrow(collapsed);if(!collapsed)setMobile(false)};sync();media.addEventListener('change',sync);const observer=new ResizeObserver(sync);observer.observe(document.documentElement);return()=>{media.removeEventListener('change',sync);observer.disconnect()}},[mode]);
 useEffect(()=>{
  if(!mobile||(mode==='public'?!publicMenuCollapsed.current:!narrow))return;
  const trigger=menuTrigger.current;
  const panel=menuRef.current;
  const previousOverflow=document.body.style.overflow;
  document.body.style.overflow='hidden';
  const focusable=()=>Array.from(panel?.querySelectorAll<HTMLElement>('button:not(:disabled), a[href], select, input')||[]).filter(element=>element.getClientRects().length>0);
  focusable()[0]?.focus();
  const onKey=(event:KeyboardEvent)=>{
   if(event.key==='Escape'){event.preventDefault();setMobile(false)}
   if(event.key==='Tab'){
    const items=focusable();if(mode==='public'&&trigger)items.push(trigger);
    const first=items[0],last=items[items.length-1];
    if(event.shiftKey&&document.activeElement===first){event.preventDefault();last?.focus()}
    else if(!event.shiftKey&&document.activeElement===last){event.preventDefault();first?.focus()}
   }
  };
  document.addEventListener('keydown',onKey);
  return()=>{document.removeEventListener('keydown',onKey);document.body.style.overflow=previousOverflow;if(trigger?.isConnected)trigger.focus()};
 },[mobile,narrow,mode]);
 const stationQuery = useQuery<ApiStation[]>({
   queryKey: ['public-stations'],
   queryFn: () => stationApi.list(),
   staleTime: 30_000,
 });
 const catalog: ApiStation[] = stationQuery.data ?? [];
 const stationData = useMemo<Station[]>(() => stationQuery.data?.map(mapApiStation) ?? [], [stationQuery.data]);
 const stationsLoading = stationQuery.isPending || (!stationQuery.data && stationQuery.isFetching);
 const stationsError = stationQuery.error && !stationQuery.data && !stationsLoading
   ? (stationQuery.error instanceof ApiError && stationQuery.error.detail) || 'Failed to load stations.'
   : '';
 const retryCatalog = () => { void stationQuery.refetch(); };
 const [bookingStation,setBookingStation]=useState<ApiStation|null>(null);
 const [mapView,setMapView]=useState(true);const [bookingStatus,setBookingStatus]=useState('All');const [bookings,setBookings]=useState<Booking[]>([]);const [favs,setFavs]=useSavedStations(auth.user?String(auth.user.id):null);const [selected,setSelected]=useState<number|null>(null);const [query,setQuery]=useState('');const [city,setCity]=useState('All cities');const [connector,setConnector]=useState('All connectors');const [stationType,setStationType]=useState('All');const [availableOnly,setAvailableOnly]=useState(false);const [sort,setSort]=useState('Recommended');
 useEffect(()=>{let active=true;if(!auth.user){setBookings([]);return;}bookingApi.list().then(rows=>{if(active)setBookings(rows.map(b=>({id:'EG-'+b.id,stationId:b.station.id,date:new Intl.DateTimeFormat('en-CA',{timeZone:'Asia/Karachi',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date(b.start_time)),time:new Date(b.start_time).toLocaleTimeString('en-GB',{timeZone:'Asia/Karachi',hour:'2-digit',minute:'2-digit'}),duration:b.duration_minutes/60,status:b.status==='CANCELLED'?'Cancelled':b.status==='COMPLETED'?'Completed':'Upcoming',cost:0})));}).catch(()=>{if(active)notify('Reservation records could not be loaded. Open My Bookings to retry.');});return()=>{active=false;};},[auth.user?.id]);
 const [toast,setToast]=useState('');const [formName,setFormName]=useState('');const [formEmail,setFormEmail]=useState('');const [formPass,setFormPass]=useState('');const [showPass,setShowPass]=useState(false);const [authRole,setAuthRole]=useState<Role>('driver');
 const notify=(s:string)=>{setToast(s);};useEffect(()=>{if(!toast)return;const timer=setTimeout(()=>setToast(''),4200);return()=>clearTimeout(timer)},[toast]);
 // ── Auto-restore session on mount ────────────────────────────────────────
 // Auto-restore session: when Supabase hydrates a valid session after a page refresh,
 // transition directly into the app without requiring re-login.
 useEffect(()=>{
   if(auth.loading||auth.rolesLoading) return;
   if(mode==='auth'&&new URLSearchParams(window.location.search).get('recovery')==='1')return;
   if(auth.user&&!auth.roles.length&&!auth.rolesError&&mode==='auth'){router.push('/application-status');return;}
   if(!auth.roles.length)return;
   if(auth.user && (mode==='auth'||mode==='app'&&!initialRole)){
     const returnTo=currentPartnerReturn();if(returnTo){router.push(returnTo);return;}
     const preferred=preferredWorkspace(auth.user.id,auth.roles);if(!initialRole&&['/','/login'].includes(window.location.pathname)&&preferred&&!new URLSearchParams(window.location.search).has('section')){router.push(preferred);return;}
     // Restored session detected — enter the app automatically
     const userRole:Role=initialRole&&auth.roles.includes(workspaceRole(initialRole))?initialRole:'driver';
     setRole(userRole);
     setPage(userRole==='admin'?'Overview':'Dashboard');
     setMode('app');
     window.scrollTo(0,0);
   }
 },[auth.loading, auth.rolesLoading, auth.user, auth.roles]); // eslint-disable-line react-hooks/exhaustive-deps
 // ── Surface OAuth callback errors ────────────────────────────────────────
 // The /api/auth/callback route redirects back with ?auth_error=… when the
 // Supabase code exchange fails (expired code, blocked redirect, etc.).
 // Show the login screen with the reason instead of silently landing on Home.
 useEffect(()=>{
  if(typeof window==='undefined')return;
  const params=new URLSearchParams(window.location.search);
  // The callback route puts the detail in `auth_error`; Supabase itself may
  // pass `error_description` / `error` directly. Read all three so the real
  // reason is never replaced by a generic fallback.
  const raw=params.get('auth_error')||params.get('error_description')||params.get('error');
  if(raw){
   setMode('auth');setAuthPage('Login');setAuthNotice('');
   let msg=raw;try{msg=decodeURIComponent(raw)}catch{/* keep raw */}
   if(msg==='could_not_authenticate'){
    msg='Google sign-in failed: the login code was missing, expired, or already used. Close this page and start the sign-in again from the login screen.';
   }
   if(/unable to exchange external code/i.test(msg)){
    msg+=' — This specific error means Supabase could not swap the Google authorization code, which is almost always a stale Google Client Secret in Supabase → Authentication → Providers → Google. Re-paste the Client ID and Secret there, then retry.';
   }
   setAuthError(msg);
   window.history.replaceState({},'','/');
  }
 },[]);
 useEffect(()=>{
   const params=new URLSearchParams(window.location.search);
   const section=params.get('section');
   if(section&&['Home','Find Chargers','How It Works','Pricing','About','Contact'].includes(section)){setPublicPage(section);setMode('public');}
   if(initialRole==='driver'&&params.get('view')==='saved'){setPage('Favorites');setMode('app');}
   if(initialRole==='driver'&&params.get('view')==='explore'){setPage('Find Chargers');setMode('app');}
   if(params.get('signup')==='1'){setAuthPage('Sign Up');setMode('auth');}
   if(params.get('recovery')==='1'){setAuthPage('Forgot Password');setMode('auth');}
 },[]);
 const go=(p:string)=>{if(role==='driver'&&['Dashboard','Find Chargers','Favorites'].includes(p)){const target=p==='Dashboard'?'/dashboard/driver':p==='Favorites'?'/dashboard/driver?view=saved':'/dashboard/driver?view=explore';if(auth.user&&window.location.pathname+window.location.search!==target){router.push(target);return;}}if(p==='Profile'||p==='Settings'){router.push('/profile');return;}if(p==='My Bookings'){router.push('/dashboard/bookings');return;}if(!auth.user){startAuth('Login');return}if(role==='driver'&&['Add Charger','My Chargers','Stations','Chargers','Availability','Earnings','Analytics','Business Profile','Overview','Users','Reports','Bookings'].includes(p)){notify('An approved partner role is required.');return}setMode('app');setPage(p);setMobile(false);window.scrollTo({top:0,behavior:'smooth'})};
 const goPublic=(p:string)=>{const target=p==='Home'?'/':'/?section='+encodeURIComponent(p);if(window.location.pathname+window.location.search!==target){router.push(target);return;}setMode('public');setPublicPage(p);setMobile(false);window.scrollTo({top:0,behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'})};
 const startAuth=(p='Login')=>{const target=p==='Sign Up'?'/login?signup=1':'/login';if(window.location.pathname+window.location.search!==target){router.push(target);return;}setMobile(false);setAuthPage(p);setMode('auth');window.scrollTo(0,0)};
 /** Open a workspace directly (used for demo role buttons, not real auth) */
 const enterWorkspace=(r:Role=authRole)=>{if(!auth.user){startAuth('Login');return}if(auth.rolesLoading||!auth.roles.includes(workspaceRole(r))){notify('An approved partner role is required. Apply using Become a Collaborator.');return}if(r==='host'){router.push('/dashboard/host');return}if(r==='admin'){router.push('/admin/applications');return}if(r==='business'){router.push('/dashboard/station');return}setMobile(false);setRole(r);setPage('Dashboard');setMode('app');window.scrollTo(0,0)};
 /** Called after a successful real login/signup */
 const onAuthSuccess=(_r:Role=authRole)=>{setMobile(false);notify('Signed in. Opening your workspace…');};
 const chooseRole=(r:Role)=>enterWorkspace(r);
 const filtered=useMemo(()=>{let rows=stationData.filter(s=>(!query||[s.name,s.address,s.city].join(' ').toLowerCase().includes(query.toLowerCase()))&&(city==='All cities'||s.city===city)&&(connector==='All connectors'||s.connectors.includes(connector))&&(stationType==='All'||s.type===stationType)&&(!availableOnly||s.available>0));if(sort==='Lowest price')rows.sort((a,b)=>a.price-b.price);if(sort==='Fastest')rows.sort((a,b)=>b.power-a.power);if(sort==='Top rated')rows.sort((a,b)=>b.rating-a.rating);return rows},[stationData,query,city,connector,stationType,availableOnly,sort]);
 const current=stationData.find(s=>s.id===selected)||stationData[0];const toggleFav=(id:number)=>setFavs(ids=>ids.includes(id)?ids.filter(i=>i!==id):[...ids,id]);
 const reserve=async(s:{id:number})=>{if(!auth.user){startAuth('Login');return;}if(!auth.roles.includes('driver')){router.push(preferredWorkspace(auth.user.id,auth.roles)||'/application-status');return;}try{setBookingStation(await stationApi.get(s.id));}catch{notify('This location is unavailable. Refresh the listings and try again.');}};
 const ListCards=({rows=filtered}:{rows?:Station[]})=><div className={"station-grid "+(rows.length===3?"balanced-grid":"")}>{rows.map(s=><StationCard key={s.id} station={s} listedPrice={mode==='public'?lowestConnectorRate(catalog.find(item=>item.id===s.id)?.connectors):undefined} onDetails={()=>{if(mode==='public'){router.push('/?section=Find+Chargers&station='+s.id);return;}setSelected(s.id);go('Station Details')}} onBook={()=>reserve(s)} isFav={favs.includes(s.id)} onFav={()=>toggleFav(s.id)}/>)}{!rows.length&&<div className="empty-state card"><Search size={30}/><h3>No stations found</h3><p>Try another city, connector or search term.</p><button className="btn btn-light" onClick={()=>{setQuery('');setCity('All cities');setConnector('All connectors');setAvailableOnly(false);setStationType('All')}}>Clear filters</button></div>}</div>;
 const Dashboard=()=> <><SectionTitle eyebrow="DRIVER PORTAL" title={`Good to see you, ${auth.user?.name||'driver'}`} desc="Ready to power your next journey?" action={<button className="btn btn-primary" onClick={()=>go('Find Chargers')}>Explore stations <ArrowRight size={16}/></button>}/><div className="stats-grid"><Stat icon={MapPin} label="Discoverable stations" value={String(stationData.length)} detail="Database listings"/><Stat icon={CalendarDays} label="Upcoming bookings" value={String(bookings.filter(b=>b.status==='Upcoming').length)} detail="Your charging schedule"/><Stat icon={Heart} label="Saved stations" value={String(favs.length)} detail="Saved on this device"/><Stat icon={CalendarDays} label="Completed reservations" value={String(bookings.filter(b=>b.status==='Completed').length)} detail="Recorded reservation status"/></div><div className="feature-banner"><div><Badge>GET MOVING</Badge><h2>Every great journey starts with a full charge.</h2><p>Explore community and commercial charging spots in one place.</p><button className="btn btn-white" onClick={()=>go('Find Chargers')}>Find a charger <ArrowRight size={16}/></button></div><div className="banner-art"><BatteryCharging size={115} strokeWidth={1.1}/></div></div><SectionTitle title="Charging locations" desc="Locations from the current database" action={<button className="link-button" onClick={()=>go('Find Chargers')}>View all <ArrowRight size={15}/></button>}/>{stationsLoading?<LoadingState label="Loading charging locations" />:stationsError?<div className="ui-notice error" role="alert">{stationsError}<button className="btn btn-outline" onClick={retryCatalog}>Try again</button></div>:ListCards({rows:stationData.slice(0,3)})}</>;
 const Discover=()=> <PublicDiscovery stations={catalog} loading={stationsLoading} error={stationsError} onBook={reserve} onRetry={retryCatalog}/>;
 const Details=()=> <><button className="back-link" onClick={()=>go('Find Chargers')}><ArrowLeft size={16}/> All charging stations</button><div className="details-hero card"><div className="details-art"><Zap size={72}/><span>{current.type==='P2P'?'Hosted by a community member':'Commercial charging site'}</span></div><div className="details-copy"><Badge>{current.available} available plugs</Badge><h1>{current.name}</h1><p><MapPin size={16}/>{current.address}</p><div className="detail-pills"><Badge tone="gray">{current.power} kW maximum</Badge>{current.connectors.map(x=><Badge tone="gray" key={x}>{x}</Badge>)}<Badge tone="amber"><Star size={12} fill="currentColor"/> {current.rating} rating</Badge></div><div className="detail-price"><strong>{money(current.price)}</strong><span>per kWh</span></div><div className="inline-actions"><button className="btn btn-primary" onClick={()=>reserve(current)}>Reserve a slot <ArrowRight size={16}/></button><button className="btn btn-light" onClick={()=>toggleFav(current.id)}><Heart size={16} fill={favs.includes(current.id)?'#16a34a':'none'}/> {favs.includes(current.id)?'Saved':'Save station'}</button></div></div></div><div className="two-grid"><div className="card padded"><SectionTitle title="Station information"/><div className="info-row"><span>Operated by</span><strong>{current.host}</strong></div><div className="info-row"><span>Station type</span><strong>{current.type==='P2P'?'Community host':'Commercial business'}</strong></div><div className="info-row"><span>Operating hours</span><strong>{current.hours}</strong></div><div className="info-row"><span>Connectors</span><strong>{current.connectors.join(', ')}</strong></div><div className="info-row"><span>Amenities</span><strong>{current.amenities.join(', ')}</strong></div></div><div className="card padded"><SectionTitle title="Location & navigation"/><div className="mini-map"><StationMap stations={[current]} selected={current.id} onSelect={setSelected}/></div><a className="btn btn-light full" target="_blank" rel="noreferrer" href={`https://www.openstreetmap.org/?mlat=${current.lat}&mlon=${current.lng}#map=15/${current.lat}/${current.lng}`}>View on OpenStreetMap <ExternalLink size={15}/></a></div></div></>;
 const SimpleSection=()=>page==='Favorites'?<><SectionTitle title="Favorite stations" desc="Stations saved on this device for your account."/>{ListCards({rows:stationData.filter(s=>favs.includes(s.id))})}</>:<section className="card padded"><h2>Open your workspace</h2><p>Manage your records in the account’s authorized workspace.</p><a className="btn btn-primary" href={preferredWorkspace(auth.user?.id||'',auth.roles)||'/application-status'}>My portal</a></section>;
 const appContent=()=>{if(page==='Dashboard'||page==='Overview')return Dashboard();if(page==='Find Chargers')return Discover();if(page==='Station Details')return current?Details():<div className="empty-state"><h2>No location selected</h2><button className="btn btn-primary" onClick={()=>go('Find Chargers')}>Find a charger</button></div>;if(page==='My Vehicles'||page==='Vehicles')return <VehiclesView notify={notify} onNavigateToAuth={()=>startAuth('Login')}/>;return SimpleSection()};
 const publicView=()=> <><PublicSiteHeader active={publicPage} onAuth={startAuth}/>
 <main id="public-content" tabIndex={-1}>{publicPage==='Home'?<MarketplaceHome stations={catalog} loading={stationsLoading} error={stationsError} featured={
   stationsLoading?<LoadingState label="Loading featured locations"/>:stationsError?<div className="ui-notice error" role="alert">{stationsError}<button className="btn btn-outline" onClick={retryCatalog}>Try again</button></div>:stationData.length?ListCards({rows:stationData.slice(0,3)}):<p>No locations are currently listed.</p>
 }/>:publicPage==='Find Chargers'?<PublicDiscovery stations={catalog} loading={stationsLoading} error={stationsError} onBook={reserve} onRetry={retryCatalog} initialQuery={discoveryQuery} nearby={nearby} initialStation={featuredStation}/>:publicPage==='Pricing'?<><h1 className="sr-only">Charging pricing</h1><Pricing stations={catalog} loading={stationsLoading} error={stationsError}/></>:<MarketplaceInfo section={publicPage}/>}
 </main><footer className="site-footer ev-editorial-footer"><div className="container">
   <div className="ev-editorial-footer-grid">
     <div><Link href="/" aria-label="EV Grid home"><Logo compact/></Link><p>Charging for drivers, hosts and station operators across Pakistan.</p></div>
     <nav aria-label="Charging"><h2>Charging</h2><Link href="/?section=Find+Chargers">Find chargers</Link><Link href="/?section=How+It+Works">How it works</Link><Link href="/?section=Pricing">Pricing</Link></nav>
     <nav aria-label="Partners"><h2>Partners</h2><Link href="/collaborator/register?kind=host">Become a host</Link><Link href="/collaborator/register?kind=station">Register a station</Link><Link href="/become-a-partner">Collaborator applications</Link></nav>
     <nav aria-label="EV Grid"><h2>EV Grid</h2><Link href="/?section=About">About us</Link><Link href="/?section=Contact">Support</Link><Link href="/partner-policy">Partner policy</Link></nav>
   </div>
   <p className="ev-editorial-copyright">© {new Date().getFullYear()} EV Grid</p>
 </div></footer></>;
 const authView=()=>{const handleAuthSubmit=async(e:FormEvent)=>{e.preventDefault();setAuthError('');setAuthNotice('');setAuthSubmitting(true);let err:string|null=null;if(authPage==='Sign Up'){err=await auth.signup(formName,formEmail,formPass);if(err==='EMAIL_CONFIRMATION_REQUIRED'){setAuthNotice('Account created! Check your email inbox and click the confirmation link, then return here to log in.');setAuthSubmitting(false);return}if(!err)onAuthSuccess(authRole)}else{err=await auth.login(formEmail,formPass);if(!err)onAuthSuccess(authRole)}if(err)setAuthError(err);setAuthSubmitting(false)};return <div className="auth-layout"><div className="auth-art"><button className="logo-button light" onClick={()=>goPublic('Home')}><Logo/></button><div className="auth-messaging"><Badge tone="green">WELCOME TO EV GRID</Badge><h2>Powering a more connected future.</h2><p>Discover chargers, share your own station and manage your electric mobility from one beautifully simple workspace.</p><div className="auth-features"><div><CheckCircle size={18}/> P2P &amp; B2P charging</div><div><CheckCircle size={18}/> Map-based discovery</div><div><CheckCircle size={18}/> Easy reservation management</div></div></div><div className="auth-bottom"><Leaf size={18}/> Smarter charging. Greener journeys.</div></div><div className="auth-main"><div className="auth-mobile-logo"><Logo/></div><button className="back-link auth-back" onClick={()=>goPublic('Home')}><ArrowLeft size={16}/> Back to website</button><div className="auth-form cardless">{authPage==='Login'||authPage==='Sign Up'?<><div className="eyebrow">YOUR EV GRID ACCOUNT</div><h1>{authPage==='Login'?'Welcome back':'Join EV Grid today'}</h1><p>{authPage==='Login'?'Sign in to manage your charging experience.':'Create your account to start charging with EV Grid.'}</p><div className="auth-tabs"><button className={authPage==='Login'?'active':''} onClick={()=>{setAuthPage('Login');setAuthError('');setAuthNotice('')}}>Log in</button><button className={authPage==='Sign Up'?'active':''} onClick={()=>{setAuthPage('Sign Up');setAuthError('');setAuthNotice('')}}>Create account</button></div><GoogleSignIn disabled={authSubmitting}/><form onSubmit={handleAuthSubmit}>{authPage==='Sign Up'&&<><TextField label="Full name" value={formName} onChange={setFormName} placeholder="Your full name" required/></>}<TextField label="Email address" value={formEmail} onChange={setFormEmail} type="email" placeholder="you@example.com" required/><label className="form-field"><span>Password</span><div className="password-wrap"><input required type={showPass?'text':'password'} autoComplete={authPage==='Login'?'current-password':'new-password'} minLength={6} placeholder="Enter your password" value={formPass} onChange={e=>setFormPass(e.target.value)}/><button type="button" onClick={()=>setShowPass(v=>!v)} title="Toggle password visibility">{showPass?<EyeOff size={18}/>:<Eye size={18}/>}</button></div></label>{authPage==='Login'&&<button type="button" className="link-button forgot" onClick={()=>setAuthPage('Forgot Password')}>Forgot password?</button>}{(authError||auth.rolesError)&&<div role="alert" style={{color:'#dc2626',background:'#fef2f2',border:'1px solid #fecaca',borderRadius:8,padding:'10px 14px',fontSize:14,marginTop:8}}>{authError||auth.rolesError}</div>}{authNotice&&<div role="status" style={{color:'#16803c',background:'#f0fdf4',border:'1px solid #bbf7d0',borderRadius:8,padding:'10px 14px',fontSize:14,marginTop:8}}>{authNotice}</div>}<button type="submit" disabled={authSubmitting} className="btn btn-primary full">{authSubmitting?'Please wait…':authPage==='Login'?'Log in':'Create account'} {!authSubmitting&&<ArrowRight size={17}/>}</button></form></>:<><div className="eyebrow">ACCOUNT RECOVERY</div><h1>{authPage}</h1><p>{authPage==='Email Verification'?'Verify your email address to continue.':'Enter your email to recover your account.'}</p><form onSubmit={async e=>{e.preventDefault();setAuthSubmitting(true);setAuthError('');setAuthNotice('');try{const {error}=await createAuthClient().auth.resetPasswordForEmail(formEmail.trim(),{redirectTo:window.location.origin+'/api/auth/callback?next=/reset-password'});if(error)throw error;setAuthNotice('If an account uses this email, a secure password-reset link will arrive shortly.');}catch(e){setAuthError((e as Error).message||'The email could not be requested. Please try again.');}finally{setAuthSubmitting(false);}}}><TextField label="Email address" value={formEmail} onChange={setFormEmail} required type="email" placeholder="you@example.com"/>{authError&&<p className="ui-notice error" role="alert">{authError}</p>}{authNotice&&<p className="ui-notice success" role="status">{authNotice}</p>}<button disabled={authSubmitting} type="submit" className="btn btn-primary full">{authSubmitting?'Sending…':'Send reset link'} <ArrowRight size={16}/></button></form><button className="back-link" onClick={()=>setAuthPage('Login')}><ArrowLeft size={16}/> Back to login</button></>}</div></div></div>};
 const userInitials=auth.user?auth.user.name.split(' ').map(n=>n[0]).join('').toUpperCase().slice(0,2):'?';
 if(mode==='app'&&(auth.loading||auth.rolesLoading))return <PortalFrame role={workspaceRole(role)} title={page}><LoadingState label="Verifying your portal access…"/></PortalFrame>;
 if(mode==='app'&&(!auth.user||!auth.roles.includes(workspaceRole(role))))return <main className="container standalone-page"><h1>Workspace access required</h1><p>{auth.rolesError||'Please sign in with an approved account to continue.'}</p><button className="btn btn-primary" onClick={()=>auth.user?router.push(preferredWorkspace(auth.user.id,auth.roles)||'/application-status'):startAuth('Login')}>{auth.user?'Open my portal':'Log in'}</button><button className="btn btn-light" onClick={()=>goPublic('Home')}>Back to website</button></main>;
 return <>{mode==='public'?publicView():mode==='auth'?authView():<PortalFrame role={workspaceRole(role)} title={page} active={page} onNavigate={go}><div className="app-content">{page!=='Find Chargers'&&<h1 className="sr-only">{page}</h1>}{stationsLoading&&<div style={{textAlign:'center',padding:40,color:'var(--muted)'}}><Zap size={28} style={{display:'inline-block',marginBottom:8}}/><p>Loading stations…</p></div>}{stationsError&&!stationsLoading&&<div role="alert" style={{color:'#dc2626',background:'#fef2f2',border:'1px solid #fecaca',borderRadius:8,padding:'12px 16px',margin:'0 0 16px',display:'flex',gap:8,alignItems:'center'}}><AlertCircle size={18}/>{stationsError}</div>}{!stationsLoading&&appContent()}</div></PortalFrame>}{bookingStation&&<BookingModal station={bookingStation} isOpen={true} onClose={()=>setBookingStation(null)} onSuccess={()=>router.push('/dashboard/bookings')}/>} {toast&&<div role="status" className="toast"><Info size={19}/>{toast}<button onClick={()=>setToast('')} aria-label="Dismiss"><X size={17}/></button></div>}</>;
}






