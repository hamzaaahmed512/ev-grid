-- =============================================================================
-- EV Grid Service Provider Foundation
-- Additive migration: service categories, provider profiles, specializations,
-- service areas, private verification records and service listings.
--
-- Important:
--   * This migration does NOT modify users.role, user_roles, stations,
--     connectors, bookings or any existing charging table.
--   * Service-provider capability is independent of the exclusive charging
--     portal role. Any signed-in account may become a service provider.
--   * Verification documents are private. Only the provider and platform
--     administrators can read them.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. Service categories
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.service_categories (
    id              serial PRIMARY KEY,
    slug            varchar(80) NOT NULL UNIQUE,
    name            varchar(120) NOT NULL,
    description     text,
    icon            varchar(60),
    sort_order      integer NOT NULL DEFAULT 0,
    is_active       boolean NOT NULL DEFAULT true,
    created_at      timestamptz NOT NULL DEFAULT now(),
    updated_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS service_categories_active_idx
    ON public.service_categories (is_active, sort_order);

-- -----------------------------------------------------------------------------
-- 2. Service-provider profiles
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.service_provider_profiles (
    id                      serial PRIMARY KEY,
    user_id                 integer NOT NULL UNIQUE
                            REFERENCES public.users(id) ON DELETE CASCADE,
    display_name            varchar(120) NOT NULL,
    business_name           varchar(160),
    bio                     text,
    city                    varchar(100) NOT NULL,
    area                    varchar(120),
    contact_phone           varchar(50),
    contact_email           varchar(150),
    website                 varchar(200),
    years_experience        integer,
    is_mobile               boolean NOT NULL DEFAULT false,
    verification_status     varchar(20) NOT NULL DEFAULT 'UNVERIFIED',
    is_active               boolean NOT NULL DEFAULT true,
    created_at              timestamptz NOT NULL DEFAULT now(),
    updated_at              timestamptz NOT NULL DEFAULT now(),
    deleted_at              timestamptz,
    CONSTRAINT service_provider_profiles_status_check
        CHECK (verification_status IN
               ('UNVERIFIED', 'PENDING', 'VERIFIED', 'REJECTED', 'SUSPENDED')),
    CONSTRAINT service_provider_profiles_experience_check
        CHECK (years_experience IS NULL OR years_experience BETWEEN 0 AND 80)
);

CREATE INDEX IF NOT EXISTS service_provider_profiles_browse_idx
    ON public.service_provider_profiles
       (verification_status, city, is_active)
    WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS service_provider_profiles_user_idx
    ON public.service_provider_profiles (user_id)
    WHERE deleted_at IS NULL;

-- -----------------------------------------------------------------------------
-- 3. Provider specializations
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.service_provider_specializations (
    provider_id     integer NOT NULL
                    REFERENCES public.service_provider_profiles(id)
                    ON DELETE CASCADE,
    category_id     integer NOT NULL
                    REFERENCES public.service_categories(id)
                    ON DELETE RESTRICT,
    created_at      timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (provider_id, category_id)
);

CREATE INDEX IF NOT EXISTS service_provider_specializations_category_idx
    ON public.service_provider_specializations (category_id);

-- -----------------------------------------------------------------------------
-- 4. Provider service areas
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.service_provider_areas (
    id              serial PRIMARY KEY,
    provider_id     integer NOT NULL
                    REFERENCES public.service_provider_profiles(id)
                    ON DELETE CASCADE,
    city            varchar(100) NOT NULL,
    area            varchar(120),
    radius_km       integer NOT NULL DEFAULT 10,
    is_primary      boolean NOT NULL DEFAULT false,
    created_at      timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT service_provider_areas_radius_check
        CHECK (radius_km BETWEEN 1 AND 200),
    CONSTRAINT service_provider_areas_unique
        UNIQUE (provider_id, city, area)
);

CREATE INDEX IF NOT EXISTS service_provider_areas_provider_idx
    ON public.service_provider_areas (provider_id);
CREATE UNIQUE INDEX IF NOT EXISTS service_provider_areas_one_primary_idx
    ON public.service_provider_areas (provider_id)
    WHERE is_primary;

-- -----------------------------------------------------------------------------
-- 5. Private verification records
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.service_provider_verifications (
    id                          serial PRIMARY KEY,
    provider_id                 integer NOT NULL UNIQUE
                                REFERENCES public.service_provider_profiles(id)
                                ON DELETE CASCADE,
    status                      varchar(20) NOT NULL DEFAULT 'DRAFT',
    legal_name                  varchar(160),
    business_registration_number varchar(80),
    identity_document_path      text,
    business_document_path      text,
    certification_document_path text,
    notes                       text,
    rejection_reason            text,
    submitted_at                timestamptz,
    reviewed_by                 integer
                                REFERENCES public.users(id) ON DELETE SET NULL,
    reviewed_at                 timestamptz,
    created_at                  timestamptz NOT NULL DEFAULT now(),
    updated_at                  timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT service_provider_verifications_status_check
        CHECK (status IN ('DRAFT', 'PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED')),
    CONSTRAINT service_provider_verifications_submitted_check
        CHECK (status NOT IN ('PENDING', 'APPROVED', 'REJECTED', 'SUSPENDED')
               OR submitted_at IS NOT NULL),
    CONSTRAINT service_provider_verifications_review_check
        CHECK (status NOT IN ('APPROVED', 'REJECTED', 'SUSPENDED')
               OR reviewed_at IS NOT NULL)
);

CREATE INDEX IF NOT EXISTS service_provider_verifications_status_idx
    ON public.service_provider_verifications (status, submitted_at);

-- Keep the public profile badge in sync with the private verification record.
CREATE OR REPLACE FUNCTION public.sync_service_provider_verification_status()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
BEGIN
    UPDATE public.service_provider_profiles
       SET verification_status = CASE NEW.status
               WHEN 'DRAFT' THEN 'UNVERIFIED'
               WHEN 'APPROVED' THEN 'VERIFIED'
               ELSE NEW.status
           END
     WHERE id = NEW.provider_id;
    RETURN NEW;
END;
$$;

REVOKE ALL ON FUNCTION public.sync_service_provider_verification_status() FROM PUBLIC;

DROP TRIGGER IF EXISTS service_provider_verifications_sync_status
    ON public.service_provider_verifications;
CREATE TRIGGER service_provider_verifications_sync_status
    AFTER INSERT OR UPDATE OF status ON public.service_provider_verifications
    FOR EACH ROW EXECUTE FUNCTION public.sync_service_provider_verification_status();

-- -----------------------------------------------------------------------------
-- 6. Service listings
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.service_listings (
    id                  serial PRIMARY KEY,
    provider_id         integer NOT NULL
                        REFERENCES public.service_provider_profiles(id)
                        ON DELETE CASCADE,
    category_id         integer NOT NULL
                        REFERENCES public.service_categories(id)
                        ON DELETE RESTRICT,
    title               varchar(160) NOT NULL,
    description         text NOT NULL,
    pricing_type        varchar(20) NOT NULL DEFAULT 'FIXED',
    price               numeric(12, 2),
    currency            varchar(3) NOT NULL DEFAULT 'PKR',
    duration_minutes    integer,
    is_mobile           boolean NOT NULL DEFAULT false,
    city                varchar(100) NOT NULL,
    area                varchar(120),
    latitude            numeric(9, 6),
    longitude           numeric(9, 6),
    status              varchar(20) NOT NULL DEFAULT 'DRAFT',
    published_at        timestamptz,
    created_at          timestamptz NOT NULL DEFAULT now(),
    updated_at          timestamptz NOT NULL DEFAULT now(),
    deleted_at          timestamptz,
    CONSTRAINT service_listings_pricing_type_check
        CHECK (pricing_type IN ('FIXED', 'HOURLY', 'DAILY', 'QUOTE')),
    CONSTRAINT service_listings_status_check
        CHECK (status IN ('DRAFT', 'ACTIVE', 'PAUSED', 'ARCHIVED')),
    CONSTRAINT service_listings_price_check
        CHECK (price IS NULL OR price >= 0),
    CONSTRAINT service_listings_currency_check
        CHECK (currency = 'PKR'),
    CONSTRAINT service_listings_duration_check
        CHECK (duration_minutes IS NULL OR duration_minutes > 0),
    CONSTRAINT service_listings_coordinates_check
        CHECK (
            (latitude IS NULL OR latitude BETWEEN -90 AND 90)
            AND (longitude IS NULL OR longitude BETWEEN -180 AND 180)
        )
);

CREATE INDEX IF NOT EXISTS service_listings_browse_idx
    ON public.service_listings
       (status, category_id, city, created_at DESC)
    WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS service_listings_provider_idx
    ON public.service_listings (provider_id, status, created_at DESC)
    WHERE deleted_at IS NULL;

-- -----------------------------------------------------------------------------
-- 7. Updated-at triggers
-- -----------------------------------------------------------------------------
DROP TRIGGER IF EXISTS service_categories_touch_updated_at
    ON public.service_categories;
CREATE TRIGGER service_categories_touch_updated_at
    BEFORE UPDATE ON public.service_categories
    FOR EACH ROW EXECUTE FUNCTION public.touch_marketplace_updated_at();

DROP TRIGGER IF EXISTS service_provider_profiles_touch_updated_at
    ON public.service_provider_profiles;
CREATE TRIGGER service_provider_profiles_touch_updated_at
    BEFORE UPDATE ON public.service_provider_profiles
    FOR EACH ROW EXECUTE FUNCTION public.touch_marketplace_updated_at();

DROP TRIGGER IF EXISTS service_provider_verifications_touch_updated_at
    ON public.service_provider_verifications;
CREATE TRIGGER service_provider_verifications_touch_updated_at
    BEFORE UPDATE ON public.service_provider_verifications
    FOR EACH ROW EXECUTE FUNCTION public.touch_marketplace_updated_at();

DROP TRIGGER IF EXISTS service_listings_touch_updated_at
    ON public.service_listings;
CREATE TRIGGER service_listings_touch_updated_at
    BEFORE UPDATE ON public.service_listings
    FOR EACH ROW EXECUTE FUNCTION public.touch_marketplace_updated_at();

-- -----------------------------------------------------------------------------
-- 8. Row Level Security
-- -----------------------------------------------------------------------------
ALTER TABLE public.service_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_provider_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_provider_specializations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_provider_areas ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_provider_verifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_listings ENABLE ROW LEVEL SECURITY;

-- Categories are public reference data.
DROP POLICY IF EXISTS service_categories_public_read ON public.service_categories;
CREATE POLICY service_categories_public_read
    ON public.service_categories FOR SELECT TO anon, authenticated
    USING (is_active OR public.is_partner_admin());

-- Provider profiles are public when active; owners and admins see everything.
DROP POLICY IF EXISTS service_provider_profiles_public_read ON public.service_provider_profiles;
CREATE POLICY service_provider_profiles_public_read
    ON public.service_provider_profiles FOR SELECT TO anon, authenticated
    USING (
        (is_active AND deleted_at IS NULL)
        OR user_id = public.current_app_user_id()
        OR public.is_partner_admin()
    );

DROP POLICY IF EXISTS service_provider_profiles_owner_insert ON public.service_provider_profiles;
CREATE POLICY service_provider_profiles_owner_insert
    ON public.service_provider_profiles FOR INSERT TO authenticated
    WITH CHECK (user_id = public.current_app_user_id());

DROP POLICY IF EXISTS service_provider_profiles_owner_update ON public.service_provider_profiles;
CREATE POLICY service_provider_profiles_owner_update
    ON public.service_provider_profiles FOR UPDATE TO authenticated
    USING (user_id = public.current_app_user_id()
           OR public.is_partner_admin())
    WITH CHECK (user_id = public.current_app_user_id()
                OR public.is_partner_admin());

-- Specializations follow the provider profile.
DROP POLICY IF EXISTS service_provider_specializations_read ON public.service_provider_specializations;
CREATE POLICY service_provider_specializations_read
    ON public.service_provider_specializations FOR SELECT TO anon, authenticated
    USING (EXISTS (
        SELECT 1 FROM public.service_provider_profiles p
        WHERE p.id = provider_id
          AND ((p.is_active AND p.deleted_at IS NULL)
               OR p.user_id = public.current_app_user_id()
               OR public.is_partner_admin())
    ));

DROP POLICY IF EXISTS service_provider_specializations_write ON public.service_provider_specializations;
CREATE POLICY service_provider_specializations_write
    ON public.service_provider_specializations FOR ALL TO authenticated
    USING (EXISTS (
        SELECT 1 FROM public.service_provider_profiles p
        WHERE p.id = provider_id
          AND p.user_id = public.current_app_user_id()
    ))
    WITH CHECK (EXISTS (
        SELECT 1 FROM public.service_provider_profiles p
        WHERE p.id = provider_id
          AND p.user_id = public.current_app_user_id()
    ));

-- Service areas follow the provider profile.
DROP POLICY IF EXISTS service_provider_areas_read ON public.service_provider_areas;
CREATE POLICY service_provider_areas_read
    ON public.service_provider_areas FOR SELECT TO anon, authenticated
    USING (EXISTS (
        SELECT 1 FROM public.service_provider_profiles p
        WHERE p.id = provider_id
          AND ((p.is_active AND p.deleted_at IS NULL)
               OR p.user_id = public.current_app_user_id()
               OR public.is_partner_admin())
    ));

DROP POLICY IF EXISTS service_provider_areas_write ON public.service_provider_areas;
CREATE POLICY service_provider_areas_write
    ON public.service_provider_areas FOR ALL TO authenticated
    USING (EXISTS (
        SELECT 1 FROM public.service_provider_profiles p
        WHERE p.id = provider_id
          AND p.user_id = public.current_app_user_id()
    ))
    WITH CHECK (EXISTS (
        SELECT 1 FROM public.service_provider_profiles p
        WHERE p.id = provider_id
          AND p.user_id = public.current_app_user_id()
    ));

-- Verification records are private to the provider and platform admins.
DROP POLICY IF EXISTS service_provider_verifications_owner_read ON public.service_provider_verifications;
CREATE POLICY service_provider_verifications_owner_read
    ON public.service_provider_verifications FOR SELECT TO authenticated
    USING (EXISTS (
        SELECT 1 FROM public.service_provider_profiles p
        WHERE p.id = provider_id
          AND p.user_id = public.current_app_user_id()
    ) OR public.is_partner_admin());

DROP POLICY IF EXISTS service_provider_verifications_owner_insert ON public.service_provider_verifications;
CREATE POLICY service_provider_verifications_owner_insert
    ON public.service_provider_verifications FOR INSERT TO authenticated
    WITH CHECK (EXISTS (
        SELECT 1 FROM public.service_provider_profiles p
        WHERE p.id = provider_id
          AND p.user_id = public.current_app_user_id()
    ));

DROP POLICY IF EXISTS service_provider_verifications_owner_update ON public.service_provider_verifications;
CREATE POLICY service_provider_verifications_owner_update
    ON public.service_provider_verifications FOR UPDATE TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.service_provider_profiles p
            WHERE p.id = provider_id
              AND p.user_id = public.current_app_user_id()
        )
        AND status IN ('DRAFT', 'REJECTED')
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.service_provider_profiles p
            WHERE p.id = provider_id
              AND p.user_id = public.current_app_user_id()
        )
        AND status IN ('DRAFT', 'PENDING')
    );

DROP POLICY IF EXISTS service_provider_verifications_admin_write ON public.service_provider_verifications;
CREATE POLICY service_provider_verifications_admin_write
    ON public.service_provider_verifications FOR ALL TO authenticated
    USING (public.is_partner_admin())
    WITH CHECK (public.is_partner_admin());

-- Service listings are public when active; owners and admins see everything.
DROP POLICY IF EXISTS service_listings_public_read ON public.service_listings;
CREATE POLICY service_listings_public_read
    ON public.service_listings FOR SELECT TO anon, authenticated
    USING (
        (status = 'ACTIVE' AND deleted_at IS NULL)
        OR EXISTS (
            SELECT 1 FROM public.service_provider_profiles p
            WHERE p.id = provider_id
              AND p.user_id = public.current_app_user_id()
        )
        OR public.is_partner_admin()
    );

DROP POLICY IF EXISTS service_listings_owner_insert ON public.service_listings;
CREATE POLICY service_listings_owner_insert
    ON public.service_listings FOR INSERT TO authenticated
    WITH CHECK (EXISTS (
        SELECT 1 FROM public.service_provider_profiles p
        WHERE p.id = provider_id
          AND p.user_id = public.current_app_user_id()
    ));

DROP POLICY IF EXISTS service_listings_owner_update ON public.service_listings;
CREATE POLICY service_listings_owner_update
    ON public.service_listings FOR UPDATE TO authenticated
    USING (EXISTS (
        SELECT 1 FROM public.service_provider_profiles p
        WHERE p.id = provider_id
          AND p.user_id = public.current_app_user_id()
    ))
    WITH CHECK (EXISTS (
        SELECT 1 FROM public.service_provider_profiles p
        WHERE p.id = provider_id
          AND p.user_id = public.current_app_user_id()
    ));

-- -----------------------------------------------------------------------------
-- 9. Grants
-- -----------------------------------------------------------------------------
GRANT SELECT ON public.service_categories TO anon, authenticated;
GRANT SELECT ON public.service_provider_profiles TO anon, authenticated;
GRANT SELECT ON public.service_provider_specializations TO anon, authenticated;
GRANT SELECT ON public.service_provider_areas TO anon, authenticated;
GRANT SELECT ON public.service_listings TO anon, authenticated;

GRANT SELECT, INSERT, UPDATE ON public.service_provider_profiles TO authenticated;
GRANT SELECT, INSERT, DELETE ON public.service_provider_specializations TO authenticated;
GRANT SELECT, INSERT, UPDATE, DELETE ON public.service_provider_areas TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.service_provider_verifications TO authenticated;
GRANT SELECT, INSERT, UPDATE ON public.service_listings TO authenticated;

GRANT USAGE, SELECT ON SEQUENCE public.service_provider_profiles_id_seq TO authenticated;
GRANT USAGE, SELECT ON SEQUENCE public.service_provider_areas_id_seq TO authenticated;
GRANT USAGE, SELECT ON SEQUENCE public.service_provider_verifications_id_seq TO authenticated;
GRANT USAGE, SELECT ON SEQUENCE public.service_listings_id_seq TO authenticated;

-- -----------------------------------------------------------------------------
-- 10. Reference service categories
-- -----------------------------------------------------------------------------
INSERT INTO public.service_categories (slug, name, description, icon, sort_order)
VALUES
    ('battery-repair', 'Battery Repair & Rebuild', 'Battery diagnostics, repair, cell replacement and rebuilding.', 'battery', 10),
    ('battery-swapping', 'Battery Swapping', 'Battery swapping and exchange services for electric vehicles.', 'refresh', 20),
    ('motor-repair', 'Motor Repair', 'Electric motor diagnostics, repair and replacement.', 'cog', 30),
    ('controller-repair', 'Controller Repair', 'Controller, inverter and converter repair services.', 'cpu', 40),
    ('charging-installation', 'Charging Installation', 'Home and commercial EV charger installation.', 'plug', 50),
    ('charging-maintenance', 'Charging Maintenance', 'Preventive and corrective charging equipment maintenance.', 'wrench', 60),
    ('diagnostics', 'Diagnostics & Inspection', 'Vehicle health checks, battery reports and pre-purchase inspections.', 'search', 70),
    ('roadside-assistance', 'Roadside Assistance', 'Mobile charging, towing and emergency EV support.', 'life-buoy', 80),
    ('ev-conversion', 'EV Conversion', 'Petrol-to-electric vehicle conversion and retrofit services.', 'zap', 90),
    ('maintenance', 'General Maintenance', 'Routine servicing, tyres, brakes and EV consumables.', 'settings', 100),
    ('bodywork', 'Bodywork & Paint', 'Body repair, dent removal and paint services.', 'car', 110),
    ('other-services', 'Other EV Services', 'Other verified services for electric vehicle owners.', 'sparkles', 120)
ON CONFLICT (slug) DO UPDATE
SET name = EXCLUDED.name,
    description = EXCLUDED.description,
    icon = EXCLUDED.icon,
    sort_order = EXCLUDED.sort_order;

-- -----------------------------------------------------------------------------
-- 11. Private verification-document bucket
-- Providers may upload files only inside their own `{auth.uid()}/` folder.
-- Providers and admins can read files referenced by a verification record.
-- -----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
    'service-provider-verification',
    'service-provider-verification',
    false,
    4194304,
    ARRAY['image/jpeg', 'image/png', 'image/webp', 'application/pdf']
)
ON CONFLICT (id) DO UPDATE
SET public = false,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

CREATE OR REPLACE FUNCTION public.can_read_service_verification_object(object_path text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $$
    SELECT public.is_partner_admin()
        OR EXISTS (
            SELECT 1
            FROM public.service_provider_verifications v
            JOIN public.service_provider_profiles p ON p.id = v.provider_id
            WHERE p.user_id = public.current_app_user_id()
              AND object_path IN (
                  v.identity_document_path,
                  v.business_document_path,
                  v.certification_document_path
              )
        );
$$;

REVOKE ALL ON FUNCTION public.can_read_service_verification_object(text) FROM PUBLIC;
-- Anonymous callers need EXECUTE because the restrictive storage policy is
-- evaluated for every storage read. The function returns false without a
-- provider identity or admin role.
GRANT EXECUTE ON FUNCTION public.can_read_service_verification_object(text)
    TO anon, authenticated;

DROP POLICY IF EXISTS service_verification_read_boundary ON storage.objects;
CREATE POLICY service_verification_read_boundary
    ON storage.objects AS RESTRICTIVE FOR SELECT TO anon, authenticated
    USING (
        bucket_id <> 'service-provider-verification'
        OR public.can_read_service_verification_object(name)
    );

DROP POLICY IF EXISTS service_verification_insert_boundary ON storage.objects;
CREATE POLICY service_verification_insert_boundary
    ON storage.objects AS RESTRICTIVE FOR INSERT TO authenticated
    WITH CHECK (
        bucket_id <> 'service-provider-verification'
        OR (storage.foldername(name))[1] = (SELECT auth.uid())::text
    );

DROP POLICY IF EXISTS service_verification_update_boundary ON storage.objects;
CREATE POLICY service_verification_update_boundary
    ON storage.objects AS RESTRICTIVE FOR UPDATE TO authenticated
    USING (
        bucket_id <> 'service-provider-verification'
        OR (storage.foldername(name))[1] = (SELECT auth.uid())::text
    )
    WITH CHECK (
        bucket_id <> 'service-provider-verification'
        OR (storage.foldername(name))[1] = (SELECT auth.uid())::text
    );

DROP POLICY IF EXISTS service_verification_delete_boundary ON storage.objects;
CREATE POLICY service_verification_delete_boundary
    ON storage.objects AS RESTRICTIVE FOR DELETE TO authenticated
    USING (
        bucket_id <> 'service-provider-verification'
        OR (storage.foldername(name))[1] = (SELECT auth.uid())::text
    );

DROP POLICY IF EXISTS service_verification_owner_read ON storage.objects;
CREATE POLICY service_verification_owner_read
    ON storage.objects FOR SELECT TO authenticated
    USING (
        bucket_id = 'service-provider-verification'
        AND (
            public.can_read_service_verification_object(name)
            OR (storage.foldername(name))[1] = (SELECT auth.uid())::text
        )
    );

DROP POLICY IF EXISTS service_verification_owner_insert ON storage.objects;
CREATE POLICY service_verification_owner_insert
    ON storage.objects FOR INSERT TO authenticated
    WITH CHECK (
        bucket_id = 'service-provider-verification'
        AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
    );

DROP POLICY IF EXISTS service_verification_owner_delete ON storage.objects;
CREATE POLICY service_verification_owner_delete
    ON storage.objects FOR DELETE TO authenticated
    USING (
        bucket_id = 'service-provider-verification'
        AND (storage.foldername(name))[1] = (SELECT auth.uid())::text
    );

NOTIFY pgrst, 'reload schema';

COMMIT;
