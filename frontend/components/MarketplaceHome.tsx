'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  ArrowRight,
  BarChart3,
  BatteryCharging,
  Building2,
  CheckCircle2,
  House,
  Leaf,
  MapPin,
  Navigation,
  Play,
  PlugZap,
  ReceiptText,
  Search,
  ShieldCheck,
  Smartphone,
  Store,
  Users,
  Wrench,
  X,
  Zap,
} from 'lucide-react';
import { LoadingState } from './Interface';
import ChargingFilm from './ChargingFilm';
import ScrollFillHeading from './ScrollFillHeading';
import { useAudience } from '@/lib/use-audience';
import { commerceVisible } from '@/lib/commerce-visibility';
import type { ApiStation } from '@/lib/api';

const discovery = '/?section=Find+Chargers';

export function lowestConnectorRate(connectors: ApiStation['connectors']): number | null {
  let lowest = Infinity;
  for (const connector of connectors ?? []) {
    if (connector.price_per_kwh == null) continue;
    const rate = Number(connector.price_per_kwh);
    if (Number.isFinite(rate) && rate >= 0) lowest = Math.min(lowest, rate);
  }
  return Number.isFinite(lowest) ? lowest : null;
}

export function Pricing({
  stations,
  loading,
  error,
}: {
  stations: ApiStation[];
  loading: boolean;
  error: string;
}) {
  const categories = [
    {
      label: 'Community charging',
      rate: lowestConnectorRate(
        stations.filter((s) => s.type === 'P2P').flatMap((s) => s.connectors ?? []),
      ),
    },
    ...(['DC', 'AC'] as const).map((type) => ({
      label: 'Commercial ' + type + ' charging',
      rate: lowestConnectorRate(
        stations
          .filter((s) => s.type === 'B2P')
          .flatMap((s) => s.connectors ?? [])
          .filter((port) => port.charging_type === type),
      ),
    })),
  ];

  return (
    <section className="gs-pricing" aria-labelledby="ev-pricing">
      <div className="gs-wrap gs-price-layout">
        <div className="gs-price-intro">
          <h2 id="ev-pricing">See the cost of charging before you book.</h2>
          <p>
            Rates are set by each host or station. Review the price per kWh and your booking
            estimate when choosing a charger.
          </p>
          <Link className="gs-text-link" href={discovery}>
            Compare chargers <ArrowRight size={16} />
          </Link>
        </div>
        <div className="gs-price-cards">
          <Link href="/features/membership" className="gs-price-member">
            <h3>EV Grid Membership</h3>
            <p>Coming soon. Get notified when memberships are available.</p>
            <ArrowRight size={19} />
          </Link>
          {loading ? (
            <LoadingState label="Loading listed rates" />
          ) : error ? (
            <p role="alert">{error}</p>
          ) : (
            categories.map(({ label, rate }) => (
              <article key={label}>
                <div className="gs-rate">
                  {rate == null ? (
                    'Rate unavailable'
                  ) : (
                    <>
                      <strong>From PKR {rate.toLocaleString('en-PK')}</strong>
                      <small> / kWh</small>
                    </>
                  )}
                </div>
                <h3>{label}</h3>
              </article>
            ))
          )}
        </div>
      </div>
    </section>
  );
}

export function ChargerSearch({ stations = [], id }: { stations?: ApiStation[]; id: string }) {
  const router = useRouter();
  const suggestions = [...new Set(stations.map((station) => station.city).filter(Boolean))];
  return (
    <section className="gs-search-grid" aria-labelledby={id + '-heading'}>
      <div className="gs-search-card">
        <h2 id={id + '-heading'}>Go anywhere</h2>
        <Link className="gs-text-link" href={discovery + '&nearby=1'}>
          <Navigation size={15} fill="currentColor" /> Use my location
        </Link>
        <form
          action="/"
          onSubmit={(event) => {
            event.preventDefault();
            const query = String(new FormData(event.currentTarget).get('q') ?? '').trim();
            router.push(discovery + (query ? '&q=' + encodeURIComponent(query) : ''));
          }}
        >
          <input type="hidden" name="section" value="Find Chargers" />
          <label className="sr-only" htmlFor={id}>
            City, area or postal code
          </label>
          <input
            id={id}
            name="q"
            type="search"
            maxLength={160}
            list={suggestions.length ? id + '-suggestions' : undefined}
            placeholder="Search city, area or postal code..."
          />
          <datalist id={id + '-suggestions'}>
            {suggestions.map((city) => (
              <option key={city} value={city ?? ''} />
            ))}
          </datalist>
          <button type="submit" aria-label="Search chargers">
            <Search size={20} />
          </button>
        </form>
      </div>
      <Link className="gs-search-link" href="/features/mobile-app">
        <strong>
          Explore
          <br />
          EV Grid App
        </strong>
        <ArrowRight size={24} />
        <Image
          className="gs-search-app"
          src="/ev-grid-app-preview.webp"
          alt=""
          width={90}
          height={90}
        />
      </Link>
      <Link className="gs-search-link" href="/features/receipts">
        <strong>
          Find your
          <br />
          charging receipt
        </strong>
        <ArrowRight size={24} />
        <ReceiptText className="gs-search-art" aria-hidden="true" />
      </Link>
    </section>
  );
}

function MiniMapIllustration() {
  return (
    <svg
      className="ev-bento-art-map"
      viewBox="0 0 220 170"
      fill="none"
      aria-hidden="true"
    >
      <path
        d="M15 155L82 46L145 92L210 22"
        stroke="#B8E7D9"
        strokeWidth="3"
        strokeDasharray="5 5"
      />
      <path d="M8 106L215 124" stroke="#DCEFE9" strokeWidth="1.5" />
      <path d="M52 25L125 162" stroke="#DCEFE9" strokeWidth="1.5" />
      <circle cx="82" cy="82" r="16" fill="#DDF5EF" />
      <circle cx="82" cy="82" r="7" fill="#005B57" />
      <circle cx="164" cy="60" r="21" fill="#005B57" fillOpacity="0.14" />
      <path
        d="M164 36C153.5 36 145 44.5 145 55C145 68.5 164 87 164 87C164 87 183 68.5 183 55C183 44.5 174.5 36 164 36Z"
        fill="#005B57"
      />
      <circle cx="164" cy="54" r="6" fill="#FFFFFF" />
      <circle cx="136" cy="126" r="11" fill="#DDF5EF" />
      <circle cx="136" cy="126" r="5" fill="#005B57" />
    </svg>
  );
}

function ReceiptIllustration() {
  return (
    <svg
      className="ev-bento-art-receipt"
      viewBox="0 0 200 180"
      fill="none"
      aria-hidden="true"
    >
      <rect
        x="52"
        y="24"
        width="106"
        height="136"
        rx="16"
        transform="rotate(8 52 24)"
        fill="#FFFFFF"
        stroke="#CBECE2"
        strokeWidth="2"
      />
      <path
        d="M104 48L95 62H104L100 74L112 58H103L104 48Z"
        fill="#005B57"
      />
      <rect x="68" y="84" width="66" height="7" rx="3.5" transform="rotate(8 68 84)" fill="#DDF5EF" />
      <rect x="65" y="99" width="52" height="7" rx="3.5" transform="rotate(8 65 99)" fill="#E6F2EE" />
      <rect x="62" y="114" width="60" height="7" rx="3.5" transform="rotate(8 62 114)" fill="#DDF5EF" />
      <rect x="59" y="129" width="44" height="7" rx="3.5" transform="rotate(8 59 129)" fill="#CBECE2" />
    </svg>
  );
}

const driverInstructions = [
  {
    title: 'Find and book',
    text: 'Choose a charger and reserve a time that works for you.',
    Icon: MapPin,
  },
  {
    title: 'Connect your EV',
    text: 'Check the access instructions and securely plug in the connector.',
    Icon: PlugZap,
  },
  {
    title: 'Complete your charge',
    text: 'Follow the station instructions and disconnect when you’re done.',
    Icon: BatteryCharging,
  },
];

const businessSteps = [
  {
    title: 'Register location',
    text: 'List your commercial charging station or private EV host bay in minutes.',
    Icon: Building2,
  },
  {
    title: 'Configure & verify',
    text: 'Set connector speeds, operating hours, and PKR per-kWh pricing.',
    Icon: ShieldCheck,
  },
  {
    title: 'Track utilization & earnings',
    text: 'Accept bookings, manage availability, and review real-time station analytics.',
    Icon: BarChart3,
  },
];

export default function MarketplaceHome({
  stations,
  loading,
  error,
}: {
  stations: ApiStation[];
  loading: boolean;
  error: string;
}) {
  const [audience, setAudience] = useAudience();
  const [demoOpen, setDemoOpen] = useState(false);
  const router = useRouter();

  useEffect(() => {
    if (!demoOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setDemoOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [demoOpen]);

  const totalAvailable = stations.reduce(
    (count, station) =>
      count + (station.connectors?.filter((port) => port.status === 'AVAILABLE').length ?? 0),
    0,
  );
  const cityCount = new Set(stations.map((station) => station.city).filter(Boolean)).size;
  const hostCount = stations.filter((station) => station.type === 'P2P').length;

  const stats = [
    { label: 'charging locations', value: stations.length, Icon: MapPin },
    { label: 'reported available points', value: totalAvailable, Icon: Zap },
    { label: 'cities covered', value: cityCount, Icon: Building2 },
    { label: 'private host locations', value: hostCount, Icon: House },
  ];

  const isBusiness = audience === 'businesses';

  return (
    <div className="gs-home ev-saas-home" data-audience-view={audience}>
      <section className="ev-saas-stage">
        <div className="ev-saas-wrap">
          {!isBusiness ? (
            /* ── DRIVERS HERO ─────────────────────────────────────────── */
            <div className="ev-saas-hero" key="drivers-hero">
              <div className="ev-hero-copy">
                <h1>
                  EV charging
                  <span className="ev-teal-accent">made easy</span>
                </h1>
                <p className="ev-hero-subcopy">
                  Find and reserve charging stations, then book a time that works for you.
                </p>

                <div className="ev-hero-cta-row">
                  <Link href={discovery} className="ev-btn-teal">
                    <Search size={17} />
                    <span>Find a Charger</span>
                    <ArrowRight size={17} />
                  </Link>
                  <button
                    type="button"
                    className="ev-btn-outline"
                    onClick={() => setDemoOpen(true)}
                  >
                    <Play size={16} fill="currentColor" />
                    <span>Watch Demo</span>
                  </button>
                </div>

                <div className="ev-hero-trust-row">
                  <div className="ev-trust-item">
                    <span className="ev-trust-icon" aria-hidden="true">
                      <Zap size={17} />
                    </span>
                    <div className="ev-trust-text">
                      <strong>10K+</strong>
                      <span className="ev-trust-label">Charging Stations</span>
                    </div>
                  </div>
                  <span className="ev-trust-divider" aria-hidden="true" />
                  <div className="ev-trust-item">
                    <span className="ev-trust-icon" aria-hidden="true">
                      <Users size={17} />
                    </span>
                    <div className="ev-trust-text">
                      <strong>500K+</strong>
                      <span className="ev-trust-label">Active Users</span>
                    </div>
                  </div>
                  <span className="ev-trust-divider" aria-hidden="true" />
                  <div className="ev-trust-item">
                    <span className="ev-trust-icon" aria-hidden="true">
                      <Leaf size={17} />
                    </span>
                    <div className="ev-trust-text">
                      <strong>Greener Tomorrow</strong>
                      <span className="ev-trust-label">Together</span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="ev-hero-visual">
                <div className="ev-hero-arc-back" aria-hidden="true" />
                <div className="ev-hero-arc-inner" aria-hidden="true" />
                <div className="ev-hero-media-frame">
                  <Image
                    src="/ev-grid-hero-daylight.jpg"
                    alt="Modern electric vehicle connected to an EV Grid fast charging station"
                    fill
                    priority
                    sizes="(max-width: 1024px) 100vw, 55vw"
                  />
                </div>
              </div>
            </div>
          ) : (
            /* ── BUSINESSES HERO ──────────────────────────────────────── */
            <div className="ev-saas-hero" key="business-hero">
              <div className="ev-hero-copy">
                <div className="ev-hero-eyebrow">
                  <Building2 size={14} />
                  <span>Commercial Charging &amp; Fleet Operations</span>
                </div>
                <h1>
                  EV charging network
                  <span className="ev-teal-accent">built to scale</span>
                </h1>
                <p className="ev-hero-subcopy">
                  Deploy commercial EV stations, list host chargers, track utilization and PKR
                  settlement in real time, and power fleets across Pakistan.
                </p>

                <div className="ev-hero-cta-row">
                  <Link href="/collaborator/register?kind=station" className="ev-btn-teal">
                    <Building2 size={17} />
                    <span>Register a Station</span>
                    <ArrowRight size={17} />
                  </Link>
                  <Link href="/become-a-partner" className="ev-btn-outline">
                    <BarChart3 size={16} />
                    <span>Partner Solutions</span>
                  </Link>
                </div>

                <div className="ev-hero-trust-row">
                  <div className="ev-trust-item">
                    <span className="ev-trust-icon" aria-hidden="true">
                      <BarChart3 size={17} />
                    </span>
                    <div className="ev-trust-text">
                      <strong>Live Analytics</strong>
                      <span className="ev-trust-label">Session &amp; Revenue Overview</span>
                    </div>
                  </div>
                  <span className="ev-trust-divider" aria-hidden="true" />
                  <div className="ev-trust-item">
                    <span className="ev-trust-icon" aria-hidden="true">
                      <ShieldCheck size={17} />
                    </span>
                    <div className="ev-trust-text">
                      <strong>Verified Ops</strong>
                      <span className="ev-trust-label">Station &amp; Host Portal</span>
                    </div>
                  </div>
                  <span className="ev-trust-divider" aria-hidden="true" />
                  <div className="ev-trust-item">
                    <span className="ev-trust-icon" aria-hidden="true">
                      <Zap size={17} />
                    </span>
                    <div className="ev-trust-text">
                      <strong>AC &amp; DC Ready</strong>
                      <span className="ev-trust-label">Commercial Infrastructure</span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="ev-hero-visual">
                <div className="ev-hero-arc-back" aria-hidden="true" />
                <div className="ev-hero-arc-inner" aria-hidden="true" />
                <div className="ev-hero-media-frame">
                  <Image
                    src="/ev-grid-forecourt.webp"
                    alt="EV Grid commercial solar EV charging forecourt"
                    fill
                    priority
                    sizes="(max-width: 1024px) 100vw, 55vw"
                  />
                </div>
                <div className="ev-business-telemetry-pill">
                  <div>
                    <small>Active Locations</small>
                    <strong>{loading || error ? 'Live' : stations.length.toLocaleString('en-PK')}</strong>
                  </div>
                  <div>
                    <small>Available Points</small>
                    <strong>{loading || error ? '24/7' : totalAvailable.toLocaleString('en-PK')}</strong>
                  </div>
                  <div>
                    <small>Cities Connected</small>
                    <strong>{loading || error ? 'Nationwide' : cityCount.toLocaleString('en-PK')}</strong>
                  </div>
                </div>
              </div>
            </div>
          )}

          {/* ── THREE HORIZONTALLY ALIGNED FEATURE CARDS ────────────────── */}
          {!isBusiness ? (
            <section className="ev-bento-row" aria-label="Core driver features">
              <article className="ev-bento-card ev-bento-card--map">
                <div className="ev-bento-copy">
                  <span className="ev-bento-icon" aria-hidden="true">
                    <MapPin size={20} />
                  </span>
                  <h2>Go Anywhere</h2>
                  <p>Find charging stations across cities and highways.</p>
                  <Link className="ev-bento-cta" href={discovery + '&nearby=1'}>
                    <span>Use my location</span>
                    <ArrowRight size={15} />
                  </Link>
                </div>
                <MiniMapIllustration />
              </article>

              <article className="ev-bento-card ev-bento-card--app">
                <div className="ev-bento-copy">
                  <span className="ev-bento-icon" aria-hidden="true">
                    <Smartphone size={20} />
                  </span>
                  <h2>Explore EV Grid App</h2>
                  <p>Plan, charge and pay — all in one app.</p>
                  <Link className="ev-bento-cta ev-bento-cta--light-pill" href="/features/mobile-app">
                    <span>Learn More</span>
                    <ArrowRight size={15} />
                  </Link>
                </div>
                <div className="ev-bento-phone-mock" aria-hidden="true">
                  <Image
                    src="/ev-grid-app-preview.webp"
                    alt=""
                    width={160}
                    height={240}
                  />
                </div>
              </article>

              <article className="ev-bento-card ev-bento-card--receipt">
                <div className="ev-bento-copy">
                  <span className="ev-bento-icon" aria-hidden="true">
                    <ReceiptText size={20} />
                  </span>
                  <h2>Find your charging receipt</h2>
                  <p>Track and download your receipts easily.</p>
                  <Link className="ev-bento-cta" href="/features/receipts">
                    <span>View Receipts</span>
                    <ArrowRight size={15} />
                  </Link>
                </div>
                <ReceiptIllustration />
                <Link
                  href="/features/receipts"
                  className="ev-receipt-circle-link"
                  aria-label="Open charging receipts"
                >
                  <ArrowRight size={17} />
                </Link>
              </article>
            </section>
          ) : (
            <section className="ev-bento-row" aria-label="Commercial charging capabilities">
              <article className="ev-bento-card ev-bento-card--map">
                <div className="ev-bento-copy" style={{ maxWidth: '100%' }}>
                  <span className="ev-bento-icon" aria-hidden="true">
                    <PlugZap size={20} />
                  </span>
                  <h2>Station Management</h2>
                  <p>Control AC/DC connectors, availability windows, and station pricing in real time.</p>
                  <Link className="ev-bento-cta" href="/collaborator/register?kind=station">
                    <span>Register your station</span>
                    <ArrowRight size={15} />
                  </Link>
                </div>
              </article>

              <article className="ev-bento-card ev-bento-card--app">
                <div className="ev-bento-copy" style={{ maxWidth: '100%' }}>
                  <span className="ev-bento-icon" aria-hidden="true">
                    <BarChart3 size={20} />
                  </span>
                  <h2>Revenue &amp; Analytics</h2>
                  <p>Track session demand, energy delivered, and recurring PKR payouts across bays.</p>
                  <Link className="ev-bento-cta ev-bento-cta--light-pill" href="/features/fleet-charging">
                    <span>Fleet &amp; Revenue Ops</span>
                    <ArrowRight size={15} />
                  </Link>
                </div>
              </article>

              <article className="ev-bento-card ev-bento-card--receipt">
                <div className="ev-bento-copy" style={{ maxWidth: '100%' }}>
                  <span className="ev-bento-icon" aria-hidden="true">
                    <House size={20} />
                  </span>
                  <h2>Host &amp; Landowners</h2>
                  <p>Monetize commercial parking, residential driveways, or retail forecourts.</p>
                  <Link className="ev-bento-cta" href="/features/landowners">
                    <span>Become a Host</span>
                    <ArrowRight size={15} />
                  </Link>
                </div>
              </article>
            </section>
          )}

          {/* Quick inline charger search strip */}
          <div className="ev-quick-finder">
            <form
              action="/"
              onSubmit={(event) => {
                event.preventDefault();
                const query = String(new FormData(event.currentTarget).get('q') ?? '').trim();
                router.push(discovery + (query ? '&q=' + encodeURIComponent(query) : ''));
              }}
            >
              <Search size={18} color="#005B57" />
              <input
                name="q"
                type="search"
                aria-label="Search chargers by city or area"
                placeholder="Search EV chargers by city, sector, or highway corridor (Lahore, Islamabad, Karachi)..."
              />
              <button type="submit" className="ev-btn-teal" style={{ minHeight: 40, padding: '0 18px', fontSize: '0.84rem' }}>
                Search Network
              </button>
            </form>
            <button
              type="button"
              className="ev-btn-outline"
              style={{ minHeight: 40, padding: '0 16px', fontSize: '0.84rem' }}
              onClick={() => setAudience(isBusiness ? 'drivers' : 'businesses')}
            >
              {isBusiness ? 'Switch to Drivers View' : 'For Businesses & Hosts'}
            </button>
          </div>
        </div>
      </section>

      {/* ── NETWORK VIDEO SHOWCASE & REAL DB STATS ────────────────────────── */}
      <div className="gs-wrap">
        <section className="gs-media gs-network">
          <ChargingFilm src="/charging-station.mp4" poster="/ev-grid-forecourt.webp" />
          <h2>
            {isBusiness ? (
              <>
                Commercial EV infrastructure
                <br />
                built for reliability
              </>
            ) : (
              <>
                Welcome to the
                <br />
                EV Grid network
              </>
            )}
          </h2>
        </section>

        <dl className="gs-stats">
          {stats.map(({ label, value, Icon }) => (
            <div key={label}>
              <Icon size={23} aria-hidden="true" />
              <dt>{label}</dt>
              <dd>{loading || error ? '—' : value.toLocaleString('en-PK')}</dd>
            </div>
          ))}
        </dl>

        <section className="gs-instructions">
          <ScrollFillHeading
            text={
              isBusiness
                ? 'Launch stations, welcome electric fleets, and manage bookings through one reliable partner platform.'
                : 'From neighborhood hosts to commercial stations, find your next charger and book a time that works for you.'
            }
          />
          <ol>
            {(isBusiness ? businessSteps : driverInstructions).map(({ title, text, Icon }) => (
              <li key={title}>
                <h3>{title}</h3>
                <p>{text}</p>
                <Icon aria-hidden="true" strokeWidth={0.65} />
              </li>
            ))}
          </ol>
          <Link
            className="gs-button"
            href={isBusiness ? '/collaborator/register?kind=station' : '/?section=How+It+Works'}
          >
            {isBusiness ? 'Start Station Registration' : 'More on how to charge'}
          </Link>
        </section>
      </div>

      <Pricing stations={stations} loading={loading} error={error} />

      {/* ── EV MARKETPLACE & VERIFIED EV SERVICES ECOSYSTEM ───────────────── */}
      {commerceVisible && <section className="ev-ecosystem-section" aria-label="EV Grid ecosystem">
        <div className="ev-saas-wrap">
          <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'flex-end', gap: 16 }}>
            <div>
              <div className="ev-hero-eyebrow" style={{ marginBottom: 10 }}>
                <CheckCircle2 size={14} />
                <span>Complete EV Mobility Ecosystem</span>
              </div>
              <h2 style={{ fontSize: 'clamp(1.75rem, 3vw, 2.5rem)', margin: 0, color: '#102A36' }}>
                {isBusiness
                  ? 'Grow with EV Grid Marketplace & Services'
                  : 'Buy EVs, Source Parts & Book Verified Specialists'}
              </h2>
            </div>
          </div>

          <div className="ev-ecosystem-grid">
            <article className="ev-eco-card">
              <div>
                <span className="ev-trust-icon" style={{ marginBottom: 14 }}>
                  <Store size={18} />
                </span>
                <h3>EV Vehicle &amp; Parts Marketplace</h3>
                <p>
                  {isBusiness
                    ? 'Sell commercial EV chargers, inverters, batteries, and fleet vehicles directly to verified EV buyers.'
                    : 'Browse electric cars, bikes, scooters, batteries, and genuine EV charging accessories in PKR.'}
                </p>
              </div>
              <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                <Link href="/marketplace" className="ev-btn-teal" style={{ minHeight: 42, fontSize: '0.86rem' }}>
                  <span>Explore Marketplace</span>
                  <ArrowRight size={15} />
                </Link>
                <Link href="/marketplace/sell" className="ev-btn-outline" style={{ minHeight: 42, fontSize: '0.86rem' }}>
                  <span>Sell EV or Parts</span>
                </Link>
              </div>
            </article>

            <article className="ev-eco-card">
              <div>
                <span className="ev-trust-icon" style={{ marginBottom: 14 }}>
                  <Wrench size={18} />
                </span>
                <h3>Verified EV Services &amp; Specialists</h3>
                <p>
                  {isBusiness
                    ? 'Apply as a verified EV diagnostic garage, battery lab, or commercial charger installation partner.'
                    : 'Find verified EV mechanics, high-voltage battery specialists, charger installers, and mobile diagnostics.'}
                </p>
              </div>
              <div style={{ display: 'flex', gap: 12, flexWrap: 'wrap' }}>
                <Link href="/services" className="ev-btn-teal" style={{ minHeight: 42, fontSize: '0.86rem' }}>
                  <span>Find EV Specialists</span>
                  <ArrowRight size={15} />
                </Link>
                <Link href="/services/register" className="ev-btn-outline" style={{ minHeight: 42, fontSize: '0.86rem' }}>
                  <span>Apply as EV Provider</span>
                </Link>
              </div>
            </article>
          </div>
        </div>
      </section>}

      <div className="gs-wrap gs-lower">
        <section className="gs-media gs-app-promo">
          <Image
            className="gs-app-art"
            src="/ev-grid-app-preview.webp"
            alt="Concept preview of the EV Grid charger map and booking screens"
            width={500}
            height={500}
            sizes="(max-width: 767px) 75vw, 40vw"
          />
          <div>
            <h2>
              {isBusiness ? (
                <>
                  Manage stations cleanly
                  <br />
                  with EV Grid Partner Ops
                </>
              ) : (
                <>
                  Charge smarter with
                  <br />
                  the EV Grid app
                </>
              )}
            </h2>
            <p>
              {isBusiness
                ? 'Onboard sites, review partner applications, and keep connector availability accurate.'
                : 'Discover chargers, check availability and plan your next booking.'}
            </p>
            <Link
              className="gs-button gs-button-light"
              href={isBusiness ? '/become-a-partner' : '/features/mobile-app'}
            >
              {isBusiness ? 'Explore Partner Program' : 'Explore EV Grid App'}
            </Link>
          </div>
        </section>

        <section className="gs-support" aria-label="Support and resources">
          <article>
            <h2>
              {isBusiness ? (
                <>
                  Ready to deploy
                  <br />
                  commercial chargers?
                </>
              ) : (
                <>
                  Need a hand
                  <br />
                  while charging?
                </>
              )}
            </h2>
            <Link
              className="gs-button gs-button-light"
              href={isBusiness ? '/collaborator/register?kind=station' : '/?section=Contact'}
            >
              {isBusiness ? 'Register a Station' : 'Get charging assistance'}
            </Link>
          </article>
          <article>
            <h3>{isBusiness ? 'Fleet & enterprise' : 'Need something else?'}</h3>
            <p>
              {isBusiness
                ? 'Dedicated depot and highway charging options.'
                : 'See how support requests will work.'}
            </p>
            <Link href={isBusiness ? '/features/fleet-charging' : '/features/support-tickets'}>
              {isBusiness ? 'Fleet solutions' : 'Support tickets'} <ArrowRight size={15} />
            </Link>
          </article>
          <article>
            <h3>{isBusiness ? 'Partner policy & SLA' : 'Find answers and charging guides'}</h3>
            <Link href={isBusiness ? '/partner-policy' : '/?section=How+It+Works'}>
              {isBusiness ? 'Read partner policy' : 'Visit the charging guide'}{' '}
              <ArrowRight size={15} />
            </Link>
          </article>
          <article>
            <h3>{isBusiness ? 'Track collaborator status' : 'Help improve the network'}</h3>
            <Link href={isBusiness ? '/application-status' : discovery}>
              {isBusiness ? 'Application status' : 'Find a station to review'}{' '}
              <ArrowRight size={15} />
            </Link>
          </article>
          <article>
            <h3>Stay connected</h3>
            <Link href="/features/news">
              EV Grid news <ArrowRight size={15} />
            </Link>
          </article>
        </section>
      </div>

      <p className="gs-statement">
        <span className="sr-only">Find, book, charge.</span>
        <span className="gs-statement-track" aria-hidden="true">
          {[-3, -2, -1, 0, 1, 2, 3].map((copy) => (
            <span className="gs-statement-copy" data-repeat={copy !== 0} key={copy}>
              Find <Zap /> Book <Zap /> Charge{' '}
              {copy !== 3 && <Zap className="gs-statement-divider" />}
            </span>
          ))}
        </span>
      </p>

      <div className="gs-wrap gs-final">
        <section className="gs-media gs-journey">
          <ChargingFilm src="/charging-connector.mp4" poster="/ev-grid-charging.webp" />
          <div>
            <p>{isBusiness ? 'Partner with EV Grid' : 'Go anywhere'}</p>
            <h2>
              {isBusiness
                ? 'Power Pakistan’s electric transition at your site.'
                : 'Find a place to charge wherever the road takes you.'}
            </h2>
            <div className="gs-journey-actions">
              <Link
                className="gs-button gs-button-light"
                href={isBusiness ? '/collaborator/register?kind=station' : discovery}
              >
                {isBusiness ? 'Register Station' : 'Find a charger'}
              </Link>
              <Link className="gs-button gs-button-ghost" href="/about">
                Find out more
              </Link>
            </div>
          </div>
        </section>
      </div>

      <div className="gs-repeat">
        <div className="gs-wrap">
          <ChargerSearch stations={stations} id="footer-charger-search" />
        </div>
      </div>

      {demoOpen ? (
        <div
          className="ev-demo-backdrop"
          role="dialog"
          aria-modal="true"
          aria-label="EV Grid Charging Demo"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDemoOpen(false);
          }}
        >
          <div className="ev-demo-dialog">
            <div className="ev-demo-head">
              <strong>EV Grid — How Charging &amp; Booking Works</strong>
              <button type="button" aria-label="Close demo" onClick={() => setDemoOpen(false)}>
                <X size={18} />
              </button>
            </div>
            <video
              src="/charging-station.mp4"
              poster="/ev-grid-forecourt.webp"
              controls
              autoPlay
              playsInline
              style={{ width: '100%', display: 'block', maxHeight: '72vh' }}
            />
          </div>
        </div>
      ) : null}
    </div>
  );
}

const information = {
  'How It Works': {
    title: 'Plan your next charge.',
    description:
      'EV Grid brings private charging hosts and commercial charging stations into one searchable network.',
    entries: [
      {
        title: 'Find a compatible charger',
        text: 'Search by city or area, then filter the map by connector, power, price or availability.',
        href: discovery,
        action: 'Find chargers',
      },
      {
        title: 'Review the cost and reserve',
        text: 'Check the connector rate and booking estimate, then choose an available time.',
        href: '/?section=Pricing',
        action: 'See how pricing works',
      },
      {
        title: 'Get ready to plug in',
        text: 'Open your booking for the timing, access details and session status.',
        href: '/dashboard/bookings',
        action: 'Open my bookings',
      },
    ],
  },
  About: {
    title: 'About EV Grid',
    description:
      'EV Grid is an independent university semester project that connects EV drivers in Pakistan with private charging hosts and commercial station operators.',
    entries: [
      {
        title: 'Drivers',
        text: 'Compare charging locations, check the connector and reserve a time that works for you.',
        href: discovery,
        action: 'Explore the map',
      },
      {
        title: 'Private hosts',
        text: 'Share a home or private charging point and manage its availability.',
        href: '/collaborator/register?kind=host',
        action: 'Become a host',
      },
      {
        title: 'Station operators',
        text: 'List your stations and manage their charging equipment and bookings.',
        href: '/collaborator/register?kind=station',
        action: 'Register a station',
      },
    ],
  },
  Contact: {
    title: 'What do you need help with?',
    description: 'Find the charging, reservation or application information you need.',
    entries: [
      {
        title: 'Charging and reservations',
        text: 'Check your reservation for charging instructions, access details or cancellation options.',
        href: '/dashboard/bookings',
        action: 'Open my bookings',
      },
      {
        title: 'Partner applications',
        text: 'See your application status and check whether EV Grid has requested more information.',
        href: '/application-status',
        action: 'Track an application',
      },
      {
        title: 'Partner policies',
        text: 'Read the policies for listing, booking and operating a charging location.',
        href: '/partner-policy',
        action: 'Read the partner policy',
      },
    ],
  },
};

export function MarketplaceInfo({ section }: { section: string }) {
  const page =
    section === 'About'
      ? information.About
      : section === 'Contact'
        ? information.Contact
        : information['How It Works'];
  return (
    <div className="gs-home gs-content-page">
      <section className={section === 'Contact' ? 'gs-content-hero gs-content-support' : 'gs-content-hero'}>
        <div className="gs-wrap">
          <h1>{section === 'Contact' ? 'How can we help?' : page.title}</h1>
          <p>{page.description}</p>
          {section === 'Contact' && (
            <Link className="gs-button gs-button-light" href="#ev-support-guides">
              Browse support
            </Link>
          )}
        </div>
      </section>
      {section === 'About' && (
        <div className="gs-wrap">
          <section className="gs-media gs-about-media">
            <ChargingFilm src="/charging-station.mp4" poster="/ev-grid-forecourt.webp" />
            <h2>Connecting drivers, hosts and stations.</h2>
          </section>
        </div>
      )}
      <section className="gs-wrap gs-content-links" id="ev-support-guides" aria-label={section}>
        {page.entries.map((entry) => (
          <article key={entry.title}>
            <h2>{entry.title}</h2>
            <p>{entry.text}</p>
            <Link className="gs-text-link" href={entry.href}>
              {entry.action} <ArrowRight size={17} />
            </Link>
          </article>
        ))}
      </section>
      {section === 'Contact' && (
        <section className="gs-wrap gs-support-ticket">
          <h2>Get in touch with our team</h2>
          <p>Support tickets are in development. For reservation details, open your booking.</p>
          <Link className="gs-button" href="/features/support-tickets">
            Support tickets
          </Link>
          <Link className="gs-text-link" href="/faq">
            Read the FAQs <ArrowRight size={17} aria-hidden="true" />
          </Link>
        </section>
      )}
    </div>
  );
}
