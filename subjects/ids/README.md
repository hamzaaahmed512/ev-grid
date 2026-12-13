# IDS — Information and Data Security

This subject directory is documentation only. The paths below identify the runtime implementation and migrations that were inspected. Existing authentication, cryptography, role checks, and RLS remain in their application locations.

This directory documents where **Information and Data Security (IDS)** mechanisms live across the VoltRelay (`ev-grid`) codebase. Live security controls remain inside `frontend/`, `backend/`, and `db/` so runtime execution, Next.js middleware, FastAPI dependency injection, and database migrations continue to work without disruption.

> **Note:** Offline ML workflows, data cleaning, model training, and prediction modules live separately in [`ml/`](../../ml/), [`notebooks/`](../../notebooks/), and [`reports/`](../../reports/) and are not part of Information and Data Security.

---

## 1. Cryptographic Primitives & Message Confidentiality

- **AES-256-GCM Booking Message Encryption:**
  - [`frontend/lib/booking-message-crypto.ts`](../../frontend/lib/booking-message-crypto.ts)
    - Uses Node.js `node:crypto` (`createCipheriv`, `createDecipheriv`, `randomBytes`) with `aes-256-gcm`, 12-byte random IVs, 16-byte authentication tags, and JSON-serialized Additional Authenticated Data (`["booking-message-v1", booking, sender, id]`).
    - Exports `bookingMessageKey()`, `sealBookingMessage()`, and `openBookingMessage()`.
  - [`frontend/app/api/booking-messages/route.ts`](../../frontend/app/api/booking-messages/route.ts)
    - Authenticates the caller via `platformSession()`, seals/opens booking messages server-side, and invokes the `booking_message_exchange` RPC.
- **Password Hashing & Token Verification:**
  - [`backend/app/core/security.py`](../../backend/app/core/security.py)
    - Direct `bcrypt` password hashing (`hash_password`, `verify_password`).
    - Supabase JWT verification (`decode_supabase_token`) supporting asymmetric project JWKS (`ES256`, `ES384`, `ES512`, `RS256`, `RS384`, `RS512`, `PS256`, `PS384`, `PS512`) with key-rotation refetch as well as `HS256`.

---

## 2. Authentication, Identity Linking & Access Control (RBAC)

- **Backend Identity & Role Guards:**
  - [`backend/app/core/dependencies.py`](../../backend/app/core/dependencies.py)
    - Bounded LRU cache (`_decode_supabase_token_cached`) for verified JWT claims.
    - `get_current_user()` verifies UUID `sub` claims against `users.supabase_uid` (no runtime email relinking).
    - `approved_roles()`, `require_roles()`, `require_business_owner`, and `require_admin`.
  - [`backend/app/core/google_auth.py`](../../backend/app/core/google_auth.py)
    - Verifies Google ID tokens (`verify_google_credential`) and requires `email_verified`.
  - [`backend/app/core/marketplace_permissions.py`](../../backend/app/core/marketplace_permissions.py)
    - Server-side resource ownership checks (`ensure_profile_owner`, `ensure_listing_owner`, `ensure_provider_owner`, `ensure_service_listing_owner`) and Supabase Storage prefix validation (`ensure_storage_prefix`).
- **Frontend Edge Middleware & Portal Isolation:**
  - [`frontend/middleware.ts`](../../frontend/middleware.ts) & [`frontend/lib/supabase/middleware.ts`](../../frontend/lib/supabase/middleware.ts)
    - Protects authenticated pages and API routes using Supabase `getClaims()` / `getUser()` and enforces role-based portal boundaries (`admin`, `host`, `station_operator`, `driver`).
  - [`frontend/lib/roles.ts`](../../frontend/lib/roles.ts), [`frontend/lib/server-auth.ts`](../../frontend/lib/server-auth.ts), [`frontend/lib/platform-server.ts`](../../frontend/lib/platform-server.ts), [`frontend/lib/partner-server.ts`](../../frontend/lib/partner-server.ts)
    - Origin header checks on mutating requests, email-confirmation gates, and cached server-side role lookups.
  - [`frontend/components/business/BusinessGuard.tsx`](../../frontend/components/business/BusinessGuard.tsx) & [`frontend/components/ProtectedWorkspace.tsx`](../../frontend/components/ProtectedWorkspace.tsx).

---

## 3. Input Validation, Media Security, CORS & Audit Logging

- **URI & Path Traversal Protection:**
  - [`backend/app/core/service_scope.py`](../../backend/app/core/service_scope.py) — `validate_safe_media_reference()` rejects `javascript:`, `data:`, `vbscript:`, `file:` schemes, backslashes, null bytes, and `..` segments.
- **Uploaded Image Magic-Byte Inspection:**
  - [`backend/app/services/marketplace_storage.py`](../../backend/app/services/marketplace_storage.py) — `detect_image_mime_type()` and `validate_uploaded_image()` enforce a 5 MB cap and inspect JPEG/PNG/WebP magic bytes against declared MIME types.
- **Strict CORS Configuration:**
  - [`backend/app/config.py`](../../backend/app/config.py) — `parse_allowed_origins()` rejects wildcards (`*`), embedded credentials, and non-HTTP/HTTPS schemes.
- **Database Audit & Role Models:**
  - [`backend/app/models/audit_log.py`](../../backend/app/models/audit_log.py) (`audit_logs` table storing `actor_id`, `actor_email`, `action`, `target`, `before_state`, `after_state`).
  - [`backend/app/models/user_role.py`](../../backend/app/models/user_role.py) (`user_roles` table with `granted_at`, `granted_by`, `revoked_at`).

---

## 4. Database Security Migrations (`db/migrations/`)

- [`db/migrations/20261114_supabase_rls_and_slot_constraints.sql`](../../db/migrations/20261114_supabase_rls_and_slot_constraints.sql) — Enables PostgreSQL Row-Level Security (RLS) policies on `stations`, `connectors`, `vehicles`, and `bookings`.
- [`db/migrations/20261115_supabase_auth_link.sql`](../../db/migrations/20261115_supabase_auth_link.sql), [`db/migrations/20261128_role_foundation.sql`](../../db/migrations/20261128_role_foundation.sql), [`db/migrations/20261130_portal_separation.sql`](../../db/migrations/20261130_portal_separation.sql) — Identity bridging, role grants, and portal isolation.
- [`db/migrations/20261202_booking_messages.sql`](../../db/migrations/20261202_booking_messages.sql) — Enables RLS and `REVOKE ALL` on `booking_messages`, exposing access strictly through the `SECURITY DEFINER` function `booking_message_exchange`.

---

## 5. Security Verification Tests

- **Backend (`backend/tests/`):**
  - `test_supabase_jwks.py` — Asymmetric ES256 JWKS verification & signature rejection tests
  - `test_role_foundation.py` — Role and authorization tests
  - `test_google_auth.py` — Google credential tests
- **Integration Scripts (`scripts/`):**
  - `test-booking-messages.cjs` — AES-256-GCM sealing/opening and authorization checks
  - `test-portal-boundaries.cjs` & `verify-portal-build.mjs` — Cross-portal isolation checks
  - `test-auth-configuration.cjs` & `test-admin-verification.mjs`
