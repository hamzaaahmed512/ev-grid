-- =============================================================================
-- Remove the EV marketplace and EV services features.
--
-- WARNING: this PERMANENTLY DELETES every marketplace listing, seller profile,
-- favourite and inquiry, every service provider profile, verification record,
-- service listing, appointment, service review and service notification, and
-- the files in the 'marketplace-listings' and 'service-provider-verification'
-- storage buckets. It cannot be undone. Take a backup first if you want to
-- keep any of it.
--
-- Charging is not touched: stations, bookings, reviews, partner earnings and
-- the booking commission ledger (marketplace_ledger, marketplace_configuration,
-- marketplace_audit, marketplace_payout_accounts) all stay.
--
-- Safe to run more than once.
-- =============================================================================
BEGIN;

-- 1. Storage policies that guard the two buckets.
DROP POLICY IF EXISTS marketplace_listing_objects_read ON storage.objects;
DROP POLICY IF EXISTS marketplace_listing_objects_owner_insert ON storage.objects;
DROP POLICY IF EXISTS marketplace_listing_objects_owner_update ON storage.objects;
DROP POLICY IF EXISTS marketplace_listing_objects_owner_delete ON storage.objects;
DROP POLICY IF EXISTS marketplace_listing_insert_boundary ON storage.objects;
DROP POLICY IF EXISTS marketplace_listing_update_boundary ON storage.objects;
DROP POLICY IF EXISTS marketplace_listing_delete_boundary ON storage.objects;
DROP POLICY IF EXISTS service_verification_read_boundary ON storage.objects;
DROP POLICY IF EXISTS service_verification_insert_boundary ON storage.objects;
DROP POLICY IF EXISTS service_verification_update_boundary ON storage.objects;
DROP POLICY IF EXISTS service_verification_delete_boundary ON storage.objects;
DROP POLICY IF EXISTS service_verification_owner_read ON storage.objects;
DROP POLICY IF EXISTS service_verification_owner_insert ON storage.objects;
DROP POLICY IF EXISTS service_verification_owner_delete ON storage.objects;

-- 2. Services tables (children first). CASCADE also removes their policies,
--    triggers, indexes and foreign keys.
DROP TABLE IF EXISTS public.service_notifications CASCADE;
DROP TABLE IF EXISTS public.service_reviews CASCADE;
DROP TABLE IF EXISTS public.service_appointments CASCADE;
DROP TABLE IF EXISTS public.service_provider_time_off CASCADE;
DROP TABLE IF EXISTS public.service_provider_availability_rules CASCADE;
DROP TABLE IF EXISTS public.service_listings CASCADE;
DROP TABLE IF EXISTS public.service_provider_verifications CASCADE;
DROP TABLE IF EXISTS public.service_provider_areas CASCADE;
DROP TABLE IF EXISTS public.service_provider_specializations CASCADE;
DROP TABLE IF EXISTS public.service_provider_profiles CASCADE;
DROP TABLE IF EXISTS public.service_categories CASCADE;

-- 3. Marketplace tables (children first).
DROP TABLE IF EXISTS public.marketplace_inquiries CASCADE;
DROP TABLE IF EXISTS public.marketplace_favorites CASCADE;
DROP TABLE IF EXISTS public.marketplace_listing_images CASCADE;
DROP TABLE IF EXISTS public.marketplace_part_specs CASCADE;
DROP TABLE IF EXISTS public.marketplace_vehicle_specs CASCADE;
DROP TABLE IF EXISTS public.marketplace_listings CASCADE;
DROP TABLE IF EXISTS public.marketplace_categories CASCADE;
DROP TABLE IF EXISTS public.marketplace_profiles CASCADE;

-- 4. Helper functions only these features used.
DROP FUNCTION IF EXISTS public.can_read_service_verification_object(text);
DROP FUNCTION IF EXISTS public.sync_service_provider_verification_status();
DROP FUNCTION IF EXISTS public.touch_marketplace_updated_at();

-- 5. Notification links: point old service notifications at the inbox and stop
--    allowing /services links.
DO $$
BEGIN
  IF to_regclass('public.platform_notifications') IS NOT NULL THEN
    ALTER TABLE public.platform_notifications DROP CONSTRAINT IF EXISTS platform_notifications_href_check;
    UPDATE public.platform_notifications SET href = '/notifications' WHERE href LIKE '/services/%';
    ALTER TABLE public.platform_notifications ADD CONSTRAINT platform_notifications_href_check CHECK (href IN (
      '/application-status', '/dashboard/bookings', '/notifications',
      '/dashboard/host/reviews', '/dashboard/station/reviews',
      '/dashboard/host/earnings', '/dashboard/station/earnings',
      '/dashboard/host/bookings', '/dashboard/station/bookings'
    ));
  END IF;
END $$;

-- 6. Storage buckets and their files. Newer Supabase projects block deleting
--    storage rows from SQL; if so, this only prints a notice and you delete the
--    two buckets in Dashboard -> Storage instead.
DO $$
BEGIN
  DELETE FROM storage.objects WHERE bucket_id IN ('marketplace-listings', 'service-provider-verification');
  DELETE FROM storage.buckets WHERE id IN ('marketplace-listings', 'service-provider-verification');
EXCEPTION WHEN others THEN
  RAISE NOTICE 'Could not delete the storage buckets from SQL (%). Delete "marketplace-listings" and "service-provider-verification" in Dashboard -> Storage.', SQLERRM;
END $$;

COMMIT;
