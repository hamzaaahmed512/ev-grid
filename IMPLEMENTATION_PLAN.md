# EV Grid – DSA Enhancement & Integration Implementation Plan

## Project Overview
- **Frontend**: Next.js 15 + React 19 + TypeScript + TanStack Query
- **Backend**: FastAPI + Python 3.13 + SQLAlchemy + PostgreSQL
- **ML**: scikit-learn models (RF occupancy, RF duration, KMeans clustering, IsolationForest) as .joblib artifacts
- **C# DSA Module**: Standalone educational module (StationCatalog, BookingIntervals) – not integrated into live backend
- **Key Tables**: users, stations, connectors, bookings, vehicles, status_logs
- **Existing Workflows**: Booking (connector compatibility + SQL overlap check), Station recommendations (rank_stations with ML free-probability), Slot duration, Dynamic pricing

## Existing DSA Features (C# Module — Standalone)
- `StationCatalog`: station search by name/city, connector lookup, distance sorting, nearest-neighbor heap selection
- `BookingIntervals`: sorted array with binary search for availability, supports adjacent bookings (one ends exactly when another begins)

## New DSA Features to Implement

### A. Road Graph & Route Calculation
- Adjacency-list representation: intersections as vertices, road connections as weighted edges
- Edge weight = road distance
- Dijkstra's shortest-path algorithm
- A* search with geographical heuristic ( Haversine distance )
- Return route between driver location and charging station
- Handle unreachable destinations gracefully
- **Modular design**: can integrate real routing provider later; NO fake road routes in production

### B. Battery-Aware Reachability
- Consider vehicle battery percentage + available driving range
- Filter chargers outside usable range
- Configurable safety factor (e.g., 20% buffer)
- Use existing vehicle data model
- Must not interfere with existing station recommendations

### C. Spatial Indexing
- Grid-based spatial indexing for nearby charger searches
- KD-Tree for nearest-neighbour and radius searches
- Avoid scanning every station for every search
- Keep index synchronized when chargers added/updated/removed
- Handle empty datasets and boundary cases
- Fit existing application architecture

### D. Improve Booking Data Structures (Interval Tree)
- Implement interval tree for booking overlap detection
- Support booking insertion and deletion
- Preserve existing interval-overlap rule (reject overlapping)
- Allow adjacent bookings when one ends exactly when another begins
- Maintain correct availability results after every update
- Compare with existing sorted-array approach
- Avoid changing existing booking API unnecessarily

### E. Concurrent Booking Protection
- Prevent two users from successfully booking same charging point for overlapping intervals
- Use database transactions + locking (SELECT FOR UPDATE)
- Atomic conflict detection + booking creation
- Preserve existing HTTP 409 Conflict behavior
- Handle transaction failures and rollbacks properly
- NOT rely exclusively on in-memory lock (multi-worker capable)
- Use database-level locking

### F. Performance Benchmarking
- Compare: Linear search vs Grid Index vs KD-Tree
- Compare: Full sorting vs Heap-based Top-K selection
- Compare: Simple booking scan vs Sorted Array vs Interval Tree
- Compare: Dijkstra vs A*
- Test different dataset sizes
- Measure execution time
- Measure memory usage where practical
- Record average execution time across multiple runs
- Produce clear comparison tables and graphs
- Keep benchmarks separate from production request handling
- Do NOT fabricate performance results

## Implementation Phases

### Phase 1: Project Inspection & Architecture Analysis ✅ COMPLETED
- Inspected complete project structure
- Identified frontend framework (Next.js) and UI architecture
- Understood FastAPI backend and services
- Inspected database models, relationships, migrations, existing data
- Examined existing booking and reservation workflows
- Inspected existing recommendation algorithm
- Identified C# DSA module and its relationship with live backend
- Identified existing tests and deployment configuration

### Phase 2: Booking Concurrency Protection & Data Integrity
- Enhance booking overlap check with proper database transactions
- Add SELECT FOR UPDATE locking for connector during booking
- Ensure atomic conflict detection + booking creation
- Preserve existing API contracts and HTTP 409 behavior
- Test with concurrent requests

### Phase 3: Improve Booking Data Structures (Interval Tree) ✅ COMPLETE
- Implemented ConnectorIntervalStore using sorted list + binary search
- Supports insertion, deletion, and overlap querying
- Allows adjacent bookings (end of one = start of another)
- Preserves existing interval-overlap rule
- Compares favorably with current sorted-array SQL approach (O(log n) search vs full scan)
- Integrated with booking service via booking_service.py

### Phase 4: Spatial Indexing & Nearby Charger Search
- Implement grid-based spatial indexing
- Implement KD-Tree for nearest-neighbour and radius searches
- Sync index with database on charger add/update/delete
- Update station recommendations endpoint to use spatial index where beneficial
- Handle empty datasets and boundary cases

### Phase 5: Road Graph, Dijkstra, & A* Routing
- Implement road graph adjacency list
- Implement Dijkstra's shortest path
- Implement A* with geographical heuristic
- Create routing service that can use real or synthetic data
- Integrate with booking/consumer workflows where appropriate
- Handle edge cases (unreachable, no path)

### Phase 6: Battery-Aware Reachability
- Filter chargers based on vehicle range + battery percentage
- Apply configurable safety factor
- Use existing vehicle data model
- Integrate with recommendation workflows without breaking them

### Phase 7: Performance Benchmarking
- Create benchmarking module
- Compare all relevant approaches
- Test with different dataset sizes
- Measure and record results
- Produce comparison tables/graphs

### Phase 8: Live Application Integration
- Integrate new features through existing backend services
- Keep C# DSA module as standalone educational module
- Integrate routing and spatial indexing incrementally
- Keep existing APIs compatible
- Add feature flags where appropriate

### Phase 9: Testing & Regression Prevention
- Run existing backend tests after each change
- Run existing frontend tests
- Test booking conflicts under concurrent requests
- Test spatial search accuracy
- Test routing edge cases
- Verify existing frontend pages still work
- Add regression tests for existing functionality

### Phase 10: Final Acceptance & Reporting
- Verify all existing features still work
- Verify new DSA features integrated properly
- Report all results

## Zero Regression Guarantees
- NO breaking changes to existing API endpoints
- NO UI redesign or unnecessary modifications
- NO changes to existing API contracts without genuine requirement
- NO broken authentication/authorization or user roles
- NO broken booking/reservation/payment workflows
- NO damaged existing data or destructive database modifications
- NO duplicate implementations of existing functionality
- ALL new features integrate with existing architecture