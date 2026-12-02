'use client';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { Building2, Home, MapPin, Navigation, ShieldCheck, SlidersHorizontal, X } from 'lucide-react';
import { LoadingState } from './Interface';
import type { ApiStation } from '@/lib/api';
import { chargerDirectionsUrl, filterLocations, rankLocationsByDistance, type DiscoveryFilters } from '@/lib/discovery';
const StationReviews=dynamic(()=>import('./StationReviews'),{ssr:false});
const StationMap=dynamic(()=>import('./StationMap'),{ssr:false,loading:()=><p role="status">Loading map…</p>});
function ChargerDirections({ station }: { station: ApiStation }) {
  const href = chargerDirectionsUrl(station);
  if (href) {
    return <a className="btn btn-outline" href={href} target="_blank" rel="noopener noreferrer">
      <Navigation size={16} aria-hidden="true"/> Get directions
    </a>;
  }
  return <small>{station.approximate_location
    ? 'Exact directions are shared with booked drivers within 24 hours of the reservation.'
    : 'Directions unavailable because this charger has no valid map pin.'}</small>;
}
const defaults:DiscoveryFilters={query:'',city:'',kind:'',charging:'',connector:'',minPower:0,maxPrice:null,available:false,minRating:0,amenity:''};
export default function PublicDiscovery({ stations,loading,error,onBook,onRetry,initialQuery = '',initialStation }: {stations:ApiStation[];loading:boolean;error:string;onBook:(station:ApiStation)=>void;onRetry:()=>void;initialQuery?:string;initialStation?:number}) {
  const [filters,setFilters]=useState({...defaults,query:initialQuery}),[mapVisible,setMap]=useState(true),[selected,setSelected]=useState<number|null>(null),[details,setDetails]=useState<ApiStation|null>(null),[location,setLocation]=useState<{lat:number;lng:number}|null>(null),[geoError,setGeoError]=useState(''),[locating,setLocating]=useState(false);
  const dialog=useRef<HTMLDialogElement>(null);
  useEffect(()=>{if(details){const previous=document.activeElement as HTMLElement|null;dialog.current?.showModal();return()=>{dialog.current?.close();previous?.focus();};}},[details]);
  const locate = useCallback(() => {
    setGeoError('');
    if (!navigator.geolocation) {
      setGeoError('Location is not supported. You can still search by city.');
      return;
    }
    setLocating(true);
    navigator.geolocation.getCurrentPosition(position => {
      setLocation({lat:position.coords.latitude,lng:position.coords.longitude});
      setLocating(false);
    }, () => {
      setGeoError('Location was unavailable. You can still search by city.');
      setLocating(false);
    }, {timeout:10000,maximumAge:60000});
  }, []);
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
    if (!requestedLocation.current) {
      requestedLocation.current = true;
      locate();
    }
  }, [locate]);
  const filtered = useMemo(() => rankLocationsByDistance(filterLocations(stations, filters), location), [stations, filters, location]);
  const mapStations=useMemo(()=>filtered.map(({station})=>station).filter(s=>s.latitude!=null&&s.longitude!=null).map(s=>({id:s.id,name:s.name,lat:Number(s.latitude),lng:Number(s.longitude),type:s.type,statusSource:s.status_source,connectors:s.connectors,available:(s.connectors||[]).filter(c=>c.status==='AVAILABLE').length})),[filtered]);
  function change<K extends keyof DiscoveryFilters>(key:K,value:DiscoveryFilters[K]){setFilters(previous=>({...previous,[key]:value}));}
  const cityOptions=useMemo(()=>[...new Set(stations.map(s=>s.city||''))].filter(Boolean).sort(),[stations]);
  const amenityOptions=useMemo(()=>[...new Set(stations.flatMap(s=>s.amenities||[]))].filter(Boolean).sort(),[stations]);
  return <section className="container standalone-page platform-discovery"><div className="section-title"><div><div className="eyebrow">EXPLORE THE NETWORK</div><h1>Find your next charge.</h1><p>Verified partner listings and existing charging locations, together on one map.</p></div><button className="btn btn-outline" onClick={()=>setMap(!mapVisible)}>{mapVisible?'Hide':'Show'} map</button></div>
    <form className="partner-panel platform-filters" onSubmit={e=>e.preventDefault()}><label className="platform-search">Search locations<input value={filters.query} onChange={e=>change('query',e.target.value)} placeholder="Station, city or area"/></label><label>City<select value={filters.city} onChange={e=>change('city',e.target.value)}><option value="">All cities</option>{cityOptions.map(v=><option key={v}>{v}</option>)}</select></label><label>Location type<select value={filters.kind} onChange={e=>change('kind',e.target.value)}><option value="">All locations</option><option value="P2P">Private hosts</option><option value="B2P">Commercial stations</option></select></label>
      <details className="platform-filter-more"><summary><SlidersHorizontal size={17}/> More filters</summary><div className="platform-filter-grid"><label>Charging<select value={filters.charging} onChange={e=>change('charging',e.target.value)}><option value="">All types</option><option>AC</option><option>DC</option></select></label><label>Connector<select value={filters.connector} onChange={e=>change('connector',e.target.value)}><option value="">All connectors</option>{['Type 1','Type 2','CCS1','CCS2','CHAdeMO','GB/T','NACS'].map(v=><option key={v}>{v}</option>)}</select></label><label>Minimum power (kW)<input type="number" min={0} max={1000} value={filters.minPower} onChange={e=>change('minPower',Number(e.target.value))}/></label><label>Maximum PKR / kWh<input type="number" min={0} value={filters.maxPrice??''} onChange={e=>change('maxPrice',e.target.value===''?null:Number(e.target.value))}/></label><label>Minimum rating<select value={filters.minRating} onChange={e=>change('minRating',Number(e.target.value))}><option value={0}>Any rating</option><option value={4}>4 stars and up</option><option value={3}>3 stars and up</option></select></label><label>Amenity<select value={filters.amenity} onChange={e=>change('amenity',e.target.value)}><option value="">Any amenity</option>{amenityOptions.map(v=><option key={v}>{v}</option>)}</select></label><label className="workspace-check"><input type="checkbox" checked={filters.available} onChange={e=>change('available',e.target.checked)}/> Reported available</label></div></details>
    </form><div className="platform-discovery-toolbar"><span>{filtered.length} matching locations{location && ' · Nearest first'} · Availability is manually reported or last known.</span><div className="inline-actions"><button className="link-button" onClick={()=>setFilters(defaults)}>Clear filters</button><button disabled={locating} className="btn btn-outline" onClick={() => locate()}><MapPin size={16}/>{locating?'Locating…':'Use my location'}</button></div></div>{geoError&&<p role="status">{geoError}</p>}
    {error&&<div className="partner-alert" role="alert">{error}<button className="btn btn-outline" onClick={onRetry}>Try again</button></div>}{loading?<LoadingState label="Loading charging locations"/>:error&&!stations.length?null:<div className={mapVisible?'platform-discovery-layout':'platform-discovery-layout no-map'}><div className="platform-location-grid">{filtered.map(({station:s,distance})=>{const ports=s.connectors||[],prices=ports.map(c=>c.price_per_kwh).filter(v=>v!=null).map(Number),power=Math.max(0,...ports.map(c=>Number(c.max_power_kw)||0)),available=ports.filter(c=>c.status==='AVAILABLE').length,Icon=s.type==='P2P'?Home:Building2;return <article className="partner-panel platform-location" key={s.id}><div className="platform-location-heading"><span className={s.type==='P2P'?'platform-location-icon host':'platform-location-icon'}><Icon size={24}/></span><span>{s.type==='P2P'?'Private host':'Commercial station'}</span>{s.verified_partner&&<span className="platform-verified"><ShieldCheck size={15}/> Verified partner</span>}</div>{s.photo_id ? <img className="platform-public-photo" src={`/api/stations/${s.id}/photo?photo=${s.photo_id}`} alt={`${s.name} charging location`} loading="lazy"/> : s.demo_image && <img className="platform-public-photo" src={s.demo_image} alt="EV charging station illustration" loading="lazy"/>}<h2>{s.name}</h2><p>{s.address||s.city||'Address unavailable'}</p><div className="platform-location-specs"><span>{power?`${power} kW`:'Power not listed'}</span><span>{[...new Set(ports.map(c=>c.connector_type))].join(' / ')||'Connectors not listed'}</span><span>{available} / {ports.length} reported available</span></div><p className="small-note">{s.review_count?`${Number(s.rating).toFixed(1)} / 5 · ${s.review_count} reviews`:'No reviews yet'}{distance!==null?` · ${s.approximate_location?'Approx. ':''}${distance.toFixed(1)} km`:''}</p><div className="platform-location-footer"><strong>{prices.length?`From PKR ${Math.min(...prices).toLocaleString()} / kWh`:'Price not listed'}</strong><div className="inline-actions"><button className="btn btn-outline" onClick={()=>{setSelected(s.id);setDetails(s);}}>Details</button><button className="btn btn-primary" disabled={!available} onClick={()=>onBook(s)}>Book now</button></div></div><ChargerDirections station={s}/></article>;})}{!filtered.length&&<div className="partner-panel workspace-empty"><MapPin size={32}/><h2>No matching locations.</h2><p>Try a broader city, connector or price filter.</p></div>}</div>{mapVisible&&<div className="partner-panel platform-map"><StationMap stations={mapStations} selected={selected} onSelect={setSelected}/></div>}</div>}
    {details&&<dialog ref={dialog} className="platform-dialog" onCancel={()=>setDetails(null)} onClick={e=>{if(e.target===e.currentTarget)setDetails(null);}}><div><button className="btn btn-outline platform-dialog-close" aria-label="Close location details" onClick={()=>setDetails(null)}><X size={18}/></button><h2>{details.name}</h2>
      {!!details.photo_ids?.length && <section aria-label="Location photos" className="platform-photo-gallery">
        {details.photo_ids.map((photo, index) => <img
          key={photo}
          className="platform-public-photo"
          src={`/api/stations/${details.id}/photo?photo=${photo}`}
          alt={`${details.name} charging location, photo ${index + 1}`}
          loading="lazy"
        />)}
      </section>}
      <p>{details.address}</p><p>{details.approximate_location?'Private residential address is protected.':'Commercial charging location.'}</p><p>Amenities: {details.amenities?.join(', ')||'Not listed'}</p>{details.hours?.length?<div><h3>Weekly hours · Pakistan time</h3>{details.hours.map((slot,index)=><p key={index}>{['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'][slot.day]} · {slot.start}–{slot.end}</p>)}</div>:<p>Hours are not listed. Reservation times are checked against the owner’s saved calendar.</p>}<button className="btn btn-primary" onClick={()=>{onBook(details);setDetails(null);}}>Book this location</button><ChargerDirections station={details}/><StationReviews station={details.id}/></div></dialog>}
  </section>;
}
