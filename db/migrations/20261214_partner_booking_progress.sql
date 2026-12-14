-- Let approved hosts and station operators run a reservation through to completion:
--   start     CONFIRMED            -> IN_PROGRESS  (opens a charging session)
--   complete  CONFIRMED|IN_PROGRESS -> COMPLETED   (records kWh delivered and amount charged)
--   no_show   CONFIRMED            -> CANCELLED    (driver did not arrive; reason required)
-- Completed sessions feed the partner analytics report.
-- Safe to run more than once.
BEGIN;

-- Transaction-scoped marker: lets the booking guards accept a status change made by
-- partner_booking_progress() only, not by a direct table update.
CREATE TABLE IF NOT EXISTS public.partner_booking_progress_context(
 transaction_id bigint NOT NULL,booking_id integer NOT NULL,PRIMARY KEY(transaction_id,booking_id)
);
ALTER TABLE public.partner_booking_progress_context ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.partner_booking_progress_context FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.partner_booking_progressing(booking integer) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public.partner_booking_progress_context c WHERE c.transaction_id=txid_current() AND c.booking_id=booking);
$$;
REVOKE ALL ON FUNCTION public.partner_booking_progressing(integer) FROM PUBLIC;

-- Driver/partner lifecycle guard (as defined in 20261130_testing_environment.sql) plus the progress exemption.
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
  IF public.partner_booking_progressing(OLD.id) THEN RETURN NEW; END IF;
  owns:=public.partner_owns_station(NEW.station_id,'host') OR public.partner_owns_station(NEW.station_id,'station');
  IF NEW.start_time>now() AND upper(OLD.status) IN ('CONFIRMED','REQUESTED') AND upper(NEW.status)='CANCELLED' AND (customer=auth.uid() OR owns) THEN RETURN NEW; END IF;
  IF owns AND upper(OLD.status)='REQUESTED' AND upper(NEW.status)='CONFIRMED' AND NEW.start_time>now() THEN RETURN NEW; END IF;
  RAISE EXCEPTION 'Only trusted session processing can complete a reservation' USING ERRCODE='42501';
 END IF; RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_client_booking_lifecycle() FROM PUBLIC;

-- Catalog guard (20261130_testing_environment.sql) plus the progress exemption: starting a session
-- must not fail because the listing was later marked unavailable.
CREATE OR REPLACE FUNCTION public.guard_catalog_reservation() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE r public.partner_workspace_resources; c public.partner_workspace_resources; cal public.partner_calendars;
BEGIN
 IF TG_OP='UPDATE' AND EXISTS(SELECT 1 FROM public.testing_context tc WHERE tc.transaction_id=txid_current() AND tc.operation='simulate' AND tc.booking_id=OLD.id AND tc.dataset_id=OLD.testing_dataset_id) THEN RETURN NEW; END IF;
 IF TG_OP='UPDATE' AND public.partner_booking_progressing(OLD.id) THEN RETURN NEW; END IF;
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

-- Partner reservation guard (20261128_partner_workspaces.sql) plus the progress exemption, and
-- a reservation that is charging (IN_PROGRESS) now blocks overlapping bookings.
CREATE OR REPLACE FUNCTION public.guard_partner_reservation() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE s public.stations; calendar public.partner_calendars; owner_uid uuid;
BEGIN
 IF TG_OP='UPDATE' AND public.partner_booking_progressing(OLD.id) THEN RETURN NEW; END IF;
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
   IF EXISTS(SELECT 1 FROM public.bookings b WHERE b.connector_id=NEW.connector_id AND b.id IS DISTINCT FROM NEW.id AND upper(b.status) IN ('CONFIRMED','REQUESTED','ACTIVE','IN_PROGRESS') AND b.start_time<NEW.end_time AND b.end_time>NEW.start_time) THEN RAISE EXCEPTION 'Reservation overlaps an existing booking' USING ERRCODE='23P01'; END IF;
  END IF;
 END IF; RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.guard_partner_reservation() FROM PUBLIC;

-- The partner-facing action.
CREATE OR REPLACE FUNCTION public.partner_booking_progress(partner_kind text,booking integer,expected_status text,decision text,energy_kwh numeric DEFAULT NULL,amount_pkr numeric DEFAULT NULL,note text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE b public.bookings; station integer; connector integer; next_status text; session_id integer; message text;
BEGIN
 IF NOT public.partner_has_role(partner_kind) THEN RAISE EXCEPTION 'Approved role required' USING ERRCODE='42501'; END IF;
 SELECT station_id INTO station FROM public.bookings WHERE id=booking;
 IF station IS NULL THEN RAISE EXCEPTION 'Booking not found' USING ERRCODE='42501'; END IF;
 PERFORM 1 FROM public.stations WHERE id=station FOR UPDATE;
 IF NOT public.partner_owns_station(station,partner_kind) THEN RAISE EXCEPTION 'Booking access denied' USING ERRCODE='42501'; END IF;
 SELECT * INTO b FROM public.bookings WHERE id=booking FOR UPDATE;
 IF b.status IS DISTINCT FROM expected_status THEN RAISE EXCEPTION 'Booking changed; reload first' USING ERRCODE='40001'; END IF;
 IF decision NOT IN ('start','complete','no_show') THEN RAISE EXCEPTION 'Unsupported booking action' USING ERRCODE='22023'; END IF;
 connector:=coalesce(b.connector_id,(SELECT min(id) FROM public.connectors WHERE station_id=b.station_id));

 IF decision='start' THEN
  IF upper(b.status)<>'CONFIRMED' THEN RAISE EXCEPTION 'Only confirmed reservations can start charging' USING ERRCODE='22023'; END IF;
  IF now()>=b.end_time THEN RAISE EXCEPTION 'This reservation has already ended. Mark it completed or as a no-show.' USING ERRCODE='22023'; END IF;
  IF connector IS NULL THEN RAISE EXCEPTION 'This station has no connector to charge on' USING ERRCODE='22023'; END IF;
  IF EXISTS(SELECT 1 FROM public.charging_sessions WHERE connector_id=connector AND status='ACTIVE') THEN RAISE EXCEPTION 'Another charging session is still running on this connector. Complete it first.' USING ERRCODE='22023'; END IF;
  next_status:='IN_PROGRESS'; message:='Charging started';
 ELSIF decision='complete' THEN
  IF upper(b.status) NOT IN ('CONFIRMED','IN_PROGRESS','ACTIVE') THEN RAISE EXCEPTION 'Only confirmed or charging reservations can be completed' USING ERRCODE='22023'; END IF;
  IF energy_kwh IS NULL OR energy_kwh<=0 OR energy_kwh>1000 THEN RAISE EXCEPTION 'Enter the energy delivered, between 0.01 and 1000 kWh' USING ERRCODE='22023'; END IF;
  IF amount_pkr IS NULL OR amount_pkr<0 OR amount_pkr>10000000 THEN RAISE EXCEPTION 'Enter the amount charged in PKR' USING ERRCODE='22023'; END IF;
  IF connector IS NULL THEN RAISE EXCEPTION 'This station has no connector to record the session on' USING ERRCODE='22023'; END IF;
  next_status:='COMPLETED'; message:='Charging completed: '||round(energy_kwh,2)||' kWh, PKR '||round(amount_pkr,2);
 ELSE
  IF upper(b.status)<>'CONFIRMED' THEN RAISE EXCEPTION 'Only confirmed reservations can be marked as a no-show' USING ERRCODE='22023'; END IF;
  IF now()<b.start_time THEN RAISE EXCEPTION 'You can mark a no-show once the start time has passed' USING ERRCODE='22023'; END IF;
  next_status:='CANCELLED'; message:='No-show';
 END IF;
 IF note IS NOT NULL AND length(btrim(note))>0 THEN message:=message||' · '||left(btrim(note),900); END IF;
 IF decision='no_show' AND (note IS NULL OR length(btrim(note))<3) THEN RAISE EXCEPTION 'Add a short note about the no-show' USING ERRCODE='22023'; END IF;

 INSERT INTO public.partner_booking_progress_context(transaction_id,booking_id) VALUES(txid_current(),b.id) ON CONFLICT DO NOTHING;
 UPDATE public.bookings SET status=next_status WHERE id=b.id;
 DELETE FROM public.partner_booking_progress_context WHERE transaction_id=txid_current() AND booking_id=b.id;

 IF decision='start' THEN
  INSERT INTO public.charging_sessions(connector_id,booking_id,user_id,status,started_at) VALUES(connector,b.id,b.user_id,'ACTIVE',now()) RETURNING id INTO session_id;
 ELSIF decision='complete' THEN
  UPDATE public.charging_sessions SET status='COMPLETED',ended_at=now(),kwh_delivered=round(energy_kwh,4),cost=round(amount_pkr,2),stop_reason='Completed by partner',updated_at=now()
   WHERE booking_id=b.id AND status='ACTIVE' RETURNING id INTO session_id;
  IF session_id IS NULL THEN
   INSERT INTO public.charging_sessions(connector_id,booking_id,user_id,status,started_at,ended_at,kwh_delivered,cost,stop_reason)
   VALUES(connector,b.id,b.user_id,'COMPLETED',least(b.start_time,now()),now(),round(energy_kwh,4),round(amount_pkr,2),'Completed by partner') RETURNING id INTO session_id;
  END IF;
 END IF;
 INSERT INTO public.partner_booking_actions(booking_id,actor_id,previous_status,new_status,reason) VALUES(b.id,auth.uid(),b.status,next_status,left(message,1000));
 RETURN jsonb_build_object('status',next_status,'session',session_id);
END $$;
REVOKE ALL ON FUNCTION public.partner_booking_progress(text,integer,text,text,numeric,numeric,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.partner_booking_progress(text,integer,text,text,numeric,numeric,text) TO authenticated;

-- Reservations list: charging reservations count as current, and rows carry their recorded session.
CREATE OR REPLACE FUNCTION public.read_partner_operations(partner_kind text,requested_page integer DEFAULT 1,station_filter integer DEFAULT NULL,status_filter text DEFAULT NULL)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE legacy_user integer; owned_stations jsonb; reservations jsonb; upcoming jsonb; totals jsonb;
BEGIN
 IF NOT public.partner_has_role(partner_kind) THEN RAISE EXCEPTION 'Approved role required' USING ERRCODE='42501'; END IF;
 IF requested_page NOT BETWEEN 1 AND 100000 OR requested_page IS NULL THEN RAISE EXCEPTION 'Invalid page' USING ERRCODE='22023'; END IF;
 SELECT id INTO legacy_user FROM public.users WHERE supabase_uid=auth.uid();
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'type',s.type,'address',s.address,'latitude',s.latitude,'longitude',s.longitude,'is_active',s.is_active,'open_time',s.open_time,'close_time',s.close_time) ORDER BY s.id),'[]') INTO owned_stations
 FROM public.stations s WHERE s.owner_id=legacy_user AND s.type=CASE partner_kind WHEN 'host' THEN 'P2P' ELSE 'B2P' END;
 SELECT jsonb_build_object('total',count(*),'upcoming',count(*) FILTER(WHERE upper(b.status) IN ('CONFIRMED','REQUESTED','IN_PROGRESS') AND b.end_time>now()),'completed',count(*) FILTER(WHERE upper(b.status)='COMPLETED'),
 'charging',count(*) FILTER(WHERE upper(b.status) IN ('IN_PROGRESS','ACTIVE')),
 'filtered',count(*) FILTER(WHERE (station_filter IS NULL OR b.station_id=station_filter) AND (status_filter IS NULL OR b.status=status_filter))) INTO totals
 FROM public.bookings b JOIN public.stations s ON s.id=b.station_id WHERE s.owner_id=legacy_user AND s.type=CASE partner_kind WHEN 'host' THEN 'P2P' ELSE 'B2P' END;
 SELECT coalesce(jsonb_agg(row_to_json(page_data)),'[]') INTO reservations FROM (
  SELECT b.id,b.station_id,b.connector_id,s.name station_name,b.start_time,b.end_time,b.status,u.name driver_name,cs.kwh_delivered energy_kwh,cs.cost amount_pkr
  FROM public.bookings b JOIN public.stations s ON s.id=b.station_id LEFT JOIN public.users u ON u.id=b.user_id
  LEFT JOIN LATERAL (SELECT x.kwh_delivered,x.cost FROM public.charging_sessions x WHERE x.booking_id=b.id AND x.status='COMPLETED' ORDER BY x.id DESC LIMIT 1) cs ON true
  WHERE s.owner_id=legacy_user AND s.type=CASE partner_kind WHEN 'host' THEN 'P2P' ELSE 'B2P' END AND (station_filter IS NULL OR b.station_id=station_filter) AND (status_filter IS NULL OR b.status=status_filter)
  ORDER BY b.start_time DESC,b.id DESC LIMIT 20 OFFSET (requested_page-1)*20
 ) page_data;
 SELECT coalesce(jsonb_agg(row_to_json(upcoming_data)),'[]') INTO upcoming FROM (
  SELECT b.id,b.station_id,b.connector_id,s.name station_name,b.start_time,b.end_time,b.status,u.name driver_name
  FROM public.bookings b JOIN public.stations s ON s.id=b.station_id LEFT JOIN public.users u ON u.id=b.user_id
  WHERE s.owner_id=legacy_user AND s.type=CASE partner_kind WHEN 'host' THEN 'P2P' ELSE 'B2P' END AND upper(b.status) IN ('CONFIRMED','REQUESTED','IN_PROGRESS') AND b.end_time>now()
  ORDER BY b.start_time,b.id LIMIT 20
 ) upcoming_data;
 RETURN jsonb_build_object('stations',owned_stations,'bookings',reservations,'upcomingBookings',upcoming,'totals',totals,'page',requested_page,'pageSize',20);
END $$;
REVOKE ALL ON FUNCTION public.read_partner_operations(text,integer,integer,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.read_partner_operations(text,integer,integer,text) TO authenticated;

-- Analytics computed from completed charging sessions and reservation outcomes.
CREATE OR REPLACE FUNCTION public.read_partner_session_metrics(partner_kind text) RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE result jsonb;
BEGIN
 IF NOT public.partner_has_role(partner_kind) THEN RAISE EXCEPTION 'Approved role required' USING ERRCODE='42501'; END IF;
 IF to_regclass('public.charging_sessions') IS NULL THEN RETURN jsonb_build_object('available',false); END IF;
 WITH done AS (
  SELECT cs.*,c.station_id FROM public.charging_sessions cs JOIN public.connectors c ON c.id=cs.connector_id
  WHERE public.partner_owns_station(c.station_id,partner_kind) AND upper(cs.status)='COMPLETED'
 ), outcomes AS (
  SELECT count(*) FILTER(WHERE upper(b.status)='COMPLETED') completed,
         count(*) FILTER(WHERE upper(b.status)='CANCELLED') cancelled,
         count(*) FILTER(WHERE upper(b.status) IN ('COMPLETED','CANCELLED')) finished
  FROM public.bookings b WHERE public.partner_owns_station(b.station_id,partner_kind)
 )
 SELECT jsonb_build_object(
  'available',true,
  'completed',(SELECT count(*) FROM done),
  'kwh',(SELECT coalesce(sum(kwh_delivered),0) FROM done),
  'revenue',(SELECT coalesce(sum(cost),0) FROM done),
  'avg_kwh',(SELECT coalesce(round(avg(kwh_delivered),2),0) FROM done),
  'avg_revenue',(SELECT coalesce(round(avg(cost),2),0) FROM done),
  'avg_minutes',(SELECT coalesce(round(avg(extract(epoch FROM ended_at-started_at)/60)),0) FROM done WHERE ended_at IS NOT NULL),
  'price_per_kwh',(SELECT CASE WHEN sum(kwh_delivered)>0 THEN round(sum(cost)/sum(kwh_delivered),2) ELSE 0 END FROM done),
  'completion_rate',(SELECT CASE WHEN finished>0 THEN round(completed::numeric*100/finished,1) ELSE NULL END FROM outcomes),
  'cancelled',(SELECT cancelled FROM outcomes),
  'monthly',coalesce((SELECT jsonb_agg(to_jsonb(m) ORDER BY m."month") FROM (
    SELECT to_char(coalesce(ended_at,started_at) AT TIME ZONE 'Asia/Karachi','YYYY-MM') AS "month",count(*) sessions,round(sum(kwh_delivered),2) kwh,round(sum(cost),2) revenue
    FROM done GROUP BY 1 ORDER BY 1 DESC LIMIT 12) m),'[]'::jsonb),
  'by_station',coalesce((SELECT jsonb_agg(to_jsonb(x) ORDER BY x.revenue DESC) FROM (
    SELECT station_id,count(*) sessions,round(sum(kwh_delivered),2) kwh,round(sum(cost),2) revenue FROM done GROUP BY station_id) x),'[]'::jsonb)
 ) INTO result;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.read_partner_session_metrics(text) FROM PUBLIC;

-- Reviews: a completed booking can be reviewed straight away, even when the partner completed it
-- before the booked end time (early completion is allowed above).
CREATE OR REPLACE FUNCTION public.write_station_review(booking integer,stars integer,comment text) RETURNS bigint LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE b public.bookings; reviewer uuid; owner uuid; rid bigint;
BEGIN
 SELECT * INTO b FROM public.bookings WHERE id=booking FOR UPDATE;
 SELECT supabase_uid INTO reviewer FROM public.users WHERE id=b.user_id;
 SELECT u.supabase_uid INTO owner FROM public.stations s JOIN public.users u ON u.id=s.owner_id WHERE s.id=b.station_id;
 IF reviewer IS DISTINCT FROM auth.uid() OR reviewer IS NULL OR reviewer=owner OR upper(b.status)<>'COMPLETED' THEN RAISE EXCEPTION 'Only your completed reservations can be reviewed' USING ERRCODE='42501'; END IF;
 IF stars IS NULL OR stars NOT BETWEEN 1 AND 5 OR comment IS NULL OR length(btrim(comment)) NOT BETWEEN 3 AND 2000 THEN RAISE EXCEPTION 'Enter a rating and review' USING ERRCODE='22023'; END IF;
 INSERT INTO public.station_reviews(booking_id,station_id,author_id,rating,body) VALUES(b.id,b.station_id,reviewer,stars,btrim(comment)) RETURNING id INTO rid;
 PERFORM public.enqueue_platform_notification(owner,'review:'||rid,'A driver reviewed a completed reservation.','/notifications'); RETURN rid;
END $$;
REVOKE ALL ON FUNCTION public.write_station_review(integer,integer,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.write_station_review(integer,integer,text) TO authenticated;

COMMIT;
