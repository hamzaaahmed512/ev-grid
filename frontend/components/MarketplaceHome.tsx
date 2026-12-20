'use client';

import Image from 'next/image';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useRef, type CSSProperties } from 'react';
import {
  ArrowRight,
  BarChart3,
  BatteryCharging,
  Building2,
  CalendarCheck2,
  CheckCircle2,
  Download,
  BookOpen,
  Headset,
  House,
  Mail,
  MapPin,
  MessageCircle,
  Navigation,
  Newspaper,
  PlugZap,
  Route,
  Search,
  ShieldCheck,
  Smartphone,
  Zap,
  CirclePlay,
} from 'lucide-react';
import { LoadingState } from './Interface';
import { driverGuideVideoUrl } from '@/lib/driver-guide';
import { popularNews } from '@/lib/news-posts';
import ChargingFilm from './ChargingFilm';
import HomepageQuickHelp from './HomepageQuickHelp';
import HomeInstall from './HomeInstall';
import styles from './MarketplaceHome.module.css';
import ui from './PublicHome.module.css';
import effects from './motion/motion.module.css';
import { motionConfig, motionRootProps } from './motion/config';
import { useScrollEffects } from './motion/useScrollEffects';
import HighlightText from './motion/HighlightText';
import SmoothScroll from './motion/SmoothScroll';
import StepPhone from './motion/StepPhone';
import { useAudience } from '@/lib/use-audience';
import { trackConversion } from '@/lib/conversion-events';
import { androidApkReady, androidApkUrl } from '@/lib/app-download';
import { contactEmail, contactMailto } from '@/lib/public-site';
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

function searchTo(router: ReturnType<typeof useRouter>, form: HTMLFormElement) {
  trackConversion('search_started');
  const query = String(new FormData(form).get('q') ?? '').trim();
  router.push(discovery + (query ? '&q=' + encodeURIComponent(query) : ''));
}

export function Pricing({ stations, loading, error }: { stations: ApiStation[]; loading: boolean; error: string }) {
  const categories = [
    {
      label: 'Community charging',
      note: 'Private hosts sharing a home or office charger.',
      Icon: House,
      rate: lowestConnectorRate(stations.filter((s) => s.type === 'P2P').flatMap((s) => s.connectors ?? [])),
    },
    ...(['AC', 'DC'] as const).map((type) => ({
      label: `Commercial ${type} charging`,
      note: type === 'DC' ? 'Rapid charging at commercial stations.' : 'Everyday charging at commercial stations.',
      Icon: type === 'DC' ? Zap : PlugZap,
      rate: lowestConnectorRate(
        stations.filter((s) => s.type === 'B2P').flatMap((s) => s.connectors ?? []).filter((port) => port.charging_type === type),
      ),
    })),
  ];

  return (
    <section className={`${ui.home} ${ui.section}`} id="pricing" aria-labelledby="ev-pricing">
      <div className={ui.wrap}>
        <div className={ui.sectionHead} data-reveal-group="">
          <span className={ui.eyebrow}>Pricing</span>
          <h2 id="ev-pricing">See the cost before you book.</h2>
          <p>Each host or station sets its own rate. You’ll see the price per kWh and an estimate for your booking before you confirm.</p>
        </div>
        {loading ? <LoadingState label="Loading listed rates" />
          : error ? <p className={ui.alert} role="alert">{error}</p>
          : <div className={ui.priceGrid}>
            {categories.map(({ label, note, rate, Icon }) => (
              <article key={label} className={ui.priceCard} data-reveal data-lift="">
                <span className={ui.iconTile} aria-hidden="true"><Icon size={20} /></span>
                <h3>{label}</h3>
                <p className={ui.rate}>
                  {rate == null ? <span>Rate not listed yet</span> : <><small>From</small> PKR {rate.toLocaleString('en-PK')}<small>/kWh</small></>}
                </p>
                <p>{note}</p>
              </article>
            ))}
          </div>}
        <Link className={ui.textLink} href={discovery}>Compare chargers near you <ArrowRight size={16} aria-hidden="true" /></Link>
      </div>
    </section>
  );
}

export function ChargerSearch({ stations = [], id }: { stations?: ApiStation[]; id: string }) {
  const router = useRouter();
  const suggestions = [...new Set(stations.map((station) => station.city).filter(Boolean))];
  return (
    <section className={ui.footerSearch} aria-labelledby={id + '-heading'}>
      <div>
        <h2 id={id + '-heading'}>Find your next charge</h2>
        <p>Search by city or area, or use your location.</p>
      </div>
      <form className={ui.search} action="/" onSubmit={(event) => { event.preventDefault(); searchTo(router, event.currentTarget); }}>
        <Search size={19} aria-hidden="true" />
        <label className="sr-only" htmlFor={id}>City or area</label>
        <input id={id} name="q" type="search" maxLength={160} list={suggestions.length ? id + '-suggestions' : undefined} placeholder="City or area, e.g. Gulberg" />
        <datalist id={id + '-suggestions'}>{suggestions.map((city) => <option key={city} value={city ?? ''} />)}</datalist>
        <button type="submit">Search</button>
      </form>
      <Link className={ui.nearLink} href={discovery + '&nearby=1'}><Navigation size={15} aria-hidden="true" />Use my location</Link>
    </section>
  );
}

function MiniMapIllustration() {
  return (
    <svg className={ui.mapArt} viewBox="0 0 220 150" fill="none" aria-hidden="true">
      <path d="M10 135L78 40L140 82L212 16" stroke="#B8E7D9" strokeWidth="3" strokeDasharray="5 6" />
      <path d="M4 96L216 112" stroke="#DCEFE9" strokeWidth="1.5" />
      <path d="M50 12L120 148" stroke="#DCEFE9" strokeWidth="1.5" />
      <circle cx="78" cy="72" r="15" fill="#DDF5EF" /><circle cx="78" cy="72" r="6" fill="#005B57" />
      <path d="M160 26C150 26 142 34 142 44C142 57 160 75 160 75C160 75 178 57 178 44C178 34 170 26 160 26Z" fill="#005B57" />
      <circle cx="160" cy="44" r="6" fill="#FFFFFF" />
      <circle cx="132" cy="114" r="10" fill="#DDF5EF" /><circle cx="132" cy="114" r="4.5" fill="#005B57" />
    </svg>
  );
}

const driverSteps = [
  { title: 'Find and book', text: 'Choose a charger that fits your EV and reserve a time that works for you.', Icon: MapPin },
  { title: 'Connect your EV', text: 'Check the access instructions on your booking and plug in the connector.', Icon: PlugZap },
  { title: 'Charge and go', text: 'Follow the station instructions and disconnect when you’re done.', Icon: BatteryCharging },
];

const businessSteps = [
  { title: 'Register your location', text: 'List a commercial station or a private charger in a few minutes.', Icon: Building2 },
  { title: 'Get verified', text: 'Set connector speeds, opening hours and your PKR per-kWh price.', Icon: ShieldCheck },
  { title: 'Take bookings', text: 'Accept bookings, message drivers and track usage and earnings.', Icon: BarChart3 },
];

const driverFeatures = [
  { title: 'Live charger map', text: 'See connectors, power and which chargers are free right now.', href: discovery, cta: 'Open the map', Icon: MapPin, wide: true },
  { title: 'Reserve ahead', text: 'Book a time slot so a charger is waiting when you arrive.', href: discovery, cta: 'Find a charger', Icon: CalendarCheck2 },
  { title: 'Plan a journey', text: 'Find charging stops along your route before you set off.', href: '/journey', cta: 'Plan a route', Icon: Route },
  { title: 'Message the host', text: 'Ask about access or parking right from your booking.', href: '/dashboard/bookings', cta: 'My bookings', Icon: MessageCircle },
];

const businessFeatures = [
  { title: 'Station management', text: 'Control AC and DC connectors, availability and pricing from one place.', href: '/collaborator/register?kind=station', cta: 'Register a station', Icon: PlugZap, wide: true },
  { title: 'Usage and earnings', text: 'Track sessions, energy delivered and your PKR earnings.', href: '/become-a-partner', cta: 'Partner programme', Icon: BarChart3 },
  { title: 'Bookings and messages', text: 'Accept bookings and keep drivers updated in one inbox.', href: '/become-a-partner', cta: 'How it works', Icon: MessageCircle },
  { title: 'Share a home charger', text: 'List a private charger and choose when drivers can use it.', href: '/collaborator/register?kind=host', cta: 'Become a host', Icon: House },
];

const faqs = [
  ['Do I need an account to search?', 'No. You can browse the map and compare chargers as a guest. Sign in when you’re ready to reserve.'],
  ['How do I know a charger fits my EV?', 'Each listing shows its connector types and power. Add your car under My vehicles and we’ll match compatible chargers for you.'],
  ['How much will it cost?', 'Rates vary by connector. Check the PKR per kWh on the listing and review the estimate before booking.'],
  ['How do I install the Android app?', 'Download the APK, open it and allow installs from your browser if Android asks. On iPhone, add EV Grid to your Home Screen from Safari.'],
];

export default function MarketplaceHome({ stations, loading, error }: { stations: ApiStation[]; loading: boolean; error: string }) {
  const [audience, setAudience] = useAudience();
  const home = useRef<HTMLDivElement>(null);
  const router = useRouter();

  // Scroll animations: settings live in ./motion/config.ts
  useScrollEffects(home, `${audience}:${loading}`);

  const publicStations = stations.filter((station) => !station.is_demo);
  const totalAvailable = publicStations.reduce((count, station) => count + (station.connectors?.filter((port) => port.status === 'AVAILABLE').length ?? 0), 0);
  const cityCount = new Set(publicStations.map((station) => station.city?.trim().toLocaleLowerCase('en-PK')).filter(Boolean)).size;
  const hostCount = publicStations.filter((station) => station.type === 'P2P').length;
  const ready = !loading && !error && publicStations.length > 0;
  const spotlight = publicStations.find((station) => station.connectors?.some((port) => port.status === 'AVAILABLE'));
  const spotlightFree = spotlight?.connectors?.filter((port) => port.status === 'AVAILABLE').length ?? 0;

  const stats = [
    { label: 'Charging locations', value: stations.length, Icon: MapPin },
    { label: 'Points free now', value: totalAvailable, Icon: Zap },
    { label: 'Cities covered', value: cityCount, Icon: Building2 },
    { label: 'Private hosts', value: hostCount, Icon: House },
  ];

  const isBusiness = audience === 'businesses';
  const features = isBusiness ? businessFeatures : driverFeatures;
  const steps = isBusiness ? businessSteps : driverSteps;

  return (
    <div ref={home} className={`${styles.home} ${ui.home} ${effects.root}`} data-audience-view={audience} {...motionRootProps}>
      <SmoothScroll />
      {/* ── Hero ─────────────────────────────────────────── */}
      <section className={ui.hero} data-parallax-hero="">
        <div className={`${ui.wrap} ${ui.heroGrid}`}>
          <div className={ui.heroCopy} data-layer="copy">
            {isBusiness
              ? <span className={ui.pill}><Building2 size={14} aria-hidden="true" />For hosts and charging stations</span>
              : <span className={ui.pill}><span className={ui.liveDot} aria-hidden="true" />{ready ? `${totalAvailable.toLocaleString('en-PK')} charging points free right now` : 'Pakistan’s EV charging network'}</span>}
            <h1>
              {isBusiness ? <>Put your charger <span>on the map</span></> : <>Find EV chargers <span>across Pakistan</span></>}
            </h1>
            <p className={ui.lead}>
              {isBusiness
                ? 'List a commercial station or share a private charger. Take bookings, message drivers and track your earnings in PKR.'
                : 'Find and reserve EV charging with private hosts and commercial stations in Lahore and across Pakistan.'}
            </p>

            {isBusiness ? (
              <div className={ui.heroActions}>
                <Link href="/collaborator/register?kind=station" className={ui.primary}><Building2 size={17} aria-hidden="true" />Register a station<ArrowRight size={17} aria-hidden="true" /></Link>
                <Link href="/collaborator/register?kind=host" className={ui.secondary}><House size={17} aria-hidden="true" />Become a host</Link>
              </div>
            ) : (
              <>
                <form className={`${ui.search} ${ui.heroSearch}`} action="/" onSubmit={(event) => { event.preventDefault(); searchTo(router, event.currentTarget); }}>
                  <Search size={20} aria-hidden="true" />
                  <label className="sr-only" htmlFor="hero-search">Search chargers by city or area</label>
                  <input id="hero-search" name="q" type="search" maxLength={160} placeholder="Search a city or area" />
                  <button type="submit">Search</button>
                </form>
                <div className={ui.heroActions}>
                  <Link href={discovery + '&nearby=1'} className={ui.primary} onClick={() => trackConversion('search_started')}>
                    <Navigation size={17} aria-hidden="true" />Chargers near me
                  </Link>
                  <Link href="#charging-steps" className={ui.ghost}>How it works</Link>
                </div>
              </>
            )}

            {ready && <dl className={ui.heroStats}>
              {stats.slice(0, 3).map(({ label, value }) => <div key={label}><dt>{label}</dt><dd>{value.toLocaleString('en-PK')}</dd></div>)}
            </dl>}
          </div>

          <div className={ui.heroVisual} data-hero-visual="">
            <figure className={ui.heroImage} data-layer="image">
              <Image src={isBusiness ? '/ev-grid-forecourt.webp' : '/ev-grid-lahore-hero.webp'}
                alt={isBusiness ? 'A commercial EV charging forecourt with solar canopy' : 'An illustrated EV charging scene with Minar-e-Pakistan in the background'}
                fill priority sizes="(max-width: 960px) 100vw, 50vw" />
              <figcaption><MapPin size={13} aria-hidden="true" />{isBusiness ? 'Commercial charging' : 'Lahore, Pakistan'} <span>Concept image</span></figcaption>
            </figure>
            {!isBusiness && spotlight && <Link href={`${discovery}&station=${spotlight.id}`} className={`${ui.float} ${ui.floatTop}`} data-layer="front" prefetch={false}>
              <span className={ui.floatIcon} aria-hidden="true"><Zap size={17} /></span>
              <span><strong>{spotlight.name}</strong><small>{spotlight.city} · {spotlightFree} free now</small></span>
            </Link>}
            <div className={`${ui.float} ${ui.floatBottom}`} data-layer="front" aria-hidden="true">
              <span className={ui.floatIcon}>{isBusiness ? <BarChart3 size={17} /> : <CalendarCheck2 size={17} />}</span>
              <span><strong>{isBusiness ? 'Bookings and earnings' : 'Reserve ahead'}</strong><small>{isBusiness ? 'Tracked in your partner portal' : 'Your charger waits for you'}</small></span>
            </div>
          </div>
        </div>
      </section>

      <HomeInstall />

      {/* ── Features ─────────────────────────────────────── */}
      <section className={ui.section} aria-labelledby="home-features">
        <div className={ui.wrap}>
          <div className={ui.sectionHead} data-reveal-group="">
            <span className={ui.eyebrow}>{isBusiness ? 'For partners' : 'For drivers'}</span>
            <HighlightText id="home-features" text={isBusiness ? 'Everything you need to run a charger.' : 'Everything you need to charge with confidence.'} />
          </div>
          <div className={ui.featureGrid} data-layout={isBusiness ? 'even' : undefined}>
            {features.map(({ title, text, href, cta, Icon, wide }) => (
              <Link key={title} href={href} className={ui.feature} data-wide={(wide && !isBusiness) || undefined} data-reveal data-lift="">
                <span className={ui.iconTile} aria-hidden="true"><Icon size={20} /></span>
                <h3>{title}</h3>
                <p>{text}</p>
                <span className={ui.cardLink}>{cta}<ArrowRight size={15} aria-hidden="true" /></span>
                {wide && !isBusiness && <MiniMapIllustration />}
              </Link>
            ))}
          </div>
        </div>
      </section>

      {/* ── How it works ─────────────────────────────────── */}
      <section className={`${ui.section} ${ui.steps} ${effects.pin}`} id="charging-steps" aria-labelledby="home-steps"
        data-pin-steps={motionConfig.pinnedSteps.enabled || undefined} style={{ '--steps': steps.length } as CSSProperties}>
        <div className={`${ui.wrap} ${effects.stage}`}>
          <div className={ui.sectionHead} data-reveal-group="">
            <span className={ui.eyebrow}>How it works</span>
            <h2 id="home-steps">{isBusiness ? 'Start taking bookings in three steps.' : 'Charging in three simple steps.'}</h2>
          </div>
          <ol className={ui.stepList}>
            {steps.map(({ title, text, Icon }, index) => (
              <li key={title} data-reveal data-step="">
                <span className={ui.stepNumber}>{index + 1}</span>
                <Icon className={ui.stepIcon} size={30} strokeWidth={1.6} aria-hidden="true" />
                <h3>{title}</h3>
                <p>{text}</p>
              </li>
            ))}
          </ol>
          <div className={ui.stepActions} data-step-actions="">
            <Link className={ui.primaryLight} href={isBusiness ? '/collaborator/register?kind=station' : '/?section=How+It+Works'}>
              {isBusiness ? 'Start your registration' : 'Read the charging guide'}<ArrowRight size={17} aria-hidden="true" />
            </Link>
            {!isBusiness && <a className={ui.ghostLight} href={driverGuideVideoUrl} target="_blank" rel="noopener noreferrer">
              <CirclePlay size={17} aria-hidden="true" />Watch the video guide
            </a>}
          </div>
          <StepPhone screens={isBusiness ? ['list', 'shield', 'bars'] : ['map', 'plug', 'battery']} />
        </div>
      </section>

      {/* ── Network ──────────────────────────────────────── */}
      <section className={ui.section} aria-labelledby="home-network">
        <div className={ui.wrap}>
          <div data-parallax-film=""><div className={ui.film}>
            <ChargingFilm src="/charging-station.mp4" poster="/ev-grid-forecourt.webp" />
            <div className={ui.filmCopy}>
              <HighlightText id="home-network" text={isBusiness ? 'Charging infrastructure built for reliability.' : 'Welcome to the EV Grid network.'} />
              <p>Private hosts and commercial stations, together in one searchable network.</p>
            </div>
          </div></div>
          <dl className={ui.statGrid}>
            {stats.map(({ label, value, Icon }) => (
              <div key={label} data-reveal>
                <Icon size={20} aria-hidden="true" />
                <dd>{loading || error || !(label === 'Charging locations' ? stations.length : publicStations.length) ? '—' : value.toLocaleString('en-PK')}</dd>
                <dt>{label}</dt>
              </div>
            ))}
          </dl>
        </div>
      </section>

      {!isBusiness && <Pricing stations={stations} loading={loading} error={error} />}

      {/* ── Download the app ─────────────────────────────── */}
      {androidApkReady && <section className={ui.section} id="download-app" aria-labelledby="home-app">
        <div className={ui.wrap}>
          <div className={ui.appCard}>
            <div className={ui.appCopy} data-reveal-group="">
              <span className={ui.pillLight}><Smartphone size={14} aria-hidden="true" />EV Grid for Android</span>
              <h2 id="home-app">Take EV Grid with you.</h2>
              <p>Find chargers, book a slot and follow your charging session from your phone.</p>
              <ul>
                <li><CheckCircle2 size={17} aria-hidden="true" />Live charger map and bookings</li>
                <li><CheckCircle2 size={17} aria-hidden="true" />Messages from hosts and stations</li>
                <li><CheckCircle2 size={17} aria-hidden="true" />Same account as the website</li>
              </ul>
              <div className={ui.appActions}>
                <a className={ui.download} href={androidApkUrl} download onClick={() => trackConversion('app_download')}>
                  <Download size={20} aria-hidden="true" />
                  <span><small>Download for Android</small><strong>Get the APK</strong></span>
                </a>
                <p className={ui.appNote}>Free. If Android asks, allow installs from your browser.<br />On iPhone, add EV Grid to your Home Screen from Safari.</p>
              </div>
            </div>
            <div className={ui.appArt} aria-hidden="true">
              <Image src="/ev-grid-app-preview.webp" alt="" width={520} height={520} sizes="(max-width: 960px) 80vw, 40vw" />
            </div>
          </div>
        </div>
      </section>}

      {/* ── Partner call-out (drivers view) ──────────────── */}
      {!isBusiness && <section className={ui.section} aria-labelledby="home-partners">
        <div className={ui.wrap}>
          <div className={ui.partner}>
            <div data-reveal-group="">
              <span className={ui.eyebrow}>Have a charger?</span>
              <h2 id="home-partners">Earn by sharing it with EV drivers.</h2>
              <p>Hosts and stations set their own price and hours. We handle bookings and messages.</p>
            </div>
            <div className={ui.partnerCards} data-reveal-group="">
              <Link href="/collaborator/register?kind=host" className={ui.partnerCard} data-lift="">
                <House size={22} aria-hidden="true" /><strong>Become a host</strong><small>Share a home or office charger</small><ArrowRight size={18} aria-hidden="true" />
              </Link>
              <Link href="/collaborator/register?kind=station" className={ui.partnerCard} data-lift="">
                <Building2 size={22} aria-hidden="true" /><strong>Register a station</strong><small>List a commercial charging site</small><ArrowRight size={18} aria-hidden="true" />
              </Link>
            </div>
          </div>
        </div>
      </section>}

      {/* ── Popular news ─────────────────────────────────── */}
      <section className={ui.section} aria-labelledby="home-news">
        <div className={ui.wrap}>
          <div className={ui.news}>
            <div className={ui.newsIntro} data-reveal-group="">
              <span className={ui.eyebrow}>Popular news</span>
              <h2 id="home-news">What EV drivers in Pakistan are reading.</h2>
              <p>Policy updates, charging tips and trip planning, in plain language.</p>
              <Link href="/features/news" className={ui.primary}><Newspaper size={17} aria-hidden="true" />See all news</Link>
            </div>
            <ol className={ui.newsList} data-reveal-group="">
              {popularNews().map((post, index) => (
                <li key={post.slug}>
                  <Link href={`/features/news/${post.slug}`} className={ui.newsItem} data-lift="">
                    <span className={ui.newsRank} aria-hidden="true">{index + 1}</span>
                    <span className={ui.newsText}>
                      <small><span>{post.category}</span>{post.trending && <b>Trending</b>}</small>
                      <strong>{post.title}</strong>
                    </span>
                    <ArrowRight size={18} aria-hidden="true" />
                  </Link>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>

      {/* ── FAQ & help ───────────────────────────────────── */}
      <section className={ui.section} aria-labelledby="home-faq">
        <div className={`${ui.wrap} ${ui.helpGrid}`}>
          <div className={ui.faq} data-reveal-group="">
            <span className={ui.eyebrow}>Questions</span>
            <h2 id="home-faq">Frequently asked</h2>
            {faqs.filter(([question]) => androidApkReady || !question.includes('Android app')).map(([question, answer]) => <details key={question}><summary>{question}</summary><p>{answer}</p></details>)}
            <Link className={ui.textLink} href="/faq">See all FAQs <ArrowRight size={16} aria-hidden="true" /></Link>
          </div>
          <aside className={ui.help} data-reveal>
            <span className={ui.iconTileLight} aria-hidden="true"><Headset size={22} /></span>
            <h2>{isBusiness ? 'Questions about partnering?' : 'Need a hand while charging?'}</h2>
            <p>{isBusiness ? 'Read the partner policy or track your application.' : 'Our team can help with bookings, access and payments.'}</p>
            <div className={`${styles.supportActions} ${ui.helpActions}`}>
              <Link className={ui.primaryLight} href={isBusiness ? '/partner-policy' : '/support'}>{isBusiness ? 'Partner policy' : 'Contact support'}</Link>
              <HomepageQuickHelp isBusiness={isBusiness} />
            </div>
            <nav className={ui.helpLinks} aria-label="More help">
              <a href={contactMailto()}><Mail size={15} aria-hidden="true" />{contactEmail}<ArrowRight size={15} aria-hidden="true" /></a>
              <Link href={isBusiness ? '/application-status' : '/?section=How+It+Works'}><BookOpen size={15} aria-hidden="true" />{isBusiness ? 'Application status' : 'Charging guide'}<ArrowRight size={15} aria-hidden="true" /></Link>
              <Link href="/features/news"><Newspaper size={15} aria-hidden="true" />EV Grid news<ArrowRight size={15} aria-hidden="true" /></Link>
            </nav>
          </aside>
        </div>
      </section>

      {/* ── Closing call to action ───────────────────────── */}
      <section className={`${ui.section} ${ui.last}`} aria-labelledby="home-final">
        <div className={ui.wrap}>
          <div data-parallax-film=""><div className={`${ui.film} ${ui.finalFilm}`}>
            <ChargingFilm src="/charging-connector.mp4" poster="/ev-grid-charging.webp" />
            <div className={ui.filmCopy}>
              <span className={ui.pillLight}>{isBusiness ? 'Partner with EV Grid' : 'Go anywhere'}</span>
              <HighlightText id="home-final" text={isBusiness ? 'Power Pakistan’s electric transition at your site.' : 'Find a place to charge wherever the road takes you.'} />
              <div className={ui.inlineActions}>
                <Link className={ui.primaryLight} href={isBusiness ? '/collaborator/register?kind=station' : discovery}>{isBusiness ? 'Register a station' : 'Find a charger'}<ArrowRight size={17} aria-hidden="true" /></Link>
                <button type="button" className={ui.ghostLight} onClick={() => { setAudience(isBusiness ? 'drivers' : 'businesses'); window.scrollTo({ top: 0, behavior: 'smooth' }); }}>
                  {isBusiness ? 'I drive an EV' : 'I have a charger'}
                </button>
              </div>
            </div>
          </div></div>
        </div>
      </section>
    </div>
  );
}

const chargingGuide = {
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
};

export function MarketplaceInfo() {
  return (
    <div className="gs-home gs-content-page">
      <section className="gs-content-hero">
        <div className="gs-wrap">
          <h1>{chargingGuide.title}</h1>
          <p>{chargingGuide.description}</p>
        </div>
      </section>
      <section className="gs-wrap gs-content-links" aria-label="How it works">
        {chargingGuide.entries.map((entry) => (
          <article key={entry.title}>
            <h2>{entry.title}</h2>
            <p>{entry.text}</p>
            <Link className="gs-text-link" href={entry.href}>
              {entry.action} <ArrowRight size={17} aria-hidden="true" />
            </Link>
          </article>
        ))}
      </section>
    </div>
  );
}
