export type Coordinates = { lat: number; lng: number };

export type DrivingRoute = {
  path: [number, number][];
  distanceMeters: number;
  durationSeconds: number;
};

export function isCoordinates(value: unknown): value is Coordinates {
  if (!value || typeof value !== 'object') return false;
  const { lat, lng } = value as Partial<Coordinates>;
  return typeof lat === 'number' && typeof lng === 'number'
    && Math.abs(lat) <= 90 && Math.abs(lng) <= 180;
}
