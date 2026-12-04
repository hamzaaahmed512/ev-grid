-- =============================================================================
-- EV Grid Professional Services Backend Upgrade (Milestone 4)
-- Additive, idempotent migration extending service_categories,
-- service_provider_profiles, and service_listings for EV-only professionals.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. Ensure the 6 core EV professional categories are present
-- -----------------------------------------------------------------------------
INSERT INTO public.service_categories (slug, name, description, icon, sort_order)
VALUES
    ('ev-mechanics', 'EV Mechanics', 'High-voltage and drivetrain mechanical repair exclusively for electric vehicles.', 'wrench', 1),
    ('ev-battery-specialists', 'EV Battery Specialists', 'HV battery pack diagnostics, cell balancing, thermal management, and refurbishment.', 'battery', 2),
    ('ev-motor-specialists', 'EV Motor Specialists', 'Electric traction motor, stator, resolver, and gearbox repair.', 'cog', 3),
    ('ev-diagnostic-technicians', 'EV Diagnostic Technicians', 'OBD/CAN-bus telemetry diagnostics, fault isolation, and SOH certification.', 'search', 4),
    ('ev-charging-specialists', 'EV Charging Specialists', 'EVSE charger installation, load balancing, and connector commissioning.', 'plug', 5),
    ('ev-conversion-specialists', 'EV Conversion Specialists', 'Electric drivetrain retrofits, BMS integration, and custom EV builds.', 'zap', 6)
ON CONFLICT (slug) DO UPDATE
SET name = EXCLUDED.name,
    description = EXCLUDED.description,
    icon = EXCLUDED.icon,
    sort_order = EXCLUDED.sort_order;

-- -----------------------------------------------------------------------------
-- 2. Extend service_provider_profiles for rich EV technician profiles
-- -----------------------------------------------------------------------------
ALTER TABLE public.service_provider_profiles
    ADD COLUMN IF NOT EXISTS profile_image_url text,
    ADD COLUMN IF NOT EXISTS skills jsonb NOT NULL DEFAULT '[]'::jsonb,
    ADD COLUMN IF NOT EXISTS certifications jsonb NOT NULL DEFAULT '[]'::jsonb,
    ADD COLUMN IF NOT EXISTS workshop_address text,
    ADD COLUMN IF NOT EXISTS workshop_hours varchar(200),
    ADD COLUMN IF NOT EXISTS offers_workshop boolean NOT NULL DEFAULT true,
    ADD COLUMN IF NOT EXISTS offers_onsite boolean NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS portfolio_images jsonb NOT NULL DEFAULT '[]'::jsonb,
    ADD COLUMN IF NOT EXISTS average_rating numeric(3, 2) NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS reviews_count integer NOT NULL DEFAULT 0;

UPDATE public.service_provider_profiles
   SET offers_onsite = is_mobile
 WHERE is_mobile IS TRUE AND offers_onsite IS FALSE;

ALTER TABLE public.service_provider_profiles
    DROP CONSTRAINT IF EXISTS service_provider_profiles_skills_check,
    ADD CONSTRAINT service_provider_profiles_skills_check
        CHECK (jsonb_typeof(skills) = 'array'),
    DROP CONSTRAINT IF EXISTS service_provider_profiles_certifications_check,
    ADD CONSTRAINT service_provider_profiles_certifications_check
        CHECK (jsonb_typeof(certifications) = 'array'),
    DROP CONSTRAINT IF EXISTS service_provider_profiles_portfolio_check,
    ADD CONSTRAINT service_provider_profiles_portfolio_check
        CHECK (jsonb_typeof(portfolio_images) = 'array'),
    DROP CONSTRAINT IF EXISTS service_provider_profiles_rating_check,
    ADD CONSTRAINT service_provider_profiles_rating_check
        CHECK (average_rating BETWEEN 0 AND 5 AND reviews_count >= 0),
    DROP CONSTRAINT IF EXISTS service_provider_profiles_delivery_check,
    ADD CONSTRAINT service_provider_profiles_delivery_check
        CHECK (offers_workshop OR offers_onsite OR is_mobile);

CREATE INDEX IF NOT EXISTS service_provider_profiles_rating_idx
    ON public.service_provider_profiles (verification_status, average_rating DESC, years_experience DESC)
    WHERE is_active AND deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS service_provider_profiles_delivery_idx
    ON public.service_provider_profiles (offers_workshop, offers_onsite, city)
    WHERE is_active AND deleted_at IS NULL;

-- -----------------------------------------------------------------------------
-- 3. Extend service_listings for EV types, delivery modes, pricing & images
-- -----------------------------------------------------------------------------
ALTER TABLE public.service_listings
    ADD COLUMN IF NOT EXISTS supported_ev_types jsonb NOT NULL DEFAULT '[]'::jsonb,
    ADD COLUMN IF NOT EXISTS offers_workshop boolean NOT NULL DEFAULT true,
    ADD COLUMN IF NOT EXISTS offers_onsite boolean NOT NULL DEFAULT false,
    ADD COLUMN IF NOT EXISTS images jsonb NOT NULL DEFAULT '[]'::jsonb;

UPDATE public.service_listings
   SET offers_onsite = is_mobile
 WHERE is_mobile IS TRUE AND offers_onsite IS FALSE;

ALTER TABLE public.service_listings
    DROP CONSTRAINT IF EXISTS service_listings_pricing_type_check,
    ADD CONSTRAINT service_listings_pricing_type_check
        CHECK (pricing_type IN ('FIXED', 'STARTING_FROM', 'QUOTE_REQUIRED', 'HOURLY', 'DAILY', 'QUOTE')),
    DROP CONSTRAINT IF EXISTS service_listings_ev_types_check,
    ADD CONSTRAINT service_listings_ev_types_check
        CHECK (jsonb_typeof(supported_ev_types) = 'array'),
    DROP CONSTRAINT IF EXISTS service_listings_images_check,
    ADD CONSTRAINT service_listings_images_check
        CHECK (jsonb_typeof(images) = 'array'),
    DROP CONSTRAINT IF EXISTS service_listings_delivery_check,
    ADD CONSTRAINT service_listings_delivery_check
        CHECK (offers_workshop OR offers_onsite OR is_mobile);

CREATE INDEX IF NOT EXISTS service_listings_price_idx
    ON public.service_listings (pricing_type, price)
    WHERE status = 'ACTIVE' AND deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS service_listings_delivery_idx
    ON public.service_listings (offers_workshop, offers_onsite, city)
    WHERE status = 'ACTIVE' AND deleted_at IS NULL;

NOTIFY pgrst, 'reload schema';

COMMIT;
