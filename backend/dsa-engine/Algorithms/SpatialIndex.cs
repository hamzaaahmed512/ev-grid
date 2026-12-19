namespace EvGrid.DsaEngine.Algorithms;

public sealed record SpatialPoint(long Id, double Latitude, double Longitude, long StationId = 0);

public sealed record SpatialHit(long Id, long StationId, double Latitude, double Longitude, double DistanceKm);

public sealed class GridIndex
{
    public double CellKm { get; }
    private readonly double _cellStepDeg;

    private readonly Dictionary<(int CellLat, int CellLon), List<SpatialPoint>> _cells = new();
    private readonly Dictionary<long, (int CellLat, int CellLon, SpatialPoint Point)> _byId = new();

    public GridIndex(double cellKm = 5.0)
    {
        if (!double.IsFinite(cellKm) || cellKm <= 0.0)
        {
            throw new ArgumentException("cellKm must be finite and positive.", nameof(cellKm));
        }
        CellKm = cellKm;
        _cellStepDeg = cellKm / GeoMath.KmPerLatDegree;
    }

    public int Count => _byId.Count;

    public (int CellLat, int CellLon) GetCell(double lat, double lon)
    {
        var cellLat = (int)Math.Floor(lat / _cellStepDeg);
        var cellLon = (int)Math.Floor(lon / _cellStepDeg);
        return (cellLat, cellLon);
    }

    public void AddOrUpdate(long id, double latitude, double longitude, long stationId = 0)
    {
        GeoMath.ValidateCoordinate(latitude, longitude, nameof(latitude));
        Remove(id);

        var point = new SpatialPoint(id, latitude, longitude, stationId);
        var cell = GetCell(latitude, longitude);
        _byId[id] = (cell.CellLat, cell.CellLon, point);

        if (!_cells.TryGetValue(cell, out var list))
        {
            list = [];
            _cells[cell] = list;
        }
        list.Add(point);
    }

    public bool Remove(long id)
    {
        if (!_byId.TryGetValue(id, out var existing))
        {
            return false;
        }

        _byId.Remove(id);
        var cell = (existing.CellLat, existing.CellLon);
        if (_cells.TryGetValue(cell, out var list))
        {
            for (var i = 0; i < list.Count; i++)
            {
                if (list[i].Id == id)
                {
                    list[i] = list[^1];
                    list.RemoveAt(list.Count - 1);
                    break;
                }
            }
            if (list.Count == 0)
            {
                _cells.Remove(cell);
            }
        }
        return true;
    }

    public void Clear()
    {
        _cells.Clear();
        _byId.Clear();
    }

    public List<SpatialHit> NearbySearch(double originLat, double originLon, double radiusKm)
    {
        GeoMath.ValidateCoordinate(originLat, originLon, nameof(originLat));
        if (!double.IsFinite(radiusKm) || radiusKm < 0.0)
        {
            throw new ArgumentException("radiusKm must be finite and non-negative.", nameof(radiusKm));
        }

        if (_byId.Count == 0)
        {
            return [];
        }

        // If radius covers the whole globe or is very large near poles, scan directly to stay fast & exact.
        var maxLatAbs = Math.Min(89.5, Math.Abs(originLat) + (radiusKm / 110.57));
        var minCos = Math.Max(0.01, Math.Cos(GeoMath.ToRadians(maxLatAbs)));

        var latSpan = (int)Math.Ceiling(radiusKm / (CellKm * 0.99)) + 1;
        var lonSpan = (int)Math.Ceiling(radiusKm / (CellKm * minCos * 0.99)) + 1;

        var totalWindowCells = (2L * latSpan + 1L) * (2L * lonSpan + 1L);
        var results = new List<SpatialHit>();

        if (totalWindowCells > Math.Max(64, _cells.Count * 2L))
        {
            foreach (var entry in _byId.Values)
            {
                var pt = entry.Point;
                var dist = GeoMath.HaversineKm(originLat, originLon, pt.Latitude, pt.Longitude);
                if (dist <= radiusKm)
                {
                    results.Add(new SpatialHit(pt.Id, pt.StationId, pt.Latitude, pt.Longitude, dist));
                }
            }
        }
        else
        {
            var (originCellLat, originCellLon) = GetCell(originLat, originLon);
            for (var dLat = -latSpan; dLat <= latSpan; dLat++)
            {
                for (var dLon = -lonSpan; dLon <= lonSpan; dLon++)
                {
                    if (!_cells.TryGetValue((originCellLat + dLat, originCellLon + dLon), out var bucket))
                    {
                        continue;
                    }
                    for (var i = 0; i < bucket.Count; i++)
                    {
                        var pt = bucket[i];
                        var dist = GeoMath.HaversineKm(originLat, originLon, pt.Latitude, pt.Longitude);
                        if (dist <= radiusKm)
                        {
                            results.Add(new SpatialHit(pt.Id, pt.StationId, pt.Latitude, pt.Longitude, dist));
                        }
                    }
                }
            }
        }

        results.Sort((a, b) =>
        {
            var cmp = a.DistanceKm.CompareTo(b.DistanceKm);
            return cmp != 0 ? cmp : a.Id.CompareTo(b.Id);
        });
        return results;
    }

    public List<SpatialPoint> GetAllPoints()
    {
        var list = new List<SpatialPoint>(_byId.Count);
        foreach (var entry in _byId.Values)
        {
            list.Add(entry.Point);
        }
        return list;
    }
}

public sealed class KDTree
{
    private sealed class Node
    {
        public SpatialPoint Point;
        public Node? Left;
        public Node? Right;

        public Node(SpatialPoint point) => Point = point;
    }

    private Node? _root;
    public int Count { get; private set; }

    public void Build(IEnumerable<SpatialPoint> points)
    {
        var array = points.ToArray();
        for (var i = 0; i < array.Length; i++)
        {
            GeoMath.ValidateCoordinate(array[i].Latitude, array[i].Longitude, nameof(points));
        }
        Count = array.Length;
        _root = BuildRecursive(array, 0, array.Length - 1, 0);
    }

    private static Node? BuildRecursive(SpatialPoint[] points, int left, int right, int depth)
    {
        if (left > right)
        {
            return null;
        }
        if (left == right)
        {
            return new Node(points[left]);
        }

        var axis = depth & 1;
        var length = right - left + 1;
        Array.Sort(points, left, length, axis == 0 ? LatComparer : LonComparer);

        var mid = left + (right - left) / 2;
        var node = new Node(points[mid])
        {
            Left = BuildRecursive(points, left, mid - 1, depth + 1),
            Right = BuildRecursive(points, mid + 1, right, depth + 1)
        };
        return node;
    }

    private static readonly IComparer<SpatialPoint> LatComparer =
        Comparer<SpatialPoint>.Create((a, b) =>
        {
            var cmp = a.Latitude.CompareTo(b.Latitude);
            return cmp != 0 ? cmp : a.Id.CompareTo(b.Id);
        });

    private static readonly IComparer<SpatialPoint> LonComparer =
        Comparer<SpatialPoint>.Create((a, b) =>
        {
            var cmp = a.Longitude.CompareTo(b.Longitude);
            return cmp != 0 ? cmp : a.Id.CompareTo(b.Id);
        });

    public SpatialHit? NearestNeighbor(double queryLat, double queryLon)
    {
        GeoMath.ValidateCoordinate(queryLat, queryLon, nameof(queryLat));
        if (_root is null)
        {
            return null;
        }

        SpatialPoint? bestPoint = null;
        var bestDist = double.PositiveInfinity;

        void Search(Node? node, int depth)
        {
            if (node is null)
            {
                return;
            }

            var pt = node.Point;
            var dist = GeoMath.HaversineKm(queryLat, queryLon, pt.Latitude, pt.Longitude);
            if (dist < bestDist || (dist == bestDist && bestPoint.HasValue && pt.Id < bestPoint.Value.Id))
            {
                bestDist = dist;
                bestPoint = pt;
            }

            var axis = depth & 1;
            var diff = axis == 0 ? queryLat - pt.Latitude : queryLon - pt.Longitude;

            var first = diff <= 0.0 ? node.Left : node.Right;
            var second = diff <= 0.0 ? node.Right : node.Left;

            Search(first, depth + 1);

            var planeDistKm = axis == 0
                ? GeoMath.MinDistanceToParallelKm(queryLat, pt.Latitude)
                : GeoMath.MinDistanceToMeridianKm(queryLat, queryLon, pt.Longitude);

            if (planeDistKm <= bestDist + 1e-9)
            {
                Search(second, depth + 1);
            }
        }

        Search(_root, 0);
        return bestPoint.HasValue
            ? new SpatialHit(bestPoint.Value.Id, bestPoint.Value.StationId, bestPoint.Value.Latitude, bestPoint.Value.Longitude, bestDist)
            : null;
    }

    public List<SpatialHit> RadiusSearch(double queryLat, double queryLon, double radiusKm)
    {
        GeoMath.ValidateCoordinate(queryLat, queryLon, nameof(queryLat));
        if (!double.IsFinite(radiusKm) || radiusKm < 0.0)
        {
            throw new ArgumentException("radiusKm must be finite and non-negative.", nameof(radiusKm));
        }

        var results = new List<SpatialHit>();
        if (_root is null)
        {
            return results;
        }

        void Search(Node? node, int depth)
        {
            if (node is null)
            {
                return;
            }

            var pt = node.Point;
            var dist = GeoMath.HaversineKm(queryLat, queryLon, pt.Latitude, pt.Longitude);
            if (dist <= radiusKm)
            {
                results.Add(new SpatialHit(pt.Id, pt.StationId, pt.Latitude, pt.Longitude, dist));
            }

            var axis = depth & 1;
            var diff = axis == 0 ? queryLat - pt.Latitude : queryLon - pt.Longitude;

            var first = diff <= 0.0 ? node.Left : node.Right;
            var second = diff <= 0.0 ? node.Right : node.Left;

            Search(first, depth + 1);

            var planeDistKm = axis == 0
                ? GeoMath.MinDistanceToParallelKm(queryLat, pt.Latitude)
                : GeoMath.MinDistanceToMeridianKm(queryLat, queryLon, pt.Longitude);

            if (planeDistKm <= radiusKm + 1e-9)
            {
                Search(second, depth + 1);
            }
        }

        Search(_root, 0);
        results.Sort((a, b) =>
        {
            var cmp = a.DistanceKm.CompareTo(b.DistanceKm);
            return cmp != 0 ? cmp : a.Id.CompareTo(b.Id);
        });
        return results;
    }

    public List<SpatialHit> KNearest(double queryLat, double queryLon, int k)
    {
        GeoMath.ValidateCoordinate(queryLat, queryLon, nameof(queryLat));
        ArgumentOutOfRangeException.ThrowIfNegative(k);
        if (k == 0 || _root is null)
        {
            return [];
        }

        var worstFirst = Comparer<(double Dist, long Id)>.Create((a, b) =>
        {
            var cmp = b.Dist.CompareTo(a.Dist);
            return cmp != 0 ? cmp : b.Id.CompareTo(a.Id);
        });
        var heap = new PriorityQueue<SpatialHit, (double Dist, long Id)>(worstFirst);

        void Search(Node? node, int depth)
        {
            if (node is null)
            {
                return;
            }

            var pt = node.Point;
            var dist = GeoMath.HaversineKm(queryLat, queryLon, pt.Latitude, pt.Longitude);
            var hit = new SpatialHit(pt.Id, pt.StationId, pt.Latitude, pt.Longitude, dist);
            var key = (dist, pt.Id);

            if (heap.Count < k)
            {
                heap.Enqueue(hit, key);
            }
            else if (heap.TryPeek(out _, out var worst) && (dist < worst.Dist || (dist == worst.Dist && pt.Id < worst.Id)))
            {
                heap.EnqueueDequeue(hit, key);
            }

            var axis = depth & 1;
            var diff = axis == 0 ? queryLat - pt.Latitude : queryLon - pt.Longitude;

            var first = diff <= 0.0 ? node.Left : node.Right;
            var second = diff <= 0.0 ? node.Right : node.Left;

            Search(first, depth + 1);

            var threshold = heap.Count < k ? double.PositiveInfinity : heap.TryPeek(out _, out var currentWorst) ? currentWorst.Dist : double.PositiveInfinity;
            var planeDistKm = axis == 0
                ? GeoMath.MinDistanceToParallelKm(queryLat, pt.Latitude)
                : GeoMath.MinDistanceToMeridianKm(queryLat, queryLon, pt.Longitude);

            if (planeDistKm <= threshold + 1e-9)
            {
                Search(second, depth + 1);
            }
        }

        Search(_root, 0);
        var result = new SpatialHit[heap.Count];
        for (var i = result.Length - 1; i >= 0; i--)
        {
            result[i] = heap.Dequeue();
        }
        return [.. result];
    }
}

public sealed class SpatialIndexService
{
    private readonly GridIndex _grid;
    private readonly KDTree _kdTree = new();
    private bool _kdDirty = false;

    public SpatialIndexService(double cellKm = 5.0)
    {
        _grid = new GridIndex(cellKm);
    }

    public int Count => _grid.Count;

    public void RefreshAll(IEnumerable<SpatialPoint> points)
    {
        _grid.Clear();
        var list = points.ToList();
        foreach (var pt in list)
        {
            _grid.AddOrUpdate(pt.Id, pt.Latitude, pt.Longitude, pt.StationId);
        }
        _kdTree.Build(list);
        _kdDirty = false;
    }

    public void Upsert(long id, double latitude, double longitude, long stationId = 0)
    {
        _grid.AddOrUpdate(id, latitude, longitude, stationId);
        _kdDirty = true;
    }

    public bool Remove(long id)
    {
        var removed = _grid.Remove(id);
        if (removed)
        {
            _kdDirty = true;
        }
        return removed;
    }

    public List<SpatialHit> NearbyGrid(double lat, double lon, double radiusKm) =>
        _grid.NearbySearch(lat, lon, radiusKm);

    public List<SpatialHit> NearbyKd(double lat, double lon, double radiusKm)
    {
        EnsureKdBuilt();
        return _kdTree.RadiusSearch(lat, lon, radiusKm);
    }

    public SpatialHit? NearestKd(double lat, double lon)
    {
        EnsureKdBuilt();
        return _kdTree.NearestNeighbor(lat, lon);
    }

    public List<SpatialHit> KNearestKd(double lat, double lon, int k)
    {
        EnsureKdBuilt();
        return _kdTree.KNearest(lat, lon, k);
    }

    public static List<SpatialHit> LinearSearch(IEnumerable<SpatialPoint> points, double lat, double lon, double radiusKm)
    {
        GeoMath.ValidateCoordinate(lat, lon, nameof(lat));
        var hits = new List<SpatialHit>();
        foreach (var pt in points)
        {
            var dist = GeoMath.HaversineKm(lat, lon, pt.Latitude, pt.Longitude);
            if (dist <= radiusKm)
            {
                hits.Add(new SpatialHit(pt.Id, pt.StationId, pt.Latitude, pt.Longitude, dist));
            }
        }
        hits.Sort((a, b) =>
        {
            var cmp = a.DistanceKm.CompareTo(b.DistanceKm);
            return cmp != 0 ? cmp : a.Id.CompareTo(b.Id);
        });
        return hits;
    }

    private void EnsureKdBuilt()
    {
        if (_kdDirty)
        {
            _kdTree.Build(_grid.GetAllPoints());
            _kdDirty = false;
        }
    }
}
