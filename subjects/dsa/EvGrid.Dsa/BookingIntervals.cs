namespace EvGrid.Dsa;

public readonly record struct BookingInterval(DateTimeOffset Start, DateTimeOffset End);

public sealed class BookingIntervals
{
    private readonly BookingInterval[] intervals;
    private readonly DateTimeOffset[] latestEnds;

    public BookingIntervals(IEnumerable<BookingInterval> occupied)
    {
        intervals = occupied.OrderBy(interval => interval.Start).ToArray();
        latestEnds = new DateTimeOffset[intervals.Length];
        for (var index = 0; index < intervals.Length; index++)
        {
            var interval = intervals[index];
            Validate(interval);
            latestEnds[index] = index > 0 && latestEnds[index - 1] > interval.End
                ? latestEnds[index - 1]
                : interval.End;
        }
    }

    public bool IsAvailable(BookingInterval candidate)
    {
        Validate(candidate);
        var low = 0;
        var high = intervals.Length;
        while (low < high)
        {
            var middle = low + (high - low) / 2;
            if (intervals[middle].Start < candidate.End)
                low = middle + 1;
            else
                high = middle;
        }

        return low == 0 || latestEnds[low - 1] <= candidate.Start;
    }

    private static void Validate(BookingInterval interval)
    {
        if (interval.Start >= interval.End)
            throw new ArgumentException("A booking interval must end after it starts.", nameof(interval));
    }
}
