'use client';

import { useCallback, useEffect, useId, useMemo, useRef, useState, type ReactNode } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ArrowLeft, ArrowUpDown, Clock, Flag, Info, LocateFixed, MapPin, RefreshCw, Route, X, Zap } from 'lucide-react';
import type { Station } from '@/components/StationMap';
import type { ApiStation } from '@/lib/api';
import type { Coordinates, DrivingRoute } from '@/lib/directions';
import { stationCoordinates } from '@/lib/discovery';
import { DEFAULT_ROUTE_RADIUS_KM, stationsNearRoute } from '@/lib/journey';
import styles from './journey.module.css';

const StationMap = dynamic(() => import('@/components/StationMap'), {
  ssr: false,
  loading: () => <p className={styles.mapPlaceholder} role="status">Loading map…</p>,
});

const ROUTE_TIMEOUT_MS = 4_000;
const RADIUS_OPTIONS = [1, 2, 5] as const;
const priceFormat = new Intl.NumberFormat('en-PK', { maximumFractionDigits: 2 });

interface PlaceSuggestion {
  label: string;
  lat: number;
  lng: number;
}

interface SelectedPlace {
  label: string;
  coords: Coordinates;
}

function getBrowserLocation(): Promise<Coordinates> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      reject(new Error('Current location is not supported in this browser.'));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve({ lat: coords.latitude, lng: coords.longitude }),
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          reject(new Error('Location permission was denied. Type a starting point instead.'));
          return;
        }
        reject(new Error('Could not get your current location. Enter a starting point manually.'));
      },
      { timeout: 10_000, maximumAge: 60_000 },
    );
  });
}

async function searchPlaces(query: string, signal: AbortSignal): Promise<PlaceSuggestion[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];
  const url = `https://nominatim.openstreetmap.org/search?format=json&limit=5&countrycodes=pk&q=${encodeURIComponent(trimmed)}`;
  const response = await fetch(url, { signal, headers: { Accept: 'application/json' } });
  if (!response.ok) return [];
  const raw: unknown = await response.json();
  if (!Array.isArray(raw)) return [];
  const results: PlaceSuggestion[] = [];
  for (const item of raw) {
    if (!item || typeof item !== 'object') continue;
    const record = item as { display_name?: unknown; lat?: unknown; lon?: unknown };
    const lat = Number(record.lat);
    const lng = Number(record.lon);
    const label = typeof record.display_name === 'string' ? record.display_name : '';
    if (label && Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180) {
      results.push({ label, lat, lng });
    }
  }
  return results;
}

function formatDistance(meters: number): string {
  if (!Number.isFinite(meters) || meters < 0) return '0.0 km';
  return `${(meters / 1000).toFixed(1)} km`;
}

function formatDuration(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return '0 min';
  const totalMinutes = Math.max(1, Math.round(seconds / 60));
  if (totalMinutes < 60) return `${totalMinutes} min`;
  const hours = Math.floor(totalMinutes / 60);
  const mins = totalMinutes % 60;
  return mins > 0 ? `${hours} hr ${mins} min` : `${hours} hr`;
}

/** First part of a long Nominatim label, for compact display. */
function shortLabel(label: string) {
  return label.split(',').slice(0, 2).join(',').trim();
}

function statusTone(label: string) {
  return label === 'Available' ? 'available' : label === 'Busy' ? 'busy' : label === 'Offline' ? 'offline' : 'muted';
}

/** Debounced place search for one input. */
function usePlaceSuggestions(text: string, selected: SelectedPlace | null) {
  const [suggestions, setSuggestions] = useState<PlaceSuggestion[]>([]);
  useEffect(() => {
    if (text.trim().length < 2 || selected?.label === text) {
      setSuggestions([]);
      return;
    }
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const items = await searchPlaces(text, controller.signal);
        if (!controller.signal.aborted) setSuggestions(items);
      } catch {
        if (!controller.signal.aborted) setSuggestions([]);
      }
    }, 300);
    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [text, selected]);
  return [suggestions, setSuggestions] as const;
}

function PlaceField({ label, icon, value, placeholder, suggestions, onChange, onPick, onClear, onDismiss, trailing }: {
  label: string;
  icon: ReactNode;
  value: string;
  placeholder: string;
  suggestions: PlaceSuggestion[];
  onChange: (value: string) => void;
  onPick: (item: PlaceSuggestion) => void;
  onClear: () => void;
  onDismiss: () => void;
  trailing?: ReactNode;
}) {
  const inputId = useId();
  const listId = useId();
  return (
    <div className={styles.field}>
      <span className={styles.fieldIcon} aria-hidden="true">{icon}</span>
      <label htmlFor={inputId} className={styles.fieldLabel}>{label}</label>
      <div className={styles.inputWrap}>
        <input id={inputId} type="text" value={value} placeholder={placeholder} autoComplete="off"
          aria-controls={suggestions.length ? listId : undefined}
          onChange={event => onChange(event.target.value)}
          onKeyDown={event => { if (event.key === 'Escape' && suggestions.length) { event.preventDefault(); onDismiss(); } }} />
        {value && <button type="button" className={styles.clear} onClick={onClear} aria-label={`Clear ${label.toLowerCase()}`}>
          <X size={15} aria-hidden="true" />
        </button>}
        {trailing}
      </div>
      {suggestions.length > 0 && (
        <ul id={listId} className={styles.suggestions} aria-label={`${label} suggestions`}>
          {suggestions.map(item => (
            <li key={`${item.lat}-${item.lng}-${item.label}`}>
              <button type="button" onClick={() => onPick(item)}>
                <MapPin size={15} aria-hidden="true" />
                <span><strong>{shortLabel(item.label)}</strong><small>{item.label}</small></span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function JourneyPage() {
  const pathname = usePathname();
  const backHref = pathname?.startsWith('/dashboard') ? '/dashboard/driver?view=explore' : '/?section=Find%20Chargers';
  const [startText, setStartText] = useState('');
  const [destinationText, setDestinationText] = useState('');
  const [selectedStart, setSelectedStart] = useState<SelectedPlace | null>(null);
  const [selectedDestination, setSelectedDestination] = useState<SelectedPlace | null>(null);
  const [startSuggestions, setStartSuggestions] = usePlaceSuggestions(startText, selectedStart);
  const [destinationSuggestions, setDestinationSuggestions] = usePlaceSuggestions(destinationText, selectedDestination);

  const [locating, setLocating] = useState(false);
  const [locationNotice, setLocationNotice] = useState('');
  const [formError, setFormError] = useState('');

  const [activeJourney, setActiveJourney] = useState<{ start: SelectedPlace; destination: SelectedPlace } | null>(null);
  const [route, setRoute] = useState<DrivingRoute | undefined>(undefined);
  const [routeLoading, setRouteLoading] = useState(false);
  const [routeError, setRouteError] = useState('');
  const [selectedStationId, setSelectedStationId] = useState<number | null>(null);

  const [stations, setStations] = useState<ApiStation[]>([]);
  const [stationsLoading, setStationsLoading] = useState(false);
  const [stationsError, setStationsError] = useState('');
  const [radiusKm, setRadiusKm] = useState<number>(DEFAULT_ROUTE_RADIUS_KM);
  const [onlyAvailable, setOnlyAvailable] = useState(false);

  const routeAbortRef = useRef<AbortController | null>(null);
  const mapRef = useRef<HTMLDivElement>(null);

  const loadStations = useCallback(async () => {
    setStationsLoading(true);
    setStationsError('');
    try {
      const response = await fetch('/api/stations', { cache: 'no-store' });
      if (!response.ok) throw new Error('Could not load charging stations right now.');
      const data: unknown = await response.json();
      setStations(Array.isArray(data) ? (data as ApiStation[]) : []);
    } catch {
      setStationsError('Charging stations are unavailable right now. Your route still works.');
    } finally {
      setStationsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStations();
    return () => { routeAbortRef.current?.abort(); };
  }, [loadStations]);

  const fetchRouteWithTimeout = useCallback(async (start: SelectedPlace, destination: SelectedPlace) => {
    routeAbortRef.current?.abort();
    const controller = new AbortController();
    routeAbortRef.current = controller;
    setActiveJourney({ start, destination });
    setRoute(undefined);
    setRouteError('');
    setRouteLoading(true);
    setSelectedStationId(null);
    const timeoutId = window.setTimeout(() => controller.abort(), ROUTE_TIMEOUT_MS);
    try {
      const response = await fetch('/api/directions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ origin: start.coords, destination: destination.coords }),
        signal: controller.signal,
      });
      const data: unknown = await response.json().catch(() => null);
      if (!response.ok || !data || typeof data !== 'object') throw new Error('Route not available right now');
      const parsed = data as Partial<DrivingRoute>;
      if (!Array.isArray(parsed.path) || parsed.path.length < 2
        || typeof parsed.distanceMeters !== 'number' || typeof parsed.durationSeconds !== 'number') {
        throw new Error('Route not available right now');
      }
      if (!controller.signal.aborted) {
        setRoute({ path: parsed.path, distanceMeters: parsed.distanceMeters, durationSeconds: parsed.durationSeconds });
      }
    } catch {
      if (!controller.signal.aborted || routeAbortRef.current === controller) {
        setRoute(undefined);
        setRouteError('Route not available right now.');
      }
    } finally {
      window.clearTimeout(timeoutId);
      if (routeAbortRef.current === controller) setRouteLoading(false);
    }
  }, []);

  const handleUseCurrentLocation = useCallback(async () => {
    setFormError('');
    setLocationNotice('');
    setLocating(true);
    try {
      const coords = await getBrowserLocation();
      const label = 'Current location';
      setStartText(label);
      setSelectedStart({ label, coords });
      setStartSuggestions([]);
    } catch (err) {
      setLocationNotice(err instanceof Error ? err.message : 'Could not access your location. Enter a starting point manually.');
    } finally {
      setLocating(false);
    }
  }, [setStartSuggestions]);

  function swapPlaces() {
    setStartText(destinationText);
    setDestinationText(startText);
    setSelectedStart(selectedDestination);
    setSelectedDestination(selectedStart);
    setStartSuggestions([]);
    setDestinationSuggestions([]);
    setFormError('');
  }

  async function handlePlanRoute(event: React.FormEvent) {
    event.preventDefault();
    setFormError('');
    const cleanStart = startText.trim();
    const cleanDest = destinationText.trim();
    if (!cleanStart && !cleanDest) { setFormError('Enter a starting point and a destination.'); return; }
    if (!cleanStart) { setFormError('Enter a starting point or use your current location.'); return; }
    if (!cleanDest) { setFormError('Enter a destination.'); return; }

    let resolvedStart = selectedStart;
    let resolvedDestination = selectedDestination;
    try {
      const controller = new AbortController();
      if (!resolvedStart) {
        const [match] = await searchPlaces(cleanStart, controller.signal);
        if (match) resolvedStart = { label: match.label, coords: { lat: match.lat, lng: match.lng } };
      }
      if (!resolvedDestination) {
        const [match] = await searchPlaces(cleanDest, controller.signal);
        if (match) resolvedDestination = { label: match.label, coords: { lat: match.lat, lng: match.lng } };
      }
    } catch {
      // Reported below when coordinates could not be resolved.
    }
    if (!resolvedStart || !resolvedDestination) {
      setFormError('Pick a matching place from the suggestions, or use your current location.');
      return;
    }
    // Show the places that were matched; this also stops late suggestions reopening.
    setSelectedStart(resolvedStart);
    setStartText(resolvedStart.label);
    setSelectedDestination(resolvedDestination);
    setDestinationText(resolvedDestination.label);
    setStartSuggestions([]);
    setDestinationSuggestions([]);
    void fetchRouteWithTimeout(resolvedStart, resolvedDestination);
  }

  const nearbyStations = useMemo(
    () => stationsNearRoute(stations, route, radiusKm, onlyAvailable),
    [stations, route, radiusKm, onlyAvailable],
  );

  const mapStations: Station[] = useMemo(() => nearbyStations.flatMap(({ station }) => {
    const coords = stationCoordinates(station);
    if (!coords) return [];
    return [{
      id: station.id,
      name: station.name,
      lat: coords.lat,
      lng: coords.lng,
      available: (station.connectors ?? []).filter(port => port.status === 'AVAILABLE').length,
      connectors: station.connectors,
      type: station.type,
      statusSource: station.status_source,
      price: station.price_per_kwh,
      photo: station.photo_id ? `/api/stations/${station.id}/photo?photo=${encodeURIComponent(station.photo_id)}` : station.demo_image,
    }];
  }), [nearbyStations]);

  function highlightStop(id: number) {
    setSelectedStationId(id);
    if (!window.matchMedia('(min-width: 961px)').matches) mapRef.current?.scrollIntoView({ block: 'center', behavior: 'smooth' });
  }

  function selectFromMap(id: number) {
    setSelectedStationId(id);
    document.getElementById(`journey-stop-${id}`)?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }

  const totalKm = route ? route.distanceMeters / 1000 : 0;

  return (
    <section className={`container ${styles.page}`}>
      <header className={styles.header}>
        <div>
          <Link href={backHref} className={styles.back}><ArrowLeft size={15} aria-hidden="true" /> Find chargers</Link>
          <p className={styles.eyebrow}>Route planner</p>
          <h1>Plan a journey</h1>
        </div>
        <p className={styles.lede}>Enter where you&rsquo;re starting and where you&rsquo;re going to see chargers along the route.</p>
      </header>

      <div className={styles.layout}>
        <div className={styles.side}>
          <form className={styles.planner} onSubmit={handlePlanRoute} noValidate aria-label="Plan a route">
            <div className={styles.fields}>
              <PlaceField label="Starting point" icon={<span className={styles.originDot} />} value={startText}
                placeholder="e.g. Gulberg, Lahore" suggestions={startSuggestions}
                onChange={value => { setStartText(value); setSelectedStart(null); setFormError(''); }}
                onPick={item => {
                  setStartText(item.label);
                  setSelectedStart({ label: item.label, coords: { lat: item.lat, lng: item.lng } });
                  setStartSuggestions([]);
                  setFormError('');
                }}
                onDismiss={() => setStartSuggestions([])}
                onClear={() => { setStartText(''); setSelectedStart(null); setStartSuggestions([]); }}
                trailing={<button type="button" className={styles.locate} onClick={() => void handleUseCurrentLocation()}
                  disabled={locating} aria-label={locating ? 'Getting your location' : 'Use my current location'} title="Use my current location">
                  <LocateFixed size={17} aria-hidden="true" />
                </button>} />
              <PlaceField label="Destination" icon={<Flag size={14} />} value={destinationText}
                placeholder="e.g. DHA, Lahore" suggestions={destinationSuggestions}
                onChange={value => { setDestinationText(value); setSelectedDestination(null); setFormError(''); }}
                onPick={item => {
                  setDestinationText(item.label);
                  setSelectedDestination({ label: item.label, coords: { lat: item.lat, lng: item.lng } });
                  setDestinationSuggestions([]);
                  setFormError('');
                }}
                onDismiss={() => setDestinationSuggestions([])}
                onClear={() => { setDestinationText(''); setSelectedDestination(null); setDestinationSuggestions([]); }} />
              <button type="button" className={styles.swap} onClick={swapPlaces} aria-label="Swap starting point and destination"
                title="Swap" disabled={!startText && !destinationText}>
                <ArrowUpDown size={16} aria-hidden="true" />
              </button>
            </div>

            {locationNotice && <p className={styles.notice} data-tone="warning" role="status">{locationNotice}</p>}
            {formError && <p className={styles.notice} data-tone="error" role="alert">{formError}</p>}

            <button type="submit" className={styles.submit} disabled={routeLoading}>
              <Route size={17} aria-hidden="true" />
              {routeLoading ? 'Planning route…' : 'Plan route'}
            </button>
          </form>

          {activeJourney && (
            <section className={styles.summary} aria-label="Route summary" aria-live="polite">
              <div className={styles.summaryPlaces}>
                <span><span className={styles.originDot} aria-hidden="true" /><bdi>{shortLabel(activeJourney.start.label)}</bdi></span>
                <span><Flag size={13} aria-hidden="true" /><bdi>{shortLabel(activeJourney.destination.label)}</bdi></span>
              </div>
              {routeLoading && <p className={styles.muted}>Calculating driving route…</p>}
              {route && !routeLoading && <dl className={styles.stats}>
                <div><dt>Distance</dt><dd>{formatDistance(route.distanceMeters)}</dd></div>
                <div><dt>Drive time</dt><dd>{formatDuration(route.durationSeconds)}</dd></div>
                <div><dt>Chargers</dt><dd>{stationsLoading ? '…' : nearbyStations.length}</dd></div>
              </dl>}
              {routeError && !routeLoading && <div className={styles.notice} data-tone="error">
                <p role="alert">{routeError}</p>
                <button type="button" className={styles.textButton}
                  onClick={() => void fetchRouteWithTimeout(activeJourney.start, activeJourney.destination)}>
                  <RefreshCw size={14} aria-hidden="true" /> Retry
                </button>
              </div>}
            </section>
          )}

          {route && (
            <section className={styles.stops} aria-labelledby="journey-stops-heading">
              <div className={styles.stopsHeader}>
                <h2 id="journey-stops-heading">Chargers on the way</h2>
                <div className={styles.stopFilters}>
                  <div className={styles.segmented} role="group" aria-label="Distance from route">
                    {RADIUS_OPTIONS.map(km => (
                      <button key={km} type="button" aria-pressed={radiusKm === km} onClick={() => setRadiusKm(km)}>
                        {km} km
                      </button>
                    ))}
                  </div>
                  <button type="button" className={styles.toggle} aria-pressed={onlyAvailable} onClick={() => setOnlyAvailable(!onlyAvailable)}>
                    <span className={styles.toggleDot} aria-hidden="true" /> Available
                  </button>
                </div>
                <p className={styles.muted}>
                  {stationsLoading ? 'Loading stations…' : `Within ${radiusKm} km of the route, in driving order.`}
                </p>
              </div>

              {stationsError && <div className={styles.notice} data-tone="error" role="alert">
                <p>{stationsError}</p>
                <button type="button" className={styles.textButton} onClick={() => void loadStations()}>
                  <RefreshCw size={14} aria-hidden="true" /> Retry
                </button>
              </div>}

              {!stationsLoading && !stationsError && nearbyStations.length === 0 && (
                <div className={styles.empty}>
                  <span className={styles.emptyIcon}><Zap size={22} aria-hidden="true" /></span>
                  <h3>No chargers within {radiusKm} km</h3>
                  <p>{onlyAvailable
                    ? 'Turn off “Available” or widen the distance.'
                    : radiusKm < 5 ? 'Try widening the distance to 5 km.' : 'Try a different route.'}</p>
                  {radiusKm < 5 && <button type="button" className={styles.textButton} onClick={() => setRadiusKm(5)}>Show chargers within 5 km</button>}
                </div>
              )}

              {!stationsLoading && nearbyStations.length > 0 && (
                <ol className={styles.timeline}>
                  <li className={styles.endpoint}>
                    <span className={styles.marker} data-kind="start" aria-hidden="true"><span className={styles.originDot} /></span>
                    <div><strong>Start</strong><span className={styles.muted}><bdi>{shortLabel(activeJourney?.start.label ?? '')}</bdi></span></div>
                  </li>
                  {nearbyStations.map((item, index) => {
                    const ports = item.station.connectors ?? [];
                    const free = ports.filter(port => port.status === 'AVAILABLE').length;
                    const prices = ports.map(port => port.price_per_kwh == null ? NaN : Number(port.price_per_kwh)).filter(Number.isFinite);
                    const powers = ports.map(port => Number(port.max_power_kw)).filter(value => Number.isFinite(value) && value > 0);
                    const selected = selectedStationId === item.station.id;
                    return (
                      <li key={item.station.id} id={`journey-stop-${item.station.id}`} className={styles.stop} data-selected={selected || undefined}>
                        <span className={styles.marker} aria-hidden="true">{index + 1}</span>
                        <article className={styles.stopCard}>
                          <p className={styles.along}>
                            <Clock size={12} aria-hidden="true" />
                            {item.alongRouteKm.toFixed(1)} km from start · {item.distanceOffRouteKm < 0.1 ? 'on route' : `${item.distanceOffRouteKm.toFixed(1)} km off route`}
                          </p>
                          <h3><bdi>{item.station.name}</bdi></h3>
                          <div className={styles.stopMeta}>
                            <span className={styles.status} data-tone={statusTone(item.statusLabel)}>
                              <span className={styles.dot} aria-hidden="true" />
                              {item.statusLabel}{ports.length > 0 && item.statusLabel !== 'Status unknown' ? ` · ${free}/${ports.length} free` : ''}
                            </span>
                            {powers.length > 0 && <span className={styles.spec}><Zap size={12} aria-hidden="true" /> {Math.max(...powers)} kW</span>}
                            {prices.length > 0 && <span className={styles.spec}>PKR {priceFormat.format(Math.min(...prices))}/kWh</span>}
                          </div>
                          {item.connectors.length > 0 && <ul className={styles.connectors} aria-label="Connector types">
                            {item.connectors.map(connector => <li key={connector}>{connector}</li>)}
                          </ul>}
                          <div className={styles.stopActions}>
                            <button type="button" className={styles.secondary} aria-pressed={selected} onClick={() => highlightStop(item.station.id)}>
                              <MapPin size={15} aria-hidden="true" /> {selected ? 'Shown on map' : 'Show on map'}
                            </button>
                            <Link href={item.detailsHref} className={styles.primary}>Details</Link>
                          </div>
                        </article>
                      </li>
                    );
                  })}
                  <li className={styles.endpoint}>
                    <span className={styles.marker} data-kind="end" aria-hidden="true"><Flag size={13} /></span>
                    <div><strong>Destination · {totalKm.toFixed(1)} km</strong><span className={styles.muted}><bdi>{shortLabel(activeJourney?.destination.label ?? '')}</bdi></span></div>
                  </li>
                </ol>
              )}
              <p className={styles.footnote}><Info size={13} aria-hidden="true" /> Availability is reported by operators and can change before you arrive.</p>
            </section>
          )}

          {!activeJourney && (
            <ol className={styles.howTo} aria-label="How it works">
              <li><span>1</span><div><strong>Set your trip</strong><p>Type a start and destination, or use your location.</p></div></li>
              <li><span>2</span><div><strong>See the route</strong><p>Get distance and drive time on the map.</p></div></li>
              <li><span>3</span><div><strong>Pick a stop</strong><p>Chargers near the route appear in driving order.</p></div></li>
            </ol>
          )}
        </div>

        <div className={styles.map} ref={mapRef}>
          <StationMap
            stations={mapStations}
            selected={selectedStationId}
            onSelect={selectFromMap}
            onDismiss={() => setSelectedStationId(null)}
            route={route}
            startMarker={activeJourney?.start.coords ?? null}
            endMarker={activeJourney?.destination.coords ?? null}
          />
          {route && !routeLoading && <div className={styles.mapBadge} aria-hidden="true">
            <Route size={14} /> {formatDistance(route.distanceMeters)} · {formatDuration(route.durationSeconds)}
          </div>}
        </div>
      </div>
    </section>
  );
}
