BEGIN;
-- Phase 1-3 and the existing stations/connectors/bookings schema are prerequisites.
DO $$ DECLARE relation text; BEGIN
 FOREACH relation IN ARRAY ARRAY['user_roles','partner_applications','partner_asset_reviews','partner_review_audit','stations','connectors','bookings'] LOOP
  IF to_regclass('public.'||relation) IS NULL THEN RAISE EXCEPTION 'Phase 4 requires %. Apply the existing owner schema and Phase 1-3 migrations first.',relation; END IF;
 END LOOP;
END $$;
CREATE OR REPLACE FUNCTION public.partner_has_role(partner_kind text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT partner_kind IN ('host','station') AND EXISTS(SELECT 1 FROM public.user_roles
 WHERE user_id=auth.uid() AND role=CASE partner_kind WHEN 'host' THEN 'host' ELSE 'station_operator' END AND revoked_at IS NULL)
$$;
REVOKE ALL ON FUNCTION public.partner_has_role(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.partner_has_role(text) TO authenticated;
CREATE TABLE IF NOT EXISTS public.partner_workspace_resources (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), application_id uuid NOT NULL REFERENCES public.partner_applications(id),
 owner_id uuid NOT NULL REFERENCES auth.users(id), partner_kind text NOT NULL CHECK(partner_kind IN ('host','station')),
 resource_type text NOT NULL CHECK(resource_type IN ('location','charger')),
 parent_id uuid REFERENCES public.partner_workspace_resources(id),
 review_id uuid NOT NULL UNIQUE REFERENCES public.partner_asset_reviews(id),
 data jsonb NOT NULL CHECK(jsonb_typeof(data)='object' AND octet_length(data::text)<=30000),
 enabled boolean NOT NULL DEFAULT true, manual_status text NOT NULL DEFAULT 'available' CHECK(manual_status IN ('available','offline','maintenance')),
 version integer NOT NULL DEFAULT 1, created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK((resource_type='location' AND parent_id IS NULL) OR (resource_type='charger' AND parent_id IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS partner_resources_owner_idx ON public.partner_workspace_resources(owner_id,partner_kind);
CREATE TABLE IF NOT EXISTS public.partner_resource_photos (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), resource_id uuid NOT NULL REFERENCES public.partner_workspace_resources(id),
 path text NOT NULL UNIQUE, filename text NOT NULL CHECK(length(filename)<=150),
 mime text NOT NULL CHECK(mime IN ('image/jpeg','image/png','image/webp')), size integer NOT NULL CHECK(size BETWEEN 1 AND 4194304),
 created_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE IF NOT EXISTS public.partner_workspace_context(transaction_id bigint PRIMARY KEY,application_id uuid NOT NULL);
REVOKE ALL ON public.partner_workspace_context FROM PUBLIC,anon,authenticated;
ALTER TABLE public.partner_workspace_context ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.partner_workspace_resources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.partner_resource_photos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.partner_workspace_resources,public.partner_resource_photos FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.partner_workspace_resources,public.partner_resource_photos TO authenticated;
DROP POLICY IF EXISTS partner_resources_read ON public.partner_workspace_resources;
CREATE POLICY partner_resources_read ON public.partner_workspace_resources FOR SELECT TO authenticated USING(
 public.is_partner_admin() OR (owner_id=auth.uid() AND public.partner_has_role(partner_kind)));
DROP POLICY IF EXISTS partner_photos_read ON public.partner_resource_photos;
CREATE POLICY partner_photos_read ON public.partner_resource_photos FOR SELECT TO authenticated USING(EXISTS(
 SELECT 1 FROM public.partner_workspace_resources r WHERE r.id=resource_id));

CREATE OR REPLACE FUNCTION public.touch_partner_workspace(application uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 INSERT INTO public.partner_workspace_context VALUES(txid_current(),application);
 UPDATE public.partner_applications SET updated_at=now() WHERE id=application;
 DELETE FROM public.partner_workspace_context WHERE transaction_id=txid_current();
END $$;
REVOKE ALL ON FUNCTION public.touch_partner_workspace(uuid) FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.validate_partner_resource(resource_type text,payload jsonb) RETURNS void
LANGUAGE plpgsql SET search_path='' AS $$
DECLARE k text;
BEGIN
 IF jsonb_typeof(payload) IS DISTINCT FROM 'object' OR octet_length(payload::text)>30000 THEN RAISE EXCEPTION 'Invalid resource data' USING ERRCODE='22023'; END IF;
 FOR k IN SELECT jsonb_object_keys(payload) LOOP
  IF k NOT IN ('name','address','city','latitude','longitude','accessInstructions','parkingInstructions','amenities','manufacturer','model','serial','chargingType','connectors','power','ports','price') THEN RAISE EXCEPTION 'Unsupported resource field' USING ERRCODE='22023'; END IF;
  IF k IN ('connectors','amenities') THEN
   IF jsonb_typeof(payload->k)<>'array' OR jsonb_array_length(payload->k)>20 OR EXISTS(SELECT 1 FROM jsonb_array_elements(payload->k) v WHERE jsonb_typeof(v)<>'string' OR length(v#>>'{}')>100) THEN RAISE EXCEPTION 'Invalid resource choices' USING ERRCODE='22023'; END IF;
  ELSIF jsonb_typeof(payload->k)<>'string' OR length(payload->>k)>4000 THEN RAISE EXCEPTION 'Invalid resource field' USING ERRCODE='22023'; END IF;
 END LOOP;
 IF coalesce(length(btrim(payload->>'name')),0) NOT BETWEEN 1 AND 150 THEN RAISE EXCEPTION 'Enter a name' USING ERRCODE='22023'; END IF;
 IF resource_type='location' THEN
  IF coalesce(length(btrim(payload->>'address')),0)<3 OR coalesce(length(btrim(payload->>'city')),0)<1 OR
   coalesce(payload->>'latitude','') !~ '^[+-]?[0-9]+([.][0-9]+)?$' OR coalesce(payload->>'longitude','') !~ '^[+-]?[0-9]+([.][0-9]+)?$' THEN RAISE EXCEPTION 'Enter address, city and coordinates' USING ERRCODE='22023'; END IF;
  IF (payload->>'latitude')::numeric NOT BETWEEN -90 AND 90 OR (payload->>'longitude')::numeric NOT BETWEEN -180 AND 180 THEN RAISE EXCEPTION 'Invalid location' USING ERRCODE='22023'; END IF;
 ELSIF resource_type='charger' THEN
  FOREACH k IN ARRAY ARRAY['manufacturer','model','serial'] LOOP
   IF coalesce(length(btrim(payload->>k)),0) NOT BETWEEN 1 AND 150 THEN RAISE EXCEPTION 'Enter equipment identifiers' USING ERRCODE='22023'; END IF;
  END LOOP;
  FOREACH k IN ARRAY ARRAY['power','ports','price'] LOOP
   IF coalesce(payload->>k,'') !~ '^[0-9]+([.][0-9]+)?$' THEN RAISE EXCEPTION 'Invalid equipment numbers' USING ERRCODE='22023'; END IF;
  END LOOP;
  IF (payload->>'power')::numeric NOT BETWEEN 0.01 AND 1000 OR (payload->>'ports')::numeric NOT BETWEEN 1 AND 100 OR payload->>'ports' !~ '^[1-9][0-9]*$' OR (payload->>'price')::numeric NOT BETWEEN 0 AND 999999 THEN RAISE EXCEPTION 'Invalid power, ports or price' USING ERRCODE='22023'; END IF;
  IF coalesce(payload->>'chargingType','') NOT IN ('AC','DC') OR jsonb_typeof(payload->'connectors') IS DISTINCT FROM 'array' OR jsonb_array_length(payload->'connectors')<1 OR
   EXISTS(SELECT 1 FROM jsonb_array_elements_text(payload->'connectors') c WHERE c NOT IN ('Type 1','Type 2','CCS1','CCS2','CHAdeMO','GB/T','NACS')) THEN RAISE EXCEPTION 'Select supported connectors' USING ERRCODE='22023'; END IF;
 ELSE RAISE EXCEPTION 'Invalid resource type' USING ERRCODE='22023'; END IF;
END $$;
REVOKE ALL ON FUNCTION public.validate_partner_resource(text,jsonb) FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.save_partner_resource(partner_kind text,resource uuid,expected_version integer,resource_type text,parent uuid,payload jsonb,is_enabled boolean,manual_state text)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE a public.partner_applications; r public.partner_workspace_resources; parent_row public.partner_workspace_resources; rid uuid; review uuid;
BEGIN
 IF NOT public.partner_has_role(partner_kind) THEN RAISE EXCEPTION 'Approved role required' USING ERRCODE='42501'; END IF;
 SELECT * INTO a FROM public.partner_applications p WHERE p.user_id=auth.uid() AND p.kind=partner_kind AND p.status='approved' FOR UPDATE;
 IF a.id IS NULL THEN RAISE EXCEPTION 'An approved application is required for new partner resources' USING ERRCODE='42501'; END IF;
 IF is_enabled IS NULL OR manual_state IS NULL OR manual_state NOT IN ('available','offline','maintenance') THEN RAISE EXCEPTION 'Invalid availability state' USING ERRCODE='22023'; END IF;
 IF resource_type='charger' THEN
  SELECT * INTO parent_row FROM public.partner_workspace_resources p WHERE p.id=parent AND p.application_id=a.id AND p.resource_type='location';
  IF parent_row.id IS NULL THEN RAISE EXCEPTION 'Choose your own location' USING ERRCODE='42501'; END IF;
  IF EXISTS(SELECT 1 FROM public.partner_workspace_resources p WHERE p.parent_id=parent AND p.id IS DISTINCT FROM resource AND btrim(p.data->>'serial')=btrim(payload->>'serial')) THEN RAISE EXCEPTION 'Use a unique charger serial within the location' USING ERRCODE='22023'; END IF;
 ELSIF parent IS NOT NULL THEN RAISE EXCEPTION 'Locations cannot have parents' USING ERRCODE='22023'; END IF;
 IF resource IS NOT NULL THEN
  SELECT * INTO r FROM public.partner_workspace_resources p WHERE p.id=resource AND p.application_id=a.id FOR UPDATE;
  IF r.id IS NULL THEN RAISE EXCEPTION 'Resource not found' USING ERRCODE='P0002'; END IF;
  IF r.version IS DISTINCT FROM expected_version THEN RAISE EXCEPTION 'Resource changed; reload first' USING ERRCODE='40001'; END IF;
  IF r.resource_type<>resource_type OR r.parent_id IS DISTINCT FROM parent THEN RAISE EXCEPTION 'Resource identity cannot change' USING ERRCODE='22023'; END IF;
  rid:=r.id; review:=r.review_id;
  IF r.data IS DISTINCT FROM payload THEN
   PERFORM public.validate_partner_resource(resource_type,payload);
   UPDATE public.partner_asset_reviews SET snapshot=payload,status='pending',safety_verified=false,reviewed_by=NULL,reviewed_at=NULL WHERE id=review;
  END IF;
  UPDATE public.partner_workspace_resources p SET data=payload,enabled=is_enabled,manual_status=manual_state,version=p.version+1,updated_at=now() WHERE p.id=rid;
 ELSE
  PERFORM public.validate_partner_resource(resource_type,payload);
  IF expected_version IS DISTINCT FROM 0 THEN RAISE EXCEPTION 'Invalid initial version' USING ERRCODE='40001'; END IF;
  IF (SELECT count(*) FROM public.partner_workspace_resources p WHERE p.application_id=a.id AND p.resource_type=save_partner_resource.resource_type)>=(CASE WHEN resource_type='location' THEN 50 ELSE 500 END) THEN RAISE EXCEPTION 'Resource limit reached' USING ERRCODE='22023'; END IF;
  rid:=gen_random_uuid();
  INSERT INTO public.partner_asset_reviews(application_id,kind,unit_key,snapshot) VALUES(a.id,resource_type,'workspace:'||rid::text,payload) RETURNING id INTO review;
  INSERT INTO public.partner_workspace_resources(id,application_id,owner_id,partner_kind,resource_type,parent_id,review_id,data,enabled,manual_status)
  VALUES(rid,a.id,auth.uid(),partner_kind,resource_type,parent,review,payload,is_enabled,manual_state);
 END IF;
 INSERT INTO public.partner_review_audit(application_id,actor_id,action,target_id,message)
 VALUES(a.id,auth.uid(),'partner_resource_saved',review,CASE WHEN r.id IS NULL THEN 'Partner added a private resource for review' WHEN r.data IS DISTINCT FROM payload THEN 'Partner edited resource details; verification reset' ELSE 'Partner updated manual availability' END);
 PERFORM public.touch_partner_workspace(a.id);
 RETURN rid;
END $$;
REVOKE ALL ON FUNCTION public.save_partner_resource(text,uuid,integer,text,uuid,jsonb,boolean,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.save_partner_resource(text,uuid,integer,text,uuid,jsonb,boolean,text) TO authenticated;

-- Photos use the existing validated private bucket and cannot be registered without a matching object.
CREATE OR REPLACE FUNCTION public.change_partner_resource_photo(resource uuid,expected_version integer,photo uuid,object_path text,original_name text,content_type text,bytes integer)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE a public.partner_applications; r public.partner_workspace_resources; obj storage.objects; result uuid;
BEGIN
 SELECT p.* INTO a FROM public.partner_applications p JOIN public.partner_workspace_resources w ON w.application_id=p.id WHERE w.id=resource FOR UPDATE OF p;
 SELECT * INTO r FROM public.partner_workspace_resources WHERE id=resource FOR UPDATE;
 IF r.id IS NULL OR r.owner_id IS DISTINCT FROM auth.uid() OR NOT public.partner_has_role(r.partner_kind) OR a.status<>'approved' THEN RAISE EXCEPTION 'Resource access denied' USING ERRCODE='42501'; END IF;
 IF r.version IS DISTINCT FROM expected_version THEN RAISE EXCEPTION 'Resource changed; reload first' USING ERRCODE='40001'; END IF;
 IF photo IS NOT NULL THEN
  DELETE FROM public.partner_resource_photos WHERE id=photo AND resource_id=r.id RETURNING id INTO result;
  IF result IS NULL THEN RAISE EXCEPTION 'Photo not found' USING ERRCODE='P0002'; END IF;
 ELSE
  IF content_type NOT IN ('image/jpeg','image/png','image/webp') OR bytes NOT BETWEEN 1 AND 4194304 OR original_name IS NULL OR length(original_name)>150 OR object_path IS NULL OR
   split_part(object_path,'/',1) IS DISTINCT FROM r.owner_id::text OR split_part(object_path,'/',2) IS DISTINCT FROM 'workspace' OR split_part(object_path,'/',3) IS DISTINCT FROM r.id::text THEN RAISE EXCEPTION 'Invalid photo metadata' USING ERRCODE='22023'; END IF;
  SELECT * INTO obj FROM storage.objects WHERE bucket_id='partner-verification' AND name=object_path;
  IF obj.id IS NULL OR obj.metadata->>'mimetype' IS DISTINCT FROM content_type OR (obj.metadata->>'size')::integer IS DISTINCT FROM bytes THEN RAISE EXCEPTION 'Validated photo upload required' USING ERRCODE='22023'; END IF;
  IF (SELECT count(*) FROM public.partner_resource_photos WHERE resource_id=r.id)>=10 THEN RAISE EXCEPTION 'Maximum 10 photos per resource' USING ERRCODE='22023'; END IF;
  INSERT INTO public.partner_resource_photos(resource_id,path,filename,mime,size) VALUES(r.id,object_path,original_name,content_type,bytes) RETURNING id INTO result;
 END IF;
 UPDATE public.partner_asset_reviews SET status='pending',safety_verified=false,reviewed_by=NULL,reviewed_at=NULL WHERE id=r.review_id;
 UPDATE public.partner_workspace_resources SET version=version+1,updated_at=now() WHERE id=r.id;
 INSERT INTO public.partner_review_audit(application_id,actor_id,action,target_id,message) VALUES(a.id,auth.uid(),'partner_photo_changed',r.review_id,'Partner changed photographs; verification reset');
 PERFORM public.touch_partner_workspace(a.id); RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.change_partner_resource_photo(uuid,integer,uuid,text,text,text,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.change_partner_resource_photo(uuid,integer,uuid,text,text,text,integer) TO authenticated;
CREATE OR REPLACE FUNCTION public.can_read_partner_object(object_path text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public.verification_documents d JOIN public.partner_applications a ON a.id=d.application_id WHERE d.path=object_path AND a.user_id=auth.uid())
 OR EXISTS(SELECT 1 FROM public.partner_resource_photos p JOIN public.partner_workspace_resources r ON r.id=p.resource_id WHERE p.path=object_path AND r.owner_id=auth.uid() AND public.partner_has_role(r.partner_kind))
$$;
DROP POLICY IF EXISTS partner_document_owner_read ON storage.objects;
CREATE POLICY partner_document_owner_read ON storage.objects FOR SELECT TO authenticated USING(bucket_id='partner-verification' AND public.can_read_partner_object(name));

CREATE TABLE IF NOT EXISTS public.partner_calendars (
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), owner_id uuid NOT NULL REFERENCES auth.users(id),partner_kind text NOT NULL CHECK(partner_kind IN ('host','station')),
 resource_id uuid UNIQUE REFERENCES public.partner_workspace_resources(id), station_id integer UNIQUE REFERENCES public.stations(id),
 week jsonb NOT NULL, blocks jsonb NOT NULL DEFAULT '[]', version integer NOT NULL DEFAULT 1, updated_at timestamptz NOT NULL DEFAULT now(),
 CHECK((resource_id IS NULL)<>(station_id IS NULL))
);
ALTER TABLE public.partner_calendars ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.partner_calendars FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.partner_calendars TO authenticated;
DROP POLICY IF EXISTS own_partner_calendar ON public.partner_calendars;
CREATE POLICY own_partner_calendar ON public.partner_calendars FOR SELECT TO authenticated USING(owner_id=auth.uid() AND public.partner_has_role(partner_kind));

CREATE OR REPLACE FUNCTION public.partner_owns_station(station integer,partner_kind text) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT public.partner_has_role(partner_kind) AND EXISTS(SELECT 1 FROM public.stations s JOIN public.users u ON u.id=s.owner_id
 WHERE s.id=station AND u.supabase_uid=auth.uid() AND s.type=CASE partner_kind WHEN 'host' THEN 'P2P' ELSE 'B2P' END)
$$;
REVOKE ALL ON FUNCTION public.partner_owns_station(integer,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.partner_owns_station(integer,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.partner_slot_open(week jsonb,blocks jsonb,starts timestamptz,ends timestamptz) RETURNS boolean LANGUAGE plpgsql STABLE SET search_path='' AS $$
DECLARE day date; local_start timestamp; local_end timestamp; slot jsonb; left_edge timestamp; right_edge timestamp;
BEGIN
 IF starts IS NULL OR ends IS NULL OR ends<=starts OR ends-starts>interval '7 days' THEN RETURN false; END IF;
 IF EXISTS(SELECT 1 FROM jsonb_array_elements(blocks) b WHERE (b->>'start')::timestamptz<ends AND (b->>'end')::timestamptz>starts) THEN RETURN false; END IF;
 local_start:=starts AT TIME ZONE 'Asia/Karachi'; local_end:=ends AT TIME ZONE 'Asia/Karachi'; day:=local_start::date;
 WHILE day::timestamp<local_end LOOP
  SELECT value INTO slot FROM jsonb_array_elements(week) w WHERE (w->>'day')::integer=extract(dow FROM day)::integer;
  IF slot IS NULL THEN RETURN false; END IF;
  left_edge:=greatest(local_start,day::timestamp); right_edge:=least(local_end,day::timestamp+interval '1 day');
  IF left_edge<day+(slot->>'start')::time OR right_edge>day+(slot->>'end')::time THEN RETURN false; END IF;
  day:=day+1;
 END LOOP; RETURN true;
END $$;
REVOKE ALL ON FUNCTION public.partner_slot_open(jsonb,jsonb,timestamptz,timestamptz) FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.save_partner_calendar(partner_kind text,resource uuid,station integer,expected_version integer,weekly jsonb,blocked jsonb)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE current_calendar public.partner_calendars; item jsonb; new_version integer;
BEGIN
 IF NOT public.partner_has_role(partner_kind) OR (resource IS NULL)=(station IS NULL) THEN RAISE EXCEPTION 'Calendar access denied' USING ERRCODE='42501'; END IF;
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
 IF station IS NOT NULL AND EXISTS(SELECT 1 FROM public.bookings b WHERE b.station_id=station AND upper(b.status) IN ('CONFIRMED','REQUESTED','ACTIVE') AND b.end_time>now() AND NOT public.partner_slot_open(weekly,blocked,greatest(b.start_time,now()),b.end_time)) THEN RAISE EXCEPTION 'Hours conflict with existing reservations' USING ERRCODE='23514'; END IF;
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

-- Defense in depth for both existing Next.js and FastAPI reservation writers.
CREATE OR REPLACE FUNCTION public.guard_partner_reservation() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE s public.stations; calendar public.partner_calendars; owner_uid uuid;
BEGIN
 SELECT * INTO s FROM public.stations WHERE id=NEW.station_id FOR UPDATE;
 IF TG_OP='UPDATE' AND NEW.connector_id IS NULL AND OLD.connector_id IS NULL AND NEW.station_id=OLD.station_id AND upper(NEW.status) IN ('CANCELLED','COMPLETED') THEN RETURN NEW; END IF;
 PERFORM 1 FROM public.connectors WHERE id=NEW.connector_id AND station_id=NEW.station_id;
 IF NOT FOUND THEN RAISE EXCEPTION 'Connector does not belong to the station' USING ERRCODE='23514'; END IF;
 IF NEW.end_time<=NEW.start_time THEN RAISE EXCEPTION 'Invalid booking duration' USING ERRCODE='23514'; END IF;
 IF upper(NEW.status) IN ('CONFIRMED','REQUESTED','ACTIVE') THEN
  IF TG_OP='UPDATE' AND upper(OLD.status)='REQUESTED' AND upper(NEW.status)='CONFIRMED' AND auth.role() IS DISTINCT FROM 'service_role' AND NOT public.partner_owns_station(NEW.station_id,CASE s.type WHEN 'P2P' THEN 'host' ELSE 'station' END) THEN RAISE EXCEPTION 'Only the approved partner can accept a request' USING ERRCODE='42501'; END IF;
  IF TG_OP='INSERT' OR NEW.start_time IS DISTINCT FROM OLD.start_time OR NEW.end_time IS DISTINCT FROM OLD.end_time OR NEW.connector_id IS DISTINCT FROM OLD.connector_id OR NEW.status IS DISTINCT FROM OLD.status THEN
   SELECT supabase_uid INTO owner_uid FROM public.users WHERE id=s.owner_id;
   IF owner_uid IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=owner_uid AND role=CASE s.type WHEN 'P2P' THEN 'host' ELSE 'station_operator' END AND revoked_at IS NULL) THEN RAISE EXCEPTION 'Partner is not active' USING ERRCODE='23514'; END IF;
   SELECT * INTO calendar FROM public.partner_calendars WHERE station_id=s.id;
   IF calendar.id IS NOT NULL AND NOT public.partner_slot_open(calendar.week,calendar.blocks,NEW.start_time,NEW.end_time) THEN RAISE EXCEPTION 'Outside partner availability' USING ERRCODE='23514'; END IF;
   IF EXISTS(SELECT 1 FROM public.bookings b WHERE b.connector_id=NEW.connector_id AND b.id IS DISTINCT FROM NEW.id AND upper(b.status) IN ('CONFIRMED','REQUESTED','ACTIVE') AND b.start_time<NEW.end_time AND b.end_time>NEW.start_time) THEN RAISE EXCEPTION 'Reservation overlaps an existing booking' USING ERRCODE='23P01'; END IF;
  END IF;
 END IF; RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_partner_reservation() FROM PUBLIC;
DROP TRIGGER IF EXISTS partner_reservation_guard ON public.bookings;
CREATE TRIGGER partner_reservation_guard BEFORE INSERT OR UPDATE ON public.bookings FOR EACH ROW EXECUTE FUNCTION public.guard_partner_reservation();

CREATE TABLE IF NOT EXISTS public.partner_booking_actions (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY, booking_id integer NOT NULL REFERENCES public.bookings(id), actor_id uuid NOT NULL,
 previous_status text NOT NULL,new_status text NOT NULL,reason text NOT NULL CHECK(length(reason) BETWEEN 3 AND 1000),created_at timestamptz NOT NULL DEFAULT now()
);
ALTER TABLE public.partner_booking_actions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.partner_booking_actions FROM PUBLIC,anon,authenticated;
CREATE OR REPLACE FUNCTION public.partner_booking_action(partner_kind text,booking integer,expected_status text,decision text,reason text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE b public.bookings; station integer; next_status text;
BEGIN
 SELECT station_id INTO station FROM public.bookings WHERE id=booking;
 PERFORM 1 FROM public.stations WHERE id=station FOR UPDATE;
 IF NOT public.partner_owns_station(station,partner_kind) THEN RAISE EXCEPTION 'Booking access denied' USING ERRCODE='42501'; END IF;
 SELECT * INTO b FROM public.bookings WHERE id=booking FOR UPDATE;
 IF b.status IS DISTINCT FROM expected_status THEN RAISE EXCEPTION 'Booking changed; reload first' USING ERRCODE='40001'; END IF;
 IF b.start_time<=now() OR reason IS NULL OR length(btrim(reason)) NOT BETWEEN 3 AND 1000 THEN RAISE EXCEPTION 'Only future reservations can be changed; provide a reason' USING ERRCODE='22023'; END IF;
 IF upper(b.status)='REQUESTED' AND decision IN ('accept','reject') THEN next_status:=CASE decision WHEN 'accept' THEN 'CONFIRMED' ELSE 'CANCELLED' END;
 ELSIF upper(b.status)='CONFIRMED' AND decision='cancel' THEN next_status:='CANCELLED';
 ELSE RAISE EXCEPTION 'Unsupported booking action' USING ERRCODE='22023'; END IF;
 UPDATE public.bookings SET status=next_status WHERE id=b.id;
 INSERT INTO public.partner_booking_actions(booking_id,actor_id,previous_status,new_status,reason) VALUES(b.id,auth.uid(),b.status,next_status,btrim(reason));
END $$;
REVOKE ALL ON FUNCTION public.partner_booking_action(text,integer,text,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.partner_booking_action(text,integer,text,text,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.read_partner_operations(partner_kind text,requested_page integer DEFAULT 1,station_filter integer DEFAULT NULL,status_filter text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE legacy_user integer; result jsonb; owned_stations jsonb; reservations jsonb; upcoming jsonb; totals jsonb;
BEGIN
 IF NOT public.partner_has_role(partner_kind) THEN RAISE EXCEPTION 'Approved role required' USING ERRCODE='42501'; END IF;
 IF requested_page NOT BETWEEN 1 AND 100000 OR requested_page IS NULL THEN RAISE EXCEPTION 'Invalid page' USING ERRCODE='22023'; END IF;
 SELECT id INTO legacy_user FROM public.users WHERE supabase_uid=auth.uid();
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'type',s.type,'address',s.address,'latitude',s.latitude,'longitude',s.longitude,'is_active',s.is_active,'open_time',s.open_time,'close_time',s.close_time) ORDER BY s.id),'[]') INTO owned_stations
 FROM public.stations s WHERE s.owner_id=legacy_user AND s.type=CASE partner_kind WHEN 'host' THEN 'P2P' ELSE 'B2P' END;
 SELECT jsonb_build_object('total',count(*),'upcoming',count(*) FILTER(WHERE upper(b.status) IN ('CONFIRMED','REQUESTED') AND b.end_time>now()),'completed',count(*) FILTER(WHERE upper(b.status)='COMPLETED'),
 'filtered',count(*) FILTER(WHERE (station_filter IS NULL OR b.station_id=station_filter) AND (status_filter IS NULL OR b.status=status_filter))) INTO totals
 FROM public.bookings b JOIN public.stations s ON s.id=b.station_id WHERE s.owner_id=legacy_user AND s.type=CASE partner_kind WHEN 'host' THEN 'P2P' ELSE 'B2P' END;
 SELECT coalesce(jsonb_agg(row_to_json(page_data)),'[]') INTO reservations FROM (
  SELECT b.id,b.station_id,b.connector_id,s.name station_name,b.start_time,b.end_time,b.status,u.name driver_name
  FROM public.bookings b JOIN public.stations s ON s.id=b.station_id LEFT JOIN public.users u ON u.id=b.user_id
  WHERE s.owner_id=legacy_user AND s.type=CASE partner_kind WHEN 'host' THEN 'P2P' ELSE 'B2P' END AND (station_filter IS NULL OR b.station_id=station_filter) AND (status_filter IS NULL OR b.status=status_filter)
  ORDER BY b.start_time DESC,b.id DESC LIMIT 20 OFFSET (requested_page-1)*20
 ) page_data;
 SELECT coalesce(jsonb_agg(row_to_json(upcoming_data)),'[]') INTO upcoming FROM (
  SELECT b.id,b.station_id,b.connector_id,s.name station_name,b.start_time,b.end_time,b.status,u.name driver_name
  FROM public.bookings b JOIN public.stations s ON s.id=b.station_id LEFT JOIN public.users u ON u.id=b.user_id
  WHERE s.owner_id=legacy_user AND s.type=CASE partner_kind WHEN 'host' THEN 'P2P' ELSE 'B2P' END AND upper(b.status) IN ('CONFIRMED','REQUESTED') AND b.end_time>now()
  ORDER BY b.start_time,b.id LIMIT 20
 ) upcoming_data;
 RETURN jsonb_build_object('stations',owned_stations,'bookings',reservations,'upcomingBookings',upcoming,'totals',totals,'page',requested_page,'pageSize',20);
END $$;
REVOKE ALL ON FUNCTION public.read_partner_operations(text,integer,integer,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.read_partner_operations(text,integer,integer,text) TO authenticated;
CREATE OR REPLACE FUNCTION public.guard_partner_application() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE req public.partner_requirements; k text; item jsonb; t numeric;
BEGIN
  IF TG_OP='UPDATE' AND EXISTS(SELECT 1 FROM public.partner_workspace_context c WHERE c.transaction_id=txid_current() AND c.application_id=OLD.id) THEN
    IF OLD.user_id IS DISTINCT FROM auth.uid() OR OLD.status<>'approved' OR NOT public.partner_has_role(OLD.kind) OR
      NEW.id<>OLD.id OR NEW.user_id<>OLD.user_id OR NEW.kind<>OLD.kind OR NEW.data IS DISTINCT FROM OLD.data OR NEW.step<>OLD.step OR NEW.status<>OLD.status OR
      NEW.approved_at IS DISTINCT FROM OLD.approved_at OR NEW.approved_by IS DISTINCT FROM OLD.approved_by OR NEW.submitted_at IS DISTINCT FROM OLD.submitted_at THEN
      RAISE EXCEPTION 'Invalid workspace operation' USING ERRCODE='42501';
    END IF;
    NEW.version:=OLD.version+1; NEW.created_at:=OLD.created_at; NEW.updated_at:=now(); RETURN NEW;
  END IF;
  IF TG_OP='UPDATE' AND EXISTS(SELECT 1 FROM public.partner_review_context c
    WHERE c.transaction_id=txid_current() AND c.application_id=OLD.id AND c.actor_id=auth.uid()) THEN
    IF NOT public.is_partner_admin() OR OLD.user_id=auth.uid() OR
      NEW.id<>OLD.id OR NEW.user_id<>OLD.user_id OR NEW.kind<>OLD.kind OR
      NEW.data IS DISTINCT FROM OLD.data OR NEW.step<>OLD.step OR NEW.submitted_at IS DISTINCT FROM OLD.submitted_at THEN
      RAISE EXCEPTION 'Invalid review operation' USING ERRCODE='42501';
    END IF;
    NEW.version:=OLD.version+1; NEW.created_at:=OLD.created_at; NEW.updated_at:=now(); RETURN NEW;
  END IF;
  IF TG_OP='INSERT' THEN
    NEW.approved_at:=NULL; NEW.approved_by:=NULL;
  ELSIF auth.role() IS DISTINCT FROM 'service_role' AND
    (NEW.approved_at IS DISTINCT FROM OLD.approved_at OR NEW.approved_by IS DISTINCT FROM OLD.approved_by) THEN
    RAISE EXCEPTION 'Approval metadata is server controlled' USING ERRCODE='42501';
  END IF;
  IF TG_OP='INSERT' THEN
    IF NEW.user_id IS DISTINCT FROM auth.uid() OR NEW.status<>'draft' OR NEW.submitted_at IS NOT NULL THEN
      RAISE EXCEPTION 'Applications must start as your own draft';
    END IF;
    NEW.version:=1; NEW.created_at:=now();
  ELSE
    IF NEW.user_id IS DISTINCT FROM OLD.user_id OR NEW.id<>OLD.id OR NEW.kind<>OLD.kind THEN RAISE EXCEPTION 'Application identity cannot change'; END IF;
    IF auth.role() IS DISTINCT FROM 'service_role' THEN
      IF OLD.user_id IS DISTINCT FROM auth.uid() OR OLD.status NOT IN ('draft','information_required','rejected') OR NEW.status NOT IN (OLD.status,'pending') THEN
        RAISE EXCEPTION 'This application cannot be edited or approved by the applicant';
      END IF;
      IF NEW.submitted_at IS DISTINCT FROM OLD.submitted_at AND NEW.status<>'pending' THEN RAISE EXCEPTION 'Submission date is server controlled'; END IF;
    END IF;
    NEW.version:=OLD.version+1; NEW.created_at:=OLD.created_at;
  END IF;
  IF NEW.status='pending' AND (TG_OP='INSERT' OR OLD.status<>'pending') THEN
    SELECT * INTO req FROM public.partner_requirements WHERE kind=NEW.kind;
    FOREACH k IN ARRAY req.required_fields LOOP
      IF NEW.data->>k IS NULL OR btrim(NEW.data->>k) IN ('','[]') THEN RAISE EXCEPTION 'Required field: %',k; END IF;
      IF k NOT IN ('connectors','vehicles','days','chargers') AND jsonb_typeof(NEW.data->k)<>'string' THEN RAISE EXCEPTION 'Invalid field type: %',k; END IF;
    END LOOP;
    IF NEW.data->>'country' IS DISTINCT FROM req.country THEN RAISE EXCEPTION 'This country is not configured for onboarding'; END IF;
    FOREACH k IN ARRAY req.required_documents LOOP
      IF NOT EXISTS(SELECT 1 FROM public.verification_documents WHERE application_id=NEW.id AND kind=k) THEN RAISE EXCEPTION 'Required document: %',k; END IF;
    END LOOP;
    IF req.policy_version='unconfigured' OR NOT (req.policies ?& ARRAY['terms','privacy','safety','commission','cancellation']) THEN RAISE EXCEPTION 'Partner policies are not configured'; END IF;
    IF NEW.data->>'policyVersion' IS DISTINCT FROM req.policy_version OR NEW.data->'acceptedPolicies' IS DISTINCT FROM 'true'::jsonb OR NEW.data->'privacyConsent' IS DISTINCT FROM 'true'::jsonb THEN RAISE EXCEPTION 'Accept the current policies and private-data consent'; END IF;
    FOREACH k IN ARRAY ARRAY['latitude','longitude'] LOOP
      IF NEW.data->>k !~ '^[+-]?([0-9]+([.][0-9]*)?|[.][0-9]+)([eE][+-]?[0-9]+)?$' THEN RAISE EXCEPTION 'Invalid coordinate: %',k; END IF;
    END LOOP;
    IF (NEW.data->>'latitude')::numeric NOT BETWEEN -90 AND 90 OR (NEW.data->>'longitude')::numeric NOT BETWEEN -180 AND 180 THEN RAISE EXCEPTION 'Invalid map coordinates'; END IF;
    IF NEW.data->>'openTime' !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' OR NEW.data->>'closeTime' !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$' THEN RAISE EXCEPTION 'Choose valid opening and closing times'; END IF;
    IF NEW.kind='host' THEN
      FOREACH k IN ARRAY ARRAY['power','ports','priceKwh','minDuration','maxDuration'] LOOP
        IF NEW.data->>k !~ '^[0-9]+([.][0-9]+)?$' THEN RAISE EXCEPTION 'Invalid number: %',k; END IF;
      END LOOP;
      IF NEW.data->>'ports' !~ '^[1-9][0-9]*$' OR NEW.data->>'chargingType' NOT IN ('AC','DC') THEN RAISE EXCEPTION 'Invalid equipment'; END IF;
      FOREACH k IN ARRAY ARRAY['connectors','vehicles','days'] LOOP
        IF jsonb_typeof(NEW.data->k)<>'array' OR jsonb_array_length(NEW.data->k)<1 THEN RAISE EXCEPTION 'Choose supported values: %',k; END IF;
      END LOOP;
      IF EXISTS(SELECT 1 FROM jsonb_array_elements_text(NEW.data->'connectors') v WHERE v NOT IN ('Type 1','Type 2','CCS1','CCS2','CHAdeMO','GB/T','NACS')) THEN RAISE EXCEPTION 'Unsupported connector'; END IF;
      IF EXISTS(SELECT 1 FROM jsonb_array_elements_text(NEW.data->'days') v WHERE v NOT IN ('Mon','Tue','Wed','Thu','Fri','Sat','Sun')) THEN RAISE EXCEPTION 'Unsupported availability day'; END IF;
      IF (NEW.data->>'power')::numeric<=0 OR (NEW.data->>'ports')::numeric<1 OR (NEW.data->>'priceKwh')::numeric<0 OR (NEW.data->>'minDuration')::numeric<=0 OR (NEW.data->>'maxDuration')::numeric<(NEW.data->>'minDuration')::numeric THEN RAISE EXCEPTION 'Invalid charger or pricing configuration'; END IF;
    ELSE
      IF jsonb_typeof(NEW.data->'chargers')<>'array' OR jsonb_array_length(NEW.data->'chargers') NOT BETWEEN 1 AND 20 THEN RAISE EXCEPTION 'Add at least one charging unit'; END IF;
      IF (SELECT count(DISTINCT btrim(u->>'serial')) FROM jsonb_array_elements(NEW.data->'chargers') u)<>jsonb_array_length(NEW.data->'chargers') THEN
        RAISE EXCEPTION 'Charging units must have unique serial numbers';
      END IF;
      FOR item IN SELECT * FROM jsonb_array_elements(NEW.data->'chargers') LOOP
        FOREACH k IN ARRAY ARRAY['name','manufacturer','model','serial','chargingType','connectors','power','ports','price'] LOOP
          IF item->>k IS NULL OR btrim(item->>k) IN ('','[]') THEN RAISE EXCEPTION 'Incomplete charging unit: %',k; END IF;
        END LOOP;
        FOREACH k IN ARRAY ARRAY['power','ports','price'] LOOP
          IF item->>k !~ '^[0-9]+([.][0-9]+)?$' THEN RAISE EXCEPTION 'Invalid charger number: %',k; END IF;
        END LOOP;
        IF item->>'ports' !~ '^[1-9][0-9]*$' OR item->>'chargingType' NOT IN ('AC','DC') OR jsonb_typeof(item->'connectors')<>'array' OR jsonb_array_length(item->'connectors')<1 THEN RAISE EXCEPTION 'Invalid charger specifications'; END IF;
        IF EXISTS(SELECT 1 FROM jsonb_array_elements_text(item->'connectors') v WHERE v NOT IN ('Type 1','Type 2','CCS1','CCS2','CHAdeMO','GB/T','NACS')) THEN RAISE EXCEPTION 'Unsupported charger connector'; END IF;
        IF NOT EXISTS(SELECT 1 FROM public.verification_documents WHERE application_id=NEW.id AND kind='chargerPhoto' AND unit_serial=item->>'serial') THEN RAISE EXCEPTION 'Upload a photograph for each charging unit'; END IF;
        IF (item->>'power')::numeric<=0 OR (item->>'ports')::numeric<1 OR (item->>'price')::numeric<0 THEN RAISE EXCEPTION 'Invalid charging unit pricing/power'; END IF;
      END LOOP;
    END IF;
    NEW.submitted_at:=now();
  END IF;
  NEW.updated_at:=now(); RETURN NEW;
END $$;


CREATE OR REPLACE FUNCTION public.review_partner_application(
  application uuid, expected_version integer, decision text, feedback text,
  asset uuid DEFAULT NULL, safety boolean DEFAULT false
) RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE a public.partner_applications; r public.partner_asset_reviews; target_role text; next_status text; new_version integer;
BEGIN
  IF NOT public.is_partner_admin() THEN RAISE EXCEPTION 'Administrator access required' USING ERRCODE='42501'; END IF;
  SELECT * INTO a FROM public.partner_applications WHERE id=application FOR UPDATE;
  IF a.id IS NULL THEN RAISE EXCEPTION 'Application not found' USING ERRCODE='P0002'; END IF;
  IF a.user_id=auth.uid() THEN RAISE EXCEPTION 'Another administrator must review your application' USING ERRCODE='42501'; END IF;
  IF expected_version IS DISTINCT FROM a.version THEN RAISE EXCEPTION 'Application changed. Reload before reviewing.' USING ERRCODE='40001'; END IF;
  feedback:=btrim(feedback);
  IF feedback IS NULL OR length(feedback) NOT BETWEEN 3 AND 4000 THEN RAISE EXCEPTION 'Provide a reason or note (3–4000 characters)' USING ERRCODE='22023'; END IF;
  IF a.status='draft' THEN RAISE EXCEPTION 'Drafts cannot be reviewed' USING ERRCODE='22023'; END IF;
  INSERT INTO public.partner_review_context VALUES(txid_current(),a.id,auth.uid());
  IF decision IN ('approve_asset','reject_asset') THEN
    IF a.status NOT IN ('pending','under_review','approved') THEN RAISE EXCEPTION 'Asset review is unavailable in this state' USING ERRCODE='22023'; END IF;
    SELECT * INTO r FROM public.partner_asset_reviews WHERE id=asset AND application_id=a.id FOR UPDATE;
    IF r.id IS NULL THEN RAISE EXCEPTION 'Verification item not found' USING ERRCODE='P0002'; END IF;
    IF r.kind='charger' AND a.kind='station' AND r.unit_key NOT LIKE 'workspace:%' AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(a.data->'chargers') u WHERE u->>'serial'=r.unit_key) THEN
      RAISE EXCEPTION 'This charging unit is no longer in the application' USING ERRCODE='22023';
    END IF;
    IF decision='approve_asset' AND safety IS DISTINCT FROM true THEN RAISE EXCEPTION 'Confirm the safety review before approval' USING ERRCODE='22023'; END IF;
    UPDATE public.partner_asset_reviews SET status=CASE WHEN decision='approve_asset' THEN 'approved' ELSE 'rejected' END,
      safety_verified=(decision='approve_asset'),reviewed_by=auth.uid(),reviewed_at=now() WHERE id=r.id;
    INSERT INTO public.partner_review_audit(application_id,actor_id,action,target_id,previous_state,next_state,message)
    VALUES(a.id,auth.uid(),decision,r.id,jsonb_build_object('status',r.status,'safety_verified',r.safety_verified),
      jsonb_build_object('status',CASE WHEN decision='approve_asset' THEN 'approved' ELSE 'rejected' END,'safety_verified',decision='approve_asset'),feedback);
    INSERT INTO public.partner_application_events(application_id,status,message)
    VALUES(a.id,a.status,CASE WHEN r.kind='location' THEN 'Location review: ' ELSE 'Charger review: ' END || feedback);
  ELSIF decision='note' THEN
    INSERT INTO public.partner_review_audit(application_id,actor_id,action,message) VALUES(a.id,auth.uid(),'note',feedback);
  ELSE
    next_status:=decision;
    IF NOT ((a.status IN ('pending','under_review') AND next_status IN ('under_review','information_required','approved','rejected') AND a.status<>next_status)
      OR (a.status='approved' AND next_status='suspended') OR (a.status='suspended' AND next_status='approved')) THEN
      RAISE EXCEPTION 'Invalid application transition' USING ERRCODE='22023';
    END IF;
    target_role:=CASE WHEN a.kind='host' THEN 'host' ELSE 'station_operator' END;
    IF next_status='approved' THEN
      -- Lock any prior role row and assign only this partner role. Never grant admin.
      INSERT INTO public.user_roles(user_id,role,granted_by) VALUES(a.user_id,target_role,auth.uid())
      ON CONFLICT(user_id,role) DO UPDATE SET revoked_at=NULL,granted_at=now(),granted_by=auth.uid();
    ELSIF next_status='suspended' THEN
      UPDATE public.user_roles SET revoked_at=now() WHERE user_id=a.user_id AND role=target_role AND revoked_at IS NULL;
    END IF;
    INSERT INTO public.partner_review_audit(application_id,actor_id,action,previous_state,next_state,message)
    VALUES(a.id,auth.uid(),decision,jsonb_build_object('status',a.status),jsonb_build_object('status',next_status,'role',target_role),feedback);
    INSERT INTO public.partner_application_events(application_id,status,message) VALUES(a.id,next_status,feedback);
  END IF;
  UPDATE public.partner_applications SET status=coalesce(next_status,a.status),
    approved_at=CASE WHEN next_status='approved' THEN now() ELSE approved_at END,
    approved_by=CASE WHEN next_status='approved' THEN auth.uid() ELSE approved_by END
  WHERE id=a.id RETURNING version INTO new_version;
  DELETE FROM public.partner_review_context WHERE transaction_id=txid_current();
  RETURN new_version;
END $$;
REVOKE ALL ON FUNCTION public.review_partner_application(uuid,integer,text,text,uuid,boolean) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.review_partner_application(uuid,integer,text,text,uuid,boolean) TO authenticated;



CREATE OR REPLACE FUNCTION public.seed_partner_workspace(application uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE a public.partner_applications; item public.partner_asset_reviews; location uuid; payload jsonb; unit jsonb;
BEGIN
 SELECT * INTO a FROM public.partner_applications WHERE id=application AND status='approved';
 IF a.id IS NULL THEN RETURN; END IF;
 SELECT id INTO location FROM public.partner_workspace_resources WHERE application_id=a.id AND resource_type='location' ORDER BY created_at LIMIT 1;
 IF location IS NOT NULL THEN RETURN; END IF;
 SELECT * INTO item FROM public.partner_asset_reviews WHERE application_id=a.id AND kind='location' AND unit_key='location';
 IF item.id IS NULL THEN RETURN; END IF;
 payload:=jsonb_build_object('name',coalesce(a.data->>'listingName',a.data->>'stationName'),'address',a.data->>'address','city',coalesce(a.data->>'city',''),'latitude',a.data->>'latitude','longitude',a.data->>'longitude','accessInstructions',coalesce(a.data->>'accessInstructions',''),'parkingInstructions',coalesce(a.data->>'parkingInstructions',''),'amenities',coalesce(a.data->'amenities','[]'::jsonb));
 INSERT INTO public.partner_workspace_resources(application_id,owner_id,partner_kind,resource_type,review_id,data)
 VALUES(a.id,a.user_id,a.kind,'location',item.id,payload) RETURNING id INTO location;
 FOR item IN SELECT * FROM public.partner_asset_reviews WHERE application_id=a.id AND kind='charger' AND unit_key NOT LIKE 'workspace:%' LOOP
  unit:=item.snapshot;
  payload:=jsonb_build_object('name',coalesce(unit->>'name',a.data->>'listingName','Charger'),'manufacturer',unit->>'manufacturer','model',unit->>'model','serial',coalesce(unit->>'serial','host'),'chargingType',unit->>'chargingType','connectors',unit->'connectors','power',unit->>'power','ports',unit->>'ports','price',coalesce(unit->>'price',unit->>'priceKwh'));
  INSERT INTO public.partner_workspace_resources(application_id,owner_id,partner_kind,resource_type,parent_id,review_id,data)
  VALUES(a.id,a.user_id,a.kind,'charger',location,item.id,payload);
 END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.seed_partner_workspace(uuid) FROM PUBLIC;
CREATE OR REPLACE FUNCTION public.seed_approved_partner_workspace() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NEW.status='approved' AND OLD.status IS DISTINCT FROM NEW.status THEN PERFORM public.seed_partner_workspace(NEW.id); END IF; RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.seed_approved_partner_workspace() FROM PUBLIC;
DROP TRIGGER IF EXISTS seed_approved_partner_workspace ON public.partner_applications;
CREATE TRIGGER seed_approved_partner_workspace AFTER UPDATE ON public.partner_applications FOR EACH ROW EXECUTE FUNCTION public.seed_approved_partner_workspace();
DO $$ DECLARE a record; BEGIN
 FOR a IN SELECT id FROM public.partner_applications WHERE status='approved' LOOP PERFORM public.seed_partner_workspace(a.id); END LOOP;
END $$;
CREATE OR REPLACE FUNCTION public.audit_partner_workspace_photo(photo uuid,application uuid) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NOT public.is_partner_admin() THEN RAISE EXCEPTION 'Administrator access required' USING ERRCODE='42501'; END IF;
 IF NOT EXISTS(SELECT 1 FROM public.partner_resource_photos p JOIN public.partner_workspace_resources r ON r.id=p.resource_id WHERE p.id=photo AND r.application_id=application) THEN RAISE EXCEPTION 'Photo not found' USING ERRCODE='P0002'; END IF;
 INSERT INTO public.partner_review_audit(application_id,actor_id,action,target_id,message) VALUES(application,auth.uid(),'workspace_photo_preview',photo,'Requested a short-lived resource photograph link');
END $$;
REVOKE ALL ON FUNCTION public.audit_partner_workspace_photo(uuid,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.audit_partner_workspace_photo(uuid,uuid) TO authenticated;


CREATE OR REPLACE FUNCTION public.read_partner_calendar_bookings(partner_kind text,station integer,starts timestamptz,ends timestamptz)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE rows jsonb; total integer;
BEGIN
 IF NOT public.partner_owns_station(station,partner_kind) THEN RAISE EXCEPTION 'Calendar access denied' USING ERRCODE='42501'; END IF;
 IF starts IS NULL OR ends IS NULL OR ends<=starts OR ends-starts>interval '32 days' THEN RAISE EXCEPTION 'Choose a calendar month' USING ERRCODE='22023'; END IF;
 SELECT count(*) INTO total FROM public.bookings b WHERE b.station_id=station AND b.start_time<ends AND b.end_time>starts AND upper(b.status) IN ('CONFIRMED','REQUESTED','ACTIVE');
 SELECT coalesce(jsonb_agg(row_to_json(items)),'[]') INTO rows FROM (
  SELECT b.id,b.station_id,b.connector_id,b.start_time,b.end_time,b.status FROM public.bookings b
  WHERE b.station_id=station AND b.start_time<ends AND b.end_time>starts AND upper(b.status) IN ('CONFIRMED','REQUESTED','ACTIVE') ORDER BY b.start_time,b.id LIMIT 500
 ) items;
 RETURN jsonb_build_object('bookings',rows,'hasMore',total>500,'total',total);
END $$;
REVOKE ALL ON FUNCTION public.read_partner_calendar_bookings(text,integer,timestamptz,timestamptz) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.read_partner_calendar_bookings(text,integer,timestamptz,timestamptz) TO authenticated;

COMMIT;
