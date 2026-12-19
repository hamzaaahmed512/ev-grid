using System.Text.Json;
using EvGrid.DsaEngine.Algorithms;
using EvGrid.DsaEngine.Models;
using EvGrid.DsaEngine.Services;

var passed = 0;

void AssertTrue(bool condition, string message)
{
    if (!condition)
    {
        throw new InvalidOperationException($"ASSERTION FAILED: {message}");
    }
}

void AssertEqual<T>(T actual, T expected, string message)
{
    if (!EqualityComparer<T>.Default.Equals(actual, expected))
    {
        throw new InvalidOperationException($"ASSERTION FAILED ({message}): expected {expected}, got {actual}");
    }
}

void RunTest(string name, Action test)
{
    test();
    passed++;
    Console.WriteLine($"[PASS] {name}");
}

// 1. Dijkstra & A* correctness
RunTest("Dijkstra and A* find optimal path and handle disconnected graphs", () =>
{
    var graph = new RoadGraph();
    graph.AddIntersection(1, 31.5204, 74.3587);
    graph.AddIntersection(2, 31.5000, 74.3300);
    graph.AddIntersection(3, 31.4800, 74.3100);
    graph.AddIntersection(4, 31.4600, 74.2900);
    graph.AddIntersection(99, 33.6844, 73.0479); // Disconnected node

    // Direct 1->4 is 20 km; 1->2->3->4 is 4 + 4 + 4 = 12 km
    graph.AddRoad(1, 4, 20.0);
    graph.AddRoad(1, 2, 4.0);
    graph.AddRoad(2, 3, 4.0);
    graph.AddRoad(3, 4, 4.0);

    var dPath = graph.DijkstraShortestPath(1, 4, out var dDist);
    var aPath = graph.AStarSearch(1, 4, out var aDist);

    AssertTrue(dPath is not null && dPath.SequenceEqual([1L, 2L, 3L, 4L]), "Dijkstra optimal path");
    AssertTrue(aPath is not null && aPath.SequenceEqual([1L, 2L, 3L, 4L]), "A* optimal path");
    AssertTrue(Math.Abs(dDist - 12.0) < 1e-6, "Dijkstra total distance");
    AssertTrue(Math.Abs(aDist - 12.0) < 1e-6, "A* total distance");

    AssertTrue(graph.DijkstraShortestPath(1, 99, out _) is null, "Disconnected Dijkstra returns null");
    AssertTrue(graph.AStarSearch(1, 99, out _) is null, "Disconnected A* returns null");
    AssertTrue(graph.AStarSearch(1, 999, out _) is null, "Unknown node returns null");
});

// 2. Coordinate validation and straight-line vs road-graph routing
RunTest("RoadGraph validates coordinates and distinguishes straight-line fallback", () =>
{
    var emptyGraph = new RoadGraph();
    var fallback = emptyGraph.CalculateRoute(31.5204, 74.3587, 31.4504, 73.1350, "AStar");
    AssertTrue(fallback.Success, "Fallback succeeds");
    AssertEqual(fallback.IsRoadNetwork, false, "Empty graph is not road network");
    AssertEqual(fallback.DistanceKind, "straight_line_haversine", "Fallback distance kind");
    AssertTrue(fallback.DistanceKm is > 110.0 and < 125.0, "Lahore to Faisalabad Haversine distance");

    var threw = false;
    try
    {
        emptyGraph.CalculateRoute(95.0, 74.0, 31.5, 74.3);
    }
    catch (ArgumentException)
    {
        threw = true;
    }
    AssertTrue(threw, "Invalid latitude rejected");
});

// 3. Battery reachability calculations & filtering
RunTest("BatteryReachability calculates range and filters chargers", () =>
{
    var range = BatteryReachability.CalculateAvailableRangeKm(64.0);
    // 64 * 5.5 * 0.8 = 281.6 km
    AssertTrue(Math.Abs(range - 281.6) < 1e-6, "Default 0.8 safety factor range");

    var halfRange = BatteryReachability.CalculateAvailableRangeKm(64.0, safetyFactor: 0.5, batteryPercentage: 50.0);
    // 64 * 0.5 * 5.5 * 0.5 = 88.0 km
    AssertTrue(Math.Abs(halfRange - 88.0) < 1e-6, "50% SoC and 0.5 safety factor range");

    var candidates = new[]
    {
        new ChargerReachabilityCandidate(1, 1, "Bay A", "Near Station", 31.520, 74.358, 50.0),
        new ChargerReachabilityCandidate(2, 2, "Bay B", "Route Station", 31.450, 73.135, 120.0, RouteDistanceKm: 135.0),
        new ChargerReachabilityCandidate(3, 3, "Bay C", "Far Station", 24.8607, 67.0011, 150.0) // Karachi ~1000+ km
    };

    var summary = BatteryReachability.FilterChargers(
        batteryCapacityKwh: 64.0,
        candidates: candidates,
        originLat: 31.5204,
        originLon: 74.3587);

    AssertEqual(summary.WithinRange.Count, 2, "Within range count");
    AssertEqual(summary.OutsideRange.Count, 1, "Outside range count");
    AssertEqual(summary.WithinRange[0].DistanceSource, "straight_line", "Straight line source");
    AssertEqual(summary.WithinRange[1].DistanceSource, "route", "Route distance source");
    AssertTrue(summary.WithinRange[1].RemainingBatteryPct is > 0.0 and < 100.0, "Remaining battery computed");
});

// 4. Spatial indexing (GridIndex + KDTree) verified against linear scan
RunTest("GridIndex and KDTree match linear search across random dataset", () =>
{
    var rng = new Random(1234);
    var points = Enumerable.Range(1, 1000)
        .Select(id => new SpatialPoint(
            id,
            31.5 + (rng.NextDouble() - 0.5) * 0.8,
            74.3 + (rng.NextDouble() - 0.5) * 0.8,
            (id % 50) + 1))
        .ToList();

    var service = new SpatialIndexService(cellKm: 5.0);
    service.RefreshAll(points);

    const double qLat = 31.517;
    const double qLon = 74.349;
    const double radiusKm = 12.0;

    var linear = SpatialIndexService.LinearSearch(points, qLat, qLon, radiusKm);
    var gridHits = service.NearbyGrid(qLat, qLon, radiusKm);
    var kdHits = service.NearbyKd(qLat, qLon, radiusKm);

    AssertTrue(gridHits.Select(h => h.Id).SequenceEqual(linear.Select(h => h.Id)), "Grid matches linear scan");
    AssertTrue(kdHits.Select(h => h.Id).SequenceEqual(linear.Select(h => h.Id)), "KDTree radius matches linear scan");

    var nearestKd = service.NearestKd(qLat, qLon);
    var nearestLinear = SpatialIndexService.LinearSearch(points, qLat, qLon, 500.0).First();
    AssertEqual(nearestKd!.Id, nearestLinear.Id, "KDTree nearest neighbor matches linear");

    var top5Kd = service.KNearestKd(qLat, qLon, 5);
    var top5Linear = SpatialIndexService.LinearSearch(points, qLat, qLon, 500.0).Take(5).ToList();
    AssertTrue(top5Kd.Select(h => h.Id).SequenceEqual(top5Linear.Select(h => h.Id)), "KDTree k-nearest matches linear");

    // Incremental update & remove
    service.Upsert(1, 24.86, 67.00, 1); // Move point 1 far away
    service.Remove(2);
    var afterMutation = service.NearbyGrid(qLat, qLon, radiusKm);
    AssertTrue(!afterMutation.Any(h => h.Id == 1 || h.Id == 2), "Updated/removed points excluded");
});

// 5. IntervalTree insertion, deletion, overlap detection, and adjacent bookings
RunTest("IntervalTree supports insert, delete, overlap rejection, and adjacent [start, end)", () =>
{
    var tree = new IntervalTree();
    var epoch = DateTimeOffset.UnixEpoch.ToUnixTimeMilliseconds();
    long Hr(int h) => epoch + h * 3_600_000L;

    AssertTrue(tree.Insert(new BookingSlot(1, 10, 1, Hr(8), Hr(10))), "Insert 08-10");
    AssertTrue(tree.Insert(new BookingSlot(2, 10, 1, Hr(10), Hr(12))), "Adjacent 10-12 allowed");
    AssertTrue(tree.Insert(new BookingSlot(3, 10, 1, Hr(6), Hr(8))), "Adjacent 06-08 allowed");
    AssertTrue(!tree.Insert(new BookingSlot(4, 10, 1, Hr(9), Hr(11))), "Overlapping 09-11 rejected");
    AssertEqual(tree.Count, 3, "Tree count after rejection");

    // Exhaustive matrix check against brute force
    BookingSlot[] slots = [new(1, 10, 1, Hr(8), Hr(10)), new(2, 10, 1, Hr(10), Hr(12)), new(3, 10, 1, Hr(6), Hr(8))];
    var sortedRef = new SortedBookingIntervals(slots);
    for (var s = 4; s < 14; s++)
    {
        for (var e = s + 1; e <= 14; e++)
        {
            var expected = !slots.Any(b => b.Overlaps(Hr(s), Hr(e)));
            AssertEqual(tree.IsAvailable(Hr(s), Hr(e)), expected, $"Tree availability {s}-{e}");
            AssertEqual(sortedRef.IsAvailable(Hr(s), Hr(e)), expected, $"Sorted array availability {s}-{e}");
        }
    }

    // Delete booking 2 (10-12) and verify 10-12 becomes available
    AssertTrue(tree.Delete(2), "Delete booking 2");
    AssertTrue(!tree.Delete(2), "Duplicate delete returns false");
    AssertTrue(tree.IsAvailable(Hr(10), Hr(12)), "Slot 10-12 available after deletion");
    AssertTrue(tree.Insert(new BookingSlot(5, 10, 1, Hr(10), Hr(12))), "Re-insert 10-12 succeeds");
});

// 6. Heap Top-K correctness
RunTest("TopKSelector heap matches full sort on 10,000 candidates", () =>
{
    var rng = new Random(99);
    var candidates = Enumerable.Range(1, 10_000)
        .Select(id => new ScoredCandidate(id, Math.Round(rng.NextDouble(), 4), Math.Round(rng.NextDouble() * 50.0, 2)))
        .ToArray();

    foreach (var k in new[] { 0, 1, 10, 50, 12_000 })
    {
        var heapTop = TopKSelector.SelectTopKHeap(candidates, k);
        var fullTop = TopKSelector.SelectTopKFullSort(candidates, k);
        AssertTrue(heapTop.SequenceEqual(fullTop), $"Heap Top-{k} matches FullSort");
    }
});

// 7. JSON EngineDispatcher & NativeAOT source-generated serialization round-trip
RunTest("EngineDispatcher handles JSON protocol requests end-to-end", () =>
{
    var dispatcher = new EngineDispatcher();
    const string reqJson = """{"operation":"calculate_route","start":[31.5204,74.3587],"destination":[31.4504,73.1350]}""";
    var req = JsonSerializer.Deserialize(reqJson, EngineJsonContext.Default.EngineRequest)!;
    var res = dispatcher.Handle(req);
    var outJson = JsonSerializer.Serialize(res, EngineJsonContext.Default.EngineResponse);

    AssertTrue(res.Success, "Route response success");
    AssertEqual(res.Algorithm, "AStar", "Default algorithm AStar");
    AssertTrue(res.Distance is > 110.0 and < 125.0, "Route distance valid");
    AssertTrue(outJson.Contains("\"success\":true"), "JSON serialization valid");
});

Console.WriteLine($"All {passed} C# DSA engine unit tests passed.");
