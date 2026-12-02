namespace EvGrid.Dsa;

public sealed record Station(long Id, string Name, string City, IReadOnlyList<string> Connectors);
public readonly record struct StationDistance(long StationId, double Kilometers);

public sealed class StationCatalog
{
    private readonly Station[] stations;
    private readonly Dictionary<string, HashSet<long>> connectorIndex = new(StringComparer.OrdinalIgnoreCase);

    public StationCatalog(IEnumerable<Station> stations)
    {
        this.stations = stations.Select(station => station with
        {
            Connectors = Array.AsReadOnly(station.Connectors.ToArray())
        }).ToArray();

        foreach (var station in this.stations)
        foreach (var connector in station.Connectors)
        {
            var key = ConnectorKey(connector);
            if (!connectorIndex.TryGetValue(key, out var ids))
                connectorIndex[key] = ids = new HashSet<long>();
            ids.Add(station.Id);
        }
    }

    public IEnumerable<Station> Search(string query) =>
        stations.Where(station => station.Name.Contains(query, StringComparison.OrdinalIgnoreCase)
            || station.City.Contains(query, StringComparison.OrdinalIgnoreCase));

    public long[] FindByConnector(string connector) =>
        connectorIndex.TryGetValue(ConnectorKey(connector), out var ids) ? ids.ToArray() : [];

    private static string ConnectorKey(string connector) =>
        string.Concat(connector.Where(character => !char.IsWhiteSpace(character) && character is not ('-' or '_')));

    public static StationDistance[] SortByDistance(IEnumerable<StationDistance> candidates) =>
        candidates.OrderBy(Rank).ToArray();

    public static StationDistance[] Nearest(IEnumerable<StationDistance> candidates, int count)
    {
        ArgumentOutOfRangeException.ThrowIfNegative(count);
        if (count == 0)
            return [];

        // Reverse the priority so the worst retained candidate is removed first.
        var worstFirst = Comparer<(double, long)>.Create((left, right) => right.CompareTo(left));
        var heap = new PriorityQueue<StationDistance, (double, long)>(worstFirst);
        foreach (var candidate in candidates)
        {
            var priority = Rank(candidate);
            if (heap.Count < count)
                heap.Enqueue(candidate, priority);
            else
                heap.EnqueueDequeue(candidate, priority);
        }

        var result = new StationDistance[heap.Count];
        for (var index = result.Length - 1; index >= 0; index--)
            result[index] = heap.Dequeue();
        return result;
    }

    private static (double, long) Rank(StationDistance candidate) =>
        (candidate.Kilometers, candidate.StationId);
}
