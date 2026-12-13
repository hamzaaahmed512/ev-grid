-- Extend the station_reviews table created by 20261129_platform_integration.sql.
-- Keep its booking-based review functions and existing rows intact.
BEGIN;

ALTER TABLE public.station_reviews
    ALTER COLUMN booking_id DROP NOT NULL,
    ALTER COLUMN body DROP NOT NULL;

ALTER TABLE public.station_reviews
    DROP CONSTRAINT IF EXISTS station_reviews_body_check;

CREATE INDEX IF NOT EXISTS idx_station_reviews_station_id
    ON public.station_reviews (station_id);

CREATE OR REPLACE FUNCTION public.set_station_reviews_updated_at()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    NEW.updated_at = now();
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_station_reviews_updated_at ON public.station_reviews;
CREATE TRIGGER trg_station_reviews_updated_at
    BEFORE UPDATE ON public.station_reviews
    FOR EACH ROW EXECUTE FUNCTION public.set_station_reviews_updated_at();

GRANT SELECT ON public.station_reviews TO anon;
GRANT INSERT, UPDATE ON public.station_reviews TO authenticated;

DROP POLICY IF EXISTS station_reviews_public_read ON public.station_reviews;
CREATE POLICY station_reviews_public_read ON public.station_reviews
    FOR SELECT TO anon, authenticated USING (NOT hidden);

DROP POLICY IF EXISTS station_reviews_driver_insert ON public.station_reviews;
CREATE POLICY station_reviews_driver_insert ON public.station_reviews
    FOR INSERT TO authenticated WITH CHECK (
        author_id = auth.uid()
        AND EXISTS (
            SELECT 1 FROM public.bookings b
            WHERE b.id = booking_id AND b.station_id = station_reviews.station_id
              AND b.user_id = public.current_app_user_id()
              AND upper(b.status::text) = 'COMPLETED'
        )
        AND NOT EXISTS (
            SELECT 1 FROM public.stations s
            JOIN public.users u ON u.id = s.owner_id
            WHERE s.id = station_reviews.station_id AND u.supabase_uid = auth.uid()
        )
    );

DROP POLICY IF EXISTS station_reviews_driver_update ON public.station_reviews;
CREATE POLICY station_reviews_driver_update ON public.station_reviews
    FOR UPDATE TO authenticated
    USING (author_id = auth.uid())
    WITH CHECK (
        author_id = auth.uid()
        AND EXISTS (
            SELECT 1 FROM public.bookings b
            WHERE b.id = booking_id AND b.station_id = station_reviews.station_id
              AND b.user_id = public.current_app_user_id()
              AND upper(b.status::text) = 'COMPLETED'
        )
    );

CREATE OR REPLACE VIEW public.station_rating_stats AS
SELECT
    s.id AS station_id,
    COALESCE(ROUND(AVG(sr.rating)::numeric, 2), 0)::numeric(3, 2) AS avg_rating,
    COUNT(sr.id)::integer AS review_count
FROM public.stations s
LEFT JOIN public.station_reviews sr ON sr.station_id = s.id AND NOT sr.hidden
GROUP BY s.id;

NOTIFY pgrst, 'reload schema';
COMMIT;
