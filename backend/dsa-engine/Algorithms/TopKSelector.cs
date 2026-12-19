namespace EvGrid.DsaEngine.Algorithms;

public readonly record struct ScoredCandidate(
    long Id,
    double Score,
    double DistanceKm
);

public static class TopKSelector
{
    /// <summary>
    /// Selects the top-k candidates ordered by Score DESC, DistanceKm ASC, Id ASC
    /// using a bounded min-heap in O(n log k) time and O(k) space.
    /// </summary>
    public static ScoredCandidate[] SelectTopKHeap(IEnumerable<ScoredCandidate> candidates, int k)
    {
        ArgumentOutOfRangeException.ThrowIfNegative(k);
        if (k == 0)
        {
            return [];
        }

        // PriorityQueue dequeues the smallest priority first.
        // We want the WORST retained item to have the smallest priority so it gets evicted first.
        // Best order: higher Score, lower DistanceKm, lower Id.
        // Therefore, worse item has: lower Score, higher DistanceKm, higher Id.
        var worstFirstComparer = Comparer<(double Score, double DistanceKm, long Id)>.Create((a, b) =>
        {
            var scoreCmp = a.Score.CompareTo(b.Score);
            if (scoreCmp != 0) return scoreCmp;
            var distCmp = b.DistanceKm.CompareTo(a.DistanceKm);
            if (distCmp != 0) return distCmp;
            return b.Id.CompareTo(a.Id);
        });

        var heap = new PriorityQueue<ScoredCandidate, (double Score, double DistanceKm, long Id)>(worstFirstComparer);

        foreach (var candidate in candidates)
        {
            var priority = (candidate.Score, candidate.DistanceKm, candidate.Id);
            if (heap.Count < k)
            {
                heap.Enqueue(candidate, priority);
            }
            else if (heap.TryPeek(out _, out var worst) && worstFirstComparer.Compare(priority, worst) > 0)
            {
                heap.EnqueueDequeue(candidate, priority);
            }
        }

        var result = new ScoredCandidate[heap.Count];
        for (var i = result.Length - 1; i >= 0; i--)
        {
            result[i] = heap.Dequeue();
        }
        return result;
    }

    public static ScoredCandidate[] SelectTopKFullSort(IEnumerable<ScoredCandidate> candidates, int k)
    {
        ArgumentOutOfRangeException.ThrowIfNegative(k);
        if (k == 0)
        {
            return [];
        }

        return candidates
            .OrderByDescending(c => c.Score)
            .ThenBy(c => c.DistanceKm)
            .ThenBy(c => c.Id)
            .Take(k)
            .ToArray();
    }
}
