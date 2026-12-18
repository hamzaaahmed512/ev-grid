-- Profile photos for the other person on a reservation, so Messages can show real faces.
-- Drivers get the charger owner's photo; hosts and stations get the driver's photo.
-- Only for reservations the caller is part of. Safe to run more than once.
CREATE OR REPLACE FUNCTION public.booking_contact_photos(ids integer[])
RETURNS TABLE(booking_id integer, photo text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT b.id,
  nullif(coalesce(au.raw_user_meta_data->>'avatar_url', au.raw_user_meta_data->>'picture', other.profile_image_url), '')
 FROM public.bookings b
 JOIN public.stations s ON s.id = b.station_id
 JOIN public.users me ON me.supabase_uid = auth.uid()
 JOIN public.users other ON other.id = CASE WHEN b.user_id = me.id THEN s.owner_id ELSE b.user_id END
 LEFT JOIN auth.users au ON au.id = other.supabase_uid
 WHERE b.id = ANY(ids[1:100]) AND (b.user_id = me.id OR s.owner_id = me.id)
$$;
REVOKE ALL ON FUNCTION public.booking_contact_photos(integer[]) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.booking_contact_photos(integer[]) TO authenticated;
