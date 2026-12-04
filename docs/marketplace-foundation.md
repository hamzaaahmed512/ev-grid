# Marketplace & Service-Provider Foundation (Milestone 1)

Milestone 1 adds the database and API foundation for the two new marketplace
capabilities:

- **Vehicle & parts marketplace** — any signed-in account can create a seller
  profile, list EVs or EV parts, upload photographs, publish listings, save
  favourites and exchange inquiries.
- **EV service providers** — any signed-in account can create a provider
  profile, declare specializations and service areas, submit private
  verification documents and publish service listings.

Both capabilities are **independent of the exclusive charging portal roles**.
They never read or write `users.role` or `user_roles` for authorization, so a
driver, host, station operator or admin keeps their existing portal access while
using the marketplace. This avoids triggering the `account_portal_exclusivity`
trigger that revokes other active roles when a new role is granted.

> This milestone is data and API only. Marketplace and service screens, the
> seller/buyer dashboards and admin moderation UI arrive in later milestones.

---

## Migrations

Two additive, idempotent migrations are applied in order. Neither migration
drops, resets or recreates existing tables, and neither modifies charging,
reservation, connector or business-owner data.

| Migration | Purpose |
| --- | --- |
| `db/migrations/20261204_marketplace_foundation.sql` | Vehicle/parts profiles, categories, listings, specs, images, favourites, inquiries, public image bucket. |
| `db/migrations/20261204_service_provider_foundation.sql` | Service categories, provider profiles, specializations, areas, private verification records, service listings, private verification bucket. |

Both use `public.current_app_user_id()` (the integer `users.id` for the current
Supabase `auth.uid()`) and `public.is_partner_admin()` for row-level security.

### Naming boundary

The charging-finance subsystem already owns several `marketplace_*` tables
(`marketplace_audit`, `marketplace_configuration`, `marketplace_ledger`,
`marketplace_payout_accounts`). The new vehicle/parts tables are deliberately
named `marketplace_profiles`, `marketplace_listings`, etc., and are semantically
separate. They do not reuse the finance tables.

---

## Vehicle & parts schema

| Table | Purpose |
| --- | --- |
| `marketplace_profiles` | One seller profile per user: display name, bio, city, avatar. |
| `marketplace_categories` | Vehicle/part taxonomy (`kind IN ('vehicle','part')`), 16 seeded categories, optional parent/child. |
| `marketplace_listings` | Listing core: seller, category, type, title, description, price (PKR), condition, location, status, featured flag, view count. |
| `marketplace_vehicle_specs` | One-to-one EV specs: model year, battery capacity, range, mileage, battery health, charging type, voltage, motor power, charging time, extra JSON attributes. |
| `marketplace_part_specs` | One-to-one part specs: part number, compatibility, quantity, warranty months, extra JSON attributes. |
| `marketplace_listing_images` | Photograph metadata: storage path, alt text, MIME type, size, dimensions, ordering, primary flag. |
| `marketplace_favorites` | Composite `(user_id, listing_id)` saved listings. |
| `marketplace_inquiries` | Buyer → seller messages with seller reply and status workflow. |

Listing statuses: `DRAFT`, `ACTIVE`, `PAUSED`, `SOLD`, `ARCHIVED`,
`PENDING_REVIEW`, `REJECTED`.

Conditions: `NEW`, `USED`, `REFURBISHED`, `FOR_PARTS`.

Inquiry statuses: `NEW`, `READ`, `REPLIED`, `CLOSED`, `SPAM`.

Database constraints enforce:

- `buyer_id <> seller_id` on inquiries.
- Message length between 10 and 2000 characters.
- Image MIME type in `image/jpeg`, `image/png`, `image/webp` and size ≤ 5 MB.
- Non-negative prices, quantities, mileage and counters.
- Currency fixed to `PKR`.

### Seeded vehicle/parts categories

Vehicles: Electric Cars, Electric Motorcycles, Electric Scooters, Electric
Bicycles, Electric Three-Wheelers, Other EVs.

Parts: Batteries, BMS, Motors, Controllers, Chargers, Charging Cables, Inverters,
Converters, and related EV components (16 categories total).

---

## Service-provider schema

| Table | Purpose |
| --- | --- |
| `service_categories` | 12 seeded service categories (battery repair, swapping, motor/controller repair, charging installation/maintenance, diagnostics, roadside assistance, conversion, general maintenance, bodywork, other). |
| `service_provider_profiles` | One provider profile per user: display/business name, bio, city, area, contact details, experience, mobile flag, verification badge, active flag. |
| `service_provider_specializations` | Join table linking a provider to service categories. |
| `service_provider_areas` | Service coverage areas with radius and a single primary area per provider. |
| `service_provider_verifications` | Private verification record: legal/business details, document paths, status, review metadata. |
| `service_listings` | Publishable service offerings with pricing model, duration, location and status. |

Verification statuses: `DRAFT`, `PENDING`, `APPROVED`, `REJECTED`, `SUSPENDED`.
The public profile badge mirrors these as `UNVERIFIED`, `PENDING`, `VERIFIED`,
`REJECTED`, `SUSPENDED` through the
`sync_service_provider_verification_status()` trigger.

Pricing types: `FIXED`, `HOURLY`, `DAILY`, `QUOTE`. A price is required unless
the pricing type is `QUOTE`.

Service listing statuses: `DRAFT`, `ACTIVE`, `PAUSED`, `ARCHIVED`.

---

## Storage buckets

| Bucket | Visibility | Upload rule | Read rule |
| --- | --- | --- | --- |
| `marketplace-listings` | Public | Authenticated sellers may write only under `{auth.uid()}/`. | Anyone may read listing photographs. |
| `service-provider-verification` | Private | Authenticated providers may write only under `{auth.uid()}/verification/`. | The owning provider and platform admins only. |

Restrictive storage policies defend both buckets against unrelated broad
policies that may already exist on `storage.objects`. The FastAPI layer also
validates that every recorded path starts with the caller's Supabase UID folder,
so a forged metadata write cannot point at another account's files.

---

## Row-level security summary

- **Reference data** (`marketplace_categories`, `service_categories`) is
  publicly readable.
- **Seller profiles** are private to their owner.
- **Listings** are public only while `ACTIVE` and not soft-deleted; owners and
  admins can read their drafts, paused, sold and archived records.
- **Specs and images** follow their parent listing's visibility.
- **Favourites** are private to the buyer.
- **Inquiries** are readable by the buyer, the seller and admins; only the seller
  can reply.
- **Provider profiles, specializations and areas** are public when active;
  owners and admins see inactive records.
- **Verification records** are private to the owning provider and admins.
  Providers can edit only while `DRAFT` or `REJECTED`; admins perform review.
- **Service listings** are public while `ACTIVE`; owners and admins see drafts.

All write policies use `public.current_app_user_id()`, so a caller can never
create or modify a record on behalf of another user.

---

## Backend API surface

All routes are registered on the existing FastAPI app. Authentication uses the
existing Supabase bearer-token dependency; authorization is always enforced on
the server.

### `/marketplace`

| Method | Path | Access |
| --- | --- | --- |
| `GET` | `/marketplace/categories` | Public |
| `GET` | `/marketplace/profiles/me` | Authenticated |
| `PUT` | `/marketplace/profiles/me` | Authenticated (upsert) |
| `PATCH` | `/marketplace/profiles/me` | Authenticated |
| `GET` | `/marketplace/profiles/{user_id}` | Public |
| `GET` | `/marketplace/listings` | Public browse with filters |
| `GET` | `/marketplace/listings/mine` | Authenticated seller |
| `GET` | `/marketplace/listings/{listing_id}` | Public for active; owner/admin otherwise |
| `POST` | `/marketplace/listings` | Authenticated seller with a profile |
| `PATCH` | `/marketplace/listings/{listing_id}` | Owner or admin |
| `DELETE` | `/marketplace/listings/{listing_id}` | Owner or admin (soft archive) |
| `POST` | `/marketplace/listings/{listing_id}/publish` | Owner or admin |
| `POST` | `/marketplace/listings/{listing_id}/pause` | Owner or admin |
| `POST` | `/marketplace/listings/{listing_id}/sold` | Owner or admin |
| `POST` | `/marketplace/listings/{listing_id}/images` | Owner or admin |
| `DELETE` | `/marketplace/listings/{listing_id}/images/{image_id}` | Owner or admin |
| `GET` | `/marketplace/favorites` | Authenticated buyer |
| `POST` | `/marketplace/listings/{listing_id}/favorite` | Authenticated buyer |
| `DELETE` | `/marketplace/listings/{listing_id}/favorite` | Authenticated buyer |
| `GET` | `/marketplace/inquiries` | Authenticated (`?box=received|sent`) |
| `GET` | `/marketplace/inquiries/{inquiry_id}` | Buyer, seller or admin |
| `POST` | `/marketplace/listings/{listing_id}/inquiries` | Authenticated buyer |
| `POST` | `/marketplace/inquiries/{inquiry_id}/reply` | Seller or admin |
| `PATCH` | `/marketplace/inquiries/{inquiry_id}/status` | Buyer, seller or admin |

### `/services`

| Method | Path | Access |
| --- | --- | --- |
| `GET` | `/services/categories` | Public |
| `GET` | `/services/providers` | Public browse with filters |
| `GET` | `/services/providers/me` | Authenticated provider |
| `PUT` | `/services/providers/me` | Authenticated (upsert) |
| `PATCH` | `/services/providers/me` | Authenticated provider |
| `GET` | `/services/providers/{provider_id}` | Public for active; owner/admin otherwise |
| `PUT` | `/services/providers/me/specializations` | Authenticated provider |
| `GET` | `/services/providers/me/areas` | Authenticated provider |
| `POST` | `/services/providers/me/areas` | Authenticated provider |
| `PATCH` | `/services/providers/me/areas/{area_id}` | Authenticated provider |
| `DELETE` | `/services/providers/me/areas/{area_id}` | Authenticated provider |
| `GET` | `/services/providers/me/verification` | Authenticated provider |
| `PUT` | `/services/providers/me/verification` | Authenticated provider |
| `POST` | `/services/providers/me/verification/submit` | Authenticated provider |
| `GET` | `/services/admin/verifications` | Platform admin |
| `POST` | `/services/admin/verifications/{verification_id}/review` | Platform admin |
| `GET` | `/services/listings` | Public browse with filters |
| `GET` | `/services/listings/mine` | Authenticated provider |
| `GET` | `/services/listings/{listing_id}` | Public for active; owner/admin otherwise |
| `POST` | `/services/listings` | Authenticated provider |
| `PATCH` | `/services/listings/{listing_id}` | Owner or admin |
| `DELETE` | `/services/listings/{listing_id}` | Owner or admin (soft archive) |
| `POST` | `/services/listings/{listing_id}/publish` | Owner or admin |
| `POST` | `/services/listings/{listing_id}/pause` | Owner or admin |

Publishing a marketplace listing requires at least one photograph. Publishing a
service listing requires at least one specialization. Identity documents must be
uploaded before a provider can submit verification.

---

## New backend modules

| File | Contents |
| --- | --- |
| `backend/app/models/marketplace.py` | SQLAlchemy models for vehicle/parts tables. |
| `backend/app/models/service_marketplace.py` | SQLAlchemy models for service-provider tables. |
| `backend/app/schemas/marketplace.py` | Pydantic request/response schemas. |
| `backend/app/schemas/service_marketplace.py` | Pydantic service-provider schemas. |
| `backend/app/core/marketplace_permissions.py` | Ownership, admin and storage-prefix authorization helpers. |
| `backend/app/routers/marketplace.py` | `/marketplace` endpoints. |
| `backend/app/routers/services.py` | `/services` endpoints and admin verification review. |
| `backend/app/core/dependencies.py` | Adds `get_optional_current_user` for public catalogue reads. |
| `backend/tests/test_marketplace_foundation.py` | 13 API and authorization tests. |
| `scripts/test-marketplace-schema.mjs` | 42 PGlite migration/RLS checks against real PostgreSQL semantics. |

---

## Verification

```bash
# Backend API and authorization tests (isolated SQLite)
cd backend
.\venv\Scripts\python.exe -m pytest tests/test_marketplace_foundation.py -q

# Migration and RLS checks (in-memory PostgreSQL, no live database)
npm run test:marketplace

# Full backend suite and frontend types
.\venv\Scripts\python.exe -m pytest tests/ -q
npm run typecheck
```

The PGlite suite applies both migrations twice (idempotency), then verifies
public reads, owner-only writes, cross-user denial, verification privacy, storage
folder isolation and that charging portal roles remain unchanged.

---

## Milestone boundaries

- **This milestone** delivers schema, RLS, storage buckets, API endpoints and
  tests. It does not add marketplace or service pages to the frontend.
- **Notifications** reuse `platform_notifications` later. Its `href` CHECK is
  still restricted to charging paths and will be extended in Milestone 6.
- **Reviews** will use a new `service_reviews` table rather than the
  station-specific `station_reviews`.
- **Moderation** will record admin-visible actions in the existing `audit_logs`
  table in Milestone 7.
- Existing charging, reservation, connector and business-owner APIs and tables
  are unchanged.
