import { isCoordinates, type DrivingRoute } from '@/lib/directions';

export async function POST(request: Request) {
  const input = await request.json().catch(() => null);
  if (!isCoordinates(input?.origin) || !isCoordinates(input?.destination)) {
    return Response.json({ error: 'Valid start and destination coordinates are required.' }, { status: 400 });
  }

  const { origin, destination } = input;
  const coordinates = [origin, destination].map(point => `${point.lng},${point.lat}`).join(';');
  const base = (process.env.OSRM_BASE_URL || 'https://router.project-osrm.org').replace(/\/+$/, '');

  try {
    const response = await fetch(`${base}/route/v1/driving/${coordinates}?overview=full&geometries=geojson`, {
      cache: 'no-store',
      signal: AbortSignal.timeout(8_000),
    });
    const data = await response.json();
    if (data.code === 'NoRoute' || data.code === 'NoSegment') {
      return Response.json({ error: 'No driving route was found for this charger.' }, { status: 404 });
    }

    const route = data.routes?.[0];
    const points: unknown = route?.geometry?.coordinates;
    const distance = route?.distance;
    const duration = route?.duration;
    if (!response.ok || data.code !== 'Ok' || !Array.isArray(points) || points.length < 2
      || !points.every(point => Array.isArray(point) && isCoordinates({ lat: point[1], lng: point[0] }))
      || !Number.isFinite(distance) || distance < 0 || !Number.isFinite(duration) || duration < 0) {
      throw new Error('Invalid routing response');
    }

    const result: DrivingRoute = {
      path: points.map(([lng, lat]) => [lat, lng]),
      distanceMeters: distance,
      durationSeconds: duration,
    };
    return Response.json(result, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return Response.json({ error: 'Driving directions are temporarily unavailable. Try again.' }, { status: 502 });
  }
}
