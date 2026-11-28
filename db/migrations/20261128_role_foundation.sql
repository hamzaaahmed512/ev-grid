BEGIN;
-- Reuse the existing identity bridge from 20261115_supabase_auth_link.sql.
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM information_schema.columns
    WHERE table_schema = 'public' AND table_name = 'users' AND column_name = 'supabase_uid') THEN
    RAISE EXCEPTION 'Apply 20261115_supabase_auth_link.sql before role_foundation';
  END IF;
END $$;
CREATE TABLE IF NOT EXISTS public.user_roles (
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role text NOT NULL CHECK (role IN ('driver','host','station_operator','admin')),
  granted_at timestamptz NOT NULL DEFAULT now(),
  granted_by uuid REFERENCES auth.users(id),
  revoked_at timestamptz,
  PRIMARY KEY (user_id, role)
);
CREATE INDEX IF NOT EXISTS user_roles_active_role_idx ON public.user_roles(role) WHERE revoked_at IS NULL;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.user_roles FROM anon, authenticated;
GRANT SELECT ON public.user_roles TO authenticated;
DROP POLICY IF EXISTS own_roles_read ON public.user_roles;
CREATE POLICY own_roles_read ON public.user_roles FOR SELECT TO authenticated USING (user_id = auth.uid());
CREATE OR REPLACE FUNCTION public.assign_default_driver_role()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  INSERT INTO public.user_roles(user_id, role) VALUES (NEW.id, 'driver') ON CONFLICT DO NOTHING;
  RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION public.assign_default_driver_role() FROM PUBLIC;
DROP TRIGGER IF EXISTS ev_grid_default_driver_role ON auth.users;
CREATE TRIGGER ev_grid_default_driver_role AFTER INSERT ON auth.users
FOR EACH ROW EXECUTE FUNCTION public.assign_default_driver_role();
INSERT INTO public.user_roles(user_id, role) SELECT id, 'driver' FROM auth.users ON CONFLICT DO NOTHING;
-- Only trusted provisioning may write identity/role columns. Keep profile edits.
REVOKE INSERT, UPDATE ON public.users FROM anon, authenticated;
GRANT UPDATE(name, phone, city, profile_image_url) ON public.users TO authenticated;
-- Privileged legacy roles require explicit operator review and grants; never
-- import from editable user metadata. Existing data and ownership stay intact.
COMMIT;
