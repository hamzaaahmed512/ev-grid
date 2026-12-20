# EV Grid ERD for DSA documentation

PNG exports: [charging data ERD](EV_Grid_DSA_Core_ERD.png) and [partner data ERD](EV_Grid_Partner_ERD.png). Rebuild them with `python docs/render_dsa_erd.py`.

This ERD describes the PostgreSQL/Supabase schema after migrations `001`–`037`. It centers the records read by the DSA engine and shows the supporting account and partner records separately. `PK` and `FK` mark database keys. A `0..1` relationship indicates a nullable foreign key. Columns are abbreviated to the fields needed to explain the relationships and algorithms; see the migrations for full definitions.

## Charging, search, routing, and reservation data

```mermaid
erDiagram
    AUTH_USERS {
        uuid id PK
        text email
    }
    USERS {
        int id PK
        uuid supabase_uid UK
        text name
        text email UK
    }
    VEHICLES {
        int id PK
        int user_id FK
        text connector_type
        decimal battery_capacity_kwh
        int range_km
    }
    STATIONS {
        int id PK
        int owner_id FK
        uuid partner_location_id FK
        uuid organization_id FK
        text name
        text city
        float latitude
        float longitude
        text status
        decimal price_per_kwh
    }
    CONNECTORS {
        int id PK
        int station_id FK
        uuid partner_charger_id FK
        text connector_type
        decimal power_kw
        text status
        timestamp last_seen
    }
    BOOKINGS {
        int id PK
        int user_id FK
        int vehicle_id FK
        int station_id FK
        int connector_id FK
        timestamp start_time
        timestamp end_time
        text status
    }
    CHARGING_SESSIONS {
        int id PK
        int connector_id FK
        int booking_id FK
        int user_id FK
        timestamp started_at
        timestamp ended_at
        decimal kwh_delivered
    }
    STATUS_LOGS {
        int id PK
        int point_id FK
        int changed_by_user_id FK
        text old_status
        text new_status
        timestamp changed_at
    }
    BOOKING_MESSAGES {
        uuid id PK
        int booking_id FK
        uuid sender_id FK
        uuid recipient_id FK
        timestamp created_at
    }
    STATION_REVIEWS {
        bigint id PK
        int booking_id FK
        int station_id FK
        uuid author_id FK
        int rating
    }
    RESERVATION_LOCATION_SNAPSHOTS {
        int booking_id PK, FK
        jsonb details
    }

    AUTH_USERS ||--o| USERS : identity_link
    USERS ||--o{ VEHICLES : owns
    USERS o|--o{ STATIONS : owns
    STATIONS ||--o{ CONNECTORS : has
    USERS ||--o{ BOOKINGS : makes
    VEHICLES ||--o{ BOOKINGS : used_for
    STATIONS ||--o{ BOOKINGS : reserved_at
    CONNECTORS ||--o{ BOOKINGS : reserved_on
    CONNECTORS ||--o{ CHARGING_SESSIONS : charges_on
    BOOKINGS o|--o{ CHARGING_SESSIONS : may_start
    USERS o|--o{ CHARGING_SESSIONS : may_start
    CONNECTORS ||--o{ STATUS_LOGS : records
    USERS o|--o{ STATUS_LOGS : changes
    BOOKINGS ||--o{ BOOKING_MESSAGES : contains
    AUTH_USERS ||--o{ BOOKING_MESSAGES : sends_or_receives
    BOOKINGS o|--o| STATION_REVIEWS : may_have
    STATIONS ||--o{ STATION_REVIEWS : receives
    AUTH_USERS ||--o{ STATION_REVIEWS : writes
    BOOKINGS ||--o| RESERVATION_LOCATION_SNAPSHOTS : captures
```

`USERS.supabase_uid` is a unique identity bridge to `AUTH_USERS.id`, maintained by a trigger and application logic. It is shown as a logical relationship rather than a declared foreign key. `BOOKING_MESSAGES` has two separate foreign keys to `AUTH_USERS` (`sender_id`, `recipient_id`); the diagram combines their edges for readability.

## Partner publication and access data

```mermaid
erDiagram
    AUTH_USERS {
        uuid id PK
    }
    USER_ROLES {
        uuid user_id PK, FK
        text role PK
        timestamp revoked_at
    }
    PARTNER_REQUIREMENTS {
        text kind PK
        jsonb policies
    }
    PARTNER_APPLICATIONS {
        uuid id PK
        uuid user_id FK
        text kind FK
        text status
        jsonb data
    }
    VERIFICATION_DOCUMENTS {
        uuid id PK
        uuid application_id FK
        text path
    }
    PARTNER_APPLICATION_EVENTS {
        bigint id PK
        uuid application_id FK
        text status
    }
    PARTNER_ASSET_REVIEWS {
        uuid id PK
        uuid application_id FK
        text kind
        text status
    }
    PARTNER_WORKSPACE_RESOURCES {
        uuid id PK
        uuid application_id FK
        uuid owner_id FK
        uuid parent_id FK
        uuid review_id FK
        text resource_type
        jsonb data
    }
    PARTNER_RESOURCE_PHOTOS {
        uuid id PK
        uuid resource_id FK
        text path
    }
    PARTNER_PUBLICATIONS {
        uuid resource_id PK, FK
        int station_id FK
        boolean published
    }
    PARTNER_CALENDARS {
        uuid id PK
        uuid owner_id FK
        uuid resource_id FK
        int station_id FK
        jsonb week
        jsonb blocks
    }
    STATIONS {
        int id PK
        uuid partner_location_id FK
        uuid organization_id FK
    }
    CONNECTORS {
        int id PK
        int station_id FK
        uuid partner_charger_id FK
    }
    ORGANIZATIONS {
        uuid id PK
        uuid owner_id FK
    }
    ORGANIZATION_MEMBERS {
        uuid organization_id PK, FK
        uuid user_id PK, FK
        text role
    }

    AUTH_USERS ||--o{ USER_ROLES : has
    AUTH_USERS ||--o{ PARTNER_APPLICATIONS : submits
    PARTNER_REQUIREMENTS ||--o{ PARTNER_APPLICATIONS : defines_kind
    PARTNER_APPLICATIONS ||--o{ VERIFICATION_DOCUMENTS : includes
    PARTNER_APPLICATIONS ||--o{ PARTNER_APPLICATION_EVENTS : tracks
    PARTNER_APPLICATIONS ||--o{ PARTNER_ASSET_REVIEWS : verifies
    PARTNER_APPLICATIONS ||--o{ PARTNER_WORKSPACE_RESOURCES : creates
    AUTH_USERS ||--o{ PARTNER_WORKSPACE_RESOURCES : owns
    PARTNER_ASSET_REVIEWS ||--o| PARTNER_WORKSPACE_RESOURCES : approves
    PARTNER_WORKSPACE_RESOURCES o|--o{ PARTNER_WORKSPACE_RESOURCES : parent_of
    PARTNER_WORKSPACE_RESOURCES ||--o{ PARTNER_RESOURCE_PHOTOS : has
    PARTNER_WORKSPACE_RESOURCES ||--o| PARTNER_PUBLICATIONS : publishes
    STATIONS ||--o| PARTNER_PUBLICATIONS : public_catalog_row
    PARTNER_WORKSPACE_RESOURCES o|--o| STATIONS : location_source
    PARTNER_WORKSPACE_RESOURCES o|--o{ CONNECTORS : charger_source
    AUTH_USERS ||--o{ PARTNER_CALENDARS : owns
    PARTNER_WORKSPACE_RESOURCES o|--o| PARTNER_CALENDARS : has_calendar
    STATIONS o|--o| PARTNER_CALENDARS : has_calendar
    AUTH_USERS ||--o{ ORGANIZATIONS : owns
    ORGANIZATIONS ||--o{ ORGANIZATION_MEMBERS : includes
    AUTH_USERS ||--o{ ORGANIZATION_MEMBERS : joins
    ORGANIZATIONS o|--o{ STATIONS : operates
```

## How the DSA engine uses these records

| DSA component | Database inputs | Role |
| --- | --- | --- |
| Grid index and KD-tree | `stations.id`, `latitude`, `longitude`, active/publication state | Nearby charger search and nearest-neighbor queries |
| Booking interval tree | `bookings.connector_id`, `start_time`, `end_time`, `status` | In-memory overlap checks per connector; PostgreSQL remains the final concurrency authority |
| Battery reachability | `vehicles.battery_capacity_kwh`, `range_km`; station coordinates and route distances | Filters candidate stops by estimated usable range |
| Top-K heap | Candidate stations/connectors and ranking scores | Returns the best `k` matches without sorting every candidate |
| Road graph / A* / Dijkstra | Route request graph and coordinates | Route computation; the road graph is not represented by a persistent table in these migrations |

The partner workspace is the private editing model. Approved resources are published into the `stations` and `connectors` catalog, which is what search and booking use. The diagram omits SQL transaction context tables, seed/testing tables, notifications, and the retained booking financial ledger because they do not change the DSA entity paths above. Migration `037` removes the marketplace listing and services tables; it retains booking commission tables despite their `marketplace_` names.

**Schema sources:** `db/migrations/001`–`037`, especially `013_supabase_auth_link.sql`, `014_role_foundation.sql`, `015_partner_onboarding.sql`, `017_partner_workspaces.sql`, `019_platform_integration.sql`, `020_testing_environment.sql`, `029_booking_messages.sql`, and `037_remove_marketplace_and_services.sql`; cross-checked against `backend/app/models/`.
