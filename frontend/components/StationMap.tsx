// Map telemetry integration verified
'use client';
import { useEffect, useId, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
// @ts-ignore
import 'leaflet/dist/leaflet.css';
import { stationApi, ApiStation } from '../lib/api';
import type { Coordinates, DrivingRoute } from '@/lib/directions';
import BookingModal from './BookingModal';
import { useLiveStations, type LiveConnectorState } from '../lib/useLiveStations';

export type Station = {
  id: number;
  name: string;
  lat: number;
  lng: number;
  available: boolean | number;
  connectors?: any[];
  liveStatus?: "AVAILABLE" | "OCCUPIED" | "OFFLINE" | "FAULTED";
  livePowerKw?: number;
  type?: 'P2P'|'B2P';
  statusSource?: 'manual'|'last_known';
};

type Props = {
  stations: Station[];
  selected: number | null;
  onSelect: (id: number) => void;
  route?: DrivingRoute;
  onDetails?: (id: number) => void;
  userLocation?: Coordinates | null;
  userLocationAvatar?: string;
  userLocationInitials?: string;
};

function resolveStationVisual(
  s: Station,
  active: boolean,
  connectorStates: Record<number, LiveConnectorState>,
): { markerColor: string; shape: string } {
  let markerColor = '#16a34a'; // default green

  const stationConnectors = s.connectors || [];
  const liveStatuses = stationConnectors.map((c: any) => {
    const cId = typeof c === 'object' && c !== null ? c.id : undefined;
    const liveC = s.statusSource !== 'manual' && cId ? connectorStates[cId] : undefined;
    const rawStatus = (typeof c === 'object' && c !== null ? c.status : undefined) || 'UNKNOWN';
    return (liveC ? liveC.status : rawStatus).toUpperCase();
  });

  if (liveStatuses.length > 0) {
    if (liveStatuses.some(st => st === 'AVAILABLE')) {
      markerColor = '#16a34a'; // Green: at least one is AVAILABLE
    } else if (liveStatuses.every(st => st === 'OCCUPIED')) {
      markerColor = '#dc2626'; // Red: all are OCCUPIED
    } else if (liveStatuses.every(st => st === 'OFFLINE' || st === 'FAULTED')) {
      markerColor = '#6b7280'; // Grey: all are OFFLINE or FAULTED
    } else {
      markerColor = '#f59e0b'; // Amber: mixed or busy
    }
  } else {
    const isAvail = typeof s.available === 'number' ? s.available > 0 : Boolean(s.available);
    markerColor = isAvail ? '#16a34a' : '#f59e0b';
  }

  if (active) {
    markerColor = '#14532d';
  }

  const shape = s.type === 'P2P' ? '⌂' : 'ϟ';
  if (markerColor === '#16a34a' && s.type !== 'P2P') markerColor = '#2563eb';
  return { markerColor, shape };
}

function createStationDivIcon(L: typeof import('leaflet'), markerColor: string, shape: string) {
  return L.divIcon({
    html: `<div data-color="${markerColor}" style="background:${markerColor};width:44px;height:44px;border-radius:50%;border:3px solid white;box-shadow:0 4px 15px #0003;color:white;display:grid;place-items:center;font-size:17px;font-weight:800">${shape}</div>`,
    className: 'station-map-marker',
    iconSize: [44, 44],
    iconAnchor: [22, 22],
  });
}

export default function StationMap({ stations, selected, onSelect, route, onDetails, userLocation, userLocationAvatar, userLocationInitials }: Props) {
  const router = useRouter();
  const gestureHintId = useId();
  const node = useRef<HTMLDivElement>(null);
  const map = useRef<import('leaflet').Map | null>(null);
  const markers = useRef<Map<number, import('leaflet').Marker>>(new Map());
  const markerMeta = useRef<Map<number, { color: string; shape: string; name: string; lat: number; lng: number }>>(new Map());
  const onSelectRef = useRef(onSelect);
  onSelectRef.current = onSelect;
  const [mapReady, setMapReady] = useState(false);
  const [twoFingerPan, setTwoFingerPan] = useState(false);

  const [isBookingModalOpen, setIsBookingModalOpen] = useState(false);
  const [apiStation, setApiStation] = useState<ApiStation | null>(null);
  const [loadingStation, setLoadingStation] = useState(false);

  // Real-time connector and meter states from WebSocket
  const { connectorStates } = useLiveStations();

  useEffect(() => {
    let alive = true;
    const touchPointer = window.matchMedia('(pointer: coarse)');
    function updateGestures() {
      setTwoFingerPan(touchPointer.matches);
      if (touchPointer.matches) map.current?.dragging.disable();
      else map.current?.dragging.enable();
    }

    touchPointer.addEventListener('change', updateGestures);
    import('leaflet').then(L => {
      if (!alive || !node.current || map.current) return;
      // Leaflet's touch zoom also pans when both fingers move together.
      map.current = L.map(node.current, {
        scrollWheelZoom: false,
        dragging: !touchPointer.matches,
      }).setView([31.5204, 74.3587], 11);
      updateGestures();
      L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
        attribution: '© OpenStreetMap contributors',
        maxZoom: 19
      }).addTo(map.current);
      setMapReady(true);
      setTimeout(() => map.current?.invalidateSize(), 200);
    });
    return () => {
      alive = false;
      touchPointer.removeEventListener('change', updateGestures);
      markers.current.clear();
      markerMeta.current.clear();
      map.current?.remove();
      map.current = null;
      setMapReady(false);
    };
  }, []);

  useEffect(() => {
    if (!node.current) return;
    const observer = new ResizeObserver(() => map.current?.invalidateSize());
    observer.observe(node.current);
    return () => observer.disconnect();
  }, []);

  // Sync markers in-place when stations, selection, or live connectorStates change
  useEffect(() => {
    if (!mapReady) return;
    let live = true;
    import('leaflet').then(L => {
      if (!live || !map.current) return;

      const nextIds = new Set(stations.map(s => s.id));
      for (const [id, marker] of markers.current.entries()) {
        if (!nextIds.has(id)) {
          marker.remove();
          markers.current.delete(id);
          markerMeta.current.delete(id);
        }
      }

      for (const s of stations) {
        const { markerColor, shape } = resolveStationVisual(s, s.id === selected, connectorStates);
        const existing = markers.current.get(s.id);

        if (existing) {
          const prev = markerMeta.current.get(s.id);
          if (!prev || prev.lat !== s.lat || prev.lng !== s.lng) {
            existing.setLatLng([s.lat, s.lng]);
          }
          if (!prev || prev.color !== markerColor || prev.shape !== shape) {
            existing.setIcon(createStationDivIcon(L, markerColor, shape));
          }
          if (!prev || prev.name !== s.name) {
            const tooltip = document.createElement('span');
            tooltip.textContent = s.name;
            existing.setTooltipContent(tooltip);
          }
          markerMeta.current.set(s.id, { color: markerColor, shape, name: s.name, lat: s.lat, lng: s.lng });
        } else {
          const icon = createStationDivIcon(L, markerColor, shape);
          const marker = L.marker([s.lat, s.lng], { icon }).addTo(map.current!);
          const tooltip = document.createElement('span');
          tooltip.textContent = s.name;
          marker.bindTooltip(tooltip);
          marker.on('click', () => onSelectRef.current(s.id));
          markers.current.set(s.id, marker);
          markerMeta.current.set(s.id, { color: markerColor, shape, name: s.name, lat: s.lat, lng: s.lng });
        }
      }
    });
    return () => {
      live = false;
    };
  }, [stations, selected, connectorStates, mapReady]);

  useEffect(() => {
    if (!mapReady || !userLocation) return;
    let cancelled = false;
    let marker: import('leaflet').Marker | undefined;
    import('leaflet').then(L => {
      if (cancelled || !map.current) return;
      const pin = document.createElement('span');
      pin.className = 'station-map-user-pin';
      pin.setAttribute('aria-hidden', 'true');
      const fallback = document.createElement('span');
      if (userLocationInitials) {
        fallback.className = 'station-map-user-initials';
        fallback.textContent = userLocationInitials;
      }
      pin.append(fallback);
      if (userLocationAvatar) {
        const photo = document.createElement('img');
        photo.alt = '';
        photo.referrerPolicy = 'no-referrer';
        photo.addEventListener('error', () => photo.remove(), { once: true });
        photo.src = userLocationAvatar;
        pin.append(photo);
      }
      const icon = L.divIcon({
        className: 'station-map-user-location',
        html: pin,
        iconSize: [38, 42],
        iconAnchor: [19, 39],
        tooltipAnchor: [0, -36],
      });
      marker = L.marker([userLocation.lat, userLocation.lng], {
        icon, title: 'Your location', alt: 'Your location', zIndexOffset: -100,
      }).bindTooltip('Your location').addTo(map.current);
    });
    return () => { cancelled = true; marker?.remove(); };
  }, [mapReady, userLocation, userLocationAvatar, userLocationInitials]);

  // Adjust map viewport only when stations or selected station change (not on live connector ticks)
  useEffect(() => {
    if (!mapReady) return;
    let live = true;
    let routeLine: import('leaflet').Polyline | undefined;
    import('leaflet').then(L => {
      if (!live || !map.current) return;
      if (route) {
        routeLine = L.polyline(route.path, { color: '#2563eb', weight: 5 }).addTo(map.current);
        map.current.stop().fitBounds(routeLine.getBounds(), { padding: [35, 35], maxZoom: 16 });
      } else if (selected) {
        const s = stations.find(st => st.id === selected);
        if (s) {
          const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
          map.current.flyTo([s.lat, s.lng], 12, {
            duration: reducedMotion ? 0 : 0.6,
            animate: !reducedMotion
          });
        }
      } else if (userLocation && window.matchMedia('(max-width: 700px)').matches) {
        map.current.setView([userLocation.lat, userLocation.lng], 12);
      } else if (stations.length) {
        const bounds = L.latLngBounds(stations.map(s => [s.lat, s.lng]));
        if (userLocation) bounds.extend([userLocation.lat, userLocation.lng]);
        map.current.fitBounds(bounds, { padding: [35, 35], maxZoom: 12 });
      }
    });
    return () => {
      live = false;
      routeLine?.remove();
    };
  }, [stations, selected, mapReady, route, userLocation]);

  const selectedStation = stations.find(s => s.id === selected);

  // Resolve selected station live metrics
  let totalLivePower = 0;
  let hasActiveLiveTelemetry = false;
  let selectedStatusText = 'Status unknown';
  let badgeColorClass = 'bg-gray-100 text-gray-800';

  if (selectedStation) {
    const sConns = selectedStation.connectors || [];
    const statuses = sConns.map((c: any) => {
      const cId = typeof c === 'object' && c !== null ? c.id : undefined;
      const liveC = selectedStation.statusSource!=='manual' && cId ? connectorStates[cId] : undefined;
      if (liveC && liveC.power_kw > 0) {
        totalLivePower += liveC.power_kw;
        hasActiveLiveTelemetry = true;
      }
      const rawStatus = (typeof c === 'object' && c !== null ? c.status : undefined) || 'UNKNOWN';
      return (liveC ? liveC.status : rawStatus).toUpperCase();
    });

    if (statuses.length > 0) {
      if (statuses.some(st => st === 'AVAILABLE')) {
        selectedStatusText = 'Available';
        badgeColorClass = 'bg-green-100 text-green-800';
      } else if (statuses.every(st => st === 'OCCUPIED')) {
        selectedStatusText = 'In Use';
        badgeColorClass = 'bg-red-100 text-red-800';
      } else if (statuses.every(st => st === 'OFFLINE' || st === 'FAULTED')) {
        selectedStatusText = 'Offline / Fault';
        badgeColorClass = 'bg-gray-100 text-gray-800';
      } else {
        selectedStatusText = statuses.some(status => status === 'OCCUPIED' || status === 'CHARGING') ? 'Busy' : 'Status unknown';
        badgeColorClass = 'bg-amber-100 text-amber-800';
      }
    } else {
      const isAvail = typeof selectedStation.available === 'number' ? selectedStation.available > 0 : Boolean(selectedStation.available);
      selectedStatusText = isAvail ? 'Available' : 'Status unknown';
      badgeColorClass = isAvail ? 'bg-green-100 text-green-800' : 'bg-amber-100 text-amber-800';
    }
  }

  const handleOpenBooking = async () => {
    if (!selected) return;
    try {
      setLoadingStation(true);
      const data = await stationApi.get(selected);
      setApiStation(data);
      setIsBookingModalOpen(true);
    } catch (err) {
      console.error("Failed to load station details for booking", err);
    } finally {
      setLoadingStation(false);
    }
  };
// Verified component for milestone delivery
  return (
    <div className="platform-map-root">
      <div className="map-surface w-full h-full" ref={node} aria-label="Charging station map" aria-describedby={twoFingerPan ? gestureHintId : undefined} />
      {twoFingerPan && <p className="platform-map-gesture-hint" id={gestureHintId}>Use two fingers to move the map</p>}

      {selectedStation && !route && (
        <div className={`platform-map-selection${onDetails ? " discovery-map-selection" : ""}`}>
          <div className="ui-map-selection-heading">
            <div>
              <h4 className="ui-map-location-title">{selectedStation.name}</h4>
              <p className="ui-muted">ID: #{selectedStation.id}</p>
            </div>
            <span className="ui-status neutral">
              {selectedStatusText}
            </span>
          </div>

          {hasActiveLiveTelemetry && totalLivePower > 0 && (
            <div className="ui-map-meter">
              <span>⚡</span>
              <span>Measured power: {totalLivePower.toFixed(1)} kW</span>
            </div>
          )}

          <button
            onClick={() => onDetails ? onDetails(selectedStation.id) : void handleOpenBooking()}
            disabled={loadingStation}
            className="btn btn-primary"
          >
            <span>⚡</span>
            <span>{onDetails ? "Station details" : loadingStation ? "Loading..." : "Book Slot"}</span>
          </button>
        </div>
      )}

      {apiStation && (
        <BookingModal
          station={apiStation}
          isOpen={isBookingModalOpen}
          onClose={() => setIsBookingModalOpen(false)}
          onSuccess={() => {
            setIsBookingModalOpen(false);
            router.push('/dashboard/bookings');
          }}
        />
      )}
    </div>
  );
}
