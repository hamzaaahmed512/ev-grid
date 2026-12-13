'use client';

import Image from 'next/image';
import { Check, Heart, Info, Navigation, PlugZap, Share2, ShieldCheck, Sparkles, Star, Zap } from 'lucide-react';
import { useId, useState, type MouseEvent } from 'react';
import { connectorKey, reportedAvailability, type discoveryResults } from '@/lib/discovery';
import { stationShareUrl, whatsappStationUrl } from '@/lib/public-site';
import StarRating from './StarRating';
import styles from './ChargingStationCard.module.css';

type Props = {
  result: ReturnType<typeof discoveryResults>[number];
  firstResult?: boolean;
  bestMatch?: boolean;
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

function independentAction(action: () => void) {
  return (event: MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    action();
  };
}

export function ChargingStationCard({
  result, firstResult, bestMatch, vehicleConnector, freshness, saved, watching,
  onDetails, onBook, onSave, onWatch, onDirections,
}: Props) {
  const sourceId = useId();
  const { station, distance, ports, power, price } = result;
  const available = ports.filter(port => port.status === 'AVAILABLE').length;
  const status = reportedAvailability(ports.map(port => port.status));
  const source = station.status_source === 'manual' ? 'Operator reported' : 'Last reported';
  const location = station.address?.trim() || station.city?.trim();
  const kind = station.type === 'B2P' ? 'Commercial' : station.type === 'P2P' ? 'Private host' : '';
  const hasRating = (station.review_count ?? 0) >= 5 && station.rating != null && Number.isFinite(Number(station.rating));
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
  const tariffs = new Set(ports.flatMap(port => port.price_per_kwh != null &&
    Number.isFinite(Number(port.price_per_kwh)) && Number(port.price_per_kwh) >= 0 ? [Number(port.price_per_kwh)] : []));
  const tone = status === 'Available' ? 'available' : status === 'Busy' ? 'busy' : 'muted';

  function openDetails(event: MouseEvent<HTMLAnchorElement>) {
    if (event.button !== 0 || event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
    event.preventDefault();
    onDetails();
  }

  return (
    <article className={styles.card}>
      <div className={styles.media}>
        {photo && failedPhoto !== photo
          ? <Image src={photo} alt="" fill sizes="(max-width: 640px) 100vw, (max-width: 1100px) 50vw, 45vw"
              loading={firstResult ? 'eager' : 'lazy'} fetchPriority={firstResult ? 'high' : undefined}
              onError={() => setFailedPhoto(photo)} />
          : <PlugZap size={42} strokeWidth={1.4} aria-hidden="true" />}
        {kind && <span className={styles.kind}>{kind}{station.verified_partner && <>
          <ShieldCheck size={12} aria-hidden="true" /><span className="sr-only">Verified partner</span>
        </>}</span>}
        <div className={styles.mediaActions}>
          <button className={styles.iconButton} type="button" aria-pressed={saved}
            aria-label={saved ? `Remove ${station.name} from saved stations` : `Save ${station.name}`}
            onClick={independentAction(onSave)}>
            <Bookmark size={18} fill={saved ? 'currentColor' : 'none'} aria-hidden="true" />
          </button>
          <a className={styles.iconButton} href={whatsappStationUrl(station.id, station.name)} target="_blank"
            rel="noopener noreferrer" aria-label={`Share ${station.name} on WhatsApp`}
            onClick={event => event.stopPropagation()}>
            <svg width="19" height="19" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.65" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M4 20l1.1-3.5A8.5 8.5 0 1 1 8 19.2L4 20Z" />
              <path d="M9 8l-1 1c0 3 4 7 7 7l1-1-2-2-1 1c-1.6-.6-2.4-1.4-3-3l1-1-2-2Z" />
            </svg>
          </a>
        </div>
      </div>
      <div className={styles.body}>
        <div className={styles.heading}>
          <h2 className={styles.name}><a className={styles.detailsLink} href={`/${new URL(stationShareUrl(station.id)).search}`}
            onClick={openDetails}><bdi>{station.name}</bdi></a></h2>
          {(hasRating || (station.review_count ?? 0) < 5) && <span className={styles.rating}>
            {hasRating ? <><Star size={12} aria-hidden="true" /> {Number(station.rating).toFixed(1)} ({station.review_count})</> : 'New'}
          </span>}
        </div>
        {(location || distance != null) && <div className={styles.location}>
          {location && <bdi className={styles.place} title={location}>{location}</bdi>}
          {distance != null && <span className={styles.distance}>{location && '· '}{station.approximate_location ? '≈ ' : ''}{formatDistance.format(distance)} km</span>}
        </div>}
        <div className={styles.availability}>
          <span className={styles.status} data-tone={tone}>
            <span className={styles.dot} aria-hidden="true" />
            {status}
          </span>
          {status !== 'Status unknown' && ports.length > 0 && <span className={styles.count}>{available} of {ports.length} free</span>}
          {station.status_source !== 'manual' && freshness
            ? <time className={styles.source} dateTime={freshness.dateTime}>{freshness.label}</time>
            : ports.length > 0 && <span className={styles.source} tabIndex={0} aria-describedby={sourceId}
                onClick={event => { event.stopPropagation(); event.currentTarget.focus(); }}>
                {source}
                <span className={styles.tooltip} id={sourceId} role="tooltip">
                  {station.status_source === 'manual'
                    ? 'The station operator reported this status. Availability can change before you arrive.'
                    : 'This is the last reported status. A verified update time is unavailable.'}
                </span>
              </span>}
        </div>
        {(power > 0 || labels.size > 0 || price != null) && <div className={styles.specs}>
          {power > 0 && <span className={styles.power}><Zap size={13} aria-hidden="true" /> {formatNumber.format(power)} kW</span>}
          {labels.size > 0 && <ul className={styles.connectors} aria-label="Connector types">
            {[...labels].map(([key, label]) => <li className={styles.chip} key={key} data-compatible={compatibleKey === key}>
              {compatibleKey === key && <Check size={12} aria-hidden="true" />}
              <bdi>{label}</bdi>
              {compatibleKey === key && <span className="sr-only">compatible</span>}
            </li>)}
          </ul>}
          {price != null && <div className={styles.price}><strong>{tariffs.size > 1 && 'From '}PKR {formatNumber.format(price)}</strong><span>/kWh</span></div>}
        </div>}
        {(compatible || bestMatch) && <div className={styles.extra}>
          {compatible && <span className={styles.chip} data-compatible="true">Compatible with your car</span>}
          {bestMatch && <span className={styles.chip}><Sparkles size={12} aria-hidden="true" /> Best match</span>}
        </div>}
        <div className={styles.actions}>
          {onDirections && <button className={styles.directions} type="button" aria-label={`Get directions to ${station.name}`}
            onClick={independentAction(onDirections)}><MapPin size={19} aria-hidden="true" /> Get directions</button>}
          {status === 'Available'
            ? <button className="btn btn-primary" type="button" onClick={independentAction(onBook)}>Book now</button>
            : status === 'Busy'
              ? <button className="btn btn-primary" type="button" aria-pressed={watching} onClick={independentAction(onWatch)}>
                  {watching ? 'Stop availability alert' : 'Notify me when free'}
                </button>
              : <button className="btn btn-primary" type="button" disabled>{status === 'Offline' ? 'Offline' : 'Booking unavailable'}</button>}
        </div>
      </div>
    </article>
  );
}

export function ChargingStationCardSkeleton() {
  return <div className={`${styles.card} ${styles.skeleton}`} aria-hidden="true">
    <div className={styles.media}><i className={styles.kind} /><div className={styles.mediaActions}><i /><i /></div></div>
    <div className={styles.body}>
      <i className={styles.placeholderName} />
      <i className={styles.placeholderRating} />
      <i className={styles.placeholderLocation} />
      <i className={styles.placeholderStatus} />
      <i className={styles.placeholderSpecs} />
      <div className={styles.actions}><i /><i /></div>
    </div>
  </div>;
}
