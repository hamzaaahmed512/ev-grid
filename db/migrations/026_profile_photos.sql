INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES ('profile-photos', 'profile-photos', true, 5242880,
        ARRAY['image/jpeg', 'image/png', 'image/webp'])
ON CONFLICT (id) DO UPDATE SET
    public = EXCLUDED.public,
    file_size_limit = EXCLUDED.file_size_limit,
    allowed_mime_types = EXCLUDED.allowed_mime_types;

-- Public image URLs work without granting access to list other users' files.
CREATE POLICY profile_photos_read_boundary ON storage.objects AS RESTRICTIVE
FOR SELECT TO anon, authenticated
USING (bucket_id <> 'profile-photos' OR (storage.foldername(name))[1] = (SELECT auth.uid())::text);

CREATE POLICY profile_photos_insert_boundary ON storage.objects AS RESTRICTIVE
FOR INSERT TO anon, authenticated
WITH CHECK (bucket_id <> 'profile-photos' OR (storage.foldername(name))[1] = (SELECT auth.uid())::text);

CREATE POLICY profile_photos_update_boundary ON storage.objects AS RESTRICTIVE
FOR UPDATE TO anon, authenticated
USING (bucket_id <> 'profile-photos')
WITH CHECK (bucket_id <> 'profile-photos');

CREATE POLICY profile_photos_delete_boundary ON storage.objects AS RESTRICTIVE
FOR DELETE TO anon, authenticated
USING (bucket_id <> 'profile-photos' OR (storage.foldername(name))[1] = (SELECT auth.uid())::text);

CREATE POLICY profile_photos_owner_read ON storage.objects
FOR SELECT TO authenticated
USING (bucket_id = 'profile-photos' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text);

CREATE POLICY profile_photos_owner_upload ON storage.objects
FOR INSERT TO authenticated
WITH CHECK (bucket_id = 'profile-photos' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text);

CREATE POLICY profile_photos_owner_delete ON storage.objects
FOR DELETE TO authenticated
USING (bucket_id = 'profile-photos' AND (storage.foldername(name))[1] = (SELECT auth.uid())::text);
