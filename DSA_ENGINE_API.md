# EV Grid — Internal C# DSA Engine & FastAPI Integration API

## 1. Internal C# Engine IPC Protocol (`DsaEngine --worker`)

Communication uses line-delimited UTF-8 JSON (NDJSON) over `stdin`/`stdout`. All field names use `snake_case`.

### Common Envelope

**Request:**
```json
{
  "request_id": "a1b2c3d4e5f6",
  "operation": "<operation_name>"
}
```

**Response:**
```json
{
  "request_id": "a1b2c3d4e5f6",
  "success": true,
  "operation": "<operation_name>",
  "error": null
}
```

### Supported Operations

| Operation | Required Fields | Optional Fields | Key Response Fields |
|---|---|---|---|
| `health` / `ping` | — | — | `engine`, `spatial_count`, `connector_trees`, `graph_vertices` |
| `load_road_graph` | `graph` (`intersections`, `roads`) | — | `graph_vertices` |
| `calculate_route` | `start` `[lat, lon]` & `destination` `[lat, lon]` OR `start_node_id` & `target_node_id` | `algorithm` (`AStar` \| `Dijkstra`), `graph` | `algorithm`, `distance`, `distance_kind`, `is_road_network`, `path`, `waypoints` |
| `calculate_battery_range` | `battery_capacity_kwh` | `efficiency_km_per_kwh` (`5.5`), `safety_factor` (`0.8`), `battery_percentage` (`100`) | `available_range_km`, `usable_capacity_kwh`, `reserve_capacity_kwh` |
| `filter_battery_range` | `battery_capacity_kwh`, `chargers` | `origin_lat`, `origin_lon`, `efficiency_km_per_kwh`, `safety_factor`, `battery_percentage` | `available_range_km`, `within_range`, `outside_range` |
| `sync_spatial_index` | `points` (`[{id, station_id, latitude, longitude}]`) | `cell_km` (`5.0`) | `indexed_count` |
| `upsert_spatial_point` | `point` (`{id, station_id, latitude, longitude}`) | — | `indexed_count` |
| `remove_spatial_point` | `point_id` | — | `deleted`, `indexed_count` |
| `nearby_chargers` | `origin_lat`, `origin_lon` | `radius_km` (`10`), `strategy` (`grid` \| `kd_tree`), `k` | `strategy`, `hits` (`[{id, station_id, latitude, longitude, distance_km}]`) |
| `nearest_chargers` | `origin_lat`, `origin_lon` | `k` (`5`) | `strategy`, `nearest`, `hits` |
| `sync_booking_intervals` | `connector_id`, `bookings` (`[{booking_id, connector_id, station_id, start_unix_ms, end_unix_ms}]`) | — | `interval_count` |
| `is_interval_available` | `connector_id`, `start_unix_ms`, `end_unix_ms` | `exclude_booking_id` | `available`, `overlaps`, `interval_count` |
| `insert_booking_interval` | `connector_id`, `booking_id`, `start_unix_ms`, `end_unix_ms` | `station_id` | `inserted`, `available`, `interval_count` |
| `delete_booking_interval` | `connector_id`, `booking_id` | — | `deleted`, `interval_count` |
| `top_k_stations` | `candidates` (`[{id, score, distance_km}]`) | `k` (`10`) | `algorithm`, `top_k` |
| `run_benchmarks` | — | `iterations` (`5`), `seed` (`42`) | `benchmarks` (`spatial`, `top_k`, `booking`, `routing`) |

### Example IPC Call

Request:
```json
{"request_id":"r1","operation":"calculate_route","start":[31.5204,74.3587],"destination":[31.4504,73.1350]}
```

Response:
```json
{"request_id":"r1","success":true,"operation":"calculate_route","message":"No road-network graph loaded; returning straight-line Haversine distance estimate.","algorithm":"AStar","distance":116.2964,"distance_kind":"straight_line_haversine","is_road_network":false,"path":[],"waypoints":[{"latitude":31.5204,"longitude":74.3587},{"latitude":31.4504,"longitude":73.135}]}
```

---

## 2. FastAPI Endpoints Integrated with the C# DSA Engine

All existing endpoint URLs, request payloads, and response schemas are preserved.

| FastAPI Endpoint | C# Engine Operations Invoked | Behavior |
|---|---|---|
| `GET /stations/` | `sync_spatial_index`, `nearby_chargers` (when `lat`, `lon`, `radius_km` supplied) | Preserves full catalog response when spatial query params are omitted; uses C# `GridIndex` or `KDTree` when supplied. |
| `GET /stations/nearby` | `nearby_chargers` | Radius search using synchronized C# `GridIndex` (`strategy=grid`) or `KDTree` (`strategy=kd_tree`). |
| `GET /stations/nearest` | `nearest_chargers` | K-nearest station search via C# `KDTree`. |
| `GET /stations/reachable` | `filter_battery_range` | Authenticated battery-aware reachability filtering for a user's vehicle (`vehicle_id`) or `battery_capacity_kwh`. |
| `GET /stations/route` | `calculate_route` | Route distance/waypoints from `(start_lat, start_lon)` to `station_id` or `(dest_lat, dest_lon)`. |
| `POST /stations/route` | `calculate_route` | Dijkstra or A* routing over a supplied `graph` (`intersections`, `roads`). |
| `GET /recommendations/stations` | `nearby_chargers` (optional `radius_km`), `calculate_battery_range` + `filter_battery_range` (optional `battery_capacity_kwh`), `top_k_stations` | Preserves ML `rank_stations` scoring; adds optional spatial/battery filtering and uses C# `TopKSelector` min-heap for top-`limit` selection. |
| `GET /bookings/availability` | `sync_booking_intervals`, `is_interval_available` | Checks half-open `[start_time, end_time)` connector availability with PostgreSQL reconciliation. |
| `POST /bookings/` | `sync_booking_intervals`, `is_interval_available`, `insert_booking_interval` | Serialized via PostgreSQL `SELECT ... FOR UPDATE` on `Connector`, checked against C# `IntervalTree` + DB, committed atomically. |
| `PUT /bookings/{id}` / `PATCH /bookings/{id}` | `sync_booking_intervals`, `is_interval_available` | Reschedules future `CONFIRMED` booking atomically under connector row lock. |
| `PUT /bookings/{id}/cancel` | `delete_booking_interval` | Sets `status = "CANCELLED"` under lock and removes slot from C# `IntervalTree`. |
| `POST / PUT / DELETE /owner/stations/*` | `upsert_spatial_point`, `remove_spatial_point` | Incrementally synchronizes spatial indexes on station changes. |
