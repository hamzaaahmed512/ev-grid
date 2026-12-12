import App from '../components/App';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { isEvGridAndroidApp } from '@/lib/android-app';

const publicSections = ['Find Chargers', 'How It Works', 'Pricing'];

export default async function Page({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const params = await searchParams;
  if (!Object.keys(params).length && isEvGridAndroidApp((await headers()).get('user-agent'))) {
    redirect('/login');
  }
  const { section, q, nearby, station } = params;
  if (section === 'About') redirect('/about');
  if (section === 'Contact') redirect('/support');
  const initialSection = typeof section === 'string' && publicSections.includes(section) ? section : 'Home';
  const discoveryQuery = initialSection === 'Find Chargers' && typeof q === 'string' ? q.slice(0, 160) : '';
  const useLocation = initialSection === 'Find Chargers' && nearby === '1';

  const stationId = typeof station === 'string' && /^\d+$/.test(station) ? Number(station) : 0;
  const featuredStation = initialSection === 'Find Chargers' && Number.isSafeInteger(stationId) && stationId > 0
    ? stationId
    : undefined;

  return (
    <App key={JSON.stringify([initialSection, discoveryQuery, useLocation, featuredStation])}
      initialSection={initialSection} discoveryQuery={discoveryQuery} featuredStation={featuredStation}/>
  );
}
