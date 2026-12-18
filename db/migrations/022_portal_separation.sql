BEGIN;
-- One active portal per account. No identities, applications, bookings or stations are deleted.
CREATE OR REPLACE FUNCTION public.account_portal() RETURNS text
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT role FROM public.user_roles WHERE user_id=auth.uid() AND revoked_at IS NULL
 ORDER BY CASE role WHEN 'admin' THEN 0 WHEN 'station_operator' THEN 1 WHEN 'host' THEN 2 ELSE 3 END LIMIT 1
$$;
REVOKE ALL ON FUNCTION public.account_portal() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.account_portal() TO authenticated;

CREATE OR REPLACE FUNCTION public.enforce_account_portal() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF TG_OP='UPDATE' AND (NEW.user_id<>OLD.user_id OR NEW.role<>OLD.role) THEN RAISE EXCEPTION 'Role identity cannot change' USING ERRCODE='42501'; END IF;
 IF NEW.revoked_at IS NOT NULL THEN RETURN NEW; END IF;
 -- Serialize concurrent approvals and grants for this identity.
 PERFORM 1 FROM auth.users WHERE id=NEW.user_id FOR UPDATE;
 IF NEW.role='driver' AND (EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=NEW.user_id AND role<>'driver' AND revoked_at IS NULL) OR EXISTS(SELECT 1 FROM public.partner_applications WHERE user_id=NEW.user_id AND status='suspended')) THEN
  NEW.revoked_at:=now(); RETURN NEW;
 END IF;
 IF NEW.role<>'admin' AND EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=NEW.user_id AND role='admin' AND revoked_at IS NULL) THEN
  RAISE EXCEPTION 'Administrator accounts cannot be converted into another portal' USING ERRCODE='42501';
 END IF;
 UPDATE public.user_roles SET revoked_at=now() WHERE user_id=NEW.user_id AND role<>NEW.role AND revoked_at IS NULL;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.enforce_account_portal() FROM PUBLIC;
DROP TRIGGER IF EXISTS account_portal_exclusivity ON public.user_roles;
CREATE TRIGGER account_portal_exclusivity BEFORE INSERT OR UPDATE ON public.user_roles FOR EACH ROW EXECUTE FUNCTION public.enforce_account_portal();

WITH ranked AS (
 SELECT user_id,role,row_number() OVER(PARTITION BY user_id ORDER BY CASE role WHEN 'admin' THEN 0 WHEN 'station_operator' THEN 1 WHEN 'host' THEN 2 ELSE 3 END) position
 FROM public.user_roles WHERE revoked_at IS NULL
)
UPDATE public.user_roles r SET revoked_at=now() FROM ranked x WHERE r.user_id=x.user_id AND r.role=x.role AND x.position>1;

-- A suspended partner must not fall back to a legacy driver grant.
UPDATE public.user_roles r SET revoked_at=now() WHERE r.role='driver' AND r.revoked_at IS NULL AND EXISTS(SELECT 1 FROM public.partner_applications a WHERE a.user_id=r.user_id AND a.status='suspended');

CREATE OR REPLACE FUNCTION public.partner_has_role(partner_kind text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT public.account_portal()=CASE partner_kind WHEN 'host' THEN 'host' WHEN 'station' THEN 'station_operator' ELSE NULL END
$$;
REVOKE ALL ON FUNCTION public.partner_has_role(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.partner_has_role(text) TO authenticated;

CREATE OR REPLACE FUNCTION public.current_app_user_id() RETURNS integer
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT id FROM public.users WHERE supabase_uid=auth.uid() LIMIT 1
$$;

-- Restrictive policies intersect existing ownership policies, including broad legacy policies.
ALTER TABLE public.vehicles ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS vehicle_portal_boundary ON public.vehicles;
CREATE POLICY vehicle_portal_boundary ON public.vehicles AS RESTRICTIVE FOR ALL TO authenticated USING(public.account_portal()='driver') WITH CHECK(public.account_portal()='driver');
DROP POLICY IF EXISTS booking_portal_read ON public.bookings;
CREATE POLICY booking_portal_read ON public.bookings AS RESTRICTIVE FOR SELECT TO authenticated USING(
 (public.account_portal()='driver' AND user_id=public.current_app_user_id()) OR public.partner_owns_station(station_id,'host') OR public.partner_owns_station(station_id,'station') OR public.account_portal()='admin');
DROP POLICY IF EXISTS booking_portal_create ON public.bookings;
CREATE POLICY booking_portal_create ON public.bookings AS RESTRICTIVE FOR INSERT TO authenticated WITH CHECK(public.account_portal()='driver');
DROP POLICY IF EXISTS booking_portal_update ON public.bookings;
CREATE POLICY booking_portal_update ON public.bookings AS RESTRICTIVE FOR UPDATE TO authenticated USING(
 (public.account_portal()='driver' AND user_id=public.current_app_user_id()) OR public.partner_owns_station(station_id,'host') OR public.partner_owns_station(station_id,'station')) WITH CHECK(
 (public.account_portal()='driver' AND user_id=public.current_app_user_id()) OR public.partner_owns_station(station_id,'host') OR public.partner_owns_station(station_id,'station'));

-- Also guard privileged RPC paths: SECURITY DEFINER functions intentionally bypass RLS.
CREATE OR REPLACE FUNCTION public.guard_driver_portal_activity() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF auth.role()='authenticated' AND public.account_portal() IS DISTINCT FROM 'driver' THEN RAISE EXCEPTION 'This action requires a driver account' USING ERRCODE='42501'; END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_driver_portal_activity() FROM PUBLIC;
DROP TRIGGER IF EXISTS booking_driver_portal ON public.bookings;
CREATE TRIGGER booking_driver_portal BEFORE INSERT ON public.bookings FOR EACH ROW EXECUTE FUNCTION public.guard_driver_portal_activity();
DROP TRIGGER IF EXISTS review_driver_portal ON public.station_reviews;
CREATE TRIGGER review_driver_portal BEFORE INSERT ON public.station_reviews FOR EACH ROW EXECUTE FUNCTION public.guard_driver_portal_activity();
DROP TRIGGER IF EXISTS vehicle_driver_portal ON public.vehicles;
CREATE TRIGGER vehicle_driver_portal BEFORE INSERT OR UPDATE OR DELETE ON public.vehicles FOR EACH ROW EXECUTE FUNCTION public.guard_driver_portal_activity();

-- Sessions use the same authenticated identity boundary without reading private profiles.
DROP POLICY IF EXISTS testing_sessions_read ON public.charging_sessions;
CREATE POLICY testing_sessions_read ON public.charging_sessions FOR SELECT TO authenticated USING(
 (public.account_portal()='driver' AND user_id=public.current_app_user_id()) OR EXISTS(SELECT 1 FROM public.connectors c WHERE c.id=connector_id AND (public.partner_owns_station(c.station_id,'host') OR public.partner_owns_station(c.station_id,'station'))));

NOTIFY pgrst, 'reload schema';
COMMIT;
