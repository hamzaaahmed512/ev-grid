import type { ApiStation } from './api';
export const connectorKey = (value: string) => value.toLowerCase().replace(/[\s_-]/g, '');
export type DiscoveryFilters = { query: string; city: string; kind: string; charging: string; connector: string; minPower: number; maxPrice: number | null; available: boolean; minRating: number; amenity: string };
export function filterLocations(stations: ApiStation[], filters: DiscoveryFilters) {
  return stations.filter(station => {
    const ports = station.connectors || [];
    const search = `${station.name} ${station.city || ''} ${station.address || ''}`.toLowerCase();
    return (!filters.query || search.includes(filters.query.toLowerCase())) && (!filters.city || station.city === filters.city) && (!filters.kind || station.type === filters.kind) &&
      (!filters.minRating || (station.rating || 0) >= filters.minRating) && (!filters.amenity || station.amenities?.includes(filters.amenity)) &&
      ((!filters.charging&&!filters.connector&&!filters.minPower&&filters.maxPrice===null&&!filters.available) || ports.some(port => (!filters.charging || port.charging_type === filters.charging) && (!filters.connector || connectorKey(port.connector_type) === connectorKey(filters.connector)) &&
        Number(port.max_power_kw) >= filters.minPower && (filters.maxPrice === null || port.price_per_kwh != null && Number(port.price_per_kwh) <= filters.maxPrice) && (!filters.available || port.status === 'AVAILABLE')));
  });
}
export function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const radians = (v: number) => v * Math.PI / 180;
  const h = Math.sin(radians(b.lat-a.lat)/2)**2 + Math.cos(radians(a.lat))*Math.cos(radians(b.lat))*Math.sin(radians(b.lng-a.lng)/2)**2;
  return 6371 * 2 * Math.atan2(Math.sqrt(h),Math.sqrt(Math.max(0,1-h)));
}

export function rankLocationsByDistance(stations: ApiStation[], origin: { lat: number; lng: number } | null) {
  const results = stations.map(station => {
    const { latitude, longitude } = station;
    if (!origin || latitude == null || longitude == null) return { station, distance: null };
    const lat = Number(latitude);
    const lng = Number(longitude);
    const valid = Number.isFinite(lat) && Number.isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
    return { station, distance: valid ? distanceKm(origin, { lat, lng }) : null };
  });
  if (origin) results.sort((a, b) => (a.distance ?? Infinity) - (b.distance ?? Infinity));
  return results;
}
