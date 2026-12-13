'use client';

import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';

import dynamic from 'next/dynamic';
import a11y from './PublicDiscovery.module.css';

import { useQuery } from '@tanstack/react-query';

import { MapPin, Navigation, Search, SlidersHorizontal, X } from 'lucide-react';

import { ChargingStationCard, ChargingStationCardSkeleton } from './ChargingStationCard';

import { useAuth } from '@/lib/auth-context';

import { avatarSource } from '@/lib/navigation';

import { vehicleApi, type ApiStation } from '@/lib/api';

import { recommendationsApi, type RankingPreset } from '@/lib/api/recommendations';

import { distanceKm, drivingDestination, stationCoordinates, discoveryResults, type DiscoveryFilters, type DiscoverySort } from '@/lib/discovery';

import type { Coordinates, DrivingRoute } from '@/lib/directions';

import StationDetails from './StationDetails';

import { trackConversion } from '@/lib/conversion-events';

const StationMap=dynamic(()=>import('./StationMap'),{ssr:false,loading:()=><p className="platform-map-placeholder" role="status">Loading map…</p>});



const PRESET_CHIPS: { key: RankingPreset; label: string }[] = [

{ key: 'balanced', label: 'Balanced' },

{ key: 'fastest', label: 'Fastest' },

{ key: 'cheapest', label: 'Cheapest' },

{ key: 'availability_first', label: 'Most available' },

];

const FALLBACK_ORIGIN = { lat: 31.517, lng: 74.349 };



function getLocation(): Promise<Coordinates> {

return new Promise((resolve, reject) => {

if (!navigator.geolocation) {

reject(new Error('Location is unavailable in this browser.'));

return;

}

navigator.geolocation.getCurrentPosition(

({ coords }) => {

trackConversion('location_allowed');

resolve({ lat: coords.latitude, lng: coords.longitude });

},

() => reject(new Error('Allow location access to get directions, or search for chargers by city.')),

{ timeout: 10_000, maximumAge: 60_000 },

);

});

}

const defaults:DiscoveryFilters={query:'',city:'',kind:'',charging:'',connector:'',minPower:0,maxPrice:null,available:false,minRating:0,amenity:''};

export default function PublicDiscovery({ stations,loading,error,onBook,onRetry,initialQuery = '',initialStation, initialDirections, useLocation = false, savedStations, onSave }: {stations:ApiStation[];loading:boolean;error:string;onBook:(station:ApiStation)=>void;onRetry:()=>void;initialQuery?:string;initialStation?:number;initialDirections?:number;useLocation?:boolean;savedStations:number[];onSave:(id:number)=>void}) {

const { user, roles, rolesLoading } = useAuth();

const { data: vehicleConnector } = useQuery({

queryKey: ['discovery-vehicle-connector', user?.id],

enabled: !!user && !rolesLoading && roles.includes('driver'),

staleTime: 30_000,

retry: false,

queryFn: async () => {

const vehicles = await vehicleApi.list();

const vehicle = vehicles.find(item => item.is_primary) ?? (vehicles.length === 1 ? vehicles[0] : undefined);

return vehicle?.connector_type ?? null;

},

});

const locationAvatar = avatarSource(user?.profile_image_url);

const locationInitials = user

? user.name?.trim().split(/\s+/).slice(0, 2).map(word => Array.from(word)[0] ?? '').join('').toUpperCase() || 'EV'

: undefined;

const [filters,setFilters]=useState({...defaults,query:initialQuery}),[mapVisible,setMap]=useState(true),[selected,setSelected]=useState<number|null>(null),[details,setDetails]=useState<ApiStation|null>(null),[location,setLocation]=useState<{lat:number;lng:number}|null>(null),[geoError,setGeoError]=useState(''),[locating,setLocating]=useState(false);

const [ratingOverrides, setRatingOverrides] = useState<

Record<number, { avg_rating: number | null; review_count: number }>

>({});

const [sort, setSort] = useState<DiscoverySort>('nearest');

const [preset, setPreset] = useState<RankingPreset>('balanced');

const [rankingRequested, setRankingRequested] = useState(false);

const [mlOrder, setMlOrder] = useState<number[] | null>(null);

const [mlLoading, setMlLoading] = useState(false);

const [showFilters, setShowFilters] = useState(false);

const [watching, setWatching] = useState<number | null>(null);

const [watchNotice, setWatchNotice] = useState('');

const handleReviewStatsChange = useCallback(

(stationId: number, stats: { avg_rating: number | null; review_count: number }) => {

const nextCount = Number(stats.review_count) || 0;

setRatingOverrides(prev => ({

...prev,

[stationId]: {

avg_rating: stats.avg_rating,

review_count: nextCount,

},

}));

setDetails(prev =>

prev && prev.id === stationId

? {

...prev,

avg_rating: stats.avg_rating,

rating: stats.avg_rating ?? prev.rating,

review_count: nextCount,

}

: prev

);

},

[]

);

const syncedStations = useMemo(

() =>

stations.map(station => {

const override = ratingOverrides[station.id];

if (!override) return station;

return {

...station,

avg_rating: override.avg_rating,

rating: override.avg_rating ?? station.rating,

review_count: override.review_count,

};

}),

[stations, ratingOverrides]

);

const watchedStation = syncedStations.find(station => station.id === watching);

const watchReady = watchedStation?.connectors?.some(port => port.status === 'AVAILABLE') ?? false;



useEffect(() => {

if (!watching || watchReady) return;

const refresh = () => {

if (!document.hidden) onRetry();

};

const timer = window.setInterval(refresh, 30_000);

document.addEventListener('visibilitychange', refresh);

return () => {

window.clearInterval(timer);

document.removeEventListener('visibilitychange', refresh);

};

}, [watching, watchReady, onRetry]);



function toggleWatch(station: ApiStation) {

if (watching === station.id) {

setWatching(null);

setWatchNotice('Availability alert stopped.');

return;

}

setWatching(station.id);

setWatchNotice(`Watching ${station.name} for availability. Keep this page open to see the alert.`);

}

const [mobileView, setMobileView] = useState<'map' | 'list'>(useLocation ? 'map' : 'list');

const [mapRequested, setMapRequested] = useState(false);

const effectiveMobileView = mapVisible ? mobileView : 'list';

const filtersId = useId();

const headingId = useId();
const powerErrorId = useId();
const priceErrorId = useId();
const powerInvalid = filters.minPower < 0 || filters.minPower > 1000;
const priceInvalid = filters.maxPrice !== null && filters.maxPrice < 0;

const dialog=useRef<HTMLDialogElement>(null);

const viewedStation = useRef<number | null>(null);

useEffect(() => {

const id = details?.id ?? null;

if (id && id !== viewedStation.current) trackConversion('station_viewed');

viewedStation.current = id;

}, [details]);

useEffect(()=>{if(details){const previous=document.activeElement as HTMLElement|null;dialog.current?.showModal();return()=>{dialog.current?.close();previous?.focus();};}},[details]);

const [directions, setDirections] = useState<{

station: ApiStation; route?: DrivingRoute; error?: string;

} | null>(null);

const mapPanel = useRef<HTMLDivElement>(null);

useEffect(() => {

const panel = mapPanel.current;

if (!panel || mapRequested) return;

if (!('IntersectionObserver' in window)) { setMapRequested(true); return; }

const observer = new IntersectionObserver(([entry]) => {

if (entry.isIntersecting) {

setMapRequested(true);

observer.disconnect();

}

}, { rootMargin: '120px' });

observer.observe(panel);

return () => observer.disconnect();

}, [error, loading, mapRequested, mapVisible, stations.length]);

const routeRequest = useRef<AbortController | null>(null);

const openedInitialDirections = useRef(false);

useEffect(() => () => {

routeRequest.current?.abort();

openedInitialDirections.current = false;

}, []);

const locate = useCallback(async () => {

setGeoError('');

setLocating(true);

try {

setLocation(await getLocation());

} catch (error) {

setLocation(null);

setGeoError(error instanceof Error ? error.message : 'Location is unavailable.');

} finally {

setLocating(false);

}

}, []);

function clearDirections() {

routeRequest.current?.abort();

setDirections(null);

}



const showDirections = useCallback(async (station: ApiStation) => {

const destination = drivingDestination(station);

if (!destination) return;

routeRequest.current?.abort();

const controller = new AbortController();

routeRequest.current = controller;

setDetails(null);

setSelected(station.id);

setMap(true);

setMobileView('map');

setDirections({ station });

try {

const origin = location ?? await getLocation();

if (controller.signal.aborted) return;

setLocation(origin);

const response = await fetch('/api/directions', {

method: 'POST',

headers: { 'Content-Type': 'application/json' },

body: JSON.stringify({ origin, destination }),

signal: controller.signal,

});

const result = await response.json();

if (!response.ok) throw new Error(result.error || 'Driving directions are unavailable.');

if (!controller.signal.aborted) setDirections({ station, route: result });

} catch (error) {

if (!controller.signal.aborted) {

setDirections({ station, error: error instanceof Error ? error.message : 'Driving directions are unavailable.' });

}

}

}, [location]);



useEffect(() => {

if (!initialDirections || openedInitialDirections.current) return;

const station = syncedStations.find(item => item.id === initialDirections);

if (!station) return;

openedInitialDirections.current = true;

void showDirections(station);

}, [initialDirections, syncedStations, showDirections]);



useEffect(() => {

if (directions && mapVisible) mapPanel.current?.scrollIntoView({ block: 'nearest' });

}, [directions, mapVisible]);

const openedInitialStation = useRef(false);

useEffect(() => {

if (!initialStation || openedInitialStation.current) return;

const station = syncedStations.find(item => item.id === initialStation);

if (station) {

openedInitialStation.current = true;

setDetails(station);

setSelected(station.id);

}

}, [initialStation, syncedStations]);

const requestedLocation = useRef(false);

useEffect(() => {

if (useLocation && !initialDirections && !requestedLocation.current) {

requestedLocation.current = true;

locate();

}

}, [useLocation, initialDirections, locate]);

useEffect(() => {

if (!rankingRequested) return;

const controller = new AbortController();

const origin = location ?? FALLBACK_ORIGIN;

setMlLoading(true);

recommendationsApi

.stations({

lat: origin.lat,

lon: origin.lng,

preset,

limit: 50,

signal: controller.signal,

})

.then((res) => {

if (controller.signal.aborted) return;

setMlOrder(res.recommendations.map(item => item.id));

})

.catch(() => {

if (!controller.signal.aborted) {

setMlOrder(null);

}

})

.finally(() => {

if (!controller.signal.aborted) setMlLoading(false);

});

return () => controller.abort();

}, [location, preset, rankingRequested]);

const filtered = useMemo(() => {

const base = discoveryResults(syncedStations, { ...filters, minPower: powerInvalid ? 0 : filters.minPower, maxPrice: priceInvalid ? null : filters.maxPrice }, location, sort);

if (!mlOrder || sort !== 'nearest') return base;

const rankIndex = new Map(mlOrder.map((id, idx) => [id, idx]));

return [...base].sort((a, b) => {

const ia = rankIndex.get(a.station.id);

const ib = rankIndex.get(b.station.id);

if (ia != null && ib != null) return ia - ib;

if (ia != null) return -1;

if (ib != null) return 1;

return 0;

});

}, [syncedStations, filters, location, sort, mlOrder, powerInvalid, priceInvalid]);

const mapStations = useMemo(() => filtered.flatMap(({ station }) => {

const point = stationCoordinates(station);

return point ? [{

...point,

id: station.id,

name: station.name,

type: station.type,

photo: station.photo_id

? `/api/stations/${station.id}/photo?photo=${encodeURIComponent(station.photo_id)}`

: station.demo_image,

price: station.price_per_kwh,

statusSource: station.status_source,

connectors: station.connectors,

available: (station.connectors || []).filter(connector => connector.status === 'AVAILABLE').length,

}] : [];

}), [filtered]);

function change<K extends keyof DiscoveryFilters>(key:K,value:DiscoveryFilters[K]){setFilters(previous=>({...previous,[key]:value}));}

const cityOptions=useMemo(()=>[...new Set(syncedStations.map(s=>s.city||''))].filter(Boolean).sort(),[syncedStations]);

const amenityOptions=useMemo(()=>[...new Set(syncedStations.flatMap(s=>s.amenities||[]))].filter(Boolean).sort(),[syncedStations]);

const detailCoordinates = details && stationCoordinates(details);

const detailDistance = location && detailCoordinates ? distanceKm(location, detailCoordinates) : null;

function openStation(id: number) {

const station = syncedStations.find(item => item.id === id);

if (station) setDetails(station);

}

function selectMapStation(id: number) {

clearDirections();

setSelected(id);

setMobileView('list');

document.getElementById(`charger-${id}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });

}

return <section className={`container standalone-page platform-discovery ${a11y.scope}`}><div className="section-title"><div><div className="eyebrow">EXPLORE THE NETWORK</div><h1>Find your next charge.</h1><p>Verified partner listings and existing charging locations, together on one map.</p></div><button className="btn btn-outline" onClick={()=>setMap(!mapVisible)}>{mapVisible?'Hide':'Show'} map</button></div>

<form role="search" aria-label="Find chargers" className="partner-panel platform-filters" onSubmit={event => {

event.preventDefault();

trackConversion('search_started');

}}>

<div className="discovery-search-row">

<label className="platform-search"><span>Search locations</span><span className="discovery-query">

<Search size={18} aria-hidden="true"/>

<input type="search" maxLength={160} value={filters.query}

onChange={event => change('query', event.target.value)} placeholder="Find an EV charger in Pakistan"/>

</span></label>

<button type="button" className="discovery-filter-toggle btn btn-outline" aria-label="Filters"

aria-expanded={showFilters} aria-controls={filtersId} onClick={() => setShowFilters(!showFilters)}>

<SlidersHorizontal size={18} aria-hidden="true"/>

</button>

</div>

<div className="discovery-filter-fields" id={filtersId} data-open={showFilters}>

<label>Location type<select value={filters.kind} onChange={e=>change('kind',e.target.value)}><option value="">All locations</option><option value="P2P">Private hosts</option><option value="B2P">Commercial stations</option></select></label>

<details className="platform-filter-more"><summary><SlidersHorizontal size={17}/> More filters</summary><div className="platform-filter-grid"><label>Charging<select value={filters.charging} onChange={e=>change('charging',e.target.value)}><option value="">All types</option><option>AC</option><option>DC</option></select></label><label>Minimum power (kW)<input type="number" min={0} max={1000} step="any" value={filters.minPower} aria-invalid={powerInvalid || undefined} aria-describedby={powerInvalid ? powerErrorId : undefined} onChange={e=>change('minPower',Number(e.target.value))}/>{powerInvalid && <span id={powerErrorId} role="alert" className={a11y.fieldError}>Enter a power from 0 to 1,000 kW.</span>}</label><label>Maximum PKR / kWh<input type="number" min={0} step="any" value={filters.maxPrice??''} aria-invalid={priceInvalid || undefined} aria-describedby={priceInvalid ? priceErrorId : undefined} onChange={e=>change('maxPrice',e.target.value===''?null:Number(e.target.value))}/>{priceInvalid && <span id={priceErrorId} role="alert" className={a11y.fieldError}>Enter a price of 0 PKR or more.</span>}</label><label>Minimum rating<select value={filters.minRating} onChange={e=>change('minRating',Number(e.target.value))}><option value={0}>Any rating</option><option value={4}>4 stars and up</option><option value={3}>3 stars and up</option></select></label><label>Amenity<select value={filters.amenity} onChange={e=>change('amenity',e.target.value)}><option value="">Any amenity</option>{amenityOptions.map(v=><option key={v}>{v}</option>)}</select></label></div></details>

</div>

</form>

<div className="discovery-quick-filters" aria-label="Quick filters">
<label>City<select value={filters.city} onChange={e=>change('city',e.target.value)}><option value="">All cities</option>{cityOptions.map(v=><option key={v}>{v}</option>)}</select></label>
<label>Connector<select value={filters.connector} onChange={e=>change('connector',e.target.value)}><option value="">All connectors</option>{['Type 1','Type 2','CCS1','CCS2','CHAdeMO','GB/T','NACS'].map(v=><option key={v}>{v}</option>)}</select></label>
<button type="button" className="btn btn-outline" aria-pressed={filters.available} onClick={()=>change('available',!filters.available)}>Available now</button>
<button type="button" className="btn btn-outline" disabled={locating} onClick={()=>void locate()}><Navigation size={16} aria-hidden="true"/>{locating?'Locating…':'Use my location'}</button>
</div>

<div className="discovery-active-filters" aria-label="Active filters">
{filters.city&&<button type="button" onClick={()=>change('city','')}>City: {filters.city} <X size={14} aria-hidden="true"/></button>}
{filters.connector&&<button type="button" onClick={()=>change('connector','')}>Connector: {filters.connector} <X size={14} aria-hidden="true"/></button>}
{filters.available&&<button type="button" onClick={()=>change('available',false)}>Available now <X size={14} aria-hidden="true"/></button>}
{filters.query&&<button type="button" onClick={()=>change('query','')}>Search: {filters.query} <X size={14} aria-hidden="true"/></button>}
{(filters.city||filters.connector||filters.available||filters.query||filters.kind||filters.charging||filters.minPower||filters.maxPrice!==null||filters.minRating||filters.amenity)&&<button type="button" className="discovery-clear-filters" onClick={()=>setFilters(defaults)}>Clear filters</button>}
</div>

<div className="discovery-mobile-toolbar discovery-sort-toolbar">

<div className="discovery-mobile-view" role="group" aria-label="Discovery view">

<button type="button" aria-pressed={effectiveMobileView === 'map'} onClick={() => {setMobileView('map');setMap(true);}}>Map</button>

<button type="button" aria-pressed={effectiveMobileView === 'list'} onClick={() => setMobileView('list')}>List</button>

</div>

<label className="discovery-sort">

<span>Sort by</span>

<select value={sort} onChange={event => setSort(event.target.value as DiscoverySort)}>

<option value="nearest">{location ? 'Nearest first' : 'Default order'}</option>

<option value="price">Lowest tariff</option>

<option value="power">Highest power</option>

<option value="rating">Top rated</option>

</select>

</label>

<span className="discovery-mobile-count" aria-live="polite">

{loading ? 'Loading locations…' : error ? 'Locations unavailable' : `${filtered.length} ${filtered.length === 1 ? 'location' : 'locations'}`}

</span>

<button type="button" className="btn btn-outline discovery-location-button" disabled={locating}

onClick={() => { clearDirections(); setSelected(null); setMobileView('map'); setMap(true); void locate(); }} aria-label="Use my location"><Navigation size={17} aria-hidden="true"/></button>

</div>

<div className="platform-discovery-toolbar"><span className="discovery-full-count" aria-live="polite">{filtered.length} matching locations{mlOrder && sort === 'nearest' ? ' · Smart ranked' : location && sort === 'nearest' ? ' · Nearest first' : ''} · Availability is manually reported or last known.</span><div className="inline-actions"><button className="link-button" onClick={()=>setFilters(defaults)}>Clear filters</button><button disabled={locating} className="btn btn-outline" onClick={() => locate()}><MapPin size={16}/>{locating?'Locating…':'Use my location'}</button></div></div>

<div className="discovery-ranking" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'center', gap: 8, marginBottom: 12 }} role="group" aria-label="Smart ranking presets">

{PRESET_CHIPS.map((chip) => {

const active = preset === chip.key && sort === 'nearest';

return (

<button

key={chip.key}

type="button"

aria-pressed={active}

onClick={() => { setRankingRequested(true); setPreset(chip.key); setSort('nearest'); }}

className={active ? 'btn btn-primary' : 'btn btn-outline'}

style={{ padding: '6px 12px', fontSize: 13, borderRadius: 999 }}

>

{chip.label}

</button>

);

})}

{mlLoading && <span role="status" style={{ fontSize: 12, color: 'var(--muted)' }}>Ranking chargers…</span>}

</div>

{(watchNotice || watchReady) && <p className="partner-alert" role="status">

{watchReady ? `${watchedStation?.name} has a reported available charger.` : watchNotice}

</p>}

{geoError && <div className="partner-alert">

<p role="alert">{geoError} Choose a city to keep browsing.</p>

<div className="inline-actions" aria-label="Search by city" role="group">

{[...new Set(['Lahore', 'Islamabad', 'Karachi', ...cityOptions])].slice(0, 6).map(city =>

<button key={city} type="button" className="btn btn-outline" onClick={() => {

const match = cityOptions.find(option => option.toLowerCase() === city.toLowerCase());

setFilters(previous => ({ ...previous, query: match ? '' : city, city: match ?? '' }));

setMobileView('list');

setGeoError('');

}}>{city}</button>

)}

</div>

</div>}

{error&&<div className="partner-alert" role="alert">{error}<button className="btn btn-outline" onClick={onRetry}>Try again</button></div>}{error&&!stations.length?null:<div className={mapVisible?'platform-discovery-layout':'platform-discovery-layout no-map'} data-mobile-view={effectiveMobileView}><div className="platform-location-grid" role="region" aria-label="Charging location results">{loading ? <div aria-busy="true" role="status"><span className="sr-only">Loading charging locations</span><ChargingStationCardSkeleton /></div> : filtered.map((result, idx) => <div id={`charger-${result.station.id}`} key={result.station.id} className={selected===result.station.id?'discovery-selected-result':''}><ChargingStationCard result={result}

firstResult={idx === 0}

bestMatch={Boolean(mlOrder?.includes(result.station.id) && sort === 'nearest' && idx === 0)}

vehicleConnector={vehicleConnector ?? undefined}

onDetails={() => { setSelected(result.station.id); setDetails(result.station); }}

onBook={() => onBook(result.station)} onDirections={drivingDestination(result.station) ? () => showDirections(result.station) : undefined}

saved={savedStations.includes(result.station.id)} onSave={() => onSave(result.station.id)}

watching={watching === result.station.id} onWatch={() => toggleWatch(result.station)}/></div>)}

{!loading && !filtered.length && <div className="partner-panel workspace-empty"><MapPin size={32}/><h2>No matching locations.</h2><p>Try a broader city, connector or price filter.</p><button type="button" className="btn btn-outline" onClick={() => setFilters(defaults)}>Clear filters</button></div>}</div>{mapVisible&&<div className={`partner-panel platform-map${directions ? ' platform-map-with-directions' : ''}`} ref={mapPanel}>

{directions && <div className="platform-route-summary">

<strong>Driving to {directions.station.name}</strong>

<p role={directions.error ? 'alert' : 'status'}>{directions.error || (directions.route

? `${(directions.route.distanceMeters / 1000).toFixed(1)} km by road · About ${Math.max(1, Math.round(directions.route.durationSeconds / 60))} min`

: 'Finding a driving route…')}</p>

<div className="inline-actions">

{directions.error && <button className="link-button" onClick={() => showDirections(directions.station)}>Retry</button>}

<button className="link-button" onClick={clearDirections}>Clear directions</button>

</div>

</div>}

{mapRequested ? <StationMap stations={mapStations} selected={selected} onSelect={selectMapStation} onDetails={openStation}

onDismiss={() => setSelected(null)} userLocation={location} userLocationAvatar={locationAvatar} userLocationInitials={locationInitials} route={directions?.route}/>

: <p className="platform-map-placeholder" role="status">Loading map…</p>}

</div>}</div>}

{details && <dialog ref={dialog} className="platform-dialog station-detail-dialog" aria-labelledby={headingId}

onCancel={() => setDetails(null)} onClick={event => { if (event.target === event.currentTarget) setDetails(null); }}>

<div>

<button type="button" className="btn btn-outline platform-dialog-close" aria-label="Close location details" autoFocus

onClick={() => setDetails(null)}><X size={18} aria-hidden="true"/></button>

<StationDetails station={details} headingId={headingId} distance={detailDistance}

onBook={() => { onBook(details); setDetails(null); }} onDirections={() => showDirections(details)}

onReviewStatsChange={handleReviewStatsChange}/>

</div>

</dialog>}

</section>;

}
