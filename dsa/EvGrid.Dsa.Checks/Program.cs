using EvGrid.Dsa;

var catalog = new StationCatalog([
    new Station(1, "Canal Charge", "Lahore", ["Type 2", "Type_2"]),
    new Station(2, "Harbor Charge", "Karachi", ["CCS2"]),
    new Station(3, "Airport Charge", "Lahore", [])
]);
Check(catalog.Search("LAHORE").Select(station => station.Id).SequenceEqual([1L, 3L]), "City search");
Check(catalog.Search("canal").Single().Id == 1, "Name search");
Check(catalog.FindByConnector("type-2").SequenceEqual([1L]), "Normalized connector lookup");
Check(catalog.FindByConnector("NACS").Length == 0, "Missing connector");

var random = new Random(42);
var candidates = Enumerable.Range(1, 10_000)
    .Select(id => new StationDistance(id, random.Next(1, 300))).ToArray();
var reference = candidates.OrderBy(candidate => candidate.Kilometers)
    .ThenBy(candidate => candidate.StationId).ToArray();
Check(StationCatalog.SortByDistance(candidates).SequenceEqual(reference), "Distance sort");
foreach (var count in new[] { 0, 1, 20, candidates.Length + 1 })
    Check(StationCatalog.Nearest(candidates, count).SequenceEqual(reference.Take(count)), $"Top {count}");

var epoch = DateTimeOffset.UnixEpoch;
BookingInterval Slot(int start, int end) => new(epoch.AddHours(start), epoch.AddHours(end));
BookingInterval[] occupied = [Slot(2, 3), Slot(1, 5), Slot(7, 9)];
var bookings = new BookingIntervals(occupied);
for (var start = 0; start < 10; start++)
for (var end = start + 1; end <= 10; end++)
{
    var candidate = Slot(start, end);
    var expected = !occupied.Any(slot => slot.Start < candidate.End && slot.End > candidate.Start);
    Check(bookings.IsAvailable(candidate) == expected, $"Availability for {start}–{end}");
}
Check(new BookingIntervals([]).IsAvailable(Slot(0, 1)), "Empty calendar");
Console.WriteLine("All DSA checks passed.");

static void Check(bool passed, string description)
{
    if (!passed)
        throw new InvalidOperationException(description);
}
