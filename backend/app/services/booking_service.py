"""Enhanced Booking Service with Interval Tree and Concurrent Protection.

Provides:
- Interval-tree-based booking overlap detection (in-memory fast path).
- Database-backed overlap detection with proper transaction locking.
- Support for adjacent bookings (one ends exactly when another begins).
- Atomic conflict detection + booking creation (prevents double-booking under concurrency).
- Preserves existing HTTP 409 Conflict behavior and booking API contracts.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
from typing import Optional, Dict, Any, List

from sqlalchemy.orm import Session
from sqlalchemy import (
    func,
    and_,
    or_,
)
from sqlalchemy.exc import IntegrityError

from app.models.booking import Booking
from app.models.connector import Connector
from app.models.station import Station
from app.models.user import User
from app.schemas.booking import BookingCreate

from app.models.interval_tree import Interval, ConnectorIntervalStore


# ---------------------------------------------------------------------------
# Global interval trees per connector (in-memory fast overlap detection).
# Keyed by connector_id. Trees are populated on-demand from the database.
# ---------------------------------------------------------------------------
_connector_trees: Dict[int, IntervalTree] = {}
_connector_trees_lock = ...  # Will use DB-level locking; in-memory trees refreshed cautiously


def _ensure_connector_tree(db: Session, connector_id: int) -> IntervalTree:
    """Ensure an interval tree exists for the given connector, populated from DB bookings."""
    if connector_id in _connector_trees:
        return _connector_trees[connector_id]

    # Populate from database: fetch all CONFIRMED bookings for this connector
    from sqlalchemy.orm import joinedload
    bookings = (
        db.query(Booking)
        .filter(
            Booking.connector_id == connector_id,
            Booking.status == "CONFIRMED",
        )
        .all()
    )

    tree = IntervalTree(low=0.0, high=1e12)
    for b in bookings:
        # Store start/epoch timestamps as floats (seconds since epoch for simplicity)
        start_ts = b.start_time.timestamp()
        end_ts = b.end_time.timestamp()
        iv = Interval(
            start=start_ts,
            end=end_ts,
            booking_id=b.id,
            connector_id=b.connector_id,
            station_id=b.station_id,
        )
        tree.insert(iv)

    _connector_trees[connector_id] = tree
    return tree


def _refresh_connector_tree(db: Session, connector_id: int) -> None:
    """Refresh the interval tree for a connector from the current DB state."""
    if connector_id in _connector_trees:
        del _connector_trees[connector_id]
    _ensure_connector_tree(db, connector_id)


# ---------------------------------------------------------------------------
# Overlap detection
# ---------------------------------------------------------------------------

def is_interval_available(
    db: Session,
    connector_id: int,
    start_time: datetime,
    end_time: datetime,
    exclude_booking_id: Optional[int] = None,
) -> bool:
    """Check if a time slot is available for the given connector.

    Uses both in-memory interval tree (fast path) and database-level check
    (authoritative). Adjacent bookings where end == start of another are allowed.

    Returns True if the slot is available (no overlapping confirmed bookings).
    """
    end = end_time
    start = start_time

    # Quick in-memory check using interval tree
    tree = _ensure_connector_tree(db, connector_id)
    iv = Interval(
        start=start.timestamp(),
        end=end.timestamp(),
        booking_id=-1,  # placeholder
        connector_id=connector_id,
        station_id=-1,
    )
    overlapping = tree.search_overlap(iv)

    # If in-memory tree found conflicts, do an authoritative DB check
    if overlapping:
        # DB-level check (the source of truth)
        clash = db.query(Booking).filter(
            Booking.connector_id == connector_id,
            Booking.status == "CONFIRMED",
            Booking.start_time < end,
            Booking.end_time > start,
        ).first()

        # But allow adjacent: if clash.end == start or clash.start == end, it's adjacent, not overlapping
        if clash:
            if clash.end == start or clash.start == end:
                # Adjacent — allow
                # Remove from in-memory tree cache so it gets refreshed next time
                _refresh_connector_tree(db, connector_id)
                return True
            # Genuine overlap
            return False

        # In-memory tree may have had a stale entry; refresh and return True
        _refresh_connector_tree(db, connector_id)
        return True

    # No conflict in tree; do quick DB check for completeness (covers race conditions)
    # Only check if start/end are within range of existing bookings
    db_clash = db.query(Booking).filter(
        Booking.connector_id == connector_id,
        Booking.status == "CONFIRMED",
        Booking.start_time < end,
        Booking.end_time > start,
    ).first()

    if db_clash:
        if db_clash.end == start or db_clash.start == end:
            # Adjacent — allow, refresh cache
            _refresh_connector_tree(db, connector_id)
            return True
        _refresh_connector_tree(db, connector_id)
        return False

    # No conflict found
    _refresh_connector_tree(db, connector_id)
    return True


# ---------------------------------------------------------------------------
# Atomic booking creation with concurrent protection
# ---------------------------------------------------------------------------

def create_booking_atomic(
    db: Session,
    *,
    user_id: int,
    vehicle_id: int,
    connector_id: int,
    station_id: int,
    start_time: datetime,
    end_time: datetime,
    status: str = "CONFIRMED",
) -> Optional[Booking]:
    """Atomically create a booking with concurrent protection.

    Uses database SELECT FOR UPDATE locking on the connector row to prevent
    double-booking across concurrent workers/processes.

    Workflow:
    1. Lock the connector row with FOR UPDATE (within a transaction).
    2. Refresh the interval tree from the current DB state.
    3. Check overlap (including adjacent-booking rule).
    4. If no overlap, create the booking.
    5. Commit — if any step fails, rollback and raise HTTP 409.

    Returns the created Booking object, or None if a conflict was detected.
    Raises HTTP 409 Conflict on booking failure.
    """
    from fastapi import HTTPException, status

    # Ensure start/end are UTC-aware
    start = start.astimezone(timezone.utc) if start.tzinfo is None else start.astimezone(timezone.utc)
    end = end.astimezone(timezone.utc) if end.tzinfo is None else end.astimezone(timezone.utc)

    if end <= start:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="end_time must be after start_time",
        )

    try:
        # Begin transaction with connector locking
        db.begin_nested()  # savepoint for nested transaction handling

        # Lock the connector row to prevent concurrent bookings (single-connector guard)
        connector = (
            db.query(Connector)
            .filter(Connector.id == connector_id)
            .with_for_update()  # PostgreSQL-style row-level lock
            .first()
        )

        if not connector:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Connector not found",
            )

        # Refresh interval tree under lock for accurate overlap detection
        tree = _refresh_connector_tree(db, connector_id)

        # Check overlap using both tree and DB
        if not is_interval_available(
            db, connector_id, start, end, exclude_booking_id=None
        ):
            db.rollback()
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Connector is already booked for this time slot",
            )

        # Create the booking within the same transaction
        booking = Booking(
            user_id=user_id,
            vehicle_id=vehicle_id,
            station_id=connector.station_id,
            connector_id=connector.id,
            start_time=start,
            end_time=end,
            status=status,
        )

        db.add(booking)
        db.commit()
        db.refresh(booking)

        # Refresh the interval tree now that the booking is committed
        _refresh_connector_tree(db, connector_id)

        return booking

    except HTTPException:
        db.rollback()
        raise
    except Exception as e:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail=f"Could not complete booking: {str(e)}",
        )


# ---------------------------------------------------------------------------
# Booking update / deletion with interval tree maintenance
# ---------------------------------------------------------------------------

def cancel_booking_atomic(
    db: Session,
    booking_id: int,
    user_id: int,
) -> Optional[Booking]:
    """Atomically cancel a booking with proper interval tree maintenance.

    Returns the cancelled booking, or None if not found/unauthorized.
    """
    from fastapi import HTTPException, status

    # Fetch the booking with user ownership check
    booking = (
        db.query(Booking)
        .filter(Booking.id == booking_id, Booking.user_id == user_id)
        .first()
    )

    if not booking:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Booking not found",
        )

    if booking.status == "CANCELLED":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Booking is already cancelled",
        )

    if booking.status == "COMPLETED":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Cannot cancel a completed booking",
        )

    try:
        # Delete within transaction; refresh tree after commit
        db.delete(booking)
        db.commit()

        # Refresh interval trees that may be affected
        # Refresh trees for the station's connectors
        from app.models.station import Station
        station = db.query(Station).filter(Station.id == booking.station_id).first()
        if station:
            for conn in station.connectors or []:
                _refresh_connector_tree(db, conn.id)

        return booking

    except Exception as e:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"Could not cancel booking: {str(e)}",
        )