'use client';

import { useCallback, useEffect, useId, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import { useQuery } from '@tanstack/react-query';
import { Info, List, LocateFixed, Map as MapIcon, MapPin, Search, SlidersHorizontal, X } from 'lucide-react';
import styles from './PublicDiscovery.module.css';
import { ChargingStationCard, ChargingStationCardSkeleton } from './ChargingStationCard';
import { useAuth } from '@/lib/auth-context';
import { avatarSource } from '@/lib/navigation';
import { vehicleApi, type ApiStation } from '@/lib/api';
import { recommendationsApi, type RankingPreset } from '@/lib/api/recommendations';
import { distanceKm, drivingDestination, stationCoordinates, discoveryResults, type DiscoveryFilters, type DiscoverySort } from '@/lib/discovery';
import type { Coordinates, DrivingRoute } from '@/lib/directions';
import StationDetails from './StationDetails';
import { trackConversion } from '@/lib/conversion-events';

const StationMap = dynamic(() => import('./StationMap'), {
  ssr: false,
  loading: () => <p className={styles.mapPlaceholder} role="status">Loading map…</p>,
});

const PRESETS: { key: RankingPreset; label: string }[] = [
  { key: 'balanced', label: 'Best overall' },
  { key: 'fastest', label: 'Fastest charging' },
  { key: 'cheapest', label: 'Cheapest' },
  { key: 'availability_first', label: 'Most available' },
];
const CONNECTORS = ['Type 1', 'Type 2', 'CCS1', 'CCS2', 'CHAdeMO', 'GB/T', 'NACS'];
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

const defaults: DiscoveryFilters = { query: '', city: '', kind: '', charging: '', connector: '', minPower: 0, maxPrice: null, available: false, minRating: 0, amenity: '' };

type Props = {
  stations: ApiStation[];
  loading: boolean;
  error: string;
  onBook: (station: ApiStation) => void;
  onRetry: () => void;
  initialQuery?: string;
  initialStation?: number;
  initialDirections?: number;
  useLocation?: boolean;
  savedStations: number[];
  onSave: (id: number) => void;
};

export default function PublicDiscovery({ stations, loading, error, onBook, onRetry, initialQuery = '', initialStation, initialDirections, useLocation = false, savedStations, onSave }: Props) {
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

  const [filters, setFilters] = useState({ ...defaults, query: initialQuery });
  const [mapVisible, setMap] = useState(true);
  const [selected, setSelected] = useState<number | null>(null);
  const [details, setDetails] = useState<ApiStation | null>(null);
  const [location, setLocation] = useState<{ lat: number; lng: number } | null>(null);
  const [geoError, setGeoError] = useState('');
  const [locating, setLocating] = useState(false);
  const [ratingOverrides, setRatingOverrides] = useState<Record<number, { avg_rating: number | null; review_count: number }>>({});
  const [sort, setSort] = useState<DiscoverySort>('nearest');
  const [preset, setPreset] = useState<RankingPreset>('balanced');
  const [rankingRequested, setRankingRequested] = useState(false);
  const [mlOrder, setMlOrder] = useState<number[] | null>(null);
  const [mlLoading, setMlLoading] = useState(false);
  const [showFilters, setShowFilters] = useState(false);
  const [watching, setWatching] = useState<number | null>(null);
  const [watchNotice, setWatchNotice] = useState('');

  const handleReviewStatsChange = useCallback((stationId: number, stats: { avg_rating: number | null; review_count: number }) => {
    const nextCount = Number(stats.review_count) || 0;
    setRatingOverrides(prev => ({ ...prev, [stationId]: { avg_rating: stats.avg_rating, review_count: nextCount } }));
    setDetails(prev => prev && prev.id === stationId
      ? { ...prev, avg_rating: stats.avg_rating, rating: stats.avg_rating ?? prev.rating, review_count: nextCount }
      : prev);
  }, []);

  const syncedStations = useMemo(() => stations.map(station => {
    const override = ratingOverrides[station.id];
    if (!override) return station;
    return { ...station, avg_rating: override.avg_rating, rating: override.avg_rating ?? station.rating, review_count: override.review_count };
  }), [stations, ratingOverrides]);

  const watchedStation = syncedStations.find(station => station.id === watching);
  const watchReady = watchedStation?.connectors?.some(port => port.status === 'AVAILABLE') ?? false;

  useEffect(() => {
    if (!watching || watchReady) return;
    const refresh = () => { if (!document.hidden) onRetry(); };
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
  const dialog = useRef<HTMLDialogElement>(null);
  const viewedStation = useRef<number | null>(null);

  useEffect(() => {
    const id = details?.id ?? null;
    if (id && id !== viewedStation.current) trackConversion('station_viewed');
    viewedStation.current = id;
  }, [details]);

  useEffect(() => {
    if (!details) return;
    const previous = document.activeElement as HTMLElement | null;
    dialog.current?.showModal();
    return () => {
      dialog.current?.close();
      previous?.focus();
    };
  }, [details]);

  const [directions, setDirections] = useState<{ station: ApiStation; route?: DrivingRoute; error?: string } | null>(null);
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
  }, [error, loading, mapRequested, mapVisible, mobileView, stations.length]);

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
      void locate();
    }
  }, [useLocation, initialDirections, locate]);

  useEffect(() => {
    if (!rankingRequested) return;
    const controller = new AbortController();
    const origin = location ?? FALLBACK_ORIGIN;
    setMlLoading(true);
    recommendationsApi
      .stations({ lat: origin.lat, lon: origin.lng, preset, limit: 50, signal: controller.signal })
      .then(res => { if (!controller.signal.aborted) setMlOrder(res.recommendations.map(item => item.id)); })
      .catch(() => { if (!controller.signal.aborted) setMlOrder(null); })
      .finally(() => { if (!controller.signal.aborted) setMlLoading(false); });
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
      photo: station.photo_id ? `/api/stations/${station.id}/photo?photo=${encodeURIComponent(station.photo_id)}` : station.demo_image,
      price: station.price_per_kwh,
      statusSource: station.status_source,
      connectors: station.connectors,
      available: (station.connectors || []).filter(connector => connector.status === 'AVAILABLE').length,
    }] : [];
  }), [filtered]);

  function change<K extends keyof DiscoveryFilters>(key: K, value: DiscoveryFilters[K]) {
    setFilters(previous => ({ ...previous, [key]: value }));
  }

  const cityOptions = useMemo(() => [...new Set(syncedStations.map(s => s.city || ''))].filter(Boolean).sort(), [syncedStations]);
  const amenityOptions = useMemo(() => [...new Set(syncedStations.flatMap(s => s.amenities || []))].filter(Boolean).sort(), [syncedStations]);
  const detailCoordinates = details && stationCoordinates(details);
  const detailDistance = location && detailCoordinates ? distanceKm(location, detailCoordinates) : null;

  const activeFilters = [
    filters.query && { key: 'query', label: `“${filters.query}”`, clear: () => change('query', '') },
    filters.city && { key: 'city', label: filters.city, clear: () => change('city', '') },
    filters.connector && { key: 'connector', label: filters.connector, clear: () => change('connector', '') },
    filters.available && { key: 'available', label: 'Available now', clear: () => change('available', false) },
    filters.kind && { key: 'kind', label: filters.kind === 'P2P' ? 'Private hosts' : 'Commercial stations', clear: () => change('kind', '') },
    filters.charging && { key: 'charging', label: `${filters.charging} charging`, clear: () => change('charging', '') },
    filters.minPower > 0 && !powerInvalid && { key: 'minPower', label: `${filters.minPower}+ kW`, clear: () => change('minPower', 0) },
    filters.maxPrice !== null && !priceInvalid && { key: 'maxPrice', label: `Up to PKR ${filters.maxPrice}/kWh`, clear: () => change('maxPrice', null) },
    filters.minRating > 0 && { key: 'minRating', label: `${filters.minRating}★ and up`, clear: () => change('minRating', 0) },
    filters.amenity && { key: 'amenity', label: filters.amenity, clear: () => change('amenity', '') },
  ].filter((item): item is { key: string; label: string; clear: () => void } => Boolean(item));
  const panelFilterCount = activeFilters.filter(item => item.key !== 'query').length;
  const advancedFilterCount = activeFilters.filter(item => !['query', 'city', 'connector', 'available'].includes(item.key)).length;

  const smartRanked = rankingRequested && sort === 'nearest';
  const sortValue = smartRanked ? `smart:${preset}` : sort;
  function changeSort(value: string) {
    if (value.startsWith('smart:')) {
      setPreset(value.slice(6) as RankingPreset);
      setRankingRequested(true);
      setSort('nearest');
      return;
    }
    setRankingRequested(false);
    setMlOrder(null);
    setMlLoading(false);
    setSort(value as DiscoverySort);
  }

  function openStation(id: number) {
    const station = syncedStations.find(item => item.id === id);
    if (station) setDetails(station);
  }

  function selectMapStation(id: number) {
    clearDirections();
    setSelected(id);
    if (window.matchMedia('(min-width: 861px)').matches) {
      document.getElementById(`charger-${id}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    }
  }

  function locateMe() {
    clearDirections();
    setSelected(null);
    setMap(true);
    void locate();
  }

  const countLabel = loading ? 'Loading locations…' : error && !stations.length ? 'Locations unavailable'
    : `${filtered.length} ${filtered.length === 1 ? 'location' : 'locations'}`;
  const orderLabel = mlLoading ? 'Ranking…' : smartRanked && mlOrder ? 'Smart ranked' : location && sort === 'nearest' ? 'Nearest first' : '';

  return <section className={`container ${styles.page}`} data-view={effectiveMobileView} data-map={mapVisible}>
    <header className={styles.header}>
      <div>
        <p className={styles.eyebrow}>Charging network</p>
        <h1>Find a charger</h1>
      </div>
      <p className={styles.lede}>Commercial stations and private hosts across Pakistan, on one map.</p>
    </header>

    <div className={styles.controls}>
      <form role="search" aria-label="Find chargers" className={styles.toolbar} onSubmit={event => {
        event.preventDefault();
        trackConversion('search_started');
        (document.activeElement as HTMLElement | null)?.blur();
      }}>
        <label className={styles.search}>
          <span className="sr-only">Search locations</span>
          <Search size={18} aria-hidden="true" />
          <input type="search" maxLength={160} value={filters.query} enterKeyHint="search"
            onChange={event => change('query', event.target.value)} placeholder="Search area, city or station" />
        </label>
        <div className={styles.quick}>
          <label>
            <span className="sr-only">City</span>
            <select value={filters.city} onChange={e => change('city', e.target.value)}>
              <option value="">All cities</option>
              {cityOptions.map(v => <option key={v}>{v}</option>)}
            </select>
          </label>
          <label>
            <span className="sr-only">Connector</span>
            <select value={filters.connector} onChange={e => change('connector', e.target.value)}>
              <option value="">All connectors</option>
              {CONNECTORS.map(v => <option key={v}>{v}</option>)}
            </select>
          </label>
          <button type="button" className={styles.toggle} aria-pressed={filters.available} onClick={() => change('available', !filters.available)}>
            <span className={styles.toggleDot} aria-hidden="true" /> Available now
          </button>
        </div>
        <button type="button" className={styles.filterButton} aria-expanded={showFilters} aria-controls={filtersId}
          onClick={() => setShowFilters(!showFilters)}>
          <SlidersHorizontal size={17} aria-hidden="true" />
          <span className={styles.filterLabel}>Filters</span>
          {advancedFilterCount > 0 && <span className={`${styles.badge} ${styles.badgeWide}`}><span className="sr-only">, </span>{advancedFilterCount}<span className="sr-only"> active</span></span>}
          {panelFilterCount > 0 && <span className={`${styles.badge} ${styles.badgeNarrow}`}><span className="sr-only">, </span>{panelFilterCount}<span className="sr-only"> active</span></span>}
        </button>
        <button type="button" className={styles.locate} disabled={locating} onClick={locateMe}
          aria-label={locating ? 'Finding your location' : 'Use my location'} title="Use my location" data-active={Boolean(location)}>
          <LocateFixed size={18} aria-hidden="true" />
        </button>
      </form>

      <div className={styles.panel} id={filtersId} hidden={!showFilters}>
        <div className={styles.panelGrid}>
          <label className={styles.mobileOnly}>City
            <select value={filters.city} onChange={e => change('city', e.target.value)}>
              <option value="">All cities</option>
              {cityOptions.map(v => <option key={v}>{v}</option>)}
            </select>
          </label>
          <label className={styles.mobileOnly}>Connector
            <select value={filters.connector} onChange={e => change('connector', e.target.value)}>
              <option value="">All connectors</option>
              {CONNECTORS.map(v => <option key={v}>{v}</option>)}
            </select>
          </label>
          <label>Location type
            <select value={filters.kind} onChange={e => change('kind', e.target.value)}>
              <option value="">All locations</option>
              <option value="B2P">Commercial stations</option>
              <option value="P2P">Private hosts</option>
            </select>
          </label>
          <label>Charging
            <select value={filters.charging} onChange={e => change('charging', e.target.value)}>
              <option value="">AC and DC</option>
              <option>AC</option>
              <option>DC</option>
            </select>
          </label>
          <label>Minimum power (kW)
            <input type="number" min={0} max={1000} step="any" inputMode="decimal" value={filters.minPower || ''} placeholder="Any"
              aria-invalid={powerInvalid || undefined} aria-describedby={powerInvalid ? powerErrorId : undefined}
              onChange={e => change('minPower', e.target.value === '' ? 0 : Number(e.target.value))} />
            {powerInvalid && <span id={powerErrorId} role="alert" className={styles.fieldError}>Enter a power from 0 to 1,000 kW.</span>}
          </label>
          <label>Max price (PKR / kWh)
            <input type="number" min={0} step="any" inputMode="decimal" value={filters.maxPrice ?? ''} placeholder="Any"
              aria-invalid={priceInvalid || undefined} aria-describedby={priceInvalid ? priceErrorId : undefined}
              onChange={e => change('maxPrice', e.target.value === '' ? null : Number(e.target.value))} />
            {priceInvalid && <span id={priceErrorId} role="alert" className={styles.fieldError}>Enter a price of 0 PKR or more.</span>}
          </label>
          <label>Rating
            <select value={filters.minRating} onChange={e => change('minRating', Number(e.target.value))}>
              <option value={0}>Any rating</option>
              <option value={4}>4 stars and up</option>
              <option value={3}>3 stars and up</option>
            </select>
          </label>
          <label>Amenity
            <select value={filters.amenity} onChange={e => change('amenity', e.target.value)}>
              <option value="">Any amenity</option>
              {amenityOptions.map(v => <option key={v}>{v}</option>)}
            </select>
          </label>
          <button type="button" className={`${styles.toggle} ${styles.mobileOnly}`} aria-pressed={filters.available}
            onClick={() => change('available', !filters.available)}>
            <span className={styles.toggleDot} aria-hidden="true" /> Available now
          </button>
        </div>
        <div className={styles.panelFooter}>
          <button type="button" className={styles.textButton} onClick={() => setFilters(previous => ({ ...defaults, query: previous.query }))}>Reset filters</button>
          <button type="button" className="btn btn-primary" onClick={() => setShowFilters(false)}>
            Show {filtered.length} {filtered.length === 1 ? 'location' : 'locations'}
          </button>
        </div>
      </div>

      {activeFilters.length > 0 && <div className={styles.chips} role="group" aria-label="Active filters">
        {activeFilters.map(item => <button key={item.key} type="button" className={styles.chip} onClick={item.clear}
          aria-label={`Remove filter: ${item.label}`}>
          {item.label} <X size={14} aria-hidden="true" />
        </button>)}
        {activeFilters.length > 1 && <button type="button" className={styles.textButton} onClick={() => setFilters(defaults)}>Clear all</button>}
      </div>}
    </div>

    <div className={styles.resultsBar}>
      <div className={styles.viewSwitch} role="group" aria-label="Results view">
        <button type="button" aria-pressed={effectiveMobileView === 'list'} onClick={() => setMobileView('list')}>
          <List size={16} aria-hidden="true" /> List
        </button>
        <button type="button" aria-pressed={effectiveMobileView === 'map'} onClick={() => { setMobileView('map'); setMap(true); }}>
          <MapIcon size={16} aria-hidden="true" /> Map
        </button>
      </div>
      <p className={styles.count} aria-live="polite">
        <strong>{countLabel}</strong>
        {orderLabel && <span> · {orderLabel}</span>}
      </p>
      <div className={styles.resultsActions}>
        <label className={styles.sort}>
          <span>Sort</span>
          <select value={sortValue} onChange={event => changeSort(event.target.value)}>
            <option value="nearest">{location ? 'Nearest first' : 'Recommended'}</option>
            <option value="price">Lowest price</option>
            <option value="power">Highest power</option>
            <option value="rating">Top rated</option>
            <optgroup label="Smart ranking">
              {PRESETS.map(item => <option key={item.key} value={`smart:${item.key}`}>{item.label}</option>)}
            </optgroup>
          </select>
        </label>
        <button type="button" className={styles.mapToggle} aria-pressed={mapVisible} onClick={() => setMap(!mapVisible)}>
          {mapVisible ? <List size={16} aria-hidden="true" /> : <MapIcon size={16} aria-hidden="true" />}
          {mapVisible ? 'Hide map' : 'Show map'}
        </button>
      </div>
    </div>

    {(watchNotice || watchReady) && <p className={styles.notice} role="status">
      <Info size={16} aria-hidden="true" />
      {watchReady ? `${watchedStation?.name} has a reported available charger.` : watchNotice}
    </p>}

    {geoError && <div className={styles.notice} data-tone="warning">
      <p role="alert">{geoError} Pick a city to keep browsing.</p>
      <div className={styles.cityPicks} aria-label="Search by city" role="group">
        {[...new Set(['Lahore', 'Islamabad', 'Karachi', ...cityOptions])].slice(0, 6).map(city =>
          <button key={city} type="button" className={styles.chip} onClick={() => {
            const match = cityOptions.find(option => option.toLowerCase() === city.toLowerCase());
            setFilters(previous => ({ ...previous, query: match ? '' : city, city: match ?? '' }));
            setMobileView('list');
            setGeoError('');
          }}>{city}</button>)}
      </div>
    </div>}

    {error && <div className={styles.notice} data-tone="error" role="alert">
      <p>{error}</p>
      <button type="button" className="btn btn-outline btn-sm" onClick={onRetry}>Try again</button>
    </div>}

    {error && !stations.length ? null : <div className={styles.layout}>
      <div className={styles.list} role="region" aria-label="Charging location results">
        {loading
          ? <div aria-busy="true" role="status" className={styles.skeletons}>
              <span className="sr-only">Loading charging locations</span>
              <ChargingStationCardSkeleton /><ChargingStationCardSkeleton /><ChargingStationCardSkeleton />
            </div>
          : filtered.map((result, idx) => <div id={`charger-${result.station.id}`} key={result.station.id} className={styles.item}>
              <ChargingStationCard result={result}
                firstResult={idx === 0}
                selected={selected === result.station.id}
                bestMatch={Boolean(mlOrder?.includes(result.station.id) && smartRanked && idx === 0)}
                vehicleConnector={vehicleConnector ?? undefined}
                onDetails={() => { setSelected(result.station.id); setDetails(result.station); }}
                onBook={() => onBook(result.station)}
                onDirections={drivingDestination(result.station) ? () => showDirections(result.station) : undefined}
                saved={savedStations.includes(result.station.id)} onSave={() => onSave(result.station.id)}
                watching={watching === result.station.id} onWatch={() => toggleWatch(result.station)} />
            </div>)}
        {!loading && !filtered.length && <div className={styles.empty}>
          <span className={styles.emptyIcon}><MapPin size={26} aria-hidden="true" /></span>
          <h2>No chargers match</h2>
          <p>Try a different city, connector or price.</p>
          <button type="button" className="btn btn-outline" onClick={() => setFilters(defaults)}>Clear filters</button>
        </div>}
        {!loading && filtered.length > 0 && <p className={styles.footnote}>
          <Info size={14} aria-hidden="true" /> Availability is reported by operators and can change before you arrive.
        </p>}
      </div>

      {mapVisible && <div className={styles.map} ref={mapPanel}>
        {directions && <div className={styles.route}>
          <strong>Driving to <bdi>{directions.station.name}</bdi></strong>
          <p role={directions.error ? 'alert' : 'status'}>{directions.error || (directions.route
            ? `${(directions.route.distanceMeters / 1000).toFixed(1)} km by road · about ${Math.max(1, Math.round(directions.route.durationSeconds / 60))} min`
            : 'Finding a driving route…')}</p>
          <div className={styles.routeActions}>
            {directions.error && <button type="button" className={styles.textButton} onClick={() => showDirections(directions.station)}>Retry</button>}
            <button type="button" className={styles.textButton} onClick={clearDirections}>Clear route</button>
          </div>
        </div>}
        {mapRequested
          ? <StationMap stations={mapStations} selected={selected} onSelect={selectMapStation} onDetails={openStation}
              onDismiss={() => setSelected(null)} userLocation={location} userLocationAvatar={locationAvatar}
              userLocationInitials={locationInitials} route={directions?.route} />
          : <p className={styles.mapPlaceholder} role="status">Loading map…</p>}
      </div>}
    </div>}

    {details && <dialog ref={dialog} className={styles.dialog} aria-labelledby={headingId}
      onCancel={() => setDetails(null)} onClick={event => { if (event.target === event.currentTarget) setDetails(null); }}>
      <div className={styles.dialogBody}>
        <button type="button" className={styles.dialogClose} aria-label="Close location details" autoFocus
          onClick={() => setDetails(null)}><X size={20} aria-hidden="true" /></button>
        <StationDetails station={details} headingId={headingId} distance={detailDistance}
          saved={savedStations.includes(details.id)} onSave={() => onSave(details.id)}
          onBook={() => { onBook(details); setDetails(null); }} onDirections={() => showDirections(details)}
          onReviewStatsChange={handleReviewStatsChange} />
      </div>
    </dialog>}
  </section>;
}
