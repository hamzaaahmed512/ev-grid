import type { ApiStation } from './api';
import type { Coordinates, DrivingRoute } from './directions';
import { distanceKm, reportedAvailability, stationCoordinates } from './discovery';

// Default maximum distance (in kilometers) a station can be from the route line.
export const DEFAULT_ROUTE_RADIUS_KM = 2;

export interface RouteStationMatch {
  station: ApiStation;
  distanceOffRouteKm: number;
  alongRouteKm: number;
  statusLabel: string;
  connectors: string[];
  detailsHref: string;
}

/**
 * Converts a [lat, lng] pair from the route path into a Coordinates object.
 */
function pointFromTuple(tuple: [number, number]): Coordinates {
  return { lat: tuple[0], lng: tuple[1] };
}

/**
 * Computes the shortest distance (in km) from a point P to line segment A-B
 * using equirectangular projection around segment A, then exact Haversine distance
 * to the closest point on the segment.
 */
export function pointToSegmentDistanceKm(
  point: Coordinates,
  segStart: Coordinates,
  segEnd: Coordinates,
): { distanceKm: number; closest: Coordinates; fractionAlongSegment: number } {
  const latScale = 111.32;
  const meanLatRad = ((segStart.lat + segEnd.lat) * 0.5) * (Math.PI / 180);
  const lngScale = 111.32 * Math.cos(meanLatRad);

  const ax = (segStart.lng - segStart.lng) * lngScale;
  const ay = (segStart.lat - segStart.lat) * latScale;
  const bx = (segEnd.lng - segStart.lng) * lngScale;
  const by = (segEnd.lat - segStart.lat) * latScale;
  const px = (point.lng - segStart.lng) * lngScale;
  const py = (point.lat - segStart.lat) * latScale;

  const abx = bx - ax;
  const aby = by - ay;
  const abLenSq = abx * abx + aby * aby;

  let t = 0;
  if (abLenSq > 0) {
    t = ((px - ax) * abx + (py - ay) * aby) / abLenSq;
    t = Math.max(0, Math.min(1, t));
  }

  const closest: Coordinates = {
    lat: segStart.lat + t * (segEnd.lat - segStart.lat),
    lng: segStart.lng + t * (segEnd.lng - segStart.lng),
  };

  return {
    distanceKm: distanceKm(point, closest),
    closest,
    fractionAlongSegment: t,
  };
}

/**
 * Computes the minimum distance (in km) from a coordinate to a route polyline,
 * along with how far along the route (in km from start) the closest point lies.
 */
export function distanceToRouteKm(
  point: Coordinates,
  routePath: readonly [number, number][],
): { distanceOffRouteKm: number; alongRouteKm: number } | null {
  if (!Array.isArray(routePath) || routePath.length < 2) return null;

  let minOffRoute = Infinity;
  let bestAlongKm = 0;
  let cumulativeRouteKm = 0;

  for (let i = 0; i < routePath.length - 1; i += 1) {
    const segStart = pointFromTuple(routePath[i]);
    const segEnd = pointFromTuple(routePath[i + 1]);
    const segmentLengthKm = distanceKm(segStart, segEnd);

    const { distanceKm: offKm, fractionAlongSegment } = pointToSegmentDistanceKm(
      point,
      segStart,
      segEnd,
    );

    if (offKm < minOffRoute) {
      minOffRoute = offKm;
      bestAlongKm = cumulativeRouteKm + fractionAlongSegment * segmentLengthKm;
    }

    cumulativeRouteKm += segmentLengthKm;
  }

  if (!Number.isFinite(minOffRoute)) return null;
  return { distanceOffRouteKm: minOffRoute, alongRouteKm: bestAlongKm };
}

/**
 * Returns unique connector type names for a station.
 */
function stationConnectorTypes(station: ApiStation): string[] {
  const seen = new Set<string>();
  for (const connector of station.connectors ?? []) {
    const label = String(connector?.connector_type ?? '').trim();
    if (label) seen.add(label);
  }
  return Array.from(seen);
}

/**
 * Returns the station availability label using existing status logic.
 */
function stationAvailabilityLabel(station: ApiStation): string {
  const statuses = (station.connectors ?? [])
    .map(connector => String(connector?.status ?? '').toUpperCase())
    .filter(Boolean);
  if (!statuses.length && station.status) {
    statuses.push(String(station.status).toUpperCase());
  }
  return reportedAvailability(statuses);
}

/**
 * Filters stations within `maxRadiusKm` of the driving route and sorts them
 * in the order they appear along the route (nearest to starting point first).
 */
export function stationsNearRoute(
  stations: readonly ApiStation[],
  route: DrivingRoute | undefined,
  maxRadiusKm: number = DEFAULT_ROUTE_RADIUS_KM,
  onlyAvailable: boolean = false,
): RouteStationMatch[] {
  if (!route || !Array.isArray(route.path) || route.path.length < 2) return [];

  const matches: RouteStationMatch[] = [];

  for (const station of stations) {
    const coords = stationCoordinates(station);
    if (!coords) continue;

    const metrics = distanceToRouteKm(coords, route.path);
    if (!metrics) continue;

    if (metrics.distanceOffRouteKm <= maxRadiusKm) {
      const statusLabel = stationAvailabilityLabel(station);
      if (onlyAvailable && statusLabel !== 'Available') continue;

      matches.push({
        station,
        distanceOffRouteKm: metrics.distanceOffRouteKm,
        alongRouteKm: metrics.alongRouteKm,
        statusLabel,
        connectors: stationConnectorTypes(station),
        detailsHref: `/?section=Find+Chargers&station=${encodeURIComponent(String(station.id))}`,
      });
    }
  }

  matches.sort((a, b) => {
    if (a.alongRouteKm !== b.alongRouteKm) return a.alongRouteKm - b.alongRouteKm;
    return a.distanceOffRouteKm - b.distanceOffRouteKm;
  });

  return matches;
}