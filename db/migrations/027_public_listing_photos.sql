BEGIN;

ALTER TABLE public.partner_resource_photos
 ADD COLUMN is_listing_photo boolean NOT NULL DEFAULT false,
 ADD COLUMN is_primary boolean NOT NULL DEFAULT false,
 ADD CONSTRAINT partner_listing_primary_check CHECK (NOT is_primary OR is_listing_photo);

CREATE UNIQUE INDEX partner_listing_primary_idx
 ON public.partner_resource_photos(resource_id) WHERE is_primary;
CREATE INDEX partner_listing_photos_idx
 ON public.partner_resource_photos(resource_id,created_at,id) WHERE is_listing_photo;

CREATE FUNCTION public.manage_partner_listing_photo(
 resource uuid, expected_version integer, action text, photo uuid,
 object_path text, original_name text, content_type text, bytes integer
) RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE
 a public.partner_applications;
 r public.partner_workspace_resources;
 obj storage.objects;
 result uuid;
 replace_primary boolean;
BEGIN
 SELECT p.* INTO a FROM public.partner_applications p
 JOIN public.partner_workspace_resources w ON w.application_id=p.id
 WHERE w.id=resource FOR UPDATE OF p;
 SELECT * INTO r FROM public.partner_workspace_resources WHERE id=resource FOR UPDATE;
 IF r.id IS NULL OR r.resource_type<>'location' OR r.owner_id IS DISTINCT FROM auth.uid()
    OR NOT public.partner_has_role(r.partner_kind) OR a.status IS DISTINCT FROM 'approved' THEN
   RAISE EXCEPTION 'Location access denied' USING ERRCODE='42501';
 END IF;
 IF r.version IS DISTINCT FROM expected_version THEN
   RAISE EXCEPTION 'Location changed; reload first' USING ERRCODE='40001';
 END IF;

 IF action='upload' THEN
   IF content_type IS NULL OR content_type NOT IN ('image/jpeg','image/png','image/webp')
      OR bytes IS NULL OR bytes NOT BETWEEN 1 AND 4194304
      OR original_name IS NULL OR length(original_name)>150
      OR split_part(object_path,'/',1) IS DISTINCT FROM r.owner_id::text
      OR split_part(object_path,'/',2) IS DISTINCT FROM 'listing'
      OR split_part(object_path,'/',3) IS DISTINCT FROM r.id::text THEN
     RAISE EXCEPTION 'Invalid photo metadata' USING ERRCODE='22023';
   END IF;
   SELECT * INTO obj FROM storage.objects WHERE bucket_id='partner-verification' AND name=object_path;
   IF obj.id IS NULL OR obj.metadata->>'mimetype' IS DISTINCT FROM content_type
      OR (obj.metadata->>'size')::integer IS DISTINCT FROM bytes THEN
     RAISE EXCEPTION 'Validated photo upload required' USING ERRCODE='22023';
   END IF;
   IF (SELECT count(*) FROM public.partner_resource_photos WHERE resource_id=r.id AND is_listing_photo)>=10 THEN
     RAISE EXCEPTION 'Maximum 10 listing photos per location' USING ERRCODE='22023';
   END IF;
   INSERT INTO public.partner_resource_photos(resource_id,path,filename,mime,size,is_listing_photo,is_primary)
   VALUES(r.id,object_path,original_name,content_type,bytes,true,
     NOT EXISTS(SELECT 1 FROM public.partner_resource_photos WHERE resource_id=r.id AND is_listing_photo))
   RETURNING id INTO result;
 ELSIF action='remove' THEN
   DELETE FROM public.partner_resource_photos WHERE id=photo AND resource_id=r.id AND is_listing_photo
   RETURNING id,is_primary INTO result,replace_primary;
   IF replace_primary THEN
     UPDATE public.partner_resource_photos SET is_primary=true WHERE id=(
       SELECT id FROM public.partner_resource_photos WHERE resource_id=r.id AND is_listing_photo ORDER BY created_at,id LIMIT 1
     );
   END IF;
 ELSIF action='primary' THEN
   SELECT id INTO result FROM public.partner_resource_photos WHERE id=photo AND resource_id=r.id AND is_listing_photo;
   IF result IS NOT NULL THEN
     UPDATE public.partner_resource_photos SET is_primary=false WHERE resource_id=r.id AND is_primary AND id<>result;
     UPDATE public.partner_resource_photos SET is_primary=true WHERE id=result;
   END IF;
 ELSE
   RAISE EXCEPTION 'Invalid photo action' USING ERRCODE='22023';
 END IF;
 IF result IS NULL THEN
   RAISE EXCEPTION 'Listing photo not found' USING ERRCODE='P0002';
 END IF;
 UPDATE public.partner_workspace_resources SET version=version+1,updated_at=now() WHERE id=r.id;
 RETURN result;
END $$;
REVOKE ALL ON FUNCTION public.manage_partner_listing_photo(uuid,integer,text,uuid,text,text,text,integer) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.manage_partner_listing_photo(uuid,integer,text,uuid,text,text,text,integer) TO authenticated;

CREATE OR REPLACE FUNCTION public.change_partner_resource_photo(resource uuid,expected_version integer,photo uuid,object_path text,original_name text,content_type text,bytes integer)
RETURNS uuid LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE a public.partner_applications; r public.partner_workspace_resources; obj storage.objects; result uuid;
BEGIN
 SELECT p.* INTO a FROM public.partner_applications p JOIN public.partner_workspace_resources w ON w.application_id=p.id WHERE w.id=resource FOR UPDATE OF p;
 SELECT * INTO r FROM public.partner_workspace_resources WHERE id=resource FOR UPDATE;
 IF r.id IS NULL OR r.owner_id IS DISTINCT FROM auth.uid() OR NOT public.partner_has_role(r.partner_kind) OR a.status<>'approved' THEN RAISE EXCEPTION 'Resource access denied' USING ERRCODE='42501'; END IF;
 IF r.version IS DISTINCT FROM expected_version THEN RAISE EXCEPTION 'Resource changed; reload first' USING ERRCODE='40001'; END IF;
 IF photo IS NOT NULL THEN
  DELETE FROM public.partner_resource_photos WHERE id=photo AND resource_id=r.id AND NOT is_listing_photo RETURNING id INTO result;
  IF result IS NULL THEN RAISE EXCEPTION 'Photo not found' USING ERRCODE='P0002'; END IF;
 ELSE
  IF content_type NOT IN ('image/jpeg','image/png','image/webp') OR bytes NOT BETWEEN 1 AND 4194304 OR original_name IS NULL OR length(original_name)>150 OR object_path IS NULL OR
   split_part(object_path,'/',1) IS DISTINCT FROM r.owner_id::text OR split_part(object_path,'/',2) IS DISTINCT FROM 'workspace' OR split_part(object_path,'/',3) IS DISTINCT FROM r.id::text THEN RAISE EXCEPTION 'Invalid photo metadata' USING ERRCODE='22023'; END IF;
  SELECT * INTO obj FROM storage.objects WHERE bucket_id='partner-verification' AND name=object_path;
  IF obj.id IS NULL OR obj.metadata->>'mimetype' IS DISTINCT FROM content_type OR (obj.metadata->>'size')::integer IS DISTINCT FROM bytes THEN RAISE EXCEPTION 'Validated photo upload required' USING ERRCODE='22023'; END IF;
  IF (SELECT count(*) FROM public.partner_resource_photos WHERE resource_id=r.id AND NOT is_listing_photo)>=10 THEN RAISE EXCEPTION 'Maximum 10 photos per resource' USING ERRCODE='22023'; END IF;
  INSERT INTO public.partner_resource_photos(resource_id,path,filename,mime,size) VALUES(r.id,object_path,original_name,content_type,bytes) RETURNING id INTO result;
 END IF;
 UPDATE public.partner_asset_reviews SET status='pending',safety_verified=false,reviewed_by=NULL,reviewed_at=NULL WHERE id=r.review_id;
 UPDATE public.partner_workspace_resources SET version=version+1,updated_at=now() WHERE id=r.id;
 INSERT INTO public.partner_review_audit(application_id,actor_id,action,target_id,message) VALUES(a.id,auth.uid(),'partner_photo_changed',r.review_id,'Partner changed photographs; verification reset');
 PERFORM public.touch_partner_workspace(a.id); RETURN result;
END $$;

CREATE FUNCTION public.catalog_listing_photo(station integer, selected_photo uuid DEFAULT NULL)
RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT jsonb_build_object('path',p.path,'mime',p.mime)
 FROM public.stations s JOIN public.partner_resource_photos p ON p.resource_id=s.partner_location_id
 WHERE s.id=station AND p.is_listing_photo AND public.catalog_station_visible(s.id)
   AND (selected_photo IS NULL OR p.id=selected_photo)
 ORDER BY p.is_primary DESC,p.created_at,p.id LIMIT 1
$$;
REVOKE ALL ON FUNCTION public.catalog_listing_photo(integer,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.catalog_listing_photo(integer,uuid) TO service_role;

CREATE OR REPLACE FUNCTION public.catalog_discovery(station_filter integer DEFAULT NULL,city_filter text DEFAULT NULL) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'city',s.city,'address',s.address,'latitude',s.latitude,'longitude',s.longitude,'status',s.status,'price_per_kwh',coalesce((SELECT min(c.price_per_kwh) FROM public.connectors c WHERE c.station_id=s.id AND public.catalog_connector_visible(c.id)),s.price_per_kwh),'type',s.type,'created_at',s.created_at,
 'is_demo',s.testing_dataset_id IS NOT NULL,'demo_image',CASE WHEN s.testing_dataset_id IS NOT NULL THEN '/illustrations/testing-charger.svg' ELSE NULL END,'booking_mode',coalesce((SELECT mode FROM public.partner_booking_preferences WHERE resource_id=r.id),'instant'),'verified_partner',s.partner_location_id IS NOT NULL AND s.testing_dataset_id IS NULL,'approximate_location',s.type='P2P' AND s.partner_location_id IS NOT NULL,'status_source',CASE WHEN s.partner_location_id IS NULL THEN 'last_known' ELSE 'manual' END,
 'photo_id',gallery.ids->0,'photo_ids',gallery.ids,
 'amenities',coalesce(r.data->'amenities','[]'::jsonb),'hours',coalesce((SELECT cal.week FROM public.partner_calendars cal WHERE cal.resource_id=r.id),(SELECT cal.week FROM public.partner_calendars cal WHERE cal.station_id=s.id),'[]'::jsonb),
 'rating',coalesce((SELECT round(avg(v.rating),2) FROM public.station_reviews v WHERE v.station_id=s.id AND NOT v.hidden),0),'review_count',(SELECT count(*) FROM public.station_reviews v WHERE v.station_id=s.id AND NOT v.hidden),
 'connectors',coalesce((SELECT jsonb_agg(jsonb_build_object('id',c.id,'connector_type',c.connector_type,'max_power_kw',coalesce(c.power_kw,c.max_power_kw),'price_per_kwh',c.price_per_kwh,'charging_type',c.charging_type,'status',CASE WHEN cr.manual_status IN ('offline','maintenance') OR r.manual_status IN ('offline','maintenance') THEN 'OFFLINE' ELSE c.status END)) FROM public.connectors c LEFT JOIN public.partner_workspace_resources cr ON cr.id=c.partner_charger_id WHERE c.station_id=s.id AND public.catalog_connector_visible(c.id)),'[]'::jsonb)) ORDER BY s.id),'[]'::jsonb)
 FROM public.stations s LEFT JOIN public.partner_workspace_resources r ON r.id=s.partner_location_id
 LEFT JOIN LATERAL (
   SELECT coalesce(jsonb_agg(p.id ORDER BY p.is_primary DESC,p.created_at,p.id),'[]'::jsonb) AS ids
   FROM public.partner_resource_photos p WHERE p.resource_id=r.id AND p.is_listing_photo
 ) gallery ON true
 WHERE s.partner_location_id IS NOT NULL AND public.catalog_station_visible(s.id) AND (station_filter IS NULL OR s.id=station_filter) AND (city_filter IS NULL OR s.city ILIKE '%'||left(city_filter,100)||'%')
$$;
REVOKE ALL ON FUNCTION public.catalog_discovery(integer,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.catalog_discovery(integer,text) TO anon,authenticated,service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
