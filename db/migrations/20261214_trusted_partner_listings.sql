-- Trusted partners: once a host or station application is approved, its owner can publish
-- locations and chargers straight away. Individual asset reviews become spot checks:
--   * pending  (not yet checked)  -> can be published and stays bookable
--   * approved (checked)          -> can be published and stays bookable
--   * rejected (taken down)       -> hidden from drivers until an admin approves it again
-- Partner edits keep a rejection in place; only an admin decision lifts it.
-- Safe to run more than once.
BEGIN;

CREATE OR REPLACE FUNCTION public.catalog_resource_ready(resource uuid) RETURNS boolean
LANGUAGE sql STABLE SECURITY DEFINER SET search_path='' AS $$
 SELECT EXISTS(SELECT 1 FROM public.partner_workspace_resources r JOIN public.partner_applications a ON a.id=r.application_id
 JOIN public.partner_asset_reviews v ON v.id=r.review_id JOIN public.user_roles g ON g.user_id=r.owner_id
 AND g.role=CASE r.partner_kind WHEN 'host' THEN 'host' ELSE 'station_operator' END AND g.revoked_at IS NULL
 WHERE r.id=resource AND a.status='approved' AND r.enabled AND v.status IN ('pending','approved'))
$$;
REVOKE ALL ON FUNCTION public.catalog_resource_ready(uuid) FROM PUBLIC;

-- Keep admin rejections sticky: partner edits and photo changes reset reviews to 'pending',
-- which must not undo a takedown. Admin decisions run inside partner_review_context.
CREATE OR REPLACE FUNCTION public.keep_rejected_asset_review() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF OLD.status='rejected' AND NEW.status='pending' AND NOT EXISTS(
   SELECT 1 FROM public.partner_review_context c WHERE c.transaction_id=txid_current() AND c.actor_id=auth.uid()) THEN
  NEW.status:='rejected'; NEW.safety_verified:=false; NEW.reviewed_by:=OLD.reviewed_by; NEW.reviewed_at:=OLD.reviewed_at;
 END IF;
 RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.keep_rejected_asset_review() FROM PUBLIC;
DROP TRIGGER IF EXISTS keep_rejected_asset_review ON public.partner_asset_reviews;
CREATE TRIGGER keep_rejected_asset_review BEFORE UPDATE ON public.partner_asset_reviews FOR EACH ROW EXECUTE FUNCTION public.keep_rejected_asset_review();

COMMIT;
