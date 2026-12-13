'use client';

import { useState } from 'react';
import { CalendarClock, MapPin, Navigation, PlugZap, ShieldCheck } from 'lucide-react';
import type { ApiStation } from '@/lib/api';
import { drivingDestination } from '@/lib/discovery';
import { whatsappStationUrl } from '@/lib/public-site';
import StarRating from './StarRating';
import StationReviews from './StationReviews';

const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const statuses: Record<string, string> = {
  AVAILABLE: 'Available',
  OCCUPIED: 'Occupied',
  OFFLINE: 'Offline',
  FAULTED: 'Out of service',
};

type Props = {
  station: ApiStation;
  headingId?: string;
  distance?: number | null;
  onBook: () => void;
  onDirections: () => void;
  onReviewStatsChange?: (stationId: number, stats: { avg_rating: number | null; review_count: number }) => void;
};

export default function StationDetails({
  station,
  headingId,
  distance,
  onBook,
  onDirections,
  onReviewStatsChange,
}: Props) {
  const initialCount = Number(station.review_count ?? 0);
  const rawRating = station.avg_rating ?? station.rating;
  const initialAvg =
    initialCount > 0 && rawRating != null && Number.isFinite(Number(rawRating))
      ? Number(rawRating)
      : null;

  const [stats, setStats] = useState<{ avg_rating: number | null; review_count: number }>({
    avg_rating: initialAvg,
    review_count: initialCount,
  });

  const ports = station.connectors ?? [];
  const available = ports.filter(port => port.status === 'AVAILABLE').length;
  const photos = [...new Set([station.photo_id, ...(station.photo_ids ?? [])].filter((photo): photo is string => Boolean(photo)))];
  const hours = [...(station.hours ?? [])].sort((a, b) => a.day - b.day || a.start.localeCompare(b.start));
  const Heading = headingId ? 'h2' : 'h1';
  const priceFormat = new Intl.NumberFormat('en-PK', { maximumFractionDigits: 2 });

  const hasRating = stats.review_count > 0 && stats.avg_rating != null && Number.isFinite(stats.avg_rating);

  return (
    <div className="station-detail">
      <header className="station-detail-heading">
        <p className="station-detail-kind">
          {station.type === 'P2P' ? 'Private host' : station.type === 'B2P' ? 'Commercial station' : 'Charging station'}
          {station.verified_partner && (
            <span className="platform-verified">
              <ShieldCheck size={16} aria-hidden="true" /> Verified partner
            </span>
          )}
        </p>
        <Heading id={headingId}>{station.name}</Heading>
        <p className="inline-actions" style={{ gap: 8, alignItems: 'center' }}>
          {hasRating ? (
            <>
              <StarRating mode="display" value={Number(stats.avg_rating)} size={16} />
              <span>
                {Number(stats.avg_rating).toFixed(1)} ({stats.review_count} {stats.review_count === 1 ? 'review' : 'reviews'})
              </span>
            </>
          ) : (
            <span>No reviews yet</span>
          )}
        </p>
        <p>
          <MapPin size={17} aria-hidden="true" /> {station.address || station.city || 'Address unavailable'}
        </p>
        {distance != null && (
          <p>
            <Navigation size={17} aria-hidden="true" /> {distance.toFixed(1)} km away
            {station.approximate_location && ' (approximate location)'}
          </p>
        )}
      </header>

      {photos.length > 0 ? (
        <section className="station-detail-photos" aria-label="Station photos">
          {photos.map((photo, index) => (
            <img
              key={photo}
              src={`/api/stations/${station.id}/photo?photo=${encodeURIComponent(photo)}`}
              alt={`${station.name}, photo ${index + 1}`}
              loading={index === 0 ? 'eager' : 'lazy'}
            />
          ))}
        </section>
      ) : (
        station.demo_image && <img className="station-detail-cover" src={station.demo_image} alt="Charging station illustration" />
      )}

      <div className="station-detail-actions">
        <div>
          <strong>{ports.length ? `${available} of ${ports.length} ports reported available` : 'Port availability unlisted'}</strong>
          {ports.length > 0 && (
            <p>{station.status_source === 'manual' ? 'Reported by the station operator.' : 'Based on the latest reported status.'}</p>
          )}
        </div>
        <div className="inline-actions">
          <button type="button" className="btn btn-primary" onClick={onBook}>
            Book this location
          </button>
          <a
            className="btn btn-outline"
            href={whatsappStationUrl(station.id, station.name)}
            target="_blank"
            rel="noopener noreferrer"
          >
            Share on WhatsApp
          </a>
          {drivingDestination(station) && (
            <button type="button" className="btn btn-outline" onClick={onDirections}>
              <Navigation size={16} aria-hidden="true" /> Get directions
            </button>
          )}
        </div>
        {station.approximate_location && (
          <p>The exact address is shared with booked drivers within 24 hours of the reservation.</p>
        )}
      </div>

      <section className="station-detail-section">
        <h3>
          <PlugZap size={19} aria-hidden="true" /> Connectors and tariffs
        </h3>
        {ports.length ? (
          <ul className="station-detail-ports">
            {ports.map(port => (
              <li key={port.id}>
                <div>
                  <strong>{port.connector_type || 'Connector type unlisted'}</strong>
                  <span>
                    {[port.charging_type, Number(port.max_power_kw) > 0 && `${port.max_power_kw} kW`]
                      .filter(Boolean)
                      .join(' / ') || 'Power unlisted'}
                  </span>
                </div>
                <div>
                  <strong>
                    {port.price_per_kwh != null && Number.isFinite(Number(port.price_per_kwh))
                      ? `PKR ${priceFormat.format(Number(port.price_per_kwh))} / kWh`
                      : 'Tariff unlisted'}
                  </strong>
                  <span data-available={port.status === 'AVAILABLE'}>{statuses[port.status] ?? 'Status unknown'}</span>
                </div>
              </li>
            ))}
          </ul>
        ) : (
          <p>Connector details are unavailable for this location.</p>
        )}
      </section>

      <div className="station-detail-info">
        <section className="station-detail-section">
          <h3>
            <CalendarClock size={19} aria-hidden="true" /> Weekly hours
          </h3>
          {hours.length ? (
            <>
              <p>Pakistan time</p>
              <dl>
                {hours.map(slot => (
                  <div key={`${slot.day}-${slot.start}-${slot.end}`}>
                    <dt>{days[slot.day]}</dt>
                    <dd>
                      {slot.start} to {slot.end}
                    </dd>
                  </div>
                ))}
              </dl>
            </>
          ) : (
            <p>Hours are unlisted. The reservation calendar checks opening times.</p>
          )}
        </section>
        <section className="station-detail-section">
          <h3>Amenities</h3>
          {station.amenities?.length ? (
            <ul className="station-detail-amenities">
              {[...new Set(station.amenities)].map(amenity => (
                <li key={amenity}>{amenity}</li>
              ))}
            </ul>
          ) : (
            <p>Amenities are unlisted.</p>
          )}
        </section>
      </div>

      <StationReviews
        key={station.id}
        station={station.id}
        onStatsChange={nextStats => {
          setStats(nextStats);
          onReviewStatsChange?.(station.id, nextStats);
        }}
      />
    </div>
  );
}