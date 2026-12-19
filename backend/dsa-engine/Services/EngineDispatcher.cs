using EvGrid.DsaEngine.Algorithms;
using EvGrid.DsaEngine.Benchmarks;
using EvGrid.DsaEngine.Models;

namespace EvGrid.DsaEngine.Services;

public sealed class EngineDispatcher
{
    private SpatialIndexService _spatialIndex = new(cellKm: 5.0);
    private readonly Dictionary<long, IntervalTree> _bookingTrees = new();
    private RoadGraph _roadGraph = new();

    public EngineResponse Handle(EngineRequest request)
    {
        var op = (request.Operation ?? string.Empty).Trim().ToLowerInvariant();
        try
        {
            return op switch
            {
                "health" or "ping" => HandleHealth(request),
                "load_road_graph" => HandleLoadRoadGraph(request),
                "calculate_route" => HandleCalculateRoute(request),
                "calculate_battery_range" => HandleCalculateBatteryRange(request),
                "filter_battery_range" => HandleFilterBatteryRange(request),
                "sync_spatial_index" => HandleSyncSpatialIndex(request),
                "upsert_spatial_point" => HandleUpsertSpatialPoint(request),
                "remove_spatial_point" => HandleRemoveSpatialPoint(request),
                "nearby_chargers" => HandleNearbyChargers(request),
                "nearest_chargers" => HandleNearestChargers(request),
                "sync_booking_intervals" => HandleSyncBookingIntervals(request),
                "is_interval_available" => HandleIsIntervalAvailable(request),
                "insert_booking_interval" => HandleInsertBookingInterval(request),
                "delete_booking_interval" => HandleDeleteBookingInterval(request),
                "top_k_stations" => HandleTopKStations(request),
                "run_benchmarks" => HandleRunBenchmarks(request),
                _ => ErrorResponse(request, $"Unknown operation '{request.Operation}'.")
            };
        }
        catch (Exception ex) when (ex is ArgumentException or ArgumentOutOfRangeException or InvalidOperationException)
        {
            return ErrorResponse(request, ex.Message);
        }
    }

    private EngineResponse HandleHealth(EngineRequest request) => new()
    {
        RequestId = request.RequestId,
        Success = true,
        Operation = request.Operation,
        Engine = "EvGrid.DsaEngine.NativeAOT",
        SpatialCount = _spatialIndex.Count,
        ConnectorTrees = _bookingTrees.Count,
        GraphVertices = _roadGraph.VertexCount,
        Message = "DSA engine healthy."
    };

    private EngineResponse HandleLoadRoadGraph(EngineRequest request)
    {
        var graph = BuildGraph(request.Graph);
        _roadGraph = graph;
        return new EngineResponse
        {
            RequestId = request.RequestId,
            Success = true,
            Operation = request.Operation,
            GraphVertices = _roadGraph.VertexCount,
            Message = $"Loaded road graph with {_roadGraph.VertexCount} intersections."
        };
    }

    private EngineResponse HandleCalculateRoute(EngineRequest request)
    {
        var graph = request.Graph is not null ? BuildGraph(request.Graph) : _roadGraph;
        var algo = string.Equals(request.Algorithm, "Dijkstra", StringComparison.OrdinalIgnoreCase)
            ? "Dijkstra"
            : "AStar";

        if (request.StartNodeId.HasValue && request.TargetNodeId.HasValue)
        {
            double distKm;
            var nodePath = algo == "Dijkstra"
                ? graph.DijkstraShortestPath(request.StartNodeId.Value, request.TargetNodeId.Value, out distKm)
                : graph.AStarSearch(request.StartNodeId.Value, request.TargetNodeId.Value, out distKm);

            if (nodePath is null)
            {
                return new EngineResponse
                {
                    RequestId = request.RequestId,
                    Success = false,
                    Operation = request.Operation,
                    Algorithm = algo,
                    Distance = null,
                    DistanceKind = "road_graph",
                    IsRoadNetwork = true,
                    Path = [],
                    Waypoints = [],
                    Error = "Destination unreachable.",
                    Message = $"No path found from node {request.StartNodeId.Value} to {request.TargetNodeId.Value}."
                };
            }

            var waypoints = new List<WaypointDto>(nodePath.Count);
            foreach (var nodeId in nodePath)
            {
                if (graph.TryGetCoordinate(nodeId, out var pt))
                {
                    waypoints.Add(new WaypointDto { NodeId = nodeId, Latitude = pt.Latitude, Longitude = pt.Longitude });
                }
            }

            return new EngineResponse
            {
                RequestId = request.RequestId,
                Success = true,
                Operation = request.Operation,
                Algorithm = algo,
                Distance = Math.Round(distKm, 4),
                DistanceKind = "road_graph",
                IsRoadNetwork = true,
                Path = [.. nodePath],
                Waypoints = waypoints,
                Message = $"Computed shortest path via {algo}."
            };
        }

        if (request.Start is not { Length: 2 } || request.Destination is not { Length: 2 })
        {
            return ErrorResponse(request, "calculate_route requires 'start': [lat, lon] and 'destination': [lat, lon], or 'start_node_id' and 'target_node_id'.");
        }

        var result = graph.CalculateRoute(
            request.Start[0],
            request.Start[1],
            request.Destination[0],
            request.Destination[1],
            algo);

        return new EngineResponse
        {
            RequestId = request.RequestId,
            Success = result.Success,
            Operation = request.Operation,
            Algorithm = result.Algorithm,
            Distance = result.DistanceKm,
            DistanceKind = result.DistanceKind,
            IsRoadNetwork = result.IsRoadNetwork,
            Path = [.. result.NodePath],
            Waypoints = result.Waypoints.Select(w => new WaypointDto
            {
                NodeId = w.NodeId,
                Latitude = w.Latitude,
                Longitude = w.Longitude
            }).ToList(),
            Error = result.Success ? null : result.Message,
            Message = result.Message
        };
    }

    private EngineResponse HandleCalculateBatteryRange(EngineRequest request)
    {
        if (!request.BatteryCapacityKwh.HasValue)
        {
            return ErrorResponse(request, "battery_capacity_kwh is required.");
        }

        var efficiency = request.EfficiencyKmPerKwh ?? BatteryReachability.DefaultEfficiencyKmPerKwh;
        var safety = request.SafetyFactor ?? BatteryReachability.DefaultSafetyFactor;
        var pct = request.BatteryPercentage ?? 100.0;

        var rangeKm = BatteryReachability.CalculateAvailableRangeKm(
            request.BatteryCapacityKwh.Value,
            efficiency,
            safety,
            pct);

        var currentKwh = request.BatteryCapacityKwh.Value * (pct / 100.0);
        var usableKwh = currentKwh * safety;
        var reserveKwh = currentKwh - usableKwh;

        return new EngineResponse
        {
            RequestId = request.RequestId,
            Success = true,
            Operation = request.Operation,
            AvailableRangeKm = Math.Round(rangeKm, 2),
            UsableCapacityKwh = Math.Round(usableKwh, 2),
            ReserveCapacityKwh = Math.Round(reserveKwh, 2),
            EfficiencyKmPerKwh = efficiency,
            SafetyFactor = safety,
            BatteryPercentage = pct
        };
    }

    private EngineResponse HandleFilterBatteryRange(EngineRequest request)
    {
        if (!request.BatteryCapacityKwh.HasValue)
        {
            return ErrorResponse(request, "battery_capacity_kwh is required.");
        }

        var efficiency = request.EfficiencyKmPerKwh ?? BatteryReachability.DefaultEfficiencyKmPerKwh;
        var safety = request.SafetyFactor ?? BatteryReachability.DefaultSafetyFactor;
        var pct = request.BatteryPercentage ?? 100.0;

        var candidates = (request.Chargers ?? []).Select(c => new ChargerReachabilityCandidate(
            Id: c.Id,
            StationId: c.StationId,
            Label: c.Label,
            StationName: c.StationName,
            Latitude: c.Latitude,
            Longitude: c.Longitude,
            PowerKw: c.PowerKw,
            RouteDistanceKm: c.RouteDistanceKm));

        var summary = BatteryReachability.FilterChargers(
            batteryCapacityKwh: request.BatteryCapacityKwh.Value,
            candidates: candidates,
            originLat: request.OriginLat,
            originLon: request.OriginLon,
            efficiencyKmPerKwh: efficiency,
            safetyFactor: safety,
            batteryPercentage: pct);

        return new EngineResponse
        {
            RequestId = request.RequestId,
            Success = true,
            Operation = request.Operation,
            AvailableRangeKm = summary.AvailableRangeKm,
            UsableCapacityKwh = summary.UsableCapacityKwh,
            ReserveCapacityKwh = summary.ReserveCapacityKwh,
            EfficiencyKmPerKwh = summary.EfficiencyKmPerKwh,
            SafetyFactor = summary.SafetyFactor,
            BatteryPercentage = summary.BatteryPercentage,
            WithinRange = summary.WithinRange.Select(ToDto).ToList(),
            OutsideRange = summary.OutsideRange.Select(ToDto).ToList()
        };
    }

    private EngineResponse HandleSyncSpatialIndex(EngineRequest request)
    {
        if (request.CellKm.HasValue)
        {
            _spatialIndex = new SpatialIndexService(request.CellKm.Value);
        }

        var points = (request.Points ?? [])
            .Select(p => new SpatialPoint(p.Id, p.Latitude, p.Longitude, p.StationId));
        _spatialIndex.RefreshAll(points);

        return new EngineResponse
        {
            RequestId = request.RequestId,
            Success = true,
            Operation = request.Operation,
            IndexedCount = _spatialIndex.Count
        };
    }

    private EngineResponse HandleUpsertSpatialPoint(EngineRequest request)
    {
        if (request.Point is null)
        {
            return ErrorResponse(request, "point is required.");
        }
        _spatialIndex.Upsert(request.Point.Id, request.Point.Latitude, request.Point.Longitude, request.Point.StationId);
        return new EngineResponse
        {
            RequestId = request.RequestId,
            Success = true,
            Operation = request.Operation,
            IndexedCount = _spatialIndex.Count
        };
    }

    private EngineResponse HandleRemoveSpatialPoint(EngineRequest request)
    {
        if (!request.PointId.HasValue)
        {
            return ErrorResponse(request, "point_id is required.");
        }
        var removed = _spatialIndex.Remove(request.PointId.Value);
        return new EngineResponse
        {
            RequestId = request.RequestId,
            Success = true,
            Operation = request.Operation,
            Deleted = removed,
            IndexedCount = _spatialIndex.Count
        };
    }

    private EngineResponse HandleNearbyChargers(EngineRequest request)
    {
        if (!request.OriginLat.HasValue || !request.OriginLon.HasValue)
        {
            return ErrorResponse(request, "origin_lat and origin_lon are required.");
        }
        var radiusKm = request.RadiusKm ?? 10.0;
        var strategy = (request.Strategy ?? "grid").Trim().ToLowerInvariant();

        List<SpatialHit> hits = strategy switch
        {
            "kd" or "kdtree" or "kd_tree" => _spatialIndex.NearbyKd(request.OriginLat.Value, request.OriginLon.Value, radiusKm),
            _ => _spatialIndex.NearbyGrid(request.OriginLat.Value, request.OriginLon.Value, radiusKm)
        };

        if (request.K.HasValue && request.K.Value >= 0 && hits.Count > request.K.Value)
        {
            hits = hits.Take(request.K.Value).ToList();
        }

        return new EngineResponse
        {
            RequestId = request.RequestId,
            Success = true,
            Operation = request.Operation,
            Strategy = strategy == "kd" || strategy == "kdtree" || strategy == "kd_tree" ? "kd_tree" : "grid",
            Hits = hits.Select(ToHitDto).ToList()
        };
    }

    private EngineResponse HandleNearestChargers(EngineRequest request)
    {
        if (!request.OriginLat.HasValue || !request.OriginLon.HasValue)
        {
            return ErrorResponse(request, "origin_lat and origin_lon are required.");
        }
        var k = request.K ?? 5;
        var hits = _spatialIndex.KNearestKd(request.OriginLat.Value, request.OriginLon.Value, k);
        return new EngineResponse
        {
            RequestId = request.RequestId,
            Success = true,
            Operation = request.Operation,
            Strategy = "kd_tree",
            Nearest = hits.Count > 0 ? ToHitDto(hits[0]) : null,
            Hits = hits.Select(ToHitDto).ToList()
        };
    }

    private EngineResponse HandleSyncBookingIntervals(EngineRequest request)
    {
        if (!request.ConnectorId.HasValue)
        {
            return ErrorResponse(request, "connector_id is required.");
        }

        var tree = new IntervalTree();
        foreach (var b in request.Bookings ?? [])
        {
            var slot = new BookingSlot(
                b.BookingId,
                b.ConnectorId != 0 ? b.ConnectorId : request.ConnectorId.Value,
                b.StationId,
                b.StartUnixMs,
                b.EndUnixMs);
            // Allow loading historical/existing records cleanly; rejectOverlap=false preserves DB state on sync.
            tree.Insert(slot, rejectOverlap: false);
        }

        _bookingTrees[request.ConnectorId.Value] = tree;
        return new EngineResponse
        {
            RequestId = request.RequestId,
            Success = true,
            Operation = request.Operation,
            IntervalCount = tree.Count
        };
    }

    private EngineResponse HandleIsIntervalAvailable(EngineRequest request)
    {
        if (!request.ConnectorId.HasValue || !request.StartUnixMs.HasValue || !request.EndUnixMs.HasValue)
        {
            return ErrorResponse(request, "connector_id, start_unix_ms, and end_unix_ms are required.");
        }

        if (!_bookingTrees.TryGetValue(request.ConnectorId.Value, out var tree))
        {
            return new EngineResponse
            {
                RequestId = request.RequestId,
                Success = true,
                Operation = request.Operation,
                Available = true,
                Overlaps = [],
                IntervalCount = 0
            };
        }

        var overlaps = tree.FindOverlaps(
            request.StartUnixMs.Value,
            request.EndUnixMs.Value,
            request.ExcludeBookingId);

        return new EngineResponse
        {
            RequestId = request.RequestId,
            Success = true,
            Operation = request.Operation,
            Available = overlaps.Count == 0,
            Overlaps = overlaps.Select(ToBookingDto).ToList(),
            IntervalCount = tree.Count
        };
    }

    private EngineResponse HandleInsertBookingInterval(EngineRequest request)
    {
        if (!request.ConnectorId.HasValue || !request.BookingId.HasValue ||
            !request.StartUnixMs.HasValue || !request.EndUnixMs.HasValue)
        {
            return ErrorResponse(request, "connector_id, booking_id, start_unix_ms, and end_unix_ms are required.");
        }

        if (!_bookingTrees.TryGetValue(request.ConnectorId.Value, out var tree))
        {
            tree = new IntervalTree();
            _bookingTrees[request.ConnectorId.Value] = tree;
        }

        var slot = new BookingSlot(
            request.BookingId.Value,
            request.ConnectorId.Value,
            request.StationId ?? 0,
            request.StartUnixMs.Value,
            request.EndUnixMs.Value);

        var inserted = tree.Insert(slot, rejectOverlap: true);
        return new EngineResponse
        {
            RequestId = request.RequestId,
            Success = true,
            Operation = request.Operation,
            Inserted = inserted,
            Available = inserted,
            IntervalCount = tree.Count
        };
    }

    private EngineResponse HandleDeleteBookingInterval(EngineRequest request)
    {
        if (!request.ConnectorId.HasValue || !request.BookingId.HasValue)
        {
            return ErrorResponse(request, "connector_id and booking_id are required.");
        }

        var deleted = _bookingTrees.TryGetValue(request.ConnectorId.Value, out var tree) &&
                      tree.Delete(request.BookingId.Value);

        return new EngineResponse
        {
            RequestId = request.RequestId,
            Success = true,
            Operation = request.Operation,
            Deleted = deleted,
            IntervalCount = tree?.Count ?? 0
        };
    }

    private EngineResponse HandleTopKStations(EngineRequest request)
    {
        var k = request.K ?? 10;
        var candidates = (request.Candidates ?? [])
            .Select(c => new ScoredCandidate(c.Id, c.Score, c.DistanceKm));

        var top = TopKSelector.SelectTopKHeap(candidates, k);
        return new EngineResponse
        {
            RequestId = request.RequestId,
            Success = true,
            Operation = request.Operation,
            Algorithm = "MinHeapTopK",
            TopK = top.Select(t => new ScoredCandidateDto
            {
                Id = t.Id,
                Score = t.Score,
                DistanceKm = t.DistanceKm
            }).ToList()
        };
    }

    private EngineResponse HandleRunBenchmarks(EngineRequest request)
    {
        var iterations = request.Iterations ?? 5;
        var seed = request.Seed ?? 42;
        var report = BenchmarkRunner.RunAll(iterations: iterations, seed: seed);
        return new EngineResponse
        {
            RequestId = request.RequestId,
            Success = true,
            Operation = request.Operation,
            Benchmarks = report
        };
    }

    private static RoadGraph BuildGraph(RoadGraphDto? dto)
    {
        if (dto is null)
        {
            return new RoadGraph();
        }
        return RoadGraph.FromInputs(
            dto.Intersections?.Select(i => new GraphNodeInput(i.Id, i.Latitude, i.Longitude)),
            dto.Roads?.Select(r => new GraphEdgeInput(r.SourceId, r.TargetId, r.DistanceKm, r.Bidirectional)));
    }

    private static ChargerReachabilityItemDto ToDto(ChargerReachabilityItem item) => new()
    {
        Id = item.Id,
        StationId = item.StationId,
        Label = item.Label,
        StationName = item.StationName,
        DistanceKm = item.DistanceKm,
        DistanceSource = item.DistanceSource,
        PowerKw = item.PowerKw,
        RemainingRangeKm = item.RemainingRangeKm,
        RemainingBatteryPct = item.RemainingBatteryPct,
        Reachable = item.Reachable
    };

    private static SpatialHitDto ToHitDto(SpatialHit hit) => new()
    {
        Id = hit.Id,
        StationId = hit.StationId,
        Latitude = hit.Latitude,
        Longitude = hit.Longitude,
        DistanceKm = Math.Round(hit.DistanceKm, 4)
    };

    private static BookingSlotDto ToBookingDto(BookingSlot slot) => new()
    {
        BookingId = slot.BookingId,
        ConnectorId = slot.ConnectorId,
        StationId = slot.StationId,
        StartUnixMs = slot.StartUnixMs,
        EndUnixMs = slot.EndUnixMs
    };

    private static EngineResponse ErrorResponse(EngineRequest request, string message) => new()
    {
        RequestId = request.RequestId,
        Success = false,
        Operation = request.Operation,
        Error = message
    };
}
