'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useMemo } from 'react';
import { ArrowRight, ArrowUpRight, Bookmark, CalendarCheck, CalendarClock, Car, History, MapPin, Route, Search, Zap } from 'lucide-react';
import type { ApiStation, ApiUser } from '@/lib/api';
import type { Booking } from '@/lib/data';
import { discoveryResults, reportedAvailability, type DiscoveryFilters } from '@/lib/discovery';
import { ChargingStationCard, ChargingStationCardSkeleton } from './ChargingStationCard';
import DriverProfileReminder from './DriverProfileReminder';
import styles from './DriverOverview.module.css';

const NO_FILTERS: DiscoveryFilters = { query: '', city: '', kind: '', charging: '', connector: '', minPower: 0, maxPrice: null, available: false, minRating: 0, amenity: '' };
const dayFormat = new Intl.DateTimeFormat('en-PK', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

type Profile = Pick<ApiUser, 'name' | 'phone' | 'city'>;

type Props = {
  profile: Profile | null;
  stations: ApiStation[];
  stationsLoading: boolean;
  stationsError: string;
  onRetryStations: () => void;
  /** null while bookings are still loading. */
  bookings: Booking[] | null;
  bookingsFailed?: boolean;
  saved: number[];
  onDetails: (station: ApiStation) => void;
  onBook: (station: ApiStation) => void;
  onDirections: (station: ApiStation) => void;
  onSave: (id: number) => void;
};

function firstName(name?: string | null) {
  return name?.trim().split(/\s+/)[0] || 'driver';
}

/** "Today", "Tomorrow" or a short date, for a YYYY-MM-DD Pakistan-time date. */
function bookingDay(date: string) {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi' }).format(new Date());
  const tomorrow = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Karachi' }).format(new Date(Date.now() + 86_400_000));
  if (date === today) return 'Today';
  if (date === tomorrow) return 'Tomorrow';
  const parsed = new Date(`${date}T00:00:00Z`);
  return Number.isNaN(parsed.getTime()) ? date : dayFormat.format(parsed);
}

/** End of a booking in ms; date and time are Pakistan time (UTC+5, no DST). */
function bookingEnd(booking: Booking) {
  return Date.parse(`${booking.date}T${booking.time}:00+05:00`) + booking.duration * 3_600_000;
}

function durationLabel(hours: number) {
  const minutes = Math.round(hours * 60);
  if (minutes < 60) return `${minutes} min`;
  return minutes % 60 ? `${Math.floor(minutes / 60)} hr ${minutes % 60} min` : `${minutes / 60} hr`;
}

export default function DriverOverview({
  profile, stations, stationsLoading, stationsError, onRetryStations, bookings, bookingsFailed, saved,
  onDetails, onBook, onDirections, onSave,
}: Props) {
  const stationById = useMemo(() => new Map(stations.map(station => [station.id, station])), [stations]);
  const upcoming = useMemo(() => (bookings ?? [])
    .filter(booking => booking.status === 'Upcoming')
    .sort((a, b) => `${a.date} ${a.time}`.localeCompare(`${b.date} ${b.time}`)), [bookings]);
  // Bookings still open in My Bookings whose time has passed are left out of "Next charge".
  const ahead = useMemo(() => {
    const now = Date.now();
    return upcoming.filter(booking => !(bookingEnd(booking) < now));
  }, [upcoming]);
  const completed = bookings ? bookings.filter(booking => booking.status === 'Completed').length : null;
  const availableNow = stations.filter(station =>
    reportedAvailability((station.connectors ?? []).map(port => port.status)) === 'Available').length;

  // Show available chargers first, then the rest, as a short preview.
  const featured = useMemo(() => {
    const rows = discoveryResults(stations, NO_FILTERS, null, 'rating');
    const isAvailable = (row: (typeof rows)[number]) => row.ports.some(port => port.status === 'AVAILABLE');
    return [...rows.filter(isAvailable), ...rows.filter(row => !isAvailable(row))].slice(0, 3);
  }, [stations]);

  const anyAvailable = featured[0]?.ports.some(port => port.status === 'AVAILABLE') ?? false;
  const next = ahead[0];
  const nextStation = next ? stationById.get(next.stationId) : undefined;
  const stats = [
    { label: 'Upcoming bookings', value: bookings ? upcoming.length : null, href: '/dashboard/bookings', Icon: CalendarClock },
    { label: 'Completed charges', value: completed, href: '/dashboard/sessions', Icon: History },
    { label: 'Saved stations', value: saved.length, href: '/dashboard/driver?view=saved', Icon: Bookmark },
    { label: 'Available now', value: stationsLoading || stationsError ? null : availableNow, href: '/dashboard/driver?view=explore', Icon: Zap },
  ];

  return (
    <div className={styles.overview}>
      <section className={styles.hero} aria-labelledby="driver-overview-title">
        <div className={styles.heroText}>
          <p className={styles.eyebrow}>Driver portal</p>
          <h1 id="driver-overview-title">Welcome back, {firstName(profile?.name)}</h1>
          <p>{next ? `Your next charge is ${bookingDay(next.date).toLowerCase() === 'today' ? 'today' : `on ${bookingDay(next.date)}`} at ${next.time}.` : 'Ready for your next charge?'}</p>
          <div className={styles.heroActions}>
            <Link href="/dashboard/driver?view=explore" className={styles.heroPrimary}><Search size={17} aria-hidden="true" /> Find a charger</Link>
            <Link href="/dashboard/journey" className={styles.heroSecondary}><Route size={17} aria-hidden="true" /> Plan a journey</Link>
          </div>
        </div>
        {/* Decorative: plugged in when a charge is booked, waving otherwise. */}
        <div className={styles.heroArt} aria-hidden="true">
          <Image src={next ? '/ev-grid-car-mascot-charging.webp' : '/ev-grid-car-mascot-waving.webp'} alt="" width={768} height={512} sizes="340px" priority />
        </div>
      </section>

      <DriverProfileReminder profile={profile} />

      <ul className={styles.stats} aria-label="Your summary">
        {stats.map(({ label, value, href, Icon }) => (
          <li key={label}>
            <Link href={href} className={styles.stat}>
              <span className={styles.statIcon}><Icon size={18} aria-hidden="true" /></span>
              <strong>{value ?? <span aria-label="Not available yet">—</span>}</strong>
              <span className={styles.statLabel}>{label}</span>
              <ArrowUpRight className={styles.statArrow} size={16} aria-hidden="true" />
            </Link>
          </li>
        ))}
      </ul>

      <div className={styles.split}>
        <section className={styles.panel} aria-labelledby="driver-next-charge">
          <div className={styles.panelHeader}>
            <h2 id="driver-next-charge">Next charge</h2>
            <Link href="/dashboard/bookings" className={styles.textLink}>All bookings <ArrowRight size={15} aria-hidden="true" /></Link>
          </div>
          {bookings === null && bookingsFailed ? (
            <div className={styles.error} role="alert">
              <p>Your bookings couldn&rsquo;t be loaded.</p>
              <Link href="/dashboard/bookings" className={styles.secondaryButton}>Open My Bookings</Link>
            </div>
          ) : bookings === null ? (
            <div className={styles.nextSkeleton} aria-busy="true"><span className="sr-only">Loading bookings</span><i /><i /><i /></div>
          ) : next ? (
            <>
              <div className={styles.next}>
                <div className={styles.dateBadge}>
                  <span>{bookingDay(next.date)}</span>
                  <strong>{next.time}</strong>
                </div>
                <div className={styles.nextInfo}>
                  <h3><bdi>{nextStation?.name ?? 'Charging station'}</bdi></h3>
                  <p>
                    {(nextStation?.address || nextStation?.city) && <><MapPin size={14} aria-hidden="true" /> <bdi>{nextStation.address || nextStation.city}</bdi> · </>}
                    {durationLabel(next.duration)} · <span className={styles.ref}>{next.id}</span>
                  </p>
                </div>
                <div className={styles.nextActions}>
                  {nextStation && <button type="button" className={styles.secondaryButton} onClick={() => onDirections(nextStation)}>Directions</button>}
                  <Link href="/dashboard/bookings" className={styles.primaryButton}>View booking</Link>
                </div>
              </div>
              {ahead.length > 1 && <ul className={styles.later} aria-label="Later bookings">
                {ahead.slice(1, 4).map(booking => (
                  <li key={booking.id}>
                    <CalendarCheck size={16} aria-hidden="true" />
                    <span className={styles.laterName}><bdi>{stationById.get(booking.stationId)?.name ?? 'Charging station'}</bdi></span>
                    <span className={styles.laterWhen}>{bookingDay(booking.date)} · {booking.time}</span>
                  </li>
                ))}
              </ul>}
            </>
          ) : (
            <div className={styles.emptyNext}>
              <span className={styles.emptyIcon}><CalendarClock size={22} aria-hidden="true" /></span>
              <div>
                <h3>No upcoming bookings</h3>
                <p>{upcoming.length
                  ? `${upcoming.length === 1 ? 'Your open booking is' : `Your ${upcoming.length} open bookings are`} in the past. Check My Bookings, or reserve a new charger.`
                  : 'Reserve a charger so it’s ready when you arrive.'}</p>
              </div>
              <Link href="/dashboard/driver?view=explore" className={styles.primaryButton}>Find a charger</Link>
            </div>
          )}
        </section>

        <nav className={styles.panel} aria-labelledby="driver-shortcuts">
          <div className={styles.panelHeader}><h2 id="driver-shortcuts">Shortcuts</h2></div>
          <ul className={styles.shortcuts}>
            {[
              { href: '/dashboard/driver?view=explore', label: 'Find chargers', hint: 'Map and list', Icon: Search },
              { href: '/dashboard/journey', label: 'Plan a journey', hint: 'Chargers on your route', Icon: Route },
              { href: '/dashboard/vehicles', label: 'My vehicles', hint: 'Connector and battery', Icon: Car },
              { href: '/dashboard/driver?view=saved', label: 'Saved stations', hint: `${saved.length} saved`, Icon: Bookmark },
            ].map(({ href, label, hint, Icon }) => (
              <li key={label}>
                <Link href={href} className={styles.shortcut}>
                  <span className={styles.shortcutIcon}><Icon size={18} aria-hidden="true" /></span>
                  <span><strong>{label}</strong><small>{hint}</small></span>
                  <ArrowRight size={16} aria-hidden="true" className={styles.shortcutArrow} />
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </div>

      <section className={styles.section} aria-labelledby="driver-chargers">
        <div className={styles.sectionHeader}>
          <div>
            <h2 id="driver-chargers">{anyAvailable ? 'Chargers available now' : 'Charging locations'}</h2>
            <p>{anyAvailable ? 'Top-rated locations with a free connector.' : 'Top-rated locations on EV Grid.'}</p>
          </div>
          <Link href="/dashboard/driver?view=explore" className={styles.textLink}>View all <ArrowRight size={15} aria-hidden="true" /></Link>
        </div>
        {stationsLoading ? (
          <div className={styles.cards} aria-busy="true"><span className="sr-only">Loading charging locations</span>
            <ChargingStationCardSkeleton /><ChargingStationCardSkeleton /><ChargingStationCardSkeleton />
          </div>
        ) : stationsError ? (
          <div className={styles.error} role="alert">
            <p>{stationsError}</p>
            <button type="button" className={styles.secondaryButton} onClick={onRetryStations}>Try again</button>
          </div>
        ) : featured.length ? (
          <div className={styles.cards}>
            {featured.map((result, index) => (
              <ChargingStationCard key={result.station.id} result={result} firstResult={index === 0}
                saved={saved.includes(result.station.id)} watching={false}
                onDetails={() => onDetails(result.station)}
                onBook={() => onBook(result.station)}
                onSave={() => onSave(result.station.id)}
                onWatch={() => onDetails(result.station)}
                onDirections={() => onDirections(result.station)} />
            ))}
          </div>
        ) : (
          <p className={styles.muted}>No charging locations are listed yet.</p>
        )}
      </section>
    </div>
  );
}
