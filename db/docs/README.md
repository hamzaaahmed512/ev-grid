# VoltRelay / EV Grid — Database Organization

The database is PostgreSQL (Supabase) managed through ordered raw SQL scripts rather than EF Core migrations.

## Folder Structure

```text
db/
├── migrations/   # Numbered (001–012) and timestamped SQL migrations
├── seeds/        # Sample station and connector INSERT seed data
├── scripts/      # Verification and optional index review scripts
└── docs/         # Database structure documentation (this file)
```

---

## 1. `db/migrations/`
- **Numbered Core Schema & Evolution (`001`–`012`):**
  - `001Users.sql` – `005Bookings.sql` — Base `users`, `vehicles`, `stations`, `connectors`, and `bookings` tables.
  - `006_add_real_data_fields.sql` & `006_live_status.sql` — Station pricing/city fields, live telemetry columns, and `charging_sessions`.
  - `009_vehicle_api_schema.sql` & `011_station_api_schema.sql` — API model alignments for vehicles, stations, and connectors.
  - `012_station_owner_module.sql` & `012_station_owner_module_rollback.sql` — Station owner module columns, `status_logs`, and its paired rollback script.
- **Timestamped Feature & Security Migrations (`20261022_*`–`20261204_*`):**
  - Google Auth (`20261022_*`), Supabase RLS & Auth Link (`20261114_*`, `20261115_*`), Role Foundation & Partner Onboarding/Workspaces/Admin Verification (`20261128_*`), Platform Integration (`20261129_*`), Owner Indexes & Portal Separation & Testing Environment (`20261130_*`), Profile Photos (`20261201_*`), Encrypted Booking Messages & Public Listing Photos & Feature Waitlist (`20261202_*`), EV Marketplace & Services (`20261204_*`), and station ratings and account soft deletion (`20261213_*`).

---

## 2. `db/seeds/`
- `007Seedstations.sql` — Initial station seed records (Part 1, stations 1–85).
- `008SeedConnectors.sql` — Initial station seed records (Part 2, stations 86–169) and connector seed rows.

---

## 3. `db/scripts/`
- `verify.sql` — Non-destructive `SELECT` queries checking station/connector counts and breakdowns.
- `recommended_indexes.sql` — Advisory performance index DDL for DBA review (previously in `backend/migrations/recommended_indexes.sql`; not auto-executed).

Apply migration files in their documented dependency order using the existing migration scripts. Filename sorting alone does not establish the order of migrations that share a date or number. The rollback script is an opt-in reversal, not a forward migration. The nested `db/migrations/db/` tree is a legacy copy and is not part of the active migration path.

---

## 4. Related Tooling & Untouched Legacy Files
- **Application Migration Runner & Integration Tests (kept in `scripts/`):**
  - `scripts/apply-marketplace-migrations.py` applies selected `db/migrations/` files using `backend/.env` (`DATABASE_URL`).
  - `scripts/test-admin-verification.mjs`, `scripts/test-marketplace-schema.mjs`, `scripts/test-partner-db.mjs`, `scripts/test-partner-workspaces.mjs`, `scripts/test-platform-integration.mjs`, and `scripts/test-testing-environment.mjs` execute migrations against an in-memory PGlite database for automated verification.
- **Intentionally Untouched Files:**
  - `db/migrations/db/` — Pre-existing nested legacy copy (`001`–`008` and an older `verify.sql`) left in place to preserve repository history without filename conflicts.
  - Root `006_live_status.sql` — Preserved at repository root; its contents are a captured `git diff` of `protocol.md` rather than SQL, and `db/migrations/006_live_status.sql` already holds the actual migration.
