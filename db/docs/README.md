# EV Grid — Database Organization

The database is PostgreSQL (Supabase), managed through ordered raw SQL files that are run by hand in the Supabase SQL editor.

## Folder Structure

```text
db/
├── migrations/   # Forward migrations, numbered 001–038 in run order
├── rollbacks/    # Opt-in reversal scripts (not part of the forward path)
├── seeds/        # Sample station and connector INSERT seed data
├── scripts/      # Verification and optional index review scripts
└── docs/         # Database structure documentation (this file)
```

---

## 1. `db/migrations/`

Every file is named `NNN_what_it_does.sql`. The number is the run order: on a new database, run them from `001` upwards. On an existing database, run only the numbers you have not run yet.

| # | File | What it does |
|---|------|--------------|
| 001–005 | `001_users` … `005_bookings` | Base `users`, `vehicles`, `stations`, `connectors` and `bookings` tables |
| 006 | `006_station_real_data_fields` | Station pricing and city fields |
| 007 | `007_live_status_and_charging_sessions` | Live telemetry columns and `charging_sessions` |
| 008–009 | `008_vehicle_api_schema`, `009_station_api_schema` | Align vehicles, stations and connectors with the API models |
| 010 | `010_station_owner_module` | Station owner columns and `status_logs` |
| 011 | `011_google_auth` | Google sign-in link on users |
| 012–013 | `012_supabase_rls_and_slot_constraints`, `013_supabase_auth_link` | Row-level security, slot constraints, Supabase identity link |
| 014–018 | `014_role_foundation` … `018_partner_policy` | Roles, partner onboarding, admin verification, partner workspaces, partner policy |
| 019 | `019_platform_integration` | Notifications, reviews, booking commission ledger |
| 020–021 | `020_testing_environment`, `021_testing_environment_fix` | Testing environment |
| 022–023 | `022_portal_separation`, `023_portal_identity_fix` | One portal per account |
| 024–025 | `024_simplify_partner_applications`, `025_owner_query_indexes` | Simpler applications, owner query indexes |
| 026–027 | `026_profile_photos`, `027_public_listing_photos` | Profile and listing photo storage |
| 028–029 | `028_feature_waitlist`, `029_booking_messages` | Feature waitlist, encrypted booking messages |
| 030–032 | `030_station_ratings` … `032_deleted_account_signup_isolation` | Station ratings, account soft delete |
| 033–036 | `033_partner_booking_progress` … `036_phone_format` | Booking progress, trusted partner listings, contact photos, phone format |
| 037 | `037_remove_marketplace_and_services` | Drops the removed EV marketplace and EV services tables, functions, storage policies and buckets. **Permanently deletes their data.** |
| 038 | `038_remove_ms_grid_station` | Removes the retired MS Grid Station listing and its bookings. **Permanently deletes matching station data.** |

---

## 2. `db/rollbacks/`
- `010_station_owner_module_rollback.sql` — Reverses `010_station_owner_module.sql`. Opt-in only.

---

## 3. `db/seeds/`
- `007Seedstations.sql` — Initial station seed records (Part 1, stations 1–85).
- `008SeedConnectors.sql` — Initial station seed records (Part 2, stations 86–169) and connector seed rows.

---

## 4. `db/scripts/`
- `verify.sql` — Non-destructive `SELECT` queries checking station/connector counts and breakdowns.
- `recommended_indexes.sql` — Advisory performance index DDL for review (not auto-executed).

---

## 5. Automated checks
`scripts/test-admin-verification.mjs`, `scripts/test-partner-db.mjs`, `scripts/test-partner-workspaces.mjs`, `scripts/test-platform-integration.mjs` and `scripts/test-testing-environment.mjs` run migrations against an in-memory PGlite database.
