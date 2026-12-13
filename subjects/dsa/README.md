# EV Grid data structures and algorithms

The implementation lives in `EvGrid.Dsa/StationCatalog.cs` and `EvGrid.Dsa/BookingIntervals.cs`. The executable checks live in `EvGrid.Dsa.Checks/Program.cs`. These are standalone projects under `subjects/dsa/`; the repository solution currently lists the main `EvGrid` and `EvGrid.Tests` projects.

Run the reference checks from the repository root with the .NET 8 SDK or later.

```sh
dotnet run --project subjects/dsa/EvGrid.Dsa.Checks
```

- **Station search** scans names and cities for a case-insensitive substring. It examines O(n) stations, plus the cost of matching the strings.
- **Distance sorting** orders candidates by distance in kilometers and then by station ID. It takes O(n log n) time and O(n) space. Supply candidates with known distances.
- **Nearest k stations** keeps the best candidates in a bounded priority queue. It takes O(n log(k + 1)) time for positive k and uses O(min(n, k)) space. The checks compare it with a full sort over 10,000 candidates.
- **Connector lookup** uses a dictionary keyed by normalized connector names and a set of station IDs per connector. The index requires O(c) additional space for c connector entries. Lookup takes expected O(1) after normalization, plus O(m) to return m IDs in unspecified order.
- **Booking availability** sorts occupied intervals by start time and caches the latest end time through each prefix. Building the index takes O(b log b) time and O(b) space for b bookings. Binary search answers overlap queries in O(log b) time. Adjacent bookings can share an endpoint. Build an index per bookable resource and use the result to identify candidate slots before transactional booking validation.

The module runs independently of the frontend and FastAPI.
