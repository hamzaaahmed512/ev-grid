'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { MapPin, Navigation, RefreshCw, Route } from 'lucide-react';
import type { Station } from '@/components/StationMap';
import type { ApiStation } from '@/lib/api';
import type { Coordinates, DrivingRoute } from '@/lib/directions';
import { stationCoordinates } from '@/lib/discovery';
import { DEFAULT_ROUTE_RADIUS_KM, stationsNearRoute } from '@/lib/journey';

const StationMap = dynamic(() => import('@/components/StationMap'), {
  ssr: false,
  loading: () => <p className="platform-map-placeholder" role="status">Loading map…</p>,
});

const ROUTE_TIMEOUT_MS = 4_000;
const RADIUS_OPTIONS = [1, 2, 5] as const;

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
      ({ coords }) => {
        resolve({ lat: coords.latitude, lng: coords.longitude });
      },
      (err) => {
        if (err.code === err.PERMISSION_DENIED) {
          reject(new Error('Location permission was denied. Please type a starting point or search by area.'));
          return;
        }
        reject(new Error('Could not get your current location. Please enter a starting point manually.'));
      },
      { timeout: 10_000, maximumAge: 60_000 },
    );
  });
}

async function searchPlaces(query: string, signal: AbortSignal): Promise<PlaceSuggestion[]> {
  const trimmed = query.trim();
  if (trimmed.length < 2) return [];

  const url = `https://nominatim.openstreetmap.org/search?format=json&limit=5&countrycodes=pk&q=${encodeURIComponent(trimmed)}`;
  const response = await fetch(url, {
    signal,
    headers: { Accept: 'application/json' },
  });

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

export default function JourneyPage() {
  const pathname = usePathname();
  const backHref = pathname?.startsWith('/dashboard') ? '/dashboard/driver?view=explore' : '/?section=Find%20Chargers';
  const [startText, setStartText] = useState('');
  const [destinationText, setDestinationText] = useState('');
  const [selectedStart, setSelectedStart] = useState<SelectedPlace | null>(null);
  const [selectedDestination, setSelectedDestination] = useState<SelectedPlace | null>(null);

  const [startSuggestions, setStartSuggestions] = useState<PlaceSuggestion[]>([]);
  const [destinationSuggestions, setDestinationSuggestions] = useState<PlaceSuggestion[]>([]);

  const [locating, setLocating] = useState(false);
  const [locationNotice, setLocationNotice] = useState('');
  const [formError, setFormError] = useState('');

  const [activeJourney, setActiveJourney] = useState<{
    start: SelectedPlace;
    destination: SelectedPlace;
  } | null>(null);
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

  const loadStations = useCallback(async () => {
    setStationsLoading(true);
    setStationsError('');
    try {
      const response = await fetch('/api/stations', { cache: 'no-store' });
      if (!response.ok) {
        throw new Error('Could not load charging stations right now.');
      }
      const data: unknown = await response.json();
      setStations(Array.isArray(data) ? (data as ApiStation[]) : []);
    } catch {
      setStationsError('Charging stations are unavailable right now. Your route map still works.');
    } finally {
      setStationsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadStations();
    return () => {
      routeAbortRef.current?.abort();
    };
  }, [loadStations]);

  useEffect(() => {
    if (!startText.trim() || startText.trim().length < 2 || selectedStart?.label === startText) {
      setStartSuggestions([]);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const items = await searchPlaces(startText, controller.signal);
        if (!controller.signal.aborted) setStartSuggestions(items);
      } catch {
        if (!controller.signal.aborted) setStartSuggestions([]);
      }
    }, 300);

    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [startText, selectedStart]);

  useEffect(() => {
    if (!destinationText.trim() || destinationText.trim().length < 2 || selectedDestination?.label === destinationText) {
      setDestinationSuggestions([]);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      try {
        const items = await searchPlaces(destinationText, controller.signal);
        if (!controller.signal.aborted) setDestinationSuggestions(items);
      } catch {
        if (!controller.signal.aborted) setDestinationSuggestions([]);
      }
    }, 300);

    return () => {
      controller.abort();
      window.clearTimeout(timer);
    };
  }, [destinationText, selectedDestination]);

  const fetchRouteWithTimeout = useCallback(async (start: SelectedPlace, destination: SelectedPlace) => {
    routeAbortRef.current?.abort();
    const controller = new AbortController();
    routeAbortRef.current = controller;

    setActiveJourney({ start, destination });
    setRoute(undefined);
    setRouteError('');
    setRouteLoading(true);
    setSelectedStationId(null);

    const timeoutId = window.setTimeout(() => {
      controller.abort();
    }, ROUTE_TIMEOUT_MS);

    try {
      const response = await fetch('/api/directions', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ origin: start.coords, destination: destination.coords }),
        signal: controller.signal,
      });

      const data: unknown = await response.json().catch(() => null);
      if (!response.ok || !data || typeof data !== 'object') {
        throw new Error('Route not available right now');
      }

      const parsed = data as Partial<DrivingRoute>;
      if (
        !Array.isArray(parsed.path) ||
        parsed.path.length < 2 ||
        typeof parsed.distanceMeters !== 'number' ||
        typeof parsed.durationSeconds !== 'number'
      ) {
        throw new Error('Route not available right now');
      }

      if (!controller.signal.aborted) {
        setRoute({
          path: parsed.path,
          distanceMeters: parsed.distanceMeters,
          durationSeconds: parsed.durationSeconds,
        });
      }
    } catch {
      if (!controller.signal.aborted) {
        setRoute(undefined);
        setRouteError('Route not available right now');
      }
    } finally {
      window.clearTimeout(timeoutId);
      if (routeAbortRef.current === controller) {
        setRouteLoading(false);
      }
    }
  }, []);

  const handleUseCurrentLocation = useCallback(async () => {
    setFormError('');
    setLocationNotice('');
    setLocating(true);
    try {
      const coords = await getBrowserLocation();
      const label = `Current location (${coords.lat.toFixed(4)}, ${coords.lng.toFixed(4)})`;
      setStartText(label);
      setSelectedStart({ label, coords });
      setStartSuggestions([]);
      setLocationNotice('Current location set as starting point.');
    } catch (err) {
      setLocationNotice(
        err instanceof Error
          ? err.message
          : 'Could not access your location. Please enter a starting point manually.',
      );
    } finally {
      setLocating(false);
    }
  }, []);

  async function handlePlanRoute(event: React.FormEvent) {
    event.preventDefault();
    setFormError('');

    const cleanStart = startText.trim();
    const cleanDest = destinationText.trim();

    if (!cleanStart && !cleanDest) {
      setFormError('Please enter both a starting point and a destination.');
      return;
    }
    if (!cleanStart) {
      setFormError('Please enter a starting point or use your current location.');
      return;
    }
    if (!cleanDest) {
      setFormError('Please enter a destination.');
      return;
    }

    let resolvedStart = selectedStart;
    let resolvedDestination = selectedDestination;

    try {
      const controller = new AbortController();
      if (!resolvedStart) {
        const matches = await searchPlaces(cleanStart, controller.signal);
        if (matches[0]) {
          resolvedStart = {
            label: matches[0].label,
            coords: { lat: matches[0].lat, lng: matches[0].lng },
          };
        }
      }
      if (!resolvedDestination) {
        const matches = await searchPlaces(cleanDest, controller.signal);
        if (matches[0]) {
          resolvedDestination = {
            label: matches[0].label,
            coords: { lat: matches[0].lat, lng: matches[0].lng },
          };
        }
      }
    } catch {
      // Handled below if coordinates could not be resolved
    }

    if (!resolvedStart || !resolvedDestination) {
      setFormError('Please pick a matching place from the suggestions or use your current location.');
      return;
    }

    void fetchRouteWithTimeout(resolvedStart, resolvedDestination);
  }

  const nearbyStations = useMemo(
    () => stationsNearRoute(stations, route, radiusKm, onlyAvailable),
    [stations, route, radiusKm, onlyAvailable],
  );

  const mapStations: Station[] = useMemo(() => {
    return nearbyStations.flatMap(({ station }) => {
      const coords = stationCoordinates(station);
      if (!coords) return [];
      return [
        {
          id: station.id,
          name: station.name,
          lat: coords.lat,
          lng: coords.lng,
          available: (station.connectors ?? []).filter(port => port.status === 'AVAILABLE').length,
          connectors: station.connectors,
          type: station.type,
          statusSource: station.status_source,
          price: station.price_per_kwh,
        },
      ];
    });
  }, [nearbyStations]);

  return (
    <section className="container standalone-page">
      <div className="section-title">
        <div>
          <div className="eyebrow">ROUTE & CHARGING PLANNER</div>
          <h1>Plan a Journey</h1>
          <p>Choose a starting point and destination to view your driving route and nearby charging stations along the way.</p>
        </div>
        <Link href={backHref} className="btn btn-outline">
          Back to Find Chargers
        </Link>
      </div>

      <form className="partner-panel platform-filters" onSubmit={handlePlanRoute} noValidate>
        <div className="discovery-filter-fields" data-open="true">
          <label>
            Starting point
            <input
              type="text"
              value={startText}
              onChange={(e) => {
                setStartText(e.target.value);
                setSelectedStart(null);
                setFormError('');
              }}
              placeholder="e.g. Gulberg, Lahore"
              autoComplete="off"
            />
            {startSuggestions.length > 0 && (
              <ul role="listbox" aria-label="Starting point suggestions">
                {startSuggestions.map((item) => (
                  <li key={`${item.lat}-${item.lng}-${item.label}`}>
                    <button
                      type="button"
                      className="link-button"
                      onClick={() => {
                        setStartText(item.label);
                        setSelectedStart({ label: item.label, coords: { lat: item.lat, lng: item.lng } });
                        setStartSuggestions([]);
                        setFormError('');
                      }}
                    >
                      <MapPin size={14} aria-hidden="true" /> {item.label}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </label>

          <label>
            Destination
            <input
              type="text"
              value={destinationText}
              onChange={(e) => {
                setDestinationText(e.target.value);
                setSelectedDestination(null);
                setFormError('');
              }}
              placeholder="e.g. DHA, Lahore"
              autoComplete="off"
            />
            {destinationSuggestions.length > 0 && (
              <ul role="listbox" aria-label="Destination suggestions">
                {destinationSuggestions.map((item) => (
                  <li key={`${item.lat}-${item.lng}-${item.label}`}>
                    <button
                      type="button"
                      className="link-button"
                      onClick={() => {
                        setDestinationText(item.label);
                        setSelectedDestination({ label: item.label, coords: { lat: item.lat, lng: item.lng } });
                        setDestinationSuggestions([]);
                        setFormError('');
                      }}
                    >
                      <MapPin size={14} aria-hidden="true" /> {item.label}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </label>
        </div>

        <div className="inline-actions">
          <button
            type="button"
            className="btn btn-outline"
            onClick={() => void handleUseCurrentLocation()}
            disabled={locating}
          >
            <Navigation size={16} aria-hidden="true" />
            {locating ? 'Getting location…' : 'Use my current location'}
          </button>

          <button type="submit" className="btn btn-primary" disabled={routeLoading}>
            <Route size={16} aria-hidden="true" />
            {routeLoading ? 'Planning route…' : 'Plan route'}
          </button>
        </div>

        {locationNotice && (
          <p className="partner-alert" role="status">
            {locationNotice}
          </p>
        )}

        {formError && (
          <p className="partner-alert" role="alert">
            {formError}
          </p>
        )}
      </form>

      {activeJourney && (
        <div className="partner-panel" role="status">
          <strong>Route summary</strong>
          <p>
            From: {activeJourney.start.label} → To: {activeJourney.destination.label}
          </p>
          {routeLoading && <p>Calculating driving route…</p>}
          {route && !routeLoading && (
            <p>
              Distance: <strong>{formatDistance(route.distanceMeters)}</strong> · Estimated travel time:{' '}
              <strong>{formatDuration(route.durationSeconds)}</strong>
            </p>
          )}
          {routeError && !routeLoading && (
            <div>
              <p role="alert">{routeError}</p>
              <button
                type="button"
                className="btn btn-outline"
                onClick={() => void fetchRouteWithTimeout(activeJourney.start, activeJourney.destination)}
              >
                <RefreshCw size={15} aria-hidden="true" /> Retry
              </button>
            </div>
          )}
        </div>
      )}

      <div className="partner-panel platform-map">
        <StationMap
          stations={mapStations}
          selected={selectedStationId}
          onSelect={(id) => setSelectedStationId(id)}
          route={route}
          startMarker={activeJourney?.start.coords ?? null}
          endMarker={activeJourney?.destination.coords ?? null}
        />
      </div>

      {route && (
        <div className="partner-panel">
          <div className="section-title">
            <div>
              <h2>Charging stations along your route</h2>
              <p>
                {stationsLoading
                  ? 'Loading stations…'
                  : `${nearbyStations.length} ${nearbyStations.length === 1 ? 'station' : 'stations'} within ${radiusKm} km of the route (ordered from start to destination).`}
              </p>
            </div>
            <div className="inline-actions">
              <label>
                Search radius
                <select
                  value={radiusKm}
                  onChange={(e) => setRadiusKm(Number(e.target.value))}
                >
                  {RADIUS_OPTIONS.map((km) => (
                    <option key={km} value={km}>
                      {km} km
                    </option>
                  ))}
                </select>
              </label>

              <label className="workspace-check">
                <input
                  type="checkbox"
                  checked={onlyAvailable}
                  onChange={(e) => setOnlyAvailable(e.target.checked)}
                />
                Only available
              </label>
            </div>
          </div>

          {stationsError && (
            <div className="partner-alert" role="alert">
              <p>{stationsError}</p>
              <button type="button" className="btn btn-outline" onClick={() => void loadStations()}>
                Retry stations
              </button>
            </div>
          )}

          {!stationsLoading && !stationsError && nearbyStations.length === 0 && (
            <div className="workspace-empty">
              <h3>No charging stations found within {radiusKm} km</h3>
              <p>
                {onlyAvailable
                  ? 'Try turning off "Only available" or increasing the search radius to 5 km.'
                  : 'Try increasing the search radius to 5 km or checking another route.'}
              </p>
            </div>
          )}

          {!stationsLoading && nearbyStations.length > 0 && (
            <ul>
              {nearbyStations.map((item, index) => (
                <li
                  key={item.station.id}
                  data-selected={selectedStationId === item.station.id ? 'true' : 'false'}
                >
                  <div>
                    <strong>
                      {index + 1}. {item.station.name}
                    </strong>
                    <p>
                      {item.distanceOffRouteKm.toFixed(2)} km off route · Status: {item.statusLabel}
                    </p>
                    <p>
                      Connectors:{' '}
                      {item.connectors.length > 0 ? item.connectors.join(', ') : 'Not listed'}
                    </p>
                  </div>
                  <div className="inline-actions">
                    <button
                      type="button"
                      className="btn btn-outline"
                      onClick={() => setSelectedStationId(item.station.id)}
                    >
                      Highlight on map
                    </button>
                    <Link href={item.detailsHref} className="btn btn-primary">
                      Station details
                    </Link>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}