import App from '../components/App';
import type { Metadata } from 'next';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { isEvGridAndroidApp } from '@/lib/android-app';
import { reservationId } from '@/lib/reservation-return';
import { defaultDescription, marketingMetadata } from '@/lib/marketing-metadata';
import { publicStation } from '@/lib/public-station';
import { stationShareUrl } from '@/lib/public-site';

const publicSections = ['Find Chargers', 'How It Works', 'Pricing'];

type PageProps = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata({ searchParams }: PageProps): Promise<Metadata> {
  const { section, station } = await searchParams;
  if (section === 'Find Chargers') {
    const id = reservationId(station);
    const listing = id ? await publicStation(id) : null;
    if (listing && !listing.is_demo) {
      const description = `View connector types, tariffs and reported availability for ${listing.name}${listing.city ? ` in ${listing.city}` : ''} on EV Grid.`;
      return marketingMetadata(`${listing.name} | EV Grid`, description, stationShareUrl(listing.id));
    }
    return marketingMetadata('Find EV chargers | EV Grid', defaultDescription, '/?section=Find+Chargers');
  }
  if (section === 'Pricing') return marketingMetadata('EV charging prices | EV Grid', 'Compare listed charging tariffs in PKR per kWh on EV Grid.', '/?section=Pricing');
  if (section === 'How It Works') return marketingMetadata('How EV Grid works', 'Learn how to find a compatible charger, review the price and reserve a charging slot.', '/?section=How+It+Works');
  return marketingMetadata('EV Grid | Find EV chargers in Pakistan', defaultDescription, '/');
}

export default async function Page({ searchParams }: PageProps) {
  const params = await searchParams;
  if (!Object.keys(params).length && isEvGridAndroidApp((await headers()).get('user-agent'))) {
    redirect('/login');
  }
  const { section, q, nearby, station, reserve } = params;
  if (section === 'About') redirect('/about');
  if (section === 'Contact') redirect('/support');
  const initialSection = typeof section === 'string' && publicSections.includes(section) ? section : 'Home';
  const discoveryQuery = initialSection === 'Find Chargers' && typeof q === 'string' ? q.slice(0, 160) : '';
  const useLocation = initialSection === 'Find Chargers' && nearby === '1';
  const reservationStation = initialSection === 'Find Chargers' ? reservationId(reserve) : undefined;

  const stationId = typeof station === 'string' && /^\d+$/.test(station) ? Number(station) : 0;
  const featuredStation = initialSection === 'Find Chargers' && Number.isSafeInteger(stationId) && stationId > 0
    ? stationId
    : undefined;
  const listing = featuredStation ? await publicStation(featuredStation) : null;
  const structuredData = listing?.verified_partner && listing.type === 'B2P' && !listing.is_demo && !listing.approximate_location
    ? {
        '@context': 'https://schema.org',
        '@type': 'LocalBusiness',
        name: listing.name,
        description: 'Electric vehicle charging station',
        url: stationShareUrl(listing.id),
        address: { '@type': 'PostalAddress', streetAddress: listing.address ?? undefined, addressLocality: listing.city ?? undefined, addressCountry: 'PK' },
      }
    : null;

  return (
    <>
    {['Home', 'Find Chargers', 'Pricing', 'How It Works'].includes(initialSection) && <link rel="preload" href="/api/stations" as="fetch" crossOrigin="use-credentials" />}
    {structuredData && <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData).replace(/</g, '\\u003c') }} />}
    <App key={JSON.stringify([initialSection, discoveryQuery, useLocation, featuredStation, reservationStation])}
      initialSection={initialSection} discoveryQuery={discoveryQuery} featuredStation={featuredStation}
      useLocation={useLocation} reservationStation={reservationStation}/>
    </>
  );
}
