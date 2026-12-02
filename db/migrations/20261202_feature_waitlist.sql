BEGIN;

CREATE TABLE public.feature_waitlist (
  feature text NOT NULL,
  email text NOT NULL CHECK (email = lower(btrim(email)) AND char_length(email) BETWEEN 3 AND 254),
  signed_up_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (feature, email)
);

ALTER TABLE public.feature_waitlist ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.feature_waitlist FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT ON public.feature_waitlist TO service_role;

COMMIT;
