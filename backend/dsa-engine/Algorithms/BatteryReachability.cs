namespace EvGrid.DsaEngine.Algorithms;

public sealed record ChargerReachabilityCandidate(
    long Id,
    long StationId,
    string Label,
    string StationName,
    double Latitude,
    double Longitude,
    double? PowerKw,
    double? RouteDistanceKm = null
);

public sealed record ChargerReachabilityItem(
    long Id,
    long StationId,
    string Label,
    string StationName,
    double DistanceKm,
    string DistanceSource,
    double? PowerKw,
    double RemainingRangeKm,
    double RemainingBatteryPct,
    bool Reachable
);

public sealed record BatteryReachabilitySummary(
    double AvailableRangeKm,
    double UsableCapacityKwh,
    double ReserveCapacityKwh,
    double EfficiencyKmPerKwh,
    double SafetyFactor,
    double BatteryPercentage,
    IReadOnlyList<ChargerReachabilityItem> WithinRange,
    IReadOnlyList<ChargerReachabilityItem> OutsideRange
);

public static class BatteryReachability
{
    public const double DefaultEfficiencyKmPerKwh = 5.5;
    public const double DefaultSafetyFactor = 0.8;

    public static double CalculateAvailableRangeKm(
        double batteryCapacityKwh,
        double efficiencyKmPerKwh = DefaultEfficiencyKmPerKwh,
        double safetyFactor = DefaultSafetyFactor,
        double batteryPercentage = 100.0)
    {
        if (!double.IsFinite(batteryCapacityKwh) || batteryCapacityKwh < 0.0)
        {
            throw new ArgumentException("battery_capacity_kwh must be finite and non-negative.", nameof(batteryCapacityKwh));
        }
        if (!double.IsFinite(efficiencyKmPerKwh) || efficiencyKmPerKwh <= 0.0)
        {
            throw new ArgumentException("efficiency_km_per_kwh must be finite and positive.", nameof(efficiencyKmPerKwh));
        }
        if (!double.IsFinite(safetyFactor) || safetyFactor <= 0.0 || safetyFactor > 1.0)
        {
            throw new ArgumentException("safety_factor must be in (0.0, 1.0].", nameof(safetyFactor));
        }
        if (!double.IsFinite(batteryPercentage) || batteryPercentage < 0.0 || batteryPercentage > 100.0)
        {
            throw new ArgumentException("battery_percentage must be in [0.0, 100.0].", nameof(batteryPercentage));
        }

        if (batteryCapacityKwh == 0.0 || batteryPercentage == 0.0)
        {
            return 0.0;
        }

        var currentCapacityKwh = batteryCapacityKwh * (batteryPercentage / 100.0);
        return currentCapacityKwh * efficiencyKmPerKwh * safetyFactor;
    }

    public static BatteryReachabilitySummary FilterChargers(
        double batteryCapacityKwh,
        IEnumerable<ChargerReachabilityCandidate> candidates,
        double? originLat = null,
        double? originLon = null,
        double efficiencyKmPerKwh = DefaultEfficiencyKmPerKwh,
        double safetyFactor = DefaultSafetyFactor,
        double batteryPercentage = 100.0)
    {
        var availableRangeKm = CalculateAvailableRangeKm(
            batteryCapacityKwh,
            efficiencyKmPerKwh,
            safetyFactor,
            batteryPercentage);

        var currentKwh = batteryCapacityKwh * (batteryPercentage / 100.0);
        var usableKwh = currentKwh * safetyFactor;
        var reserveKwh = currentKwh - usableKwh;

        var hasOrigin = originLat.HasValue && originLon.HasValue;
        if (hasOrigin)
        {
            GeoMath.ValidateCoordinate(originLat!.Value, originLon!.Value, nameof(originLat));
        }

        var within = new List<ChargerReachabilityItem>();
        var outside = new List<ChargerReachabilityItem>();

        foreach (var candidate in candidates)
        {
            if (!GeoMath.IsValidCoordinate(candidate.Latitude, candidate.Longitude))
            {
                continue;
            }

            double distKm;
            string distanceSource;

            if (candidate.RouteDistanceKm.HasValue &&
                double.IsFinite(candidate.RouteDistanceKm.Value) &&
                candidate.RouteDistanceKm.Value >= 0.0)
            {
                distKm = candidate.RouteDistanceKm.Value;
                distanceSource = "route";
            }
            else if (hasOrigin)
            {
                distKm = GeoMath.HaversineKm(originLat!.Value, originLon!.Value, candidate.Latitude, candidate.Longitude);
                distanceSource = "straight_line";
            }
            else
            {
                continue;
            }

            var reachable = availableRangeKm > 0.0 && distKm <= availableRangeKm;
            var consumedKwh = distKm / efficiencyKmPerKwh;
            var remainingTotalKwh = Math.Max(0.0, currentKwh - consumedKwh);
            var remainingBatteryPct = batteryCapacityKwh > 0.0
                ? Math.Round((remainingTotalKwh / batteryCapacityKwh) * 100.0, 2)
                : 0.0;
            var remainingRangeKm = Math.Round(Math.Max(0.0, availableRangeKm - distKm), 2);

            var item = new ChargerReachabilityItem(
                Id: candidate.Id,
                StationId: candidate.StationId,
                Label: candidate.Label,
                StationName: candidate.StationName,
                DistanceKm: Math.Round(distKm, 3),
                DistanceSource: distanceSource,
                PowerKw: candidate.PowerKw,
                RemainingRangeKm: remainingRangeKm,
                RemainingBatteryPct: remainingBatteryPct,
                Reachable: reachable);

            if (reachable)
            {
                within.Add(item);
            }
            else
            {
                outside.Add(item);
            }
        }

        within.Sort((a, b) => a.DistanceKm.CompareTo(b.DistanceKm));
        outside.Sort((a, b) => a.DistanceKm.CompareTo(b.DistanceKm));

        return new BatteryReachabilitySummary(
            AvailableRangeKm: Math.Round(availableRangeKm, 2),
            UsableCapacityKwh: Math.Round(usableKwh, 2),
            ReserveCapacityKwh: Math.Round(reserveKwh, 2),
            EfficiencyKmPerKwh: efficiencyKmPerKwh,
            SafetyFactor: safetyFactor,
            BatteryPercentage: batteryPercentage,
            WithinRange: within,
            OutsideRange: outside);
    }
}
