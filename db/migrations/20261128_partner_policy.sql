BEGIN;
-- Enable the owner-requested general policy only where no policy has been configured.
-- Relative, versioned URLs work on localhost, preview deployments and the production domain.
DO $$ BEGIN
 IF to_regclass('public.partner_requirements') IS NULL THEN
  RAISE EXCEPTION 'Apply the Phase 2 partner onboarding migration before the partner policy migration';
 END IF;
END $$;
UPDATE public.partner_requirements
SET policy_version='2026-11-28-v1',
 policies=jsonb_build_object(
  'terms','/partner-policy/2026-11-28-v1#terms',
  'privacy','/partner-policy/2026-11-28-v1#privacy',
  'safety','/partner-policy/2026-11-28-v1#safety',
  'commission','/partner-policy/2026-11-28-v1#commission',
  'cancellation','/partner-policy/2026-11-28-v1#cancellation'
 ),updated_at=now()
WHERE kind IN ('host','station') AND policy_version='unconfigured';
-- Preserve custom/published policies and existing application consent records.
COMMIT;
