"""Concurrent-safe Booking Service integrating C# AVL IntervalTree + PostgreSQL locks.

Architecture & Concurrency Contract:
- PostgreSQL is ALWAYS the final authoritative source of truth for booking availability.
- Per-connector transactions lock the `Connector` row (`SELECT ... FOR UPDATE` on PostgreSQL)
  before querying active overlapping bookings and inserting/updating a booking, preventing
  phantom races on empty intervals across concurrent requests and multiple FastAPI workers.
- PostgreSQL exclusion/trigger violations (`23P01` / `IntegrityError`) are caught and mapped
  cleanly to HTTP 409 Conflict with transaction rollback.
- The internal C# IntervalTree maintains O(log b) half-open `[start, end)` indexes per
  connector, allowing adjacent bookings (end == next.start) and recovering automatically from
  PostgreSQL after worker/process restarts.
"""

from __future__ import annotations

from datetime import datetime, timedelta, timezone
import logging
import threading
from typing import Dict, List, Optional, Tuple

from fastapi import HTTPException
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.dsa_bridge.csharp_engine import get_dsa_engine
from app.dsa_bridge.engine_protocol import to_unix_ms
from app.models.booking import Booking
from app.models.connector import Connector

logger = logging.getLogger("app.services.booking_service")

BLOCKING_BOOKING_STATUSES = ("CONFIRMED", "REQUESTED", "ACTIVE", "IN_PROGRESS")

_hydrated_lock = threading.Lock()
_hydrated_connectors: set[Tuple[Optional[int], int]] = set()
_local_connector_locks_guard = threading.Lock()
_local_connector_locks: Dict[int, threading.Lock] = {}


def _get_local_connector_lock(connector_id: int) -> threading.Lock:
    """In-process lock used alongside DB row locks (essential for SQLite in-memory tests)."""
    with _local_connector_locks_guard:
        lock = _local_connector_locks.get(connector_id)
        if lock is None:
            lock = threading.Lock()
            _local_connector_locks[connector_id] = lock
        return lock


def _utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def reset_booking_index_cache() -> None:
    """Clear per-bind hydration tracking (primarily for isolated test runs)."""
    with _hydrated_lock:
        _hydrated_connectors.clear()


def sync_connector_intervals(db: Session, connector_id: int) -> int:
    """Hydrate or refresh the C# AVL IntervalTree for `connector_id` from DB."""
    bookings = (
        db.query(Booking)
        .filter(
            Booking.connector_id == connector_id,
            Booking.status.in_(BLOCKING_BOOKING_STATUSES),
        )
        .all()
    )
    slots = [
        {
            "booking_id": int(b.id),
            "connector_id": int(b.connector_id),
            "station_id": int(b.station_id),
            "start_unix_ms": to_unix_ms(b.start_time),
            "end_unix_ms": to_unix_ms(b.end_time),
        }
        for b in bookings
        if b.start_time is not None and b.end_time is not None and b.start_time < b.end_time
    ]
    res = get_dsa_engine().execute(
        "sync_booking_intervals",
        {"connector_id": int(connector_id), "bookings": slots},
    )
    bind = db.get_bind()
    bind_key = (id(bind) if bind is not None else None, int(connector_id))
    with _hydrated_lock:
        _hydrated_connectors.add(bind_key)
    return int(res.get("interval_count", len(slots)))


def _ensure_connector_hydrated(db: Session, connector_id: int) -> None:
    bind = db.get_bind()
    bind_key = (id(bind) if bind is not None else None, int(connector_id))
    with _hydrated_lock:
        hydrated = bind_key in _hydrated_connectors and bind is not None
    if not hydrated:
        sync_connector_intervals(db, connector_id)


def _db_has_overlap(
    db: Session,
    connector_id: int,
    start: datetime,
    end: datetime,
    exclude_booking_id: Optional[int] = None,
) -> bool:
    """Authoritative database overlap check using half-open [start, end) semantics.

    Strict `<` / `>` ensures adjacent slots (existing.end == new.start or
    new.end == existing.start) do NOT conflict.
    """
    query = db.query(Booking).filter(
        Booking.connector_id == connector_id,
        Booking.status.in_(BLOCKING_BOOKING_STATUSES),
        Booking.start_time < end,
        Booking.end_time > start,
    )
    if exclude_booking_id is not None:
        query = query.filter(Booking.id != exclude_booking_id)
    return query.first() is not None


def is_interval_available(
    db: Session,
    connector_id: int,
    start_time: datetime,
    end_time: datetime,
    exclude_booking_id: Optional[int] = None,
    *,
    force_db_sync: bool = False,
) -> bool:
    """Check half-open [start_time, end_time) availability via C# IntervalTree + DB verification."""
    start = _utc(start_time)
    end = _utc(end_time)
    if end <= start:
        raise ValueError("end_time must be after start_time")

    if force_db_sync:
        sync_connector_intervals(db, connector_id)
    else:
        _ensure_connector_hydrated(db, connector_id)

    payload: Dict[str, object] = {
        "connector_id": int(connector_id),
        "start_unix_ms": to_unix_ms(start),
        "end_unix_ms": to_unix_ms(end),
    }
    if exclude_booking_id is not None:
        payload["exclude_booking_id"] = int(exclude_booking_id)

    res = get_dsa_engine().execute("is_interval_available", payload)
    tree_available = bool(res.get("available", True))

    # Multi-worker reconciliation: verify against DB if needed; if another worker wrote
    # to PostgreSQL since our last sync, reconcile this worker's C# IntervalTree.
    db_conflict = _db_has_overlap(db, connector_id, start, end, exclude_booking_id=exclude_booking_id)
    if tree_available == db_conflict:
        sync_connector_intervals(db, connector_id)
        return not db_conflict

    return tree_available


def create_booking_atomic(
    db: Session,
    *,
    user_id: int,
    vehicle_id: int,
    connector_id: int,
    station_id: int,
    start_time: datetime,
    end_time: datetime,
    status_value: str = "CONFIRMED",
    status: Optional[str] = None,
) -> Booking:
    """Atomically reserve a half-open [start_time, end_time) slot with row-level locking."""
    final_status = status if status is not None else status_value
    start = _utc(start_time)
    end = _utc(end_time)

    if end <= start:
        raise HTTPException(status_code=400, detail="end_time must be after start_time")

    local_lock = _get_local_connector_lock(int(connector_id))
    with local_lock:
        try:
            dialect = db.bind.dialect.name if db.bind is not None else ""
            connector_query = db.query(Connector).filter(Connector.id == connector_id)
            if dialect == "postgresql":
                # Row-level exclusive lock on the parent connector serializes concurrent
                # booking attempts even when the target booking time range is empty.
                connector_query = connector_query.with_for_update()

            connector = connector_query.first()
            if not connector:
                raise HTTPException(status_code=404, detail="Connector not found")

            # Sync this worker's C# IntervalTree under lock so it reflects committed DB state,
            # then verify availability via both C# IntervalTree and authoritative SQL check.
            sync_connector_intervals(db, connector.id)
            available_in_tree = bool(
                get_dsa_engine().execute(
                    "is_interval_available",
                    {
                        "connector_id": int(connector.id),
                        "start_unix_ms": to_unix_ms(start),
                        "end_unix_ms": to_unix_ms(end),
                    },
                ).get("available", False)
            )
            if not available_in_tree or _db_has_overlap(db, connector.id, start, end):
                db.rollback()
                raise HTTPException(
                    status_code=409,
                    detail="Connector is already booked for this time slot",
                )

            booking = Booking(
                user_id=user_id,
                vehicle_id=vehicle_id,
                station_id=connector.station_id,
                connector_id=connector.id,
                start_time=start,
                end_time=end,
                status=final_status,
            )
            db.add(booking)
            db.commit()
            db.refresh(booking)

            # Update C# IntervalTree after PostgreSQL commit succeeds.
            get_dsa_engine().execute(
                "insert_booking_interval",
                {
                    "connector_id": int(connector.id),
                    "booking_id": int(booking.id),
                    "station_id": int(connector.station_id),
                    "start_unix_ms": to_unix_ms(booking.start_time),
                    "end_unix_ms": to_unix_ms(booking.end_time),
                },
            )
            return booking

        except HTTPException:
            db.rollback()
            raise
        except IntegrityError as exc:
            db.rollback()
            logger.info("DB integrity/exclusion conflict on booking creation: %s", exc)
            sync_connector_intervals(db, connector_id)
            raise HTTPException(
                status_code=409,
                detail="Connector is already booked for this time slot",
            ) from exc
        except Exception as exc:
            db.rollback()
            logger.error("Unexpected error creating booking: %s", exc)
            raise HTTPException(
                status_code=409,
                detail=f"Could not complete booking: {str(exc)}",
            ) from exc


def update_booking_atomic(
    db: Session,
    *,
    booking_id: int,
    user_id: int,
    new_start_time: datetime,
    new_duration_minutes: int,
) -> Booking:
    """Atomically reschedule a CONFIRMED future booking with DB lock + C# IntervalTree sync."""
    start = _utc(new_start_time)
    if start <= datetime.now(timezone.utc):
        raise HTTPException(status_code=400, detail="start_time must be in future")
    end = start + timedelta(minutes=new_duration_minutes)

    booking = db.query(Booking).filter(Booking.id == booking_id).first()
    if not booking or getattr(booking, "user_id") != user_id:
        raise HTTPException(status_code=404, detail="Booking not found")
    if booking.status != "CONFIRMED":
        raise HTTPException(status_code=400, detail="Only CONFIRMED bookings can be updated")

    local_lock = _get_local_connector_lock(int(booking.connector_id))
    with local_lock:
        try:
            dialect = db.bind.dialect.name if db.bind is not None else ""
            conn_q = db.query(Connector).filter(Connector.id == booking.connector_id)
            if dialect == "postgresql":
                conn_q = conn_q.with_for_update()
            conn_q.first()

            sync_connector_intervals(db, booking.connector_id)
            avail = bool(
                get_dsa_engine().execute(
                    "is_interval_available",
                    {
                        "connector_id": int(booking.connector_id),
                        "start_unix_ms": to_unix_ms(start),
                        "end_unix_ms": to_unix_ms(end),
                        "exclude_booking_id": int(booking.id),
                    },
                ).get("available", False)
            )
            if not avail or _db_has_overlap(db, booking.connector_id, start, end, exclude_booking_id=booking.id):
                db.rollback()
                raise HTTPException(status_code=409, detail="Connector is already booked for this time slot")

            booking.start_time = start
            booking.end_time = end
            db.commit()
            db.refresh(booking)

            sync_connector_intervals(db, booking.connector_id)
            return booking
        except HTTPException:
            db.rollback()
            raise
        except IntegrityError as exc:
            db.rollback()
            sync_connector_intervals(db, booking.connector_id)
            raise HTTPException(status_code=409, detail="Connector is already booked for this time slot") from exc


def cancel_booking_atomic(
    db: Session,
    booking_id: int,
    user_id: int,
) -> Booking:
    """Atomically cancel a booking (preserves record) and remove it from C# IntervalTree."""
    booking = db.query(Booking).filter(Booking.id == booking_id).first()
    if not booking or getattr(booking, "user_id") != user_id:
        raise HTTPException(status_code=404, detail="Booking not found")
    if booking.status == "CANCELLED":
        raise HTTPException(status_code=400, detail="Booking is already cancelled")
    if booking.status == "COMPLETED":
        raise HTTPException(status_code=400, detail="Cannot cancel a completed booking")
    if _utc(booking.start_time) <= datetime.now(timezone.utc):
        raise HTTPException(status_code=400, detail="Cannot cancel a booking that has already started or passed")

    connector_id = int(booking.connector_id)
    local_lock = _get_local_connector_lock(connector_id)
    with local_lock:
        try:
            dialect = db.bind.dialect.name if db.bind is not None else ""
            if dialect == "postgresql":
                db.query(Connector).filter(Connector.id == connector_id).with_for_update().first()

            booking.status = "CANCELLED"
            db.commit()
            db.refresh(booking)

            get_dsa_engine().execute(
                "delete_booking_interval",
                {"connector_id": connector_id, "booking_id": int(booking.id)},
            )
            return booking
        except HTTPException:
            db.rollback()
            raise
        except Exception as exc:
            db.rollback()
            raise HTTPException(status_code=400, detail=f"Could not cancel booking: {str(exc)}") from exc
