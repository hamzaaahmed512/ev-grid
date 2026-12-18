# Phase 1: role foundation on the latest code

## Scope

Adapted to pulled revision `1f9b64e`. The original pre-pull work remains in the Git stash. This implementation retains Supabase email/password and Google OAuth, existing Next.js API handlers, FastAPI token verification, station-owner operations and reports, and platform-settings administration. It does not restore the obsolete custom-login endpoints or add a duplicate identity bridge.

The authoritative `user_roles` table supports `driver`, `host`, `station_operator`, and `admin`, with grant timestamps, optional granting administrator, and revocation timestamps. A trigger assigns driver to every new Supabase account; the migration backfills existing accounts. Editable user metadata and legacy role strings do not authorize privileged access.

Existing `users.supabase_uid` links Supabase UUIDs to integer application IDs. Backend requests and frontend API identity resolution use that stable link without relinking by email or provisioning accounts from browser requests. Provisioning remains the responsibility of the existing trusted database trigger.

The owner and admin backend dependencies now read current role grants, preserving existing per-owner record isolation. `/auth/roles` returns approved roles and `/auth/workspace/{driver|host|station|admin}` checks access. Revoked grants immediately stop backend authorization. No role-write API is exposed to ordinary accounts.

Server/middleware protection covers `/dashboard/*`, `/business/*`, `/admin/*`, `/profile`, and `/vehicles`. Anonymous visitors go to `/login`; unapproved roles receive 403; permission lookup failures fail closed. The main client workspace also checks grants, removes privileged demo access, and lists approved roles only. `/dashboard/station` routes approved operators to the existing `/business` portal. `/dashboard/driver`, `/dashboard/host`, and `/admin/dashboard` reuse existing workspaces. Public discovery remains public. Full partner onboarding, approval workflows, and host-dashboard expansion are deferred to subsequent phases.

## Migration and existing partner access

Back up and test in staging first. Apply the existing `013_supabase_auth_link.sql` migration if not already installed, then run `db/migrations/014_role_foundation.sql` using the trusted Supabase SQL editor. It is additive, transactional and rerunnable. It preserves existing accounts, integer IDs, ownership, and historical data. Do not reapply the older broken `20261114` RLS script in isolation.

The identity migration now runs transactionally and skips charging-session policies and their index with an explicit NOTICE if `public.charging_sessions` is missing. Missing session telemetry does not block Phase 1 identity/role setup. If that table is installed later, rerun the identity migration to apply its RLS before enabling session access. Do not run all of `007_live_status_and_charging_sessions.sql` simply to unblock identity setup: it also changes booking status constraints and assigns simulator identifiers.

The new table has RLS: authenticated users can read their own grants only; anonymous reads and authenticated writes are revoked. Profile edits remain available, but direct browser INSERT/UPDATE of identity and legacy-role columns is removed. Verify authenticated role reads, attempted role writes, and identity-write denial in staging. The migration has not been executed on a live database in this task.

**Before deploying, review existing business-owner/admin accounts and explicitly grant their new roles.** Privileged legacy roles are intentionally not imported automatically. Existing stations remain owned by the same integer user IDs. An existing business owner needs `station_operator` to continue using `/business`; existing admins need `admin`. Drivers keep their default role. Review linked UUIDs in `public.users.supabase_uid` and Supabase Authentication > Users.

In the trusted SQL editor, use the verified UUID (never copy a UUID from editable user metadata):

```sql
INSERT INTO public.user_roles(user_id, role)
VALUES ('VERIFIED_AUTH_UUID'::uuid, 'admin')
ON CONFLICT (user_id, role) DO UPDATE SET revoked_at = NULL;
```

For reviewed existing operators use `station_operator` instead of `admin`. Keep the driver row. Revoke a specific partner/admin grant by setting `revoked_at = now()`. Refresh the app to reload displayed roles; backend and protected-route checks read current grants independently. Do not use `users.role` or `user_metadata.role` to grant access.

## Configuration and deployment

No new credentials are required. Retain frontend `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` and existing API URL configuration; preserve configured email and Google providers and callback URLs. The Python backend continues using `SUPABASE_JWT_SECRET` and `DATABASE_URL` exactly as the pulled version does. Its existing verifier supports HS256 Supabase tokens; asymmetric-key support is not introduced by this phase.

Order: staging migration, explicit grants for reviewed existing operators/admins, backend deployment, frontend deployment, then staging sign-in and access checks. Never expose the JWT secret or service-role key to the browser. Confirm the identity-provisioning trigger works before deploying: missing links return a clear 409/provisioning error, without guessing ownership by email.

No production migration, role assignment, commit, push, or deployment has been performed. Partner verification, document storage, notifications, financial integrations, and new approval APIs are not part of this phase. Existing legacy host/admin UI placeholders are not upgraded into real partner analytics here.

## Validation

Adapted backend suite: **83 passed, 9 failed, 4 subtests passed**. Six new foundation tests cover legacy-role escalation denial, multiple grants, revocation, grant isolation, stable identity resolution, email-relink denial, and invalid-token denial. Existing owner/report fixtures now grant approved operator access explicitly instead of depending on a legacy role string.

All nine failures were reproduced on an untouched export of pulled revision `1f9b64e`: four obsolete Google-account endpoint tests, four session tests using the previous authentication assumptions, and one station test expecting AVAILABLE while current station creation returns PENDING_SETUP. These pre-existing failures are not silently skipped or fixed by restoring old behavior. They must be resolved before production rollout.

The final frontend production build and TypeScript checks passed. An earlier build attempt failed with a missing generated `/_document` module; the completed rerun succeeded. Actual Google/email redirects, PostgreSQL trigger behavior, RLS privilege denial and production data migrations still require a configured staging environment.

## Files

Created: `db/migrations/014_role_foundation.sql`, `backend/app/models/user_role.py`, `backend/tests/test_role_foundation.py`, `frontend/lib/roles.ts`, `frontend/components/ProtectedWorkspace.tsx`, `frontend/app/login/page.tsx`, `frontend/app/dashboard/[workspace]/page.tsx`, `frontend/app/admin/dashboard/page.tsx`, and this guide.

Modified: `backend/app/core/dependencies.py`, `backend/app/models/user.py`, `backend/app/routers/auth.py`, the two owner test fixtures, `frontend/components/App.tsx`, `frontend/components/business/BusinessGuard.tsx`, `frontend/lib/auth-context.tsx`, `frontend/lib/api.ts`, `frontend/lib/supabase/identity.ts`, `frontend/lib/supabase/middleware.ts`, and the auth callback, auth profile, and profile API handlers.

Next is Phase 2: partner landing, host/station applications, private document uploads, draft saving and tracking. Phase 3 adds approval and audited grant workflows; later phases extend dashboards and platform integrations. None of those phases has started here.
