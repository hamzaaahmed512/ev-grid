'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  BatteryCharging,
  Bike,
  CarFront,
  Compass,
  Cpu,
  MapPin,
  Package,
  Search,
  Sparkles,
  Wrench,
  Zap,
} from 'lucide-react';
import { EmptyState, ErrorNotice } from '@/components/Interface';
import { ListingCard, ListingGridSkeleton } from './ListingCard';
import {
  marketplaceApi,
  MarketplaceApiError,
  type MarketplaceCategory,
  type MarketplaceKind,
  type MarketplaceListing,
} from '@/lib/api/marketplace';
import { useMarketplaceFavorites } from '@/lib/use-marketplace-favorites';
import { useAuth } from '@/lib/auth-context';

const DISCOVERY_CITIES = [
  'Lahore',
  'Karachi',
  'Islamabad',
  'Rawalpindi',
  'Faisalabad',
  'Multan',
  'Peshawar',
] as const;

const vehicleSilhouettes: Record<string, string> = {
  'electric-motorcycles': 'M6 15a3 3 0 1 0 0 6 3 3 0 0 0 0-6Zm12 0a3 3 0 1 0 0 6 3 3 0 0 0 0-6ZM6 18l3-6h5l4 6m-9-6-2-2H4m10 2-1-4h3',
  'electric-scooters': 'M5 18a2 2 0 1 0 0 4 2 2 0 0 0 0-4Zm14 0a2 2 0 1 0 0 4 2 2 0 0 0 0-4ZM5 18h11l3-12h-3',
  'electric-three-wheelers': 'M5 18a2 2 0 1 0 0 4 2 2 0 0 0 0-4Zm7 0a2 2 0 1 0 0 4 2 2 0 0 0 0-4Zm8 0a2 2 0 1 0 0 4 2 2 0 0 0 0-4ZM3 18V9h10l5 9M4 13h12M3 18h17',
};

function CategoryIcon({ kind, slug }: { kind: MarketplaceKind; slug: string }) {
  if (kind === 'vehicle') {
    const silhouette = vehicleSilhouettes[slug];
    if (silhouette) {
      return (
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d={silhouette} />
        </svg>
      );
    }
    if (slug === 'electric-bicycles') return <Bike size={18} aria-hidden="true" />;
    if (slug === 'electric-cars') return <CarFront size={18} aria-hidden="true" />;
    return <Zap size={18} aria-hidden="true" />;
  }
  if (slug.includes('batter') || slug === 'bms') return <BatteryCharging size={18} aria-hidden="true" />;
  if (slug.includes('charg')) return <Zap size={18} aria-hidden="true" />;
  if (slug.includes('motor') || slug.includes('controller') || slug.includes('inverter') || slug.includes('converter')) {
    return <Cpu size={18} aria-hidden="true" />;
  }
  if (slug === 'spare-parts') return <Wrench size={18} aria-hidden="true" />;
  return <Package size={18} aria-hidden="true" />;
}

export default function MarketplaceLandingView() {
  const router = useRouter();
  const { user } = useAuth();
  const { favoriteIds, busyIds, favoriteFeedback, clearFavoriteFeedback, toggleFavorite } =
    useMarketplaceFavorites();

  const [searchKind, setSearchKind] = useState<MarketplaceKind>('vehicle');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchCity, setSearchCity] = useState('');

  const [vehicleCategories, setVehicleCategories] = useState<MarketplaceCategory[]>([]);
  const [partCategories, setPartCategories] = useState<MarketplaceCategory[]>([]);
  const [featured, setFeatured] = useState<MarketplaceListing[]>([]);
  const [recent, setRecent] = useState<MarketplaceListing[]>([]);
  const [recommended, setRecommended] = useState<MarketplaceListing[]>([]);
  const [loadingMain, setLoadingMain] = useState(true);
  const [mainError, setMainError] = useState('');

  const [selectedCity, setSelectedCity] = useState<string>(user?.city || 'Lahore');
  const [cityListings, setCityListings] = useState<MarketplaceListing[]>([]);
  const [cityTotal, setCityTotal] = useState(0);
  const [cityLoading, setCityLoading] = useState(true);
  const [cityError, setCityError] = useState('');

  useEffect(() => {
    if (user?.city) {
      setSelectedCity(user.city);
    }
  }, [user?.city]);

  const loadMarketplaceOverview = useCallback(async () => {
    setLoadingMain(true);
    setMainError('');
    try {
      const [categories, newestPage, viewsPage] = await Promise.all([
        marketplaceApi.listCategories(),
        marketplaceApi.browseListings({ sort: 'newest', page_size: 9 }),
        marketplaceApi.browseListings({ sort: 'views', page_size: 6 }),
      ]);
      setVehicleCategories(categories.filter(c => c.kind === 'vehicle'));
      setPartCategories(categories.filter(c => c.kind === 'part'));

      const newestItems = newestPage.items;
      const featuredItems = newestItems.filter(item => item.is_featured);
      setFeatured(featuredItems.length > 0 ? featuredItems.slice(0, 3) : newestItems.slice(0, 3));
      setRecent(newestItems.slice(0, 6));
      setRecommended(viewsPage.items.slice(0, 6));
    } catch (err) {
      setMainError(
        err instanceof MarketplaceApiError
          ? err.message
          : 'Could not load marketplace listings right now.',
      );
    } finally {
      setLoadingMain(false);
    }
  }, []);

  const loadCityListings = useCallback(async (cityName: string) => {
    setCityLoading(true);
    setCityError('');
    try {
      const page = await marketplaceApi.browseListings({
        location: cityName,
        sort: 'newest',
        page_size: 6,
      });
      setCityListings(page.items);
      setCityTotal(page.total);
    } catch (err) {
      setCityError(
        err instanceof MarketplaceApiError
          ? err.message
          : 'Could not load location-based listings.',
      );
    } finally {
      setCityLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadMarketplaceOverview();
  }, [loadMarketplaceOverview]);

  useEffect(() => {
    void loadCityListings(selectedCity);
  }, [selectedCity, loadCityListings]);

  function handleHeroSearch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const params = new URLSearchParams();
    if (searchQuery.trim()) params.set('q', searchQuery.trim());
    if (searchCity.trim()) params.set('location', searchCity.trim());
    const qs = params.toString();
    router.push(
      `/marketplace/${searchKind === 'vehicle' ? 'vehicles' : 'parts'}${qs ? `?${qs}` : ''}`,
    );
  }

  return (
    <>
      <section className="mp-hero" aria-label="EV Grid Marketplace">
        <div className="mp-wrap mp-hero-grid">
          <div>
            <span className="mp-hero-kicker">
              <Sparkles size={13} aria-hidden="true" /> Pakistan EV Marketplace
            </span>
            <h1>
              Buy &amp; sell <span>electric vehicles</span> and EV parts.
            </h1>
            <p className="mp-hero-lead">
              Discover verified EV cars, two-wheelers, batteries, BMS units, motors, and chargers
              across Pakistan with transparent PKR pricing and category-verified specifications.
            </p>

            <form className="mp-search-bar" onSubmit={handleHeroSearch} role="search">
              <label className="sr-only" htmlFor="mp-hero-kind">
                Listing type
              </label>
              <select
                id="mp-hero-kind"
                value={searchKind}
                onChange={e => setSearchKind(e.target.value as MarketplaceKind)}
              >
                <option value="vehicle">Electric Vehicles</option>
                <option value="part">EV Parts</option>
              </select>

              <label className="sr-only" htmlFor="mp-hero-q">
                Search vehicles or parts
              </label>
              <input
                id="mp-hero-q"
                type="search"
                value={searchQuery}
                onChange={e => setSearchQuery(e.target.value)}
                placeholder="Search Nissan Leaf, Yadea scooter, 72V battery, CCS2 charger…"
              />

              <label className="sr-only" htmlFor="mp-hero-city">
                City or area
              </label>
              <input
                id="mp-hero-city"
                type="text"
                value={searchCity}
                onChange={e => setSearchCity(e.target.value)}
                placeholder="City (e.g. Lahore)"
              />

              <button type="submit" className="btn btn-primary">
                <Search size={16} aria-hidden="true" />
                Search
              </button>
            </form>
          </div>

          <aside className="mp-hero-panel" aria-label="Marketplace highlights">
            <div className="mp-hero-stat-grid">
              <div className="mp-hero-stat">
                <strong>{vehicleCategories.length || 6}</strong>
                <span>Vehicle categories</span>
              </div>
              <div className="mp-hero-stat">
                <strong>{partCategories.length || 10}</strong>
                <span>Component categories</span>
              </div>
              <div className="mp-hero-stat">
                <strong>PKR</strong>
                <span>Transparent local pricing</span>
              </div>
              <div className="mp-hero-stat">
                <strong>Direct</strong>
                <span>Seller inquiry inbox</span>
              </div>
            </div>
            <div className="inline-actions">
              <Link href="/marketplace/vehicles" className="btn btn-white">
                Browse Vehicles <ArrowRight size={15} />
              </Link>
              <Link href="/marketplace/parts" className="btn btn-outline">
                Browse Parts
              </Link>
              <Link href="/marketplace/sell" className="btn btn-primary">
                Sell an item
              </Link>
            </div>
          </aside>
        </div>
      </section>

      {favoriteFeedback && (
        <div className="mp-wrap" style={{ marginTop: 18 }}>
          <div className="ui-notice" role="status" style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
            <span>{favoriteFeedback}</span>
            <button type="button" className="link-button" onClick={clearFavoriteFeedback}>
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Categories */}
      <section className="mp-section">
        <div className="mp-wrap">
          <div className="mp-section-head">
            <div>
              <p className="eyebrow">Electric Vehicles</p>
              <h2>Browse by vehicle category</h2>
              <p>Each vehicle category validates the battery, range, and drivetrain metrics that matter.</p>
            </div>
            <Link href="/marketplace/vehicles" className="link-button">
              All vehicles <ArrowRight size={15} />
            </Link>
          </div>

          {loadingMain ? (
            <div className="mp-category-grid" aria-busy="true">
              {Array.from({ length: 6 }).map((_, i) => (
                <div key={i} className="mp-category-card">
                  <div className="mp-skeleton-box" style={{ width: 40, height: 40 }} />
                  <div style={{ flex: 1, display: 'grid', gap: 6 }}>
                    <div className="mp-skeleton-box" style={{ height: 14, width: '70%' }} />
                    <div className="mp-skeleton-box" style={{ height: 12, width: '45%' }} />
                  </div>
                </div>
              ))}
            </div>
          ) : (
            <div className="mp-category-grid">
              {vehicleCategories.map(cat => (
                <Link
                  key={cat.id}
                  href={`/marketplace/vehicles?category_slug=${encodeURIComponent(cat.slug)}`}
                  className="mp-category-card"
                >
                  <span className="mp-category-icon">
                    <CategoryIcon kind="vehicle" slug={cat.slug} />
                  </span>
                  <div>
                    <strong>{cat.name}</strong>
                    <small>Explore listings</small>
                  </div>
                </Link>
              ))}
            </div>
          )}

          <div className="mp-section-head" style={{ marginTop: 42 }}>
            <div>
              <p className="eyebrow">Components &amp; Accessories</p>
              <h2>Browse EV parts &amp; equipment</h2>
              <p>Batteries, BMS, motors, controllers, chargers, inverters, and spare parts.</p>
            </div>
            <Link href="/marketplace/parts" className="link-button">
              All EV parts <ArrowRight size={15} />
            </Link>
          </div>

          {!loadingMain && (
            <div className="mp-category-grid">
              {partCategories.map(cat => (
                <Link
                  key={cat.id}
                  href={`/marketplace/parts?category_slug=${encodeURIComponent(cat.slug)}`}
                  className="mp-category-card"
                >
                  <span className="mp-category-icon">
                    <CategoryIcon kind="part" slug={cat.slug} />
                  </span>
                  <div>
                    <strong>{cat.name}</strong>
                    <small>Explore parts</small>
                  </div>
                </Link>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Featured Listings */}
      <section className="mp-section mp-section-alt">
        <div className="mp-wrap">
          <div className="mp-section-head">
            <div>
              <p className="eyebrow">Highlighted</p>
              <h2>Featured listings</h2>
              <p>Top active vehicles and components from verified marketplace sellers.</p>
            </div>
            <Link href="/marketplace/vehicles" className="link-button">
              Explore catalogue <ArrowRight size={15} />
            </Link>
          </div>

          {loadingMain ? (
            <ListingGridSkeleton count={3} />
          ) : mainError ? (
            <ErrorNotice message={mainError} retry={loadMarketplaceOverview} />
          ) : featured.length === 0 ? (
            <EmptyState
              title="No featured listings yet"
              description="Be the first seller to publish an EV or component on the marketplace."
              action={
                <Link href="/marketplace/sell" className="btn btn-primary">
                  Create a listing
                </Link>
              }
            />
          ) : (
            <div className="mp-listing-grid">
              {featured.map(item => (
                <ListingCard
                  key={item.id}
                  listing={item}
                  favorited={favoriteIds.has(item.id)}
                  favoriteBusy={busyIds.has(item.id)}
                  onToggleFavorite={toggleFavorite}
                />
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Recently Added */}
      <section className="mp-section">
        <div className="mp-wrap">
          <div className="mp-section-head">
            <div>
              <p className="eyebrow">Fresh arrivals</p>
              <h2>Recently added listings</h2>
              <p>Newest published electric vehicles and parts ready for inquiry.</p>
            </div>
            <div className="inline-actions">
              <Link href="/marketplace/vehicles?sort=newest" className="btn btn-outline btn-sm">
                Latest Vehicles
              </Link>
              <Link href="/marketplace/parts?sort=newest" className="btn btn-outline btn-sm">
                Latest Parts
              </Link>
            </div>
          </div>

          {loadingMain ? (
            <ListingGridSkeleton count={6} />
          ) : mainError ? (
            <ErrorNotice message={mainError} retry={loadMarketplaceOverview} />
          ) : recent.length === 0 ? (
            <EmptyState
              title="No active listings published yet"
              description="Published vehicle and component listings will appear here."
              action={
                <Link href="/marketplace/sell" className="btn btn-primary">
                  List your EV or part
                </Link>
              }
            />
          ) : (
            <div className="mp-listing-grid">
              {recent.map(item => (
                <ListingCard
                  key={item.id}
                  listing={item}
                  favorited={favoriteIds.has(item.id)}
                  favoriteBusy={busyIds.has(item.id)}
                  onToggleFavorite={toggleFavorite}
                />
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Recommended Listings */}
      <section className="mp-section mp-section-alt">
        <div className="mp-wrap">
          <div className="mp-section-head">
            <div>
              <p className="eyebrow">Trending &amp; Recommended</p>
              <h2>Popular with EV buyers</h2>
              <p>Most-viewed listings across the EV Grid marketplace.</p>
            </div>
            <Link href="/marketplace/vehicles?sort=views" className="link-button">
              View most popular <ArrowRight size={15} />
            </Link>
          </div>

          {loadingMain ? (
            <ListingGridSkeleton count={3} />
          ) : mainError ? (
            <ErrorNotice message={mainError} retry={loadMarketplaceOverview} />
          ) : recommended.length === 0 ? (
            <EmptyState
              title="Recommendations will appear as buyers browse"
              description="Check back soon or browse all available categories."
            />
          ) : (
            <div className="mp-listing-grid">
              {recommended.map(item => (
                <ListingCard
                  key={item.id}
                  listing={item}
                  favorited={favoriteIds.has(item.id)}
                  favoriteBusy={busyIds.has(item.id)}
                  onToggleFavorite={toggleFavorite}
                />
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Location-based Discovery */}
      <section className="mp-section">
        <div className="mp-wrap">
          <div className="mp-section-head">
            <div>
              <p className="eyebrow">
                <Compass size={12} aria-hidden="true" style={{ verticalAlign: 'middle' }} /> Local Discovery
              </p>
              <h2>Discover near {selectedCity}</h2>
              <p>
                Pick a city to inspect EVs and parts available locally ({cityTotal} active{' '}
                {cityTotal === 1 ? 'listing' : 'listings'}).
              </p>
            </div>
            <Link
              href={`/marketplace/vehicles?location=${encodeURIComponent(selectedCity)}`}
              className="link-button"
            >
              Browse all in {selectedCity} <ArrowRight size={15} />
            </Link>
          </div>

          <div className="mp-city-pills" role="group" aria-label="Filter discovery by city">
            {DISCOVERY_CITIES.map(city => (
              <button
                key={city}
                type="button"
                className="mp-pill"
                aria-pressed={selectedCity.toLowerCase() === city.toLowerCase()}
                onClick={() => setSelectedCity(city)}
              >
                <MapPin size={14} aria-hidden="true" />
                {city}
              </button>
            ))}
          </div>

          {cityLoading ? (
            <ListingGridSkeleton count={3} />
          ) : cityError ? (
            <ErrorNotice message={cityError} retry={() => loadCityListings(selectedCity)} />
          ) : cityListings.length === 0 ? (
            <EmptyState
              title={`No active listings in ${selectedCity} yet`}
              description="Try another city above or browse all listings across Pakistan."
              action={
                <Link href="/marketplace/sell" className="btn btn-outline">
                  Post a listing in {selectedCity}
                </Link>
              }
            />
          ) : (
            <div className="mp-listing-grid">
              {cityListings.map(item => (
                <ListingCard
                  key={item.id}
                  listing={item}
                  favorited={favoriteIds.has(item.id)}
                  favoriteBusy={busyIds.has(item.id)}
                  onToggleFavorite={toggleFavorite}
                />
              ))}
            </div>
          )}
        </div>
      </section>
    </>
  );
}
