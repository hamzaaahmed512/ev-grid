namespace EvGrid.DsaEngine.Algorithms;

public readonly record struct RoadEdge(long TargetId, double DistanceKm);

public sealed record GraphNodeInput(long Id, double Latitude, double Longitude);
public sealed record GraphEdgeInput(long SourceId, long TargetId, double DistanceKm, bool Bidirectional = false);

public sealed record RouteWaypoint(long? NodeId, double Latitude, double Longitude);

public sealed record RouteCalculationResult(
    bool Success,
    string Algorithm,
    double? DistanceKm,
    IReadOnlyList<long> NodePath,
    IReadOnlyList<RouteWaypoint> Waypoints,
    string DistanceKind,
    bool IsRoadNetwork,
    string Message
);

public interface IRouteProvider
{
    RouteCalculationResult CalculateRoute(
        double startLat,
        double startLon,
        double destLat,
        double destLon,
        string algorithm);
}

public sealed class RoadGraph : IRouteProvider
{
    private readonly Dictionary<long, List<RoadEdge>> _adjacency = new();
    private readonly Dictionary<long, GeoPoint> _coordinates = new();

    public int VertexCount => _adjacency.Count;

    public void AddIntersection(long id, double latitude, double longitude)
    {
        GeoMath.ValidateCoordinate(latitude, longitude, nameof(latitude));
        if (!_adjacency.ContainsKey(id))
        {
            _adjacency[id] = [];
        }
        _coordinates[id] = new GeoPoint(latitude, longitude);
    }

    public void AddRoad(
        long sourceId,
        long targetId,
        double distanceKm,
        double? sourceLat = null,
        double? sourceLon = null,
        double? targetLat = null,
        double? targetLon = null,
        bool bidirectional = false)
    {
        if (!double.IsFinite(distanceKm) || distanceKm < 0.0)
        {
            throw new ArgumentException("Road edge distance must be finite and non-negative.", nameof(distanceKm));
        }

        EnsureVertex(sourceId, sourceLat, sourceLon);
        EnsureVertex(targetId, targetLat, targetLon);

        AddEdgeInternal(sourceId, targetId, distanceKm);
        if (bidirectional)
        {
            AddEdgeInternal(targetId, sourceId, distanceKm);
        }
    }

    private void EnsureVertex(long id, double? lat, double? lon)
    {
        if (lat.HasValue && lon.HasValue)
        {
            AddIntersection(id, lat.Value, lon.Value);
        }
        else if (!_adjacency.ContainsKey(id))
        {
            _adjacency[id] = [];
        }
    }

    private void AddEdgeInternal(long sourceId, long targetId, double distanceKm)
    {
        var edges = _adjacency[sourceId];
        for (var i = 0; i < edges.Count; i++)
        {
            if (edges[i].TargetId == targetId)
            {
                if (distanceKm < edges[i].DistanceKm)
                {
                    edges[i] = new RoadEdge(targetId, distanceKm);
                }
                return;
            }
        }
        edges.Add(new RoadEdge(targetId, distanceKm));
    }

    public bool HasVertex(long id) => _adjacency.ContainsKey(id);

    public bool TryGetCoordinate(long id, out GeoPoint point) => _coordinates.TryGetValue(id, out point);

    public IReadOnlyList<RoadEdge> GetNeighbors(long id) =>
        _adjacency.TryGetValue(id, out var edges) ? edges : Array.Empty<RoadEdge>();

    public IReadOnlyList<long>? DijkstraShortestPath(long startId, long targetId, out double totalDistanceKm)
    {
        totalDistanceKm = 0.0;
        if (!HasVertex(startId) || !HasVertex(targetId))
        {
            return null;
        }
        if (startId == targetId)
        {
            return [startId];
        }

        var pq = new PriorityQueue<long, double>();
        var bestDist = new Dictionary<long, double> { [startId] = 0.0 };
        var predecessor = new Dictionary<long, long>();

        pq.Enqueue(startId, 0.0);

        while (pq.TryDequeue(out var currentId, out var currentDist))
        {
            if (currentDist > bestDist.GetValueOrDefault(currentId, double.PositiveInfinity))
            {
                continue;
            }

            if (currentId == targetId)
            {
                totalDistanceKm = currentDist;
                return ReconstructPath(predecessor, startId, targetId);
            }

            foreach (var edge in GetNeighbors(currentId))
            {
                var nextDist = currentDist + edge.DistanceKm;
                if (nextDist < bestDist.GetValueOrDefault(edge.TargetId, double.PositiveInfinity))
                {
                    bestDist[edge.TargetId] = nextDist;
                    predecessor[edge.TargetId] = currentId;
                    pq.Enqueue(edge.TargetId, nextDist);
                }
            }
        }

        return null;
    }

    public IReadOnlyList<long>? AStarSearch(long startId, long targetId, out double totalDistanceKm)
    {
        totalDistanceKm = 0.0;
        if (!HasVertex(startId) || !HasVertex(targetId))
        {
            return null;
        }
        if (startId == targetId)
        {
            return [startId];
        }

        var hasTargetCoord = _coordinates.TryGetValue(targetId, out var targetCoord);

        double Heuristic(long nodeId)
        {
            if (!hasTargetCoord || !_coordinates.TryGetValue(nodeId, out var nodeCoord))
            {
                return 0.0;
            }
            return GeoMath.HaversineKm(nodeCoord.Latitude, nodeCoord.Longitude, targetCoord.Latitude, targetCoord.Longitude);
        }

        var pq = new PriorityQueue<long, double>();
        var gScore = new Dictionary<long, double> { [startId] = 0.0 };
        var fScore = new Dictionary<long, double> { [startId] = Heuristic(startId) };
        var predecessor = new Dictionary<long, long>();

        pq.Enqueue(startId, fScore[startId]);

        while (pq.TryDequeue(out var currentId, out var currentF))
        {
            if (currentF > fScore.GetValueOrDefault(currentId, double.PositiveInfinity) + 1e-12)
            {
                continue;
            }

            var currentG = gScore[currentId];
            if (currentId == targetId)
            {
                totalDistanceKm = currentG;
                return ReconstructPath(predecessor, startId, targetId);
            }

            foreach (var edge in GetNeighbors(currentId))
            {
                var tentativeG = currentG + edge.DistanceKm;
                if (tentativeG < gScore.GetValueOrDefault(edge.TargetId, double.PositiveInfinity))
                {
                    gScore[edge.TargetId] = tentativeG;
                    var f = tentativeG + Heuristic(edge.TargetId);
                    fScore[edge.TargetId] = f;
                    predecessor[edge.TargetId] = currentId;
                    pq.Enqueue(edge.TargetId, f);
                }
            }
        }

        return null;
    }

    public long? FindNearestVertex(double lat, double lon, out double snapDistanceKm)
    {
        GeoMath.ValidateCoordinate(lat, lon, nameof(lat));
        long? bestId = null;
        snapDistanceKm = double.PositiveInfinity;
        foreach (var (id, pt) in _coordinates)
        {
            var dist = GeoMath.HaversineKm(lat, lon, pt.Latitude, pt.Longitude);
            if (dist < snapDistanceKm)
            {
                snapDistanceKm = dist;
                bestId = id;
            }
        }
        return bestId;
    }

    public RouteCalculationResult CalculateRoute(
        double startLat,
        double startLon,
        double destLat,
        double destLon,
        string algorithm = "AStar")
    {
        GeoMath.ValidateCoordinate(startLat, startLon, nameof(startLat));
        GeoMath.ValidateCoordinate(destLat, destLon, nameof(destLon));

        var algoNorm = string.Equals(algorithm, "Dijkstra", StringComparison.OrdinalIgnoreCase)
            ? "Dijkstra"
            : "AStar";

        if (_adjacency.Count == 0 || _coordinates.Count == 0)
        {
            var straightKm = Math.Round(GeoMath.HaversineKm(startLat, startLon, destLat, destLon), 4);
            return new RouteCalculationResult(
                Success: true,
                Algorithm: algoNorm,
                DistanceKm: straightKm,
                NodePath: Array.Empty<long>(),
                Waypoints:
                [
                    new RouteWaypoint(null, startLat, startLon),
                    new RouteWaypoint(null, destLat, destLon)
                ],
                DistanceKind: "straight_line_haversine",
                IsRoadNetwork: false,
                Message: "No road-network graph loaded; returning straight-line Haversine distance estimate.");
        }

        var startVertex = FindNearestVertex(startLat, startLon, out var startSnapKm);
        var endVertex = FindNearestVertex(destLat, destLon, out var endSnapKm);

        if (!startVertex.HasValue || !endVertex.HasValue)
        {
            return new RouteCalculationResult(
                Success: false,
                Algorithm: algoNorm,
                DistanceKm: null,
                NodePath: Array.Empty<long>(),
                Waypoints: Array.Empty<RouteWaypoint>(),
                DistanceKind: "road_graph",
                IsRoadNetwork: true,
                Message: "Road graph vertices have no coordinates.");
        }

        IReadOnlyList<long>? nodePath;
        double graphDistKm;
        if (algoNorm == "Dijkstra")
        {
            nodePath = DijkstraShortestPath(startVertex.Value, endVertex.Value, out graphDistKm);
        }
        else
        {
            nodePath = AStarSearch(startVertex.Value, endVertex.Value, out graphDistKm);
        }

        if (nodePath is null)
        {
            return new RouteCalculationResult(
                Success: false,
                Algorithm: algoNorm,
                DistanceKm: null,
                NodePath: Array.Empty<long>(),
                Waypoints: Array.Empty<RouteWaypoint>(),
                DistanceKind: "road_graph",
                IsRoadNetwork: true,
                Message: $"Destination unreachable between vertex {startVertex.Value} and vertex {endVertex.Value}.");
        }

        var waypoints = new List<RouteWaypoint>(nodePath.Count);
        foreach (var id in nodePath)
        {
            if (_coordinates.TryGetValue(id, out var pt))
            {
                waypoints.Add(new RouteWaypoint(id, pt.Latitude, pt.Longitude));
            }
        }

        var totalKm = Math.Round(startSnapKm + graphDistKm + endSnapKm, 4);
        return new RouteCalculationResult(
            Success: true,
            Algorithm: algoNorm,
            DistanceKm: totalKm,
            NodePath: nodePath,
            Waypoints: waypoints,
            DistanceKind: "road_graph",
            IsRoadNetwork: true,
            Message: $"Computed shortest route via {algoNorm} over {nodePath.Count} graph nodes.");
    }

    public static RoadGraph FromInputs(
        IEnumerable<GraphNodeInput>? intersections,
        IEnumerable<GraphEdgeInput>? roads)
    {
        var graph = new RoadGraph();
        if (intersections is not null)
        {
            foreach (var node in intersections)
            {
                graph.AddIntersection(node.Id, node.Latitude, node.Longitude);
            }
        }
        if (roads is not null)
        {
            foreach (var road in roads)
            {
                graph.AddRoad(road.SourceId, road.TargetId, road.DistanceKm, bidirectional: road.Bidirectional);
            }
        }
        return graph;
    }

    private static IReadOnlyList<long> ReconstructPath(
        Dictionary<long, long> predecessor,
        long startId,
        long targetId)
    {
        var path = new List<long>();
        var current = targetId;
        path.Add(current);

        while (current != startId)
        {
            if (!predecessor.TryGetValue(current, out var prev))
            {
                return Array.Empty<long>();
            }
            current = prev;
            path.Add(current);
        }

        path.Reverse();
        return path;
    }
}
