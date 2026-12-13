'use client';

import Image from 'next/image';
import { Bookmark, Check, Navigation, PlugZap, ShieldCheck, Sparkles, Star, Zap } from 'lucide-react';
import { useState, type MouseEvent } from 'react';
import { connectorKey, reportedAvailability, type discoveryResults } from '@/lib/discovery';
import { stationShareUrl } from '@/lib/public-site';
import styles from './ChargingStationCard.module.css';

type Props = {
  result: ReturnType<typeof discoveryResults>[number];
  firstResult?: boolean;
  bestMatch?: boolean;
  selected?: boolean;
  vehicleConnector?: string;
  freshness?: { dateTime: string; label: string };
  saved: boolean;
  watching: boolean;
  onDetails: () => void;
  onBook: () => void;
  onSave: () => void;
  onWatch: () => void;
  onDirections?: () => void;
};

const formatNumber = new Intl.NumberFormat('en-PK', { maximumFractionDigits: 2 });
const formatDistance = new Intl.NumberFormat('en-PK', { maximumFractionDigits: 1 });
const MAX_CONNECTORS = 3;

function independentAction(action: () => void) {
  return (event: MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    action();
  };
}

export function ChargingStationCard({
  result, firstResult, bestMatch, selected, vehicleConnector, freshness, saved, watching,
  onDetails, onBook, onSave, onWatch, onDirections,
}: Props) {
  const { station, distance, ports, power, price } = result;
  const available = ports.filter(port => port.status === 'AVAILABLE').length;
  const status = reportedAvailability(ports.map(port => port.status));
  const location = station.city?.trim() && station.address?.trim()
    ? station.address.trim().toLowerCase().includes(station.city.trim().toLowerCase())
      ? station.address.trim()
      : `${station.address.trim()}, ${station.city.trim()}`
    : station.address?.trim() || station.city?.trim();
  const kind = station.type === 'B2P' ? 'Commercial' : station.type === 'P2P' ? 'Private host' : '';
  const reviewCount = Number(station.review_count ?? 0);
  const rawRating = station.avg_rating ?? station.rating;
  const hasRating = reviewCount > 0 && rawRating != null && Number.isFinite(Number(rawRating));
  const photo = station.photo_id
    ? `/api/stations/${station.id}/photo?photo=${encodeURIComponent(station.photo_id)}`
    : station.demo_image;
  const [failedPhoto, setFailedPhoto] = useState<string>();
  const labels = new Map<string, string>();
  for (const port of ports) {
    const key = connectorKey(port.connector_type || '');
    if (key && !labels.has(key)) labels.set(key, port.connector_type.trim());
  }
  const compatibleKey = vehicleConnector ? connectorKey(vehicleConnector) : '';
  const compatible = compatibleKey !== '' && labels.has(compatibleKey);
  const connectorList = [...labels].sort(([a], [b]) => Number(b === compatibleKey) - Number(a === compatibleKey));
  const shownConnectors = connectorList.slice(0, MAX_CONNECTORS);
  const hiddenConnectors = connectorList.length - shownConnectors.length;
  const tariffs = new Set(ports.flatMap(port => port.price_per_kwh != null &&
    Number.isFinite(Number(port.price_per_kwh)) && Number(port.price_per_kwh) >= 0 ? [Number(port.price_per_kwh)] : []));
  const tone = status === 'Available' ? 'available' : status === 'Busy' ? 'busy' : status === 'Offline' ? 'offline' : 'muted';
  const statusText = status === 'Status unknown' ? 'Status unknown'
    : ports.length > 0 ? `${status} · ${available}/${ports.length} free` : status;

  function openDetails(event: MouseEvent<HTMLAnchorElement>) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    event.preventDefault();
    onDetails();
  }

  return (
    <article className={styles.card} data-selected={selected || undefined}>
      <div className={styles.top}>
        <div className={styles.media}>
          {photo && failedPhoto !== photo
            ? <Image src={photo} alt="" fill sizes="112px"
                loading={firstResult ? 'eager' : 'lazy'} fetchPriority={firstResult ? 'high' : undefined}
                onError={() => setFailedPhoto(photo)} />
            : <PlugZap size={30} strokeWidth={1.5} aria-hidden="true" />}
          {kind && <span className={styles.kind}>{kind}</span>}
        </div>

        <div className={styles.body}>
          {(compatible || bestMatch) && <div className={styles.flags}>
            {bestMatch && <span className={styles.flag}><Sparkles size={12} aria-hidden="true" /> Best match</span>}
            {compatible && <span className={styles.flag} data-tone="compatible"><Check size={12} aria-hidden="true" /> Fits your car</span>}
          </div>}
          <h2 className={styles.name}>
            <a className={styles.detailsLink} href={`/${new URL(stationShareUrl(station.id)).search}`} onClick={openDetails}>
              <bdi>{station.name}</bdi>
            </a>
            {station.verified_partner && <ShieldCheck className={styles.verified} size={16} aria-label="Verified partner" role="img" />}
          </h2>
          <p className={styles.meta}>
            {location && <bdi className={styles.place} title={location}>{location}</bdi>}
            {distance != null && <span className={styles.distance}>{station.approximate_location ? '≈ ' : ''}{formatDistance.format(distance)} km</span>}
          </p>
          <div className={styles.statusRow}>
            <span className={styles.status} data-tone={tone}>
              <span className={styles.dot} aria-hidden="true" />{statusText}
            </span>
            <span className={styles.rating}>
              <Star size={13} aria-hidden="true" fill={hasRating ? 'currentColor' : 'none'} />
              {hasRating
                ? <>{Number(rawRating).toFixed(1)} <span className={styles.reviews}>({reviewCount})</span><span className="sr-only"> out of 5</span></>
                : 'New'}
            </span>
          </div>
          {freshness && station.status_source !== 'manual' && <time className={styles.freshness} dateTime={freshness.dateTime}>{freshness.label}</time>}
        </div>

        <button className={styles.save} type="button" aria-pressed={saved}
          aria-label={saved ? `Remove ${station.name} from saved stations` : `Save ${station.name}`}
          onClick={independentAction(onSave)}>
          <Bookmark size={18} fill={saved ? 'currentColor' : 'none'} aria-hidden="true" />
        </button>
      </div>

      {(power > 0 || labels.size > 0) && <ul className={styles.specs} aria-label="Charging specs">
        {power > 0 && <li className={styles.power}><Zap size={13} aria-hidden="true" /> {formatNumber.format(power)} kW</li>}
        {shownConnectors.map(([key, label]) => <li key={key} className={styles.connector} data-compatible={compatibleKey === key || undefined}>
          <bdi>{label}</bdi>{compatibleKey === key && <span className="sr-only"> (compatible)</span>}
        </li>)}
        {hiddenConnectors > 0 && <li className={styles.connector}>+{hiddenConnectors}<span className="sr-only"> more connectors</span></li>}
      </ul>}

      <div className={styles.footer}>
        <p className={styles.price}>
          {price != null
            ? <>{tariffs.size > 1 && <span className={styles.from}>from </span>}<strong>PKR {formatNumber.format(price)}</strong><span className={styles.unit}>/kWh</span></>
            : <span className={styles.unit}>Tariff unlisted</span>}
        </p>
        <div className={styles.actions}>
          {onDirections && <button className={styles.directions} type="button" title="Directions"
            aria-label={`Get directions to ${station.name}`} onClick={independentAction(onDirections)}>
            <Navigation size={17} aria-hidden="true" />
          </button>}
          {status === 'Available'
            ? <button className={styles.primary} type="button" onClick={independentAction(onBook)}>Book now</button>
            : status === 'Busy'
              ? <button className={styles.secondary} type="button" aria-pressed={watching} onClick={independentAction(onWatch)}>
                  {watching ? 'Stop alert' : 'Notify me'}
                </button>
              : <button className={styles.primary} type="button" disabled>{status === 'Offline' ? 'Offline' : 'Unavailable'}</button>}
        </div>
      </div>
    </article>
  );
}

export function ChargingStationCardSkeleton() {
  return <div className={`${styles.card} ${styles.skeleton}`} aria-hidden="true">
    <div className={styles.top}>
      <div className={styles.media} />
      <div className={styles.body}>
        <i className={styles.placeholderName} />
        <i className={styles.placeholderLocation} />
        <i className={styles.placeholderStatus} />
      </div>
    </div>
    <i className={styles.placeholderSpecs} />
    <div className={styles.footer}><i className={styles.placeholderPrice} /><i className={styles.placeholderButton} /></div>
  </div>;
}
