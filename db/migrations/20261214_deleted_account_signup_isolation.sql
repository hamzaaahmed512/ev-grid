-- Keep a later signup from linking to a preserved, deleted person record.
-- Apply after 20261213_user_account_soft_delete.sql.
BEGIN;

CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_email text;
    v_name text;
    v_legacy_id integer;
BEGIN
    v_email := lower(new.email);
    v_name := left(coalesce(
        new.raw_user_meta_data->>'full_name',
        new.raw_user_meta_data->>'name',
        split_part(coalesce(v_email, ''), '@', 1),
        'EV Driver'
    ), 100);
    IF v_name IS NULL OR length(trim(v_name)) = 0 THEN
        v_name := 'EV Driver';
    END IF;

    SELECT id INTO v_legacy_id FROM public.users
    WHERE supabase_uid = new.id AND account_status = 'active' LIMIT 1;

    IF v_legacy_id IS NULL AND v_email IS NOT NULL THEN
        SELECT id INTO v_legacy_id FROM public.users
        WHERE lower(email) = v_email AND account_status = 'active' LIMIT 1;
    END IF;

    IF v_legacy_id IS NOT NULL THEN
        UPDATE public.users SET supabase_uid = new.id WHERE id = v_legacy_id;
    ELSIF v_email IS NOT NULL THEN
        INSERT INTO public.users (name, email, password_hash, supabase_uid, role)
        VALUES (v_name, v_email, md5(random()::text), new.id, 'driver')
        ON CONFLICT (email) DO UPDATE
        SET supabase_uid = excluded.supabase_uid
        WHERE public.users.account_status = 'active';
    END IF;

    RETURN new;
END;
$$;

COMMIT;
