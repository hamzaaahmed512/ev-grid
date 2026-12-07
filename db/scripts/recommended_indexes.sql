-- ============================================================
-- VoltRelay: Recommended Index Migration
-- File: backend/migrations/recommended_indexes.sql
-- DO NOT EXECUTE AUTOMATICALLY — review with DBA before applying
-- ============================================================

-- 1. Station status filter (GET /stations/?status=AVAILABLE, admin overview counts)
CREATE INDEX IF NOT EXISTS idx_stations_status
    ON stations (status);

-- 2. Station city filter (GET /stations/?city=...)
CREATE INDEX IF NOT EXISTS idx_stations_city
    ON stations (city);

-- 3. Station is_active filter (soft-delete filter used across public & owner queries)
CREATE INDEX IF NOT EXISTS idx_stations_is_active
    ON stations (is_active);

-- 4. Composite: owner_id + is_active (owner dashboard, station list, earnings isolation)
CREATE INDEX IF NOT EXISTS idx_stations_owner_active
    ON stations (owner_id, is_active);

-- 5. Booking start_time (time-range queries in earnings, 7-day utilization, today's bookings)
CREATE INDEX IF NOT EXISTS idx_bookings_start_time
    ON bookings (start_time);

-- 6. Composite: connector_id + status + start_time + end_time (booking overlap check hot path)
CREATE INDEX IF NOT EXISTS idx_bookings_connector_status_times
    ON bookings (connector_id, status, start_time, end_time);

-- 7. Composite: station_id + status + start_time (owner bookings list, upcoming bookings, today's count)
CREATE INDEX IF NOT EXISTS idx_bookings_station_status_time
    ON bookings (station_id, status, start_time);

-- 8. Composite: user_id + status (driver list_bookings, _expire_past_bookings bulk UPDATE)
CREATE INDEX IF NOT EXISTS idx_bookings_user_status
    ON bookings (user_id, status);

-- 9. Composite: connector station_id + is_active (owner connector list & active count queries)
CREATE INDEX IF NOT EXISTS idx_connectors_station_active
    ON connectors (station_id, is_active);

-- 10. Connector connector_type (compatible stations filtering)
CREATE INDEX IF NOT EXISTS idx_connectors_connector_type
    ON connectors (connector_type);

-- 11. Composite: user_roles user_id + revoked_at (get_current_user & approved_roles hot path)
CREATE INDEX IF NOT EXISTS idx_user_roles_user_revoked
    ON user_roles (user_id, revoked_at);

-- 12. Unique: users.supabase_uid (get_current_user identity lookup on every authenticated request)
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_supabase_uid
    ON users (supabase_uid);

-- 13. AuditLog timestamp DESC (admin overview recent logs & paginated audit log list)
CREATE INDEX IF NOT EXISTS idx_audit_logs_timestamp
    ON audit_logs (timestamp DESC);

-- 14. Composite: charging_sessions user_id + started_at DESC (GET /sessions/me history)
CREATE INDEX IF NOT EXISTS idx_charging_sessions_user_started
    ON charging_sessions (user_id, started_at DESC);
