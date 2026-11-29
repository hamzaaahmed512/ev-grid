BEGIN;
-- Legacy Supabase schemas may predate vehicle-linked reservations. Existing bookings remain valid.
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS vehicle_id integer REFERENCES public.vehicles(id);
-- Additive fixture support. Real accounts are created exclusively through Supabase Auth Admin API.
CREATE TABLE IF NOT EXISTS public.charging_sessions (
    id SERIAL PRIMARY KEY,

    -- Foreign Key: target connector being charged at
    connector_id INTEGER NOT NULL REFERENCES public.connectors(id) ON DELETE CASCADE,

    -- Foreign Key: associated booking (nullable for walk-in / immediate sessions)
    booking_id INTEGER REFERENCES public.bookings(id) ON DELETE SET NULL,

    -- Foreign Key: user who initiated the session (nullable for walk-in or anonymous sessions)
    user_id INTEGER REFERENCES public.users(id) ON DELETE SET NULL,

    -- Lifecycle status of the charging session
    status VARCHAR(20) NOT NULL DEFAULT 'ACTIVE'
        CONSTRAINT chk_charging_sessions_status CHECK (status IN ('ACTIVE', 'COMPLETED', 'FAULTED')),

    -- Session timestamps
    started_at TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT CURRENT_TIMESTAMP,
    ended_at TIMESTAMP WITH TIME ZONE,

    -- Battery state of charge (percentage 0.00% to 100.00%)
    soc_start DECIMAL(5, 2)
        CONSTRAINT chk_charging_sessions_soc_start CHECK (soc_start IS NULL OR (soc_start >= 0.00 AND soc_start <= 100.00)),
    soc_end DECIMAL(5, 2)
        CONSTRAINT chk_charging_sessions_soc_end CHECK (soc_end IS NULL OR (soc_end >= 0.00 AND soc_end <= 100.00)),

    -- Energy delivered in kilowatt-hours (accumulated via METER telemetry)
    kwh_delivered DECIMAL(8, 4) NOT NULL DEFAULT 0.0000
        CONSTRAINT chk_charging_sessions_kwh CHECK (kwh_delivered >= 0.0000),

    -- Peak active power observed during this session in kW
    peak_power_kw DECIMAL(6, 2) NOT NULL DEFAULT 0.00
        CONSTRAINT chk_charging_sessions_peak_power CHECK (peak_power_kw >= 0.00),

    -- Financial settlement amount in PKR
    cost DECIMAL(10, 2) NOT NULL DEFAULT 0.00
        CONSTRAINT chk_charging_sessions_cost CHECK (cost >= 0.00),

    -- Final stop reason (e.g. 'EV_DISCONNECTED', 'FULL_BATTERY', 'REMOTE_STOP', 'LOCAL_STOP', 'FAULT')
    stop_reason VARCHAR(100),

    -- Audit timestamps
    created_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP WITH TIME ZONE DEFAULT CURRENT_TIMESTAMP
);


CREATE UNIQUE INDEX IF NOT EXISTS testing_one_active_session ON public.charging_sessions(connector_id) WHERE status='ACTIVE';
CREATE TABLE IF NOT EXISTS public.testing_datasets(id uuid PRIMARY KEY,label text NOT NULL,project_ref text NOT NULL,state text NOT NULL DEFAULT 'empty',created_at timestamptz NOT NULL DEFAULT now(),seeded_at timestamptz);
CREATE TABLE IF NOT EXISTS public.testing_accounts(user_id uuid PRIMARY KEY REFERENCES auth.users(id),dataset_id uuid NOT NULL REFERENCES public.testing_datasets(id),account_key text NOT NULL,email text NOT NULL UNIQUE);
CREATE TABLE IF NOT EXISTS public.testing_records(dataset_id uuid NOT NULL REFERENCES public.testing_datasets(id),table_name text NOT NULL,record_id text NOT NULL,PRIMARY KEY(table_name,record_id));
CREATE TABLE IF NOT EXISTS public.testing_context(transaction_id bigint PRIMARY KEY,dataset_id uuid NOT NULL,booking_id integer,operation text NOT NULL);
REVOKE ALL ON public.testing_datasets,public.testing_accounts,public.testing_records,public.testing_context FROM PUBLIC,anon,authenticated;
ALTER TABLE public.testing_datasets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.testing_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.testing_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.testing_context ENABLE ROW LEVEL SECURITY;
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['partner_applications','partner_workspace_resources','partner_asset_reviews','partner_review_audit','partner_application_events','stations','connectors','partner_calendars','bookings','charging_sessions','station_reviews','marketplace_ledger','platform_notifications','marketplace_audit','vehicles'] LOOP
  EXECUTE format('ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS testing_dataset_id uuid REFERENCES public.testing_datasets(id)',t);
 END LOOP;
END $$;

ALTER TABLE public.charging_sessions ADD COLUMN IF NOT EXISTS is_simulated boolean NOT NULL DEFAULT false;
CREATE TABLE IF NOT EXISTS public.organizations(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),owner_id uuid NOT NULL REFERENCES auth.users(id),name text NOT NULL CHECK(length(name) BETWEEN 1 AND 150),testing_dataset_id uuid REFERENCES public.testing_datasets(id),created_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS public.organization_members(organization_id uuid NOT NULL REFERENCES public.organizations(id),user_id uuid NOT NULL REFERENCES auth.users(id),role text NOT NULL CHECK(role IN ('owner','station_manager','technician','finance','support')),status text NOT NULL DEFAULT 'invited' CHECK(status IN ('invited','active','revoked')),created_at timestamptz NOT NULL DEFAULT now(),PRIMARY KEY(organization_id,user_id));
ALTER TABLE public.stations ADD COLUMN IF NOT EXISTS organization_id uuid REFERENCES public.organizations(id);
CREATE TABLE IF NOT EXISTS public.partner_booking_preferences(resource_id uuid PRIMARY KEY REFERENCES public.partner_workspace_resources(id),mode text NOT NULL CHECK(mode IN ('instant','manual')),min_minutes integer NOT NULL DEFAULT 30 CHECK(min_minutes BETWEEN 1 AND 1440),max_minutes integer NOT NULL DEFAULT 180 CHECK(max_minutes BETWEEN min_minutes AND 1440));
CREATE TABLE IF NOT EXISTS public.simulated_payout_requests(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),partner_id uuid NOT NULL REFERENCES auth.users(id),amount_minor bigint NOT NULL CHECK(amount_minor BETWEEN 1 AND 1000000000),status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),request_key text NOT NULL,reason text,reviewed_by uuid REFERENCES auth.users(id),created_at timestamptz NOT NULL DEFAULT now(),testing_dataset_id uuid REFERENCES public.testing_datasets(id),UNIQUE(partner_id,request_key));
ALTER TABLE public.organizations ENABLE ROW LEVEL SECURITY; ALTER TABLE public.organization_members ENABLE ROW LEVEL SECURITY; ALTER TABLE public.partner_booking_preferences ENABLE ROW LEVEL SECURITY; ALTER TABLE public.simulated_payout_requests ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.organizations,public.organization_members,public.partner_booking_preferences,public.simulated_payout_requests FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.organizations,public.organization_members,public.partner_booking_preferences,public.simulated_payout_requests TO authenticated;
CREATE OR REPLACE FUNCTION public.organization_access(org uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$ SELECT EXISTS(SELECT 1 FROM public.organizations WHERE id=org AND owner_id=auth.uid()) OR EXISTS(SELECT 1 FROM public.organization_members WHERE organization_id=org AND user_id=auth.uid() AND status='active') $$;
REVOKE ALL ON FUNCTION public.organization_access(uuid) FROM PUBLIC; GRANT EXECUTE ON FUNCTION public.organization_access(uuid) TO authenticated;
DROP POLICY IF EXISTS organization_read ON public.organizations; CREATE POLICY organization_read ON public.organizations FOR SELECT TO authenticated USING(public.organization_access(id));
DROP POLICY IF EXISTS organization_member_read ON public.organization_members; CREATE POLICY organization_member_read ON public.organization_members FOR SELECT TO authenticated USING(public.organization_access(organization_id));
DROP POLICY IF EXISTS preference_owner_read ON public.partner_booking_preferences; CREATE POLICY preference_owner_read ON public.partner_booking_preferences FOR SELECT TO authenticated USING(EXISTS(SELECT 1 FROM public.partner_workspace_resources r WHERE r.id=resource_id AND r.owner_id=auth.uid()));
DROP POLICY IF EXISTS payout_owner_read ON public.simulated_payout_requests; CREATE POLICY payout_owner_read ON public.simulated_payout_requests FOR SELECT TO authenticated USING(partner_id=auth.uid() OR public.is_partner_admin());
ALTER TABLE public.charging_sessions ENABLE ROW LEVEL SECURITY;
GRANT SELECT ON public.charging_sessions TO authenticated;
DROP POLICY IF EXISTS testing_sessions_read ON public.charging_sessions;
CREATE POLICY testing_sessions_read ON public.charging_sessions FOR SELECT TO authenticated USING(user_id IN (SELECT id FROM public.users WHERE supabase_uid=auth.uid()) OR EXISTS(SELECT 1 FROM public.connectors c WHERE c.id=connector_id AND (public.partner_owns_station(c.station_id,'host') OR public.partner_owns_station(c.station_id,'station'))));
-- Extend existing lifecycle checks without discarding any existing accepted status values.
DO $$ DECLARE c record; BEGIN
 FOR c IN SELECT conname,pg_get_constraintdef(oid) definition FROM pg_constraint WHERE conrelid='public.bookings'::regclass AND contype='c' AND pg_get_constraintdef(oid) LIKE '%status%' LOOP
  IF c.definition NOT LIKE '%REQUESTED%' THEN
   EXECUTE format('ALTER TABLE public.bookings DROP CONSTRAINT %I',c.conname);
   EXECUTE format('ALTER TABLE public.bookings ADD CONSTRAINT %I CHECK ((%s) OR status IN (''REQUESTED'',''IN_PROGRESS''))',c.conname,substring(c.definition FROM 7));
  END IF;
 END LOOP;
END $$;

CREATE OR REPLACE FUNCTION public.tag_testing_record() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE dataset uuid; requested uuid; row jsonb:=to_jsonb(NEW); source text;
BEGIN
 requested:=(row->>'testing_dataset_id')::uuid;
 IF TG_TABLE_NAME='partner_applications' THEN
  IF TG_OP='UPDATE' AND requested IS NOT DISTINCT FROM OLD.testing_dataset_id THEN RETURN NEW; END IF;
  IF requested IS NOT NULL AND auth.role() IS DISTINCT FROM 'service_role' THEN RAISE EXCEPTION 'Test provenance is server controlled' USING ERRCODE='42501'; END IF;
  IF requested IS NOT NULL AND NOT EXISTS(SELECT 1 FROM public.testing_accounts WHERE user_id=NEW.user_id AND dataset_id=requested) THEN RAISE EXCEPTION 'Test account association required' USING ERRCODE='42501'; END IF; RETURN NEW;
 ELSIF TG_TABLE_NAME IN ('partner_workspace_resources','partner_asset_reviews','partner_review_audit','partner_application_events') THEN SELECT testing_dataset_id INTO dataset FROM public.partner_applications WHERE id=(row->>'application_id')::uuid;
 ELSIF TG_TABLE_NAME='vehicles' THEN
  SELECT c.dataset_id INTO dataset FROM public.testing_context c JOIN public.users u ON u.id=NEW.user_id JOIN public.testing_accounts a ON a.user_id=u.supabase_uid AND a.dataset_id=c.dataset_id WHERE c.transaction_id=txid_current() AND c.operation='seed';
 ELSIF TG_TABLE_NAME='stations' THEN SELECT testing_dataset_id INTO dataset FROM public.partner_workspace_resources WHERE id=NEW.partner_location_id;
 ELSIF TG_TABLE_NAME='connectors' THEN SELECT testing_dataset_id INTO dataset FROM public.stations WHERE id=NEW.station_id;
 ELSIF TG_TABLE_NAME='partner_calendars' THEN
  SELECT testing_dataset_id INTO dataset FROM public.partner_workspace_resources WHERE id=NEW.resource_id;
  IF dataset IS NULL THEN SELECT testing_dataset_id INTO dataset FROM public.stations WHERE id=NEW.station_id; END IF;
 ELSIF TG_TABLE_NAME='bookings' THEN
  SELECT s.testing_dataset_id INTO dataset FROM public.stations s JOIN public.users u ON u.id=NEW.user_id JOIN public.testing_accounts a ON a.user_id=u.supabase_uid AND a.dataset_id=s.testing_dataset_id WHERE s.id=NEW.station_id;
 ELSIF TG_TABLE_NAME IN ('station_reviews','charging_sessions') THEN
  SELECT testing_dataset_id INTO dataset FROM public.bookings WHERE id=(row->>'booking_id')::integer;
  IF TG_TABLE_NAME='charging_sessions' AND row->>'is_simulated' IS DISTINCT FROM 'true' THEN dataset:=NULL; END IF;
 ELSIF TG_TABLE_NAME='marketplace_ledger' AND (row->>'sandbox')::boolean THEN
  SELECT dataset_id INTO dataset FROM public.testing_accounts WHERE user_id=NEW.partner_id;
 ELSIF TG_TABLE_NAME='platform_notifications' THEN
  source:=split_part(NEW.event_key,':',2);
  IF NEW.event_key LIKE 'testing:%' THEN SELECT dataset_id INTO dataset FROM public.testing_accounts WHERE user_id=NEW.user_id;
  ELSIF source ~ '^[0-9]+$' THEN
   IF NEW.event_key LIKE 'application:%' THEN SELECT a.testing_dataset_id INTO dataset FROM public.partner_application_events a WHERE a.id=source::bigint;
   ELSIF NEW.event_key LIKE 'booking:%' OR NEW.event_key LIKE 'reminder:%' THEN SELECT b.testing_dataset_id INTO dataset FROM public.bookings b WHERE b.id=source::integer;
   ELSIF NEW.event_key LIKE 'review:%' OR NEW.event_key LIKE 'reply:%' THEN SELECT r.testing_dataset_id INTO dataset FROM public.station_reviews r WHERE r.id=source::bigint;
   ELSIF NEW.event_key LIKE 'sandbox-ledger:%' THEN SELECT l.testing_dataset_id INTO dataset FROM public.marketplace_ledger l WHERE l.id=source::bigint;
   END IF;
  END IF;
 ELSIF TG_TABLE_NAME='marketplace_audit' THEN
  IF auth.role()='service_role' AND requested IS NOT NULL THEN dataset:=requested; END IF;
 END IF;
 IF requested IS NOT NULL AND requested IS DISTINCT FROM dataset THEN RAISE EXCEPTION 'Invalid test-data association' USING ERRCODE='42501'; END IF;
 IF TG_OP='UPDATE' AND OLD.testing_dataset_id IS DISTINCT FROM dataset THEN RAISE EXCEPTION 'Test provenance cannot change' USING ERRCODE='42501'; END IF;
 NEW.testing_dataset_id:=dataset; RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.tag_testing_record() FROM PUBLIC;
DO $$ DECLARE t text; BEGIN
 FOREACH t IN ARRAY ARRAY['partner_applications','partner_workspace_resources','partner_asset_reviews','partner_review_audit','partner_application_events','stations','connectors','partner_calendars','bookings','charging_sessions','station_reviews','marketplace_ledger','platform_notifications','marketplace_audit','vehicles'] LOOP
  EXECUTE format('DROP TRIGGER IF EXISTS testing_provenance ON public.%I',t);
  EXECUTE format('CREATE TRIGGER testing_provenance BEFORE INSERT OR UPDATE ON public.%I FOR EACH ROW EXECUTE FUNCTION public.tag_testing_record()',t);
 END LOOP;
END $$;
CREATE OR REPLACE FUNCTION public.testing_claims(uid uuid,role_name text) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 PERFORM set_config('request.jwt.claim.sub',coalesce(uid::text,''),true);PERFORM set_config('request.jwt.claim.role',role_name,true);
 PERFORM set_config('request.jwt.claims',jsonb_build_object('sub',uid,'role',role_name)::text,true);
 -- Also supports the isolated PostgreSQL test adapter.
 PERFORM set_config('request.uid',coalesce(uid::text,''),true);PERFORM set_config('request.role',role_name,true);
END $$;
REVOKE ALL ON FUNCTION public.testing_claims(uuid,text) FROM PUBLIC;
CREATE OR REPLACE FUNCTION public.catalog_booking_preferences(station integer) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT jsonb_build_object('mode',coalesce(p.mode,'instant'),'min_minutes',coalesce(p.min_minutes,1),'max_minutes',coalesce(p.max_minutes,1440)) FROM public.stations s LEFT JOIN public.partner_booking_preferences p ON p.resource_id=s.partner_location_id WHERE s.id=station AND public.catalog_station_visible(s.id)
$$;
REVOKE ALL ON FUNCTION public.catalog_booking_preferences(integer) FROM PUBLIC; GRANT EXECUTE ON FUNCTION public.catalog_booking_preferences(integer) TO anon,authenticated;
CREATE OR REPLACE FUNCTION public.save_booking_preferences(resource uuid,booking_mode text,minimum_minutes integer,maximum_minutes integer) RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE r public.partner_workspace_resources;
BEGIN
 SELECT * INTO r FROM public.partner_workspace_resources WHERE id=resource FOR UPDATE;
 IF r.id IS NULL OR r.resource_type<>'location' OR r.owner_id IS DISTINCT FROM auth.uid() OR NOT public.partner_has_role(r.partner_kind) THEN RAISE EXCEPTION 'Location access denied' USING ERRCODE='42501'; END IF;
 INSERT INTO public.partner_booking_preferences VALUES(r.id,booking_mode,minimum_minutes,maximum_minutes) ON CONFLICT(resource_id) DO UPDATE SET mode=EXCLUDED.mode,min_minutes=EXCLUDED.min_minutes,max_minutes=EXCLUDED.max_minutes;
END $$;
REVOKE ALL ON FUNCTION public.save_booking_preferences(uuid,text,integer,integer) FROM PUBLIC;GRANT EXECUTE ON FUNCTION public.save_booking_preferences(uuid,text,integer,integer) TO authenticated;
CREATE OR REPLACE FUNCTION public.guard_booking_preference() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE p jsonb; duration numeric;
BEGIN
 IF auth.role() IS DISTINCT FROM 'authenticated' THEN RETURN NEW; END IF;
 IF EXISTS(SELECT 1 FROM public.partner_applications WHERE user_id=auth.uid() AND status='suspended') THEN RAISE EXCEPTION 'Suspended accounts cannot reserve' USING ERRCODE='42501'; END IF;
 p:=public.catalog_booking_preferences(NEW.station_id);duration:=extract(epoch FROM NEW.end_time-NEW.start_time)/60;
 IF p IS NOT NULL AND (duration<(p->>'min_minutes')::integer OR duration>(p->>'max_minutes')::integer OR (p->>'mode'='manual' AND NEW.status<>'REQUESTED')) THEN RAISE EXCEPTION 'Use the location booking preferences' USING ERRCODE='23514'; END IF;RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_booking_preference() FROM PUBLIC;
DROP TRIGGER IF EXISTS booking_preference_guard ON public.bookings;CREATE TRIGGER booking_preference_guard BEFORE INSERT ON public.bookings FOR EACH ROW EXECUTE FUNCTION public.guard_booking_preference();
CREATE OR REPLACE FUNCTION public.seed_evgrid_testing_dataset(payload jsonb) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE dataset constant uuid:='b4b4a485-455c-4dba-97f8-5aaba96a10e1';account jsonb;loc jsonb;unit jsonb;required text;data jsonb;units jsonb;owner uuid;administrator uuid;app uuid;location uuid;resource record;legacy integer;station integer;connector integer;vehicle integer;driver_uid uuid;driver_id integer;org uuid;version integer;book integer;payment bigint;energy numeric;gross bigint;fee bigint;week jsonb;start_at timestamptz;end_at timestamptz;state text;idx integer;i integer;min_price numeric;power numeric;ports integer;mode text;before_claims text;before_sub text;before_role text;before_uid text;before_test_role text;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' OR (payload->>'datasetId')::uuid IS DISTINCT FROM dataset OR jsonb_array_length(payload->'accounts')<>17 OR jsonb_array_length(payload->'locations')<>10 OR octet_length(payload::text)>100000 THEN RAISE EXCEPTION 'Explicit service-side dataset setup required' USING ERRCODE='42501'; END IF;
 PERFORM pg_advisory_xact_lock(20261130);
 INSERT INTO public.testing_datasets(id,label,project_ref) VALUES(dataset,'Fictional Lahore testing locations','dfovofvjiirolxsxynqq') ON CONFLICT DO NOTHING;
 IF (SELECT d.state FROM public.testing_datasets d WHERE d.id=dataset)='ready' THEN RETURN jsonb_build_object('alreadySeeded',true,'locations',(SELECT count(*) FROM public.stations WHERE testing_dataset_id=dataset),'bookings',(SELECT count(*) FROM public.bookings WHERE testing_dataset_id=dataset),'reviews',(SELECT count(*) FROM public.station_reviews WHERE testing_dataset_id=dataset)); END IF;
 IF (SELECT count(DISTINCT a->>'email') FROM jsonb_array_elements(payload->'accounts') a)<>17 THEN RAISE EXCEPTION 'Duplicate seed identities' USING ERRCODE='22023'; END IF;
 FOR account IN SELECT * FROM jsonb_array_elements(payload->'accounts') LOOP
  IF account->>'key' NOT IN ('admin','gulberg','dha','johartown','bahria','modeltown','wapdatown','lakecity','askari','valencia','faisaltown','driver1','driver2','pendinghost','pendingstation','rejected','suspended') OR account->>'email' IS DISTINCT FROM (account->>'key')||'@evgrid.example' OR NOT EXISTS(SELECT 1 FROM auth.users u WHERE u.id=(account->>'id')::uuid AND lower(u.email)=account->>'email' AND u.email_confirmed_at IS NOT NULL AND u.raw_app_meta_data->>'evgrid_dataset_id'=dataset::text) THEN RAISE EXCEPTION 'Only explicitly created Auth Admin accounts can be associated' USING ERRCODE='42501'; END IF;
  IF NOT EXISTS(SELECT 1 FROM public.users WHERE supabase_uid=(account->>'id')::uuid) THEN RAISE EXCEPTION 'Apply the trusted identity bridge before seeding' USING ERRCODE='42501'; END IF;
  INSERT INTO public.testing_accounts VALUES((account->>'id')::uuid,dataset,account->>'key',account->>'email') ON CONFLICT(user_id) DO NOTHING;
 END LOOP;
 SELECT user_id INTO administrator FROM public.testing_accounts WHERE account_key='admin' AND dataset_id=dataset;
 IF NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=administrator AND role='admin' AND revoked_at IS NULL) THEN RAISE EXCEPTION 'The requested administrator must have its reviewed admin grant' USING ERRCODE='42501'; END IF;
 before_claims:=current_setting('request.jwt.claims',true);before_sub:=current_setting('request.jwt.claim.sub',true);before_role:=current_setting('request.jwt.claim.role',true);before_uid:=current_setting('request.uid',true);before_test_role:=current_setting('request.role',true);
 INSERT INTO public.testing_context VALUES(txid_current(),dataset,NULL,'seed');
 idx:=0;
 FOR loc IN SELECT * FROM jsonb_array_elements(payload->'locations') LOOP
  SELECT user_id INTO owner FROM public.testing_accounts WHERE dataset_id=dataset AND account_key=loc->>'key';
  IF owner IS NULL OR (idx<5 AND loc->>'kind'<>'station') OR (idx>=5 AND loc->>'kind'<>'host') OR (loc->>'latitude')::numeric NOT BETWEEN 31.2 AND 31.7 OR (loc->>'longitude')::numeric NOT BETWEEN 74.05 AND 74.6 THEN RAISE EXCEPTION 'Invalid Lahore location manifest' USING ERRCODE='22023'; END IF;
  PERFORM public.testing_claims(owner,'service_role');
  data:='{}'::jsonb;
  FOR required IN SELECT unnest(required_fields) FROM public.partner_requirements WHERE kind=loc->>'kind' LOOP data:=data||jsonb_build_object(required,'TEST FIXTURE — no real identity or certificate'); END LOOP;
  units:='[]'::jsonb;i:=0;
  FOR unit IN SELECT * FROM jsonb_array_elements(loc->'units') LOOP
   units:=units||jsonb_build_array(jsonb_build_object('name','Illustrative charging unit '||(i+1),'manufacturer','Fictional test equipment','model','Software simulation','serial','TEST-'||(loc->>'key')||'-'||i,'chargingType',loc->>'chargingType','connectors',jsonb_build_array(unit->>'connector'),'power',loc->>'power','ports',unit->>'ports','price',loc->>'price'));i:=i+1;
  END LOOP;
  data:=data||jsonb_build_object('legalName','Fictional testing applicant','businessName',loc->>'name','listingName','[Demo] '||(loc->>'name'),'stationName','[Demo] '||(loc->>'name'),'city','Lahore','country','Pakistan','province','Punjab','address','Fictional testing area — '||(loc->>'neighborhood')||', Lahore. No residential address.','latitude',loc->>'latitude','longitude',loc->>'longitude','accessInstructions','SIMULATION ONLY. Do not travel to this map marker.','parkingInstructions','Illustrative parking only; no property access is offered.','description',loc->>'description','power',loc->>'power','ports',loc->'units'->0->>'ports','priceKwh',loc->>'price','minDuration','30','maxDuration','180','manufacturer','Fictional test equipment','model','Software simulation','chargingType',loc->>'chargingType','connectors',jsonb_build_array(loc->'units'->0->>'connector'),'vehicles',jsonb_build_array('Car'),'days',jsonb_build_array('Mon','Tue','Wed','Thu','Fri','Sat','Sun'),'openTime','00:00','closeTime','23:59','chargers',units,'demoVerification',true,'neighborhood',loc->>'neighborhood');
  INSERT INTO public.partner_applications(user_id,kind,data,testing_dataset_id) VALUES(owner,loc->>'kind',data,dataset) RETURNING id INTO app;
  -- Explicitly labelled, service-provisioned testing review. No identity/safety documents or legal acceptance are fabricated.
  UPDATE public.partner_applications SET status='under_review',submitted_at=now() WHERE id=app;
  PERFORM public.prepare_partner_assets(app);
  PERFORM public.testing_claims(administrator,'authenticated');
  SELECT a.version INTO version FROM public.partner_applications a WHERE a.id=app;
  PERFORM public.review_partner_application(app,version,'approved','Fictional test fixture approval. Not a real-world identity or electrical safety certification.',NULL,false);
  FOR resource IN SELECT * FROM public.partner_asset_reviews WHERE application_id=app LOOP
   SELECT a.version INTO version FROM public.partner_applications a WHERE a.id=app;
   PERFORM public.review_partner_application(app,version,'approve_asset','Fictional simulation evidence. No real charger or safety certificate is asserted.',resource.id,true);
  END LOOP;
  PERFORM public.testing_claims(owner,'authenticated');
  SELECT id INTO location FROM public.partner_workspace_resources WHERE application_id=app AND resource_type='location';
  SELECT r.version INTO version FROM public.partner_workspace_resources r WHERE r.id=location;
  station:=public.publish_partner_location(location,version,true,NULL);
  week:='[]'::jsonb;
  FOR i IN 0..6 LOOP
   IF loc->>'schedule'<>'selected-days' OR i IN (1,3,5,6) THEN week:=week||jsonb_build_array(jsonb_build_object('day',i,'start',CASE WHEN loc->>'schedule'='24h' THEN '00:00' ELSE '08:00' END,'end',CASE WHEN loc->>'schedule'='24h' THEN '24:00' ELSE '22:00' END)); END IF;
  END LOOP;
  PERFORM public.save_partner_calendar(loc->>'kind',location,NULL,0,week,'[]');
  PERFORM public.save_booking_preferences(location,loc->>'bookingMode',30,180);
  IF loc->>'kind'='station' THEN
   INSERT INTO public.organizations(owner_id,name,testing_dataset_id) VALUES(owner,'[Demo] '||(loc->>'name')||' organization',dataset) RETURNING id INTO org;
   INSERT INTO public.organization_members VALUES(org,owner,'owner','active',now());
   INSERT INTO public.catalog_write_context VALUES(txid_current());UPDATE public.stations SET organization_id=org WHERE id=station;DELETE FROM public.catalog_write_context WHERE transaction_id=txid_current();
  END IF;
  PERFORM public.enqueue_platform_notification(owner,'testing:welcome','Your real account is ready. The associated listing and transactions are fictional testing records.','/notifications');
  idx:=idx+1;
 END LOOP;
 -- Lifecycle applicants retain driver access; no pending/rejected/suspended location is published.
 FOR account IN SELECT * FROM jsonb_array_elements(payload->'accounts') a WHERE a->>'key' IN ('pendinghost','pendingstation','rejected','suspended') LOOP
  owner:=(account->>'id')::uuid;PERFORM public.testing_claims(owner,'service_role');
  INSERT INTO public.partner_applications(user_id,kind,data,testing_dataset_id) VALUES(owner,CASE WHEN account->>'key'='pendingstation' THEN 'station' ELSE 'host' END,jsonb_build_object('legalName','Fictional lifecycle testing applicant','businessName','Fictional lifecycle business','listingName','Unpublished lifecycle test','stationName','Unpublished lifecycle test','address','No real address','city','Lahore','country','Pakistan','latitude','31.52','longitude','74.35','manufacturer','Fictional','model','Test','chargingType','AC','connectors',jsonb_build_array('Type 2'),'ports','1','power','7.4','priceKwh','28','demoVerification',true),dataset) RETURNING id INTO app;
  UPDATE public.partner_applications SET status='under_review',submitted_at=now() WHERE id=app;
  IF account->>'key' IN ('pendinghost','pendingstation') THEN
   PERFORM public.testing_claims(administrator,'authenticated');
   INSERT INTO public.partner_review_context VALUES(txid_current(),app,administrator);UPDATE public.partner_applications SET status='pending' WHERE id=app;DELETE FROM public.partner_review_context WHERE transaction_id=txid_current();
  ELSE
   PERFORM public.testing_claims(administrator,'authenticated');SELECT a.version INTO version FROM public.partner_applications a WHERE a.id=app;
   PERFORM public.review_partner_application(app,version,CASE WHEN account->>'key'='rejected' THEN 'rejected' ELSE 'approved' END,'Fictional lifecycle testing decision; no real identity is verified.',NULL,false);
   IF account->>'key'='suspended' THEN SELECT a.version INTO version FROM public.partner_applications a WHERE a.id=app;PERFORM public.review_partner_application(app,version,'suspended','Fictional suspension test. Driver access remains available.',NULL,false); END IF;
  END IF;
 END LOOP;
 PERFORM public.testing_claims(administrator,'service_role');
 -- Vehicles belong to real Auth-linked profiles and have connectors matching the test fleet.
 FOR account IN SELECT * FROM jsonb_array_elements(payload->'accounts') a WHERE a->>'key' IN ('driver1','driver2') LOOP
  SELECT id INTO legacy FROM public.users WHERE supabase_uid=(account->>'id')::uuid;
  FOR required IN SELECT unnest(ARRAY['Type 2','CCS2','GB/T','CHAdeMO']) LOOP INSERT INTO public.vehicles(user_id,make,model,year,connector_type,max_power_kw,battery_capacity_kwh,nickname) VALUES(legacy,'Fictional test vehicle',required||' simulation',2026,required,150,60,'Testing '||required); END LOOP;
 END LOOP;
 FOR idx IN 0..29 LOOP
  SELECT user_id INTO driver_uid FROM public.testing_accounts WHERE dataset_id=dataset AND account_key=CASE WHEN idx%2=0 THEN 'driver1' ELSE 'driver2' END;
  SELECT id INTO driver_id FROM public.users WHERE supabase_uid=driver_uid;
  SELECT s.id INTO station FROM public.stations s WHERE s.testing_dataset_id=dataset ORDER BY s.id OFFSET CASE WHEN idx=28 THEN 0 WHEN idx=29 THEN 5 ELSE idx%10 END LIMIT 1;
  SELECT c.id,c.price_per_kwh,coalesce(c.power_kw,c.max_power_kw),v.id INTO connector,min_price,power,vehicle FROM public.connectors c JOIN public.vehicles v ON v.user_id=driver_id AND replace(lower(v.connector_type),' ','')=replace(lower(c.connector_type),' ','') WHERE c.station_id=station ORDER BY c.id LIMIT 1;
  IF connector IS NULL OR vehicle IS NULL THEN RAISE EXCEPTION 'Test vehicle/port mapping failed'; END IF;
  state:=CASE WHEN idx<15 THEN 'COMPLETED' WHEN idx<23 THEN 'CONFIRMED' WHEN idx<26 THEN 'REQUESTED' WHEN idx<28 THEN 'CANCELLED' ELSE 'IN_PROGRESS' END;
  IF idx<15 THEN start_at:=((now() AT TIME ZONE 'Asia/Karachi')::date-(30-idx)+time '12:00') AT TIME ZONE 'Asia/Karachi';
  ELSIF idx>=28 THEN start_at:=now()-interval '15 minutes';
  ELSE
   start_at:=((now() AT TIME ZONE 'Asia/Karachi')::date+(idx-13)+time '12:00') AT TIME ZONE 'Asia/Karachi';
   FOR i IN 0..14 LOOP EXIT WHEN NOT EXISTS(SELECT 1 FROM public.partner_calendars cal JOIN public.stations s ON s.partner_location_id=cal.resource_id WHERE s.id=station AND NOT public.partner_slot_open(cal.week,cal.blocks,start_at,start_at+interval '1 hour')); start_at:=start_at+interval '1 day'; END LOOP;
  END IF;
  end_at:=start_at+interval '1 hour';
  INSERT INTO public.bookings(user_id,vehicle_id,station_id,connector_id,start_time,end_time,status) VALUES(driver_id,vehicle,station,connector,start_at,end_at,state) RETURNING id INTO book;
  IF idx<15 OR idx>=28 THEN
   energy:=round(power*CASE WHEN idx<15 THEN 0.25 ELSE 0.0625 END,4);gross:=round(energy*min_price*100);fee:=round(gross::numeric/10);
   INSERT INTO public.charging_sessions(connector_id,booking_id,user_id,status,started_at,ended_at,kwh_delivered,peak_power_kw,cost,is_simulated,stop_reason) VALUES(connector,book,driver_id,CASE WHEN idx<15 THEN 'COMPLETED' ELSE 'ACTIVE' END,start_at,CASE WHEN idx<15 THEN end_at ELSE NULL END,energy,power/4,round(energy*min_price,2),true,'SIMULATED_TEST_RECORD');
   SELECT u.supabase_uid INTO owner FROM public.stations s JOIN public.users u ON u.id=s.owner_id WHERE s.id=station;
   INSERT INTO public.marketplace_ledger(partner_id,booking_id,event_key,entry_type,sandbox,gross_minor,commission_minor,net_minor,commission_bps) VALUES(owner,book,'testing:'||dataset||':payment:'||idx,'payment',true,gross,fee,gross-fee,1000);
  END IF;
  IF idx<15 THEN PERFORM public.testing_claims(driver_uid,'authenticated');PERFORM public.write_station_review(book,4+(idx%2),'Fictional testing review for a simulated completed reservation.');PERFORM public.testing_claims(administrator,'service_role'); END IF;
 END LOOP;
 FOR resource IN SELECT l.partner_id,sum(l.net_minor) net FROM public.marketplace_ledger l WHERE l.testing_dataset_id=dataset GROUP BY l.partner_id ORDER BY l.partner_id LIMIT 3 LOOP
  INSERT INTO public.simulated_payout_requests(partner_id,amount_minor,request_key,reason,testing_dataset_id) VALUES(resource.partner_id,greatest(1,resource.net/2),'initial-testing-payout','Simulated request. No real funds move.',dataset);
 END LOOP;
 INSERT INTO public.marketplace_audit(actor_id,action,detail,testing_dataset_id) VALUES(administrator,'testing_dataset_seeded',jsonb_build_object('dataset',dataset,'accounts',17,'locations',10,'bookings',30,'reviews',15),dataset);
 UPDATE public.testing_datasets SET state='ready',seeded_at=now() WHERE id=dataset;
 DELETE FROM public.testing_context WHERE transaction_id=txid_current();
 PERFORM set_config('request.jwt.claims',coalesce(before_claims,''),true);PERFORM set_config('request.jwt.claim.sub',coalesce(before_sub,''),true);PERFORM set_config('request.jwt.claim.role',coalesce(before_role,''),true);PERFORM set_config('request.uid',coalesce(before_uid,''),true);PERFORM set_config('request.role',coalesce(before_test_role,''),true);
 RETURN jsonb_build_object('accounts',17,'publicLocations',10,'commercial',5,'hosts',5,'bookings',30,'completedBookings',15,'upcomingBookings',8,'pendingBookings',3,'cancelledBookings',2,'activeSessions',2,'reviews',15,'simulatedPayoutRequests',3);
END $$;
REVOKE ALL ON FUNCTION public.seed_evgrid_testing_dataset(jsonb) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.seed_evgrid_testing_dataset(jsonb) TO service_role;

-- No hardware command or payment-provider call is made by this explicitly simulated flow.
CREATE OR REPLACE FUNCTION public.simulate_testing_booking(booking integer,action text) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE b public.bookings; cs public.charging_sessions; owner uuid; power numeric; price numeric; gross bigint; fee bigint; rate integer; energy numeric; elapsed numeric; pay bigint;
BEGIN
 SELECT * INTO b FROM public.bookings WHERE id=booking FOR UPDATE;
 IF b.id IS NULL OR b.testing_dataset_id IS NULL OR NOT EXISTS(SELECT 1 FROM public.users u JOIN public.testing_accounts a ON a.user_id=u.supabase_uid AND a.dataset_id=b.testing_dataset_id WHERE u.id=b.user_id AND a.user_id=auth.uid()) OR NOT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=auth.uid() AND role='driver' AND revoked_at IS NULL) THEN RAISE EXCEPTION 'Choose your own testing reservation' USING ERRCODE='42501'; END IF;
 IF EXISTS(SELECT 1 FROM public.partner_applications WHERE user_id=auth.uid() AND status='suspended') THEN RAISE EXCEPTION 'Suspended accounts cannot simulate bookings' USING ERRCODE='42501'; END IF;
 IF action IS NULL OR action NOT IN ('pay','start','complete') THEN RAISE EXCEPTION 'Invalid simulation action' USING ERRCODE='22023'; END IF;
 SELECT u.supabase_uid,coalesce(c.power_kw,c.max_power_kw),c.price_per_kwh INTO owner,power,price FROM public.connectors c JOIN public.stations s ON s.id=c.station_id JOIN public.users u ON u.id=s.owner_id WHERE c.id=b.connector_id;
 SELECT id INTO pay FROM public.marketplace_ledger WHERE booking_id=b.id AND sandbox AND entry_type='payment';
 SELECT * INTO cs FROM public.charging_sessions WHERE booking_id=b.id AND is_simulated ORDER BY id DESC LIMIT 1;
 IF action='pay' THEN
  IF pay IS NOT NULL THEN RETURN jsonb_build_object('payment',pay,'simulated',true); END IF;
  IF b.status<>'CONFIRMED' THEN RAISE EXCEPTION 'A confirmed reservation is required' USING ERRCODE='23514'; END IF;
  gross:=greatest(1,round(power*0.25*price*extract(epoch FROM(b.end_time-b.start_time))/3600*100));
  SELECT commission_bps INTO rate FROM public.marketplace_configuration WHERE id;
  fee:=round(gross::numeric*rate/10000);
  INSERT INTO public.marketplace_ledger(partner_id,booking_id,event_key,entry_type,sandbox,gross_minor,commission_minor,net_minor,commission_bps) VALUES(owner,b.id,'testing:booking-payment:'||b.id,'payment',true,gross,fee,gross-fee,rate) RETURNING id INTO pay;
 ELSIF action='start' THEN
  IF cs.id IS NOT NULL THEN RETURN jsonb_build_object('session',cs.id,'simulated',true); END IF;
  IF b.status<>'CONFIRMED' OR pay IS NULL THEN RAISE EXCEPTION 'Confirm and simulate payment before starting' USING ERRCODE='23514'; END IF;
  IF NOT public.catalog_connector_visible(b.connector_id) OR EXISTS(SELECT 1 FROM public.charging_sessions WHERE connector_id=b.connector_id AND status='ACTIVE') THEN RAISE EXCEPTION 'Testing port is unavailable' USING ERRCODE='23514'; END IF;
  INSERT INTO public.testing_context VALUES(txid_current(),b.testing_dataset_id,b.id,'simulate');
  UPDATE public.bookings SET status='IN_PROGRESS' WHERE id=b.id;
  INSERT INTO public.charging_sessions(connector_id,booking_id,user_id,is_simulated,status,started_at,stop_reason) VALUES(b.connector_id,b.id,b.user_id,true,'ACTIVE',now(),'SOFTWARE_SIMULATION') RETURNING * INTO cs;
 ELSE
  IF cs.status='COMPLETED' THEN RETURN jsonb_build_object('session',cs.id,'simulated',true); END IF;
  IF b.status<>'IN_PROGRESS' OR cs.id IS NULL OR NOT cs.is_simulated THEN RAISE EXCEPTION 'An active simulated session is required' USING ERRCODE='23514'; END IF;
  elapsed:=greatest(60,least(10800,extract(epoch FROM(now()-cs.started_at))));energy:=round(power*0.25*elapsed/3600,4);
  INSERT INTO public.testing_context VALUES(txid_current(),b.testing_dataset_id,b.id,'simulate');
  UPDATE public.charging_sessions SET status='COMPLETED',ended_at=now(),kwh_delivered=energy,peak_power_kw=power/4,cost=round(energy*price,2),stop_reason='SOFTWARE_SIMULATION_COMPLETED' WHERE id=cs.id;
  UPDATE public.bookings SET status='COMPLETED',start_time=least(start_time,now()-interval '1 minute'),end_time=now() WHERE id=b.id;
 END IF;
 DELETE FROM public.testing_context WHERE transaction_id=txid_current();
 PERFORM public.enqueue_platform_notification(auth.uid(),'testing:booking:'||b.id||':'||action,'Simulated reservation '||action||'. No real charge or money movement.','/dashboard/bookings');
 PERFORM public.enqueue_platform_notification(owner,'testing:booking:'||b.id||':'||action,'A simulated reservation was updated.','/notifications');
 RETURN jsonb_build_object('booking',b.id,'simulated',true);
END $$;
REVOKE ALL ON FUNCTION public.simulate_testing_booking(integer,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.simulate_testing_booking(integer,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.testing_payout_action(action text,amount bigint DEFAULT NULL,request uuid DEFAULT NULL) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE p public.simulated_payout_requests; balance bigint; pending bigint; result uuid; dataset uuid;
BEGIN
 IF action='request' THEN
  IF NOT(public.partner_has_role('host') OR public.partner_has_role('station')) THEN RAISE EXCEPTION 'Approved partner required' USING ERRCODE='42501'; END IF;
  SELECT dataset_id INTO dataset FROM public.testing_accounts WHERE user_id=auth.uid();
  IF dataset IS NULL OR amount IS NULL OR amount<1 THEN RAISE EXCEPTION 'Testing account and positive amount required' USING ERRCODE='22023'; END IF;
  PERFORM 1 FROM public.users WHERE supabase_uid=auth.uid() FOR UPDATE;
  SELECT coalesce(sum(CASE entry_type WHEN 'payment' THEN net_minor ELSE -net_minor END),0) INTO balance FROM public.marketplace_ledger WHERE partner_id=auth.uid() AND sandbox;
  SELECT coalesce(sum(amount_minor),0) INTO pending FROM public.simulated_payout_requests WHERE partner_id=auth.uid() AND status='pending';
  IF amount>balance-pending THEN RAISE EXCEPTION 'Insufficient unreserved simulated balance' USING ERRCODE='23514'; END IF;
  INSERT INTO public.simulated_payout_requests(partner_id,amount_minor,request_key,testing_dataset_id) VALUES(auth.uid(),amount,gen_random_uuid()::text,dataset) RETURNING id INTO result;
 ELSIF action IN ('approve','reject') THEN
  IF NOT public.is_partner_admin() THEN RAISE EXCEPTION 'Administrator required' USING ERRCODE='42501'; END IF;
  SELECT * INTO p FROM public.simulated_payout_requests WHERE id=request FOR UPDATE;
  IF p.id IS NULL OR p.testing_dataset_id IS NULL THEN RAISE EXCEPTION 'Testing request required' USING ERRCODE='22023'; END IF;
  IF p.status<>'pending' THEN RETURN p.id; END IF;
  IF action='approve' THEN
   PERFORM 1 FROM public.users WHERE supabase_uid=p.partner_id FOR UPDATE;
   SELECT coalesce(sum(CASE entry_type WHEN 'payment' THEN net_minor ELSE -net_minor END),0) INTO balance FROM public.marketplace_ledger WHERE partner_id=p.partner_id AND sandbox;
   IF balance<p.amount_minor THEN RAISE EXCEPTION 'Insufficient simulated balance' USING ERRCODE='23514'; END IF;
   INSERT INTO public.marketplace_ledger(partner_id,event_key,entry_type,sandbox,gross_minor,commission_minor,net_minor,commission_bps) VALUES(p.partner_id,'testing:payout:'||p.id,'payout',true,p.amount_minor,0,p.amount_minor,0);
  END IF;
  UPDATE public.simulated_payout_requests SET status=CASE action WHEN 'approve' THEN 'approved' ELSE 'rejected' END,reviewed_by=auth.uid() WHERE id=p.id;
  result:=p.id;
 ELSE RAISE EXCEPTION 'Invalid payout action' USING ERRCODE='22023'; END IF;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.testing_payout_action(text,bigint,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.testing_payout_action(text,bigint,uuid) TO authenticated;

CREATE OR REPLACE FUNCTION public.manage_organization_member(org uuid,email text,staff_role text,action text) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE member uuid;
BEGIN
 IF action='accept' THEN
  UPDATE public.organization_members SET status='active' WHERE organization_id=org AND user_id=auth.uid() AND status='invited';
  IF NOT FOUND THEN RAISE EXCEPTION 'Your invitation was not found' USING ERRCODE='42501'; END IF; RETURN;
 END IF;
 IF NOT EXISTS(SELECT 1 FROM public.organizations WHERE id=org AND owner_id=auth.uid()) OR NOT public.partner_has_role('station') THEN RAISE EXCEPTION 'Approved organization owner required' USING ERRCODE='42501'; END IF;
 SELECT id INTO member FROM auth.users u WHERE lower(u.email)=lower(btrim(manage_organization_member.email));
 IF member IS NULL OR member=auth.uid() OR staff_role IS NULL OR staff_role NOT IN ('station_manager','technician','finance','support') OR action NOT IN ('invite','revoke') THEN RAISE EXCEPTION 'Choose an existing account and valid staff role' USING ERRCODE='22023'; END IF;
 INSERT INTO public.organization_members(organization_id,user_id,role,status) VALUES(org,member,staff_role,CASE action WHEN 'invite' THEN 'invited' ELSE 'revoked' END) ON CONFLICT(organization_id,user_id) DO UPDATE SET role=excluded.role,status=excluded.status;
 PERFORM public.enqueue_platform_notification(member,'organization:'||org||':'||gen_random_uuid(),'An organization invitation was updated.','/dashboard/organization');
END $$;
REVOKE ALL ON FUNCTION public.manage_organization_member(uuid,text,text,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.manage_organization_member(uuid,text,text,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.testing_admin_report() RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NOT public.is_partner_admin() THEN RAISE EXCEPTION 'Administrator required' USING ERRCODE='42501'; END IF;
 RETURN jsonb_build_object(
 'accounts',(SELECT coalesce(jsonb_agg(to_jsonb(a)),'[]') FROM public.testing_accounts a),
 'locations',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'name',name,'type',type)),'[]') FROM public.stations WHERE testing_dataset_id IS NOT NULL),
 'bookings',(SELECT coalesce(jsonb_agg(jsonb_build_object('id',id,'station_id',station_id,'status',status,'start_time',start_time)),'[]') FROM public.bookings WHERE testing_dataset_id IS NOT NULL),
 'payouts',(SELECT coalesce(jsonb_agg(to_jsonb(p)),'[]') FROM public.simulated_payout_requests p),
 'sessions',(SELECT coalesce(jsonb_agg(to_jsonb(s)),'[]') FROM public.charging_sessions s WHERE testing_dataset_id IS NOT NULL),
 'ledger',(SELECT coalesce(jsonb_agg(to_jsonb(l)),'[]') FROM public.marketplace_ledger l WHERE testing_dataset_id IS NOT NULL),
 'reviews',(SELECT coalesce(jsonb_agg(to_jsonb(r)),'[]') FROM public.station_reviews r WHERE testing_dataset_id IS NOT NULL));
END $$;
REVOKE ALL ON FUNCTION public.testing_admin_report() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.testing_admin_report() TO authenticated;

CREATE OR REPLACE FUNCTION public.catalog_discovery(station_filter integer DEFAULT NULL,city_filter text DEFAULT NULL) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'city',s.city,'address',s.address,'latitude',s.latitude,'longitude',s.longitude,'status',s.status,'price_per_kwh',coalesce((SELECT min(c.price_per_kwh) FROM public.connectors c WHERE c.station_id=s.id AND public.catalog_connector_visible(c.id)),s.price_per_kwh),'type',s.type,'created_at',s.created_at,
 'is_demo',s.testing_dataset_id IS NOT NULL,'demo_image',CASE WHEN s.testing_dataset_id IS NOT NULL THEN '/illustrations/testing-charger.svg' ELSE NULL END,'booking_mode',coalesce((SELECT mode FROM public.partner_booking_preferences WHERE resource_id=r.id),'instant'),'verified_partner',s.partner_location_id IS NOT NULL AND s.testing_dataset_id IS NULL,'approximate_location',s.type='P2P' AND s.partner_location_id IS NOT NULL,'status_source',CASE WHEN s.partner_location_id IS NULL THEN 'last_known' ELSE 'manual' END,
 'photo_id',CASE WHEN s.type='B2P' AND s.partner_location_id IS NOT NULL THEN (SELECT p.id FROM public.partner_resource_photos p WHERE p.resource_id=r.id ORDER BY p.created_at DESC,p.id DESC LIMIT 1) ELSE NULL END,
 'amenities',coalesce(r.data->'amenities','[]'::jsonb),'hours',coalesce((SELECT cal.week FROM public.partner_calendars cal WHERE cal.resource_id=r.id),(SELECT cal.week FROM public.partner_calendars cal WHERE cal.station_id=s.id),'[]'::jsonb),
 'rating',coalesce((SELECT round(avg(v.rating),2) FROM public.station_reviews v WHERE v.station_id=s.id AND NOT v.hidden),0),'review_count',(SELECT count(*) FROM public.station_reviews v WHERE v.station_id=s.id AND NOT v.hidden),
 'connectors',coalesce((SELECT jsonb_agg(jsonb_build_object('id',c.id,'connector_type',c.connector_type,'max_power_kw',coalesce(c.power_kw,c.max_power_kw),'price_per_kwh',c.price_per_kwh,'charging_type',c.charging_type,'status',CASE WHEN cr.manual_status IN ('offline','maintenance') OR r.manual_status IN ('offline','maintenance') THEN 'OFFLINE' ELSE c.status END)) FROM public.connectors c LEFT JOIN public.partner_workspace_resources cr ON cr.id=c.partner_charger_id WHERE c.station_id=s.id AND public.catalog_connector_visible(c.id)),'[]'::jsonb)) ORDER BY s.id),'[]'::jsonb)
 FROM public.stations s LEFT JOIN public.partner_workspace_resources r ON r.id=s.partner_location_id WHERE public.catalog_station_visible(s.id) AND (station_filter IS NULL OR s.id=station_filter) AND (city_filter IS NULL OR s.city ILIKE '%'||left(city_filter,100)||'%')
$$;
REVOKE ALL ON FUNCTION public.catalog_discovery(integer,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.catalog_discovery(integer,text) TO anon,authenticated,service_role;

CREATE OR REPLACE FUNCTION public.guard_client_booking_lifecycle() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE customer uuid; owns boolean;
BEGIN
 IF TG_OP='UPDATE' AND EXISTS(SELECT 1 FROM public.testing_context tc WHERE tc.transaction_id=txid_current() AND tc.operation='simulate' AND tc.booking_id=OLD.id AND tc.dataset_id=OLD.testing_dataset_id) THEN RETURN NEW; END IF;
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

CREATE OR REPLACE FUNCTION public.guard_catalog_reservation() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE r public.partner_workspace_resources; c public.partner_workspace_resources; cal public.partner_calendars;
BEGIN
 IF TG_OP='UPDATE' AND EXISTS(SELECT 1 FROM public.testing_context tc WHERE tc.transaction_id=txid_current() AND tc.operation='simulate' AND tc.booking_id=OLD.id AND tc.dataset_id=OLD.testing_dataset_id) THEN RETURN NEW; END IF;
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

-- Immutability remains mandatory except for the service-only reset of explicitly tagged simulations.
CREATE OR REPLACE FUNCTION public.immutable_marketplace_ledger() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF TG_OP='DELETE' AND OLD.testing_dataset_id IS NOT NULL AND EXISTS(SELECT 1 FROM public.testing_context c WHERE c.transaction_id=txid_current() AND c.operation='reset' AND c.dataset_id=OLD.testing_dataset_id) AND (TG_TABLE_NAME='marketplace_audit' OR to_jsonb(OLD)->>'sandbox'='true') THEN RETURN OLD; END IF;
 RAISE EXCEPTION 'Journal entries are immutable; append a reversal';
END $$;
REVOKE ALL ON FUNCTION public.immutable_marketplace_ledger() FROM PUBLIC;

CREATE OR REPLACE FUNCTION public.reset_evgrid_testing_dataset(confirmed_dataset uuid) RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE dataset constant uuid:='b4b4a485-455c-4dba-97f8-5aaba96a10e1'; fk record; found_reference boolean; child_tagged boolean; t text;
BEGIN
 IF auth.role() IS DISTINCT FROM 'service_role' OR confirmed_dataset IS DISTINCT FROM dataset THEN RAISE EXCEPTION 'Explicit service-side dataset reset required' USING ERRCODE='42501'; END IF;
 PERFORM pg_advisory_xact_lock(20261130);
 -- Check every single-column FK into tagged records. Unknown dependencies fail closed, including cascading FKs.
 FOR fk IN
 SELECT ns.nspname schema_name,cl.relname child,pa.relname parent,ca.attname child_key,pat.attname parent_key
 FROM pg_constraint c JOIN pg_class cl ON cl.oid=c.conrelid JOIN pg_namespace ns ON ns.oid=cl.relnamespace JOIN pg_class pa ON pa.oid=c.confrelid JOIN pg_namespace pn ON pn.oid=pa.relnamespace JOIN pg_attribute ca ON ca.attrelid=cl.oid AND ca.attnum=c.conkey[1] JOIN pg_attribute pat ON pat.attrelid=pa.oid AND pat.attnum=c.confkey[1]
 WHERE c.contype='f' AND array_length(c.conkey,1)=1 AND pn.nspname='public' AND EXISTS(SELECT 1 FROM information_schema.columns i WHERE i.table_schema='public' AND i.table_name=pa.relname AND i.column_name='testing_dataset_id')
 LOOP
  IF fk.child IN ('reservation_location_snapshots','partner_publications','partner_booking_preferences','organization_members','notification_email_outbox') THEN CONTINUE; END IF;
  SELECT EXISTS(SELECT 1 FROM information_schema.columns WHERE table_schema=fk.schema_name AND table_name=fk.child AND column_name='testing_dataset_id') INTO child_tagged;
  EXECUTE format('SELECT EXISTS(SELECT 1 FROM %I.%I ch JOIN public.%I p ON ch.%I=p.%I WHERE p.testing_dataset_id=$1 %s)',fk.schema_name,fk.child,fk.parent,fk.child_key,fk.parent_key,CASE WHEN child_tagged THEN 'AND ch.testing_dataset_id IS DISTINCT FROM $1' ELSE '' END) INTO found_reference USING dataset;
  IF found_reference THEN RAISE EXCEPTION 'Reset refused: dependent records in %.% require manual review',fk.schema_name,fk.child USING ERRCODE='23514'; END IF;
 END LOOP;
 IF EXISTS(SELECT 1 FROM public.organization_members m JOIN public.organizations o ON o.id=m.organization_id WHERE o.testing_dataset_id=dataset AND NOT EXISTS(SELECT 1 FROM public.testing_accounts a WHERE a.user_id=m.user_id AND a.dataset_id=dataset)) THEN RAISE EXCEPTION 'Reset refused: organization has non-testing members' USING ERRCODE='23514'; END IF;
 INSERT INTO public.testing_context VALUES(txid_current(),dataset,NULL,'reset');
 INSERT INTO public.catalog_write_context VALUES(txid_current());
 DELETE FROM public.notification_email_outbox WHERE notification_id IN(SELECT id FROM public.platform_notifications WHERE testing_dataset_id=dataset);
 DELETE FROM public.platform_notifications WHERE testing_dataset_id=dataset;
 DELETE FROM public.marketplace_ledger WHERE testing_dataset_id=dataset AND sandbox;
 DELETE FROM public.marketplace_audit WHERE testing_dataset_id=dataset;
 DELETE FROM public.station_reviews WHERE testing_dataset_id=dataset;
 DELETE FROM public.charging_sessions WHERE testing_dataset_id=dataset AND is_simulated;
 DELETE FROM public.reservation_location_snapshots WHERE booking_id IN(SELECT id FROM public.bookings WHERE testing_dataset_id=dataset);
 DELETE FROM public.bookings WHERE testing_dataset_id=dataset;
 DELETE FROM public.partner_calendars WHERE testing_dataset_id=dataset;
 DELETE FROM public.partner_publications WHERE resource_id IN(SELECT id FROM public.partner_workspace_resources WHERE testing_dataset_id=dataset);
 DELETE FROM public.partner_booking_preferences WHERE resource_id IN(SELECT id FROM public.partner_workspace_resources WHERE testing_dataset_id=dataset);
 DELETE FROM public.connectors WHERE testing_dataset_id=dataset;
 DELETE FROM public.stations WHERE testing_dataset_id=dataset;
 DELETE FROM public.partner_workspace_resources WHERE testing_dataset_id=dataset AND resource_type='charger';
 DELETE FROM public.partner_workspace_resources WHERE testing_dataset_id=dataset;
 DELETE FROM public.partner_asset_reviews WHERE testing_dataset_id=dataset;
 DELETE FROM public.partner_review_audit WHERE testing_dataset_id=dataset;
 DELETE FROM public.partner_application_events WHERE testing_dataset_id=dataset;
 -- Only revoke grants attributable to the fixture applications. Real accounts and driver/admin grants survive.
 UPDATE public.user_roles r SET revoked_at=now() WHERE r.role IN ('host','station_operator') AND EXISTS(SELECT 1 FROM public.testing_accounts a WHERE a.dataset_id=dataset AND a.user_id=r.user_id) AND NOT EXISTS(SELECT 1 FROM public.partner_applications p WHERE p.user_id=r.user_id AND p.status='approved' AND p.testing_dataset_id IS DISTINCT FROM dataset AND CASE p.kind WHEN 'host' THEN 'host' ELSE 'station_operator' END=r.role);
 DELETE FROM public.partner_applications WHERE testing_dataset_id=dataset;
 DELETE FROM public.organization_members WHERE organization_id IN(SELECT id FROM public.organizations WHERE testing_dataset_id=dataset);
 DELETE FROM public.organizations WHERE testing_dataset_id=dataset;
 DELETE FROM public.simulated_payout_requests WHERE testing_dataset_id=dataset;
 DELETE FROM public.vehicles WHERE testing_dataset_id=dataset;
 DELETE FROM public.testing_records WHERE dataset_id=dataset;
 UPDATE public.testing_datasets SET state='empty',seeded_at=NULL WHERE id=dataset;
 DELETE FROM public.testing_context WHERE transaction_id=txid_current();DELETE FROM public.catalog_write_context WHERE transaction_id=txid_current();
 RETURN jsonb_build_object('reset',true,'accountsPreserved',true,'genuineRecordsPreserved',true);
END $$;
REVOKE ALL ON FUNCTION public.reset_evgrid_testing_dataset(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.reset_evgrid_testing_dataset(uuid) TO service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
