# Phase 5: platform integration

## Implemented

Phase 5 connects approved partner proposals to the existing station/connector IDs and reservation system. The shared public discovery page adds host/commercial, city, AC/DC, connector, power, price, reported availability, rating and amenity filters. Distance is calculated in the browser only after the visitor requests location access. Residential coordinates are rounded to two decimal places, with an approximate-area label; home addresses and access instructions stay private. Green home markers distinguish hosts from blue commercial markers. Manual/last-known availability is labelled; rated power is no longer reported as measured consumption.

The website's booking controls now use the real vehicle/connector reservation endpoint instead of creating session-only demonstration bookings. The existing modal contract remains available through `BookingModal.tsx`. The new native dialog uses the existing visual language, keyboard focus behavior and local-time entry. Vehicle compatibility uses normalized connector names, and reservation inputs are bounded on the server. Direct authenticated database writes cannot invent completed reservations, change an existing reservation's identity/times, or forge another driver's vehicle ownership. Trusted session processing remains responsible for completion.

Partner Locations pages offer explicit publication/unpublication with confirmation. Publication requires an active approved partner, enabled and safety-approved location, and eligible charging equipment. Existing owned catalog IDs can be reconciled explicitly; reconciliation is blocked while future/active reservations must be honored. New ports get stable connector IDs, one per physical port. Republishing updates the same IDs and reviewed prices. Different connector types must be represented as separate units to avoid double-booking one physical port through alternative connector rows. Changed evidence requires review and republication; a matching fingerprint prevents stale reviewed prices from reappearing. Suspension and revocation hide integrated listings immediately and block new bookings, including privileged backend writers.

Original catalog entries retain their prior approval treatment and IDs; they are not retrospectively marked verified. Reviewed partner publication does not automatically convert unrelated legacy stations. The Next.js and PostgreSQL FastAPI public station routes use the same allowlisted catalog projection. Restrictive read policies also constrain direct PostgREST reads while retaining redacted historical station information for booked customers.

New `/dashboard/{host,station}/{analytics,earnings,reviews}` modules show database records and meaningful empty states. Recorded session/energy totals are available when the existing `charging_sessions` table exists. Reservation counts and start-hour activity are separate from delivered energy and paid revenue. Revenue charts and CSV exports use provider-confirmed journal entries and exclude sandbox activity. The most recent 100 journal/review records are displayed, with an explicit limit notice for transactions; monthly revenue covers the last 12 recorded months.

## Privacy and photographs

Arrival instructions are snapshotted privately when a reservation is created. The booked driver can retrieve them through `/api/bookings/{id}/location` only for an active, non-cancelled reservation starting within 24 hours; access ends at the reservation's end. Private snapshots, verification documents and Storage paths are not returned by discovery. Historical reservations survive unpublishing and suspension; existing booking obligations must be handled separately.

Commercial location photos uploaded through the Phase 4 workspace can appear publicly after review and explicit publication. Only the latest eligible commercial location image is served through `/api/stations/{id}/photo`. The server checks current catalog eligibility and returns bytes without exposing the private bucket path or a reusable Storage URL. Responses are uncached so subsequent access stops when eligibility is removed. Original onboarding identity/evidence documents are never used as public photos. Host photographs remain private until a dedicated redacted-public-photo workflow is configured. Review images for embedded personal information before approving business publication.

## Notifications and reviews

`/notifications` provides a paginated account-scoped inbox with unread count and individual/all read actions. The navbar bell uses the same inbox, refreshes on focus/manual refresh and updates after marking records read. Database triggers produce real application, asset review, reservation, review/reply and ledger notifications; event keys prevent duplicate backfills/retries. Booking reminders can be enqueued through the service-only `enqueue_upcoming_reservations()` function, scheduled by the operator.

The email outbox stores delivery state independently. **Email delivery is unconfigured.** No message is represented as sent or delivered. Connect an authorized delivery provider/worker and update states only from its confirmed acceptance/delivery evidence. The outbox contains notification IDs rather than copied private email addresses. SMS and push delivery are not implemented.

Only a driver with their own genuinely completed, past reservation can create a review; one review per booking is enforced. Partners cannot review themselves. Public reviews omit author UUIDs and booking IDs. Partners can respond or report content. `/admin/reviews` lists reported reviews and permits audited hide/restore decisions; reporting alone does not hide content. `/admin/settings` configures commission for future transactions, with an immutable audit entry. Existing trusted admin grants and application-review separation remain unchanged.

## Payment and payout infrastructure

The immutable PKR journal stores integer minor units, gross/commission/net amounts and the commission snapshot. The database calculates commission from administrator-controlled basis points. Refunds append full reversals; provider events and reversal references are unique. Balance changes serialize through the partner's existing account row. Payouts cannot overdraw settled net earnings. Verified payout recipient references are stored in a service-only table; no banking password, PIN, OTP or bank account form has been added.

The partner sandbox supports test payments, full refunds and test payouts. It uses separate, clearly labelled journal records, account-scoped idempotency keys and server-side balance checks. **Sandbox operations move no real money, verify no real payout account and never contribute to production earnings.**

Production collection/withdrawals remain disabled. A reviewed marketplace provider integration must validate signed webhooks, independently verify settled amounts/currency/reference and region support, and then call the service-only `record_marketplace_payment` / `record_marketplace_adjustment` functions. These functions are not exposed through a browser payment endpoint. Production recording is disabled in `marketplace_configuration` by default, and payout recording requires a provider-verified recipient. Never enable it simply to populate dashboards. Current UI keeps real collection/withdrawals disabled even if a trusted operator changes the database flag: an actual provider adapter and onboarding UI are still required.

Partial refunds, chargebacks, provider-held reserves, tax handling, automated payout requests and payment-provider reconciliation require the chosen provider's reviewed integration. They are not simulated. A pending reservation is not a pending payment.

## Migration and rollout

1. Back up and stage the target project. Apply the existing owner schema, identity bridge and Phase 1–4 migrations first.
2. Review and run `db/migrations/20261129_platform_integration.sql` **last** in staging. It is additive, transactional and rerunnable. It does not auto-publish resources, grant roles, delete historical records or modify existing catalog identities.
3. Verify real Supabase/PostgREST relationships, Storage downloads, separate admin/host/operator/driver workflows, review moderation and simultaneous booking/calendar changes using two PostgreSQL connections. Test linked legacy records carefully before publication.
4. Apply the migration before deploying both frontend and backend. Public station APIs intentionally fail closed if their catalog function is missing. Reapply Phase 5 last whenever earlier phases are rerun, because they recreate shared booking/calendar functions.
5. Deploy through the existing Vercel/backend process after staging passes. No live migration, role grant, payment operation, commit, push or production deployment was performed by this implementation.

Keep the existing `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, server-only `SUPABASE_SERVICE_ROLE_KEY`, backend database configuration and existing optional WebSocket URL. There are no new required credentials or production dependencies. Preserve the Supabase Google provider and redirect configuration. Payment/email provider credentials and workers should be added only for the chosen integration, never as public environment variables.

Admin provisioning remains the reviewed UUID grant described in Phase 3. Existing admins can open `/admin/settings` and `/admin/reviews`; no public admin signup or self-grant path exists. Configure approved retention/deletion procedures for private arrival snapshots, outbox rows, reviews and immutable financial/audit history. New foreign keys deliberately retain operational history. Configure deployment-level rate limits and observability before public rollout; Phase 6 is the broader security/accessibility/performance audit.

## Validation

Run `npm run test:platform`, `npm run test:navigation`, `npm run test:workspaces`, `npm run test:admin`, `npm run test:partners`, `npm run typecheck` and `npm run build`. Platform tests use isolated PostgreSQL/PGlite and test-only fixtures; they do not touch live accounts, send email or transfer money. Existing backend station serialization tests also run against SQLite. PGlite's single connection does not establish real concurrent-transaction behavior.

Local results: 57 Phase 5 PostgreSQL checks, 8 discovery checks, 16 navigation checks, 132 earlier-phase database checks, existing auth/workspace preference checks and 2 backend station tests passed. Production build and TypeScript validation passed; actual Supabase/provider/account workflows still require staging verification.

Signed-out HTTP checks returned the expected 401/307 responses for ten protected API/page entry points. Browser checks verified filter expansion/reset and no horizontal overflow at 1280px, 390px and 320px. The configured Supabase project has not received the Phase 5 migration: its public catalog currently returns 503, so real catalog cards, authenticated reviews/publication and provider workflows still require staged end-to-end testing. The local Phase 5 production preview uses port 3005; the earlier preview on port 3004 is preserved.

The new files include the Phase 5 migration, platform/discovery helpers, discovery/inbox/review/reservation/publication/reporting components, notification/review/arrival/platform/admin/photo APIs, admin settings/moderation pages, platform stylesheet and test scripts. Existing public station routes, partner navigation, workspace routes, booking producer, map telemetry fallback and authenticated navbar are extended rather than replaced with a separate authentication or reservation system.

## Created files

- `db/migrations/20261129_platform_integration.sql`
- `docs/phase-5-platform-integration.md`
- `frontend/app/admin/reviews/page.tsx`
- `frontend/app/admin/settings/page.tsx`
- `frontend/app/api/admin/marketplace/route.ts`
- `frontend/app/api/admin/reviews/route.ts`
- `frontend/app/api/bookings/[id]/location/route.ts`
- `frontend/app/api/notifications/route.ts`
- `frontend/app/api/reviews/route.ts`
- `frontend/app/api/stations/[id]/photo/route.ts`
- `frontend/app/api/workspaces/[kind]/platform/route.ts`
- `frontend/app/notifications/page.tsx`
- `frontend/app/platform.css`
- `frontend/components/BookingPlatformActions.tsx`
- `frontend/components/MarketplaceSettings.tsx`
- `frontend/components/NotificationCenter.tsx`
- `frontend/components/PartnerPlatform.tsx`
- `frontend/components/PublicDiscovery.tsx`
- `frontend/components/PublicationControls.tsx`
- `frontend/components/ReservationDialog.tsx`
- `frontend/components/ReviewModeration.tsx`
- `frontend/components/StationReviews.tsx`
- `frontend/lib/discovery.ts`
- `frontend/lib/platform-server.ts`
- `scripts/test-discovery.cjs`
- `scripts/test-platform-integration.mjs`

## Modified files

- `backend/app/routers/stations.py`
- `frontend/app/api/bookings/route.ts`
- `frontend/app/api/navigation/route.ts`
- `frontend/app/api/stations/[id]/route.ts`
- `frontend/app/api/stations/compatible/route.ts`
- `frontend/app/api/stations/route.ts`
- `frontend/app/api/workspaces/[kind]/route.ts`
- `frontend/app/dashboard/[workspace]/[section]/page.tsx`
- `frontend/app/dashboard/bookings/page.tsx`
- `frontend/app/layout.tsx`
- `frontend/components/AdminApplications.tsx`
- `frontend/components/App.tsx`
- `frontend/components/BookingModal.tsx`
- `frontend/components/PartnerResourceEditor.tsx`
- `frontend/components/PartnerWorkspace.tsx`
- `frontend/components/PublicSiteHeader.tsx`
- `frontend/components/StationMap.tsx`
- `frontend/lib/api.ts`
- `frontend/lib/navigation.ts`
- `frontend/lib/supabase/middleware.ts`
- `frontend/lib/useLiveStations.ts`
- `frontend/lib/workspace-types.ts`
- `frontend/next-env.d.ts`
- `frontend/tsconfig.json`
- `package.json`
- `scripts/test-floating-navigation.cjs`
