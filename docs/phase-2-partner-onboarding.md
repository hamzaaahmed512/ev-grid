# Phase 2: partner onboarding

## Implemented

`/become-a-partner` presents host and station-partner choices. Existing List your charger, Become a host, and For businesses buttons now link there. The public navbar and driver workspace have a separate Become a Collaborator link. Host and Station Owner choices live on that dedicated page, not on login/signup. The collaborator page shares the existing public-site navbar, logo, typography and light palette. Host/station choices now open `/collaborator/register?kind=host` or `kind=station`, a dedicated collaborator registration page using the existing Google sign-in. Verified existing users continue directly to their application; anonymous or unverified visitors never fall back to the regular login page.

## Collaborator Google verification

The dedicated Host and Station Owner registration screens reuse the existing `GoogleSignIn` component and Supabase Google OAuth provider. New users create their normal EV Grid account through Google; existing users reuse their Google account. The allowlisted authentication return helper captures the selected `kind` and returns the Google-verified session to `/register/host` or `/register/station`. Ordinary driver login keeps its existing behavior. This is a shared authentication system with a dedicated collaborator entry screen, not a separate set of credentials.

The application pages and partner APIs require the authenticated user's `email_confirmed_at`. Verification establishes identity and email ownership only: submitting a partner application does not grant a host or station-operator role. Admin review and approval remain required. Callback failures return to the dedicated collaborator screen. Old `/login?next=/register/host` or station links redirect to that screen as well.

Keep the already configured Supabase Google provider, Google OAuth client, and permitted website/callback URLs. No new Google credentials or SMTP setup is needed for collaborator Google authentication. Password-based driver signup retains its normal Supabase email-confirmation behavior. No Google login was performed on the user's behalf during local testing; production OAuth still requires a real account test on an allowed origin.

Local authentication requires both `NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_ANON_KEY` in **`frontend/.env.local`**. Root-level environment files are not automatically loaded by the frontend workspace. Rebuild/restart after changing public settings because Next.js embeds them in browser bundles. A missing configuration now blocks Google authorization with a clear error instead of redirecting to the prerender placeholder. The ignored local file was restored from the existing site's verified public configuration; no service-role or private keys were copied. `node scripts/test-auth-configuration.cjs` verifies the missing-config guard and configured authorization URL without a live sign-in.

Each application has seven steps, inline field validation, a progress indicator, Previous/Continue controls, automatic account-based draft saving, manual saving, and a review/confirmation step. Drafts contain private information and are not written to localStorage. Version checks prevent silent overwrites from another tab. Failed saves are reported and unsaved navigation warns the user. One application per account and type prevents duplicates; the same application can be corrected and resubmitted after rejection or an information request.

Host forms cover personal/identity information, property/safety documents, private location and access instructions, equipment/photos, tariffs/availability, deferred payouts, and review. Station forms cover business/representative information, configurable verification documents, the first station, amenities, multiple charging units, unit-specific photographs, proposed pricing, deferred payouts, and review. Up to 20 charging units and 30 files per application are supported. Map selection uses click or drag; coordinates remain editable by keyboard. Geolocation runs only after the user presses its button. OpenStreetMap tiles load only when the user opens the map.

All locations, tariffs and units remain application proposals. This phase creates no public station, charger, active pricing rule, wallet, payout, or partner role. Residential locations and access instructions remain in owner-scoped application JSON. Photos and identity documents remain in a private bucket.

`/application-status` displays real application references, submission dates, statuses, immutable events, and available correction/resubmission actions. Pending/reviewed applications and their documents are locked. Driver access remains available. Dashboard unlocking is shown only when the partner role actually exists. Admin review APIs and automated role grants belong to Phase 3. Rejected/information-required states are supported by storage and form logic; there is no Phase 2 applicant-facing API that can set those states or approve an application.

## Database setup

After the Phase 1 identity/role migrations, review and run `db/migrations/20261128_partner_onboarding.sql` in the Supabase SQL editor, initially in staging. It is transactional and rerunnable. It creates:

- `partner_requirements`: editable by trusted operators only; country, required fields/documents, policy version and links.
- `partner_applications`: private drafts, type, reference, status, payload, version and timestamps.
- `verification_documents`: private object references, type, optional charger serial, file metadata.
- `partner_application_events`: immutable applicant-visible events, reserved for review feedback in the next phase.
- A private `partner-verification` storage bucket, RLS policies and validation/event triggers.

Authenticated users can read only their applications, documents and events. Applicants cannot grant roles, change application ownership, relax verification requirements, forge feedback, edit submitted applications, or delete submitted documents. Direct Storage uploads are not allowed for authenticated clients: uploads pass through the validating server. A database trigger checks registered file paths and actual Storage metadata. Document operations lock their application row, serializing them against submission.

SQL triggers independently validate submission requirements, consent, policy version, coordinates, charger power/prices/connectors, and unit photographs, so calling Supabase directly cannot bypass the server's submission rules. Application submission sets its timestamp and event atomically, without granting any role.

No migration, bucket creation or production deployment was performed by the agent.

## Required server configuration

Keep the existing Supabase public URL/key and auth provider configuration. Add this **server-only** variable to `frontend/.env.local` locally and the Vercel project's server environment:

```text
SUPABASE_SERVICE_ROLE_KEY=YOUR_SUPABASE_SERVICE_ROLE_KEY
PARTNER_SUPPORT_EMAIL=YOUR_REAL_SUPPORT_ADDRESS
```

Never prefix the service key with `NEXT_PUBLIC_`, paste it into chat, or commit it. The key is used only by the server-side private Storage uploader/remover; application data queries continue using the authenticated user's RLS. Missing storage configuration returns a clear error while preserving saved drafts. The support address is optional; without one the tracking page explains that dedicated partner support is not configured.

If the deployment host limits request bodies below 4 MB, lower both the API file limit and the bucket limit. Current code allows JPG, PNG, WebP and PDF, at most 4 MB per file; photograph slots accept images only. Both declared MIME type and file signature are checked. These checks are not a malware scanner. Connect a scanning/quarantine service before enabling document ingestion where organizational policy requires one. File links expire after 60 seconds; PDFs are served as downloads, and preview URLs are not persisted in drafts. A failed object cleanup can leave a private orphan that requires trusted Storage housekeeping; no unregistered object is visible through applicant preview APIs.

## Configure published partner policies before submission

The migration deliberately seeds `policy_version = 'unconfigured'` and no policy links. Applicants can save drafts, but cannot submit until trusted operators supply published, approved policies. Do not use example policies for real applicants. Update each partner type using real HTTPS URLs, for example:

```sql
UPDATE public.partner_requirements
SET policy_version = 'YOUR_PUBLISHED_VERSION',
    policies = jsonb_build_object(
      'terms', 'https://YOUR_DOMAIN/partner-terms',
      'privacy', 'https://YOUR_DOMAIN/privacy',
      'safety', 'https://YOUR_DOMAIN/charging-safety',
      'commission', 'https://YOUR_DOMAIN/commission-policy',
      'cancellation', 'https://YOUR_DOMAIN/cancellation-refunds'
    ), updated_at = now()
WHERE kind IN ('host', 'station');
```

Increment the version whenever the policies change; applicants must accept that exact version. Configure commission wording and privacy/retention requirements with the platform operator. No legal text, commission rate, retention promise or payment capability is invented by this implementation.

Required document slots are configured per application type in `partner_requirements.required_documents`. The initial supported operating country is Pakistan. Operators can require existing optional slots such as tax, permits, or supporting documents according to their operating requirements. Adding entirely new field types, jurisdictions or document slot names also requires corresponding schema/UI validation updates; changing the country value alone does not implement local legal requirements.

## Deliberate integration limits

No payout provider is configured, so payout setup is explicitly deferred. Bank account numbers, banking passwords, PINs and OTPs are not collected. No Easypaisa/JazzCash integration, withdrawal success or payment confirmation is simulated. Pricing is an onboarding proposal only; peak/off-peak and other fee notes do not activate billing. Estimated host earnings state assumptions and exclude electricity, commission, taxes and other costs.

Application-status emails and SMS are not sent. Collaborator identity verification uses the existing Google OAuth integration; driver signup email confirmation continues through Supabase Auth. Submission confirmation acknowledges the saved application and tells applicants to check the tracking page. Provider-backed notifications are Phase 5. Phase 3 will add authorized review/feedback and approval/role assignment; Phase 4 expands partner dashboards. Existing owner APIs and driver functionality remain in place.

## Validation and rollout

Run `npm run test:partners`, `npm run typecheck`, and `npm run build`. The tests use an isolated in-memory PostgreSQL engine (PGlite), with minimal Auth/Storage schemas and real PostgreSQL triggers/RLS, rather than accessing a live Supabase instance. They verify migration reruns, account isolation, duplicate prevention, optimistic saving, private-document ownership, forbidden direct uploads, policy acceptance, submission locking, status/event integrity and invalid equipment. Separate tests cover field validation, draft shapes, unsafe file signatures and blocked authentication return paths.

Local results: **34 PostgreSQL checks passed**, field/draft/upload/return-path checks passed, TypeScript checks passed, and the final production build passed. Storage tests also confirmed that unrelated broad permissive policies cannot expose verification files or bypass validated uploads: bucket-specific restrictive boundaries enforce those protections. Browser inspection confirmed the landing page and host-selection redirect; HTTP checks confirmed anonymous API rejection and station/tracking login redirects. The public preview runs at `http://localhost:3003/become-a-partner`. Use your normal configured local origin for actual OAuth tests, or explicitly allow the preview origin/callback in Supabase before testing login on port 3003.

Before production, use a staging Supabase project to verify real Storage metadata, signed URL expiry, Supabase/Google callback redirects, file uploads at the deployed host's limit, applicant drafts and resubmission, cross-account access denial, keyboard operation, and mobile layouts. PGlite is single-connection; its tests do not prove multi-connection concurrency behavior or exercise Supabase Storage's HTTP service. The migration uses parent-row locks but a staging concurrency test is still required. The pre-existing Phase 1 baseline failures remain documented separately; no unrelated backend authentication behavior was restored to silence them.

Rollout order: apply the migration in staging, set the private Storage key, configure published policies/support, run the staging checks, then deploy. No new admin account setup is required for Phase 2; preserve Phase 1's reviewed grants. Retention/deletion housekeeping must be configured by the operator before collecting real verification documents at scale.

## Files

Created: the onboarding migration; `frontend/lib/partner-schema.ts`, `partner-server.ts`, and `partner-return.ts`; `PartnerLanding.tsx`, `PartnerOnboarding.tsx`, `PartnerLocation.tsx`, and `PartnerStatus.tsx`; public/application routes at `/become-a-partner`, `/register/[kind]`, and `/application-status`; API routes at `/api/partners`, `/api/partners/[id]`, and `/api/partners/[id]/documents`; `frontend/app/partner.css`; two `scripts/test-partner-*` checks; and this guide.

Modified: the root package/lockfile for the test-only PostgreSQL dependency and test command, frontend root layout, App partner CTAs, and auth-context callback return handling. No production dependency on PGlite is introduced into the website.
