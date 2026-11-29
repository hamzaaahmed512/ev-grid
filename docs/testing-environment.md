# Account and catalog setup

The 17 accounts are real Supabase Auth accounts in project `dfovofvjiirolxsxynqq`. Their unique passwords are stored only in ignored `.private/evgrid-testing/DEMO_TESTING.md`. The example passwords in the original specification were not assigned.

Apply the existing Phase 1–5 migrations, then these two files in the Supabase SQL editor:

1. `db/migrations/20261130_testing_environment.sql`
2. `db/migrations/20261130_testing_environment_fix.sql`

The second migration repairs older schemas where `bookings.vehicle_id` was absent. It also restricts the public catalog projection to published partner listings. Existing station records, bookings and accounts are retained. The homepage, discovery, station detail and compatible-station APIs already use this same database projection, so applying it updates the live catalog without a frontend redeploy.

Then run from the repository root:

```powershell
node scripts/seed-demo.mjs --project dfovofvjiirolxsxynqq
```

This creates ten fictional Lahore locations, five commercial organizations, partner approval records, 30 reservations, 15 reviews and explicitly simulated sessions and transactions. It does not delete the 273 pre-existing station records. Public discovery shows the ten published testing locations plus any genuine partner locations subsequently approved and published.

The seed transaction rolls back on failure and can be retried without duplicating the dataset or resetting account passwords. An `alreadySeeded` result preserves later user changes. A Supabase service role key is required in the ignored `frontend/.env.local`; never put it in `.env.example` or any public configuration.

Validate the migration and lifecycle against an isolated local PostgreSQL fixture:

```powershell
node scripts/test-testing-environment.mjs
```

The test covers legacy schemas without a vehicle link, migration reruns, exclusion of unpublished legacy listings without deletion, 10 published locations, repeatable seeding, cross-account denial, driver payment/session/review simulation, administrator visibility, simulated payout approval and a reset that preserves existing stations and Auth accounts.

All testing listings are fictional. Map positions are approximate neighborhood markers, illustrations are not real property photos, and simulated ledger entries do not establish delivered energy or real revenue. Google authentication remains unchanged.
