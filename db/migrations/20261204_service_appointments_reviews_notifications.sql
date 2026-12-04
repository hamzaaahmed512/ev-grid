-- =============================================================================
-- EV Grid Service Appointments, Availability, Reviews & Notifications (Milestone 6)
-- Additive, idempotent migration.
-- Stores all timestamps in UTC (timestamptz); provider working-day rules use PKT
-- (Asia/Karachi, UTC+05:00) at the application boundary.
-- =============================================================================

BEGIN;

-- -----------------------------------------------------------------------------
-- 1. Provider weekly availability rules & time off
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.service_provider_availability_rules (
    id                      serial PRIMARY KEY,
    provider_id             integer NOT NULL
                            REFERENCES public.service_provider_profiles(id)
                            ON DELETE CASCADE,
    day_of_week             integer NOT NULL CHECK (day_of_week BETWEEN 0 AND 6),
    is_working              boolean NOT NULL DEFAULT true,
    start_time              varchar(5) NOT NULL DEFAULT '09:00',
    end_time                varchar(5) NOT NULL DEFAULT '18:00',
    slot_duration_minutes   integer NOT NULL DEFAULT 60
                            CHECK (slot_duration_minutes BETWEEN 15 AND 480),
    buffer_minutes          integer NOT NULL DEFAULT 0
                            CHECK (buffer_minutes BETWEEN 0 AND 120),
    created_at              timestamptz NOT NULL DEFAULT now(),
    updated_at              timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT service_provider_availability_rules_unique UNIQUE (provider_id, day_of_week),
    CONSTRAINT service_provider_availability_time_fmt
        CHECK (start_time ~ '^\d{2}:\d{2}$' AND end_time ~ '^\d{2}:\d{2}$' AND start_time < end_time)
);

CREATE TABLE IF NOT EXISTS public.service_provider_time_off (
    id              serial PRIMARY KEY,
    provider_id     integer NOT NULL
                    REFERENCES public.service_provider_profiles(id)
                    ON DELETE CASCADE,
    start_at        timestamptz NOT NULL,
    end_at          timestamptz NOT NULL,
    reason          text,
    is_all_day      boolean NOT NULL DEFAULT false,
    created_at      timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT service_provider_time_off_range_check CHECK (end_at > start_at)
);

CREATE INDEX IF NOT EXISTS service_provider_time_off_lookup_idx
    ON public.service_provider_time_off (provider_id, start_at, end_at);

-- -----------------------------------------------------------------------------
-- 2. EV Service appointments & concurrency protection
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.service_appointments (
    id                      serial PRIMARY KEY,
    customer_id             integer NOT NULL
                            REFERENCES public.users(id) ON DELETE CASCADE,
    provider_id             integer NOT NULL
                            REFERENCES public.service_provider_profiles(id)
                            ON DELETE CASCADE,
    service_id              integer NOT NULL
                            REFERENCES public.service_listings(id)
                            ON DELETE RESTRICT,
    scheduled_start         timestamptz NOT NULL,
    scheduled_end           timestamptz NOT NULL,
    proposed_start          timestamptz,
    proposed_end            timestamptz,
    delivery_mode           varchar(20) NOT NULL DEFAULT 'WORKSHOP'
                            CHECK (delivery_mode IN ('WORKSHOP', 'ONSITE')),
    service_address         text,
    ev_make                 varchar(80) NOT NULL,
    ev_model                varchar(80) NOT NULL,
    ev_year                 integer CHECK (ev_year IS NULL OR ev_year BETWEEN 1995 AND 2100),
    ev_type                 varchar(60),
    ev_registration         varchar(40),
    problem_description     text NOT NULL CHECK (length(trim(problem_description)) >= 5),
    status                  varchar(30) NOT NULL DEFAULT 'REQUESTED'
                            CHECK (status IN (
                                'REQUESTED',
                                'ACCEPTED',
                                'REJECTED',
                                'RESCHEDULE_REQUESTED',
                                'CONFIRMED',
                                'IN_PROGRESS',
                                'COMPLETED',
                                'CANCELLED'
                            )),
    provider_notes          text,
    rejection_reason        text,
    cancellation_reason     text,
    reschedule_note         text,
    confirmed_at            timestamptz,
    started_at              timestamptz,
    completed_at            timestamptz,
    cancelled_at            timestamptz,
    created_at              timestamptz NOT NULL DEFAULT now(),
    updated_at              timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT service_appointments_time_check CHECK (scheduled_end > scheduled_start),
    CONSTRAINT service_appointments_proposed_time_check CHECK (
        (proposed_start IS NULL AND proposed_end IS NULL)
        OR (proposed_start IS NOT NULL AND proposed_end IS NOT NULL AND proposed_end > proposed_start)
    )
);

CREATE INDEX IF NOT EXISTS service_appointments_provider_slot_idx
    ON public.service_appointments (provider_id, status, scheduled_start, scheduled_end);

CREATE INDEX IF NOT EXISTS service_appointments_customer_idx
    ON public.service_appointments (customer_id, status, scheduled_start DESC);

-- Enforce non-overlapping ACCEPTED / CONFIRMED / IN_PROGRESS slots at DB level when btree_gist is available
DO $$
BEGIN
    CREATE EXTENSION IF NOT EXISTS btree_gist;
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint WHERE conname = 'service_appointments_no_confirmed_overlap'
    ) THEN
        ALTER TABLE public.service_appointments
            ADD CONSTRAINT service_appointments_no_confirmed_overlap
            EXCLUDE USING gist (
                provider_id WITH =,
                tstzrange(scheduled_start, scheduled_end, '[)') WITH &&
            )
            WHERE (status IN ('ACCEPTED', 'CONFIRMED', 'IN_PROGRESS'));
    END IF;
EXCEPTION
    WHEN OTHERS THEN
        -- Fallback gracefully if extension creation is restricted in local test engine
        NULL;
END $$;

-- -----------------------------------------------------------------------------
-- 3. Service reviews (one verified review per completed appointment)
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.service_reviews (
    id              serial PRIMARY KEY,
    appointment_id  integer NOT NULL UNIQUE
                    REFERENCES public.service_appointments(id) ON DELETE CASCADE,
    provider_id     integer NOT NULL
                    REFERENCES public.service_provider_profiles(id) ON DELETE CASCADE,
    customer_id     integer NOT NULL
                    REFERENCES public.users(id) ON DELETE CASCADE,
    service_id      integer NOT NULL
                    REFERENCES public.service_listings(id) ON DELETE CASCADE,
    rating          integer NOT NULL CHECK (rating BETWEEN 1 AND 5),
    comment         text NOT NULL CHECK (length(trim(comment)) >= 3),
    created_at      timestamptz NOT NULL DEFAULT now(),
    updated_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS service_reviews_provider_idx
    ON public.service_reviews (provider_id, created_at DESC);

-- -----------------------------------------------------------------------------
-- 4. In-app EV service notifications + platform_notifications href extension
-- -----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.service_notifications (
    id              serial PRIMARY KEY,
    user_id         integer NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
    appointment_id  integer REFERENCES public.service_appointments(id) ON DELETE CASCADE,
    event_type      varchar(40) NOT NULL,
    title           varchar(160) NOT NULL,
    message         text NOT NULL,
    href            varchar(160) NOT NULL DEFAULT '/services/appointments',
    is_read         boolean NOT NULL DEFAULT false,
    read_at         timestamptz,
    created_at      timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS service_notifications_user_idx
    ON public.service_notifications (user_id, is_read, created_at DESC);

DO $$
BEGIN
    IF to_regclass('public.platform_notifications') IS NOT NULL THEN
        ALTER TABLE public.platform_notifications
            DROP CONSTRAINT IF EXISTS platform_notifications_href_check;
        ALTER TABLE public.platform_notifications
            ADD CONSTRAINT platform_notifications_href_check CHECK (href IN (
                '/application-status', '/dashboard/bookings', '/notifications',
                '/dashboard/host/reviews', '/dashboard/station/reviews',
                '/dashboard/host/earnings', '/dashboard/station/earnings',
                '/dashboard/host/bookings', '/dashboard/station/bookings',
                '/services/appointments', '/services/dashboard/bookings',
                '/services/dashboard/reviews'
            ));
    END IF;
END $$;

-- -----------------------------------------------------------------------------
-- 5. Row-Level Security (RLS) policies
-- -----------------------------------------------------------------------------
ALTER TABLE public.service_provider_availability_rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_provider_time_off ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_appointments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.service_notifications ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS availability_public_read ON public.service_provider_availability_rules;
CREATE POLICY availability_public_read
    ON public.service_provider_availability_rules FOR SELECT
    USING (true);

DROP POLICY IF EXISTS availability_owner_manage ON public.service_provider_availability_rules;
CREATE POLICY availability_owner_manage
    ON public.service_provider_availability_rules FOR ALL TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.service_provider_profiles p
            WHERE p.id = provider_id AND p.user_id = public.current_app_user_id()
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.service_provider_profiles p
            WHERE p.id = provider_id AND p.user_id = public.current_app_user_id()
        )
    );

DROP POLICY IF EXISTS time_off_public_read ON public.service_provider_time_off;
CREATE POLICY time_off_public_read
    ON public.service_provider_time_off FOR SELECT
    USING (true);

DROP POLICY IF EXISTS time_off_owner_manage ON public.service_provider_time_off;
CREATE POLICY time_off_owner_manage
    ON public.service_provider_time_off FOR ALL TO authenticated
    USING (
        EXISTS (
            SELECT 1 FROM public.service_provider_profiles p
            WHERE p.id = provider_id AND p.user_id = public.current_app_user_id()
        )
    )
    WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.service_provider_profiles p
            WHERE p.id = provider_id AND p.user_id = public.current_app_user_id()
        )
    );

DROP POLICY IF EXISTS appointments_participant_read ON public.service_appointments;
CREATE POLICY appointments_participant_read
    ON public.service_appointments FOR SELECT TO authenticated
    USING (
        customer_id = public.current_app_user_id()
        OR EXISTS (
            SELECT 1 FROM public.service_provider_profiles p
            WHERE p.id = provider_id AND p.user_id = public.current_app_user_id()
        )
        OR public.is_partner_admin()
    );

DROP POLICY IF EXISTS appointments_customer_insert ON public.service_appointments;
CREATE POLICY appointments_customer_insert
    ON public.service_appointments FOR INSERT TO authenticated
    WITH CHECK (customer_id = public.current_app_user_id());

DROP POLICY IF EXISTS appointments_participant_update ON public.service_appointments;
CREATE POLICY appointments_participant_update
    ON public.service_appointments FOR UPDATE TO authenticated
    USING (
        customer_id = public.current_app_user_id()
        OR EXISTS (
            SELECT 1 FROM public.service_provider_profiles p
            WHERE p.id = provider_id AND p.user_id = public.current_app_user_id()
        )
        OR public.is_partner_admin()
    );

DROP POLICY IF EXISTS service_reviews_public_read ON public.service_reviews;
CREATE POLICY service_reviews_public_read
    ON public.service_reviews FOR SELECT
    USING (true);

DROP POLICY IF EXISTS service_reviews_customer_insert ON public.service_reviews;
CREATE POLICY service_reviews_customer_insert
    ON public.service_reviews FOR INSERT TO authenticated
    WITH CHECK (customer_id = public.current_app_user_id());

DROP POLICY IF EXISTS service_notifications_owner_read ON public.service_notifications;
CREATE POLICY service_notifications_owner_read
    ON public.service_notifications FOR SELECT TO authenticated
    USING (user_id = public.current_app_user_id());

DROP POLICY IF EXISTS service_notifications_owner_update ON public.service_notifications;
CREATE POLICY service_notifications_owner_update
    ON public.service_notifications FOR UPDATE TO authenticated
    USING (user_id = public.current_app_user_id());

NOTIFY pgrst, 'reload schema';

COMMIT;
