-- ==============================================================================
-- Owner portal read-path indexes
-- Purpose: Cover the filters used by /owner/dashboard, /owner/bookings, and
--          /owner/earnings. Additive and idempotent; safe to run more than once.
-- ==============================================================================

-- Owner station lists and dashboard station counts.
CREATE INDEX IF NOT EXISTS idx_stations_owner_active
  ON stations (owner_id, is_active);

-- Active connector counts / go-live checks per station.
CREATE INDEX IF NOT EXISTS idx_connectors_station_active
  ON connectors (station_id, is_active);

-- Owner booking lists and date-range filters.
CREATE INDEX IF NOT EXISTS idx_bookings_station_start_time
  ON bookings (station_id, start_time DESC);

-- Status filters use upper(booking.status), so index the expression too.
CREATE INDEX IF NOT EXISTS idx_bookings_station_upper_status_start
  ON bookings (station_id, upper(status), start_time DESC);

-- Dashboard "today" / upcoming reservations across all owner stations.
CREATE INDEX IF NOT EXISTS idx_bookings_start_time_status
  ON bookings (start_time, upper(status));
