using System.Text.Json.Serialization;

namespace EvGrid.DsaEngine.Models;

// ---------------------------------------------------------------------------
// Input DTOs
// ---------------------------------------------------------------------------

public sealed class SpatialPointDto
{
    [JsonPropertyName("id")]
    public long Id { get; set; }

    [JsonPropertyName("station_id")]
    public long StationId { get; set; }

    [JsonPropertyName("latitude")]
    public double Latitude { get; set; }

    [JsonPropertyName("longitude")]
    public double Longitude { get; set; }
}

public sealed class GraphIntersectionDto
{
    [JsonPropertyName("id")]
    public long Id { get; set; }

    [JsonPropertyName("latitude")]
    public double Latitude { get; set; }

    [JsonPropertyName("longitude")]
    public double Longitude { get; set; }
}

public sealed class GraphRoadDto
{
    [JsonPropertyName("source_id")]
    public long SourceId { get; set; }

    [JsonPropertyName("target_id")]
    public long TargetId { get; set; }

    [JsonPropertyName("distance_km")]
    public double DistanceKm { get; set; }

    [JsonPropertyName("bidirectional")]
    public bool Bidirectional { get; set; }
}

public sealed class RoadGraphDto
{
    [JsonPropertyName("intersections")]
    public List<GraphIntersectionDto>? Intersections { get; set; }

    [JsonPropertyName("roads")]
    public List<GraphRoadDto>? Roads { get; set; }
}

public sealed class ChargerCandidateDto
{
    [JsonPropertyName("id")]
    public long Id { get; set; }

    [JsonPropertyName("station_id")]
    public long StationId { get; set; }

    [JsonPropertyName("label")]
    public string Label { get; set; } = string.Empty;

    [JsonPropertyName("station_name")]
    public string StationName { get; set; } = string.Empty;

    [JsonPropertyName("latitude")]
    public double Latitude { get; set; }

    [JsonPropertyName("longitude")]
    public double Longitude { get; set; }

    [JsonPropertyName("power_kw")]
    public double? PowerKw { get; set; }

    [JsonPropertyName("route_distance_km")]
    public double? RouteDistanceKm { get; set; }
}

public sealed class BookingSlotDto
{
    [JsonPropertyName("booking_id")]
    public long BookingId { get; set; }

    [JsonPropertyName("connector_id")]
    public long ConnectorId { get; set; }

    [JsonPropertyName("station_id")]
    public long StationId { get; set; }

    [JsonPropertyName("start_unix_ms")]
    public long StartUnixMs { get; set; }

    [JsonPropertyName("end_unix_ms")]
    public long EndUnixMs { get; set; }
}

public sealed class ScoredCandidateDto
{
    [JsonPropertyName("id")]
    public long Id { get; set; }

    [JsonPropertyName("score")]
    public double Score { get; set; }

    [JsonPropertyName("distance_km")]
    public double DistanceKm { get; set; }
}

public sealed class EngineRequest
{
    [JsonPropertyName("request_id")]
    public string? RequestId { get; set; }

    [JsonPropertyName("operation")]
    public string Operation { get; set; } = string.Empty;

    // Routing
    [JsonPropertyName("start")]
    public double[]? Start { get; set; }

    [JsonPropertyName("destination")]
    public double[]? Destination { get; set; }

    [JsonPropertyName("algorithm")]
    public string? Algorithm { get; set; }

    [JsonPropertyName("start_node_id")]
    public long? StartNodeId { get; set; }

    [JsonPropertyName("target_node_id")]
    public long? TargetNodeId { get; set; }

    [JsonPropertyName("graph")]
    public RoadGraphDto? Graph { get; set; }

    // Battery reachability
    [JsonPropertyName("battery_capacity_kwh")]
    public double? BatteryCapacityKwh { get; set; }

    [JsonPropertyName("efficiency_km_per_kwh")]
    public double? EfficiencyKmPerKwh { get; set; }

    [JsonPropertyName("safety_factor")]
    public double? SafetyFactor { get; set; }

    [JsonPropertyName("battery_percentage")]
    public double? BatteryPercentage { get; set; }

    [JsonPropertyName("origin_lat")]
    public double? OriginLat { get; set; }

    [JsonPropertyName("origin_lon")]
    public double? OriginLon { get; set; }

    [JsonPropertyName("chargers")]
    public List<ChargerCandidateDto>? Chargers { get; set; }

    // Spatial index
    [JsonPropertyName("cell_km")]
    public double? CellKm { get; set; }

    [JsonPropertyName("radius_km")]
    public double? RadiusKm { get; set; }

    [JsonPropertyName("k")]
    public int? K { get; set; }

    [JsonPropertyName("strategy")]
    public string? Strategy { get; set; }

    [JsonPropertyName("points")]
    public List<SpatialPointDto>? Points { get; set; }

    [JsonPropertyName("point")]
    public SpatialPointDto? Point { get; set; }

    [JsonPropertyName("point_id")]
    public long? PointId { get; set; }

    // Booking interval tree
    [JsonPropertyName("connector_id")]
    public long? ConnectorId { get; set; }

    [JsonPropertyName("station_id")]
    public long? StationId { get; set; }

    [JsonPropertyName("booking_id")]
    public long? BookingId { get; set; }

    [JsonPropertyName("start_unix_ms")]
    public long? StartUnixMs { get; set; }

    [JsonPropertyName("end_unix_ms")]
    public long? EndUnixMs { get; set; }

    [JsonPropertyName("exclude_booking_id")]
    public long? ExcludeBookingId { get; set; }

    [JsonPropertyName("bookings")]
    public List<BookingSlotDto>? Bookings { get; set; }

    // Top-K ranking
    [JsonPropertyName("candidates")]
    public List<ScoredCandidateDto>? Candidates { get; set; }

    // Benchmarks
    [JsonPropertyName("iterations")]
    public int? Iterations { get; set; }

    [JsonPropertyName("seed")]
    public int? Seed { get; set; }
}

// ---------------------------------------------------------------------------
// Output DTOs
// ---------------------------------------------------------------------------

public sealed class WaypointDto
{
    [JsonPropertyName("node_id")]
    public long? NodeId { get; set; }

    [JsonPropertyName("latitude")]
    public double Latitude { get; set; }

    [JsonPropertyName("longitude")]
    public double Longitude { get; set; }
}

public sealed class SpatialHitDto
{
    [JsonPropertyName("id")]
    public long Id { get; set; }

    [JsonPropertyName("station_id")]
    public long StationId { get; set; }

    [JsonPropertyName("latitude")]
    public double Latitude { get; set; }

    [JsonPropertyName("longitude")]
    public double Longitude { get; set; }

    [JsonPropertyName("distance_km")]
    public double DistanceKm { get; set; }
}

public sealed class ChargerReachabilityItemDto
{
    [JsonPropertyName("id")]
    public long Id { get; set; }

    [JsonPropertyName("station_id")]
    public long StationId { get; set; }

    [JsonPropertyName("label")]
    public string Label { get; set; } = string.Empty;

    [JsonPropertyName("station_name")]
    public string StationName { get; set; } = string.Empty;

    [JsonPropertyName("distance_km")]
    public double DistanceKm { get; set; }

    [JsonPropertyName("distance_source")]
    public string DistanceSource { get; set; } = string.Empty;

    [JsonPropertyName("power_kw")]
    public double? PowerKw { get; set; }

    [JsonPropertyName("remaining_range_km")]
    public double RemainingRangeKm { get; set; }

    [JsonPropertyName("remaining_battery_pct")]
    public double RemainingBatteryPct { get; set; }

    [JsonPropertyName("reachable")]
    public bool Reachable { get; set; }
}

public sealed class BenchmarkTimingDto
{
    [JsonPropertyName("n")]
    public int N { get; set; }

    [JsonPropertyName("algorithm")]
    public string Algorithm { get; set; } = string.Empty;

    [JsonPropertyName("iterations")]
    public int Iterations { get; set; }

    [JsonPropertyName("mean_ms")]
    public double MeanMs { get; set; }

    [JsonPropertyName("min_ms")]
    public double MinMs { get; set; }

    [JsonPropertyName("p50_ms")]
    public double P50Ms { get; set; }

    [JsonPropertyName("p95_ms")]
    public double P95Ms { get; set; }

    [JsonPropertyName("p99_ms")]
    public double P99Ms { get; set; }

    [JsonPropertyName("result_count")]
    public int ResultCount { get; set; }
}

public sealed class BenchmarkReportDto
{
    [JsonPropertyName("seed")]
    public int Seed { get; set; }

    [JsonPropertyName("iterations")]
    public int Iterations { get; set; }

    [JsonPropertyName("spatial")]
    public List<BenchmarkTimingDto> Spatial { get; set; } = [];

    [JsonPropertyName("top_k")]
    public List<BenchmarkTimingDto> TopK { get; set; } = [];

    [JsonPropertyName("booking")]
    public List<BenchmarkTimingDto> Booking { get; set; } = [];

    [JsonPropertyName("routing")]
    public List<BenchmarkTimingDto> Routing { get; set; } = [];
}

public sealed class EngineResponse
{
    [JsonPropertyName("request_id")]
    public string? RequestId { get; set; }

    [JsonPropertyName("success")]
    public bool Success { get; set; }

    [JsonPropertyName("operation")]
    public string Operation { get; set; } = string.Empty;

    [JsonPropertyName("error")]
    public string? Error { get; set; }

    [JsonPropertyName("message")]
    public string? Message { get; set; }

    // Health
    [JsonPropertyName("engine")]
    public string? Engine { get; set; }

    [JsonPropertyName("spatial_count")]
    public int? SpatialCount { get; set; }

    [JsonPropertyName("connector_trees")]
    public int? ConnectorTrees { get; set; }

    [JsonPropertyName("graph_vertices")]
    public int? GraphVertices { get; set; }

    // Routing
    [JsonPropertyName("algorithm")]
    public string? Algorithm { get; set; }

    [JsonPropertyName("distance")]
    public double? Distance { get; set; }

    [JsonPropertyName("distance_kind")]
    public string? DistanceKind { get; set; }

    [JsonPropertyName("is_road_network")]
    public bool? IsRoadNetwork { get; set; }

    [JsonPropertyName("path")]
    public List<long>? Path { get; set; }

    [JsonPropertyName("waypoints")]
    public List<WaypointDto>? Waypoints { get; set; }

    // Battery reachability
    [JsonPropertyName("available_range_km")]
    public double? AvailableRangeKm { get; set; }

    [JsonPropertyName("usable_capacity_kwh")]
    public double? UsableCapacityKwh { get; set; }

    [JsonPropertyName("reserve_capacity_kwh")]
    public double? ReserveCapacityKwh { get; set; }

    [JsonPropertyName("efficiency_km_per_kwh")]
    public double? EfficiencyKmPerKwh { get; set; }

    [JsonPropertyName("safety_factor")]
    public double? SafetyFactor { get; set; }

    [JsonPropertyName("battery_percentage")]
    public double? BatteryPercentage { get; set; }

    [JsonPropertyName("within_range")]
    public List<ChargerReachabilityItemDto>? WithinRange { get; set; }

    [JsonPropertyName("outside_range")]
    public List<ChargerReachabilityItemDto>? OutsideRange { get; set; }

    // Spatial
    [JsonPropertyName("strategy")]
    public string? Strategy { get; set; }

    [JsonPropertyName("hits")]
    public List<SpatialHitDto>? Hits { get; set; }

    [JsonPropertyName("nearest")]
    public SpatialHitDto? Nearest { get; set; }

    [JsonPropertyName("indexed_count")]
    public int? IndexedCount { get; set; }

    // Intervals
    [JsonPropertyName("available")]
    public bool? Available { get; set; }

    [JsonPropertyName("inserted")]
    public bool? Inserted { get; set; }

    [JsonPropertyName("deleted")]
    public bool? Deleted { get; set; }

    [JsonPropertyName("overlaps")]
    public List<BookingSlotDto>? Overlaps { get; set; }

    [JsonPropertyName("interval_count")]
    public int? IntervalCount { get; set; }

    // Top-K
    [JsonPropertyName("top_k")]
    public List<ScoredCandidateDto>? TopK { get; set; }

    // Benchmarks
    [JsonPropertyName("benchmarks")]
    public BenchmarkReportDto? Benchmarks { get; set; }
}

[JsonSourceGenerationOptions(
    PropertyNamingPolicy = JsonKnownNamingPolicy.SnakeCaseLower,
    DefaultIgnoreCondition = JsonIgnoreCondition.WhenWritingNull,
    WriteIndented = false)]
[JsonSerializable(typeof(EngineRequest))]
[JsonSerializable(typeof(EngineResponse))]
[JsonSerializable(typeof(BenchmarkReportDto))]
public partial class EngineJsonContext : JsonSerializerContext
{
}
