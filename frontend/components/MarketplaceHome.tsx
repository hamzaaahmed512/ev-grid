'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, BatteryCharging, Building2, House, MapPin, Navigation, PlugZap, ReceiptText, Search, Zap } from 'lucide-react';
import { LoadingState } from './Interface';
import ChargingFilm from './ChargingFilm';
import ScrollFillHeading from './ScrollFillHeading';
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

export function Pricing({ stations, loading, error }: {
  stations: ApiStation[];
  loading: boolean;
  error: string;
}) {
  const categories = [
    { label: 'Community charging', rate: lowestConnectorRate(stations.filter(s => s.type === 'P2P').flatMap(s => s.connectors ?? [])) },
    ...(['DC', 'AC'] as const).map(type => ({
      label: 'Commercial ' + type + ' charging',
      rate: lowestConnectorRate(stations.filter(s => s.type === 'B2P').flatMap(s => s.connectors ?? []).filter(port => port.charging_type === type)),
    })),
  ];
  return (
    <section className="gs-pricing" aria-labelledby="ev-pricing">
      <div className="gs-wrap gs-price-layout">
        <div className="gs-price-intro"><h2 id="ev-pricing">See the cost of charging before you book.</h2>
          <p>Rates are set by each host or station. Review the price per kWh and your booking estimate when choosing a charger.</p>
          <Link className="gs-text-link" href={discovery}>Compare chargers <ArrowRight size={16}/></Link>
        </div>
        <div className="gs-price-cards">
          <Link href="/features/membership" className="gs-price-member"><h3>EV Grid Membership</h3><p>Coming soon. Get notified when memberships are available.</p><ArrowRight size={19}/></Link>
          {loading ? <LoadingState label="Loading listed rates"/> : error ? <p role="alert">{error}</p> : categories.map(({label,rate}) => (
            <article key={label}><div className="gs-rate">{rate == null ? 'Rate unavailable' : <><strong>From PKR {rate.toLocaleString('en-PK')}</strong><small> / kWh</small></>}</div><h3>{label}</h3></article>
          ))}
        </div>
      </div>
    </section>
  );
}

export function ChargerSearch({ stations = [], id }: { stations?: ApiStation[]; id: string }) {
  const router = useRouter();
  const suggestions = [...new Set(stations.map(station => station.city).filter(Boolean))];
  return <section className="gs-search-grid" aria-labelledby={id + '-heading'}>
    <div className="gs-search-card">
      <h2 id={id + '-heading'}>Go anywhere</h2>
      <Link className="gs-text-link" href={discovery + '&nearby=1'}><Navigation size={15} fill="currentColor"/> Use my location</Link>
      <form action="/" onSubmit={event => {
        event.preventDefault();
        const query = String(new FormData(event.currentTarget).get('q') ?? '').trim();
        router.push(discovery + (query ? '&q=' + encodeURIComponent(query) : ''));
      }}>
        <input type="hidden" name="section" value="Find Chargers"/>
        <label className="sr-only" htmlFor={id}>City, area or postal code</label>
        <input id={id} name="q" type="search" maxLength={160} list={suggestions.length ? id + '-suggestions' : undefined} placeholder="Search city, area or postal code..."/>
        <datalist id={id + '-suggestions'}>{suggestions.map(city => <option key={city} value={city ?? ''}/>)}</datalist>
        <button type="submit" aria-label="Search chargers"><Search size={20}/></button>
      </form>
    </div>
    <Link className="gs-search-link" href="/features/mobile-app"><strong>Explore<br/>EV Grid App</strong><ArrowRight size={24}/><Image className="gs-search-app" src="/ev-grid-app-preview.webp" alt="" width={90} height={90}/></Link>
    <Link className="gs-search-link" href="/features/receipts"><strong>Find your<br/>charging receipt</strong><ArrowRight size={24}/><ReceiptText className="gs-search-art" aria-hidden="true"/></Link>
  </section>;
}

const instructions = [
  { title: 'Find and book', text: 'Choose a charger and reserve a time that works for you.', Icon: MapPin },
  { title: 'Connect your EV', text: 'Check the access instructions and securely plug in the connector.', Icon: PlugZap },
  { title: 'Complete your charge', text: 'Follow the station instructions and disconnect when you’re done.', Icon: BatteryCharging },
];

export default function MarketplaceHome({ stations, loading, error }: {
  stations: ApiStation[];
  loading: boolean;
  error: string;
}) {
  const stats = [
    { label: 'charging locations', value: stations.length, Icon: MapPin },
    { label: 'reported available points', value: stations.reduce((count, station) => count + (station.connectors?.filter(port => port.status === 'AVAILABLE').length ?? 0), 0), Icon: Zap },
    { label: 'cities covered', value: new Set(stations.map(station => station.city).filter(Boolean)).size, Icon: Building2 },
    { label: 'private host locations', value: stations.filter(station => station.type === 'P2P').length, Icon: House },
  ];
  return <div className="gs-home">
    <section className="gs-intro gs-wrap">
      <h1>EV charging <Zap aria-hidden="true" fill="currentColor"/> made easy</h1>
      <p>Find and reserve EV charging across Pakistan. Explore community chargers and commercial stations, then book a time that works for you.</p>
    </section>
    <div className="gs-wrap">
      <ChargerSearch stations={stations} id="home-charger-search"/>
      <section className="gs-media gs-network">
        <ChargingFilm src="/charging-station.mp4" poster="/ev-grid-forecourt.webp"/>
        <h2>Welcome to the<br/>EV Grid network</h2>
      </section>
      <dl className="gs-stats">{stats.map(({label,value,Icon}) => <div key={label}><Icon size={23} aria-hidden="true"/><dt>{label}</dt><dd>{loading || error ? '—' : value.toLocaleString('en-PK')}</dd></div>)}</dl>
      <section className="gs-instructions">
        <ScrollFillHeading text="From neighborhood hosts to commercial stations, find your next charger and book a time that works for you."/>
        <ol>{instructions.map(({title,text,Icon}) => <li key={title}><h3>{title}</h3><p>{text}</p><Icon aria-hidden="true" strokeWidth={.65}/></li>)}</ol>
        <Link className="gs-button" href="/?section=How+It+Works">More on how to charge</Link>
      </section>
    </div>
    <Pricing stations={stations} loading={loading} error={error}/>
    <div className="gs-wrap gs-lower">
      <section className="gs-media gs-app-promo">
        <Image className="gs-app-art" src="/ev-grid-app-preview.webp" alt="Concept preview of the EV Grid charger map and booking screens" width={500} height={500} sizes="(max-width: 767px) 75vw, 40vw"/>
        <div><h2>Charge smarter with<br/> the EV Grid app</h2><p>Discover chargers, check availability and plan your next booking.</p><Link className="gs-button gs-button-light" href="/features/mobile-app">Explore EV Grid App</Link></div>
      </section>
      <section className="gs-support" aria-label="Support and feedback">
        <article><h2>Need a hand<br/>while charging?</h2><Link className="gs-button gs-button-light" href="/?section=Contact">Get charging assistance</Link></article>
        <article><h3>Need something else?</h3><p>See how support requests will work.</p><Link href="/features/support-tickets">Support tickets <ArrowRight size={15}/></Link></article>
        <article><h3>Find answers and charging guides</h3><Link href="/?section=How+It+Works">Visit the charging guide <ArrowRight size={15}/></Link></article>
        <article><h3>Help improve the network</h3><Link href={discovery}>Find a station to review <ArrowRight size={15}/></Link></article>
        <article><h3>Stay connected</h3><Link href="/features/news">EV Grid news <ArrowRight size={15}/></Link></article>
      </section>
    </div>
    <p className="gs-statement">
      <span className="sr-only">Find, book, charge.</span>
      <span className="gs-statement-track" aria-hidden="true">
        {[-3, -2, -1, 0, 1, 2, 3].map(copy => (
          <span className="gs-statement-copy" data-repeat={copy !== 0} key={copy}>
            Find <Zap/> Book <Zap/> Charge {copy !== 3 && <Zap className="gs-statement-divider"/>}
          </span>
        ))}
      </span>
    </p>
    <div className="gs-wrap gs-final">
      <section className="gs-media gs-journey">
        <ChargingFilm src="/charging-connector.mp4" poster="/ev-grid-charging.webp"/>
        <div><p>Go anywhere</p><h2>Find a place to charge wherever the road takes you.</h2>
          <div className="gs-journey-actions"><Link className="gs-button gs-button-light" href={discovery}>Find a charger</Link><Link className="gs-button gs-button-ghost" href="/?section=About">Find out more</Link></div></div>
      </section>
    </div>
    <div className="gs-repeat"><div className="gs-wrap"><ChargerSearch stations={stations} id="footer-charger-search"/></div></div>
  </div>;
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
  return <div className="gs-home gs-content-page">
    <section className={section === 'Contact' ? 'gs-content-hero gs-content-support' : 'gs-content-hero'}>
      <div className="gs-wrap">
        <h1>{section === 'Contact' ? 'How can we help?' : page.title}</h1><p>{page.description}</p>
        {section === 'Contact' && <Link className="gs-button gs-button-light" href="#ev-support-guides">Browse support</Link>}
      </div>
    </section>
    {section === 'About' && <div className="gs-wrap">
      <section className="gs-media gs-about-media"><ChargingFilm src="/charging-station.mp4" poster="/ev-grid-forecourt.webp"/><h2>Connecting drivers, hosts and stations.</h2></section>
    </div>}
    <section className="gs-wrap gs-content-links" id="ev-support-guides" aria-label={section}>
      {page.entries.map(entry => <article key={entry.title}>
        <h2>{entry.title}</h2><p>{entry.text}</p>
        <Link className="gs-text-link" href={entry.href}>{entry.action} <ArrowRight size={17}/></Link>
      </article>)}
    </section>
    {section === 'Contact' && <section className="gs-wrap gs-support-ticket">
      <h2>Get in touch with our team</h2><p>Support tickets are in development. For reservation details, open your booking.</p>
      <Link className="gs-button" href="/features/support-tickets">Support tickets</Link>
    </section>}
  </div>;
}
