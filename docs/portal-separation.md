# Dedicated account portals

Driver accounts open `/dashboard/driver`, host accounts open `/dashboard/host`, commercial station accounts open `/dashboard/station`, and administrators open `/admin/applications`. There is no role switcher or saved browser preference that can change the assigned portal. Profile and notifications remain shared account features.

Apply `db/migrations/20261130_portal_separation.sql` after the existing partner/platform migrations, followed by `db/migrations/20261130_portal_identity_fix.sql`, and deploy the frontend changes in the same rollout. The identity fix resolves driver record ownership through the authenticated database helper without adding profile-table read access. The migration retires overlapping legacy grants, keeps one active portal per identity, prevents new grants from reintroducing driver access on partner accounts, and blocks driver-only actions through restrictive database policies and RPC-trigger guards. Suspended partners cannot fall back to a driver portal. No accounts, listings or booking histories are deleted.

Partner approval transitions the account to the approved partner portal. Pending applicants can track their application; approved partner tools require the corresponding active grant. Administrative access does not impersonate a driver, host or station account.

The frontend enforces the same boundaries for dashboard pages, booking/vehicle/session APIs, partner APIs and admin APIs. Requests for another portal redirect to the account's portal; cross-portal API requests return HTTP 403. Google OAuth still uses Supabase and returns to the appropriate authorized portal.

The listing presentation script is optional and restricted to the explicitly provisioned fixture dataset:

```powershell
node scripts/polish-testing-listings.mjs --project dfovofvjiirolxsxynqq
```

It removes name prefixes and improves neighborhood descriptions through the existing resource review and publication flow. It preserves equipment, tariffs, provenance, private-access cautions and financial simulation boundaries. Unknown factual information is left unavailable. Listings retain a charging illustration rather than an invented property photograph.

Run the focused checks:

```powershell
node scripts/test-portal-boundaries.cjs
node scripts/test-floating-navigation.cjs
node scripts/test-workspace-preferences.cjs
node scripts/test-testing-environment.mjs
npm run build
```

The tests cover all portal combinations, stale multiple-role grants, session-cookie propagation, shared account pages, direct database access, partner operations and the driver's complete simulated booking lifecycle.
