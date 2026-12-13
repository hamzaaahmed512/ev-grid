// Map telemetry integration verified
'use client';
import { useEffect, useId, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Image from 'next/image';
import { ArrowDown, ArrowLeft, ArrowRight, ArrowUp, House, PlugZap, X, Zap } from 'lucide-react';
// @ts-ignore
import 'leaflet/dist/leaflet.css';
import { stationApi, ApiStation } from '../lib/api';
import type { Coordinates, DrivingRoute } from '@/lib/directions';
import BookingModal from './BookingModal';
import { useLiveStations, type LiveConnectorState } from '../lib/useLiveStations';
import { reportedAvailability } from '@/lib/discovery';
import styles from './StationMap.module.css';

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
  photo?: string | null;
  price?: number | null;
};

type Props = {
  stations: Station[];
  selected: number | null;
  onSelect: (id: number) => void;
  route?: DrivingRoute;
  onDetails?: (id: number) => void;
  onDismiss?: () => void;
  userLocation?: Coordinates | null;
  userLocationAvatar?: string;
  userLocationInitials?: string;
  startMarker?: Coordinates | null;
  endMarker?: Coordinates | null;
};

type MarkerMeta = {
  color: string;
  shape: string;
  name: string;
  lat: number;
  lng: number;
  active: boolean;
};

function stationStatus(station: Station, connectorStates: Record<number, LiveConnectorState>) {
  const statuses = (station.connectors ?? []).map(connector =>
    (station.statusSource !== 'manual' ? connectorStates[connector?.id]?.status : undefined)
      ?? connector?.status ?? 'UNKNOWN',
  ).map(status => status.toUpperCase());
  if (!statuses.length && station.available) return 'Available';
  return reportedAvailability(statuses);
}

function createStationDivIcon(L: typeof import('leaflet'), color: string, shape: string, selected: boolean) {
  const pin = document.createElement('span');
  pin.className = styles.pin;
  pin.dataset.color = color;
  pin.dataset.shape = shape;
  pin.dataset.selected = String(selected);
  pin.style.setProperty('--pin-color', color);
  const icon = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  icon.setAttribute('viewBox', '0 0 24 24');
  icon.setAttribute('width', '22');
  icon.setAttribute('height', '22');
  icon.setAttribute('fill', 'none');
  icon.setAttribute('stroke', 'currentColor');
  icon.setAttribute('stroke-width', '2');
  icon.setAttribute('stroke-linecap', 'round');
  icon.setAttribute('stroke-linejoin', 'round');
  icon.setAttribute('aria-hidden', 'true');
  const paths = shape === 'host'
    ? ['m3 10 9-7 9 7', 'M5 9v11h14V9', 'M9 20v-7h6v7']
    : ['M12 22v-5', 'M9 8V2', 'M15 8V2', 'M7 8h10v5a5 5 0 0 1-10 0V8Z'];
  for (const d of paths) {
    const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
    path.setAttribute('d', d);
    icon.append(path);
  }
  pin.append(icon);
  return L.divIcon({ html: pin, className: 'station-map-marker', iconSize: [44, 44], iconAnchor: [22, 22] });
}

function createEndpointIcon(L: typeof import('leaflet'), text: string, background: string) {
  const el = document.createElement('span');
  el.textContent = text;
  el.style.cssText = `display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;border-radius:999px;background:${background};color:#fff;font-weight:700;font-size:12px;border:2px solid #fff;box-shadow:0 2px 6px rgba(0,0,0,0.3);`;
  return L.divIcon({ html: el, className: 'journey-endpoint-marker', iconSize: [28, 28], iconAnchor: [14, 14] });
}

const markerColors = {
  Available: '#087348',
  Busy: '#9d5b0c',
  Offline: '#64748b',
  'Status unknown': '#64748b',
} as const;

const panControls = [
  { label: 'Pan map left', Icon: ArrowLeft, offset: [-120, 0] },
  { label: 'Pan map up', Icon: ArrowUp, offset: [0, -120] },
  { label: 'Pan map down', Icon: ArrowDown, offset: [0, 120] },
  { label: 'Pan map right', Icon: ArrowRight, offset: [120, 0] },
] as const;

export default function StationMap({ stations, selected, onSelect, route, onDetails, onDismiss, userLocation, userLocationAvatar, userLocationInitials, startMarker, endMarker }: Props) {
  const router = useRouter();
  const gestureHintId = useId();
  const node = useRef<HTMLDivElement>(null);
  const map = useRef<import('leaflet').Map | null>(null);
  const markers = useRef(new Map<number, import('leaflet').Marker>());
  const markerMeta = useRef(new Map<number, MarkerMeta>());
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
      const animate = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      map.current = L.map(node.current, {
        scrollWheelZoom: false,
        dragging: !touchPointer.matches,
        zoomAnimation: animate,
        fadeAnimation: animate,
        markerZoomAnimation: animate,
        inertia: animate,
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
        const status = stationStatus(s, connectorStates);
        const markerColor = markerColors[status];
        const shape = s.type === 'P2P' ? 'host' : s.type === 'B2P' ? 'commercial' : 'other';
        const active = s.id === selected;
        const typeLabel = shape === 'host' ? 'Private host' : shape === 'commercial' ? 'Commercial station' : 'Charging location';
        const accessibleLabel = `${s.name}, ${typeLabel}, ${status}`;
        const existing = markers.current.get(s.id);

        if (existing) {
          const prev = markerMeta.current.get(s.id);
          if (!prev || prev.lat !== s.lat || prev.lng !== s.lng) {
            existing.setLatLng([s.lat, s.lng]);
          }
          if (!prev || prev.color !== markerColor || prev.shape !== shape || prev.active !== active) {
            existing.setIcon(createStationDivIcon(L, markerColor, shape, active));
          }
          if (!prev || prev.name !== s.name) {
            const tooltip = document.createElement('span');
            tooltip.textContent = s.name;
            existing.setTooltipContent(tooltip);
          }
          existing.getElement()?.setAttribute('aria-label', accessibleLabel);
          markerMeta.current.set(s.id, { color: markerColor, shape, name: s.name, lat: s.lat, lng: s.lng, active });
        } else {
          const icon = createStationDivIcon(L, markerColor, shape, active);
          const marker = L.marker([s.lat, s.lng], { icon }).addTo(map.current!);
          const tooltip = document.createElement('span');
          tooltip.textContent = s.name;
          marker.getElement()?.setAttribute('aria-label', accessibleLabel);
          marker.bindTooltip(tooltip);
          marker.on('click', () => onSelectRef.current(s.id));
          markers.current.set(s.id, marker);
          markerMeta.current.set(s.id, { color: markerColor, shape, name: s.name, lat: s.lat, lng: s.lng, active });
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

  // Draw start and destination markers for route planning
  useEffect(() => {
    if (!mapReady) return;
    let cancelled = false;
    let startPin: import('leaflet').Marker | undefined;
    let endPin: import('leaflet').Marker | undefined;
    import('leaflet').then(L => {
      if (cancelled || !map.current) return;
      if (startMarker) {
        startPin = L.marker([startMarker.lat, startMarker.lng], {
          icon: createEndpointIcon(L, 'A', '#16a34a'),
          title: 'Starting point',
        }).bindTooltip('Starting point').addTo(map.current);
      }
      if (endMarker) {
        endPin = L.marker([endMarker.lat, endMarker.lng], {
          icon: createEndpointIcon(L, 'B', '#dc2626'),
          title: 'Destination',
        }).bindTooltip('Destination').addTo(map.current);
      }
    });
    return () => {
      cancelled = true;
      startPin?.remove();
      endPin?.remove();
    };
  }, [mapReady, startMarker, endMarker]);

  // Adjust map viewport only when stations, selected station, or route changes
  useEffect(() => {
    if (!mapReady) return;
    let live = true;
    let routeLine: import('leaflet').Polyline | undefined;
    import('leaflet').then(L => {
      if (!live || !map.current) return;
      const animate = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (route) {
        routeLine = L.polyline(route.path, { color: '#2563eb', weight: 5 }).addTo(map.current);
        map.current.stop().fitBounds(routeLine.getBounds(), { padding: [35, 35], maxZoom: 16, animate });
      } else if (startMarker && endMarker) {
        const bounds = L.latLngBounds([[startMarker.lat, startMarker.lng], [endMarker.lat, endMarker.lng]]);
        map.current.stop().fitBounds(bounds, { padding: [35, 35], maxZoom: 15, animate });
      } else if (selected) {
        const s = stations.find(st => st.id === selected);
        if (s) {
          if (animate) map.current.flyTo([s.lat, s.lng], 12, { duration: 0.6 });
          else map.current.setView([s.lat, s.lng], 12, { animate: false });
        }
      } else if (userLocation && window.matchMedia('(max-width: 700px)').matches) {
        map.current.setView([userLocation.lat, userLocation.lng], 12, { animate });
      } else if (stations.length) {
        const bounds = L.latLngBounds(stations.map(s => [s.lat, s.lng]));
        if (userLocation) bounds.extend([userLocation.lat, userLocation.lng]);
        map.current.fitBounds(bounds, { padding: [35, 35], maxZoom: 12, animate });
      }
    });
    return () => {
      live = false;
      routeLine?.remove();
    };
  }, [stations, selected, mapReady, route, userLocation, startMarker, endMarker]);

  const selectedStation = stations.find(s => s.id === selected);

  const selectedStatus = selectedStation ? stationStatus(selectedStation, connectorStates) : null;
  const selectedType = selectedStation?.type === 'P2P' ? 'Private host'
    : selectedStation?.type === 'B2P' ? 'Commercial station' : 'Charging location';
  const livePower = selectedStation?.statusSource !== 'manual'
    ? (selectedStation?.connectors ?? []).reduce((total, connector) => {
      const power = connectorStates[connector?.id]?.power_kw;
      return total + (typeof power === 'number' && Number.isFinite(power) && power > 0 ? power : 0);
    }, 0)
    : 0;
  const [failedPhoto, setFailedPhoto] = useState<string | null>(null);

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

  return (
    <div className="platform-map-root">
      <div className="map-surface w-full h-full" ref={node} role="region" aria-label="Charging station map" aria-describedby={twoFingerPan ? gestureHintId : undefined} />
      <div className={styles.legend} role="group" aria-label="Map pin legend">
        <span><Zap size={13} aria-hidden="true" /> Commercial</span>
        <span><House size={13} aria-hidden="true" /> Private host</span>
      </div>
      {twoFingerPan && <p className="sr-only" id={gestureHintId}>Use two fingers or the map arrow buttons to move the map.</p>}
      <div className={styles.panControls} role="group" aria-label="Move map">
        {panControls.map(({ label, Icon, offset }) => <button key={label} type="button" aria-label={label} disabled={!mapReady}
          onClick={() => map.current?.panBy([offset[0], offset[1]], { animate: false })}>
          <Icon size={17} aria-hidden="true" />
        </button>)}
      </div>

      {selectedStation && !route && (
        <section className={styles.preview} aria-label="Selected charging station">
          <div className={styles.previewImage}>
            {selectedStation.photo && failedPhoto !== selectedStation.photo
              ? <Image src={selectedStation.photo} alt="" fill sizes="72px" onError={() => setFailedPhoto(selectedStation.photo ?? null)} />
              : <PlugZap size={22} aria-hidden="true" />}
          </div>
          <div className={styles.previewContent}>
            <small>{selectedType}</small>
            <strong>{selectedStation.name}</strong>
            <div className={styles.previewMeta}>
              <span className={styles.status} data-status={selectedStatus}>{selectedStatus}</span>
              {selectedStation.price != null && Number.isFinite(Number(selectedStation.price)) &&
                <span>PKR {Number(selectedStation.price).toLocaleString('en-PK')} / kWh</span>}
            </div>
            {livePower > 0 && <small>Measured power: {livePower.toFixed(1)} kW</small>}
          </div>
          {onDismiss && <button className={styles.dismiss} type="button" onClick={() => {
            markers.current.get(selectedStation.id)?.getElement()?.focus({ preventScroll: true });
            onDismiss();
          }} aria-label="Close station preview"><X size={18} aria-hidden="true" /></button>}
          <button type="button" onClick={() => onDetails ? onDetails(selectedStation.id) : void handleOpenBooking()}
            disabled={loadingStation} className={`btn btn-primary ${styles.details}`}>
            {onDetails ? 'Station details' : loadingStation ? 'Loading…' : 'Book slot'}
          </button>
        </section>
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
