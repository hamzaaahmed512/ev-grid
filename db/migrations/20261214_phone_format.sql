-- Phone numbers: exactly 11 digits starting with 03 (e.g. 03001234567).
-- NOT VALID: older rows (e.g. "+92 300 1234567") are left alone, but every new or edited value must match.
-- Safe to run more than once.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'users_phone_format') THEN
    ALTER TABLE public.users ADD CONSTRAINT users_phone_format
      CHECK (phone IS NULL OR phone = '' OR phone ~ '^03[0-9]{9}$') NOT VALID;
  END IF;
  IF to_regclass('public.service_provider_profiles') IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'service_provider_profiles_phone_format') THEN
    ALTER TABLE public.service_provider_profiles ADD CONSTRAINT service_provider_profiles_phone_format
      CHECK (contact_phone IS NULL OR contact_phone = '' OR contact_phone ~ '^03[0-9]{9}$') NOT VALID;
  END IF;
  IF to_regclass('public.marketplace_inquiries') IS NOT NULL
     AND NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'marketplace_inquiries_phone_format') THEN
    ALTER TABLE public.marketplace_inquiries ADD CONSTRAINT marketplace_inquiries_phone_format
      CHECK (contact_phone IS NULL OR contact_phone = '' OR contact_phone ~ '^03[0-9]{9}$') NOT VALID;
  END IF;
END $$;
