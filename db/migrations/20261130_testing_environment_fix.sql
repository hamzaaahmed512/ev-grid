BEGIN;
-- Apply after 20261130_testing_environment.sql. Additive: no station, booking or user is deleted.
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS vehicle_id integer REFERENCES public.vehicles(id);
CREATE INDEX IF NOT EXISTS bookings_vehicle_id_idx ON public.bookings(vehicle_id) WHERE vehicle_id IS NOT NULL;
-- Public discovery uses the reviewed partner catalog. Legacy station rows are retained for existing records.
CREATE OR REPLACE FUNCTION public.catalog_discovery(station_filter integer DEFAULT NULL,city_filter text DEFAULT NULL) RETURNS jsonb LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT coalesce(jsonb_agg(jsonb_build_object('id',s.id,'name',s.name,'city',s.city,'address',s.address,'latitude',s.latitude,'longitude',s.longitude,'status',s.status,'price_per_kwh',coalesce((SELECT min(c.price_per_kwh) FROM public.connectors c WHERE c.station_id=s.id AND public.catalog_connector_visible(c.id)),s.price_per_kwh),'type',s.type,'created_at',s.created_at,
 'is_demo',s.testing_dataset_id IS NOT NULL,'demo_image',CASE WHEN s.testing_dataset_id IS NOT NULL THEN '/illustrations/testing-charger.svg' ELSE NULL END,'booking_mode',coalesce((SELECT mode FROM public.partner_booking_preferences WHERE resource_id=r.id),'instant'),'verified_partner',s.partner_location_id IS NOT NULL AND s.testing_dataset_id IS NULL,'approximate_location',s.type='P2P' AND s.partner_location_id IS NOT NULL,'status_source',CASE WHEN s.partner_location_id IS NULL THEN 'last_known' ELSE 'manual' END,
 'photo_id',CASE WHEN s.type='B2P' AND s.partner_location_id IS NOT NULL THEN (SELECT p.id FROM public.partner_resource_photos p WHERE p.resource_id=r.id ORDER BY p.created_at DESC,p.id DESC LIMIT 1) ELSE NULL END,
 'amenities',coalesce(r.data->'amenities','[]'::jsonb),'hours',coalesce((SELECT cal.week FROM public.partner_calendars cal WHERE cal.resource_id=r.id),(SELECT cal.week FROM public.partner_calendars cal WHERE cal.station_id=s.id),'[]'::jsonb),
 'rating',coalesce((SELECT round(avg(v.rating),2) FROM public.station_reviews v WHERE v.station_id=s.id AND NOT v.hidden),0),'review_count',(SELECT count(*) FROM public.station_reviews v WHERE v.station_id=s.id AND NOT v.hidden),
 'connectors',coalesce((SELECT jsonb_agg(jsonb_build_object('id',c.id,'connector_type',c.connector_type,'max_power_kw',coalesce(c.power_kw,c.max_power_kw),'price_per_kwh',c.price_per_kwh,'charging_type',c.charging_type,'status',CASE WHEN cr.manual_status IN ('offline','maintenance') OR r.manual_status IN ('offline','maintenance') THEN 'OFFLINE' ELSE c.status END)) FROM public.connectors c LEFT JOIN public.partner_workspace_resources cr ON cr.id=c.partner_charger_id WHERE c.station_id=s.id AND public.catalog_connector_visible(c.id)),'[]'::jsonb)) ORDER BY s.id),'[]'::jsonb)
 FROM public.stations s LEFT JOIN public.partner_workspace_resources r ON r.id=s.partner_location_id WHERE s.partner_location_id IS NOT NULL AND public.catalog_station_visible(s.id) AND (station_filter IS NULL OR s.id=station_filter) AND (city_filter IS NULL OR s.city ILIKE '%'||left(city_filter,100)||'%')
$$;
REVOKE ALL ON FUNCTION public.catalog_discovery(integer,text) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.catalog_discovery(integer,text) TO anon,authenticated,service_role;
NOTIFY pgrst, 'reload schema';
COMMIT;
