'use client';
import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { Building2, Home, MapPin, Navigation, Search, ShieldCheck, SlidersHorizontal, X } from 'lucide-react';
import { LoadingState } from './Interface';
import { useAuth } from '@/lib/auth-context';
import { avatarSource } from '@/lib/navigation';
import type { ApiStation } from '@/lib/api';
import { distanceKm, drivingDestination, stationCoordinates, discoveryResults, type DiscoveryFilters, type DiscoverySort } from '@/lib/discovery';
import type { Coordinates, DrivingRoute } from '@/lib/directions';
import StationDetails from './StationDetails';
const StationMap=dynamic(()=>import('./StationMap'),{ssr:false,loading:()=><p role="status">Loading map…</p>});
function ChargerDirections({ station, onDirections }: { station: ApiStation; onDirections: (station: ApiStation) => void }) {
  if (drivingDestination(station)) {
    return <button type="button" className="btn btn-outline" onClick={() => onDirections(station)}>
      <Navigation size={16} aria-hidden="true"/> Get directions
    </button>;
  }
  return <small>{station.approximate_location
    ? 'The exact address is shared with booked drivers within 24 hours of the reservation.'
    : 'Directions unavailable because this charger has no valid map pin.'}</small>;
}

function getLocation(): Promise<Coordinates> {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) {
      reject(new Error('Location is unavailable in this browser.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve({ lat: coords.latitude, lng: coords.longitude }),
      () => reject(new Error('Allow location access to get directions, or search for chargers by city.')),
      { timeout: 10_000, maximumAge: 60_000 },
    );
  });
}
const defaults:DiscoveryFilters={query:'',city:'',kind:'',charging:'',connector:'',minPower:0,maxPrice:null,available:false,minRating:0,amenity:''};
export default function PublicDiscovery({ stations,loading,error,onBook,onRetry,initialQuery = '',initialStation, initialDirections }: {stations:ApiStation[];loading:boolean;error:string;onBook:(station:ApiStation)=>void;onRetry:()=>void;initialQuery?:string;initialStation?:number;initialDirections?:number}) {
  const { user } = useAuth();
  const locationAvatar = avatarSource(user?.profile_image_url);
  const locationInitials = user
    ? user.name?.trim().split(/\s+/).slice(0, 2).map(word => Array.from(word)[0] ?? '').join('').toUpperCase() || 'EV'
    : undefined;
  const [filters,setFilters]=useState({...defaults,query:initialQuery}),[mapVisible,setMap]=useState(true),[selected,setSelected]=useState<number|null>(null),[details,setDetails]=useState<ApiStation|null>(null),[location,setLocation]=useState<{lat:number;lng:number}|null>(null),[geoError,setGeoError]=useState(''),[locating,setLocating]=useState(false);
  const [sort, setSort] = useState<DiscoverySort>('nearest');
  const [showFilters, setShowFilters] = useState(false);
  const [mobileView, setMobileView] = useState<'map' | 'list'>('map');
  const effectiveMobileView = mapVisible ? mobileView : 'list';
  const filtersId = useId();
  const headingId = useId();
  const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{if(details){const previous=document.activeElement as HTMLElement|null;dialog.current?.showModal();return()=>{dialog.current?.close();previous?.focus();};}},[details]);
  const [directions, setDirections] = useState<{
    station: ApiStation; route?: DrivingRoute; error?: string;
  } | null>(null);
  const mapPanel = useRef<HTMLDivElement>(null);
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
    const station = stations.find(item => item.id === initialDirections);
    if (!station) return;
    openedInitialDirections.current = true;
    void showDirections(station);
  }, [initialDirections, stations, showDirections]);

  useEffect(() => {
    if (directions && mapVisible) mapPanel.current?.scrollIntoView({ block: 'nearest' });
  }, [directions, mapVisible]);
  const openedInitialStation = useRef(false);
  useEffect(() => {
    if (!initialStation || openedInitialStation.current) return;
    const station = stations.find(item => item.id === initialStation);
    if (station) {
      openedInitialStation.current = true;
      setDetails(station);
      setSelected(station.id);
    }
  }, [initialStation, stations]);
  const requestedLocation = useRef(false);
  useEffect(() => {
    if (!initialDirections && !requestedLocation.current) {
      requestedLocation.current = true;
      locate();
    }
  }, [initialDirections, locate]);
  const filtered = useMemo(() => discoveryResults(stations, filters, location, sort), [stations, filters, location, sort]);
  const mapStations = useMemo(() => filtered.flatMap(({ station }) => {
    const point = stationCoordinates(station);
    return point ? [{
      ...point,
      id: station.id,
      name: station.name,
      type: station.type,
      statusSource: station.status_source,
      connectors: station.connectors,
      available: (station.connectors || []).filter(connector => connector.status === 'AVAILABLE').length,
    }] : [];
  }), [filtered]);
  function change<K extends keyof DiscoveryFilters>(key:K,value:DiscoveryFilters[K]){setFilters(previous=>({...previous,[key]:value}));}
  const cityOptions=useMemo(()=>[...new Set(stations.map(s=>s.city||''))].filter(Boolean).sort(),[stations]);
  const amenityOptions=useMemo(()=>[...new Set(stations.flatMap(s=>s.amenities||[]))].filter(Boolean).sort(),[stations]);
  const detailCoordinates = details && stationCoordinates(details);
  const detailDistance = location && detailCoordinates ? distanceKm(location, detailCoordinates) : null;
  function openStation(id: number) {
    const station = stations.find(item => item.id === id);
    if (station) setDetails(station);
  }

  function selectMapStation(id: number) {
    clearDirections();
    setSelected(id);
    if (window.matchMedia('(max-width: 700px)').matches) openStation(id);
  }
  return <section className="container standalone-page platform-discovery"><div className="section-title"><div><div className="eyebrow">EXPLORE THE NETWORK</div><h1>Find your next charge.</h1><p>Verified partner listings and existing charging locations, together on one map.</p></div><button className="btn btn-outline" onClick={()=>setMap(!mapVisible)}>{mapVisible?'Hide':'Show'} map</button></div>
    <form className="partner-panel platform-filters" onSubmit={event => event.preventDefault()}>
      <div className="discovery-search-row">
        <label className="platform-search"><span>Search locations</span><span className="discovery-query">
          <Search size={18} aria-hidden="true"/>
          <input type="search" aria-label="Search charging locations" value={filters.query}
            onChange={event => change('query', event.target.value)} placeholder="Find an EV charger in Pakistan"/>
        </span></label>
        <button type="button" className="discovery-filter-toggle btn btn-outline" aria-label="Filters"
          aria-expanded={showFilters} aria-controls={filtersId} onClick={() => setShowFilters(!showFilters)}>
          <SlidersHorizontal size={18} aria-hidden="true"/>
        </button>
      </div>
      <div className="discovery-filter-fields" id={filtersId} data-open={showFilters}>
      <label>City<select value={filters.city} onChange={e=>change('city',e.target.value)}><option value="">All cities</option>{cityOptions.map(v=><option key={v}>{v}</option>)}</select></label><label>Location type<select value={filters.kind} onChange={e=>change('kind',e.target.value)}><option value="">All locations</option><option value="P2P">Private hosts</option><option value="B2P">Commercial stations</option></select></label>
      <details className="platform-filter-more"><summary><SlidersHorizontal size={17}/> More filters</summary><div className="platform-filter-grid"><label>Charging<select value={filters.charging} onChange={e=>change('charging',e.target.value)}><option value="">All types</option><option>AC</option><option>DC</option></select></label><label>Connector<select value={filters.connector} onChange={e=>change('connector',e.target.value)}><option value="">All connectors</option>{['Type 1','Type 2','CCS1','CCS2','CHAdeMO','GB/T','NACS'].map(v=><option key={v}>{v}</option>)}</select></label><label>Minimum power (kW)<input type="number" min={0} max={1000} value={filters.minPower} onChange={e=>change('minPower',Number(e.target.value))}/></label><label>Maximum PKR / kWh<input type="number" min={0} value={filters.maxPrice??''} onChange={e=>change('maxPrice',e.target.value===''?null:Number(e.target.value))}/></label><label>Minimum rating<select value={filters.minRating} onChange={e=>change('minRating',Number(e.target.value))}><option value={0}>Any rating</option><option value={4}>4 stars and up</option><option value={3}>3 stars and up</option></select></label><label>Amenity<select value={filters.amenity} onChange={e=>change('amenity',e.target.value)}><option value="">Any amenity</option>{amenityOptions.map(v=><option key={v}>{v}</option>)}</select></label><label className="workspace-check"><input type="checkbox" checked={filters.available} onChange={e=>change('available',e.target.checked)}/> Reported available</label></div></details>
      </div>
    </form>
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
      {!loading && !error && <span className="discovery-mobile-count" aria-live="polite">
        {filtered.length} {filtered.length === 1 ? 'location' : 'locations'}
      </span>}
      <button type="button" className="btn btn-outline discovery-location-button" disabled={locating}
        onClick={() => { clearDirections(); setSelected(null); setMobileView('map'); setMap(true); void locate(); }} aria-label="Use my location"><Navigation size={17} aria-hidden="true"/></button>
    </div>
    <div className="platform-discovery-toolbar"><span className="discovery-full-count">{filtered.length} matching locations{location && sort === 'nearest' && ' · Nearest first'} · Availability is manually reported or last known.</span><div className="inline-actions"><button className="link-button" onClick={()=>setFilters(defaults)}>Clear filters</button><button disabled={locating} className="btn btn-outline" onClick={() => locate()}><MapPin size={16}/>{locating?'Locating…':'Use my location'}</button></div></div>{geoError&&<p role="status">{geoError}</p>}
    {error&&<div className="partner-alert" role="alert">{error}<button className="btn btn-outline" onClick={onRetry}>Try again</button></div>}{loading?<LoadingState label="Loading charging locations"/>:error&&!stations.length?null:<div className={mapVisible?'platform-discovery-layout':'platform-discovery-layout no-map'} data-mobile-view={effectiveMobileView}><div className="platform-location-grid">{filtered.map(({station:s,distance,ports,price,power})=>{const available=ports.filter(c=>c.status==='AVAILABLE').length,Icon=s.type==='P2P'?Home:Building2;return <article className="partner-panel platform-location" key={s.id}><div className="platform-location-heading"><span className={s.type==='P2P'?'platform-location-icon host':'platform-location-icon'}><Icon size={24}/></span><span>{s.type==='P2P'?'Private host':'Commercial station'}</span>{s.verified_partner&&<span className="platform-verified"><ShieldCheck size={15}/> Verified partner</span>}</div>{s.photo_id ? <img className="platform-public-photo" src={`/api/stations/${s.id}/photo?photo=${s.photo_id}`} alt={`${s.name} charging location`} loading="lazy"/> : s.demo_image && <img className="platform-public-photo" src={s.demo_image} alt="EV charging station illustration" loading="lazy"/>}<h2>{s.name}</h2><p>{s.address||s.city||'Address unavailable'}</p><div className="platform-location-specs"><span>{power?`${power} kW`:'Power not listed'}</span><span>{[...new Set(ports.map(c=>c.connector_type))].join(' / ')||'Connectors not listed'}</span><span>{available} / {ports.length} matching ports reported available</span></div><p className="small-note">{s.review_count?`${Number(s.rating).toFixed(1)} / 5 · ${s.review_count} reviews`:'No reviews yet'}{distance!==null?` · ${s.approximate_location?'Approx. ':''}${distance.toFixed(1)} km`:''}</p><div className="platform-location-footer"><strong>{price!==null?`From PKR ${price.toLocaleString()} / kWh`:'Price not listed'}</strong><div className="inline-actions"><button className="btn btn-outline" onClick={()=>{setSelected(s.id);setDetails(s);}}>Details</button><button className="btn btn-primary" disabled={!available} onClick={()=>onBook(s)}>Book now</button></div></div><ChargerDirections station={s} onDirections={showDirections}/></article>;})}{!filtered.length&&<div className="partner-panel workspace-empty"><MapPin size={32}/><h2>No matching locations.</h2><p>Try a broader city, connector or price filter.</p></div>}</div>{mapVisible&&<div className={`partner-panel platform-map${directions ? ' platform-map-with-directions' : ''}`} ref={mapPanel}>
      {directions && <div className="platform-route-summary">
        <strong>Driving to {directions.station.name}</strong>
        <p role="status">{directions.error || (directions.route
          ? `${(directions.route.distanceMeters / 1000).toFixed(1)} km by road · About ${Math.max(1, Math.round(directions.route.durationSeconds / 60))} min`
          : 'Finding a driving route…')}</p>
        <div className="inline-actions">
          {directions.error && <button className="link-button" onClick={() => showDirections(directions.station)}>Retry</button>}
          <button className="link-button" onClick={clearDirections}>Clear directions</button>
        </div>
      </div>}
      <StationMap stations={mapStations} selected={selected} onSelect={selectMapStation} onDetails={openStation} userLocation={location} userLocationAvatar={locationAvatar} userLocationInitials={locationInitials} route={directions?.route}/>
    </div>}</div>}
    {details && <dialog ref={dialog} className="platform-dialog station-detail-dialog" aria-labelledby={headingId}
      onCancel={() => setDetails(null)} onClick={event => { if (event.target === event.currentTarget) setDetails(null); }}>
      <div>
        <button type="button" className="btn btn-outline platform-dialog-close" aria-label="Close location details"
          onClick={() => setDetails(null)}><X size={18} aria-hidden="true"/></button>
        <StationDetails station={details} headingId={headingId} distance={detailDistance}
          onBook={() => { onBook(details); setDetails(null); }} onDirections={() => showDirections(details)}/>
      </div>
    </dialog>}
  </section>;
}
