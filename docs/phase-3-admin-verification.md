# Phase 3: admin verification

## Implemented

`/admin/applications` is the real database-backed review queue. It includes host/station type, status, name/reference search, submission-date filters (UTC), and pagination of 20 records. Drafts are excluded. `/admin/applications/[id]` displays the submitted fields, private evidence, separate location and charger verification, applicant feedback, internal notes, and paginated audit history. The screens reuse the site's Manrope font, green palette, panels, controls, and responsive layout. `/admin/dashboard` and existing admin workspace selections lead to this queue. No statistics or review records are fabricated.

Admin actions include starting review, requesting information, approving, rejecting, suspending an approved partner, and reinstating a suspended partner. Decisions require a reason and an explicit confirmation. Applicant-visible feedback is stored in the existing application events and appears on `/application-status`; internal notes remain admin-only. Requested corrections and rejected applications use Phase 2's edit/resubmit flow. Resubmission resets asset verification because the evidence may have changed, while preserving prior decisions in the audit log.

Approval, partner-role grant, approving admin/timestamp, applicant feedback, and audit entry commit in one PostgreSQL transaction. Host applications grant `host`; business applications grant `station_operator`. Driver and other roles remain intact. Suspension revokes the corresponding partner grant; reinstatement restores it. Account roles are read from the database by existing workspace/API guards. No admin grant is exposed through review APIs, and administrators cannot review their own applications.

Location and each charging unit have independent review records and safety confirmation. Approving the partner does not approve assets, and approving an asset does not grant a partner role. New proposals remain private: **this phase does not create or publish legacy stations/connectors or add them to discovery**. Asset-review records provide the explicit approval/safety states needed for Phase 4 management and Phase 5 public listing integration. Removed units remain private and are excluded from current review choices; resubmitted evidence invalidates earlier safety approvals. Unique unit serials prevent multiple chargers sharing one decision.

`/application-status` now uses explicit asset decisions for its safety milestone, separately from partner approval and dashboard access. Existing driver access continues through rejection or suspension. Approved partners can enter the existing authorized workspace; expanding those dashboards is Phase 4.

## Database migration

Apply, in order, the existing identity bridge, `20261128_role_foundation.sql`, and `20261128_partner_onboarding.sql`. Then review and run:

```text
db/migrations/20261128_admin_verification.sql
```

Use the trusted Supabase SQL editor, initially in staging. The migration is transactional, additive and rerunnable. It adds approval metadata, private asset review records, an admin-only audit table, and narrowly scoped authenticated review functions. It backfills private pending asset reviews for previously submitted applications without changing existing partner decisions or granting roles. It changes no existing station or connector records. Rerunning preserves completed asset decisions.

Apply this migration **before deploying this frontend**, because application tracking now reads asset-review records. Keep Phase 2's configured real policy links, required document rules and private Storage bucket. Migrations and grants have not been applied to a live project during this implementation.

## Administrator setup

Use Supabase Authentication > Users to verify the administrator's real UUID. In the trusted SQL editor, grant only a reviewed account:

```sql
INSERT INTO public.user_roles(user_id, role)
VALUES ('VERIFIED_ADMIN_AUTH_UUID'::uuid, 'admin')
ON CONFLICT (user_id, role)
DO UPDATE SET revoked_at = NULL;
```

The administrator must sign in with a verified email through the existing authentication system. Open `/admin/applications`. Use a separate applicant account for reviews; self-review is deliberately blocked. To remove access, set `revoked_at = now()` on that admin role. The next protected request checks the current grant. No browser metadata or legacy role string authorizes administration.

## Configuration and document previews

No new environment variable or dependency is introduced. Keep:

```text
NEXT_PUBLIC_SUPABASE_URL
NEXT_PUBLIC_SUPABASE_ANON_KEY
SUPABASE_SERVICE_ROLE_KEY
PARTNER_SUPPORT_EMAIL   (optional existing setting)
```

For local use, these belong in the ignored `frontend/.env.local`; set the same variables on the deployment host. The service-role key must remain server-only. The review RPC uses the authenticated user's session and verifies the current admin grant internally; it does not use the service-role key for application decisions or role assignment.

Document previews first verify the admin session and document/application association, then append an audit entry and issue a 60-second signed link using the server-only Storage key already required by uploads. Storage's existing owner-only boundary remains intact, so admin sessions cannot directly issue links to other users' files through Storage. PDFs download, image previews close after 55 seconds, and links are not persisted in the browser. An issued signed URL remains valid until its short expiry even if the reviewer loses access in that interval. The audit records link issuance, not proof that a file was viewed. Missing private Storage configuration blocks previews with a clear message.

## Authorization and audit boundaries

Next.js middleware, the server admin layout, every API handler, database row policies and the review RPC all enforce permissions. Only authenticated administrators can read other applications, verification metadata or audit history. Ordinary applicants can read their own status and asset results, without internal notes or other users' records. Clients have no direct write privileges on asset reviews, audit records, role grants or the private review context.

The review RPC locks the application row and compares its expected version. All review actions, including notes and asset decisions, advance that version. Stale tabs must reload. A private, transaction-scoped database record authorizes only the RPC's controlled application update; it cannot be supplied by the client. Applicant fields, ownership, submission timestamp and kind stay unchanged by a review. Submission and document writes continue using Phase 2's parent-row locks and validation.

Audit entries include actor UUID, application, action, relevant asset/document, timestamp, reason, and previous/next decision state. UI sessions, including admins, cannot insert, change or delete these records directly. Trusted SQL/database owners retain maintenance authority; the table is not a tamper-proof external audit archive. Audit foreign keys intentionally prevent deleting applications with review history through ordinary cascading account deletion; configure an authorized retention/account-erasure procedure rather than dropping history casually.

## Tests and release

```text
npm run test:admin
npm run test:partners
npm run typecheck
npm run build
```

**Local results:** 49 admin PostgreSQL checks passed; 34 onboarding PostgreSQL checks and the field/upload/return-path checks passed; TypeScript checks passed. The production build passed. HTTP checks confirmed that anonymous admin-page access redirects to login and all four admin API operations reject signed-out requests with 401. The updated local preview runs at `http://localhost:3004/admin/applications`. Full Supabase/admin browser workflows still need staging verification.

The admin tests execute the real Phase 1–3 migrations, functions, triggers and row policies in isolated PGlite PostgreSQL. They cover migration reruns, self-approval denial, cross-account isolation, stale review denial, safety requirements, internal-note privacy, correction/resubmission, atomic approval rollback using an injected trigger failure, exact role grants, rejection, suspension/reinstatement, revoked admins, audit integrity, document metadata boundaries and independent asset decisions. Phase 2's 34 PostgreSQL checks and field/upload/return-path checks remain in place. This does not connect to a live database or sign in to Google.

Before production, verify real Supabase Storage signing, Google callbacks, a separate admin/applicant end-to-end review, policy setup, mobile/keyboard operation and multi-connection concurrency in staging. PGlite uses one connection and cannot prove concurrent-session behavior. Run existing backend checks before release; pre-existing baseline failures are described in the Phase 1 guide.

Release order: back up and test the migration in staging; verify admin grants and server Storage key; run staging workflows and required checks; apply the migration to the intended production project; deploy the frontend using the existing process. No production migration, role grant, commit, push or deployment was performed for this phase.

## Remaining phases

Applicant feedback is available through tracking; automated status emails and the general notification center remain Phase 5. No payment, withdrawal, hardware connectivity, live charging, station publication or commission behavior is simulated. Phase 4 expands partner dashboards and operational management. Phase 5 must enforce active partner approval, explicit location/charger approval, safety verification, active/published state and re-verification on significant changes when connecting proposals to public discovery.

## Files

Created: `db/migrations/20261128_admin_verification.sql`; `frontend/lib/admin-partners.ts`; API routes under `frontend/app/api/admin/applications`; `frontend/app/admin/layout.tsx`; queue/detail pages under `frontend/app/admin/applications`; `AdminApplications.tsx`; `AdminApplicationReview.tsx`; `frontend/app/admin-review.css`; `scripts/test-admin-verification.mjs`; and this guide.

Modified: the admin dashboard redirect, `ProtectedWorkspace.tsx`, App workspace navigation, root CSS imports, the partner application types/tracking/API, partner validation/server helpers, and the root package test command. No production dependencies were added.
