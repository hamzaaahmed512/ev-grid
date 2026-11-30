'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowDownRight, ArrowRight, LocateFixed, MapPin, Search } from 'lucide-react';
import { LoadingState } from './Interface';
import type { ApiStation } from '@/lib/api';

const discovery = '/?section=Find+Chargers';
const steps = [
  ['Find a charger', 'Search by area and check whether the connector fits your vehicle.'],
  ['Reserve your time', 'Review the listed price and choose an available slot.'],
  ['Arrive and plug in', 'Open your reservation for the location and access details.'],
];

export function lowestConnectorRate(connectors: ApiStation['connectors']): number | null {
  let lowest = Infinity;
  for (const connector of connectors ?? []) {
    if (connector.price_per_kwh == null) continue;
    const rate = Number(connector.price_per_kwh);
    if (Number.isFinite(rate) && rate >= 0) lowest = Math.min(lowest, rate);
  }
  return Number.isFinite(lowest) ? lowest : null;
}

export function Pricing({ stations, loading, error }: {
  stations: ApiStation[];
  loading: boolean;
  error: string;
}) {
  const rate = lowestConnectorRate(stations.flatMap(station => station.connectors ?? []));

  return (
    <section className="ev-editorial-pricing container" aria-labelledby="ev-pricing">
      <div><h2 id="ev-pricing">Know the rate before you book.</h2>
        <p>Each location sets its own rate. Compare prices in PKR per kWh and review the booking estimate before reserving.</p>
        <Link className="btn btn-primary" href={discovery}>Compare chargers <ArrowRight size={16}/></Link>
      </div>
      <div className="ev-editorial-rate">
        {loading ? <LoadingState label="Loading listed rates"/> : error ? <p>{error}</p> : rate != null ? <>
          <span>Lowest listed connector rate</span>
          <strong>PKR {rate.toLocaleString('en-PK')} <small>/ kWh</small></strong>
        </> : <p>Rates appear here when locations publish them.</p>}
      </div>
    </section>
  );
}

export default function MarketplaceHome({ stations, loading, error, featured }: {
  stations: ApiStation[];
  loading: boolean;
  error: string;
  featured: React.ReactNode;
}) {
  const router = useRouter();
  const cities = new Set(stations.map(station => station.city).filter(Boolean)).size;
  const connectors = stations.reduce((count, station) => count + (station.connectors?.length ?? 0), 0);

  return <>
    <section className="ev-editorial-hero">
      <div className="ev-editorial-intro">
        <p className="ev-editorial-kicker">EV charging in Pakistan</p>
        <h1>Find your<br/>next charge<span>.</span></h1>
        <p>Discover and reserve chargers shared by local hosts and commercial stations.</p>
        <form className="ev-editorial-search" action="/" onSubmit={event => {
          event.preventDefault();
          const values = new FormData(event.currentTarget);
          const query = String(values.get('q') ?? '').trim();
          router.push(discovery + (query ? '&q=' + encodeURIComponent(query) : ''));
        }}>
          <input type="hidden" name="section" value="Find Chargers"/>
          <label className="sr-only" htmlFor="ev-home-query">City or area</label>
          <Search size={21} aria-hidden="true"/>
          <input id="ev-home-query" name="q" type="search" maxLength={160} placeholder="City or area"/>
          <button className="btn btn-primary" type="submit">Search <ArrowRight size={16}/></button>
        </form>
        <Link className="ev-editorial-nearby" href={discovery + '&nearby=1'}><LocateFixed size={18}/> Use my location</Link>
      </div>
      <div className="ev-editorial-photo">
        <Image src="/ev-grid-charging.webp" alt="An electric car plugged into a charging pedestal in a brick courtyard" fill priority sizes="(max-width: 760px) 100vw, 53vw"/>
        <Link href={discovery} className="ev-editorial-photo-link"><MapPin size={18}/> Explore the map <ArrowDownRight size={18}/></Link>
      </div>
    </section>

    <section className="ev-editorial-network" aria-label="Charging network">
      <div className="container ev-editorial-network-inner">
        <h2>The EV Grid network</h2>
        <dl>
          <div><dt>Listed locations</dt><dd>{loading || error ? '—' : stations.length}</dd></div>
          <div><dt>Cities</dt><dd>{loading || error ? '—' : cities}</dd></div>
          <div><dt>Listed connectors</dt><dd>{loading || error ? '—' : connectors}</dd></div>
        </dl>
      </div>
    </section>

    <section className="container ev-editorial-section">
      <div className="ev-editorial-section-heading"><h2>Featured locations</h2><Link href={discovery}>View all chargers <ArrowRight size={17}/></Link></div>
      {featured}
    </section>
    <section className="ev-editorial-guide">
      <div className="container ev-editorial-section">
        <div className="ev-editorial-section-heading"><h2>From search to charging.</h2><Link href="/?section=How+It+Works">How it works <ArrowRight size={17}/></Link></div>
        <ol>{steps.map(([title, description]) => <li key={title}><h3>{title}</h3><p>{description}</p></li>)}</ol>
      </div>
    </section>
    <Pricing stations={stations} loading={loading} error={error}/>
    <section className="ev-editorial-partners">
      <div className="container ev-editorial-section">
        <h2>Put your charger on the map.</h2>
        <p>Share a private charger or list commercial stations for EV drivers in your area.</p>
        <div className="ev-editorial-partner-links">
          <Link href="/collaborator/register?kind=host">Become a host <ArrowRight size={18}/></Link>
          <Link href="/collaborator/register?kind=station">Register a station <ArrowRight size={18}/></Link>
          <Link href="/become-a-partner">Explore partnerships <ArrowRight size={18}/></Link>
        </div>
      </div>
    </section>
    <section className="container ev-editorial-section ev-editorial-faq">
      <div><h2>Need a hand?</h2><Link href="/?section=Contact">Contact and support <ArrowRight size={17}/></Link></div>
      <div>
        <details><summary>How do I find a compatible charger?</summary><p>Open the charger map, then use More filters to choose your connector type and charging speed.</p></details>
        <details><summary>How much will my charge cost?</summary><p>Compare listed rates in PKR per kWh. Open the reservation form to see an estimate for your chosen charger.</p></details>
        <details><summary>When can I see a private host’s address?</summary><p>Discovery displays the approximate area. Check your reservation for access and address information.</p></details>
      </div>
    </section>
    <section className="ev-editorial-outro"><div className="container ev-editorial-section">
      <h2>More places to plug in.</h2><p>EV Grid connects drivers with people and businesses that have charging capacity to share.</p>
      <div className="inline-actions"><Link className="btn btn-primary" href={discovery}>Find a charger <ArrowRight size={16}/></Link><Link href="/?section=About">About EV Grid <ArrowRight size={16}/></Link></div>
    </div></section>
  </>;
}

const information = {
  'How It Works': {
    title: 'Plan your next charge.',
    description: 'EV Grid brings private charging hosts and commercial charging stations into one searchable network.',
    entries: [
      { title: 'Find a compatible charger', text: 'Search by city or area, then filter the map by connector, power, price or availability.', href: discovery, action: 'Find chargers' },
      { title: 'Review the cost and reserve', text: 'Check the connector rate and booking estimate, then choose an available time.', href: '/?section=Pricing', action: 'See how pricing works' },
      { title: 'Get ready to plug in', text: 'Open your booking for the timing, access details and session status.', href: '/dashboard/bookings', action: 'Open my bookings' },
    ],
  },
  About: {
    title: 'More ways to charge across Pakistan.',
    description: 'EV Grid connects drivers with people and businesses that have charging capacity to share.',
    entries: [
      { title: 'Drivers', text: 'Compare charging locations, check the connector and reserve a time that works for you.', href: discovery, action: 'Explore the map' },
      { title: 'Private hosts', text: 'Share a home or private charging point and manage its availability.', href: '/collaborator/register?kind=host', action: 'Become a host' },
      { title: 'Station operators', text: 'List your stations and manage their charging equipment and bookings.', href: '/collaborator/register?kind=station', action: 'Register a station' },
    ],
  },
  Contact: {
    title: 'What do you need help with?',
    description: 'Find the charging, reservation or application information you need.',
    entries: [
      { title: 'Charging and reservations', text: 'Check your reservation for charging instructions, access details or cancellation options.', href: '/dashboard/bookings', action: 'Open my bookings' },
      { title: 'Partner applications', text: 'See your application status and check whether EV Grid has requested more information.', href: '/application-status', action: 'Track an application' },
      { title: 'Partner policies', text: 'Read the policies for listing, booking and operating a charging location.', href: '/partner-policy', action: 'Read the partner policy' },
    ],
  },
};

export function MarketplaceInfo({ section }: { section: string }) {
  const page = section === 'About' ? information.About : section === 'Contact' ? information.Contact : information['How It Works'];
  return <>
    <section className="ev-editorial-guide">
      <div className="container ev-editorial-section ev-editorial-info">
        <h1>{page.title}</h1><p>{page.description}</p>
      </div>
    </section>
    <section className="container ev-editorial-section ev-editorial-info-links" aria-label={section}>
      {page.entries.map(entry => <article key={entry.title}>
        <h2>{entry.title}</h2><p>{entry.text}</p>
        <Link href={entry.href}>{entry.action} <ArrowRight size={17}/></Link>
      </article>)}
    </section>
  </>;
}
