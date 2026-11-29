BEGIN;
-- Follow-up for private legacy profile tables. No profile read grants are added.
CREATE OR REPLACE FUNCTION public.current_app_user_id() RETURNS integer
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT id FROM public.users WHERE supabase_uid=auth.uid() LIMIT 1
$$;
DROP POLICY IF EXISTS booking_portal_read ON public.bookings;
CREATE POLICY booking_portal_read ON public.bookings AS RESTRICTIVE FOR SELECT TO authenticated USING(
 (public.account_portal()='driver' AND user_id=public.current_app_user_id()) OR public.partner_owns_station(station_id,'host') OR public.partner_owns_station(station_id,'station') OR public.account_portal()='admin');
DROP POLICY IF EXISTS booking_portal_create ON public.bookings;
CREATE POLICY booking_portal_create ON public.bookings AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK(public.account_portal()='driver');
DROP POLICY IF EXISTS booking_portal_update ON public.bookings;
CREATE POLICY booking_portal_update ON public.bookings AS RESTRICTIVE FOR UPDATE TO authenticated USING(
 (public.account_portal()='driver' AND user_id=public.current_app_user_id()) OR public.partner_owns_station(station_id,'host') OR public.partner_owns_station(station_id,'station')) WITH CHECK(
 (public.account_portal()='driver' AND user_id=public.current_app_user_id()) OR public.partner_owns_station(station_id,'host') OR public.partner_owns_station(station_id,'station'));

-- Sessions use the same authenticated identity boundary without reading private profiles.
DROP POLICY IF EXISTS testing_sessions_read ON public.charging_sessions;
CREATE POLICY testing_sessions_read ON public.charging_sessions FOR SELECT TO authenticated USING(
 (public.account_portal()='driver' AND user_id=public.current_app_user_id()) OR EXISTS(SELECT 1 FROM public.connectors c WHERE c.id=connector_id AND (public.partner_owns_station(c.station_id,'host') OR public.partner_owns_station(c.station_id,'station'))));

NOTIFY pgrst, 'reload schema';
COMMIT;
