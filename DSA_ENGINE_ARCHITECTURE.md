# EV Grid — C# DSA Engine Architecture

Database entity relationships for the DSA paths are documented in [the EV Grid ERD](docs/DSA_ERD.md).

## 1. Hybrid System Architecture

EV Grid runs as a **single Render native backend service** (no Docker, no separate C# web service, no public C# HTTP port) with Python/FastAPI remaining the primary backend:

```text
Next.js Frontend (Vercel)
        │  HTTPS / REST JSON (Supabase JWT)
        ▼
Python / FastAPI Backend (Render Native Python Service)
  ├── Routers: /stations/*, /recommendations/*, /bookings/*, /owner/*
  ├── Services: spatial_index.py, road_graph.py, battery_range.py, booking_service.py, owner_service.py
  ├── IPC Bridge: backend/app/dsa_bridge/csharp_engine.py + engine_protocol.py
  │       │  Internal Persistent Child Process (NDJSON over stdin/stdout)
  │       ▼
  │   Internal C# DSA Engine (backend/bin/dsa-engine)
  │     ├── RoadGraph.cs (Adjacency List, Dijkstra, A*, Haversine)
  │     ├── BatteryReachability.cs (Range, Reserve, Route vs Straight-Line)
  │     ├── SpatialIndex.cs (GridIndex, KDTree, GeoMath Lower Bounds)
  │     ├── IntervalTree.cs (Balanced AVL Augmented Interval Tree + Sorted Array)
  │     ├── TopKSelector.cs (Bounded Min-Heap Top-K)
  │     └── BenchmarkRunner.cs (Synthetic Benchmarks)
  │
  └── SQLAlchemy ORM + Transaction Locks (SELECT ... FOR UPDATE)
          │
          ▼
PostgreSQL (Supabase — Persistent Source of Truth & Concurrency Authority)
```

---

## 2. C# DSA Engine (`backend/dsa-engine/`)

- **Project File:** `backend/dsa-engine/DsaEngine.csproj` (`net10.0`, `<InvariantGlobalization>true</InvariantGlobalization>`, `<JsonSerializerIsReflectionEnabledByDefault>false</JsonSerializerIsReflectionEnabledByDefault>`, source-generated `EngineJsonContext`).
- **Entry Point (`Program.cs`):**
  - `--worker`: Persistent line-delimited JSON (NDJSON) loop over `stdin`/`stdout` with UTF-8 BOM tolerance.
  - `--benchmark`: Runs `BenchmarkRunner.RunAll` on synthetic datasets and outputs JSON timings.
  - Default (no flag): Single-shot `stdin` JSON request execution.
- **No External NuGet Dependencies:** All data structures, JSON source generation, and unit tests (`backend/dsa-engine/Tests/`) rely strictly on the .NET BCL so builds succeed cleanly in restricted or offline environments.

### Implemented Data Structures & Algorithms

1. **Road Graph & Routing (`Algorithms/RoadGraph.cs`, `Algorithms/GeoMath.cs`)**
   - `RoadGraph` adjacency list (`Dictionary<long, List<RoadEdge>>`) + vertex coordinates (`Dictionary<long, GeoPoint>`).
   - `DijkstraShortestPath` and `AStarSearch` using `PriorityQueue<long, double>` and Haversine heuristic.
   - `IRouteProvider` abstraction to allow future integration with external road routing providers (e.g., OSRM).
   - Distinguishes graph-based road routing (`is_road_network: true`, `distance_kind: "road_graph"`) from straight-line Haversine estimates (`is_road_network: false`, `distance_kind: "straight_line_haversine"`) when no road graph is supplied.

2. **Battery-Aware Reachability (`Algorithms/BatteryReachability.cs`)**
   - Formula: `AvailableRangeKm = (BatteryCapacityKwh * (BatteryPercentage / 100.0)) * EfficiencyKmPerKwh * SafetyFactor` (default `EfficiencyKmPerKwh = 5.5`, `SafetyFactor = 0.8`).
   - Computes usable vs. reserve capacity, filters reachable chargers, prefers supplied `route_distance_km` (`distance_source: "route"`) and falls back to Haversine (`distance_source: "straight_line"`), and computes `remaining_range_km` and `remaining_battery_pct`.

3. **Spatial Indexing (`Algorithms/SpatialIndex.cs`)**
   - `GridIndex`: Geographic cell bucketing (`cell_km` configurable, default `5.0 km`) with `O(1)` incremental add/update/remove and latitude-aware longitude span calculation.
   - `KDTree`: Median-split 2D tree (`latitude`, `longitude`) with exact spherical lower-bound meridian (`MinDistanceToMeridianKm`) and parallel (`MinDistanceToParallelKm`) pruning for `NearestNeighbor`, `RadiusSearch`, and `KNearest`.
   - `SpatialIndexService`: Keeps `GridIndex` up to date on incremental mutations and lazily rebuilds `KDTree` only when mutated (`_kdDirty`), avoiding per-request index rebuilds.

4. **Booking Interval Tree (`Algorithms/IntervalTree.cs`)**
   - Balanced AVL augmented interval tree storing half-open intervals `[StartUnixMs, EndUnixMs)` with subtree `MaxEnd` metadata.
   - `IsAvailable` / `FindOverlaps` run in `O(log b + m)` time; adjacent slots (`existing.End == candidate.Start`) are allowed.
   - Includes `SortedBookingIntervals` (binary search + prefix max-end) for direct benchmark comparison.

5. **Top-K Heap Selection (`Algorithms/TopKSelector.cs`)**
   - `SelectTopKHeap`: Bounded min-heap (`PriorityQueue`) evicting the worst candidate in `O(n log k)` time and `O(k)` space.

6. **Benchmarks (`Benchmarks/BenchmarkRunner.cs`)**
   - Measures mean, min, p50, p95, and p99 latencies across dataset sizes for spatial search, Top-K, booking overlap, and Dijkstra vs. A*.

---

## 3. Python-to-C# Communication (`backend/app/dsa_bridge/`)

- **`csharp_engine.py` (`CSharpDsaEngine`):**
  - Resolves binary automatically via `DSA_ENGINE_PATH`, `backend/bin/dsa-engine` (`DsaEngine.exe` on Windows), or `backend/dsa-engine/bin/...`.
  - Runs a single persistent `--worker` child process per FastAPI worker using a `threading.Lock`, dedicated background stdout/stderr reader threads, and `queue.Queue.get(timeout=...)`.
  - Automatically starts during FastAPI `lifespan` startup, cleanly terminates on shutdown, and transparently restarts if the child process exits or times out.
  - Measured round-trip IPC latency is ~0.32–0.44 ms mean (100 iterations).

---

## 4. Database Integration & Booking Concurrency

- **PostgreSQL remains the persistent source of truth.**
- **Spatial Index Sync:** Hydrated once per DB bind during FastAPI `lifespan` (`refresh_indexes_from_db`) and kept updated incrementally on owner station create/update/soft-delete (`owner_service.py`).
- **Concurrent Booking Protection (`booking_service.py`):**
  1. Acquires an in-process per-connector lock and, on PostgreSQL, locks the parent `Connector` row with `SELECT ... FOR UPDATE` inside the transaction. This serializes concurrent requests for the same connector even when the target booking interval is empty (preventing phantom races).
  2. Synchronizes the connector's C# `IntervalTree` under lock (`sync_connector_intervals`) and validates half-open `[start, end)` availability via both the C# `IntervalTree` and the authoritative SQL overlap check.
  3. Commits the `Booking` row, catches PostgreSQL trigger/exclusion `IntegrityError` (`23P01`) as HTTP `409 Conflict`, and updates the C# `IntervalTree` (`insert_booking_interval` / `delete_booking_interval`).
  4. Multi-worker consistency & restart recovery: If another FastAPI worker commits or cancels a booking, or a worker restarts, `is_interval_available` reconciles against PostgreSQL and `create_booking_atomic` / `update_booking_atomic` sync under the PostgreSQL row lock before mutating.

---

## 5. NativeAOT & Render Native Build (`backend/build.sh`)

- **No Docker:** `backend/build.sh` installs `.NET 10 SDK` into `$HOME/.dotnet` if not present, checks for `clang`/`gcc` + `zlib` headers:
  - When native AOT headers are available, it publishes with `-p:EnableAot=true -p:PublishAot=true -p:StripSymbols=true`.
  - **Fallback trade-off:** On Render's native Python runtime image where `clang`/`zlib1g-dev` may not be preinstalled (and `apt-get` requires root), `build.sh` automatically falls back to `--self-contained true -p:PublishSingleFile=true -p:PublishTrimmed=true` targeting `linux-x64` (or `linux-arm64`). Both produce a standalone executable at `backend/bin/dsa-engine` requiring zero `.NET` runtime installation at runtime; NativeAOT yields smaller memory footprint and instant startup, while trimmed self-contained single-file guarantees compatibility without a native C++ linker.
