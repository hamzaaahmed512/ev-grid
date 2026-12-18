BEGIN;
DO $$ BEGIN
 IF to_regclass('public.partner_workspace_resources') IS NULL THEN RAISE EXCEPTION 'Apply Phase 1–4 and the existing catalog schema first'; END IF;
END $$;
-- Private proposals are linked to existing catalog IDs, never copied into another booking system.
ALTER TABLE public.stations ADD COLUMN IF NOT EXISTS partner_location_id uuid UNIQUE REFERENCES public.partner_workspace_resources(id);
ALTER TABLE public.connectors ADD COLUMN IF NOT EXISTS partner_charger_id uuid REFERENCES public.partner_workspace_resources(id),
 ADD COLUMN IF NOT EXISTS partner_port integer, ADD COLUMN IF NOT EXISTS power_kw numeric(8,2),
 ADD COLUMN IF NOT EXISTS max_power_kw numeric(8,2), ADD COLUMN IF NOT EXISTS charging_type text;
CREATE UNIQUE INDEX IF NOT EXISTS catalog_partner_port ON public.connectors(partner_charger_id,partner_port) WHERE partner_charger_id IS NOT NULL;
CREATE TABLE IF NOT EXISTS public.partner_publications (
 resource_id uuid PRIMARY KEY REFERENCES public.partner_workspace_resources(id), station_id integer NOT NULL UNIQUE REFERENCES public.stations(id),
 published boolean NOT NULL DEFAULT false, version integer NOT NULL DEFAULT 1, updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.partner_publications ADD COLUMN IF NOT EXISTS published_data jsonb NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.connectors ADD COLUMN IF NOT EXISTS partner_data_hash text;
CREATE TABLE IF NOT EXISTS public.catalog_write_context(transaction_id bigint PRIMARY KEY);
REVOKE ALL ON public.catalog_write_context FROM PUBLIC,anon,authenticated;
ALTER TABLE public.catalog_write_context ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.partner_publications ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.partner_publications FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.partner_publications TO authenticated;
DROP POLICY IF EXISTS own_publications ON public.partner_publications;
CREATE POLICY own_publications ON public.partner_publications FOR SELECT TO authenticated USING(EXISTS(
 SELECT 1 FROM public.partner_workspace_resources r WHERE r.id=resource_id AND r.owner_id=auth.uid()));

CREATE OR REPLACE FUNCTION public.catalog_resource_ready(resource uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public.partner_workspace_resources r JOIN public.partner_applications a ON a.id=r.application_id
 JOIN public.partner_asset_reviews v ON v.id=r.review_id JOIN public.user_roles g ON g.user_id=r.owner_id
 AND g.role=CASE r.partner_kind WHEN 'host' THEN 'host' ELSE 'station_operator' END AND g.revoked_at IS NULL
 WHERE r.id=resource AND a.status='approved' AND r.enabled AND v.status='approved' AND v.safety_verified)
$$;
REVOKE ALL ON FUNCTION public.catalog_resource_ready(uuid) FROM PUBLIC;
CREATE OR REPLACE FUNCTION public.catalog_station_visible(station integer) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public.stations s WHERE s.id=station AND s.is_active AND
 (s.partner_location_id IS NULL OR (public.catalog_resource_ready(s.partner_location_id) AND EXISTS(
 SELECT 1 FROM public.partner_publications p JOIN public.partner_workspace_resources r ON r.id=p.resource_id WHERE p.resource_id=s.partner_location_id AND p.station_id=s.id AND p.published AND p.published_data=r.data) AND EXISTS(
 SELECT 1 FROM public.connectors c JOIN public.partner_workspace_resources cr ON cr.id=c.partner_charger_id WHERE c.station_id=s.id AND c.is_active AND public.catalog_resource_ready(c.partner_charger_id) AND c.partner_data_hash=encode(sha256(convert_to(cr.data::text,'UTF8')),'hex')))))
$$;
CREATE OR REPLACE FUNCTION public.catalog_connector_visible(connector integer) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public.connectors c JOIN public.stations s ON s.id=c.station_id
 WHERE c.id=connector AND c.is_active AND public.catalog_station_visible(s.id) AND (s.partner_location_id IS NULL OR
 (public.catalog_resource_ready(c.partner_charger_id) AND EXISTS(SELECT 1 FROM public.partner_workspace_resources r WHERE r.id=c.partner_charger_id AND r.parent_id=s.partner_location_id AND c.partner_data_hash=encode(sha256(convert_to(r.data::text,'UTF8')),'hex'))
 AND c.partner_port BETWEEN 1 AND (SELECT (r.data->>'ports')::integer FROM public.partner_workspace_resources r WHERE r.id=c.partner_charger_id))))
$$;
REVOKE ALL ON FUNCTION public.catalog_station_visible(integer),public.catalog_connector_visible(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.catalog_station_visible(integer),public.catalog_connector_visible(integer) TO anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION public.catalog_is_owner(station integer) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public.stations s JOIN public.users u ON u.id=s.owner_id WHERE s.id=station AND u.supabase_uid=auth.uid())
$$;
REVOKE ALL ON FUNCTION public.catalog_is_owner(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.catalog_is_owner(integer) TO anon,authenticated;
CREATE OR REPLACE FUNCTION public.catalog_is_customer(station integer) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public.bookings b JOIN public.users u ON u.id=b.user_id WHERE b.station_id=station AND u.supabase_uid=auth.uid())
$$;
REVOKE ALL ON FUNCTION public.catalog_is_customer(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.catalog_is_customer(integer) TO anon,authenticated;
-- Existing permissive owner/public policies cannot bypass these restrictive read gates.
ALTER TABLE public.stations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.connectors ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS platform_station_read_gate ON public.stations;
CREATE POLICY platform_station_read_gate ON public.stations AS RESTRICTIVE FOR SELECT TO anon,authenticated USING(partner_location_id IS NULL OR public.catalog_station_visible(id) OR public.catalog_is_owner(id) OR public.catalog_is_customer(id));
DROP POLICY IF EXISTS platform_connector_read_gate ON public.connectors;
CREATE POLICY platform_connector_read_gate ON public.connectors AS RESTRICTIVE FOR SELECT TO anon,authenticated USING(partner_charger_id IS NULL OR public.catalog_connector_visible(id) OR public.catalog_is_owner(station_id) OR public.catalog_is_customer(station_id));

CREATE OR REPLACE FUNCTION public.guard_catalog_write() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NOT EXISTS(SELECT 1 FROM public.catalog_write_context WHERE transaction_id=txid_current()) AND
 ((TG_TABLE_NAME='stations' AND (to_jsonb(NEW)->>'partner_location_id' IS NOT NULL OR to_jsonb(OLD)->>'partner_location_id' IS NOT NULL)) OR
 (TG_TABLE_NAME='connectors' AND (to_jsonb(NEW)->>'partner_charger_id' IS NOT NULL OR to_jsonb(OLD)->>'partner_charger_id' IS NOT NULL))) THEN
 -- Hardware may update telemetry/status only; proposed equipment and prices still require review.
 IF TG_TABLE_NAME='connectors' AND TG_OP='UPDATE' AND
 (to_jsonb(NEW)-ARRAY['status','last_seen','current_power_kw','updated_at'])=(to_jsonb(OLD)-ARRAY['status','last_seen','current_power_kw','updated_at']) THEN RETURN NEW; END IF;
 RAISE EXCEPTION 'Manage integrated listings through the verified partner workspace' USING ERRCODE='42501';
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF; RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_catalog_write() FROM PUBLIC;
DROP TRIGGER IF EXISTS catalog_station_write ON public.stations;
CREATE TRIGGER catalog_station_write BEFORE INSERT OR UPDATE OR DELETE ON public.stations FOR EACH ROW EXECUTE FUNCTION public.guard_catalog_write();
DROP TRIGGER IF EXISTS catalog_connector_write ON public.connectors;
CREATE TRIGGER catalog_connector_write BEFORE INSERT OR UPDATE OR DELETE ON public.connectors FOR EACH ROW EXECUTE FUNCTION public.guard_catalog_write();

CREATE OR REPLACE FUNCTION public.publish_partner_location(location uuid,expected_version integer,wants_public boolean,existing_station integer DEFAULT NULL) RETURNS integer
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE r public.partner_workspace_resources; p public.partner_publications; s public.stations; c public.partner_workspace_resources; legacy integer; sid integer; n integer; connector_type text;
BEGIN
 SELECT * INTO r FROM public.partner_workspace_resources WHERE id=location FOR UPDATE;
 IF r.id IS NULL OR r.resource_type<>'location' OR r.owner_id IS DISTINCT FROM auth.uid() OR NOT public.partner_has_role(r.partner_kind) THEN RAISE EXCEPTION 'Location access denied' USING ERRCODE='42501'; END IF;
 IF r.version IS DISTINCT FROM expected_version THEN RAISE EXCEPTION 'Location changed; reload' USING ERRCODE='40001'; END IF;
 SELECT * INTO p FROM public.partner_publications WHERE resource_id=r.id FOR UPDATE;
 IF wants_public IS NULL THEN RAISE EXCEPTION 'Choose publication state' USING ERRCODE='22023'; END IF;
 IF NOT wants_public THEN UPDATE public.partner_publications SET published=false,version=version+1,updated_at=now() WHERE resource_id=r.id; RETURN p.station_id; END IF;
 PERFORM 1 FROM public.partner_applications WHERE id=r.application_id FOR UPDATE;
 IF NOT public.catalog_resource_ready(r.id) THEN RAISE EXCEPTION 'Approved partner, location and safety evidence required' USING ERRCODE='42501'; END IF;
 PERFORM public.validate_partner_resource('location',r.data);
 PERFORM 1 FROM public.partner_workspace_resources WHERE parent_id=r.id ORDER BY id FOR UPDATE;
 IF NOT EXISTS(SELECT 1 FROM public.partner_workspace_resources u WHERE u.parent_id=r.id AND public.catalog_resource_ready(u.id)) THEN RAISE EXCEPTION 'Verify and enable at least one charger first' USING ERRCODE='22023'; END IF;
 SELECT id INTO legacy FROM public.users WHERE supabase_uid=auth.uid();
 IF legacy IS NULL THEN RAISE EXCEPTION 'Account identity bridge required' USING ERRCODE='42501'; END IF;
 sid:=p.station_id;
 IF sid IS NOT NULL AND existing_station IS NOT NULL AND sid<>existing_station THEN RAISE EXCEPTION 'An existing publication cannot be rebound' USING ERRCODE='22023'; END IF;
 INSERT INTO public.catalog_write_context VALUES(txid_current());
 IF sid IS NULL AND existing_station IS NOT NULL THEN
  SELECT * INTO s FROM public.stations WHERE id=existing_station FOR UPDATE;
  IF s.id IS NULL OR s.owner_id IS DISTINCT FROM legacy OR s.type IS DISTINCT FROM (CASE r.partner_kind WHEN 'host' THEN 'P2P' ELSE 'B2P' END) OR s.partner_location_id IS NOT NULL THEN RAISE EXCEPTION 'Choose an unlinked station you own' USING ERRCODE='42501'; END IF;
  IF EXISTS(SELECT 1 FROM public.bookings WHERE station_id=s.id AND end_time>now() AND upper(status) IN ('CONFIRMED','REQUESTED','ACTIVE','IN_PROGRESS')) THEN RAISE EXCEPTION 'Honor existing reservations before catalog reconciliation' USING ERRCODE='23514'; END IF;
  sid:=s.id; UPDATE public.connectors SET is_active=false WHERE station_id=sid;
 END IF;
 IF sid IS NULL THEN
  INSERT INTO public.stations(owner_id,name,type,city,address,latitude,longitude,status,is_active,partner_location_id)
  VALUES(legacy,r.data->>'name',CASE r.partner_kind WHEN 'host' THEN 'P2P' ELSE 'B2P' END,r.data->>'city',
   CASE r.partner_kind WHEN 'host' THEN 'Approximate location · '||(r.data->>'city') ELSE r.data->>'address' END,
   CASE r.partner_kind WHEN 'host' THEN round((r.data->>'latitude')::numeric,2) ELSE (r.data->>'latitude')::numeric END,
   CASE r.partner_kind WHEN 'host' THEN round((r.data->>'longitude')::numeric,2) ELSE (r.data->>'longitude')::numeric END,'AVAILABLE',true,r.id) RETURNING id INTO sid;
 ELSE
  PERFORM 1 FROM public.stations WHERE id=sid FOR UPDATE;
  UPDATE public.stations SET name=r.data->>'name',city=r.data->>'city',partner_location_id=r.id,
   address=CASE r.partner_kind WHEN 'host' THEN 'Approximate location · '||(r.data->>'city') ELSE r.data->>'address' END,
   latitude=CASE r.partner_kind WHEN 'host' THEN round((r.data->>'latitude')::numeric,2) ELSE (r.data->>'latitude')::numeric END,
   longitude=CASE r.partner_kind WHEN 'host' THEN round((r.data->>'longitude')::numeric,2) ELSE (r.data->>'longitude')::numeric END WHERE id=sid;
 END IF;
 FOR c IN SELECT * FROM public.partner_workspace_resources WHERE parent_id=r.id AND public.catalog_resource_ready(id) ORDER BY id LOOP
  PERFORM public.validate_partner_resource('charger',c.data);
  -- One bookable row per physical port. Multiple connector choices require an explicit port layout.
  IF jsonb_array_length(c.data->'connectors')<>1 THEN RAISE EXCEPTION 'Select one connector type per charging unit before publishing; model alternate port types as separate units' USING ERRCODE='22023'; END IF;
  connector_type:=c.data->'connectors'->>0;
  FOR n IN 1..(c.data->>'ports')::integer LOOP
   INSERT INTO public.connectors(station_id,connector_type,power_kw,max_power_kw,price_per_kwh,status,is_active,charging_type,partner_charger_id,partner_port,partner_data_hash)
   VALUES(sid,connector_type,(c.data->>'power')::numeric,(c.data->>'power')::numeric,(c.data->>'price')::numeric,'AVAILABLE',true,c.data->>'chargingType',c.id,n,encode(sha256(convert_to(c.data::text,'UTF8')),'hex'))
   ON CONFLICT(partner_charger_id,partner_port) WHERE partner_charger_id IS NOT NULL DO UPDATE SET connector_type=EXCLUDED.connector_type,power_kw=EXCLUDED.power_kw,max_power_kw=EXCLUDED.max_power_kw,price_per_kwh=EXCLUDED.price_per_kwh,charging_type=EXCLUDED.charging_type,partner_data_hash=EXCLUDED.partner_data_hash,is_active=true;
  END LOOP;
 END LOOP;
 INSERT INTO public.partner_publications(resource_id,station_id,published,published_data) VALUES(r.id,sid,true,r.data)
 ON CONFLICT(resource_id) DO UPDATE SET published=true,published_data=EXCLUDED.published_data,version=partner_publications.version+1,updated_at=now();
 INSERT INTO public.partner_review_audit(application_id,actor_id,action,target_id,message) VALUES(r.application_id,auth.uid(),'listing_published',r.review_id,'Partner published approved catalog projection');
 DELETE FROM public.catalog_write_context WHERE transaction_id=txid_current(); RETURN sid;
END $$;
REVOKE ALL ON FUNCTION public.publish_partner_location(uuid,integer,boolean,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.publish_partner_location(uuid,integer,boolean,integer) TO authenticated;

-- Additional reservation gate covers privileged backend writers as well as PostgREST clients.
CREATE OR REPLACE FUNCTION public.guard_catalog_reservation() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE r public.partner_workspace_resources; c public.partner_workspace_resources; cal public.partner_calendars;
BEGIN
 IF upper(NEW.status) NOT IN ('CONFIRMED','REQUESTED','ACTIVE','IN_PROGRESS') THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' AND NEW.start_time=OLD.start_time AND NEW.end_time=OLD.end_time AND NEW.connector_id=OLD.connector_id AND NEW.status=OLD.status THEN RETURN NEW; END IF;
 PERFORM 1 FROM public.stations WHERE id=NEW.station_id FOR UPDATE;
 SELECT w.* INTO r FROM public.stations s JOIN public.partner_workspace_resources w ON w.id=s.partner_location_id WHERE s.id=NEW.station_id;
 IF r.id IS NULL THEN RETURN NEW; END IF;
 IF NOT public.catalog_connector_visible(NEW.connector_id) THEN RAISE EXCEPTION 'Listing is not currently bookable' USING ERRCODE='23514'; END IF;
 SELECT w.* INTO c FROM public.connectors x JOIN public.partner_workspace_resources w ON w.id=x.partner_charger_id WHERE x.id=NEW.connector_id;
 IF r.manual_status<>'available' OR c.manual_status<>'available' THEN RAISE EXCEPTION 'Partner reports unavailable' USING ERRCODE='23514'; END IF;
 SELECT * INTO cal FROM public.partner_calendars WHERE resource_id=r.id;
 IF cal.id IS NOT NULL AND NOT public.partner_slot_open(cal.week,cal.blocks,NEW.start_time,NEW.end_time) THEN RAISE EXCEPTION 'Outside resource schedule' USING ERRCODE='23514'; END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_catalog_reservation() FROM PUBLIC;
DROP TRIGGER IF EXISTS catalog_reservation_guard ON public.bookings;
CREATE TRIGGER catalog_reservation_guard BEFORE INSERT OR UPDATE ON public.bookings FOR EACH ROW EXECUTE FUNCTION public.guard_catalog_reservation();
CREATE OR REPLACE FUNCTION public.guard_client_booking_lifecycle() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE customer uuid; owns boolean;
BEGIN
 IF auth.role() IS DISTINCT FROM 'authenticated' THEN RETURN NEW; END IF;
 SELECT supabase_uid INTO customer FROM public.users WHERE id=NEW.user_id;
 IF TG_OP='INSERT' THEN
  IF customer IS DISTINCT FROM auth.uid() OR customer IS NULL OR upper(NEW.status) NOT IN ('CONFIRMED','REQUESTED') OR NEW.start_time<=now() OR NEW.end_time>NEW.start_time+interval '24 hours' OR NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=auth.uid() AND role='driver' AND revoked_at IS NULL) THEN RAISE EXCEPTION 'Invalid driver reservation' USING ERRCODE='42501'; END IF;
  IF to_jsonb(NEW)?'vehicle_id' THEN
   PERFORM 1 FROM public.vehicles WHERE id=(to_jsonb(NEW)->>'vehicle_id')::integer AND user_id=NEW.user_id;
   IF NOT FOUND THEN RAISE EXCEPTION 'Choose your own vehicle' USING ERRCODE='42501'; END IF;
  END IF;
 ELSE
  IF (to_jsonb(NEW)-ARRAY['status','updated_at']) IS DISTINCT FROM (to_jsonb(OLD)-ARRAY['status','updated_at']) THEN RAISE EXCEPTION 'Reservation details are immutable; cancel and reserve again' USING ERRCODE='42501'; END IF;
  IF NEW.status=OLD.status THEN RETURN NEW; END IF;
  owns:=public.partner_owns_station(NEW.station_id,'host') OR public.partner_owns_station(NEW.station_id,'station');
  IF NEW.start_time>now() AND upper(OLD.status) IN ('CONFIRMED','REQUESTED') AND upper(NEW.status)='CANCELLED' AND (customer=auth.uid() OR owns) THEN RETURN NEW; END IF;
  IF owns AND upper(OLD.status)='REQUESTED' AND upper(NEW.status)='CONFIRMED' AND NEW.start_time>now() THEN RETURN NEW; END IF;
  RAISE EXCEPTION 'Only trusted session processing can complete a reservation' USING ERRCODE='42501';
 END IF; RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_client_booking_lifecycle() FROM PUBLIC;
DROP TRIGGER IF EXISTS client_booking_lifecycle_guard ON public.bookings;
CREATE TRIGGER client_booking_lifecycle_guard BEFORE INSERT OR UPDATE ON public.bookings FOR EACH ROW EXECUTE FUNCTION public.guard_client_booking_lifecycle();
CREATE TABLE IF NOT EXISTS public.reservation_location_snapshots(booking_id integer PRIMARY KEY REFERENCES public.bookings(id),details jsonb NOT NULL,created_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE public.reservation_location_snapshots ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.reservation_location_snapshots FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.capture_reservation_location() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 INSERT INTO public.reservation_location_snapshots(booking_id,details) SELECT NEW.id,jsonb_build_object('address',r.data->>'address','latitude',r.data->>'latitude','longitude',r.data->>'longitude','accessInstructions',r.data->>'accessInstructions','parkingInstructions',r.data->>'parkingInstructions') FROM public.stations s JOIN public.partner_workspace_resources r ON r.id=s.partner_location_id WHERE s.id=NEW.station_id ON CONFLICT(booking_id) DO NOTHING;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.capture_reservation_location() FROM PUBLIC;
DROP TRIGGER IF EXISTS reservation_private_snapshot ON public.bookings;
CREATE TRIGGER reservation_private_snapshot AFTER INSERT ON public.bookings FOR EACH ROW EXECUTE FUNCTION public.capture_reservation_location();

CREATE TABLE IF NOT EXISTS public.platform_notifications (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,user_id uuid NOT NULL REFERENCES auth.users(id),event_key text NOT NULL,
 message text NOT NULL CHECK(length(message)<=1000),href text NOT NULL CHECK(href IN ('/application-status','/dashboard/bookings','/notifications','/dashboard/host/reviews','/dashboard/station/reviews','/dashboard/host/earnings','/dashboard/station/earnings')),
 read_at timestamptz,created_at timestamptz NOT NULL DEFAULT now(),UNIQUE(user_id,event_key)
);
CREATE INDEX IF NOT EXISTS notification_inbox ON public.platform_notifications(user_id,created_at DESC);
CREATE TABLE IF NOT EXISTS public.notification_email_outbox (
 notification_id bigint PRIMARY KEY REFERENCES public.platform_notifications(id),status text NOT NULL DEFAULT 'unconfigured' CHECK(status IN ('unconfigured','queued','provider_accepted','delivered','failed')),
 provider_reference text,updated_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.platform_notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notification_email_outbox ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.platform_notifications,public.notification_email_outbox FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.platform_notifications TO authenticated;
GRANT SELECT ON public.platform_notifications TO service_role;
GRANT ALL ON public.notification_email_outbox TO service_role;
DROP POLICY IF EXISTS own_notifications ON public.platform_notifications;
CREATE POLICY own_notifications ON public.platform_notifications FOR SELECT TO authenticated USING(user_id=auth.uid());
CREATE OR REPLACE FUNCTION public.enqueue_platform_notification(recipient uuid,event_key text,message text,href text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE nid bigint;
BEGIN
 IF recipient IS NULL THEN RETURN; END IF;
 INSERT INTO public.platform_notifications(user_id,event_key,message,href) VALUES(recipient,event_key,left(message,1000),href) ON CONFLICT ON CONSTRAINT platform_notifications_user_id_event_key_key DO NOTHING RETURNING id INTO nid;
 IF nid IS NOT NULL THEN INSERT INTO public.notification_email_outbox(notification_id) VALUES(nid); END IF;
END $$;
REVOKE ALL ON FUNCTION public.enqueue_platform_notification(uuid,text,text,text) FROM PUBLIC;
CREATE OR REPLACE FUNCTION public.read_platform_notifications(requested_page integer DEFAULT 1) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in required' USING ERRCODE='42501'; END IF;
 IF requested_page NOT BETWEEN 1 AND 100000 THEN RAISE EXCEPTION 'Invalid page' USING ERRCODE='22023'; END IF;
 RETURN jsonb_build_object('unread',(SELECT count(*) FROM public.platform_notifications WHERE user_id=auth.uid() AND read_at IS NULL),
 'total',(SELECT count(*) FROM public.platform_notifications WHERE user_id=auth.uid()),'items',coalesce((SELECT jsonb_agg(to_jsonb(n)-'user_id'-'event_key' ORDER BY n.created_at DESC,n.id DESC) FROM
 (SELECT * FROM public.platform_notifications WHERE user_id=auth.uid() ORDER BY created_at DESC,id DESC LIMIT 20 OFFSET (requested_page-1)*20) n),'[]'::jsonb));
END $$;
CREATE OR REPLACE FUNCTION public.mark_platform_notifications(notification bigint DEFAULT NULL) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF auth.uid() IS NULL THEN RAISE EXCEPTION 'Sign in required' USING ERRCODE='42501'; END IF;
 UPDATE public.platform_notifications SET read_at=coalesce(read_at,now()) WHERE user_id=auth.uid() AND (notification IS NULL OR id=notification);
END $$;
REVOKE ALL ON FUNCTION public.read_platform_notifications(integer),public.mark_platform_notifications(bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.read_platform_notifications(integer),public.mark_platform_notifications(bigint) TO authenticated;
CREATE OR REPLACE FUNCTION public.notify_platform_event() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE recipient uuid; partner uuid; label text;
BEGIN
 IF TG_TABLE_NAME='partner_application_events' THEN
  SELECT user_id INTO recipient FROM public.partner_applications WHERE id=NEW.application_id;
  PERFORM public.enqueue_platform_notification(recipient,'application:'||NEW.id,NEW.message,'/application-status');
 ELSIF TG_TABLE_NAME='partner_asset_reviews' THEN
  IF NEW.status IS DISTINCT FROM OLD.status THEN
   SELECT user_id INTO recipient FROM public.partner_applications WHERE id=NEW.application_id;
   PERFORM public.enqueue_platform_notification(recipient,'asset:'||NEW.id||':'||txid_current(),NEW.kind||' verification: '||NEW.status,'/application-status');
  END IF;
 ELSIF TG_TABLE_NAME='bookings' THEN
  IF TG_OP='INSERT' OR NEW.status IS DISTINCT FROM OLD.status THEN
   SELECT supabase_uid INTO recipient FROM public.users WHERE id=NEW.user_id;
   SELECT u.supabase_uid,s.name INTO partner,label FROM public.stations s JOIN public.users u ON u.id=s.owner_id WHERE s.id=NEW.station_id;
   PERFORM public.enqueue_platform_notification(recipient,'booking:'||NEW.id||':'||NEW.status,'Reservation #'||NEW.id||' at '||coalesce(label,'charging location')||': '||NEW.status,'/dashboard/bookings');
   PERFORM public.enqueue_platform_notification(partner,'booking:'||NEW.id||':'||NEW.status,'Reservation #'||NEW.id||': '||NEW.status,'/notifications');
  END IF;
 END IF; RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.notify_platform_event() FROM PUBLIC;
DROP TRIGGER IF EXISTS platform_application_notification ON public.partner_application_events;
CREATE TRIGGER platform_application_notification AFTER INSERT ON public.partner_application_events FOR EACH ROW EXECUTE FUNCTION public.notify_platform_event();
DROP TRIGGER IF EXISTS platform_asset_notification ON public.partner_asset_reviews;
CREATE TRIGGER platform_asset_notification AFTER UPDATE ON public.partner_asset_reviews FOR EACH ROW EXECUTE FUNCTION public.notify_platform_event();
DROP TRIGGER IF EXISTS platform_booking_notification ON public.bookings;
CREATE TRIGGER platform_booking_notification AFTER INSERT OR UPDATE ON public.bookings FOR EACH ROW EXECUTE FUNCTION public.notify_platform_event();
CREATE OR REPLACE FUNCTION public.enqueue_upcoming_reservations() RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE b record; n integer:=0;
BEGIN
 FOR b IN SELECT b.id,u.supabase_uid FROM public.bookings b JOIN public.users u ON u.id=b.user_id WHERE upper(b.status)='CONFIRMED' AND b.start_time>now() AND b.start_time<=now()+interval '24 hours' LOOP
  PERFORM public.enqueue_platform_notification(b.supabase_uid,'reminder:'||b.id,'Your charging reservation #'||b.id||' starts within 24 hours.','/dashboard/bookings'); n:=n+1;
 END LOOP; RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.enqueue_upcoming_reservations() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.enqueue_upcoming_reservations() TO service_role;

CREATE TABLE IF NOT EXISTS public.station_reviews (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,booking_id integer NOT NULL UNIQUE REFERENCES public.bookings(id),
 station_id integer NOT NULL REFERENCES public.stations(id),author_id uuid NOT NULL REFERENCES auth.users(id),
 rating integer NOT NULL CHECK(rating BETWEEN 1 AND 5),body text NOT NULL CHECK(length(body) BETWEEN 3 AND 2000),
 reply text CHECK(length(reply)<=2000),hidden boolean NOT NULL DEFAULT false,created_at timestamptz NOT NULL DEFAULT now(),updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS reviews_station ON public.station_reviews(station_id,created_at DESC);
CREATE TABLE IF NOT EXISTS public.station_review_reports(review_id bigint NOT NULL REFERENCES public.station_reviews(id),reporter_id uuid NOT NULL REFERENCES auth.users(id),reason text NOT NULL CHECK(length(reason) BETWEEN 3 AND 1000),created_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(review_id,reporter_id));
ALTER TABLE public.station_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.station_review_reports ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.station_reviews,public.station_review_reports FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.station_reviews,public.station_review_reports TO authenticated;
DROP POLICY IF EXISTS own_reviews ON public.station_reviews;
CREATE POLICY own_reviews ON public.station_reviews FOR SELECT TO authenticated USING(author_id=auth.uid() OR public.is_partner_admin() OR public.partner_owns_station(station_id,'host') OR public.partner_owns_station(station_id,'station'));
DROP POLICY IF EXISTS own_review_reports ON public.station_review_reports;
CREATE POLICY own_review_reports ON public.station_review_reports FOR SELECT TO authenticated USING(reporter_id=auth.uid() OR public.is_partner_admin());
CREATE OR REPLACE FUNCTION public.write_station_review(booking integer,stars integer,comment text) RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE b public.bookings; reviewer uuid; owner uuid; rid bigint;
BEGIN
 SELECT * INTO b FROM public.bookings WHERE id=booking FOR UPDATE;
 SELECT supabase_uid INTO reviewer FROM public.users WHERE id=b.user_id;
 SELECT u.supabase_uid INTO owner FROM public.stations s JOIN public.users u ON u.id=s.owner_id WHERE s.id=b.station_id;
 IF reviewer IS DISTINCT FROM auth.uid() OR reviewer IS NULL OR reviewer=owner OR upper(b.status)<>'COMPLETED' OR b.end_time>now() THEN RAISE EXCEPTION 'Only your completed reservations can be reviewed' USING ERRCODE='42501'; END IF;
 IF stars IS NULL OR stars NOT BETWEEN 1 AND 5 OR comment IS NULL OR length(btrim(comment)) NOT BETWEEN 3 AND 2000 THEN RAISE EXCEPTION 'Enter a rating and review' USING ERRCODE='22023'; END IF;
 INSERT INTO public.station_reviews(booking_id,station_id,author_id,rating,body) VALUES(b.id,b.station_id,reviewer,stars,btrim(comment)) RETURNING id INTO rid;
 PERFORM public.enqueue_platform_notification(owner,'review:'||rid,'A driver reviewed a completed reservation.','/notifications'); RETURN rid;
END $$;
CREATE OR REPLACE FUNCTION public.act_station_review(review bigint,decision text,comment text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE r public.station_reviews;
BEGIN
 SELECT * INTO r FROM public.station_reviews WHERE id=review FOR UPDATE;
 IF r.id IS NULL OR auth.uid() IS NULL OR comment IS NULL OR length(btrim(comment)) NOT BETWEEN 3 AND 2000 THEN RAISE EXCEPTION 'Invalid review action' USING ERRCODE='22023'; END IF;
 IF decision='reply' AND (public.partner_owns_station(r.station_id,'host') OR public.partner_owns_station(r.station_id,'station')) THEN
  UPDATE public.station_reviews SET reply=btrim(comment),updated_at=now() WHERE id=r.id;
  PERFORM public.enqueue_platform_notification(r.author_id,'reply:'||r.id,'The charging partner responded to your review.','/dashboard/bookings');
 ELSIF decision='report' AND length(comment)<=1000 THEN
  INSERT INTO public.station_review_reports VALUES(r.id,auth.uid(),btrim(comment),now()) ON CONFLICT(review_id,reporter_id) DO NOTHING;
 ELSIF decision IN ('hide','restore') AND public.is_partner_admin() THEN
  UPDATE public.station_reviews SET hidden=decision='hide',updated_at=now() WHERE id=r.id;
  INSERT INTO public.marketplace_audit(actor_id,action,detail) VALUES(auth.uid(),'review_'||decision,jsonb_build_object('review',r.id,'reason',btrim(comment)));
  INSERT INTO public.partner_review_audit(application_id,actor_id,action,message) SELECT w.application_id,auth.uid(),'review_'||decision,btrim(comment) FROM public.stations s JOIN public.partner_workspace_resources w ON w.id=s.partner_location_id WHERE s.id=r.station_id;
 ELSE RAISE EXCEPTION 'Review access denied' USING ERRCODE='42501'; END IF;
END $$;
CREATE OR REPLACE FUNCTION public.public_station_reviews(station integer,requested_page integer DEFAULT 1) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT coalesce(jsonb_agg(to_jsonb(r) ORDER BY r.created_at DESC,r.id DESC),'[]'::jsonb) FROM
 (SELECT id,rating,body,reply,created_at FROM public.station_reviews WHERE station_id=station AND NOT hidden AND public.catalog_station_visible(station) AND requested_page BETWEEN 1 AND 100000 ORDER BY created_at DESC,id DESC LIMIT 20 OFFSET (greatest(1,least(requested_page,100000))-1)*20) r
$$;
REVOKE ALL ON FUNCTION public.write_station_review(integer,integer,text),public.act_station_review(bigint,text,text),public.public_station_reviews(integer,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.write_station_review(integer,integer,text),public.act_station_review(bigint,text,text) TO authenticated;
GRANT EXECUTE ON FUNCTION public.public_station_reviews(integer,integer) TO anon,authenticated,service_role;

-- The only public projection. Never expose proposal data, private Storage paths, access codes or applicant identities.
CREATE OR REPLACE FUNCTION public.catalog_discovery(station_filter integer DEFAULT NULL,city_filter text DEFAULT NULL) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'city',s.city,'address',s.address,'latitude',s.latitude,'longitude',s.longitude,'status',s.status,'price_per_kwh',coalesce((SELECT min(c.price_per_kwh) FROM public.connectors c WHERE c.station_id=s.id AND public.catalog_connector_visible(c.id)),s.price_per_kwh),'type',s.type,'created_at',s.created_at,
 'verified_partner',s.partner_location_id IS NOT NULL,'approximate_location',s.type='P2P' AND s.partner_location_id IS NOT NULL,'status_source',CASE WHEN s.partner_location_id IS NULL THEN 'last_known' ELSE 'manual' END,
 'photo_id',CASE WHEN s.type='B2P' AND s.partner_location_id IS NOT NULL THEN (SELECT p.id FROM public.partner_resource_photos p WHERE p.resource_id=r.id ORDER BY p.created_at DESC,p.id DESC LIMIT 1) ELSE NULL END,
 'amenities',coalesce(r.data->'amenities','[]'::jsonb),'hours',coalesce((SELECT cal.week FROM public.partner_calendars cal WHERE cal.resource_id=r.id),(SELECT cal.week FROM public.partner_calendars cal WHERE cal.station_id=s.id),'[]'::jsonb),
 'rating',coalesce((SELECT round(avg(v.rating),2) FROM public.station_reviews v WHERE v.station_id=s.id AND NOT v.hidden),0),'review_count',(SELECT count(*) FROM public.station_reviews v WHERE v.station_id=s.id AND NOT v.hidden),
 'connectors',coalesce((SELECT jsonb_agg(jsonb_build_object('id',c.id,'connector_type',c.connector_type,'max_power_kw',coalesce(c.power_kw,c.max_power_kw),'price_per_kwh',c.price_per_kwh,'charging_type',c.charging_type,'status',CASE WHEN cr.manual_status IN ('offline','maintenance') OR r.manual_status IN ('offline','maintenance') THEN 'OFFLINE' ELSE c.status END)) FROM public.connectors c LEFT JOIN public.partner_workspace_resources cr ON cr.id=c.partner_charger_id WHERE c.station_id=s.id AND public.catalog_connector_visible(c.id)),'[]'::jsonb)) ORDER BY s.id),'[]'::jsonb)
 FROM public.stations s LEFT JOIN public.partner_workspace_resources r ON r.id=s.partner_location_id WHERE public.catalog_station_visible(s.id) AND (station_filter IS NULL OR s.id=station_filter) AND (city_filter IS NULL OR s.city ILIKE '%'||left(city_filter,100)||'%')
$$;
REVOKE ALL ON FUNCTION public.catalog_discovery(integer,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.catalog_discovery(integer,text) TO anon,authenticated,service_role;
CREATE OR REPLACE FUNCTION public.catalog_business_photo(station integer) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT jsonb_build_object('path',p.path,'mime',p.mime) FROM public.stations s JOIN public.partner_resource_photos p ON p.resource_id=s.partner_location_id
 WHERE s.id=station AND s.type='B2P' AND public.catalog_station_visible(s.id) ORDER BY p.created_at DESC,p.id DESC LIMIT 1
$$;
REVOKE ALL ON FUNCTION public.catalog_business_photo(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.catalog_business_photo(integer) TO service_role;
CREATE OR REPLACE FUNCTION public.reservation_private_location(booking integer) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE b public.bookings; r public.partner_workspace_resources; customer uuid;
BEGIN
 SELECT * INTO b FROM public.bookings WHERE id=booking;
 SELECT supabase_uid INTO customer FROM public.users WHERE id=b.user_id;
 IF customer IS DISTINCT FROM auth.uid() OR customer IS NULL OR upper(b.status) NOT IN ('CONFIRMED','ACTIVE','IN_PROGRESS') OR b.end_time<now() OR b.start_time>now()+interval '24 hours' THEN RAISE EXCEPTION 'Address opens to the booked driver within 24 hours of an active reservation' USING ERRCODE='42501'; END IF;
 SELECT w.* INTO r FROM public.stations s JOIN public.partner_workspace_resources w ON w.id=s.partner_location_id WHERE s.id=b.station_id;
 RETURN (SELECT details FROM public.reservation_location_snapshots WHERE booking_id=b.id);
END $$;
REVOKE ALL ON FUNCTION public.reservation_private_location(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.reservation_private_location(integer) TO authenticated;

-- Provider-independent, immutable financial journal. No browser can create real-money entries.
CREATE TABLE IF NOT EXISTS public.marketplace_configuration(id boolean PRIMARY KEY DEFAULT true CHECK(id),commission_bps integer NOT NULL DEFAULT 0 CHECK(commission_bps BETWEEN 0 AND 10000),production_enabled boolean NOT NULL DEFAULT false,updated_at timestamptz NOT NULL DEFAULT now());
INSERT INTO public.marketplace_configuration(id) VALUES(true) ON CONFLICT DO NOTHING;
CREATE TABLE IF NOT EXISTS public.marketplace_ledger (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,partner_id uuid NOT NULL REFERENCES auth.users(id),booking_id integer REFERENCES public.bookings(id),
 event_key text NOT NULL UNIQUE,entry_type text NOT NULL CHECK(entry_type IN ('payment','refund','payout')),sandbox boolean NOT NULL,
 gross_minor bigint NOT NULL CHECK(gross_minor BETWEEN 0 AND 1000000000),commission_minor bigint NOT NULL CHECK(commission_minor BETWEEN 0 AND gross_minor),net_minor bigint NOT NULL CHECK(net_minor=gross_minor-commission_minor),
 commission_bps integer NOT NULL CHECK(commission_bps BETWEEN 0 AND 10000),currency text NOT NULL DEFAULT 'PKR' CHECK(currency='PKR'),reversal_of bigint UNIQUE REFERENCES public.marketplace_ledger(id),created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS marketplace_partner ON public.marketplace_ledger(partner_id,sandbox,created_at);
CREATE UNIQUE INDEX IF NOT EXISTS marketplace_one_payment ON public.marketplace_ledger(booking_id) WHERE NOT sandbox AND entry_type='payment';
CREATE TABLE IF NOT EXISTS public.marketplace_audit(id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,actor_id uuid,action text NOT NULL,detail jsonb NOT NULL,created_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE public.marketplace_audit ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.marketplace_audit FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.marketplace_audit TO authenticated;
DROP POLICY IF EXISTS admin_marketplace_audit ON public.marketplace_audit;
CREATE POLICY admin_marketplace_audit ON public.marketplace_audit FOR SELECT TO authenticated USING(public.is_partner_admin());
CREATE TABLE IF NOT EXISTS public.marketplace_payout_accounts(partner_id uuid PRIMARY KEY REFERENCES auth.users(id),provider_recipient text NOT NULL,verified boolean NOT NULL DEFAULT false,updated_at timestamptz NOT NULL DEFAULT now());
ALTER TABLE public.marketplace_payout_accounts ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.marketplace_payout_accounts FROM PUBLIC,anon,authenticated;
GRANT SELECT,INSERT,UPDATE ON public.marketplace_payout_accounts TO service_role;
ALTER TABLE public.marketplace_configuration ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.marketplace_ledger ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.marketplace_configuration,public.marketplace_ledger FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.marketplace_configuration,public.marketplace_ledger TO authenticated;
DROP POLICY IF EXISTS finance_config_read ON public.marketplace_configuration;
CREATE POLICY finance_config_read ON public.marketplace_configuration FOR SELECT TO authenticated USING(true);
DROP POLICY IF EXISTS own_ledger_read ON public.marketplace_ledger;
CREATE POLICY own_ledger_read ON public.marketplace_ledger FOR SELECT TO authenticated USING(partner_id=auth.uid());
CREATE OR REPLACE FUNCTION public.immutable_marketplace_ledger() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN RAISE EXCEPTION 'Journal entries are immutable; append a reversal'; END $$;
REVOKE ALL ON FUNCTION public.immutable_marketplace_ledger() FROM PUBLIC;
DROP TRIGGER IF EXISTS immutable_marketplace_journal ON public.marketplace_ledger;
CREATE TRIGGER immutable_marketplace_journal BEFORE UPDATE OR DELETE ON public.marketplace_ledger FOR EACH ROW EXECUTE FUNCTION public.immutable_marketplace_ledger();
DROP TRIGGER IF EXISTS immutable_marketplace_audit ON public.marketplace_audit;
CREATE TRIGGER immutable_marketplace_audit BEFORE UPDATE OR DELETE ON public.marketplace_audit FOR EACH ROW EXECUTE FUNCTION public.immutable_marketplace_ledger();
CREATE OR REPLACE FUNCTION public.configure_marketplace_commission(basis_points integer) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NOT public.is_partner_admin() THEN RAISE EXCEPTION 'Administrator required' USING ERRCODE='42501'; END IF;
 IF basis_points IS NULL OR basis_points NOT BETWEEN 0 AND 10000 THEN RAISE EXCEPTION 'Invalid commission' USING ERRCODE='22023'; END IF;
 PERFORM 1 FROM public.marketplace_configuration WHERE id FOR UPDATE;
 INSERT INTO public.marketplace_audit(actor_id,action,detail) SELECT auth.uid(),'commission_changed',jsonb_build_object('previous_bps',commission_bps,'next_bps',basis_points) FROM public.marketplace_configuration WHERE id;
 UPDATE public.marketplace_configuration SET commission_bps=basis_points,updated_at=now();
END $$;
REVOKE ALL ON FUNCTION public.configure_marketplace_commission(integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.configure_marketplace_commission(integer) TO authenticated;
CREATE OR REPLACE FUNCTION public.sandbox_marketplace_entry(action text,amount_minor bigint,idempotency_key text,original bigint DEFAULT NULL) RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE rate integer; fee bigint; rid bigint; prior public.marketplace_ledger; balance bigint; key text;
BEGIN
 IF NOT (public.partner_has_role('host') OR public.partner_has_role('station')) THEN RAISE EXCEPTION 'Approved partner required' USING ERRCODE='42501'; END IF;
 IF idempotency_key IS NULL OR idempotency_key !~ '^[a-zA-Z0-9-]{8,100}$' OR action IS NULL OR action NOT IN ('payment','refund','payout') THEN RAISE EXCEPTION 'Invalid sandbox action' USING ERRCODE='22023'; END IF;
 -- Serialize all balance changes for this account; the unique event key also protects retries.
 PERFORM 1 FROM public.users WHERE supabase_uid=auth.uid() FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Account identity bridge required' USING ERRCODE='42501'; END IF;
 key:='sandbox:'||auth.uid()||':'||idempotency_key;
 SELECT * INTO prior FROM public.marketplace_ledger WHERE event_key=key;
 IF prior.id IS NOT NULL THEN
  IF prior.entry_type<>action OR (action<>'refund' AND prior.gross_minor IS DISTINCT FROM amount_minor) OR (action='refund' AND prior.reversal_of IS DISTINCT FROM original) THEN RAISE EXCEPTION 'Idempotency key reused for another action' USING ERRCODE='22023'; END IF; RETURN prior.id;
 END IF;
 IF action='refund' THEN
  SELECT * INTO prior FROM public.marketplace_ledger WHERE id=original AND partner_id=auth.uid() AND sandbox AND entry_type='payment' FOR UPDATE;
  IF prior.id IS NULL THEN RAISE EXCEPTION 'Choose your sandbox payment' USING ERRCODE='42501'; END IF;
  amount_minor:=prior.gross_minor; fee:=prior.commission_minor; rate:=prior.commission_bps;
 ELSE
  IF amount_minor IS NULL OR amount_minor NOT BETWEEN 1 AND 1000000000 THEN RAISE EXCEPTION 'Invalid amount in minor units' USING ERRCODE='22023'; END IF;
  SELECT commission_bps INTO rate FROM public.marketplace_configuration WHERE id;
  fee:=CASE action WHEN 'payment' THEN round(amount_minor::numeric*rate/10000) ELSE 0 END;
 END IF;
 SELECT coalesce(sum(CASE entry_type WHEN 'payment' THEN net_minor ELSE -net_minor END),0) INTO balance FROM public.marketplace_ledger WHERE partner_id=auth.uid() AND sandbox;
 IF action IN ('refund','payout') AND balance<amount_minor-fee THEN RAISE EXCEPTION 'Insufficient sandbox balance' USING ERRCODE='23514'; END IF;
 INSERT INTO public.marketplace_ledger(partner_id,event_key,entry_type,sandbox,gross_minor,commission_minor,net_minor,commission_bps,reversal_of)
 VALUES(auth.uid(),key,action,true,amount_minor,fee,amount_minor-fee,rate,CASE action WHEN 'refund' THEN original ELSE NULL END) RETURNING id INTO rid;
 PERFORM public.enqueue_platform_notification(auth.uid(),'sandbox-ledger:'||rid,'Sandbox '||action||' recorded. No real money moved.','/notifications'); RETURN rid;
END $$;
REVOKE ALL ON FUNCTION public.sandbox_marketplace_entry(text,bigint,text,bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.sandbox_marketplace_entry(text,bigint,text,bigint) TO authenticated;
-- A reviewed provider adapter must validate webhook signatures and settlement evidence before invoking this service-only boundary.
CREATE OR REPLACE FUNCTION public.record_marketplace_payment(booking integer,amount_minor bigint,provider_event text) RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE partner uuid; b public.bookings; rate integer; fee bigint; existing public.marketplace_ledger; rid bigint;
BEGIN
 IF NOT (SELECT production_enabled FROM public.marketplace_configuration WHERE id) THEN RAISE EXCEPTION 'Production payment provider is not configured' USING ERRCODE='42501'; END IF;
 IF provider_event IS NULL OR length(provider_event) NOT BETWEEN 8 AND 200 OR amount_minor IS NULL OR amount_minor NOT BETWEEN 1 AND 1000000000 THEN RAISE EXCEPTION 'Invalid settlement' USING ERRCODE='22023'; END IF;
 SELECT * INTO b FROM public.bookings WHERE id=booking FOR UPDATE;
 SELECT u.supabase_uid INTO partner FROM public.stations s JOIN public.users u ON u.id=s.owner_id WHERE s.id=b.station_id;
 IF partner IS NULL OR upper(b.status)<>'COMPLETED' THEN RAISE EXCEPTION 'A completed partner reservation is required' USING ERRCODE='22023'; END IF;
 SELECT * INTO existing FROM public.marketplace_ledger WHERE event_key='provider:'||provider_event;
 IF existing.id IS NOT NULL THEN IF existing.booking_id<>booking OR existing.gross_minor<>amount_minor THEN RAISE EXCEPTION 'Conflicting settlement retry' USING ERRCODE='22023'; END IF; RETURN existing.id; END IF;
 SELECT commission_bps INTO rate FROM public.marketplace_configuration WHERE id; fee:=round(amount_minor::numeric*rate/10000);
 INSERT INTO public.marketplace_ledger(partner_id,booking_id,event_key,entry_type,sandbox,gross_minor,commission_minor,net_minor,commission_bps) VALUES(partner,booking,'provider:'||provider_event,'payment',false,amount_minor,fee,amount_minor-fee,rate) RETURNING id INTO rid;
 PERFORM public.enqueue_platform_notification(partner,'payment:'||rid,'A provider-confirmed payment was recorded.','/notifications'); RETURN rid;
END $$;
REVOKE ALL ON FUNCTION public.record_marketplace_payment(integer,bigint,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_marketplace_payment(integer,bigint,text) TO service_role;
CREATE OR REPLACE FUNCTION public.record_marketplace_adjustment(partner uuid,operation text,amount_minor bigint,provider_event text,original bigint DEFAULT NULL) RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE prior public.marketplace_ledger; entry public.marketplace_ledger; balance bigint; fee bigint:=0; rate integer:=0; rid bigint;
BEGIN
 IF NOT (SELECT production_enabled FROM public.marketplace_configuration WHERE id) THEN RAISE EXCEPTION 'Production provider not configured' USING ERRCODE='42501'; END IF;
 IF operation IS NULL OR operation NOT IN ('refund','payout') OR provider_event IS NULL OR length(provider_event) NOT BETWEEN 8 AND 200 THEN RAISE EXCEPTION 'Invalid provider operation' USING ERRCODE='22023'; END IF;
 PERFORM 1 FROM public.users WHERE supabase_uid=partner FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Partner account required' USING ERRCODE='42501'; END IF;
 SELECT * INTO entry FROM public.marketplace_ledger WHERE event_key='provider:'||provider_event;
 IF entry.id IS NOT NULL THEN
  IF entry.partner_id<>partner OR entry.entry_type<>operation OR (operation='payout' AND entry.gross_minor IS DISTINCT FROM amount_minor) OR (operation='refund' AND entry.reversal_of IS DISTINCT FROM original) THEN RAISE EXCEPTION 'Conflicting provider retry' USING ERRCODE='22023'; END IF; RETURN entry.id;
 END IF;
 IF operation='refund' THEN
  SELECT * INTO prior FROM public.marketplace_ledger WHERE id=original AND partner_id=partner AND NOT sandbox AND entry_type='payment' FOR UPDATE;
  IF prior.id IS NULL THEN RAISE EXCEPTION 'Original payment required' USING ERRCODE='22023'; END IF;
  amount_minor:=prior.gross_minor;fee:=prior.commission_minor;rate:=prior.commission_bps;
 ELSE
  IF NOT EXISTS(SELECT 1 FROM public.marketplace_payout_accounts WHERE partner_id=partner AND verified) THEN RAISE EXCEPTION 'Verified provider payout account required' USING ERRCODE='42501'; END IF;
 END IF;
 IF amount_minor IS NULL OR amount_minor NOT BETWEEN 1 AND 1000000000 THEN RAISE EXCEPTION 'Invalid amount' USING ERRCODE='22023'; END IF;
 SELECT coalesce(sum(CASE entry_type WHEN 'payment' THEN net_minor ELSE -net_minor END),0) INTO balance FROM public.marketplace_ledger WHERE partner_id=partner AND NOT sandbox;
 IF operation='payout' AND balance<amount_minor-fee THEN RAISE EXCEPTION 'Insufficient settled balance' USING ERRCODE='23514'; END IF;
 INSERT INTO public.marketplace_ledger(partner_id,event_key,entry_type,sandbox,gross_minor,commission_minor,net_minor,commission_bps,reversal_of) VALUES(partner,'provider:'||provider_event,operation,false,amount_minor,fee,amount_minor-fee,rate,CASE operation WHEN 'refund' THEN original ELSE NULL END) RETURNING id INTO rid;
 PERFORM public.enqueue_platform_notification(partner,'provider-adjustment:'||rid,'Provider-confirmed '||operation||' recorded.','/notifications'); RETURN rid;
END $$;
REVOKE ALL ON FUNCTION public.record_marketplace_adjustment(uuid,text,bigint,text,bigint) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.record_marketplace_adjustment(uuid,text,bigint,text,bigint) TO service_role;
CREATE OR REPLACE FUNCTION public.read_partner_session_metrics(partner_kind text) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb;
BEGIN
 IF NOT public.partner_has_role(partner_kind) THEN RAISE EXCEPTION 'Approved role required' USING ERRCODE='42501'; END IF;
 IF to_regclass('public.charging_sessions') IS NULL THEN RETURN jsonb_build_object('available',false); END IF;
 SELECT jsonb_build_object('available',true,'completed',count(*),'kwh',coalesce(sum(cs.kwh_delivered),0)) INTO result FROM public.charging_sessions cs JOIN public.connectors c ON c.id=cs.connector_id WHERE public.partner_owns_station(c.station_id,partner_kind) AND upper(cs.status)='COMPLETED';
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.read_partner_session_metrics(text) FROM PUBLIC;
CREATE OR REPLACE FUNCTION public.partner_platform_report(partner_kind text) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NOT public.partner_has_role(partner_kind) THEN RAISE EXCEPTION 'Approved role required' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object('commission_bps',(SELECT commission_bps FROM public.marketplace_configuration WHERE id),'production_enabled',false,'sessions',public.read_partner_session_metrics(partner_kind),
 'booking_hours',coalesce((SELECT jsonb_agg(to_jsonb(h) ORDER BY h."hour") FROM (SELECT extract(hour FROM b.start_time AT TIME ZONE 'Asia/Karachi') AS "hour",count(*) reservations FROM public.bookings b WHERE public.partner_owns_station(b.station_id,partner_kind) GROUP BY 1) h),'[]'::jsonb),
 'transactions',coalesce((SELECT jsonb_agg(to_jsonb(t)-'partner_id'-'event_key' ORDER BY t.id DESC) FROM (SELECT * FROM public.marketplace_ledger WHERE partner_id=auth.uid() ORDER BY id DESC LIMIT 100) t),'[]'::jsonb),
 'monthly',coalesce((SELECT jsonb_agg(to_jsonb(m) ORDER BY m."month") FROM (SELECT to_char(created_at AT TIME ZONE 'Asia/Karachi','YYYY-MM') AS "month",
 sum(CASE entry_type WHEN 'payment' THEN gross_minor WHEN 'refund' THEN -gross_minor ELSE 0 END) gross_minor,
 sum(CASE entry_type WHEN 'payment' THEN net_minor WHEN 'refund' THEN -net_minor ELSE 0 END) net_minor FROM public.marketplace_ledger WHERE partner_id=auth.uid() AND NOT sandbox GROUP BY 1 ORDER BY 1 DESC LIMIT 12) m),'[]'::jsonb),
 'reviews',coalesce((SELECT jsonb_agg(to_jsonb(v)-'author_id' ORDER BY v.created_at DESC) FROM (SELECT r.* FROM public.station_reviews r WHERE public.partner_owns_station(r.station_id,partner_kind) ORDER BY r.created_at DESC LIMIT 100) v),'[]'::jsonb),
 'stations',coalesce((SELECT jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'bookings',(SELECT count(*) FROM public.bookings b WHERE b.station_id=s.id),'completed',(SELECT count(*) FROM public.bookings b WHERE b.station_id=s.id AND upper(b.status)='COMPLETED'))) FROM public.stations s WHERE public.partner_owns_station(s.id,partner_kind)),'[]'::jsonb));
END $$;
REVOKE ALL ON FUNCTION public.partner_platform_report(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.partner_platform_report(text) TO authenticated;
-- Backfill only real recorded application events; do not invent past delivery or booking events.
DO $$ DECLARE event_row record; BEGIN FOR event_row IN SELECT e.*,a.user_id FROM public.partner_application_events e JOIN public.partner_applications a ON a.id=e.application_id LOOP
 PERFORM public.enqueue_platform_notification(event_row.user_id,'application:'||event_row.id,event_row.message,'/application-status'); END LOOP; END $$;
CREATE OR REPLACE FUNCTION public.save_partner_calendar(partner_kind text,resource uuid,station integer,expected_version integer,weekly jsonb,blocked jsonb)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE current_calendar public.partner_calendars; item jsonb; new_version integer; catalog_station integer;
BEGIN
 IF NOT public.partner_has_role(partner_kind) OR (resource IS NULL)=(station IS NULL) THEN RAISE EXCEPTION 'Calendar access denied' USING ERRCODE='42501'; END IF;
 SELECT p.station_id INTO catalog_station FROM public.partner_publications p WHERE p.resource_id=resource;
 IF catalog_station IS NOT NULL THEN PERFORM 1 FROM public.stations WHERE id=catalog_station FOR UPDATE; END IF;
 IF station IS NOT NULL THEN
  PERFORM 1 FROM public.stations WHERE id=station FOR UPDATE;
  IF NOT public.partner_owns_station(station,partner_kind) THEN RAISE EXCEPTION 'Station access denied' USING ERRCODE='42501'; END IF;
 ELSE
  PERFORM 1 FROM public.partner_workspace_resources WHERE id=resource AND owner_id=auth.uid() AND partner_workspace_resources.partner_kind=save_partner_calendar.partner_kind AND resource_type='location' FOR UPDATE;
  IF NOT FOUND THEN RAISE EXCEPTION 'Location access denied' USING ERRCODE='42501'; END IF;
 END IF;
 IF jsonb_typeof(weekly) IS DISTINCT FROM 'array' OR jsonb_array_length(weekly)>7 OR jsonb_typeof(blocked) IS DISTINCT FROM 'array' OR jsonb_array_length(blocked)>100 THEN RAISE EXCEPTION 'Invalid calendar' USING ERRCODE='22023'; END IF;
 IF (SELECT count(DISTINCT v->>'day') FROM jsonb_array_elements(weekly) v)<>jsonb_array_length(weekly) THEN RAISE EXCEPTION 'Duplicate availability day' USING ERRCODE='22023'; END IF;
 FOR item IN SELECT * FROM jsonb_array_elements(weekly) LOOP
  IF coalesce(item->>'day','') !~ '^[0-6]$' OR coalesce(item->>'start','') !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' OR coalesce(item->>'end','') !~ '^(([01][0-9]|2[0-3]):[0-5][0-9]|24:00)$' OR item->>'start'>=item->>'end' THEN RAISE EXCEPTION 'Invalid weekly hours' USING ERRCODE='22023'; END IF;
 END LOOP;
 FOR item IN SELECT * FROM jsonb_array_elements(blocked) LOOP
  IF coalesce(item->>'start','') !~ '(Z|[+-][0-9]{2}:[0-9]{2})$' OR coalesce(item->>'end','') !~ '(Z|[+-][0-9]{2}:[0-9]{2})$' OR (item->>'end')::timestamptz<=(item->>'start')::timestamptz OR length(coalesce(item->>'reason',''))>500 THEN RAISE EXCEPTION 'Invalid unavailable period' USING ERRCODE='22023'; END IF;
 END LOOP;
 IF coalesce(station,catalog_station) IS NOT NULL AND EXISTS(SELECT 1 FROM public.bookings b WHERE b.station_id=coalesce(station,catalog_station) AND upper(b.status) IN ('CONFIRMED','REQUESTED','ACTIVE') AND b.end_time>now() AND NOT public.partner_slot_open(weekly,blocked,greatest(b.start_time,now()),b.end_time)) THEN RAISE EXCEPTION 'Hours conflict with existing reservations' USING ERRCODE='23514'; END IF;
 SELECT * INTO current_calendar FROM public.partner_calendars c WHERE (resource IS NOT NULL AND c.resource_id=resource) OR (station IS NOT NULL AND c.station_id=station) FOR UPDATE;
 IF coalesce(current_calendar.version,0) IS DISTINCT FROM expected_version THEN RAISE EXCEPTION 'Calendar changed; reload first' USING ERRCODE='40001'; END IF;
 IF current_calendar.id IS NULL THEN
  INSERT INTO public.partner_calendars(owner_id,partner_kind,resource_id,station_id,week,blocks) VALUES(auth.uid(),partner_kind,resource,station,weekly,blocked) RETURNING version INTO new_version;
 ELSE
  UPDATE public.partner_calendars SET week=weekly,blocks=blocked,version=version+1,updated_at=now() WHERE id=current_calendar.id RETURNING version INTO new_version;
 END IF; RETURN new_version;
END $$;
REVOKE ALL ON FUNCTION public.save_partner_calendar(text,uuid,integer,integer,jsonb,jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.save_partner_calendar(text,uuid,integer,integer,jsonb,jsonb) TO authenticated;


COMMIT;
