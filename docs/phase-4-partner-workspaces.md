# Phase 4: partner dashboards and operations

## Implemented routes and behavior

Approved hosts now use `/dashboard/host`; station operators use `/dashboard/station`. Both have real account-scoped overview, location, charger, calendar and booking pages:

```text
/dashboard/host/{locations,chargers,calendar,bookings}
/dashboard/station/{locations,chargers,calendar,bookings}
```

The workspaces reuse Manrope, the green/white palette, existing panel/button styles, and responsive navigation. Desktop navigation is a sidebar; on narrow screens it becomes scrollable navigation with visible account links. Account settings remain at `/profile`, and application tracking remains at `/application-status`.

Overview counts come from real private resource and reservation rows. Upcoming reservations use a separate query ordered by start time, independently of the booking-page filters. There are no invented earnings, customer ratings, energy totals, charging sessions, or hardware connections. A completed reservation is labelled as a reservation, not proof of delivered energy or payment.

Existing `/business` routes and FastAPI owner tools are preserved. Station operators can open the existing station editor from the new Locations page or sidebar. Existing station IDs, ownership, connectors and bookings are not replaced or copied into a parallel reservation system. Hosts can manage reservations and calendars for their existing owned P2P locations; operators are limited to owned B2P locations. A reviewed legacy role grant still opens the workspace and existing records even without an onboarding application. Creating new private resources requires an approved application of that type.

## Private resource management and verification

Applying the migration backfills the first private location and charging units for approved Phase 2/3 applications. Future approvals seed them in the same approval transaction. Reapplying the migration or reinstating a partner does not duplicate or overwrite resources.

Owners can add locations, add/edit charging units, change proposed per-kWh pricing, update addresses/equipment, enable/disable resources, report available/offline/maintenance status, and upload/preview/remove photographs. Disabling is reversible; records are not destructively deleted. The data model permits up to 50 locations and 500 charging units per application, with unique charger serials within a location.

**New resources remain private proposals.** This phase deliberately does not insert them into legacy `stations`/`connectors`, publish residential addresses, or make them bookable through discovery. Phase 5 will reconcile these proposals with the public catalog. Existing catalog records stay separate and retain their current editing tools. The interface labels these two record groups explicitly rather than pretending that a submitted proposal is a live charging station.

Resource details and photo changes reset the corresponding verification to pending and clear safety confirmation. Administrative review now shows the current resource snapshot and its new photos, including units added after onboarding. Non-safety changes to manual availability/enabled state preserve the evidence decision. Each resource mutation advances both the resource version and its application review version, so a stale admin tab cannot approve previous evidence. The submitted original application is preserved.

Private resource photographs reuse the existing `partner-verification` bucket and server-only uploader. JPG/PNG/WebP are limited to 4 MB; file signatures and declared MIME must match. Registration checks the actual Storage object, owner/resource path and metadata, with at most 10 new photographs per resource. Client-side direct uploads/metadata writes remain forbidden. Owner previews use 60-second signed links; image dialogs close after 55 seconds. Removing metadata revokes future link issuance, followed by server-side object cleanup. Already issued links can remain valid until expiry; private orphan cleanup remains an operator responsibility if Storage removal fails. Original application photographs are also available through the existing authorized preview endpoint.

Admin photo links use the server Storage key only after a current admin check, application association check and an immutable audit entry. The Storage read boundary still does not grant admins direct unaudited access to other users' objects. This is not a malware scanning service; retain Phase 2's scanning/retention configuration requirements.

## Availability and reservations

Calendar pages support monthly navigation, date selection to prepare a blockout, reservation markers, weekly opening/closing times, closed days, 24/7 hours, and up to 100 unavailable periods per location. All calendar and reservation display times use **Asia/Karachi**. Each weekday currently has one opening interval; midnight is represented as `24:00`. Split overnight schedules across adjacent days. The month view previews unsaved edits; saving applies the schedule.

Monthly reservation markers query the chosen existing station and month independently of booking-page pagination. They include confirmed/requested/active reservations, with a visible limit notice above 500 records per month. New private proposals have no public reservations yet. Existing stations without a saved new calendar retain their existing booking behavior; the suggested 09:00–17:00 form values are explicitly unsaved until the owner saves them.

The new database reservation trigger applies to both existing Next.js and FastAPI writers. It serializes booking/calendar changes through the existing station row; validates station/connector binding and intervals; prevents overlapping confirmed/requested/active reservations; enforces saved weekly hours/blockouts; and denies new reservations when a linked owner's required partner grant is revoked. Existing historical rows are not rewritten. Removing an application role does not remove driver access or historical records.

Saving a calendar cannot exclude an existing future or ongoing active reservation. The owner must honor it or use an allowed cancellation first. Version checks reject stale calendar updates. The driver Next.js booking endpoint reports schedule/overlap conflicts as 409 rather than a generic server error. Discovery continues to display legacy catalog hours until the later public availability integration; reservation creation is already constrained by the new saved calendar.

Bookings use the existing `bookings` table, with station/status filters and pagination of 20. Authorized partners can cancel future confirmed reservations with a reason; actual `REQUESTED` reservations can be accepted or rejected. Started/completed reservations cannot be changed through these controls. Mutations verify current state, ownership, type, role and time in one transaction and append a private booking-action record. Only the relevant customer's name and reservation information are returned, without email, phone, credentials or the customer's other bookings.

The current driver producer still creates confirmed reservations immediately. This phase does not invent pending requests, change existing status constraints, or simulate charging/payout completion. Accept/reject controls are present only for genuine requested records in a deployment that supports that status. Enabling a manual-request producer and its driver-facing confirmation flow remains integration work. Existing FastAPI conflict handling continues to report database integrity conflicts; deploy the database migration before relying on either writer's availability enforcement.

## Role switching

The shared switcher appears in driver, host, station, legacy business and admin views. It loads fresh grants on mount/focus and checks grants again before switching. One account can move between its driver, host, station-operator and admin workspaces without signing out. Normal drivers get a collaborator link. Selection is stored only as an account-scoped local browser preference; blocked browser storage falls back safely. Returning through ordinary login/root restores an authorized saved preference. Explicit driver navigation and collaborator OAuth return destinations take precedence.

Local preferences, UI selection and editable profile metadata confer no permissions. Middleware, server workspace rendering, every management API, RLS and the mutation RPCs independently check current grants. Revoked users lose new-resource, photo, calendar and customer-reservation access. An admin session does not become an owner of someone else's resources.

## Database setup and rollout

Run the existing owner schema (including owner/type/hour columns), identity bridge, and Phase 1–3 migrations first. Then review and run this **last**, initially in staging:

```text
db/migrations/20261128_partner_workspaces.sql
```

The migration is transactional, additive and rerunnable. It creates:

- `partner_workspace_resources`: private locations/charging units, owner/type, review linkage, manual state and version.
- `partner_resource_photos`: private validated object references.
- `partner_calendars`: resource/existing-station weekly hours, blockouts and optimistic version.
- `partner_booking_actions`: private immutable partner booking-action records.
- A non-client-writable workspace update context and constrained read/mutation helpers.

It extends the Phase 3 guard/review function, preserves its submission and self-review protections, seeds approved applications, and installs the booking trigger. Always rerun Phase 4 last if reapplying earlier migrations, because earlier scripts recreate shared functions. It does not change existing station/connector records, reset production data, assign new partner roles on its own, or publish proposals.

Apply the migration before deploying the frontend: the new dashboard and admin detail queries reference the new tables. Review legacy owner grants before enabling booking enforcement. A legacy station with a linked auth owner whose required `host`/`station_operator` grant is absent or revoked will reject new reservations. Unowned catalog records retain their existing behavior. Use the Phase 1/3 trusted SQL instructions for reviewed grants; never derive privileged roles from user metadata.

No new environment variables or production dependencies are required. Preserve `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`, server-only `SUPABASE_SERVICE_ROLE_KEY`, the existing backend configuration, and optional partner support address. Locally the frontend settings belong in ignored `frontend/.env.local`. Do not expose the service key or commit local environment files.

Audit/resource foreign keys intentionally preserve operational and verification history. Configure an authorized retention/account-erasure procedure for these records; cascading deletion of a user with referenced history can be blocked. The migration and operational changes have not been applied to a live Supabase project by the agent.

## Validation

```text
npm run test:workspaces
npm run test:admin
npm run test:partners
npm run typecheck
npm run build
```

**Local results:** 49 workspace PostgreSQL checks, 49 admin checks and 34 onboarding checks passed (132 total), along with workspace preference and onboarding field/upload/return-path checks. TypeScript and production build checks passed. HTTP checks verified four signed-out page redirects, eight signed-out API denials, cross-origin mutation denial and the existing public collaborator page. The updated local preview runs at `http://localhost:3004`; apply the migration before testing authenticated management. Real Supabase/admin/browser workflows still require staging verification.

Tests use isolated PostgreSQL/PGlite, not the live project. Workspace tests cover migration reruns, seeding, tenant and role/type isolation, direct-write/context forgery denial, stale owner/admin decisions, invalid equipment, unique serials, private photo registration/removal, saved calendar conflicts, real reservation projections, cancellations/acceptance, suspended partners, weekly/timezone/midnight boundaries and monthly calendar scoping. Separate preference checks cover revoked roles, account isolation, unsafe values and disabled local storage. Earlier admin/onboarding tests remain required.

Before production, verify actual Google/Supabase sessions, PostgREST nested relationships, Storage upload/signing, a separate admin/host/operator workflow, mobile and keyboard operation, and simultaneous reservations/calendar saves using two real PostgreSQL connections in staging. PGlite is single-connection and does not prove concurrency behavior. Lock conflicts can return a retryable 409; callers should reload. Pre-existing backend suite limitations remain documented in Phase 1.

Release order: review/back up the target database; test the migration and grants in staging; verify real uploads/reviews/bookings and concurrent requests; apply the migration to the intended production project; deploy the frontend using the existing process. No live migration, role grant, commit, push or production deployment is performed by this implementation.

## Remaining integration work

Phase 5 connects approved active resources to public discovery and booking, reconciles existing catalog IDs, and adds notifications, reviews, revenue reporting and authorized payment/payout infrastructure. Public eligibility must combine active partner approval, current location/charger safety decisions, enabled/manual availability and explicit publication. No new resource is publicly bookable yet. Organization-scoped staff invitations, financial ledgers, withdrawals and live hardware integration are not simulated in these workspaces.

## Files

Created: the Phase 4 migration; `frontend/lib/workspace-{server,types,preference}.ts`; `PartnerWorkspace.tsx`, `PartnerResourceEditor.tsx`, `PartnerAvailability.tsx`, `WorkspaceSwitcher.tsx`; `frontend/app/workspace.css`; nested partner dashboard pages; workspace/resource-photo/month-calendar API routes; two workspace test scripts; and this guide.

Modified: protected workspace rendering, driver/business/admin role navigation, application-status dashboard links, admin resource/photo review details and signing, driver booking conflict responses, root stylesheet imports, and root test commands. Existing business editing/analytics APIs and historical records are preserved.
