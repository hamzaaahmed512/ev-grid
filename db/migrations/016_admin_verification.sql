BEGIN;
-- Apply Phase 1 and Phase 2 first. No legacy station or connector is published.
CREATE OR REPLACE FUNCTION public.is_partner_admin() RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT EXISTS(SELECT 1 FROM public.user_roles WHERE user_id=auth.uid() AND role='admin' AND revoked_at IS NULL)
$$;
REVOKE ALL ON FUNCTION public.is_partner_admin() FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.is_partner_admin() TO authenticated;
ALTER TABLE public.partner_applications ADD COLUMN IF NOT EXISTS approved_at timestamptz,
  ADD COLUMN IF NOT EXISTS approved_by uuid;
CREATE TABLE IF NOT EXISTS public.partner_review_context (
  transaction_id bigint PRIMARY KEY, application_id uuid NOT NULL, actor_id uuid NOT NULL
);
REVOKE ALL ON public.partner_review_context FROM PUBLIC,anon,authenticated;
ALTER TABLE public.partner_review_context ENABLE ROW LEVEL SECURITY;
CREATE TABLE IF NOT EXISTS public.partner_review_audit (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  application_id uuid NOT NULL REFERENCES public.partner_applications(id) ON DELETE RESTRICT,
  actor_id uuid NOT NULL, action text NOT NULL, target_id uuid,
  previous_state jsonb, next_state jsonb, message text NOT NULL CHECK(length(message) BETWEEN 1 AND 4000),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS partner_audit_application_idx ON public.partner_review_audit(application_id,id);
CREATE TABLE IF NOT EXISTS public.partner_asset_reviews (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid NOT NULL REFERENCES public.partner_applications(id) ON DELETE RESTRICT,
  kind text NOT NULL CHECK(kind IN ('location','charger')), unit_key text NOT NULL,
  snapshot jsonb NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK(status IN ('pending','approved','rejected')),
  safety_verified boolean NOT NULL DEFAULT false,
  reviewed_by uuid, reviewed_at timestamptz,
  UNIQUE(application_id,kind,unit_key),
  CHECK(status<>'approved' OR safety_verified)
);
ALTER TABLE public.partner_review_audit ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.partner_asset_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.partner_review_audit,public.partner_asset_reviews FROM PUBLIC,anon,authenticated;
GRANT SELECT ON public.partner_review_audit,public.partner_asset_reviews TO authenticated;
DROP POLICY IF EXISTS admin_review_audit_read ON public.partner_review_audit;
CREATE POLICY admin_review_audit_read ON public.partner_review_audit FOR SELECT TO authenticated USING(public.is_partner_admin());
DROP POLICY IF EXISTS asset_review_read ON public.partner_asset_reviews;
CREATE POLICY asset_review_read ON public.partner_asset_reviews FOR SELECT TO authenticated USING(public.is_partner_admin() OR EXISTS(
  SELECT 1 FROM public.partner_applications a WHERE a.id=application_id AND a.user_id=auth.uid()));
DROP POLICY IF EXISTS admin_partner_read ON public.partner_applications;
CREATE POLICY admin_partner_read ON public.partner_applications FOR SELECT TO authenticated USING(public.is_partner_admin() AND status<>'draft');
DROP POLICY IF EXISTS admin_documents_read ON public.verification_documents;
CREATE POLICY admin_documents_read ON public.verification_documents FOR SELECT TO authenticated USING(public.is_partner_admin() AND EXISTS(
  SELECT 1 FROM public.partner_applications a WHERE a.id=application_id AND a.status<>'draft'));
DROP POLICY IF EXISTS admin_events_read ON public.partner_application_events;
CREATE POLICY admin_events_read ON public.partner_application_events FOR SELECT TO authenticated USING(public.is_partner_admin());
-- Private storage keeps its owner-only policy. Admin previews use the audited server endpoint.
CREATE OR REPLACE FUNCTION public.guard_partner_application() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE req public.partner_requirements; k text; item jsonb; t numeric;
BEGIN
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

-- Refresh evidence on every submission. Prior decisions remain in the audit log.
CREATE OR REPLACE FUNCTION public.prepare_partner_assets(application uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE a public.partner_applications; item jsonb;
BEGIN
  SELECT * INTO a FROM public.partner_applications WHERE id=application;
  INSERT INTO public.partner_asset_reviews(application_id,kind,unit_key,snapshot)
  VALUES(a.id,'location','location',jsonb_build_object('name',coalesce(a.data->>'listingName',a.data->>'stationName'),
    'address',a.data->'address','latitude',a.data->'latitude','longitude',a.data->'longitude','accessInstructions',a.data->'accessInstructions'))
  ON CONFLICT(application_id,kind,unit_key) DO UPDATE SET snapshot=excluded.snapshot,status='pending',safety_verified=false,reviewed_at=NULL,reviewed_by=NULL;
  -- Obsolete units are retained privately as rejected, with historical decisions in audit.
  UPDATE public.partner_asset_reviews SET status='rejected',safety_verified=false WHERE application_id=a.id AND kind='charger';
  FOR item IN SELECT value FROM jsonb_array_elements(CASE WHEN a.kind='host' THEN jsonb_build_array(a.data) ELSE a.data->'chargers' END) LOOP
    INSERT INTO public.partner_asset_reviews(application_id,kind,unit_key,snapshot)
    VALUES(a.id,'charger',CASE WHEN a.kind='host' THEN 'host' ELSE item->>'serial' END,item)
    ON CONFLICT(application_id,kind,unit_key) DO UPDATE SET snapshot=excluded.snapshot,status='pending',safety_verified=false,reviewed_at=NULL,reviewed_by=NULL;
  END LOOP;
END $$;
REVOKE ALL ON FUNCTION public.prepare_partner_assets(uuid) FROM PUBLIC;
CREATE OR REPLACE FUNCTION public.reset_partner_assets_on_submission() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF NEW.status='pending' AND OLD.status IS DISTINCT FROM NEW.status THEN
    PERFORM public.prepare_partner_assets(NEW.id);
    INSERT INTO public.partner_review_audit(application_id,actor_id,action,message)
    VALUES(NEW.id,NEW.user_id,'submission','Submitted evidence; asset verification reset');
  END IF; RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.reset_partner_assets_on_submission() FROM PUBLIC;
DROP TRIGGER IF EXISTS partner_assets_on_submission ON public.partner_applications;
CREATE TRIGGER partner_assets_on_submission AFTER UPDATE ON public.partner_applications
FOR EACH ROW EXECUTE FUNCTION public.reset_partner_assets_on_submission();
DO $$ DECLARE a record; BEGIN
  FOR a IN SELECT id FROM public.partner_applications WHERE status IN ('pending','under_review','approved','suspended') LOOP
    IF NOT EXISTS(SELECT 1 FROM public.partner_asset_reviews WHERE application_id=a.id) THEN
      PERFORM public.prepare_partner_assets(a.id);
    END IF;
  END LOOP;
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
    IF r.kind='charger' AND a.kind='station' AND NOT EXISTS(SELECT 1 FROM jsonb_array_elements(a.data->'chargers') u WHERE u->>'serial'=r.unit_key) THEN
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

CREATE OR REPLACE FUNCTION public.audit_partner_document_access(document uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE d public.verification_documents;
BEGIN
  IF NOT public.is_partner_admin() THEN RAISE EXCEPTION 'Administrator access required' USING ERRCODE='42501'; END IF;
  SELECT * INTO d FROM public.verification_documents WHERE id=document;
  IF d.id IS NULL THEN RAISE EXCEPTION 'Document not found' USING ERRCODE='P0002'; END IF;
  INSERT INTO public.partner_review_audit(application_id,actor_id,action,target_id,message)
  VALUES(d.application_id,auth.uid(),'document_preview',d.id,'Requested a short-lived private document link');
END $$;
REVOKE ALL ON FUNCTION public.audit_partner_document_access(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.audit_partner_document_access(uuid) TO authenticated;
COMMIT;
