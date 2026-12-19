namespace EvGrid.DsaEngine.Algorithms;

public readonly record struct BookingSlot(
    long BookingId,
    long ConnectorId,
    long StationId,
    long StartUnixMs,
    long EndUnixMs)
{
    public void Validate()
    {
        if (StartUnixMs >= EndUnixMs)
        {
            throw new ArgumentException("Booking interval must satisfy start < end (half-open [start, end)).");
        }
    }

    public bool Overlaps(long startUnixMs, long endUnixMs) =>
        StartUnixMs < endUnixMs && startUnixMs < EndUnixMs;
}

/// <summary>
/// Balanced AVL Augmented Interval Tree for half-open [start, end) booking slots.
/// Adjacent intervals (existing.End == candidate.Start or candidate.End == existing.Start)
/// do NOT overlap and are allowed.
/// </summary>
public sealed class IntervalTree
{
    private sealed class Node
    {
        public BookingSlot Slot;
        public long MaxEnd;
        public int Height;
        public Node? Left;
        public Node? Right;

        public Node(BookingSlot slot)
        {
            Slot = slot;
            MaxEnd = slot.EndUnixMs;
            Height = 1;
        }
    }

    private Node? _root;
    private readonly Dictionary<long, BookingSlot> _byBookingId = new();

    public int Count => _byBookingId.Count;

    public bool Contains(long bookingId) => _byBookingId.ContainsKey(bookingId);

    public bool IsAvailable(long startUnixMs, long endUnixMs, long? excludeBookingId = null)
    {
        if (startUnixMs >= endUnixMs)
        {
            throw new ArgumentException("Candidate interval must satisfy start < end.");
        }
        return !HasOverlap(_root, startUnixMs, endUnixMs, excludeBookingId);
    }

    public List<BookingSlot> FindOverlaps(long startUnixMs, long endUnixMs, long? excludeBookingId = null)
    {
        if (startUnixMs >= endUnixMs)
        {
            throw new ArgumentException("Query interval must satisfy start < end.");
        }
        var results = new List<BookingSlot>();
        CollectOverlaps(_root, startUnixMs, endUnixMs, excludeBookingId, results);
        return results;
    }

    public bool Insert(BookingSlot slot, bool rejectOverlap = true)
    {
        slot.Validate();
        if (_byBookingId.ContainsKey(slot.BookingId))
        {
            return true;
        }
        if (rejectOverlap && HasOverlap(_root, slot.StartUnixMs, slot.EndUnixMs, null))
        {
            return false;
        }

        _root = InsertNode(_root, slot);
        _byBookingId[slot.BookingId] = slot;
        return true;
    }

    public bool Delete(long bookingId)
    {
        if (!_byBookingId.TryGetValue(bookingId, out var slot))
        {
            return false;
        }
        _byBookingId.Remove(bookingId);
        _root = DeleteNode(_root, slot.StartUnixMs, slot.BookingId);
        return true;
    }

    public void Clear()
    {
        _root = null;
        _byBookingId.Clear();
    }

    public List<BookingSlot> GetAll()
    {
        var list = new List<BookingSlot>(_byBookingId.Count);
        InOrder(_root, list);
        return list;
    }

    private static void InOrder(Node? node, List<BookingSlot> output)
    {
        if (node is null) return;
        InOrder(node.Left, output);
        output.Add(node.Slot);
        InOrder(node.Right, output);
    }

    private static bool HasOverlap(Node? node, long startMs, long endMs, long? excludeId)
    {
        if (node is null)
        {
            return false;
        }

        // Half-open [start, end): if subtree maxEnd <= startMs, no interval in this subtree can overlap.
        if (node.MaxEnd <= startMs)
        {
            return false;
        }

        if (node.Left is not null && node.Left.MaxEnd > startMs)
        {
            if (HasOverlap(node.Left, startMs, endMs, excludeId))
            {
                return true;
            }
        }

        if (node.Slot.Overlaps(startMs, endMs) && (!excludeId.HasValue || node.Slot.BookingId != excludeId.Value))
        {
            return true;
        }

        // Because BST is ordered by StartUnixMs, right subtree starts >= node.Slot.StartUnixMs.
        // If node.Slot.StartUnixMs >= endMs, right subtree cannot overlap [startMs, endMs).
        if (node.Slot.StartUnixMs < endMs && node.Right is not null)
        {
            return HasOverlap(node.Right, startMs, endMs, excludeId);
        }

        return false;
    }

    private static void CollectOverlaps(Node? node, long startMs, long endMs, long? excludeId, List<BookingSlot> output)
    {
        if (node is null || node.MaxEnd <= startMs)
        {
            return;
        }

        if (node.Left is not null && node.Left.MaxEnd > startMs)
        {
            CollectOverlaps(node.Left, startMs, endMs, excludeId, output);
        }

        if (node.Slot.Overlaps(startMs, endMs) && (!excludeId.HasValue || node.Slot.BookingId != excludeId.Value))
        {
            output.Add(node.Slot);
        }

        if (node.Slot.StartUnixMs < endMs && node.Right is not null)
        {
            CollectOverlaps(node.Right, startMs, endMs, excludeId, output);
        }
    }

    private static int CompareKey(long startA, long idA, long startB, long idB)
    {
        var cmp = startA.CompareTo(startB);
        return cmp != 0 ? cmp : idA.CompareTo(idB);
    }

    private static int Height(Node? node) => node?.Height ?? 0;

    private static void UpdateMetadata(Node node)
    {
        node.Height = 1 + Math.Max(Height(node.Left), Height(node.Right));
        var maxEnd = node.Slot.EndUnixMs;
        if (node.Left is not null && node.Left.MaxEnd > maxEnd) maxEnd = node.Left.MaxEnd;
        if (node.Right is not null && node.Right.MaxEnd > maxEnd) maxEnd = node.Right.MaxEnd;
        node.MaxEnd = maxEnd;
    }

    private static int BalanceFactor(Node node) => Height(node.Left) - Height(node.Right);

    private static Node RotateRight(Node y)
    {
        var x = y.Left!;
        var t2 = x.Right;

        x.Right = y;
        y.Left = t2;

        UpdateMetadata(y);
        UpdateMetadata(x);
        return x;
    }

    private static Node RotateLeft(Node x)
    {
        var y = x.Right!;
        var t2 = y.Left;

        y.Left = x;
        x.Right = t2;

        UpdateMetadata(x);
        UpdateMetadata(y);
        return y;
    }

    private static Node Rebalance(Node node)
    {
        UpdateMetadata(node);
        var balance = BalanceFactor(node);

        if (balance > 1)
        {
            if (BalanceFactor(node.Left!) < 0)
            {
                node.Left = RotateLeft(node.Left!);
            }
            return RotateRight(node);
        }

        if (balance < -1)
        {
            if (BalanceFactor(node.Right!) > 0)
            {
                node.Right = RotateRight(node.Right!);
            }
            return RotateLeft(node);
        }

        return node;
    }

    private static Node InsertNode(Node? node, BookingSlot slot)
    {
        if (node is null)
        {
            return new Node(slot);
        }

        var cmp = CompareKey(slot.StartUnixMs, slot.BookingId, node.Slot.StartUnixMs, node.Slot.BookingId);
        if (cmp < 0)
        {
            node.Left = InsertNode(node.Left, slot);
        }
        else if (cmp > 0)
        {
            node.Right = InsertNode(node.Right, slot);
        }
        else
        {
            node.Slot = slot;
            UpdateMetadata(node);
            return node;
        }

        return Rebalance(node);
    }

    private static Node? DeleteNode(Node? node, long startMs, long bookingId)
    {
        if (node is null)
        {
            return null;
        }

        var cmp = CompareKey(startMs, bookingId, node.Slot.StartUnixMs, node.Slot.BookingId);
        if (cmp < 0)
        {
            node.Left = DeleteNode(node.Left, startMs, bookingId);
        }
        else if (cmp > 0)
        {
            node.Right = DeleteNode(node.Right, startMs, bookingId);
        }
        else
        {
            if (node.Left is null) return node.Right;
            if (node.Right is null) return node.Left;

            var successor = node.Right;
            while (successor.Left is not null)
            {
                successor = successor.Left;
            }
            node.Slot = successor.Slot;
            node.Right = DeleteNode(node.Right, successor.Slot.StartUnixMs, successor.Slot.BookingId);
        }

        return Rebalance(node);
    }
}

/// <summary>
/// Sorted-array booking index with prefix latest-end caching and binary search
/// (migrated from subjects/dsa/EvGrid.Dsa/BookingIntervals.cs for direct comparison).
/// </summary>
public sealed class SortedBookingIntervals
{
    private readonly BookingSlot[] _intervals;
    private readonly long[] _latestEnds;

    public SortedBookingIntervals(IEnumerable<BookingSlot> occupied)
    {
        _intervals = occupied.OrderBy(i => i.StartUnixMs).ThenBy(i => i.BookingId).ToArray();
        _latestEnds = new long[_intervals.Length];
        for (var i = 0; i < _intervals.Length; i++)
        {
            _intervals[i].Validate();
            _latestEnds[i] = i > 0 && _latestEnds[i - 1] > _intervals[i].EndUnixMs
                ? _latestEnds[i - 1]
                : _intervals[i].EndUnixMs;
        }
    }

    public bool IsAvailable(long startUnixMs, long endUnixMs)
    {
        if (startUnixMs >= endUnixMs)
        {
            throw new ArgumentException("Candidate interval must satisfy start < end.");
        }

        var low = 0;
        var high = _intervals.Length;
        while (low < high)
        {
            var mid = low + (high - low) / 2;
            if (_intervals[mid].StartUnixMs < endUnixMs)
            {
                low = mid + 1;
            }
            else
            {
                high = mid;
            }
        }

        return low == 0 || _latestEnds[low - 1] <= startUnixMs;
    }
}
