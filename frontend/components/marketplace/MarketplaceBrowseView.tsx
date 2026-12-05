// Updated browse view metadata
'use client';

import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react';
import Link from 'next/link';
import { usePathname, useRouter, useSearchParams } from 'next/navigation';
import { Filter, RotateCcw, Search, SlidersHorizontal } from 'lucide-react';
import { EmptyState, ErrorNotice, PageHeading } from '@/components/Interface';
import { ListingCard, ListingGridSkeleton } from './ListingCard';
import {
  marketplaceApi,
  MarketplaceApiError,
  type ListingCondition,
  type MarketplaceCategory,
  type MarketplaceKind,
  type MarketplaceListing,
  type MarketplaceSort,
} from '@/lib/api/marketplace';
import { useMarketplaceFavorites } from '@/lib/use-marketplace-favorites';

const CONDITIONS: { value: ListingCondition; label: string }[] = [
  { value: 'NEW', label: 'New' },
  { value: 'USED', label: 'Used' },
  { value: 'REFURBISHED', label: 'Refurbished' },
  { value: 'FOR_PARTS', label: 'For parts' },
];

const SORT_OPTIONS: { value: MarketplaceSort; label: string }[] = [
  { value: 'newest', label: 'Newest & Featured' },
  { value: 'price_asc', label: 'Price: Low to High' },
  { value: 'price_desc', label: 'Price: High to Low' },
  { value: 'views', label: 'Most Viewed' },
  { value: 'oldest', label: 'Oldest First' },
];

export default function MarketplaceBrowseView({
  kind,
  title,
  description,
}: {
  kind: MarketplaceKind;
  title: string;
  description: string;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const { favoriteIds, busyIds, favoriteFeedback, clearFavoriteFeedback, toggleFavorite } =
    useMarketplaceFavorites();

  const [categories, setCategories] = useState<MarketplaceCategory[]>([]);
  const [items, setItems] = useState<MarketplaceListing[]>([]);
  const [total, setTotal] = useState(0);
  const [pages, setPages] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [mobileFiltersOpen, setMobileFiltersOpen] = useState(false);

  // Filter draft state synced from URL params
  const [q, setQ] = useState(() => searchParams.get('q') || '');
  const [categorySlug, setCategorySlug] = useState(() => searchParams.get('category_slug') || '');
  const [location, setLocation] = useState(
    () => searchParams.get('location') || searchParams.get('city') || '',
  );
  const [condition, setCondition] = useState(() => searchParams.get('condition') || '');
  const [brand, setBrand] = useState(() => searchParams.get('brand') || '');
  const [minPrice, setMinPrice] = useState(() => searchParams.get('min_price') || '');
  const [maxPrice, setMaxPrice] = useState(() => searchParams.get('max_price') || '');
  const [sort, setSort] = useState<MarketplaceSort>(
    () => (searchParams.get('sort') as MarketplaceSort) || 'newest',
  );
  const [page, setPage] = useState(() => {
    const raw = Number(searchParams.get('page') || '1');
    return Number.isInteger(raw) && raw > 0 ? raw : 1;
  });

  // Keep local state in sync when navigating via header/footer links
  useEffect(() => {
    setQ(searchParams.get('q') || '');
    setCategorySlug(searchParams.get('category_slug') || '');
    setLocation(searchParams.get('location') || searchParams.get('city') || '');
    setCondition(searchParams.get('condition') || '');
    setBrand(searchParams.get('brand') || '');
    setMinPrice(searchParams.get('min_price') || '');
    setMaxPrice(searchParams.get('max_price') || '');
    setSort(((searchParams.get('sort') as MarketplaceSort) || 'newest'));
    const rawPage = Number(searchParams.get('page') || '1');
    setPage(Number.isInteger(rawPage) && rawPage > 0 ? rawPage : 1);
  }, [searchParams]);

  useEffect(() => {
    let active = true;
    marketplaceApi
      .listCategories(kind)
      .then(list => {
        if (active) setCategories(list);
      })
      .catch(() => {
        // Browse still loads listings even if categories fail transiently.
      });
    return () => {
      active = false;
    };
  }, [kind]);

  const activeFilterCount = useMemo(() => {
    return [q, categorySlug, location, condition, brand, minPrice, maxPrice].filter(
      v => v.trim().length > 0,
    ).length;
  }, [q, categorySlug, location, condition, brand, minPrice, maxPrice]);

  const applyUrlParams = useCallback(
    (overrides: Partial<{
      q: string;
      categorySlug: string;
      location: string;
      condition: string;
      brand: string;
      minPrice: string;
      maxPrice: string;
      sort: MarketplaceSort;
      page: number;
    }> = {}) => {
      const next = {
        q,
        categorySlug,
        location,
        condition,
        brand,
        minPrice,
        maxPrice,
        sort,
        page,
        ...overrides,
      };
      const sp = new URLSearchParams();
      if (next.q.trim()) sp.set('q', next.q.trim());
      if (next.categorySlug) sp.set('category_slug', next.categorySlug);
      if (next.location.trim()) sp.set('location', next.location.trim());
      if (next.condition) sp.set('condition', next.condition);
      if (next.brand.trim()) sp.set('brand', next.brand.trim());
      if (next.minPrice.trim()) sp.set('min_price', next.minPrice.trim());
      if (next.maxPrice.trim()) sp.set('max_price', next.maxPrice.trim());
      if (next.sort && next.sort !== 'newest') sp.set('sort', next.sort);
      if (next.page > 1) sp.set('page', String(next.page));
      const qs = sp.toString();
      router.replace(qs ? `${pathname}?${qs}` : pathname, { scroll: false });
    },
    [q, categorySlug, location, condition, brand, minPrice, maxPrice, sort, page, pathname, router],
  );

  const loadListings = useCallback(async () => {
    setLoading(true);
    setError('');

    const parsedMin = minPrice.trim() ? Number(minPrice) : undefined;
    const parsedMax = maxPrice.trim() ? Number(maxPrice) : undefined;
    if (
      parsedMin !== undefined &&
      parsedMax !== undefined &&
      Number.isFinite(parsedMin) &&
      Number.isFinite(parsedMax) &&
      parsedMin > parsedMax
    ) {
      setLoading(false);
      setError('Minimum price cannot be greater than maximum price.');
      return;
    }

    try {
      const res = await marketplaceApi.browseListings({
        listing_type: kind,
        category_slug: categorySlug || undefined,
        location: location.trim() || undefined,
        condition: (condition as ListingCondition) || undefined,
        brand: brand.trim() || undefined,
        q: q.trim() || undefined,
        min_price: parsedMin !== undefined && Number.isFinite(parsedMin) ? parsedMin : undefined,
        max_price: parsedMax !== undefined && Number.isFinite(parsedMax) ? parsedMax : undefined,
        sort,
        page,
        page_size: 12,
      });
      setItems(res.items);
      setTotal(res.total);
      setPages(res.pages);
    } catch (err) {
      setError(
        err instanceof MarketplaceApiError
          ? err.message
          : 'Failed to load marketplace listings.',
      );
    } finally {
      setLoading(false);
    }
  }, [kind, categorySlug, location, condition, brand, q, minPrice, maxPrice, sort, page]);

  useEffect(() => {
    void loadListings();
  }, [loadListings]);

  function handleFilterSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPage(1);
    applyUrlParams({ page: 1 });
  }

  function handleResetFilters() {
    setQ('');
    setCategorySlug('');
    setLocation('');
    setCondition('');
    setBrand('');
    setMinPrice('');
    setMaxPrice('');
    setSort('newest');
    setPage(1);
    router.replace(pathname, { scroll: false });
  }

  return (
    <section className="mp-wrap mp-page">
      <PageHeading
        eyebrow={kind === 'vehicle' ? 'EV Vehicles' : 'EV Components & Parts'}
        title={title}
        description={description}
        action={
          <div className="inline-actions">
            <button
              type="button"
              className="btn btn-outline"
              onClick={() => setMobileFiltersOpen(v => !v)}
              aria-expanded={mobileFiltersOpen}
            >
              <SlidersHorizontal size={16} aria-hidden="true" />
              Filters {activeFilterCount > 0 ? `(${activeFilterCount})` : ''}
            </button>
            <Link href="/marketplace/sell" className="btn btn-primary">
              List an item
            </Link>
          </div>
        }
      />

      {favoriteFeedback && (
        <div className="ui-notice" role="status" style={{ marginBottom: 18, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12 }}>
          <span>{favoriteFeedback}</span>
          <button type="button" className="link-button" onClick={clearFavoriteFeedback}>
            Dismiss
          </button>
        </div>
      )}

      <div className="mp-browse-layout">
        <aside
          className="mp-filters-panel"
          style={{ display: mobileFiltersOpen ? 'grid' : undefined }}
          aria-label="Filter listings"
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <strong style={{ display: 'inline-flex', alignItems: 'center', gap: 7, fontSize: 15 }}>
              <Filter size={16} aria-hidden="true" /> Filter results
            </strong>
            {activeFilterCount > 0 && (
              <button type="button" className="link-button" onClick={handleResetFilters}>
                <RotateCcw size={13} aria-hidden="true" /> Reset
              </button>
            )}
          </div>

          <form onSubmit={handleFilterSubmit} style={{ display: 'grid', gap: 14 }}>
            <label>
              <span>Search keywords</span>
              <input
                type="search"
                value={q}
                onChange={e => setQ(e.target.value)}
                placeholder={kind === 'vehicle' ? 'Model, brand, city…' : 'Part, compatibility, brand…'}
              />
            </label>

            <label>
              <span>Category</span>
              <select
                value={categorySlug}
                onChange={e => {
                  const val = e.target.value;
                  setCategorySlug(val);
                  setPage(1);
                  applyUrlParams({ categorySlug: val, page: 1 });
                }}
              >
                <option value="">All {kind === 'vehicle' ? 'vehicles' : 'parts'}</option>
                {categories.map(cat => (
                  <option key={cat.id} value={cat.slug}>
                    {cat.name}
                  </option>
                ))}
              </select>
            </label>

            <label>
              <span>City or area</span>
              <input
                type="text"
                value={location}
                onChange={e => setLocation(e.target.value)}
                placeholder="e.g. Lahore, DHA, Karachi"
              />
            </label>

            <label>
              <span>Condition</span>
              <select
                value={condition}
                onChange={e => {
                  const val = e.target.value;
                  setCondition(val);
                  setPage(1);
                  applyUrlParams({ condition: val, page: 1 });
                }}
              >
                <option value="">Any condition</option>
                {CONDITIONS.map(c => (
                  <option key={c.value} value={c.value}>
                    {c.label}
                  </option>
                ))}
              </select>
            </label>

            <label>
              <span>Brand</span>
              <input
                type="text"
                value={brand}
                onChange={e => setBrand(e.target.value)}
                placeholder={kind === 'vehicle' ? 'Nissan, MG, BYD, Yadea…' : 'CATL, ABB, JK BMS…'}
              />
            </label>

            <div className="mp-price-row">
              <label>
                <span>Min PKR</span>
                <input
                  type="number"
                  min={0}
                  step={1000}
                  value={minPrice}
                  onChange={e => setMinPrice(e.target.value)}
                  placeholder="0"
                />
              </label>
              <label>
                <span>Max PKR</span>
                <input
                  type="number"
                  min={0}
                  step={1000}
                  value={maxPrice}
                  onChange={e => setMaxPrice(e.target.value)}
                  placeholder="Any"
                />
              </label>
            </div>

            <button type="submit" className="btn btn-primary full">
              <Search size={15} aria-hidden="true" />
              Apply filters
            </button>
          </form>
        </aside>

        <div>
          <div className="mp-toolbar">
            <p style={{ margin: 0, fontSize: 14, color: 'var(--muted)' }}>
              {loading ? (
                'Searching listings…'
              ) : (
                <>
                  Showing <strong style={{ color: 'var(--ink)' }}>{items.length}</strong> of{' '}
                  <strong style={{ color: 'var(--ink)' }}>{total}</strong> active{' '}
                  {total === 1 ? 'listing' : 'listings'}
                </>
              )}
            </p>

            <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, fontSize: 13, fontWeight: 700 }}>
              <span>Sort by</span>
              <select
                value={sort}
                onChange={e => {
                  const nextSort = e.target.value as MarketplaceSort;
                  setSort(nextSort);
                  setPage(1);
                  applyUrlParams({ sort: nextSort, page: 1 });
                }}
              >
                {SORT_OPTIONS.map(option => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          {loading ? (
            <ListingGridSkeleton count={6} />
          ) : error ? (
            <ErrorNotice message={error} retry={loadListings} />
          ) : items.length === 0 ? (
            <EmptyState
              title="No matching listings found"
              description="Try widening your price range, clearing filters, or searching another city."
              action={
                <div className="inline-actions center">
                  {activeFilterCount > 0 && (
                    <button type="button" className="btn btn-outline" onClick={handleResetFilters}>
                      Clear filters
                    </button>
                  )}
                  <Link href="/marketplace/sell" className="btn btn-primary">
                    Sell an item
                  </Link>
                </div>
              }
            />
          ) : (
            <>
              <div className="mp-listing-grid">
                {items.map(listing => (
                  <ListingCard
                    key={listing.id}
                    listing={listing}
                    favorited={favoriteIds.has(listing.id)}
                    favoriteBusy={busyIds.has(listing.id)}
                    onToggleFavorite={toggleFavorite}
                  />
                ))}
              </div>

              {pages > 1 && (
                <nav className="mp-pagination" aria-label="Pagination">
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    disabled={page <= 1}
                    onClick={() => {
                      const next = page - 1;
                      setPage(next);
                      applyUrlParams({ page: next });
                    }}
                  >
                    Previous
                  </button>
                  <span style={{ fontSize: 13, fontWeight: 700, paddingInline: 10 }}>
                    Page {page} of {pages}
                  </span>
                  <button
                    type="button"
                    className="btn btn-outline btn-sm"
                    disabled={page >= pages}
                    onClick={() => {
                      const next = page + 1;
                      setPage(next);
                      applyUrlParams({ page: next });
                    }}
                  >
                    Next
                  </button>
                </nav>
              )}
            </>
          )}
        </div>
      </div>
    </section>
  );
}
