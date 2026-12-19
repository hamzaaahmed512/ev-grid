namespace EvGrid.DsaEngine.Algorithms;

public readonly record struct GeoPoint(double Latitude, double Longitude);

public static class GeoMath
{
    public const double EarthRadiusKm = 6371.0;
    public const double KmPerLatDegree = 111.32;

    public static bool IsValidCoordinate(double lat, double lon) =>
        double.IsFinite(lat) &&
        double.IsFinite(lon) &&
        lat >= -90.0 && lat <= 90.0 &&
        lon >= -180.0 && lon <= 180.0;

    public static void ValidateCoordinate(double lat, double lon, string paramName)
    {
        if (!IsValidCoordinate(lat, lon))
        {
            throw new ArgumentException(
                $"Invalid geographic coordinates ({lat}, {lon}). Expected lat in [-90, 90] and lon in [-180, 180].",
                paramName);
        }
    }

    public static double ToRadians(double degrees) => degrees * (Math.PI / 180.0);

    public static double HaversineKm(double lat1, double lon1, double lat2, double lon2)
    {
        var rLat1 = ToRadians(lat1);
        var rLon1 = ToRadians(lon1);
        var rLat2 = ToRadians(lat2);
        var rLon2 = ToRadians(lon2);

        var dLat = rLat2 - rLat1;
        var dLon = rLon2 - rLon1;

        var sinLat = Math.Sin(dLat * 0.5);
        var sinLon = Math.Sin(dLon * 0.5);
        var a = sinLat * sinLat + Math.Cos(rLat1) * Math.Cos(rLat2) * sinLon * sinLon;
        var clamped = Math.Min(1.0, Math.Max(0.0, a));
        return 2.0 * EarthRadiusKm * Math.Asin(Math.Sqrt(clamped));
    }

    /// <summary>
    /// Exact spherical lower-bound distance (in km) from (queryLat, queryLon) to the meridian splitLon.
    /// Returns 0 if |dlon| > 90 degrees so the caller does not prune across the antimeridian/hemisphere.
    /// </summary>
    public static double MinDistanceToMeridianKm(double queryLat, double queryLon, double splitLon)
    {
        var dLonDeg = Math.Abs(queryLon - splitLon);
        if (dLonDeg > 90.0)
        {
            return 0.0;
        }
        var latRad = ToRadians(queryLat);
        var dLonRad = ToRadians(dLonDeg);
        var sinCross = Math.Abs(Math.Cos(latRad) * Math.Sin(dLonRad));
        var clamped = Math.Min(1.0, Math.Max(0.0, sinCross));
        return EarthRadiusKm * Math.Asin(clamped);
    }

    /// <summary>
    /// Conservative lower-bound distance (in km) from queryLat to the parallel splitLat.
    /// </summary>
    public static double MinDistanceToParallelKm(double queryLat, double splitLat)
    {
        // Slightly under-approximate km per degree (110.57 km) so pruning is never optimistic.
        return Math.Abs(queryLat - splitLat) * 110.57;
    }
}
