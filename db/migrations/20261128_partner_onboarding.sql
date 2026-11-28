BEGIN;
CREATE TABLE IF NOT EXISTS public.partner_requirements (
  kind text PRIMARY KEY CHECK(kind IN ('host','station')),
  country text NOT NULL DEFAULT 'Pakistan',
  required_fields text[] NOT NULL,
  required_documents text[] NOT NULL,
  policy_version text NOT NULL DEFAULT 'unconfigured',
  policies jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_at timestamptz NOT NULL DEFAULT now()
);
INSERT INTO public.partner_requirements(kind,required_fields,required_documents) VALUES
('host',ARRAY['legalName','phone','country','province','city','identityType','identityNumber','ownership','listingName','address','postalCode','latitude','longitude','parking','accessInstructions','manufacturer','model','chargingType','connectors','power','ports','vehicles','smart','installation','priceKwh','minDuration','maxDuration','days','openTime','closeTime','bookingMode','cancellation'],ARRAY['profile','identityFront','identityBack','ownershipProof','safety','chargerPhoto','parkingPhoto']),
('station',ARRAY['country','businessName','businessType','registrationNumber','businessEmail','phone','website','businessAddress','stationCount','representativeName','designation','representativePhone','representativeEmail','identityType','identityNumber','stationName','description','address','latitude','longitude','openTime','closeTime','supportContact','parkingSpaces','accessibility','cancellation','chargers'],ARRAY['logo','identityFront','identityBack','authorization','businessRegistration','stationOwnership','safety','stationPhoto','chargerPhoto'])
ON CONFLICT(kind) DO NOTHING;
ALTER TABLE public.partner_requirements ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.partner_requirements FROM anon,authenticated;
GRANT SELECT ON public.partner_requirements TO anon,authenticated;
DROP POLICY IF EXISTS partner_requirements_read ON public.partner_requirements;
CREATE POLICY partner_requirements_read ON public.partner_requirements FOR SELECT USING(true);

CREATE TABLE IF NOT EXISTS public.partner_applications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  kind text NOT NULL REFERENCES public.partner_requirements(kind),
  reference text GENERATED ALWAYS AS ('EG-' || upper(replace(id::text,'-',''))) STORED UNIQUE,
  status text NOT NULL DEFAULT 'draft' CHECK(status IN ('draft','pending','under_review','information_required','approved','rejected','suspended')),
  data jsonb NOT NULL DEFAULT '{}'::jsonb CHECK(jsonb_typeof(data)='object' AND octet_length(data::text)<=100000),
  step integer NOT NULL DEFAULT 0 CHECK(step BETWEEN 0 AND 6),
  version integer NOT NULL DEFAULT 1,
  submitted_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE(user_id,kind)
);
CREATE INDEX IF NOT EXISTS partner_applications_status_idx ON public.partner_applications(status,created_at);
CREATE TABLE IF NOT EXISTS public.verification_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  application_id uuid NOT NULL REFERENCES public.partner_applications(id) ON DELETE CASCADE,
  kind text NOT NULL CHECK(kind ~ '^[a-zA-Z]{2,40}$'),
  unit_serial text,
  path text NOT NULL UNIQUE,
  filename text NOT NULL CHECK(length(filename)<=150),
  mime text NOT NULL CHECK(mime IN ('image/jpeg','image/png','image/webp','application/pdf')),
  size integer NOT NULL CHECK(size BETWEEN 1 AND 4194304),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS verification_documents_application_idx ON public.verification_documents(application_id);
CREATE TABLE IF NOT EXISTS public.partner_application_events (
  id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  application_id uuid NOT NULL REFERENCES public.partner_applications(id) ON DELETE CASCADE,
  status text NOT NULL,
  message text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS partner_events_application_idx ON public.partner_application_events(application_id,created_at);

CREATE OR REPLACE FUNCTION public.guard_partner_application() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE req public.partner_requirements; k text; item jsonb; t numeric;
BEGIN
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
DROP TRIGGER IF EXISTS partner_application_guard ON public.partner_applications;
CREATE TRIGGER partner_application_guard BEFORE INSERT OR UPDATE ON public.partner_applications FOR EACH ROW EXECUTE FUNCTION public.guard_partner_application();

CREATE OR REPLACE FUNCTION public.record_partner_event() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
  IF TG_OP='INSERT' OR NEW.status IS DISTINCT FROM OLD.status THEN
    INSERT INTO public.partner_application_events(application_id,status,message) VALUES(NEW.id,NEW.status,
      CASE NEW.status WHEN 'draft' THEN 'Application draft created' WHEN 'pending' THEN 'Application submitted for review' ELSE 'Application status updated' END);
  END IF; RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS partner_application_event ON public.partner_applications;
CREATE TRIGGER partner_application_event AFTER INSERT OR UPDATE ON public.partner_applications FOR EACH ROW EXECUTE FUNCTION public.record_partner_event();

ALTER TABLE public.partner_applications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.verification_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.partner_application_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.partner_applications,public.verification_documents,public.partner_application_events FROM anon,authenticated;
GRANT SELECT,INSERT,UPDATE ON public.partner_applications TO authenticated;
GRANT SELECT,INSERT,DELETE ON public.verification_documents TO authenticated;
GRANT SELECT ON public.partner_application_events TO authenticated;
DROP POLICY IF EXISTS own_partner_read ON public.partner_applications;
CREATE POLICY own_partner_read ON public.partner_applications FOR SELECT TO authenticated USING(user_id=auth.uid());
DROP POLICY IF EXISTS own_partner_insert ON public.partner_applications;
CREATE POLICY own_partner_insert ON public.partner_applications FOR INSERT TO authenticated WITH CHECK(user_id=auth.uid() AND status='draft');
DROP POLICY IF EXISTS own_partner_update ON public.partner_applications;
CREATE POLICY own_partner_update ON public.partner_applications FOR UPDATE TO authenticated USING(user_id=auth.uid()) WITH CHECK(user_id=auth.uid());
DROP POLICY IF EXISTS own_documents_read ON public.verification_documents;
CREATE POLICY own_documents_read ON public.verification_documents FOR SELECT TO authenticated USING(EXISTS(SELECT 1 FROM public.partner_applications a WHERE a.id=application_id AND a.user_id=auth.uid()));
DROP POLICY IF EXISTS own_documents_insert ON public.verification_documents;
CREATE POLICY own_documents_insert ON public.verification_documents FOR INSERT TO authenticated WITH CHECK(EXISTS(SELECT 1 FROM public.partner_applications a WHERE a.id=application_id AND a.user_id=auth.uid() AND a.status IN ('draft','information_required','rejected')));
DROP POLICY IF EXISTS own_documents_delete ON public.verification_documents;
CREATE POLICY own_documents_delete ON public.verification_documents FOR DELETE TO authenticated USING(EXISTS(SELECT 1 FROM public.partner_applications a WHERE a.id=application_id AND a.user_id=auth.uid() AND a.status IN ('draft','information_required','rejected')));
DROP POLICY IF EXISTS own_events_read ON public.partner_application_events;
CREATE POLICY own_events_read ON public.partner_application_events FOR SELECT TO authenticated USING(EXISTS(SELECT 1 FROM public.partner_applications a WHERE a.id=application_id AND a.user_id=auth.uid()));

INSERT INTO storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
VALUES('partner-verification','partner-verification',false,4194304,ARRAY['image/jpeg','image/png','image/webp','application/pdf'])
ON CONFLICT(id) DO UPDATE SET public=false,file_size_limit=4194304,allowed_mime_types=EXCLUDED.allowed_mime_types;
-- No authenticated upload policy: only the validating server can upload files.
-- Restrictive policies also defend this bucket against unrelated, broad
-- permissive policies an operator may already have on storage.objects.
CREATE OR REPLACE FUNCTION public.can_read_partner_object(object_path text) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
  SELECT EXISTS(SELECT 1 FROM public.verification_documents d
    JOIN public.partner_applications a ON a.id=d.application_id
    WHERE d.path=object_path AND a.user_id=auth.uid())
$$;
REVOKE ALL ON FUNCTION public.can_read_partner_object(text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.can_read_partner_object(text) TO anon,authenticated;
DROP POLICY IF EXISTS partner_private_read_boundary ON storage.objects;
CREATE POLICY partner_private_read_boundary ON storage.objects AS RESTRICTIVE FOR SELECT TO anon,authenticated
USING(bucket_id<>'partner-verification' OR public.can_read_partner_object(name));
DROP POLICY IF EXISTS partner_private_insert_boundary ON storage.objects;
CREATE POLICY partner_private_insert_boundary ON storage.objects AS RESTRICTIVE FOR INSERT TO anon,authenticated
WITH CHECK(bucket_id<>'partner-verification');
DROP POLICY IF EXISTS partner_private_update_boundary ON storage.objects;
CREATE POLICY partner_private_update_boundary ON storage.objects AS RESTRICTIVE FOR UPDATE TO anon,authenticated
USING(bucket_id<>'partner-verification') WITH CHECK(bucket_id<>'partner-verification');
DROP POLICY IF EXISTS partner_private_delete_boundary ON storage.objects;
CREATE POLICY partner_private_delete_boundary ON storage.objects AS RESTRICTIVE FOR DELETE TO anon,authenticated
USING(bucket_id<>'partner-verification');
DROP POLICY IF EXISTS partner_document_owner_read ON storage.objects;
CREATE POLICY partner_document_owner_read ON storage.objects FOR SELECT TO authenticated USING(
  bucket_id='partner-verification' AND EXISTS(SELECT 1 FROM public.verification_documents d JOIN public.partner_applications a ON a.id=d.application_id WHERE d.path=name AND a.user_id=auth.uid())
);
CREATE OR REPLACE FUNCTION public.guard_partner_document() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE a public.partner_applications; obj storage.objects;
BEGIN
  SELECT * INTO a FROM public.partner_applications WHERE id=CASE WHEN TG_OP='DELETE' THEN OLD.application_id ELSE NEW.application_id END FOR UPDATE;
  IF a.user_id IS DISTINCT FROM auth.uid() OR a.status NOT IN ('draft','information_required','rejected') THEN RAISE EXCEPTION 'Application documents are locked'; END IF;
  IF TG_OP='DELETE' THEN RETURN OLD; END IF;
  IF a.data->'privacyConsent' IS DISTINCT FROM 'true'::jsonb THEN RAISE EXCEPTION 'Consent to private verification storage is required'; END IF;
  IF NEW.kind IN ('profile','logo','chargerPhoto','parkingPhoto','stationPhoto') AND NEW.mime='application/pdf' THEN RAISE EXCEPTION 'Photographs must be image files'; END IF;
  IF NEW.unit_serial IS NOT NULL THEN
    IF NEW.kind<>'chargerPhoto' OR a.kind<>'station' OR length(NEW.unit_serial)>150 THEN RAISE EXCEPTION 'Invalid charger photograph association'; END IF;
    IF NOT EXISTS(SELECT 1 FROM jsonb_array_elements(a.data->'chargers') unit WHERE unit->>'serial'=NEW.unit_serial) THEN RAISE EXCEPTION 'Charger serial does not belong to this application'; END IF;
  END IF;
  IF split_part(NEW.path,'/',1)<>a.user_id::text OR split_part(NEW.path,'/',2)<>a.id::text THEN RAISE EXCEPTION 'Invalid document ownership'; END IF;
  SELECT * INTO obj FROM storage.objects WHERE bucket_id='partner-verification' AND name=NEW.path;
  IF obj.id IS NULL OR obj.metadata->>'mimetype' IS DISTINCT FROM NEW.mime OR (obj.metadata->>'size')::integer IS DISTINCT FROM NEW.size THEN RAISE EXCEPTION 'A validated upload is required'; END IF;
  IF (SELECT count(*) FROM public.verification_documents WHERE application_id=a.id)>=30 THEN RAISE EXCEPTION 'Maximum 30 documents per application'; END IF;
  RETURN NEW;
END $$;
DROP TRIGGER IF EXISTS partner_document_guard ON public.verification_documents;
CREATE TRIGGER partner_document_guard BEFORE INSERT OR DELETE ON public.verification_documents FOR EACH ROW EXECUTE FUNCTION public.guard_partner_document();
REVOKE ALL ON FUNCTION public.guard_partner_document(),public.guard_partner_application(),public.record_partner_event() FROM PUBLIC;
COMMIT;
