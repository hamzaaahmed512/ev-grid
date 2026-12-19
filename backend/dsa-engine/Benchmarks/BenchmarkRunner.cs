using System.Diagnostics;
using EvGrid.DsaEngine.Algorithms;
using EvGrid.DsaEngine.Models;

namespace EvGrid.DsaEngine.Benchmarks;

public static class BenchmarkRunner
{
    public static BenchmarkReportDto RunAll(
        int iterations = 10,
        int seed = 42,
        int[]? spatialSizes = null,
        int[]? topKSizes = null,
        int[]? bookingSizes = null,
        int[]? routingSizes = null)
    {
        iterations = Math.Max(1, iterations);
        spatialSizes ??= [100, 500, 2000, 5000];
        topKSizes ??= [100, 1000, 5000, 20000];
        bookingSizes ??= [50, 200, 1000, 5000];
        routingSizes ??= [100, 500, 1500, 3000];

        return new BenchmarkReportDto
        {
            Seed = seed,
            Iterations = iterations,
            Spatial = RunSpatialBenchmarks(spatialSizes, iterations, seed),
            TopK = RunTopKBenchmarks(topKSizes, 10, iterations, seed),
            Booking = RunBookingBenchmarks(bookingSizes, iterations, seed),
            Routing = RunRoutingBenchmarks(routingSizes, iterations, seed)
        };
    }

    private static List<BenchmarkTimingDto> RunSpatialBenchmarks(int[] sizes, int iterations, int seed)
    {
        var results = new List<BenchmarkTimingDto>();
        const double originLat = 31.517;
        const double originLon = 74.349;
        const double radiusKm = 10.0;

        foreach (var n in sizes)
        {
            var rng = new Random(seed + n);
            var points = new SpatialPoint[n];
            for (var i = 0; i < n; i++)
            {
                var lat = 31.5 + (rng.NextDouble() - 0.5) * 0.6;
                var lon = 74.3 + (rng.NextDouble() - 0.5) * 0.6;
                points[i] = new SpatialPoint(i + 1, lat, lon, (i % 20) + 1);
            }

            var grid = new GridIndex(cellKm: 5.0);
            foreach (var pt in points)
            {
                grid.AddOrUpdate(pt.Id, pt.Latitude, pt.Longitude, pt.StationId);
            }

            var kd = new KDTree();
            kd.Build(points);

            // Warmup
            _ = SpatialIndexService.LinearSearch(points, originLat, originLon, radiusKm);
            _ = grid.NearbySearch(originLat, originLon, radiusKm);
            _ = kd.RadiusSearch(originLat, originLon, radiusKm);

            results.Add(Measure(n, "LinearScan", iterations, () =>
                SpatialIndexService.LinearSearch(points, originLat, originLon, radiusKm).Count));

            results.Add(Measure(n, "GridIndex", iterations, () =>
                grid.NearbySearch(originLat, originLon, radiusKm).Count));

            results.Add(Measure(n, "KDTree", iterations, () =>
                kd.RadiusSearch(originLat, originLon, radiusKm).Count));
        }

        return results;
    }

    private static List<BenchmarkTimingDto> RunTopKBenchmarks(int[] sizes, int k, int iterations, int seed)
    {
        var results = new List<BenchmarkTimingDto>();
        foreach (var n in sizes)
        {
            var rng = new Random(seed + n);
            var candidates = new ScoredCandidate[n];
            for (var i = 0; i < n; i++)
            {
                candidates[i] = new ScoredCandidate(i + 1, rng.NextDouble(), rng.NextDouble() * 50.0);
            }

            _ = TopKSelector.SelectTopKFullSort(candidates, k);
            _ = TopKSelector.SelectTopKHeap(candidates, k);

            results.Add(Measure(n, "FullSort", iterations, () =>
                TopKSelector.SelectTopKFullSort(candidates, k).Length));

            results.Add(Measure(n, "HeapTopK", iterations, () =>
                TopKSelector.SelectTopKHeap(candidates, k).Length));
        }
        return results;
    }

    private static List<BenchmarkTimingDto> RunBookingBenchmarks(int[] sizes, int iterations, int seed)
    {
        var results = new List<BenchmarkTimingDto>();
        const long baseMs = 1_700_000_000_000L;

        foreach (var n in sizes)
        {
            var rng = new Random(seed + n);
            var occupied = new BookingSlot[n];
            var cursor = baseMs;
            for (var i = 0; i < n; i++)
            {
                var start = cursor + rng.Next(0, 60) * 60_000L;
                var end = start + rng.Next(15, 90) * 60_000L;
                occupied[i] = new BookingSlot(i + 1, 1, 1, start, end);
                cursor = end;
            }

            var queries = new (long Start, long End)[200];
            var span = Math.Max(60_000L, cursor - baseMs);
            for (var q = 0; q < queries.Length; q++)
            {
                var qs = baseMs + (long)(rng.NextDouble() * span);
                queries[q] = (qs, qs + 45 * 60_000L);
            }

            var sortedArray = new SortedBookingIntervals(occupied);
            var tree = new IntervalTree();
            foreach (var slot in occupied)
            {
                tree.Insert(slot, rejectOverlap: false);
            }

            // Warmup
            _ = sortedArray.IsAvailable(queries[0].Start, queries[0].End);
            _ = tree.IsAvailable(queries[0].Start, queries[0].End);

            results.Add(Measure(n, "LinearBookingScan", iterations, () =>
            {
                var availCount = 0;
                foreach (var (qs, qe) in queries)
                {
                    var conflict = false;
                    for (var i = 0; i < occupied.Length; i++)
                    {
                        if (occupied[i].Overlaps(qs, qe))
                        {
                            conflict = true;
                            break;
                        }
                    }
                    if (!conflict) availCount++;
                }
                return availCount;
            }));

            results.Add(Measure(n, "SortedArrayBinarySearch", iterations, () =>
            {
                var availCount = 0;
                foreach (var (qs, qe) in queries)
                {
                    if (sortedArray.IsAvailable(qs, qe)) availCount++;
                }
                return availCount;
            }));

            results.Add(Measure(n, "IntervalTree", iterations, () =>
            {
                var availCount = 0;
                foreach (var (qs, qe) in queries)
                {
                    if (tree.IsAvailable(qs, qe)) availCount++;
                }
                return availCount;
            }));
        }

        return results;
    }

    private static List<BenchmarkTimingDto> RunRoutingBenchmarks(int[] sizes, int iterations, int seed)
    {
        var results = new List<BenchmarkTimingDto>();

        foreach (var n in sizes)
        {
            var side = Math.Max(5, (int)Math.Ceiling(Math.Sqrt(n)));
            var totalNodes = side * side;
            var rng = new Random(seed + n);
            var graph = new RoadGraph();

            long NodeId(int r, int c) => (long)r * side + c + 1;

            for (var r = 0; r < side; r++)
            {
                for (var c = 0; c < side; c++)
                {
                    var lat = 31.3 + r * 0.015 + (rng.NextDouble() - 0.5) * 0.002;
                    var lon = 74.1 + c * 0.015 + (rng.NextDouble() - 0.5) * 0.002;
                    graph.AddIntersection(NodeId(r, c), lat, lon);
                }
            }

            for (var r = 0; r < side; r++)
            {
                for (var c = 0; c < side; c++)
                {
                    var u = NodeId(r, c);
                    graph.TryGetCoordinate(u, out var pu);
                    if (c + 1 < side)
                    {
                        var v = NodeId(r, c + 1);
                        graph.TryGetCoordinate(v, out var pv);
                        var d = GeoMath.HaversineKm(pu.Latitude, pu.Longitude, pv.Latitude, pv.Longitude) * (1.05 + rng.NextDouble() * 0.25);
                        graph.AddRoad(u, v, d, bidirectional: true);
                    }
                    if (r + 1 < side)
                    {
                        var v = NodeId(r + 1, c);
                        graph.TryGetCoordinate(v, out var pv);
                        var d = GeoMath.HaversineKm(pu.Latitude, pu.Longitude, pv.Latitude, pv.Longitude) * (1.05 + rng.NextDouble() * 0.25);
                        graph.AddRoad(u, v, d, bidirectional: true);
                    }
                }
            }

            var startId = NodeId(0, 0);
            var targetId = NodeId(side - 1, side - 1);

            _ = graph.DijkstraShortestPath(startId, targetId, out _);
            _ = graph.AStarSearch(startId, targetId, out _);

            results.Add(Measure(totalNodes, "Dijkstra", iterations, () =>
                graph.DijkstraShortestPath(startId, targetId, out _)?.Count ?? 0));

            results.Add(Measure(totalNodes, "AStar", iterations, () =>
                graph.AStarSearch(startId, targetId, out _)?.Count ?? 0));
        }

        return results;
    }

    private static BenchmarkTimingDto Measure(int n, string algorithm, int iterations, Func<int> action)
    {
        var samples = new double[iterations];
        var lastCount = 0;

        for (var i = 0; i < iterations; i++)
        {
            var sw = Stopwatch.StartNew();
            lastCount = action();
            sw.Stop();
            samples[i] = sw.Elapsed.TotalMilliseconds;
        }

        Array.Sort(samples);
        var mean = samples.Average();
        var min = samples[0];
        var p50 = Percentile(samples, 0.50);
        var p95 = Percentile(samples, 0.95);
        var p99 = Percentile(samples, 0.99);

        return new BenchmarkTimingDto
        {
            N = n,
            Algorithm = algorithm,
            Iterations = iterations,
            MeanMs = Math.Round(mean, 5),
            MinMs = Math.Round(min, 5),
            P50Ms = Math.Round(p50, 5),
            P95Ms = Math.Round(p95, 5),
            P99Ms = Math.Round(p99, 5),
            ResultCount = lastCount
        };
    }

    private static double Percentile(double[] sortedSamples, double p)
    {
        if (sortedSamples.Length == 0) return 0.0;
        if (sortedSamples.Length == 1) return sortedSamples[0];
        var index = p * (sortedSamples.Length - 1);
        var lower = (int)Math.Floor(index);
        var upper = (int)Math.Ceiling(index);
        if (lower == upper) return sortedSamples[lower];
        var weight = index - lower;
        return sortedSamples[lower] * (1.0 - weight) + sortedSamples[upper] * weight;
    }
}
