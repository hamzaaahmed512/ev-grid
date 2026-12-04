"""Core state machine, Pakistan-time availability, concurrency, reviews, and notifications."""

from __future__ import annotations

import logging
import uuid
from datetime import date, datetime, time, timedelta, timezone
from decimal import Decimal
from typing import Iterable, Optional

from fastapi import HTTPException, status
from sqlalchemy import func, text
from sqlalchemy.orm import Session

from app.models.service_marketplace import (
    ServiceAppointment,
    ServiceNotification,
    ServiceProviderAvailabilityRule,
    ServiceProviderProfile,
    ServiceProviderTimeOff,
    ServiceReview,
)
from app.models.user import User

logger = logging.getLogger("app.service_bookings")

# Pakistan Standard Time (UTC+05:00, no DST)
PKT_TZ = timezone(timedelta(hours=5), name="Asia/Karachi")
PKT_TIMEZONE_LABEL = "Asia/Karachi"

APPOINTMENT_STATUSES = {
    "REQUESTED",
    "ACCEPTED",
    "REJECTED",
    "RESCHEDULE_REQUESTED",
    "CONFIRMED",
    "IN_PROGRESS",
    "COMPLETED",
    "CANCELLED",
}

BLOCKING_STATUSES = {"ACCEPTED", "CONFIRMED", "IN_PROGRESS"}

# Role-checked valid transitions
PROVIDER_ALLOWED_TRANSITIONS: dict[str, set[str]] = {
    "REQUESTED": {"ACCEPTED", "REJECTED", "RESCHEDULE_REQUESTED"},
    "ACCEPTED": {"CONFIRMED", "RESCHEDULE_REQUESTED", "CANCELLED"},
    "CONFIRMED": {"IN_PROGRESS", "RESCHEDULE_REQUESTED", "CANCELLED"},
    "IN_PROGRESS": {"COMPLETED"},
}

CUSTOMER_ALLOWED_TRANSITIONS: dict[str, set[str]] = {
    "REQUESTED": {"CANCELLED"},
    "ACCEPTED": {"CONFIRMED", "CANCELLED"},
    "RESCHEDULE_REQUESTED": {"CONFIRMED", "CANCELLED"},
    "CONFIRMED": {"CANCELLED"},
}


def now_utc() -> datetime:
    return datetime.now(timezone.utc)


def to_utc(dt: datetime) -> datetime:
    if dt.tzinfo is None:
        return dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def to_pkt(dt: datetime) -> datetime:
    return to_utc(dt).astimezone(PKT_TZ)


def format_pkt(dt: Optional[datetime]) -> Optional[str]:
    if dt is None:
        return None
    pkt = to_pkt(dt)
    return pkt.strftime("%Y-%m-%d %H:%M PKT")


def parse_hhmm(value: str) -> time:
    parts = value.strip().split(":")
    if len(parts) != 2:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Time must use HH:MM 24-hour format.")
    try:
        hour = int(parts[0])
        minute = int(parts[1])
        return time(hour=hour, minute=minute)
    except ValueError as exc:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Invalid HH:MM time value.") from exc


def parse_pkt_window(date_value: date, time_str: str, duration_minutes: int) -> tuple[datetime, datetime]:
    parsed_time = parse_hhmm(time_str)
    start_pkt = datetime.combine(date_value, parsed_time, tzinfo=PKT_TZ)
    start_utc = start_pkt.astimezone(timezone.utc)
    end_utc = start_utc + timedelta(minutes=duration_minutes)
    return start_utc, end_utc


def validate_transition(current_status: str, next_status: str, actor_role: str) -> None:
    if current_status not in APPOINTMENT_STATUSES or next_status not in APPOINTMENT_STATUSES:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Invalid appointment status.")
    allowed_map = (
        PROVIDER_ALLOWED_TRANSITIONS
        if actor_role == "provider"
        else CUSTOMER_ALLOWED_TRANSITIONS
    )
    allowed = allowed_map.get(current_status, set())
    if next_status not in allowed:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            f"Cannot transition appointment from {current_status} to {next_status} as {actor_role}.",
        )


def default_weekly_rules(provider_id: int) -> list[dict]:
    """Return sensible Mon-Sat 09:00-18:00 PKT defaults when provider has not saved custom rules."""
    return [
        {
            "id": 0,
            "provider_id": provider_id,
            "day_of_week": day,
            "is_working": day < 6,  # Mon-Sat working, Sunday off
            "start_time": "09:00",
            "end_time": "18:00",
            "slot_duration_minutes": 60,
            "buffer_minutes": 0,
        }
        for day in range(7)
    ]


def get_effective_rules(db: Session, provider_id: int) -> list[dict]:
    rows = (
        db.query(ServiceProviderAvailabilityRule)
        .filter(ServiceProviderAvailabilityRule.provider_id == provider_id)
        .order_by(ServiceProviderAvailabilityRule.day_of_week.asc())
        .all()
    )
    if not rows:
        return default_weekly_rules(provider_id)

    by_day = {r.day_of_week: r for r in rows}
    merged = []
    for day in range(7):
        row = by_day.get(day)
        if row is not None:
            merged.append(
                {
                    "id": row.id,
                    "provider_id": provider_id,
                    "day_of_week": row.day_of_week,
                    "is_working": row.is_working,
                    "start_time": row.start_time,
                    "end_time": row.end_time,
                    "slot_duration_minutes": row.slot_duration_minutes,
                    "buffer_minutes": row.buffer_minutes,
                }
            )
        else:
            merged.append(
                {
                    "id": 0,
                    "provider_id": provider_id,
                    "day_of_week": day,
                    "is_working": False,
                    "start_time": "09:00",
                    "end_time": "18:00",
                    "slot_duration_minutes": 60,
                    "buffer_minutes": 0,
                }
            )
    return merged


def lock_provider_for_booking(db: Session, provider_id: int) -> Optional[ServiceProviderProfile]:
    """Acquire row lock on Postgres to serialize slot bookings; falls back cleanly on SQLite."""
    query = db.query(ServiceProviderProfile).filter(ServiceProviderProfile.id == provider_id)
    if db.bind is not None and db.bind.dialect.name == "postgresql":
        query = query.with_for_update()
    return query.first()


def _intervals_overlap(a_start: datetime, a_end: datetime, b_start: datetime, b_end: datetime) -> bool:
    return to_utc(a_start) < to_utc(b_end) and to_utc(a_end) > to_utc(b_start)


def assert_slot_bookable(
    db: Session,
    provider_id: int,
    start_utc: datetime,
    end_utc: datetime,
    *,
    exclude_appointment_id: Optional[int] = None,
) -> None:
    start_utc = to_utc(start_utc)
    end_utc = to_utc(end_utc)
    if end_utc <= start_utc:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Appointment end time must be after start time.")
    if start_utc <= now_utc():
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Appointment time must be in the future.")

    start_pkt = to_pkt(start_utc)
    end_pkt = to_pkt(end_utc)
    if start_pkt.date() != end_pkt.date():
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "Service appointment must begin and end within the same Pakistan calendar day.",
        )

    rules = get_effective_rules(db, provider_id)
    rule = next((r for r in rules if r["day_of_week"] == start_pkt.weekday()), None)
    if not rule or not rule["is_working"]:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "The provider does not operate on the selected day (Pakistan time).",
        )

    work_start = parse_hhmm(rule["start_time"])
    work_end = parse_hhmm(rule["end_time"])
    if start_pkt.time() < work_start or end_pkt.time() > work_end:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            f"Requested time falls outside provider working hours ({rule['start_time']}–{rule['end_time']} PKT).",
        )

    time_off_rows = (
        db.query(ServiceProviderTimeOff)
        .filter(
            ServiceProviderTimeOff.provider_id == provider_id,
            ServiceProviderTimeOff.start_at < end_utc,
            ServiceProviderTimeOff.end_at > start_utc,
        )
        .all()
    )
    if time_off_rows:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "Provider is unavailable during the selected date or time off.",
        )

    conflict_q = db.query(ServiceAppointment).filter(
        ServiceAppointment.provider_id == provider_id,
        ServiceAppointment.status.in_(list(BLOCKING_STATUSES)),
        ServiceAppointment.scheduled_start < end_utc,
        ServiceAppointment.scheduled_end > start_utc,
    )
    if exclude_appointment_id is not None:
        conflict_q = conflict_q.filter(ServiceAppointment.id != exclude_appointment_id)

    if conflict_q.first() is not None:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "This time slot conflicts with another confirmed appointment.",
        )


def compute_slots_for_date(
    db: Session,
    provider_id: int,
    target_date: date,
    duration_override: Optional[int] = None,
) -> dict:
    rules = get_effective_rules(db, provider_id)
    rule = next((r for r in rules if r["day_of_week"] == target_date.weekday()), None)
    if not rule or not rule["is_working"]:
        return {
            "date": target_date,
            "timezone": PKT_TIMEZONE_LABEL,
            "is_working_day": False,
            "working_hours": None,
            "slots": [],
        }

    work_start_t = parse_hhmm(rule["start_time"])
    work_end_t = parse_hhmm(rule["end_time"])
    slot_duration = duration_override or int(rule["slot_duration_minutes"] or 60)
    slot_duration = max(15, min(slot_duration, 480))
    step_minutes = slot_duration + int(rule["buffer_minutes"] or 0)

    day_start_pkt = datetime.combine(target_date, work_start_t, tzinfo=PKT_TZ)
    day_end_pkt = datetime.combine(target_date, work_end_t, tzinfo=PKT_TZ)
    day_start_utc = day_start_pkt.astimezone(timezone.utc)
    day_end_utc = day_end_pkt.astimezone(timezone.utc)

    time_offs = (
        db.query(ServiceProviderTimeOff)
        .filter(
            ServiceProviderTimeOff.provider_id == provider_id,
            ServiceProviderTimeOff.start_at < day_end_utc,
            ServiceProviderTimeOff.end_at > day_start_utc,
        )
        .all()
    )
    blocking = (
        db.query(ServiceAppointment)
        .filter(
            ServiceAppointment.provider_id == provider_id,
            ServiceAppointment.status.in_(list(BLOCKING_STATUSES)),
            ServiceAppointment.scheduled_start < day_end_utc,
            ServiceAppointment.scheduled_end > day_start_utc,
        )
        .all()
    )

    current_pkt = day_start_pkt
    current_utc = now_utc()
    slots: list[dict] = []

    while current_pkt + timedelta(minutes=slot_duration) <= day_end_pkt:
        slot_end_pkt = current_pkt + timedelta(minutes=slot_duration)
        slot_start_utc = current_pkt.astimezone(timezone.utc)
        slot_end_utc = slot_end_pkt.astimezone(timezone.utc)

        reason: Optional[str] = None
        available = True
        if slot_start_utc <= current_utc:
            available = False
            reason = "Past slot"
        elif any(_intervals_overlap(slot_start_utc, slot_end_utc, t.start_at, t.end_at) for t in time_offs):
            available = False
            reason = "Provider time off"
        elif any(
            _intervals_overlap(slot_start_utc, slot_end_utc, appt.scheduled_start, appt.scheduled_end)
            for appt in blocking
        ):
            available = False
            reason = "Already booked"

        slots.append(
            {
                "start_utc": slot_start_utc,
                "end_utc": slot_end_utc,
                "start_time_pkt": current_pkt.strftime("%H:%M"),
                "end_time_pkt": slot_end_pkt.strftime("%H:%M"),
                "label_pkt": f"{current_pkt.strftime('%I:%M %p').lstrip('0')} – {slot_end_pkt.strftime('%I:%M %p').lstrip('0')} PKT",
                "available": available,
                "reason": reason,
            }
        )
        current_pkt = current_pkt + timedelta(minutes=step_minutes)

    return {
        "date": target_date,
        "timezone": PKT_TIMEZONE_LABEL,
        "is_working_day": True,
        "working_hours": f"{rule['start_time']}–{rule['end_time']} PKT",
        "slots": slots,
    }


def emit_service_notification(
    db: Session,
    *,
    user_id: int,
    appointment_id: Optional[int],
    event_type: str,
    title: str,
    message: str,
    href: str,
) -> ServiceNotification:
    notif = ServiceNotification(
        user_id=user_id,
        appointment_id=appointment_id,
        event_type=event_type,
        title=title[:160],
        message=message[:1000],
        href=href,
        is_read=False,
    )
    db.add(notif)

    # Best-effort mirror to global platform_notifications on PostgreSQL so the global bell updates too
    if db.bind is not None and db.bind.dialect.name == "postgresql":
        recipient = db.query(User).filter(User.id == user_id).first()
        if recipient and recipient.supabase_uid:
            event_key = f"service-appt:{event_type}:{appointment_id or 0}:{uuid.uuid4().hex[:12]}"
            try:
                db.execute(
                    text(
                        """
                        INSERT INTO public.platform_notifications (user_id, event_key, message, href)
                        SELECT :uid, :ek, :msg, :href
                        WHERE to_regclass('public.platform_notifications') IS NOT NULL
                        ON CONFLICT (user_id, event_key) DO NOTHING
                        """
                    ),
                    {
                        "uid": str(recipient.supabase_uid),
                        "ek": event_key,
                        "msg": f"{title}: {message}"[:1000],
                        "href": href,
                    },
                )
            except Exception as exc:  # pragma: no cover - defensive fallback
                logger.debug("Skipping platform_notifications mirror: %s", exc)

    return notif


def recalculate_provider_rating(db: Session, provider_id: int) -> None:
    count_val, avg_val = (
        db.query(func.count(ServiceReview.id), func.avg(ServiceReview.rating))
        .filter(ServiceReview.provider_id == provider_id)
        .one()
    )
    provider = db.query(ServiceProviderProfile).filter(ServiceProviderProfile.id == provider_id).first()
    if provider is not None:
        provider.reviews_count = int(count_val or 0)
        provider.average_rating = Decimal(str(round(float(avg_val or 0.0), 2)))
