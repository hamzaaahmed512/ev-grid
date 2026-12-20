-- Remove the retired MS Grid Station listing from the live catalog.
-- This is intentionally idempotent: a second run makes no changes.
BEGIN;

DO $$
DECLARE
  station_ids integer[];
BEGIN
  SELECT coalesce(array_agg(id), '{}'::integer[])
    INTO station_ids
    FROM public.stations
   WHERE lower(trim(name)) IN ('ms grid station', 'ms grid');

  IF cardinality(station_ids) = 0 THEN
    RETURN;
  END IF;

  -- Bookings are removed with the station's dependent catalog records. This
  -- explicit delete also supports databases where the booking FK was created
  -- without ON DELETE CASCADE.
  DELETE FROM public.bookings WHERE station_id = ANY(station_ids);
  DELETE FROM public.stations WHERE id = ANY(station_ids);
END $$;

COMMIT;
