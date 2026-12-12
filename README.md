# EV Grid

EV Grid is a community and commercial electric vehicle (EV) charging marketplace platform in Pakistan connecting EV drivers with private hosts (P2P) and commercial station operators (B2P).

EV Grid is an independent university semester project. The team consulted [GRIDSERVE](https://www.gridserve.com/) as an educational design reference.

---

## Station Owner (Business Owner) Module

The **Station Owner Module** provides commercial charging station operators with an end-to-end management portal (`/business`) for real-time station monitoring, connector administration, reservation tracking, and revenue analytics.

### Architecture Overview

- **Frontend:** Next.js 15 (App Router), TypeScript, Tailwind CSS, Leaflet (interactive map pin picking), Recharts (financial time-series), Lucide icons.
- **Backend:** FastAPI, SQLAlchemy, Pydantic v2, PostgreSQL (Supabase).
- **Authentication & RBAC:** Supabase JWT Bearer token authentication verified against backend database `users.role`. Access to the portal and `/owner/*` REST endpoints requires `users.role == 'business_owner'`. Non-owners receive HTTP 403 Forbidden and are presented with an access restriction screen in the UI with a link back to the driver portal.

---

### Portal Routes (`/business`)

| Route | Description |
|---|---|
| `/business` | **Executive Dashboard:** Live metrics including total stations, total connectors, connector status breakdown (Available, Charging, Fault, Offline, Disabled), today's reservations count, monthly revenue comparisons, 7-day utilization progress bars, and upcoming bookings table. |
| `/business/stations` | **Station Fleet:** List of active stations owned by the current business operator with operational hours, connector counts, base tariffs, status badges, and soft-delete capabilities (with 409 conflict handling for stations with active bookings). |
| `/business/stations/new` | **Create Station:** Station registration form with client-side validation, inline 422 API error handling, and interactive Leaflet map picker (clickable map, draggable marker, manual latitude/longitude fallback). Newly registered stations default to `B2P` and `is_active = true`. |
| `/business/stations/[id]` | **Station Management & Connectors:** Detailed view with live connector status polling (every 10s, pausing when browser tab is hidden). Manage connectors with Add/Edit modals, delete capabilities, and business rule enforcement (B2P stations: max 6 active connectors; P2P stations: max 1 active connector). Supports owner status transitions (`AVAILABLE`, `OFFLINE`, `DISABLED`). |
| `/business/stations/[id]/edit` | **Edit Station:** Update name, city, address, operating hours, base tariff, and geographic location via Leaflet map. |
| `/business/bookings` | **Reservations & Driver Sessions:** Filterable booking history by station, connector, status (`CONFIRMED`, `COMPLETED`, `CANCELLED`), and date range. Includes pagination controls and strict driver privacy (reveals only `driver_name`; driver email and phone are never displayed). |
| `/business/earnings` | **Financial Analytics:** Time-series performance charts powered by Recharts (toggle between daily and monthly grouping, revenue vs. energy throughput). Prominently labeled with *"Estimated (simulated payments)"*. Includes summary stat cards and a per-station revenue contribution breakdown. |

---

### Backend API (`/owner/*`)

All `/owner` routes enforce the `require_business_owner` FastAPI dependency:

- `GET /owner/stations` — List paginated stations owned by current user.
- `POST /owner/stations` — Create a new commercial station (type forced to `B2P`).
- `GET /owner/stations/{id}` — Get station detail with active connectors.
- `PUT /owner/stations/{id}` — Update station metadata.
- `DELETE /owner/stations/{id}` — Soft delete station (sets `is_active = false`, blocks if active bookings exist).
- `POST /owner/stations/{id}/connectors` — Add connector (enforces connector limit: 6 for B2P, 1 for P2P).
- `PUT /owner/connectors/{id}` — Update connector power, tariff, and label.
- `PATCH /owner/connectors/{id}/status` — Change connector status (`AVAILABLE`, `OFFLINE`, `DISABLED`).
- `DELETE /owner/connectors/{id}` — Soft delete connector (sets `is_active = false`, blocks if active bookings exist).
- `GET /owner/bookings` — Filterable reservations list for owner's stations.
- `GET /owner/bookings/upcoming` — Upcoming confirmed reservations for the owner's fleet.
- `GET /owner/earnings` — Financial totals, continuous zero-filled time series, and station breakdown.
- `GET /owner/dashboard` — High-level KPI aggregations and utilization metrics.

---

### Setup & Local Development

#### Prerequisites
- Python 3.11+
- Node.js 18+ & npm
- PostgreSQL / Supabase credentials configured in `backend/.env` and `frontend/.env.local`

#### Backend Setup
```bash
cd backend
# Create virtual environment if not present
python -m venv venv
.\venv\Scripts\activate   # Windows
# source venv/bin/activate # Linux / macOS

pip install -r requirements.txt
uvicorn app.main:app --reload --port 8000
```
API Documentation will be available at `http://127.0.0.1:8000/docs`.

#### Frontend Setup
```bash
cd frontend
npm install
npm run dev
```
Open `http://localhost:3000` in your browser. Users with role `business_owner` can access `/business` directly or click the **Business** link in the navigation bar.

#### Running Backend Tests
```bash
cd backend
.\venv\Scripts\python.exe -m pytest tests/ -q
```
*Note: Run tests against the isolated SQLite test fixtures. Do not run tests against production credentials.*

#### Marketplace & Service-Provider Schema Tests
```bash
npm install
npm run test:marketplace
```
*Applies the Milestone 1 migrations to an in-memory PostgreSQL instance and verifies RLS, storage policies and role isolation. No live database is used.*

---

## Marketplace & Service-Provider Foundation (Milestone 1)

Milestone 1 introduces the data and API foundation for two capabilities that are
independent of the exclusive charging portal roles:

- **Vehicle & parts marketplace** — seller profiles, EV/part listings with
  vehicle and part specifications, photographs, favourites and buyer inquiries.
- **EV service providers** — provider profiles, specializations, service areas,
  private verification documents and service listings.

Capabilities live in dedicated tables and never overload `users.role` or
`user_roles`, so existing driver, host, station-operator and admin access is
preserved. Authentication reuses the existing Supabase bearer-token system and
every authorization decision is enforced by FastAPI and PostgreSQL RLS.

### Foundation Overview

- **Migrations:** `db/migrations/20261204_marketplace_foundation.sql` and
  `db/migrations/20261204_service_provider_foundation.sql` (additive and
  idempotent; no existing table is reset).
- **Tables:** marketplace profiles, categories, listings, vehicle/part specs,
  images, favourites and inquiries; service categories, provider profiles,
  specializations, areas, verification records and service listings.
- **Seed data:** 16 vehicle/part categories and 12 service categories.
- **Storage:** public `marketplace-listings` bucket (uploads scoped to the
  seller's `{auth.uid()}/` folder) and private `service-provider-verification`
  bucket (provider/admin reads only).
- **API:** `/marketplace/*` and `/services/*` FastAPI routers, registered in
  `backend/app/main.py`. Public catalogue reads are anonymous; all writes and
  private records require authentication and ownership.
- **Verification:** providers submit identity/business documents for admin
  review; approval updates the public verification badge through a database
  trigger.

Full schema, RLS rules, endpoint list and milestone boundaries are documented in
[`docs/marketplace-foundation.md`](docs/marketplace-foundation.md).

---

## Public frontend assets

- The forecourt poster, street charging poster, and app concept artwork are original ImageGen assets created for EV Grid.
- Montserrat is distributed under the [SIL Open Font License](frontend/public/fonts/Montserrat-OFL.txt).
- The charging footage is from Kindel Media and Gustavo Fring and is used under the [Pexels license](https://www.pexels.com/license/). [Charging station clip](https://www.pexels.com/video/a-car-charging-in-the-parking-area-9790138/) and [plugging-in clip](https://www.pexels.com/video/a-woman-charging-her-electric-car-in-a-charging-outlet-4265084/).
# EV Grid — Unified Electric Vehicle Ecosystem for Pakistan

EV Grid is a comprehensive, multi-sided digital platform designed to accelerate electric vehicle adoption across Pakistan. It unifies charging infrastructure discovery, EV & spare-parts trading, certified EV maintenance services, and administrative governance into a single role-based ecosystem.

EV Grid is an independent university semester project. The team consulted [GRIDSERVE](https://www.gridserve.com/) as an educational design reference.

---

## 1. Platform Overview & Core Modules

EV Grid operates through interconnected modules backed by unified authentication and multi-capability user profiles:

1. **Charging Station Discovery & Slot Booking**
   - Interactive geospatial map and station filtering by city, connector type, and live availability.
   - Real-time slot reservation with concurrency protection and live session tracking.
   - Dedicated **Business Owner / Station Master Portal** for managing stations, connectors, bookings, and revenue analytics.

2. **EV Vehicle & Spare Parts Marketplace**
   - Peer-to-peer and commercial marketplace for electric cars, electric motorcycles, batteries, chargers, and spare parts.
   - Listing lifecycle management (draft, publish, edit, mark as sold), image galleries, favorites/saved listings, and direct buyer-seller messaging.

3. **EV Services & Certified Professionals Marketplace**
   - Directory of verified EV mechanics, battery specialists, and home-charger installation technicians.
   - Provider onboarding with certification uploads, availability scheduling, customer appointment requests, status workflows, and post-service verified reviews.

4. **Administrative Console & Moderation**
   - Role-protected administrative dashboard providing platform-wide telemetry, user management, and immutable audit logs.
   - Provider verification workflow (approve, reject with reasons, suspend, reinstate) with time-limited secure document previews.
   - Marketplace moderation tools for reviewing user/listing reports and suspending or removing policy-violating listings.

---

## 2. System Architecture

```text
┌──────────────────────────────────────────────────────────────────────┐
│                         Frontend (Next.js / React)                   │
│  Public Discovery │ Marketplace │ EV Services │ Partner & Admin UI   │
└──────────────────────────────────┬───────────────────────────────────┘
                                   │ HTTPS / REST JSON (JWT Bearer)
┌──────────────────────────────────▼───────────────────────────────────┐
│                         Backend API (FastAPI)                        │
│  Auth & RBAC │ Stations & Bookings │ Listings │ Services │ Admin     │
└──────────────────────────────────┬───────────────────────────────────┘
                                   │ SQLAlchemy ORM
┌──────────────────────────────────▼───────────────────────────────────┐
│                    Database & Storage (PostgreSQL)                   │
│  Users & Roles │ Stations │ Bookings │ Listings │ Appointments │ Logs│
└──────────────────────────────────────────────────────────────────────┘

- [x] Configured local `frontend/.env` with Supabase connection values and resolved `/api/stations` `503` availability issue
- [x] Verified slot reservation flow, past/future start time validation, conflict checks, and suggested duration (`405 min`)
- [x] Verified localhost `200` responses (`slot-duration`, `message-unread`) and zero browser Console errors