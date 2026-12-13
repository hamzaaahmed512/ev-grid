'use client';

import { useEffect, useState } from 'react';
import { Bookmark, CalendarClock, Clock, Coffee, Info, MapPin, Navigation, PlugZap, Share2, ShieldCheck, Star, Zap } from 'lucide-react';
import type { ApiStation } from '@/lib/api';
import { drivingDestination, reportedAvailability } from '@/lib/discovery';
import { whatsappStationUrl } from '@/lib/public-site';
import StarRating from './StarRating';
import StationReviews from './StationReviews';
import styles from './StationDetails.module.css';

const days = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const weekOrder = [1, 2, 3, 4, 5, 6, 0];
const statuses: Record<string, { label: string; tone: string }> = {
  AVAILABLE: { label: 'Available', tone: 'available' },
  OCCUPIED: { label: 'In use', tone: 'busy' },
  CHARGING: { label: 'In use', tone: 'busy' },
  OFFLINE: { label: 'Offline', tone: 'offline' },
  FAULTED: { label: 'Out of service', tone: 'offline' },
};
const priceFormat = new Intl.NumberFormat('en-PK', { maximumFractionDigits: 2 });

type Props = {
  station: ApiStation;
  headingId?: string;
  distance?: number | null;
  saved?: boolean;
  onSave?: () => void;
  onBook: () => void;
  onDirections: () => void;
  onReviewStatsChange?: (stationId: number, stats: { avg_rating: number | null; review_count: number }) => void;
};

function slotText(slots: { start: string; end: string }[]) {
  if (slots.length === 1 && slots[0].start === '00:00' && ['24:00', '23:59'].includes(slots[0].end)) return 'Open 24 hours';
  return slots.map(slot => `${slot.start}–${slot.end}`).join(', ');
}

/** Current weekday and HH:MM in Pakistan time, computed on the client only. */
function usePakistanNow() {
  const [now, setNow] = useState<{ day: number; time: string } | null>(null);
  useEffect(() => {
    const parts = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Karachi', weekday: 'short', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
    }).formatToParts(new Date());
    const get = (type: string) => parts.find(part => part.type === type)?.value ?? '';
    setNow({
      day: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(get('weekday')),
      time: `${get('hour')}:${get('minute')}`,
    });
  }, []);
  return now;
}

export default function StationDetails({
  station, headingId, distance, saved, onSave, onBook, onDirections, onReviewStatsChange,
}: Props) {
  const initialCount = Number(station.review_count ?? 0);
  const rawRating = station.avg_rating ?? station.rating;
  const initialAvg = initialCount > 0 && rawRating != null && Number.isFinite(Number(rawRating)) ? Number(rawRating) : null;
  const [stats, setStats] = useState<{ avg_rating: number | null; review_count: number }>({ avg_rating: initialAvg, review_count: initialCount });
  const now = usePakistanNow();

  const ports = station.connectors ?? [];
  const available = ports.filter(port => port.status === 'AVAILABLE').length;
  const status = reportedAvailability(ports.map(port => port.status));
  const tone = status === 'Available' ? 'available' : status === 'Busy' ? 'busy' : status === 'Offline' ? 'offline' : 'muted';
  const photos = [...new Set([station.photo_id, ...(station.photo_ids ?? [])].filter((photo): photo is string => Boolean(photo)))];
  const hours = [...(station.hours ?? [])].sort((a, b) => a.day - b.day || a.start.localeCompare(b.start));
  const Heading = headingId ? 'h2' : 'h1';
  const hasRating = stats.review_count > 0 && stats.avg_rating != null && Number.isFinite(stats.avg_rating);
  const kind = station.type === 'P2P' ? 'Private host' : station.type === 'B2P' ? 'Commercial station' : 'Charging station';
  const address = station.address || station.city || 'Address unavailable';

  const powers = ports.map(port => Number(port.max_power_kw)).filter(value => Number.isFinite(value) && value > 0);
  const prices = ports.map(port => port.price_per_kwh == null ? NaN : Number(port.price_per_kwh)).filter(value => Number.isFinite(value) && value >= 0);
  const chargingTypes = [...new Set(ports.map(port => port.charging_type).filter(Boolean))];
  const maxPower = powers.length ? Math.max(...powers) : null;
  const minPrice = prices.length ? Math.min(...prices) : null;

  const openNow = now && hours.length
    ? hours.some(slot => slot.day === now.day && slot.start <= now.time && now.time < slot.end)
    : null;
  const canNavigate = Boolean(drivingDestination(station));
  const daySignature = (day: number) => hours.filter(slot => slot.day === day).map(slot => `${slot.start}-${slot.end}`).join(',');
  const sameEveryDay = hours.length > 0 && weekOrder.every(day => daySignature(day) !== '' && daySignature(day) === daySignature(1));

  return (
    <div className={styles.detail}>
      <div className={styles.gallery} data-count={Math.min(photos.length, 3)} aria-label={photos.length ? 'Station photos' : undefined} role={photos.length ? 'group' : undefined}>
        {photos.length > 0
          ? photos.slice(0, 3).map((photo, index) => (
            <img key={photo} src={`/api/stations/${station.id}/photo?photo=${encodeURIComponent(photo)}`}
              alt={`${station.name}, photo ${index + 1}`} loading={index === 0 ? 'eager' : 'lazy'} />
          ))
          : station.demo_image
            ? <img src={station.demo_image} alt="Charging station illustration" />
            : <div className={styles.galleryFallback}><PlugZap size={48} strokeWidth={1.3} aria-hidden="true" /></div>}
        {photos.length > 3 && <span className={styles.morePhotos}>+{photos.length - 3} photos</span>}
      </div>

      <div className={styles.content}>
        <div className={styles.main}>
          <header className={styles.heading}>
            <div className={styles.tags}>
              <span className={styles.tag}>{kind}</span>
              {station.verified_partner && <span className={styles.tag} data-tone="verified">
                <ShieldCheck size={14} aria-hidden="true" /> Verified partner
              </span>}
            </div>
            <Heading id={headingId}>{station.name}</Heading>
            <div className={styles.meta}>
              <span className={styles.ratingLine}>
                {hasRating
                  ? <><StarRating mode="display" value={Number(stats.avg_rating)} size={15} />
                      <strong>{Number(stats.avg_rating).toFixed(1)}</strong>
                      <span>({stats.review_count} {stats.review_count === 1 ? 'review' : 'reviews'})</span></>
                  : <><Star size={15} aria-hidden="true" /> <span>No reviews yet</span></>}
              </span>
              <span><MapPin size={15} aria-hidden="true" /> <bdi>{address}</bdi></span>
              {distance != null && <span><Navigation size={15} aria-hidden="true" /> {distance.toFixed(1)} km away{station.approximate_location && ' (approx.)'}</span>}
            </div>
          </header>

          <dl className={styles.stats}>
            <div>
              <dt>Max power</dt>
              <dd>{maxPower != null ? <>{priceFormat.format(maxPower)}<small> kW</small></> : '—'}</dd>
            </div>
            <div>
              <dt>{prices.length > 1 && new Set(prices).size > 1 ? 'Price from' : 'Price'}</dt>
              <dd>{minPrice != null ? <><small>PKR </small>{priceFormat.format(minPrice)}<small>/kWh</small></> : '—'}</dd>
            </div>
            <div>
              <dt>Connectors</dt>
              <dd>{ports.length || '—'}{chargingTypes.length > 0 && <small> {chargingTypes.join(' + ')}</small>}</dd>
            </div>
            <div>
              <dt>Today</dt>
              <dd className={styles.openState} data-open={openNow ?? undefined}>
                {openNow == null ? <small>Hours unlisted</small> : openNow ? 'Open now' : 'Closed now'}
              </dd>
            </div>
          </dl>

          <section className={styles.section} aria-labelledby={`station-${station.id}-ports`}>
            <h3 id={`station-${station.id}-ports`}><PlugZap size={18} aria-hidden="true" /> Connectors and tariffs</h3>
            {ports.length ? (
              <ul className={styles.ports}>
                {ports.map(port => {
                  const portStatus = statuses[port.status] ?? { label: 'Status unknown', tone: 'muted' };
                  const portPrice = port.price_per_kwh != null && Number.isFinite(Number(port.price_per_kwh)) ? Number(port.price_per_kwh) : null;
                  return (
                    <li key={port.id}>
                      <span className={styles.portIcon} data-type={port.charging_type || undefined}><Zap size={16} aria-hidden="true" /></span>
                      <div className={styles.portInfo}>
                        <strong>{port.connector_type || 'Connector type unlisted'}</strong>
                        <span>{[port.charging_type, Number(port.max_power_kw) > 0 && `${port.max_power_kw} kW`].filter(Boolean).join(' · ') || 'Power unlisted'}</span>
                      </div>
                      <div className={styles.portPrice}>
                        {portPrice != null ? <><strong>PKR {priceFormat.format(portPrice)}</strong><span>per kWh</span></> : <span>Tariff unlisted</span>}
                      </div>
                      <span className={styles.pill} data-tone={portStatus.tone}>{portStatus.label}</span>
                    </li>
                  );
                })}
              </ul>
            ) : <p className={styles.muted}>Connector details are unavailable for this location.</p>}
          </section>

          <div className={styles.twoUp}>
            <section className={styles.section} aria-labelledby={`station-${station.id}-hours`}>
              <h3 id={`station-${station.id}-hours`}><CalendarClock size={18} aria-hidden="true" /> Opening hours</h3>
              {hours.length ? (
                <>
                  <dl className={styles.hours}>
                    {sameEveryDay
                      ? <div data-today={now != null || undefined}>
                          <dt>Every day</dt>
                          <dd>{slotText(hours.filter(slot => slot.day === 1))}</dd>
                        </div>
                      : weekOrder.map(day => {
                          const slots = hours.filter(slot => slot.day === day);
                          return (
                            <div key={day} data-today={now?.day === day || undefined}>
                              <dt>{days[day]}{now?.day === day && <span className={styles.today}>Today</span>}</dt>
                              <dd>{slots.length ? slotText(slots) : <span className={styles.muted}>Not listed</span>}</dd>
                            </div>
                          );
                        })}
                  </dl>
                  <p className={styles.note}>Pakistan time</p>
                </>
              ) : <p className={styles.muted}>Hours are unlisted. The booking calendar checks opening times.</p>}
            </section>
            <section className={styles.section} aria-labelledby={`station-${station.id}-amenities`}>
              <h3 id={`station-${station.id}-amenities`}><Coffee size={18} aria-hidden="true" /> Amenities</h3>
              {station.amenities?.length ? (
                <ul className={styles.amenities}>
                  {[...new Set(station.amenities)].map(amenity => <li key={amenity}>{amenity}</li>)}
                </ul>
              ) : <p className={styles.muted}>Amenities are unlisted.</p>}
            </section>
          </div>

          <div className={styles.reviews}>
            <StationReviews key={station.id} station={station.id} onStatsChange={nextStats => {
              setStats(nextStats);
              onReviewStatsChange?.(station.id, nextStats);
            }} />
          </div>
        </div>

        <aside className={styles.aside} aria-label="Book this location">
          <div className={styles.bookCard}>
            <div className={styles.availability} data-tone={tone}>
              <span className={styles.dot} aria-hidden="true" />
              <div>
                <strong>{ports.length ? `${available} of ${ports.length} free` : 'Availability unlisted'}</strong>
                <span>{status === 'Status unknown' ? 'No recent status' : status === 'Busy' ? 'All connectors in use' : status}</span>
              </div>
            </div>
            {minPrice != null && <p className={styles.bookPrice}>
              <strong>PKR {priceFormat.format(minPrice)}</strong> <span>/ kWh{prices.length > 1 && new Set(prices).size > 1 ? ' and up' : ''}</span>
            </p>}
            <button type="button" className={styles.bookButton} onClick={onBook}>Book this location</button>
            <div className={styles.secondaryActions}>
              {canNavigate && <button type="button" className={styles.secondaryButton} onClick={onDirections}>
                <Navigation size={16} aria-hidden="true" /> Directions
              </button>}
              {onSave && <button type="button" className={styles.secondaryButton} aria-pressed={Boolean(saved)} onClick={onSave}>
                <Bookmark size={16} aria-hidden="true" fill={saved ? 'currentColor' : 'none'} /> {saved ? 'Saved' : 'Save'}
              </button>}
              <a className={`${styles.secondaryButton} ${styles.share}`} href={whatsappStationUrl(station.id, station.name)} target="_blank"
                rel="noopener noreferrer" aria-label={`Share ${station.name} on WhatsApp`} title="Share on WhatsApp">
                <Share2 size={16} aria-hidden="true" />
              </a>
            </div>
            {ports.length > 0 && <p className={styles.note}>
              <Info size={14} aria-hidden="true" />
              {station.status_source === 'manual' ? 'Reported by the station operator.' : 'Based on the latest reported status.'} It can change before you arrive.
            </p>}
            {station.approximate_location && <p className={styles.note}>
              <Clock size={14} aria-hidden="true" /> The exact address is shared with booked drivers within 24 hours of the reservation.
            </p>}
          </div>
        </aside>
      </div>
    </div>
  );
}
