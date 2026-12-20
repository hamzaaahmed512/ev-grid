import type { ApiStation } from './api';
export const connectorKey = (value: string) => value.toLowerCase().replace(/[\s_-]/g, '');
export type DiscoveryFilters = { query: string; city: string; kind: string; charging: string; connector: string; minPower: number; maxPrice: number | null; available: boolean; minRating: number; amenity: string };
export type DiscoverySort = 'nearest' | 'price' | 'power' | 'rating';

export function reportedAvailability(statuses: readonly string[]) {
  if (statuses.includes('AVAILABLE')) return 'Available';
  if (statuses.includes('OCCUPIED') || statuses.includes('CHARGING')) return 'Busy';
  if (statuses.length && statuses.every(status => ['OFFLINE', 'FAULTED', 'DISABLED', 'MAINTENANCE'].includes(status))) return 'Offline';
  return 'Status unknown';
}

export function matchingPorts(station: ApiStation, filters: DiscoveryFilters) {
  const connector = connectorKey(filters.connector);
  return (station.connectors ?? []).filter(port =>
    (!filters.charging || port.charging_type === filters.charging)
    && (!connector || connectorKey(port.connector_type) === connector)
    && (!filters.minPower || Number(port.max_power_kw) >= filters.minPower)
    && (filters.maxPrice === null || port.price_per_kwh != null && Number(port.price_per_kwh) <= filters.maxPrice)
    && (!filters.available || port.status === 'AVAILABLE'));
}

export function filterLocations(stations: ApiStation[], filters: DiscoveryFilters) {
  const query = filters.query.trim().toLowerCase();
  const filtersEquipment = Boolean(filters.charging || filters.connector || filters.minPower
    || filters.maxPrice !== null || filters.available);
  return stations.filter(station => {
    const search = `${station.name} ${station.city || ''} ${station.address || ''}`.toLowerCase();
    return (!query || search.includes(query)) && (!filters.city || station.city === filters.city)
      && (!filters.kind || station.type === filters.kind)
      && (!filters.minRating || (station.rating || 0) >= filters.minRating)
      && (!filters.amenity || station.amenities?.includes(filters.amenity))
      && (!filtersEquipment || matchingPorts(station, filters).length > 0);
  });
}

export function discoveryResults(
  stations: ApiStation[], filters: DiscoveryFilters, origin: Parameters<typeof rankLocationsByDistance>[1],
  sort: DiscoverySort,
) {
  const rows = rankLocationsByDistance(filterLocations(stations, filters), origin).map(row => {
    const ports = matchingPorts(row.station, filters);
    const prices = ports.flatMap(port => {
      const price = Number(port.price_per_kwh);
      return port.price_per_kwh != null && Number.isFinite(price) && price >= 0 ? [price] : [];
    });
    const power = ports.reduce((maximum, port) => {
      const value = Number(port.max_power_kw);
      return Number.isFinite(value) ? Math.max(maximum, value) : maximum;
    }, 0);
    return { ...row, ports, price: prices.length ? Math.min(...prices) : null, power };
  });
  // Stable sorting keeps the nearest-first order for tied values.
  if (sort === 'price') rows.sort((a, b) => (a.price ?? Infinity) - (b.price ?? Infinity));
  if (sort === 'power') rows.sort((a, b) => b.power - a.power);
  if (sort === 'rating') rows.sort((a, b) =>
    (b.station.review_count ? b.station.rating ?? 0 : 0) - (a.station.review_count ? a.station.rating ?? 0 : 0));
  return rows;
}

export function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const radians = (v: number) => v * Math.PI / 180;
  const h = Math.sin(radians(b.lat-a.lat)/2)**2 + Math.cos(radians(a.lat))*Math.cos(radians(b.lat))*Math.sin(radians(b.lng-a.lng)/2)**2;
  return 6371 * 2 * Math.atan2(Math.sqrt(h),Math.sqrt(Math.max(0,1-h)));
}

export function rankLocationsByDistance(stations: ApiStation[], origin: { lat: number; lng: number } | null) {
  const results = stations.map(station => {
    const coordinates = stationCoordinates(station);
    return { station, distance: origin && coordinates ? distanceKm(origin, coordinates) : null };
  });
  if (origin) results.sort((a, b) => (a.distance ?? Infinity) - (b.distance ?? Infinity));
  return results;
}

export function stationCoordinates({ latitude, longitude }: Pick<ApiStation, 'latitude' | 'longitude'>) {
  if (latitude == null || longitude == null) return null;
  const lat = Number(latitude);
  const lng = Number(longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180)
    return null;
  return { lat, lng };
}

export function drivingDestination(station: Pick<ApiStation, 'latitude' | 'longitude' | 'approximate_location'>) {
  // Private-host listings can still provide a usable map coordinate. Keep the
  // coordinate validation, but do not hide Directions solely because the
  // listing is marked approximate; the map and route API can handle it.
  return stationCoordinates(station);
}
