"""Interval store for efficient booking overlap detection.

Uses a sorted list of intervals (sorted by start time) with binary search
for overlap queries. Supports insertion, deletion, and overlap querying.

Key design:
- Intervals per connector are kept sorted by start time.
- Overlap detection uses binary search (bisect) to find the relevant position.
- Adjacent bookings (one ends exactly when another begins) are NOT overlapping.
- Insertion and deletion maintain sorted order.
- O(n) insertion/deletion in worst case due to list shift, but O(log n) search.
- For typical EV booking workloads (per-connector bookings are modest count),
  this is perfectly efficient.
"""

from __future__ import annotations

from typing import List, Optional, Dict, Tuple
import bisect


class Interval:
    """Represents a booking interval with start and end.

    Uses float timestamps (seconds since epoch) for comparison.
    Adjacent intervals where end == start of another are NOT overlapping.
    """

    __slots__ = ("start", "end", "booking_id", "connector_id", "station_id")

    def __init__(
        self,
        start: float,
        end: float,
        booking_id: int,
        connector_id: int,
        station_id: int,
    ) -> None:
        if start >= end:
            raise ValueError("Interval start must be < end.")
        self.start = start
        self.end = end
        self.booking_id = booking_id
        self.connector_id = connector_id
        self.station_id = station_id

    def __lt__(self, other: "Interval") -> bool:
        """Compare by start time for binary search."""
        if not isinstance(other, Interval):
            return NotImplemented
        return self.start < other.start

    def __le__(self, other: "Interval") -> bool:
        """Compare by start time <= for bisect operations."""
        if not isinstance(other, Interval):
            return NotImplemented
        return self.start <= other.start

    def __gt__(self, other: "Interval") -> bool:
        """Compare by start time for binary search."""
        if not isinstance(other, Interval):
            return NotImplemented
        return self.start > other.start

    def __repr__(self) -> str:
        return f"Interval(start={self.start:.1f}, end={self.end:.1f}, booking={self.booking_id})"


class ConnectorIntervalStore:
    """Interval store for a single connector's bookings.

    Keeps bookings sorted by start time and supports efficient overlap queries.
    """

    def __init__(self) -> None:
        # Sorted list of Interval objects, ordered by start time.
        # Kept sorted via bisect.insort.
        self._intervals: List[Interval] = []
        # Mapping from booking_id -> Interval for quick lookup/deletion
        self._booking_to_interval: Dict[int, Interval] = {}

    def _find_insert_position(self, start: float) -> int:
        """Find the position where a new interval with the given start should be inserted.

        Uses bisect_left on the interval starts.
        """
        # Create a dummy interval for bisect
        dummy = Interval(start=start, end=start, booking_id=-1, connector_id=-1, station_id=-1)
        return bisect.bisect_left(self._intervals, dummy)

    def _find_overlap_position(self, start: float, end: float) -> Optional[int]:
        """Find if there's an overlapping interval.

        Returns the index of an overlapping interval, or None if no overlap.
        Uses binary search to find the position and checks neighboring intervals.

        Adjacent intervals (end == other.start or other.end == start) are NOT overlapping.
        """
        if not self._intervals:
            return None

        # Find the position where this interval would be inserted
        pos = bisect.bisect_left(self._intervals, Interval(start=start, end=end, booking_id=-1, connector_id=-1, station_id=-1))

        # Check the interval at position pos (if within bounds)
        # This interval starts at or after our start
        if pos < len(self._intervals):
            iv = self._intervals[pos]
            # Overlap check: iv.start < end AND start < iv.end
            # Adjacent: iv.end == start OR iv.start == end -> NOT overlap
            if iv.start < end and start < iv.end:
                # Not adjacent (the adjacent check below)
                if iv.end != start and iv.start != end:
                    return pos  # Genuine overlap

        # Check the interval before position pos (if any)
        # This interval starts at or before our start
        if pos > 0:
            iv = self._intervals[pos - 1]
            # Overlap check: iv.start < end AND start < iv.end
            # Adjacent: iv.end == start OR iv.start == end -> NOT overlap
            if iv.start < end and start < iv.end:
                if iv.end != start and iv.start != end:
                    return pos - 1  # Genuine overlap

        return None

    def insert(self, interval: Interval) -> bool:
        """Insert an interval.

        Returns True if inserted successfully.
        Returns False if the interval overlaps with an existing interval
        (and is not adjacent to it).

        Adjacent intervals (interval.end == existing.start OR existing.end == interval.start)
        are allowed and will be inserted alongside the existing interval.
        """
        # Check if already exists (same booking_id)
        if interval.booking_id in self._booking_to_interval:
            # Already exists — no-op, consider successful
            return True

        # Check for overlaps before inserting
        overlap_idx = self._find_overlap_position(interval.start, interval.end)

        if overlap_idx is not None:
            # There is a genuine overlap (not adjacent)
            return False

        # No overlap — insert while maintaining sorted order
        bisect.insort(self._intervals, interval)
        self._booking_to_interval[interval.booking_id] = interval
        return True

    def delete(self, booking_id: int) -> bool:
        """Remove an interval by booking_id.

        Returns True if found and removed, False if not found.
        """
        if booking_id not in self._booking_to_interval:
            return False

        interval_to_remove = self._booking_to_interval[booking_id]
        del self._booking_to_interval[booking_id]

        # Remove from the sorted list
        try:
            self._intervals.remove(interval_to_remove)
        except ValueError:
            pass  # Already removed

        return True

    def search_overlap(self, start: float, end: float) -> List[Interval]:
        """Return all intervals that overlap with [start, end).

        Two intervals overlap if they share any point.
        Adjacent intervals (one ends exactly when another begins) are NOT considered overlapping.

        Returns a list of overlapping Interval objects.
        """
        result: List[Interval] = []

        for iv in self._intervals:
            # Check overlap: iv.start < end AND start < iv.end
            # Adjacent check: iv.end == start OR iv.start == end -> NOT overlap
            if iv.start < end and start < iv.end:
                if iv.end != start and iv.start != end:
                    result.append(iv)

        return result

    def search_all(self) -> List[Interval]:
        """Return all intervals stored."""
        return list(self._intervals)

    def __contains__(self, booking_id: int) -> bool:
        return booking_id in self._booking_to_interval

    def __len__(self) -> int:
        return len(self._booking_to_interval)


# ---------------------------------------------------------------------------
# Per-connector interval store manager (global, like the previous module-level trees)
# ---------------------------------------------------------------------------

_connector_stores: Dict[int, ConnectorIntervalStore] = {}


def get_connector_store(connector_id: int) -> ConnectorIntervalStore:
    """Get or create the interval store for a given connector."""
    if connector_id not in _connector_stores:
        _connector_stores[connector_id] = ConnectorIntervalStore()
    return _connector_stores[connector_id]


def refresh_connector_store(connector_id: int, db, connector_id_param: int) -> None:
    """Refresh the interval store for a connector from the current DB state.

    Clears and repopulates from all CONFIRMED bookings for this connector.
    """
    from sqlalchemy.orm import Session
    from app.models.booking import Booking

    store = ConnectorIntervalStore()
    bookings = (
        db.query(Booking)
        .filter(
            Booking.connector_id == connector_id_param,
            Booking.status == "CONFIRMED",
        )
        .all()
    )
    for b in bookings:
        start_ts = b.start_time.timestamp()
        end_ts = b.end_time.timestamp()
        iv = Interval(
            start=start_ts,
            end=end_ts,
            booking_id=b.id,
            connector_id=b.connector_id,
            station_id=b.station_id,
        )
        store.insert(iv)
    _connector_stores[connector_id] = store