-- =============================================================================
-- EV Grid Marketplace Foundation
-- Additive migration: vehicle/parts profiles, categories, listings, images,
-- favorites and seller inquiries.
--
-- Important:
--   * This migration does NOT modify users.role, user_roles, stations,
--     connectors, bookings or any existing charging table.
--   * The existing public.marketplace_audit, marketplace_configuration,
--     marketplace_ledger and marketplace_payout_accounts tables belong to the
--     charging/finance domain. They are intentionally untouched.
--   * New marketplace capabilities are independent of the exclusive charging
--     portal role. A driver, host, station operator or admin can all use these
--     tables without changing their charging portal.
-- =============================================================================

BEGIN;

-- Reused by the service-provider foundation migration as well.
CREATE OR REPLACE FUNCTION public.touch_marketplace_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.touch_marketplace_updated_at() FROM PUBLIC;

-- -----------------------------------------------------------------------------
-- 1. Marketplace profiles
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.marketplace_profiles (
    id              serial PRIMARY KEY,
    user_id         integer NOT NULL UNIQUE
                    REFERENCES public.users(id) ON DELETE CASCADE,
    display_name    varchar(120) NOT NULL,
    bio             text,
    city            varchar(100),
    avatar_url      text,
    created_at      timestamptz NOT NULL DEFAULT now(),
    updated_at      timestamptz NOT NULL DEFAULT now(),
    deleted_at      timestamptz
);

CREATE INDEX IF NOT EXISTS marketplace_profiles_user_idx
    ON public.marketplace_profiles (user_id)
    WHERE deleted_at IS NULL;

-- -----------------------------------------------------------------------------
-- 2. Marketplace categories
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.marketplace_categories (
    id              serial PRIMARY KEY,
    parent_id       integer REFERENCES public.marketplace_categories(id)
                    ON DELETE SET NULL,
    kind            varchar(10) NOT NULL,
    slug            varchar(80) NOT NULL,
    name            varchar(120) NOT NULL,
    description     text,
    sort_order      integer NOT NULL DEFAULT 0,
    is_active       boolean NOT NULL DEFAULT true,
    created_at      timestamptz NOT NULL DEFAULT now(),
    updated_at      timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT marketplace_categories_kind_check
        CHECK (kind IN ('vehicle', 'part')),
    CONSTRAINT marketplace_categories_kind_slug_unique
        UNIQUE (kind, slug)
);

CREATE INDEX IF NOT EXISTS marketplace_categories_parent_idx
    ON public.marketplace_categories (parent_id);
CREATE INDEX IF NOT EXISTS marketplace_categories_active_idx
    ON public.marketplace_categories (kind, is_active, sort_order);

-- -----------------------------------------------------------------------------
-- 3. Marketplace listings
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.marketplace_listings (
    id              serial PRIMARY KEY,
    seller_id       integer NOT NULL
                    REFERENCES public.users(id) ON DELETE RESTRICT,
    category_id     integer NOT NULL
                    REFERENCES public.marketplace_categories(id)
                    ON DELETE RESTRICT,
    listing_type    varchar(10) NOT NULL,
    title           varchar(160) NOT NULL,
    description     text NOT NULL,
    price           numeric(12, 2) NOT NULL,
    currency        varchar(3) NOT NULL DEFAULT 'PKR',
    condition       varchar(20) NOT NULL,
    brand           varchar(80),
    model           varchar(80),
    city            varchar(100) NOT NULL,
    area            varchar(120),
    latitude        numeric(9, 6),
    longitude       numeric(9, 6),
    status          varchar(20) NOT NULL DEFAULT 'DRAFT',
    is_featured     boolean NOT NULL DEFAULT false,
    views_count     integer NOT NULL DEFAULT 0,
    published_at    timestamptz,
    sold_at         timestamptz,
    created_at      timestamptz NOT NULL DEFAULT now(),
    updated_at      timestamptz NOT NULL DEFAULT now(),
    deleted_at      timestamptz,
    CONSTRAINT marketplace_listings_type_check
        CHECK (listing_type IN ('vehicle', 'part')),
    CONSTRAINT marketplace_listings_condition_check
        CHECK (condition IN ('NEW', 'USED', 'REFURBISHED', 'FOR_PARTS')),
    CONSTRAINT marketplace_listings_status_check
        CHECK (status IN ('DRAFT', 'ACTIVE', 'PAUSED', 'SOLD',
                          'ARCHIVED', 'PENDING_REVIEW', 'REJECTED')),
    CONSTRAINT marketplace_listings_price_check
        CHECK (price >= 0),
    CONSTRAINT marketplace_listings_currency_check
        CHECK (currency = 'PKR'),
    CONSTRAINT marketplace_listings_views_check
        CHECK (views_count >= 0),
    CONSTRAINT marketplace_listings_coordinates_check
        CHECK (
            (latitude IS NULL OR latitude BETWEEN -90 AND 90)
            AND (longitude IS NULL OR longitude BETWEEN -180 AND 180)
        )
);

CREATE INDEX IF NOT EXISTS marketplace_listings_browse_idx
    ON public.marketplace_listings
       (status, listing_type, category_id, created_at DESC)
    WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS marketplace_listings_city_idx
    ON public.marketplace_listings (city)
    WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS marketplace_listings_price_idx
    ON public.marketplace_listings (price)
    WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS marketplace_listings_brand_idx
    ON public.marketplace_listings (brand)
    WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS marketplace_listings_seller_idx
    ON public.marketplace_listings (seller_id, status, created_at DESC)
    WHERE deleted_at IS NULL;

-- -----------------------------------------------------------------------------
-- 4. Vehicle specifications
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.marketplace_vehicle_specs (
    listing_id              integer PRIMARY KEY
                            REFERENCES public.marketplace_listings(id)
                            ON DELETE CASCADE,
    model_year              integer,
    battery_capacity_kwh    numeric(6, 2),
    range_km                integer,
    mileage_km              integer,
    battery_health_percent  numeric(5, 2),
    charging_type           varchar(40),
    battery_voltage_v       numeric(7, 2),
    motor_power_kw          numeric(7, 2),
    charging_time_hours     numeric(5, 1),
    extra_attributes        jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at              timestamptz NOT NULL DEFAULT now(),
    updated_at              timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT marketplace_vehicle_specs_year_check
        CHECK (model_year IS NULL OR model_year BETWEEN 1950 AND 2100),
    CONSTRAINT marketplace_vehicle_specs_battery_check
        CHECK (battery_capacity_kwh IS NULL OR battery_capacity_kwh >= 0),
    CONSTRAINT marketplace_vehicle_specs_range_check
        CHECK (range_km IS NULL OR range_km >= 0),
    CONSTRAINT marketplace_vehicle_specs_mileage_check
        CHECK (mileage_km IS NULL OR mileage_km >= 0),
    CONSTRAINT marketplace_vehicle_specs_health_check
        CHECK (battery_health_percent IS NULL
               OR battery_health_percent BETWEEN 0 AND 100),
    CONSTRAINT marketplace_vehicle_specs_voltage_check
        CHECK (battery_voltage_v IS NULL OR battery_voltage_v >= 0),
    CONSTRAINT marketplace_vehicle_specs_motor_check
        CHECK (motor_power_kw IS NULL OR motor_power_kw >= 0),
    CONSTRAINT marketplace_vehicle_specs_charge_time_check
        CHECK (charging_time_hours IS NULL OR charging_time_hours >= 0),
    CONSTRAINT marketplace_vehicle_specs_extra_check
        CHECK (jsonb_typeof(extra_attributes) = 'object')
);

-- -----------------------------------------------------------------------------
-- 5. Parts specifications
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.marketplace_part_specs (
    listing_id          integer PRIMARY KEY
                        REFERENCES public.marketplace_listings(id)
                        ON DELETE CASCADE,
    part_number         varchar(80),
    compatibility       text,
    quantity            integer NOT NULL DEFAULT 1,
    warranty_months     integer,
    extra_attributes    jsonb NOT NULL DEFAULT '{}'::jsonb,
    created_at          timestamptz NOT NULL DEFAULT now(),
    updated_at          timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT marketplace_part_specs_quantity_check
        CHECK (quantity >= 0),
    CONSTRAINT marketplace_part_specs_warranty_check
        CHECK (warranty_months IS NULL OR warranty_months >= 0),
    CONSTRAINT marketplace_part_specs_extra_check
        CHECK (jsonb_typeof(extra_attributes) = 'object')
);

-- -----------------------------------------------------------------------------
-- 6. Listing images
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.marketplace_listing_images (
    id              serial PRIMARY KEY,
    listing_id      integer NOT NULL
                    REFERENCES public.marketplace_listings(id)
                    ON DELETE CASCADE,
    storage_path    text NOT NULL,
    alt_text        varchar(200),
    mime_type       varchar(80) NOT NULL,
    size_bytes      integer NOT NULL,
    width           integer,
    height          integer,
    sort_order      integer NOT NULL DEFAULT 0,
    is_primary      boolean NOT NULL DEFAULT false,
    created_at      timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT marketplace_listing_images_path_unique
        UNIQUE (listing_id, storage_path),
    CONSTRAINT marketplace_listing_images_mime_check
        CHECK (mime_type IN ('image/jpeg', 'image/png', 'image/webp')),
    CONSTRAINT marketplace_listing_images_size_check
        CHECK (size_bytes > 0 AND size_bytes <= 5242880),
    CONSTRAINT marketplace_listing_images_dimensions_check
        CHECK ((width IS NULL OR width > 0) AND (height IS NULL OR height > 0))
);

CREATE INDEX IF NOT EXISTS marketplace_listing_images_listing_idx
    ON public.marketplace_listing_images (listing_id, sort_order);
CREATE UNIQUE INDEX IF NOT EXISTS marketplace_listing_images_one_primary_idx
    ON public.marketplace_listing_images (listing_id)
    WHERE is_primary;

-- -----------------------------------------------------------------------------
-- 7. Favorites
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.marketplace_favorites (
    user_id     integer NOT NULL
                REFERENCES public.users(id) ON DELETE CASCADE,
    listing_id  integer NOT NULL
                REFERENCES public.marketplace_listings(id) ON DELETE CASCADE,
    created_at  timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, listing_id)
);

CREATE INDEX IF NOT EXISTS marketplace_favorites_listing_idx
    ON public.marketplace_favorites (listing_id);

-- -----------------------------------------------------------------------------
-- 8. Seller inquiries
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.marketplace_inquiries (
    id              serial PRIMARY KEY,
    listing_id      integer NOT NULL
                    REFERENCES public.marketplace_listings(id)
                    ON DELETE CASCADE,
    buyer_id        integer NOT NULL
                    REFERENCES public.users(id) ON DELETE CASCADE,
    seller_id       integer NOT NULL
                    REFERENCES public.users(id) ON DELETE CASCADE,
    message         text NOT NULL,
    contact_phone   varchar(50),
    status          varchar(20) NOT NULL DEFAULT 'NEW',
    seller_reply    text,
    replied_at      timestamptz,
    created_at      timestamptz NOT NULL DEFAULT now(),
    updated_at      timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT marketplace_inquiries_status_check
        CHECK (status IN ('NEW', 'READ', 'REPLIED', 'CLOSED', 'SPAM')),
    CONSTRAINT marketplace_inquiries_message_check
        CHECK (length(btrim(message)) BETWEEN 10 AND 2000),
    CONSTRAINT marketplace_inquiries_reply_check
        CHECK (seller_reply IS NULL
               OR length(btrim(seller_reply)) BETWEEN 1 AND 2000),
    CONSTRAINT marketplace_inquiries_participants_check
        CHECK (buyer_id <> seller_id)
);

CREATE INDEX IF NOT EXISTS marketplace_inquiries_seller_idx
    ON public.marketplace_inquiries (seller_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS marketplace_inquiries_buyer_idx
    ON public.marketplace_inquiries (buyer_id, created_at DESC);
CREATE INDEX IF NOT EXISTS marketplace_inquiries_listing_idx
    ON public.marketplace_inquiries (listing_id, created_at DESC);

-- -----------------------------------------------------------------------------
-- 9. Updated-at triggers
-- -----------------------------------------------------------------------------
DROP TRIGGER IF EXISTS marketplace_profiles_touch_updated_at
    ON public.marketplace_profiles;
CREATE TRIGGER marketplace_profiles_touch_updated_at
    BEFORE UPDATE ON public.marketplace_profiles
    FOR EACH ROW EXECUTE FUNCTION public.touch_marketplace_updated_at();

DROP TRIGGER IF EXISTS marketplace_categories_touch_updated_at
    ON public.marketplace_categories;
CREATE TRIGGER marketplace_categories_touch_updated_at
    BEFORE UPDATE ON public.marketplace_categories
    FOR EACH ROW EXECUTE FUNCTION public.touch_marketplace_updated_at();

DROP TRIGGER IF EXISTS marketplace_listings_touch_updated_at
    ON public.marketplace_listings;
CREATE TRIGGER marketplace_listings_touch_updated_at
    BEFORE UPDATE ON public.marketplace_listings
    FOR EACH ROW EXECUTE FUNCTION public.touch_marketplace_updated_at();

DROP TRIGGER IF EXISTS marketplace_vehicle_specs_touch_updated_at
    ON public.marketplace_vehicle_specs;
CREATE TRIGGER marketplace_vehicle_specs_touch_updated_at
    BEFORE UPDATE ON public.marketplace_vehicle_specs
    FOR EACH ROW EXECUTE FUNCTION public.touch_marketplace_updated_at();

DROP TRIGGER IF EXISTS marketplace_part_specs_touch_updated_at
    ON public.marketplace_part_specs;
CREATE TRIGGER marketplace_part_specs_touch_updated_at
    BEFORE UPDATE ON public.marketplace_part_specs
    FOR EACH ROW EXECUTE FUNCTION public.touch_marketplace_updated_at();

DROP TRIGGER IF EXISTS marketplace_inquiries_touch_updated_at
    ON public.marketplace_inquiries;
CREATE TRIGGER marketplace_inquiries_touch_updated_at
    BEFORE UPDATE ON public.marketplace_inquiries
    FOR EACH ROW EXECUTE FUNCTION public.touch_marketplace_updated_at();

-- -----------------------------------------------------------------------------
-- 10. Row Level Security
-- -----------------------------------------------------------------------------
ALTER TABLE public.marketplace_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketplace_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketplace_listings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketplace_vehicle_specs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketplace_part_specs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketplace_listing_images ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketplace_favorites ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketplace_inquiries ENABLE ROW LEVEL SECURITY;

-- Profiles are private account data. Only the owner and admins can read them.
DROP POLICY IF EXISTS marketplace_profiles_owner_read ON public.marketplace_profiles;
CREATE POLICY marketplace_profiles_owner_read
    ON public.marketplace_profiles FOR SELECT TO authenticated
    USING (user_id = public.current_app_user_id()
           OR public.is_partner_admin());

DROP POLICY IF EXISTS marketplace_profiles_owner_insert ON public.marketplace_profiles;
CREATE POLICY marketplace_profiles_owner_insert
    ON public.marketplace_profiles FOR INSERT TO authenticated
    WITH CHECK (user_id = public.current_app_user_id());

DROP POLICY IF EXISTS marketplace_profiles_owner_update ON public.marketplace_profiles;
CREATE POLICY marketplace_profiles_owner_update
    ON public.marketplace_profiles FOR UPDATE TO authenticated
    USING (user_id = public.current_app_user_id()
           OR public.is_partner_admin())
    WITH CHECK (user_id = public.current_app_user_id()
                OR public.is_partner_admin());

-- Categories are public reference data.
DROP POLICY IF EXISTS marketplace_categories_public_read ON public.marketplace_categories;
CREATE POLICY marketplace_categories_public_read
    ON public.marketplace_categories FOR SELECT TO anon, authenticated
    USING (is_active OR public.is_partner_admin());

-- Public listings are visible to everyone. Owners see their drafts. Admins see all.
DROP POLICY IF EXISTS marketplace_listings_public_read ON public.marketplace_listings;
CREATE POLICY marketplace_listings_public_read
    ON public.marketplace_listings FOR SELECT TO anon, authenticated
    USING (
        (status = 'ACTIVE' AND deleted_at IS NULL)
        OR seller_id = public.current_app_user_id()
        OR public.is_partner_admin()
    );

DROP POLICY IF EXISTS marketplace_listings_owner_insert ON public.marketplace_listings;
CREATE POLICY marketplace_listings_owner_insert
    ON public.marketplace_listings FOR INSERT TO authenticated
    WITH CHECK (seller_id = public.current_app_user_id());

DROP POLICY IF EXISTS marketplace_listings_owner_update ON public.marketplace_listings;
CREATE POLICY marketplace_listings_owner_update
    ON public.marketplace_listings FOR UPDATE TO authenticated
    USING (seller_id = public.current_app_user_id()
           OR public.is_partner_admin())
    WITH CHECK (seller_id = public.current_app_user_id()
                OR public.is_partner_admin());

-- Specification rows follow their listing's visibility and ownership.
DROP POLICY IF EXISTS marketplace_vehicle_specs_read ON public.marketplace_vehicle_specs;
CREATE POLICY marketplace_vehicle_specs_read
    ON public.marketplace_vehicle_specs FOR SELECT TO anon, authenticated
    USING (EXISTS (
        SELECT 1 FROM public.marketplace_listings l
        WHERE l.id = listing_id
          AND ((l.status = 'ACTIVE' AND l.deleted_at IS NULL)
               OR l.seller_id = public.current_app_user_id()
               OR public.is_partner_admin())
    ));

DROP POLICY IF EXISTS marketplace_vehicle_specs_write ON public.marketplace_vehicle_specs;
CREATE POLICY marketplace_vehicle_specs_write
    ON public.marketplace_vehicle_specs FOR ALL TO authenticated
    USING (EXISTS (
        SELECT 1 FROM public.marketplace_listings l
        WHERE l.id = listing_id
          AND l.seller_id = public.current_app_user_id()
          AND l.deleted_at IS NULL
    ))
    WITH CHECK (EXISTS (
        SELECT 1 FROM public.marketplace_listings l
        WHERE l.id = listing_id
          AND l.seller_id = public.current_app_user_id()
          AND l.deleted_at IS NULL
    ));

DROP POLICY IF EXISTS marketplace_part_specs_read ON public.marketplace_part_specs;
CREATE POLICY marketplace_part_specs_read
    ON public.marketplace_part_specs FOR SELECT TO anon, authenticated
    USING (EXISTS (
        SELECT 1 FROM public.marketplace_listings l
        WHERE l.id = listing_id
          AND ((l.status = 'ACTIVE' AND l.deleted_at IS NULL)
               OR l.seller_id = public.current_app_user_id()
               OR public.is_partner_admin())
    ));

DROP POLICY IF EXISTS marketplace_part_specs_write ON public.marketplace_part_specs;
CREATE POLICY marketplace_part_specs_write
    ON public.marketplace_part_specs FOR ALL TO authenticated
    USING (EXISTS (
        SELECT 1 FROM public.marketplace_listings l
        WHERE l.id = listing_id
          AND l.seller_id = public.current_app_user_id()
          AND l.deleted_at IS NULL
    ))
    WITH CHECK (EXISTS (
        SELECT 1 FROM public.marketplace_listings l
        WHERE l.id = listing_id
          AND l.seller_id = public.current_app_user_id()
          AND l.deleted_at IS NULL
    ));

-- Images are public for active listings; metadata writes are owner-only.
DROP POLICY IF EXISTS marketplace_listing_images_read ON public.marketplace_listing_images;
CREATE POLICY marketplace_listing_images_read
    ON public.marketplace_listing_images FOR SELECT TO anon, authenticated
    USING (EXISTS (
        SELECT 1 FROM public.marketplace_listings l
        WHERE l.id = listing_id
          AND ((l.status = 'ACTIVE' AND l.deleted_at IS NULL)
               OR l.seller_id = public.current_app_user_id()
               OR public.is_partner_admin())
    ));

DROP POLICY IF EXISTS marketplace_listing_images_write ON public.marketplace_listing_images;
CREATE POLICY marketplace_listing_images_write
    ON public.marketplace_listing_images FOR ALL TO authenticated
    USING (EXISTS (
        SELECT 1 FROM public.marketplace_listings l
        WHERE l.id = listing_id
          AND l.seller_id = public.current_app_user_id()
          AND l.deleted_at IS NULL
    ))
    WITH CHECK (EXISTS (
        SELECT 1 FROM public.marketplace_listings l
        WHERE l.id = listing_id
          AND l.seller_id = public.current_app_user_id()
          AND l.deleted_at IS NULL
    ));

-- Favorites are private to the user.
DROP POLICY IF EXISTS marketplace_favorites_owner_read ON public.marketplace_favorites;
CREATE POLICY marketplace_favorites_owner_read
    ON public.marketplace_favorites FOR SELECT TO authenticated
    USING (user_id = public.current_app_user_id());

DROP POLICY IF EXISTS marketplace_favorites_owner_insert ON public.marketplace_favorites;
CREATE POLICY marketplace_favorites_owner_insert
    ON public.marketplace_favorites FOR INSERT TO authenticated
    WITH CHECK (
        user_id = public.current_app_user_id()
        AND EXISTS (
            SELECT 1 FROM public.marketplace_listings l
            WHERE l.id = listing_id
              AND l.status = 'ACTIVE'
              AND l.deleted_at IS NULL
              AND l.seller_id <> public.current_app_user_id()
        )
    );

DROP POLICY IF EXISTS marketplace_favorites_owner_delete ON public.marketplace_favorites;
CREATE POLICY marketplace_favorites_owner_delete
    ON public.marketplace_favorites FOR DELETE TO authenticated
    USING (user_id = public.current_app_user_id());

-- Inquiries are visible only to buyer, seller and admins. Buyers create them;
-- sellers reply through the FastAPI service layer.
DROP POLICY IF EXISTS marketplace_inquiries_participant_read ON public.marketplace_inquiries;
CREATE POLICY marketplace_inquiries_participant_read
    ON public.marketplace_inquiries FOR SELECT TO authenticated
    USING (buyer_id = public.current_app_user_id()
           OR seller_id = public.current_app_user_id()
           OR public.is_partner_admin());

DROP POLICY IF EXISTS marketplace_inquiries_buyer_insert ON public.marketplace_inquiries;
CREATE POLICY marketplace_inquiries_buyer_insert
    ON public.marketplace_inquiries FOR INSERT TO authenticated
    WITH CHECK (
        buyer_id = public.current_app_user_id()
        AND EXISTS (
            SELECT 1 FROM public.marketplace_listings l
            WHERE l.id = listing_id
              AND l.status = 'ACTIVE'
              AND l.deleted_at IS NULL
              AND l.seller_id = seller_id
              AND l.seller_id <> buyer_id
        )
    );

-- -----------------------------------------------------------------------------
-- 11. Grants
-- -----------------------------------------------------------------------------
GRANT SELECT ON public.marketplace_categories TO anon, authenticated;
GRANT SELECT ON public.marketplace_listings TO anon, authenticated;
GRANT SELECT ON public.marketplace_vehicle_specs TO anon, authenticated;
GRANT SELECT ON public.marketplace_part_specs TO anon, authenticated;
GRANT SELECT ON public.marketplace_listing_images TO anon, authenticated;

GRANT SELECT, INSERT, UPDATE ON public.marketplace_profiles TO authenticated;
GRANT INSERT, UPDATE ON public.marketplace_listings TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.marketplace_vehicle_specs TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.marketplace_part_specs TO authenticated;
GRANT INSERT, UPDATE, DELETE ON public.marketplace_listing_images TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.marketplace_favorites TO authenticated;
GRANT SELECT, INSERT ON public.marketplace_inquiries TO authenticated;

GRANT USAGE, SELECT ON SEQUENCE public.marketplace_profiles_id_seq TO authenticated;
GRANT USAGE, SELECT ON SEQUENCE public.marketplace_listings_id_seq TO authenticated;
GRANT USAGE, SELECT ON SEQUENCE public.marketplace_listing_images_id_seq TO authenticated;
GRANT USAGE, SELECT ON SEQUENCE public.marketplace_inquiries_id_seq TO authenticated;

-- -----------------------------------------------------------------------------
-- 12. Reference categories
-- -----------------------------------------------------------------------------
INSERT INTO public.marketplace_categories (kind, slug, name, sort_order)
VALUES
    ('vehicle', 'electric-cars', 'Electric Cars', 10),
    ('vehicle', 'electric-motorcycles', 'Electric Motorcycles', 20),
    ('vehicle', 'electric-scooters', 'Electric Scooters', 30),
    ('vehicle', 'electric-bicycles', 'Electric Bicycles', 40),
    ('vehicle', 'electric-three-wheelers', 'Electric Three-Wheelers', 50),
    ('vehicle', 'other-evs', 'Other EVs', 60),
    ('part', 'batteries', 'Batteries', 10),
    ('part', 'bms', 'BMS', 20),
    ('part', 'motors', 'Motors', 30),
    ('part', 'controllers', 'Controllers', 40),
    ('part', 'chargers', 'Chargers', 50),
    ('part', 'charging-cables', 'Charging Cables', 60),
    ('part', 'inverters', 'Inverters', 70),
    ('part', 'converters', 'Converters', 80),
    ('part', 'spare-parts', 'Spare Parts', 90),
    ('part', 'accessories', 'Accessories', 100)
ON CONFLICT (kind, slug) DO UPDATE
SET name = EXCLUDED.name,
    sort_order = EXCLUDED.sort_order;

-- -----------------------------------------------------------------------------
-- 13. Public listing-image bucket
-- Listing photographs are public. Authenticated sellers may upload, replace or
-- remove files only inside their own `{auth.uid()}/` folder. The FastAPI layer
-- still validates the file type, size and listing ownership before recording
-- metadata in public.marketplace_listing_images.
-- -----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
    'marketplace-listings',
    'marketplace-listings',
    true,
    5242880,
    ARRAY['image/jpeg', 'image/png', 'image/webp']
)
ON CONFLICT (id) DO UPDATE
SET public = EXCLUDED.public,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

DROP POLICY IF EXISTS marketplace_listing_objects_read ON storage.objects;
CREATE POLICY marketplace_listing_objects_read
    ON storage.objects FOR SELECT TO anon, authenticated
    USING (bucket_id = 'marketplace-listings');

DROP POLICY IF EXISTS marketplace_listing_objects_owner_insert ON storage.objects;
CREATE POLICY marketplace_listing_objects_owner_insert
    ON storage.objects FOR INSERT TO authenticated
    WITH CHECK (
        bucket_id = 'marketplace-listings'
        AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
    );

DROP POLICY IF EXISTS marketplace_listing_objects_owner_update ON storage.objects;
CREATE POLICY marketplace_listing_objects_owner_update
    ON storage.objects FOR UPDATE TO authenticated
    USING (
        bucket_id = 'marketplace-listings'
        AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
    )
    WITH CHECK (
        bucket_id = 'marketplace-listings'
        AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
    );

DROP POLICY IF EXISTS marketplace_listing_objects_owner_delete ON storage.objects;
CREATE POLICY marketplace_listing_objects_owner_delete
    ON storage.objects FOR DELETE TO authenticated
    USING (
        bucket_id = 'marketplace-listings'
        AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
    );

-- Restrictive boundaries keep unrelated broad storage policies from allowing
-- one seller to overwrite another seller's photographs.
DROP POLICY IF EXISTS marketplace_listing_insert_boundary ON storage.objects;
CREATE POLICY marketplace_listing_insert_boundary
    ON storage.objects AS RESTRICTIVE FOR INSERT TO authenticated
    WITH CHECK (
        bucket_id <> 'marketplace-listings'
        OR (storage.foldername(name))[1] = (SELECT auth.uid())::text
    );

DROP POLICY IF EXISTS marketplace_listing_update_boundary ON storage.objects;
CREATE POLICY marketplace_listing_update_boundary
    ON storage.objects AS RESTRICTIVE FOR UPDATE TO authenticated
    USING (
        bucket_id <> 'marketplace-listings'
        OR (storage.foldername(name))[1] = (SELECT auth.uid())::text
    )
    WITH CHECK (
        bucket_id <> 'marketplace-listings'
        OR (storage.foldername(name))[1] = (SELECT auth.uid())::text
    );

DROP POLICY IF EXISTS marketplace_listing_delete_boundary ON storage.objects;
CREATE POLICY marketplace_listing_delete_boundary
    ON storage.objects AS RESTRICTIVE FOR DELETE TO authenticated
    USING (
        bucket_id <> 'marketplace-listings'
        OR (storage.foldername(name))[1] = (SELECT auth.uid())::text
    );

NOTIFY pgrst, 'reload schema';

COMMIT;
