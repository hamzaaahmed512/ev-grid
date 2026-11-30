import App from '../components/App';

const publicSections = ['Find Chargers', 'How It Works', 'Pricing', 'About', 'Contact'];

export default async function Page({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const { section, q, nearby, station } = await searchParams;
  const initialSection = typeof section === 'string' && publicSections.includes(section) ? section : 'Home';
  const discoveryQuery = initialSection === 'Find Chargers' && typeof q === 'string' ? q.slice(0, 160) : '';
  const useLocation = initialSection === 'Find Chargers' && nearby === '1';

  const stationId = typeof station === 'string' && /^\d+$/.test(station) ? Number(station) : 0;
  const featuredStation = initialSection === 'Find Chargers' && Number.isSafeInteger(stationId) && stationId > 0
    ? stationId
    : undefined;

  return (
    <App key={JSON.stringify([initialSection, discoveryQuery, useLocation, featuredStation])}
      initialSection={initialSection} discoveryQuery={discoveryQuery} nearby={useLocation} featuredStation={featuredStation}/>
  );
}
