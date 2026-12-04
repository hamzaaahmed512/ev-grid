BEGIN;

CREATE INDEX IF NOT EXISTS marketplace_listings_discovery_idx
    ON public.marketplace_listings
       (status, listing_type, is_featured DESC, published_at DESC, created_at DESC)
    WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS marketplace_listings_area_idx
    ON public.marketplace_listings (city, area)
    WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS marketplace_listings_views_idx
    ON public.marketplace_listings (status, views_count DESC, created_at DESC)
    WHERE deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS marketplace_listings_category_price_idx
    ON public.marketplace_listings (category_id, price)
    WHERE status = 'ACTIVE' AND deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS marketplace_listings_published_idx
    ON public.marketplace_listings (published_at DESC, created_at DESC)
    WHERE status = 'ACTIVE' AND deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS marketplace_listings_condition_idx
    ON public.marketplace_listings (condition, price)
    WHERE status = 'ACTIVE' AND deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS marketplace_listings_search_tsv_idx
    ON public.marketplace_listings
    USING gin (
        to_tsvector(
            'simple',
            coalesce(title, '') || ' '
            || coalesce(brand, '') || ' '
            || coalesce(model, '') || ' '
            || coalesce(description, '') || ' '
            || coalesce(city, '') || ' '
            || coalesce(area, '')
        )
    )
    WHERE status = 'ACTIVE' AND deleted_at IS NULL;

NOTIFY pgrst, 'reload schema';

COMMIT;
