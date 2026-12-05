'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  BatteryCharging,
  Cpu,
  MapPin,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Wrench,
  Zap,
} from 'lucide-react';
import {
  DeliveryMode,
  ProviderSort,
  PublicServiceProvider,
  ServiceCategory,
  ServiceListing,
  servicesApi,
  ServicesApiError,
} from '@/lib/api/services';
import { ProviderCard, ProviderCardSkeleton } from './ProviderCard';
import { ServiceListingCard } from './ServiceListingCard';

const DISCOVERY_CITIES = ['Lahore', 'Karachi', 'Islamabad', 'Rawalpindi', 'Faisalabad', 'Multan'];

function categoryIcon(slug: string) {
  if (slug.includes('battery')) return BatteryCharging;
  if (slug.includes('diagnostic') || slug.includes('motor')) return Cpu;
  if (slug.includes('charging')) return Zap;
  if (slug.includes('conversion')) return Sparkles;
  return Wrench;
}

function buildStartingPriceMap(listings: ServiceListing[]): Record<number, number> {
  const map: Record<number, number> = {};
  for (const item of listings) {
    if (item.price == null || item.price <= 0) continue;
    if (item.pricing_type === 'QUOTE' || item.pricing_type === 'QUOTE_REQUIRED') continue;
    const prev = map[item.provider_id];
    if (prev == null || item.price < prev) {
      map[item.provider_id] = item.price;
    }
  }
  return map;
}

export function ServicesLandingView() {
  const [categories, setCategories] = useState<ServiceCategory[]>([]);
  const [featuredProviders, setFeaturedProviders] = useState<PublicServiceProvider[]>([]);
  const [directoryProviders, setDirectoryProviders] = useState<PublicServiceProvider[]>([]);
  const [directoryTotal, setDirectoryTotal] = useState(0);
  const [directoryPages, setDirectoryPages] = useState(1);
  const [popularServices, setPopularServices] = useState<ServiceListing[]>([]);
  const [startingPrices, setStartingPrices] = useState<Record<number, number>>({});

  // Search & filter controls
  const [heroSearch, setHeroSearch] = useState('');
  const [heroCity, setHeroCity] = useState('');
  const [q, setQ] = useState('');
  const [selectedSlug, setSelectedSlug] = useState('');
  const [city, setCity] = useState('');
  const [minExperience, setMinExperience] = useState('');
  const [minPrice, setMinPrice] = useState('');
  const [maxPrice, setMaxPrice] = useState('');
  const [minRating, setMinRating] = useState('');
  const [deliveryMode, setDeliveryMode] = useState<'' | DeliveryMode>('');
  const [sort, setSort] = useState<ProviderSort>('recommended');
  const [page, setPage] = useState(1);
  const [filtersOpen, setFiltersOpen] = useState(false);

  const [loadingBoot, setLoadingBoot] = useState(true);
  const [loadingDirectory, setLoadingDirectory] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const loadBootstrap = useCallback(async () => {
    setLoadingBoot(true);
    try {
      const [cats, featuredPage, listingsPage] = await Promise.all([
        servicesApi.listCategories(),
        servicesApi.browseVerifiedProviders({ sort: 'rating', page: 1, page_size: 4 }),
        servicesApi.browseListings({ sort: 'newest', page: 1, page_size: 12 }),
      ]);
      setCategories(cats);
      setFeaturedProviders(featuredPage.items);
      setPopularServices(listingsPage.items.slice(0, 6));
      setStartingPrices(buildStartingPriceMap(listingsPage.items));
    } catch (err) {
      const msg = err instanceof ServicesApiError ? err.message : 'Unable to load EV service categories.';
      setError(msg);
    } finally {
      setLoadingBoot(false);
    }
  }, []);

  const loadDirectory = useCallback(async () => {
    setLoadingDirectory(true);
    setError(null);
    try {
      const result = await servicesApi.browseVerifiedProviders({
        q: q.trim() || undefined,
        category_slug: selectedSlug || undefined,
        location: city.trim() || undefined,
        min_experience: minExperience ? Number(minExperience) : undefined,
        min_price: minPrice ? Number(minPrice) : undefined,
        max_price: maxPrice ? Number(maxPrice) : undefined,
        min_rating: minRating ? Number(minRating) : undefined,
        delivery_mode: deliveryMode || undefined,
        sort,
        page,
        page_size: 9,
      });
      setDirectoryProviders(result.items);
      setDirectoryTotal(result.total);
      setDirectoryPages(result.pages);
    } catch (err) {
      const msg =
        err instanceof ServicesApiError
          ? err.message
          : 'Could not load verified EV professionals right now.';
      setError(msg);
      setDirectoryProviders([]);
      setDirectoryTotal(0);
    } finally {
      setLoadingDirectory(false);
    }
  }, [city, deliveryMode, maxPrice, minExperience, minPrice, minRating, page, q, selectedSlug, sort]);

  useEffect(() => {
    void loadBootstrap();
  }, [loadBootstrap]);

  useEffect(() => {
    void loadDirectory();
  }, [loadDirectory]);

  const activeFilterCount = useMemo(() => {
    let count = 0;
    if (q.trim()) count += 1;
    if (selectedSlug) count += 1;
    if (city.trim()) count += 1;
    if (minExperience) count += 1;
    if (minPrice || maxPrice) count += 1;
    if (minRating) count += 1;
    if (deliveryMode) count += 1;
    return count;
  }, [city, deliveryMode, maxPrice, minExperience, minPrice, minRating, q, selectedSlug]);

  function handleHeroSubmit(event: React.FormEvent) {
    event.preventDefault();
    setQ(heroSearch);
    setCity(heroCity);
    setPage(1);
    const el = document.getElementById('verified-directory');
    if (el) el.scrollIntoView({ behavior: 'smooth' });
  }

  function clearFilters() {
    setHeroSearch('');
    setHeroCity('');
    setQ('');
    setSelectedSlug('');
    setCity('');
    setMinExperience('');
    setMinPrice('');
    setMaxPrice('');
    setMinRating('');
    setDeliveryMode('');
    setSort('recommended');
    setPage(1);
  }

  return (
    <div className="mp-page svc-directory-page">
      <div className="mp-wrap">
        {/* Hero */}
        <section className="mp-hero svc-hero">
          <div className="svc-scope-note">
            <ShieldCheck size={14} />
            <span>Exclusively Verified EV Specialists across Pakistan</span>
          </div>
          <h1>Trusted EV Mechanics, Battery &amp; Diagnostic Specialists</h1>
          <p>
            Discover verified workshops and mobile EV technicians for electric cars, motorcycles,
            scooters, batteries, home EV chargers, and EV conversions.
          </p>

          <form className="mp-search-bar svc-search-bar" onSubmit={handleHeroSubmit}>
            <div className="svc-search-field">
              <Search size={18} aria-hidden="true" />
              <input
                type="text"
                aria-label="Search EV specialists or services"
                placeholder="Battery repair, EV diagnostics…"
                value={heroSearch}
                onChange={(e) => setHeroSearch(e.target.value)}
              />
            </div>
            <div className="svc-search-field">
              <MapPin size={17} aria-hidden="true" />
              <input
                type="text"
                aria-label="Filter by city or service area"
                placeholder="City (e.g. Lahore, Karachi)"
                value={heroCity}
                onChange={(e) => setHeroCity(e.target.value)}
              />
            </div>
            <button type="submit" className="mp-btn-primary">
              Find EV Specialists
            </button>
            <Link href="/services/register" className="mp-btn-outline" style={{ background: '#ffffff' }}>
              Apply as EV Provider
            </Link>
          </form>
        </section>

        {/* EV Specialization Categories */}
        <section className="mp-section">
          <div className="mp-section-head">
            <div>
              <h2>EV Specialization Categories</h2>
              <p>Only dedicated EV automotive, battery, motor, charging, and diagnostic experts.</p>
            </div>
            {selectedSlug ? (
              <button
                type="button"
                className="mp-btn-outline"
                onClick={() => {
                  setSelectedSlug('');
                  setPage(1);
                }}
              >
                Show all specializations
              </button>
            ) : null}
          </div>

          {loadingBoot && categories.length === 0 ? (
            <div className="mp-category-grid">
              {[1, 2, 3, 4, 5, 6].map((idx) => (
                <div key={idx} className="mp-skeleton-box" style={{ height: 112 }} />
              ))}
            </div>
          ) : (
            <div className="mp-category-grid">
              {categories.map((cat) => {
                const Icon = categoryIcon(cat.slug);
                const active = selectedSlug === cat.slug;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    className="mp-category-card"
                    style={{
                      textAlign: 'left',
                      cursor: 'pointer',
                      borderColor: active ? '#10b981' : undefined,
                      background: active ? '#ecfdf5' : undefined,
                    }}
                    onClick={() => {
                      setSelectedSlug(active ? '' : cat.slug);
                      setPage(1);
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <div className="mp-category-badge">
                        <Icon size={18} />
                      </div>
                      {active ? <span className="svc-badge svc-badge-verified">Selected</span> : null}
                    </div>
                    <h3>{cat.name}</h3>
                    <p>{cat.description || 'Verified EV technical service category.'}</p>
                  </button>
                );
              })}
            </div>
          )}
        </section>

        {/* Location-Based Discovery */}
        <section className="mp-section">
          <div className="mp-section-head">
            <div>
              <h2>Location-Based Discovery</h2>
              <p>Jump straight to verified EV garages and mobile technicians near you.</p>
            </div>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 10 }}>
            <button
              type="button"
              className={!city ? 'mp-btn-primary' : 'mp-btn-outline'}
              onClick={() => {
                setCity('');
                setHeroCity('');
                setPage(1);
              }}
            >
              All Pakistan Cities
            </button>
            {DISCOVERY_CITIES.map((cityName) => {
              const isSelected = city.toLowerCase() === cityName.toLowerCase();
              return (
                <button
                  key={cityName}
                  type="button"
                  className={isSelected ? 'mp-btn-primary' : 'mp-btn-outline'}
                  onClick={() => {
                    setCity(isSelected ? '' : cityName);
                    setHeroCity(isSelected ? '' : cityName);
                    setPage(1);
                  }}
                >
                  <MapPin size={14} />
                  <span>{cityName}</span>
                </button>
              );
            })}
          </div>
        </section>

        {/* Featured Verified Professionals */}
        {featuredProviders.length > 0 ? (
          <section className="mp-section">
            <div className="mp-section-head">
              <div>
                <h2>Featured EV Professionals</h2>
                <p>Top-rated verified EV workshops and high-voltage technicians.</p>
              </div>
              <a href="#verified-directory" className="mp-btn-ghost">
                Explore full directory
              </a>
            </div>
            <div className="svc-provider-grid">
              {featuredProviders.map((provider) => (
                <ProviderCard
                  key={provider.id}
                  provider={provider}
                  startingPrice={startingPrices[provider.id] ?? null}
                />
              ))}
            </div>
          </section>
        ) : null}

        {/* Verified Professional Directory with Search & Filters */}
        <section id="verified-directory" className="mp-section">
          <div className="mp-section-head">
            <div>
              <h2>Verified EV Professionals Directory</h2>
              <p>
                Only verification-approved EV specialists appear in this public directory.{' '}
                {!loadingDirectory ? `(${directoryTotal} found)` : ''}
              </p>
            </div>
            <div className="svc-directory-controls">
              <button
                type="button"
                className="mp-btn-outline svc-filter-toggle"
                aria-controls="svc-directory-filters"
                aria-expanded={filtersOpen}
                onClick={() => setFiltersOpen(open => !open)}
              >
                <SlidersHorizontal size={16} aria-hidden="true" /> Filters{activeFilterCount > 0 ? ` (${activeFilterCount})` : ''}
              </button>
              <label>
                <span>Sort:</span>
                <select
                  aria-label="Sort verified professionals"
                  className="mp-select"
                  value={sort}
                  onChange={(e) => {
                    setSort(e.target.value as ProviderSort);
                    setPage(1);
                  }}
                >
                  <option value="recommended">Recommended</option>
                  <option value="rating">Highest Rated</option>
                  <option value="experience">Most Experienced</option>
                  <option value="newest">Recently Verified</option>
                </select>
              </label>
            </div>
          </div>

          <div className="mp-browse-layout">
            {/* Filters Panel */}
            <aside className="mp-filters-panel svc-directory-filters" id="svc-directory-filters" data-open={filtersOpen} aria-label="Filter EV professionals">
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
                <h3 style={{ margin: 0, display: 'flex', alignItems: 'center', gap: 8 }}>
                  <SlidersHorizontal size={16} />
                  <span>Filters {activeFilterCount > 0 ? `(${activeFilterCount})` : ''}</span>
                </h3>
                {activeFilterCount > 0 ? (
                  <button
                    type="button"
                    className="mp-btn-ghost"
                    style={{ padding: '4px 8px', fontSize: '0.8rem' }}
                    onClick={clearFilters}
                  >
                    Reset
                  </button>
                ) : null}
              </div>

              <div className="mp-filter-group">
                <label htmlFor="svc-filter-q">Keyword or skill</label>
                <input
                  id="svc-filter-q"
                  className="mp-input"
                  type="text"
                  placeholder="e.g. LFP battery, OBD2, charger"
                  value={q}
                  onChange={(e) => {
                    setQ(e.target.value);
                    setPage(1);
                  }}
                />
              </div>

              <div className="mp-filter-group">
                <label htmlFor="svc-filter-cat">EV Specialization</label>
                <select
                  id="svc-filter-cat"
                  className="mp-select"
                  value={selectedSlug}
                  onChange={(e) => {
                    setSelectedSlug(e.target.value);
                    setPage(1);
                  }}
                >
                  <option value="">All EV specializations</option>
                  {categories.map((cat) => (
                    <option key={cat.id} value={cat.slug}>
                      {cat.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="mp-filter-group">
                <label htmlFor="svc-filter-city">City or area</label>
                <input
                  id="svc-filter-city"
                  className="mp-input"
                  type="text"
                  placeholder="Lahore, DHA, Islamabad..."
                  value={city}
                  onChange={(e) => {
                    setCity(e.target.value);
                    setPage(1);
                  }}
                />
              </div>

              <div className="mp-filter-group">
                <label htmlFor="svc-filter-delivery">Service Delivery</label>
                <select
                  id="svc-filter-delivery"
                  className="mp-select"
                  value={deliveryMode}
                  onChange={(e) => {
                    setDeliveryMode(e.target.value as '' | DeliveryMode);
                    setPage(1);
                  }}
                >
                  <option value="">Workshop &amp; On-site</option>
                  <option value="workshop">Workshop-based only</option>
                  <option value="onsite">On-site mobile EV service</option>
                  <option value="both">Offers both Workshop &amp; On-site</option>
                </select>
              </div>

              <div className="mp-filter-group">
                <label htmlFor="svc-filter-exp">Minimum Experience (Years)</label>
                <input
                  id="svc-filter-exp"
                  className="mp-input"
                  type="number"
                  min={0}
                  max={50}
                  placeholder="e.g. 3"
                  value={minExperience}
                  onChange={(e) => {
                    setMinExperience(e.target.value);
                    setPage(1);
                  }}
                />
              </div>

              <div className="mp-filter-group">
                <label htmlFor="svc-filter-rating">Minimum Rating</label>
                <select
                  id="svc-filter-rating"
                  className="mp-select"
                  value={minRating}
                  onChange={(e) => {
                    setMinRating(e.target.value);
                    setPage(1);
                  }}
                >
                  <option value="">Any rating</option>
                  <option value="4.5">4.5★ &amp; up</option>
                  <option value="4">4.0★ &amp; up</option>
                  <option value="3">3.0★ &amp; up</option>
                </select>
              </div>

              <div className="mp-filter-group" style={{ marginBottom: 0 }}>
                <label>Service Price Range (PKR)</label>
                <div className="svc-price-range">
                  <input
                    aria-label="Minimum service price PKR"
                    className="mp-input"
                    type="number"
                    min={0}
                    placeholder="Min"
                    value={minPrice}
                    onChange={(e) => {
                      setMinPrice(e.target.value);
                      setPage(1);
                    }}
                  />
                  <input
                    aria-label="Maximum service price PKR"
                    className="mp-input"
                    type="number"
                    min={0}
                    placeholder="Max"
                    value={maxPrice}
                    onChange={(e) => {
                      setMaxPrice(e.target.value);
                      setPage(1);
                    }}
                  />
                </div>
              </div>
            </aside>

            {/* Directory Results */}
            <div>
              {error ? (
                <div className="mp-state-card" role="alert">
                  <h3>Could not load EV professionals</h3>
                  <p>{error}</p>
                  <button type="button" className="mp-btn-primary" onClick={() => void loadDirectory()}>
                    Retry directory
                  </button>
                </div>
              ) : loadingDirectory ? (
                <div className="svc-provider-grid">
                  {[1, 2, 3, 4, 5, 6].map((idx) => (
                    <ProviderCardSkeleton key={idx} />
                  ))}
                </div>
              ) : directoryProviders.length === 0 ? (
                <div className="mp-state-card">
                  <h3>No verified EV specialists match these filters</h3>
                  <p>
                    Try broadening your city or EV specialization filters, or apply to become one of
                    the first verified EV specialists in this area.
                  </p>
                  <div style={{ display: 'flex', justifyContent: 'center', gap: 10, flexWrap: 'wrap' }}>
                    {activeFilterCount > 0 ? (
                      <button type="button" className="mp-btn-primary" onClick={clearFilters}>
                        Clear all filters
                      </button>
                    ) : null}
                    <Link href="/services/register" className="mp-btn-outline">
                      Register as an EV Provider
                    </Link>
                  </div>
                </div>
              ) : (
                <>
                  <div className="svc-provider-grid">
                    {directoryProviders.map((provider) => (
                      <ProviderCard
                        key={provider.id}
                        provider={provider}
                        startingPrice={startingPrices[provider.id] ?? null}
                      />
                    ))}
                  </div>

                  {directoryPages > 1 ? (
                    <div className="mp-pagination">
                      <button
                        type="button"
                        className="mp-btn-outline"
                        disabled={page <= 1}
                        onClick={() => setPage((p) => Math.max(1, p - 1))}
                      >
                        Previous
                      </button>
                      <span style={{ fontSize: '0.88rem', color: '#475569' }}>
                        Page {page} of {directoryPages}
                      </span>
                      <button
                        type="button"
                        className="mp-btn-outline"
                        disabled={page >= directoryPages}
                        onClick={() => setPage((p) => Math.min(directoryPages, p + 1))}
                      >
                        Next
                      </button>
                    </div>
                  ) : null}
                </>
              )}
            </div>
          </div>
        </section>

        {/* Popular EV Services */}
        <section className="mp-section">
          <div className="mp-section-head">
            <div>
              <h2>Popular EV Services</h2>
              <p>Published EV diagnostics, battery, charging, and motor service packages from verified specialists.</p>
            </div>
            <Link href="/services/dashboard/listings" className="mp-btn-outline">
              Offer an EV Service
            </Link>
          </div>

          {loadingBoot ? (
            <div className="svc-provider-grid">
              {[1, 2, 3].map((idx) => (
                <ProviderCardSkeleton key={idx} />
              ))}
            </div>
          ) : popularServices.length === 0 ? (
            <div className="mp-state-card">
              <h3>No active EV service packages yet</h3>
              <p>
                Verified EV providers can publish diagnostic, battery repair, and EV charger
                installation packages from their provider dashboard.
              </p>
              <Link href="/services/register" className="mp-btn-primary">
                Become a Verified EV Specialist
              </Link>
            </div>
          ) : (
            <div className="svc-provider-grid">
              {popularServices.map((service) => (
                <ServiceListingCard key={service.id} listing={service} />
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
