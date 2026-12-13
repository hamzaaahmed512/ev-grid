'use client';

import Image from 'next/image';
import { ArrowRight, Heart, Info, MapPin, Navigation, PlugZap, Search, Star, X, Zap } from 'lucide-react';
import { useEffect, useId, useMemo, useRef, useState, type SetStateAction } from 'react';
import type { ApiStation } from '@/lib/api';
import { connectorKey, reportedAvailability } from '@/lib/discovery';
import StationDetails from './StationDetails';
import { LoadingState } from './Interface';
import styles from './SavedLocations.module.css';

type Sort = 'recent' | 'available' | 'price' | 'power' | 'name';

type Props = {
  stations: ApiStation[];
  loading: boolean;
  error: string;
  onRetry: () => void;
  saved: number[];
  setSaved: (value: SetStateAction<number[]>) => void;
  onBook: (station: ApiStation) => void;
  onFind: () => void;
};

const price = new Intl.NumberFormat('en-PK', { maximumFractionDigits: 2 });
const ONLINE = ['AVAILABLE', 'OCCUPIED', 'CHARGING'];

function summary(station: ApiStation) {
  const ports = station.connectors ?? [];
  const prices = ports.map(port => Number(port.price_per_kwh)).filter(value => Number.isFinite(value) && value >= 0);
  const fallback = Number(station.price_per_kwh);
  const free = ports.filter(port => port.status === 'AVAILABLE').length;
  const types = new Map<string, string>();
  for (const port of ports) {
    const key = connectorKey(port.connector_type || '');
    if (key && !types.has(key)) types.set(key, port.connector_type.trim());
  }
  return {
    ports,
    free,
    status: reportedAvailability(ports.map(port => port.status)),
    power: ports.reduce((max, port) => Math.max(max, Number(port.max_power_kw) || 0), 0),
    price: prices.length ? Math.min(...prices) : Number.isFinite(fallback) && station.price_per_kwh != null ? fallback : null,
    connectors: [...types.values()],
    rating: Number(station.review_count ?? 0) > 0 ? Number(station.avg_rating ?? station.rating ?? 0) : null,
  };
}

function directionsUrl(station: ApiStation) {
  if (station.latitude != null && station.longitude != null && !station.approximate_location) {
    return `https://www.google.com/maps/dir/?api=1&destination=${station.latitude},${station.longitude}`;
  }
  const place = [station.name, station.address, station.city].filter(Boolean).join(', ');
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place)}`;
}

function photoOf(station: ApiStation) {
  return station.photo_id
    ? `/api/stations/${station.id}/photo?photo=${encodeURIComponent(station.photo_id)}`
    : station.demo_image || null;
}

export default function SavedLocations({ stations, loading, error, onRetry, saved, setSaved, onBook, onFind }: Props) {
  const [search, setSearch] = useState('');
  const [city, setCity] = useState('');
  const [sort, setSort] = useState<Sort>('recent');
  const [details, setDetails] = useState<ApiStation | null>(null);
  const [removed, setRemoved] = useState<{ id: number; index: number; name: string } | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const headingId = useId();

  useEffect(() => { if (details) dialog.current?.showModal(); }, [details]);
  // The undo prompt disappears on its own after a few seconds.
  useEffect(() => {
    if (!removed) return;
    const timer = setTimeout(() => setRemoved(null), 6000);
    return () => clearTimeout(timer);
  }, [removed]);

  const byId = useMemo(() => new Map(stations.map(station => [station.id, station])), [stations]);
  // Newest first: ids are appended when a location is saved.
  const savedStations = useMemo(() => [...saved].reverse().flatMap(id => byId.get(id) ?? []), [saved, byId]);
  const missing = stations.length ? saved.filter(id => !byId.has(id)) : [];
  const cities = useMemo(() => [...new Set(savedStations.map(s => s.city?.trim()).filter(Boolean) as string[])].sort(), [savedStations]);

  const rows = useMemo(() => {
    const term = search.trim().toLowerCase();
    const list = savedStations
      .filter(s => (!city || s.city?.trim() === city)
        && (!term || `${s.name} ${s.address ?? ''} ${s.city ?? ''}`.toLowerCase().includes(term)))
      .map(station => ({ station, info: summary(station) }));
    if (sort === 'available') list.sort((a, b) => b.info.free - a.info.free);
    if (sort === 'price') list.sort((a, b) => (a.info.price ?? Infinity) - (b.info.price ?? Infinity));
    if (sort === 'power') list.sort((a, b) => b.info.power - a.info.power);
    if (sort === 'name') list.sort((a, b) => a.station.name.localeCompare(b.station.name));
    return list;
  }, [savedStations, search, city, sort]);

  const stats = useMemo(() => {
    const infos = savedStations.map(summary);
    return {
      available: infos.filter(info => info.free > 0).length,
      fast: infos.filter(info => info.power >= 50).length,
      cities: cities.length,
    };
  }, [savedStations, cities]);

  function remove(station: ApiStation) {
    const index = saved.indexOf(station.id);
    setSaved(ids => ids.filter(id => id !== station.id));
    setRemoved({ id: station.id, index, name: station.name });
  }

  function undo() {
    if (!removed) return;
    setSaved(ids => {
      if (ids.includes(removed.id)) return ids;
      const next = [...ids];
      next.splice(Math.max(0, Math.min(removed.index, next.length)), 0, removed.id);
      return next;
    });
    setRemoved(null);
  }

  function closeDetails() {
    dialog.current?.close();
    setDetails(null);
  }

  const header = <header className={styles.header}>
    <div>
      <h1>Saved locations</h1>
      <p>{savedStations.length
        ? `${savedStations.length} ${savedStations.length === 1 ? 'place' : 'places'} saved on this device`
        : 'Your favourite chargers, one tap away.'}</p>
    </div>
    {savedStations.length > 0 && <button type="button" className={styles.primary} onClick={onFind}>
      <Search size={17} aria-hidden="true" />Find more chargers
    </button>}
  </header>;

  if (loading && saved.length) return <div className={styles.page}>{header}<LoadingState label="Loading your saved locations…" /></div>;

  return <div className={styles.page}>
    {header}

    {error && <div className="ui-notice error" role="alert">{error}
      <button type="button" className="btn btn-outline" onClick={onRetry}>Try again</button></div>}

    {!savedStations.length && !error ? <section className={styles.empty}>
      <span className={styles.emptyIcon}><Heart size={30} aria-hidden="true" /></span>
      <h2>No saved locations yet</h2>
      <p>Tap the heart on any charger to keep it here — handy for home, work and the stops on your regular routes.</p>
      <ol className={styles.steps}>
        <li><span>1</span>Find a charger on the map or list</li>
        <li><span>2</span>Tap <Heart size={14} aria-label="the heart" /> on its card</li>
        <li><span>3</span>Book it from here next time</li>
      </ol>
      <button type="button" className={styles.primary} onClick={onFind}>Find chargers <ArrowRight size={17} aria-hidden="true" /></button>
    </section> : savedStations.length > 0 && <>
      <ul className={styles.stats} aria-label="Saved locations summary">
        <li><span className={styles.statIcon}><PlugZap size={18} aria-hidden="true" /></span><strong>{stats.available}</strong><small>Free right now</small></li>
        <li><span className={styles.statIcon}><Zap size={18} aria-hidden="true" /></span><strong>{stats.fast}</strong><small>Fast chargers (50 kW+)</small></li>
        <li><span className={styles.statIcon}><MapPin size={18} aria-hidden="true" /></span><strong>{stats.cities}</strong><small>{stats.cities === 1 ? 'City' : 'Cities'}</small></li>
      </ul>

      <div className={styles.toolbar}>
        <label className={styles.search}>
          <Search size={17} aria-hidden="true" />
          <span className="sr-only">Search saved locations</span>
          <input type="search" placeholder="Search by name or area" value={search} onChange={e => setSearch(e.target.value)} />
          {search && <button type="button" onClick={() => setSearch('')} aria-label="Clear search"><X size={14} /></button>}
        </label>
        {cities.length > 1 && <div className={styles.chips} role="group" aria-label="Filter by city">
          {['', ...cities].map(name => <button key={name || 'all'} type="button" aria-pressed={city === name} onClick={() => setCity(name)}>
            {name || 'All cities'}
          </button>)}
        </div>}
        <label className={styles.sort}>
          <span>Sort</span>
          <select value={sort} onChange={e => setSort(e.target.value as Sort)}>
            <option value="recent">Recently saved</option>
            <option value="available">Most available</option>
            <option value="price">Lowest price</option>
            <option value="power">Highest power</option>
            <option value="name">Name (A–Z)</option>
          </select>
        </label>
      </div>

      {rows.length ? <ul className={styles.grid}>
        {rows.map(({ station, info }) => <SavedCard key={station.id} station={station} info={info}
          onDetails={() => setDetails(station)} onBook={() => onBook(station)} onRemove={() => remove(station)} />)}
      </ul> : <p className={styles.noMatch}>No saved locations match. <button type="button" onClick={() => { setSearch(''); setCity(''); }}>Clear filters</button></p>}

      <p className={styles.footnote}><Info size={14} aria-hidden="true" />Saved locations are kept on this device. Availability is reported by operators and can change before you arrive.</p>
    </>}

    {missing.length > 0 && !loading && <p className={styles.missing}>
      {missing.length === 1 ? 'One saved location is' : `${missing.length} saved locations are`} no longer listed.
      <button type="button" onClick={() => setSaved(ids => ids.filter(id => byId.has(id)))}>Remove {missing.length === 1 ? 'it' : 'them'}</button>
    </p>}

    {removed && <div className={styles.toast} role="status">
      <span>Removed <strong>{removed.name}</strong></span>
      <button type="button" onClick={undo}>Undo</button>
    </div>}

    {details && <dialog ref={dialog} className={styles.dialog} aria-labelledby={headingId}
      onClose={() => setDetails(null)} onClick={event => { if (event.target === event.currentTarget) closeDetails(); }}>
      <div className={styles.dialogBody}>
        <button type="button" className={styles.dialogClose} aria-label="Close location details" autoFocus onClick={closeDetails}>
          <X size={20} aria-hidden="true" />
        </button>
        <StationDetails station={details} headingId={headingId}
          saved={saved.includes(details.id)}
          onSave={() => saved.includes(details.id) ? remove(details) : setSaved(ids => [...ids, details.id])}
          onBook={() => { closeDetails(); onBook(details); }}
          onDirections={() => window.open(directionsUrl(details), '_blank', 'noopener')} />
      </div>
    </dialog>}
  </div>;
}

function SavedCard({ station, info, onDetails, onBook, onRemove }: {
  station: ApiStation; info: ReturnType<typeof summary>; onDetails: () => void; onBook: () => void; onRemove: () => void;
}) {
  const photo = photoOf(station);
  const [failed, setFailed] = useState(false);
  const kind = station.type === 'B2P' ? 'Commercial' : station.type === 'P2P' ? 'Private host' : '';
  // Addresses often already end with the city; don't repeat it.
  const address = station.address?.trim(), cityName = station.city?.trim();
  const place = address && cityName && !address.toLowerCase().includes(cityName.toLowerCase()) ? `${address}, ${cityName}` : address || cityName;
  const tone = info.status === 'Available' ? 'available' : info.status === 'Busy' ? 'busy' : info.status === 'Offline' ? 'offline' : 'unknown';
  const online = info.ports.filter(port => ONLINE.includes(port.status)).length;

  return <li className={styles.card}>
    <div className={styles.media}>
      {photo && !failed
        ? <Image src={photo} alt="" fill sizes="(max-width: 700px) 100vw, 360px" className={styles.photo} onError={() => setFailed(true)} />
        : <div className={styles.placeholder} aria-hidden="true"><Zap size={34} strokeWidth={1.6} /></div>}
      {kind && <span className={styles.kind}>{kind}</span>}
      <button type="button" className={styles.heart} onClick={onRemove} aria-label={`Remove ${station.name} from saved locations`} title="Remove from saved">
        <Heart size={18} aria-hidden="true" />
      </button>
    </div>

    <div className={styles.body}>
      <div className={styles.titleRow}>
        <h2><button type="button" onClick={onDetails}>{station.name}</button></h2>
        {info.rating != null && <span className={styles.rating}><Star size={14} aria-hidden="true" />{info.rating.toFixed(1)}<span className="sr-only"> out of 5</span></span>}
      </div>
      {place && <p className={styles.place}><MapPin size={14} aria-hidden="true" />{place}</p>}

      <p className={styles.status} data-tone={tone}>
        <i aria-hidden="true" />
        {info.status === 'Available' ? `Available · ${info.free} of ${info.ports.length} free`
          : info.status === 'Busy' ? `Busy · ${online} in use` : info.status}
      </p>

      <dl className={styles.specs}>
        <div><dt>Max power</dt><dd>{info.power ? `${price.format(info.power)} kW` : '—'}</dd></div>
        <div><dt>From</dt><dd>{info.price != null ? <>PKR {price.format(info.price)}<small>/kWh</small></> : '—'}</dd></div>
      </dl>

      {info.connectors.length > 0 && <ul className={styles.connectors} aria-label="Connectors">
        {info.connectors.slice(0, 3).map(type => <li key={type}>{type}</li>)}
        {info.connectors.length > 3 && <li>+{info.connectors.length - 3}</li>}
      </ul>}

      <div className={styles.actions}>
        <button type="button" className={styles.book} onClick={onBook}>Book now</button>
        <a className={styles.iconAction} href={directionsUrl(station)} target="_blank" rel="noreferrer" aria-label={`Directions to ${station.name}`} title="Directions">
          <Navigation size={17} aria-hidden="true" />
        </a>
        <button type="button" className={styles.details} onClick={onDetails}>Details</button>
      </div>
    </div>
  </li>;
}
