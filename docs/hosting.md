# Hosted API connection

The frontend now talks to its own Next.js API routes (`/api/*`), which
authenticate with Supabase session cookies. `NEXT_PUBLIC_API_URL` on Vercel is
**only** used by the live-stations WebSocket hook (`lib/useLiveStations.ts`);
keep it set to `https://ev-grid-api.onrender.com` until the TCP gateway moves
behind Next.js. The frontend sets `Cross-Origin-Opener-Policy:
same-origin-allow-popups` globally in `next.config.mjs`.

## Render (legacy Python API)

- The `/auth/signup`, `/auth/login` and `/auth/google` endpoints return
  **410 Gone** — authentication is now Supabase-only.
- Set `SUPABASE_URL` on Render so protected endpoints can discover the
  project's JWKS endpoint and verify current asymmetric (ES256/RS256) access
  tokens. `SUPABASE_JWT_SECRET` remains an optional fallback for older projects
  that still sign with HS256. Do not rely on the legacy secret alone: newer
  Supabase projects reject HS256 verification of their ES256 tokens.
- `ALLOWED_ORIGINS` still needs `https://ev-grid-eta.vercel.app` (it is
  hardcoded as a required origin in `app/config.py`).
- Configure the Render **Build Command** as
  `chmod +x backend/build.sh && ./backend/build.sh` (from repo root, or `chmod +x build.sh && ./build.sh` if Render Root Directory is `backend`).
- Configure the Render **Start Command** as
  `cd backend && uvicorn app.main:app --host 0.0.0.0 --port $PORT` (or `uvicorn app.main:app --host 0.0.0.0 --port $PORT` if Root Directory is `backend`).
- Optional environment variables: `DSA_ENGINE_PATH` (defaults automatically to `backend/bin/dsa-engine`) and `DSA_ENGINE_TIMEOUT_SECONDS` (default `5.0`).

## Supabase (database)

If `GET /api/stations` returns empty/500, run in the SQL editor:

1. `db/migrations/009_station_api_schema.sql` (station/connector schema), then
2. `db/migrations/013_supabase_auth_link.sql` (identity link + RLS repair
   — required for vehicles, bookings and sessions to work).

Do **not** run `006_station_real_data_fields.sql` on the live database: that legacy
migration deletes station and connector rows.

Opening the API in a browser only confirms it is reachable; CORS must allow
the frontend's exact origin before the frontend can read responses.

Before deploying vehicle creation, ensure `db/migrations/008_vehicle_api_schema.sql`
has run once (it aligns the vehicles table with the API model without
deleting listings).
