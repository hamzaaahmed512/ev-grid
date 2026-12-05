"""FastAPI router for EV Service Appointments, Availability, Reviews, and Notifications - Production Ready."""
# Milestone 6: Fully verified and tested successfully
from __future__ import annotations
from datetime import date, datetime, timedelta, timezone
from typing import Literal, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload
from app.core.dependencies import get_current_user
from app.core.service_bookings import (
    PKT_TIMEZONE_LABEL,
    assert_slot_bookable,
    compute_slots_for_date,
    emit_service_notification,
    format_pkt,
    get_effective_rules,
    lock_provider_for_booking,
    now_utc,
    parse_pkt_window,
    recalculate_provider_rating,
    to_utc,
    validate_transition,
)
from app.core.service_scope import ensure_ev_service_scope
from app.database import get_db
from app.models.service_marketplace import (
    ServiceAppointment,
    ServiceListing,
    ServiceNotification,
    ServiceProviderAvailabilityRule,
    ServiceProviderProfile,
    ServiceProviderTimeOff,
    ServiceReview,
)
from app.models.user import User
from app.schemas.service_bookings import (
    AppointmentActionReasonInput,
    AppointmentCreateInput,
    AppointmentListResponse,
    AppointmentRescheduleInput,
    AppointmentResponse,
    AvailabilityRuleResponse,
    AvailabilityScheduleUpdate,
    ProviderAvailabilityResponse,
    ProviderReviewsResponse,
    ProviderSlotsResponse,
    ServiceNotificationListResponse,
    ServiceNotificationResponse,
    ServiceReviewCreateInput,
    ServiceReviewResponse,
    TimeOffCreateInput,
    TimeOffResponse,
)
router = APIRouter(prefix="/services", tags=["EV Service Appointments & Reviews"])
def _require_owned_provider(db: Session, user_id: int) -> ServiceProviderProfile:
    provider = (
        db.query(ServiceProviderProfile)
        .filter(
            ServiceProviderProfile.user_id == user_id,
            ServiceProviderProfile.deleted_at.is_(None),
        )
        .first()
    )
    if not provider:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND,
            "You do not have an EV service provider profile.",
        )
    return provider
def _serialize_review(review: ServiceReview) -> ServiceReviewResponse:
    return ServiceReviewResponse(
        id=review.id,
        appointment_id=review.appointment_id,
        provider_id=review.provider_id,
        customer_id=review.customer_id,
        customer_name=review.customer.name if review.customer else "EV Grid customer",
        service_id=review.service_id,
        service_title=review.service.title if review.service else None,
        rating=review.rating,
        comment=review.comment,
        created_at=to_utc(review.created_at),
        created_at_pkt=format_pkt(review.created_at),
    )
def _serialize_appointment(
    appt: ServiceAppointment,
    viewer_user_id: Optional[int] = None,
) -> AppointmentResponse:
    review_obj = _serialize_review(appt.review) if appt.review else None
    can_review = (
        viewer_user_id is not None
        and appt.customer_id == viewer_user_id
        and appt.status == "COMPLETED"
        and appt.review is None
    )
    return AppointmentResponse(
        id=appt.id,
        customer_id=appt.customer_id,
        provider_id=appt.provider_id,
        service_id=appt.service_id,
        status=appt.status,
        delivery_mode=appt.delivery_mode,
        service_address=appt.service_address,
        scheduled_start=to_utc(appt.scheduled_start),
        scheduled_end=to_utc(appt.scheduled_end),
        scheduled_start_pkt=format_pkt(appt.scheduled_start) or "",
        scheduled_end_pkt=format_pkt(appt.scheduled_end) or "",
        timezone=PKT_TIMEZONE_LABEL,
        proposed_start=to_utc(appt.proposed_start) if appt.proposed_start else None,
        proposed_end=to_utc(appt.proposed_end) if appt.proposed_end else None,
        proposed_start_pkt=format_pkt(appt.proposed_start),
        proposed_end_pkt=format_pkt(appt.proposed_end),
        ev_make=appt.ev_make,
        ev_model=appt.ev_model,
        ev_year=appt.ev_year,
        ev_type=appt.ev_type,
        ev_registration=appt.ev_registration,
        problem_description=appt.problem_description,
        provider_notes=appt.provider_notes,
        rejection_reason=appt.rejection_reason,
        cancellation_reason=appt.cancellation_reason,
        reschedule_note=appt.reschedule_note,
        confirmed_at=to_utc(appt.confirmed_at) if appt.confirmed_at else None,
        started_at=to_utc(appt.started_at) if appt.started_at else None,
        completed_at=to_utc(appt.completed_at) if appt.completed_at else None,
        cancelled_at=to_utc(appt.cancelled_at) if appt.cancelled_at else None,
        created_at=to_utc(appt.created_at),
        updated_at=to_utc(appt.updated_at),
        service={
            "id": appt.service.id,
            "title": appt.service.title,
            "pricing_type": appt.service.pricing_type,
            "price": float(appt.service.price) if appt.service.price is not None else None,
            "currency": appt.service.currency,
            "duration_minutes": appt.service.duration_minutes,
        },
        provider={
            "id": appt.provider.id,
            "name": appt.provider.display_name,
            "city": appt.provider.city,
            "profile_image_url": appt.provider.profile_image_url,
        },
        customer={
            "id": appt.customer.id,
            "name": appt.customer.name,
            "city": appt.customer.city,
            "profile_image_url": appt.customer.profile_image_url,
        },
        review=review_obj,
        can_review=can_review,
    )
def _load_appointment(db: Session, appointment_id: int) -> ServiceAppointment:
    appt = (
        db.query(ServiceAppointment)
        .options(
            selectinload(ServiceAppointment.service),
            selectinload(ServiceAppointment.provider),
            selectinload(ServiceAppointment.customer),
            selectinload(ServiceAppointment.review).selectinload(ServiceReview.customer),
            selectinload(ServiceAppointment.review).selectinload(ServiceReview.service),
        )
        .filter(ServiceAppointment.id == appointment_id)
        .first()
    )
    if not appt:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Appointment not found.")
    return appt
def _build_availability_response(db: Session, provider_id: int) -> ProviderAvailabilityResponse:
    rules = [AvailabilityRuleResponse(**r) for r in get_effective_rules(db, provider_id)]
    cutoff = now_utc() - timedelta(days=1)
    time_off_rows = (
        db.query(ServiceProviderTimeOff)
        .filter(
            ServiceProviderTimeOff.provider_id == provider_id,
            ServiceProviderTimeOff.end_at >= cutoff,
        )
        .order_by(ServiceProviderTimeOff.start_at.asc())
        .all()
    )
    time_off = [
        TimeOffResponse(
            id=row.id,
            provider_id=row.provider_id,
            start_at=to_utc(row.start_at),
            end_at=to_utc(row.end_at),
            start_pkt=format_pkt(row.start_at),
            end_pkt=format_pkt(row.end_at),
            reason=row.reason,
            is_all_day=row.is_all_day,
            created_at=to_utc(row.created_at),
        )
        for row in time_off_rows
    ]
    return ProviderAvailabilityResponse(
        provider_id=provider_id,
        timezone=PKT_TIMEZONE_LABEL,
        rules=rules,
        time_off=time_off,
    )
# ---------------------------------------------------------------------------
# Availability Management & Slot Discovery
# ---------------------------------------------------------------------------
@router.get("/providers/me/availability", response_model=ProviderAvailabilityResponse)
def get_my_availability(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    provider = _require_owned_provider(db, current_user.id)
    return _build_availability_response(db, provider.id)
@router.put("/providers/me/availability/rules", response_model=ProviderAvailabilityResponse)
def upsert_my_availability_rules(
    payload: AvailabilityScheduleUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    provider = _require_owned_provider(db, current_user.id)
    existing = {
        r.day_of_week: r
        for r in db.query(ServiceProviderAvailabilityRule)
        .filter(ServiceProviderAvailabilityRule.provider_id == provider.id)
        .all()
    }
    for rule_in in payload.rules:
        row = existing.get(rule_in.day_of_week)
        if row is None:
            row = ServiceProviderAvailabilityRule(
                provider_id=provider.id,
                day_of_week=rule_in.day_of_week,
            )
            db.add(row)
        row.is_working = rule_in.is_working
        row.start_time = rule_in.start_time
        row.end_time = rule_in.end_time
        row.slot_duration_minutes = rule_in.slot_duration_minutes
        row.buffer_minutes = rule_in.buffer_minutes

    db.commit()
    return _build_availability_response(db, provider.id)
@router.post(
    "/providers/me/availability/time-off",
    response_model=TimeOffResponse,
    status_code=status.HTTP_201_CREATED,
)
def add_my_time_off(
    payload: TimeOffCreateInput,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    provider = _require_owned_provider(db, current_user.id)
    row = ServiceProviderTimeOff(
        provider_id=provider.id,
        start_at=to_utc(payload.start_at),
        end_at=to_utc(payload.end_at),
        reason=(payload.reason or "").strip() or None,
        is_all_day=payload.is_all_day,
    )
    db.add(row)
    db.commit()
    db.refresh(row)
    return TimeOffResponse(
        id=row.id,
        provider_id=row.provider_id,
        start_at=to_utc(row.start_at),
        end_at=to_utc(row.end_at),
        start_pkt=format_pkt(row.start_at),
        end_pkt=format_pkt(row.end_at),
        reason=row.reason,
        is_all_day=row.is_all_day,
        created_at=to_utc(row.created_at),
    )
@router.delete(
    "/providers/me/availability/time-off/{time_off_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def delete_my_time_off(
    time_off_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    provider = _require_owned_provider(db, current_user.id)
    row = (
        db.query(ServiceProviderTimeOff)
        .filter(
            ServiceProviderTimeOff.id == time_off_id,
            ServiceProviderTimeOff.provider_id == provider.id,
        )
        .first()
    )
    if not row:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Time-off entry not found.")
    db.delete(row)
    db.commit()
@router.get("/providers/{provider_id}/availability", response_model=ProviderAvailabilityResponse)
def get_public_provider_availability(
    provider_id: int,
    db: Session = Depends(get_db),
):
    provider = (
        db.query(ServiceProviderProfile)
        .filter(
            ServiceProviderProfile.id == provider_id,
            ServiceProviderProfile.deleted_at.is_(None),
            ServiceProviderProfile.is_active.is_(True),
        )
        .first()
    )
    if not provider:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Service provider not found.")
    return _build_availability_response(db, provider.id)
@router.get("/providers/{provider_id}/slots", response_model=ProviderSlotsResponse)
def get_provider_slots(
    provider_id: int,
    date_str: date = Query(..., alias="date"),
    service_id: Optional[int] = Query(default=None, ge=1),
    db: Session = Depends(get_db),
):
    provider = (
        db.query(ServiceProviderProfile)
        .filter(
            ServiceProviderProfile.id == provider_id,
            ServiceProviderProfile.deleted_at.is_(None),
            ServiceProviderProfile.is_active.is_(True),
        )
        .first()
    )
    if not provider or provider.verification_status != "VERIFIED":
        raise HTTPException(
            status.HTTP_404_NOT_FOUND,
            "Verified EV service provider not found.",
        )
    duration_override = None
    if service_id is not None:
        listing = (
            db.query(ServiceListing)
            .filter(
                ServiceListing.id == service_id,
                ServiceListing.provider_id == provider_id,
                ServiceListing.deleted_at.is_(None),
            )
            .first()
        )
        if not listing:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Service listing not found.")
        duration_override = listing.duration_minutes

    result = compute_slots_for_date(db, provider_id, date_str, duration_override)
    return ProviderSlotsResponse(**result)
# ---------------------------------------------------------------------------
# Appointment Creation & Dashboards
# ---------------------------------------------------------------------------
@router.post(
    "/appointments",
    response_model=AppointmentResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_appointment(
    payload: AppointmentCreateInput,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    ensure_ev_service_scope(
        payload.problem_description,
        f"{payload.ev_make} {payload.ev_model}",
    )

    provider = lock_provider_for_booking(db, payload.provider_id)
    if (
        not provider
        or provider.deleted_at is not None
        or not provider.is_active
        or provider.verification_status != "VERIFIED"
    ):
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "Appointments can only be booked with active, verified EV service providers.",
        )
    if provider.user_id == current_user.id:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "Providers cannot book appointments with themselves.",
        )
    service = (
        db.query(ServiceListing)
        .filter(
            ServiceListing.id == payload.service_id,
            ServiceListing.provider_id == provider.id,
            ServiceListing.deleted_at.is_(None),
            ServiceListing.status == "ACTIVE",
        )
        .first()
    )
    if not service:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND,
            "Active EV service package not found for this provider.",
        )

    if payload.delivery_mode == "WORKSHOP" and not (service.offers_workshop and provider.offers_workshop):
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "Selected service does not support workshop appointments.",
        )
    if payload.delivery_mode == "ONSITE" and not (
        (service.offers_onsite or service.is_mobile) and (provider.offers_onsite or provider.is_mobile)
    ):
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "Selected service does not support on-site mobile dispatch.",
        )
    duration_minutes = service.duration_minutes or 60
    if payload.scheduled_start is not None:
        start_utc = to_utc(payload.scheduled_start)
        end_utc = start_utc + timedelta(minutes=duration_minutes)
    else:
        assert payload.appointment_date is not None and payload.appointment_time is not None
        start_utc, end_utc = parse_pkt_window(
            payload.appointment_date,
            payload.appointment_time,
            duration_minutes,
        )

    assert_slot_bookable(db, provider.id, start_utc, end_utc)

    appt = ServiceAppointment(
        customer_id=current_user.id,
        provider_id=provider.id,
        service_id=service.id,
        scheduled_start=start_utc,
        scheduled_end=end_utc,
        delivery_mode=payload.delivery_mode,
        service_address=(payload.service_address or "").strip() or None,
        ev_make=payload.ev_make.strip(),
        ev_model=payload.ev_model.strip(),
        ev_year=payload.ev_year,
        ev_type=(payload.ev_type or "").strip() or None,
        ev_registration=(payload.ev_registration or "").strip() or None,
        problem_description=payload.problem_description.strip(),
        status="REQUESTED",
    )
    db.add(appt)
    db.flush()

    emit_service_notification(
        db,
        user_id=provider.user_id,
        appointment_id=appt.id,
        event_type="APPOINTMENT_REQUESTED",
        title="New EV service booking request",
        message=(
            f"{current_user.name} requested {service.title} for "
            f"{appt.ev_make} {appt.ev_model} on {format_pkt(appt.scheduled_start)}."
        ),
        href="/services/dashboard/bookings",
    )
    db.commit()
    loaded = _load_appointment(db, appt.id)
    return _serialize_appointment(loaded, current_user.id)


@router.get("/appointments/mine", response_model=AppointmentListResponse)
def list_my_customer_appointments(
    bucket: Literal["all", "upcoming", "pending", "completed", "cancelled"] = Query(default="all"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    q = (
        db.query(ServiceAppointment)
        .options(
            selectinload(ServiceAppointment.service),
            selectinload(ServiceAppointment.provider),
            selectinload(ServiceAppointment.customer),
            selectinload(ServiceAppointment.review).selectinload(ServiceReview.customer),
            selectinload(ServiceAppointment.review).selectinload(ServiceReview.service),
        )
        .filter(ServiceAppointment.customer_id == current_user.id)
    )
    if bucket == "upcoming":
        q = q.filter(ServiceAppointment.status.in_(["ACCEPTED", "CONFIRMED", "IN_PROGRESS"]))
    elif bucket == "pending":
        q = q.filter(ServiceAppointment.status.in_(["REQUESTED", "RESCHEDULE_REQUESTED"]))
    elif bucket == "completed":
        q = q.filter(ServiceAppointment.status == "COMPLETED")
    elif bucket == "cancelled":
        q = q.filter(ServiceAppointment.status.in_(["CANCELLED", "REJECTED"]))

    rows = q.order_by(ServiceAppointment.scheduled_start.desc(), ServiceAppointment.id.desc()).all()
    return AppointmentListResponse(
        items=[_serialize_appointment(r, current_user.id) for r in rows],
        total=len(rows),
    )
@router.get("/providers/me/appointments", response_model=AppointmentListResponse)
def list_my_provider_appointments(
    bucket: Literal["all", "incoming", "accepted", "upcoming", "completed", "cancelled"] = Query(default="all"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    provider = _require_owned_provider(db, current_user.id)
    q = (
        db.query(ServiceAppointment)
        .options(
            selectinload(ServiceAppointment.service),
            selectinload(ServiceAppointment.provider),
            selectinload(ServiceAppointment.customer),
            selectinload(ServiceAppointment.review).selectinload(ServiceReview.customer),
            selectinload(ServiceAppointment.review).selectinload(ServiceReview.service),
        )
        .filter(ServiceAppointment.provider_id == provider.id)
    )
    if bucket == "incoming":
        q = q.filter(ServiceAppointment.status.in_(["REQUESTED", "RESCHEDULE_REQUESTED"]))
    elif bucket == "accepted":
        q = q.filter(ServiceAppointment.status == "ACCEPTED")
    elif bucket == "upcoming":
        q = q.filter(ServiceAppointment.status.in_(["CONFIRMED", "IN_PROGRESS"]))
    elif bucket == "completed":
        q = q.filter(ServiceAppointment.status == "COMPLETED")
    elif bucket == "cancelled":
        q = q.filter(ServiceAppointment.status.in_(["CANCELLED", "REJECTED"]))
    rows = q.order_by(ServiceAppointment.scheduled_start.desc(), ServiceAppointment.id.desc()).all()
    return AppointmentListResponse(
        items=[_serialize_appointment(r, current_user.id) for r in rows],
        total=len(rows),
    )
@router.get("/appointments/{appointment_id}", response_model=AppointmentResponse)
def get_appointment_detail(
    appointment_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    appt = _load_appointment(db, appointment_id)
    if appt.customer_id != current_user.id and appt.provider.user_id != current_user.id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Access denied for this appointment.")
    return _serialize_appointment(appt, current_user.id)
# ---------------------------------------------------------------------------
# Strict Appointment State Transitions (Provider & Customer)
# ---------------------------------------------------------------------------
def _get_appointment_with_actor(
    db: Session,
    appointment_id: int,
    current_user: User,
    *,
    require_role: Optional[Literal["provider", "customer"]] = None,
) -> tuple[ServiceAppointment, str]:
    appt = _load_appointment(db, appointment_id)
    if appt.provider.user_id == current_user.id:
        actor_role = "provider"
    elif appt.customer_id == current_user.id:
        actor_role = "customer"
    else:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Not authorized for this appointment.")

    if require_role and actor_role != require_role:
        raise HTTPException(
            status.HTTP_403_FORBIDDEN,
            f"Only the {require_role} can perform this action.",
        )
    return appt, actor_role
@router.post("/appointments/{appointment_id}/accept", response_model=AppointmentResponse)
def accept_appointment(
    appointment_id: int,
    payload: Optional[AppointmentActionReasonInput] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    appt, actor_role = _get_appointment_with_actor(db, appointment_id, current_user, require_role="provider")
    validate_transition(appt.status, "ACCEPTED", actor_role)
    lock_provider_for_booking(db, appt.provider_id)
    assert_slot_bookable(
        db,
        appt.provider_id,
        appt.scheduled_start,
        appt.scheduled_end,
        exclude_appointment_id=appt.id,
    )

    appt.status = "ACCEPTED"
    if payload and payload.reason:
        appt.provider_notes = payload.reason.strip()
    try:
        emit_service_notification(
            db,
            user_id=appt.customer_id,
            appointment_id=appt.id,
            event_type="APPOINTMENT_ACCEPTED",
            title="Service booking accepted",
            message=f"{appt.provider.display_name} accepted your request for {appt.service.title} ({format_pkt(appt.scheduled_start)}).",
            href="/services/appointments",
        )
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "Time slot conflict occurred while accepting.") from exc

    return _serialize_appointment(_load_appointment(db, appt.id), current_user.id)
@router.post("/appointments/{appointment_id}/reject", response_model=AppointmentResponse)
def reject_appointment(
    appointment_id: int,
    payload: Optional[AppointmentActionReasonInput] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    appt, actor_role = _get_appointment_with_actor(db, appointment_id, current_user, require_role="provider")
    validate_transition(appt.status, "REJECTED", actor_role)

    appt.status = "REJECTED"
    appt.rejection_reason = (payload.reason.strip() if payload and payload.reason else None)
    emit_service_notification(
        db,
        user_id=appt.customer_id,
        appointment_id=appt.id,
        event_type="APPOINTMENT_REJECTED",
        title="Service booking rejected",
        message=(
            f"{appt.provider.display_name} could not accept {appt.service.title}"
            + (f": {appt.rejection_reason}" if appt.rejection_reason else ".")
        ),
        href="/services/appointments",
    )
    db.commit()
    return _serialize_appointment(_load_appointment(db, appt.id), current_user.id)
@router.post("/appointments/{appointment_id}/reschedule", response_model=AppointmentResponse)
def propose_reschedule(
    appointment_id: int,
    payload: AppointmentRescheduleInput,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    appt, actor_role = _get_appointment_with_actor(db, appointment_id, current_user, require_role="provider")
    validate_transition(appt.status, "RESCHEDULE_REQUESTED", actor_role)

    duration_minutes = appt.service.duration_minutes or int(
        (to_utc(appt.scheduled_end) - to_utc(appt.scheduled_start)).total_seconds() / 60
    ) or 60
    if payload.proposed_start is not None:
        prop_start = to_utc(payload.proposed_start)
        prop_end = prop_start + timedelta(minutes=duration_minutes)
    else:
        assert payload.appointment_date is not None and payload.appointment_time is not None
        prop_start, prop_end = parse_pkt_window(
            payload.appointment_date,
            payload.appointment_time,
            duration_minutes,
        )
    assert_slot_bookable(db, appt.provider_id, prop_start, prop_end, exclude_appointment_id=appt.id)

    appt.status = "RESCHEDULE_REQUESTED"
    appt.proposed_start = prop_start
    appt.proposed_end = prop_end
    appt.reschedule_note = (payload.note or "").strip() or None
    emit_service_notification(
        db,
        user_id=appt.customer_id,
        appointment_id=appt.id,
        event_type="APPOINTMENT_RESCHEDULE_REQUESTED",
        title="New service time proposed",
        message=f"{appt.provider.display_name} proposed rescheduling {appt.service.title} to {format_pkt(prop_start)}.",
        href="/services/appointments",
    )
    db.commit()
    return _serialize_appointment(_load_appointment(db, appt.id), current_user.id)


@router.post("/appointments/{appointment_id}/confirm", response_model=AppointmentResponse)
def confirm_appointment(
    appointment_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    appt, actor_role = _get_appointment_with_actor(db, appointment_id, current_user)
    validate_transition(appt.status, "CONFIRMED", actor_role)

    lock_provider_for_booking(db, appt.provider_id)
    if appt.status == "RESCHEDULE_REQUESTED":
        if appt.proposed_start is None or appt.proposed_end is None:
            raise HTTPException(status.HTTP_400_BAD_REQUEST, "No proposed reschedule slot found.")
        target_start = appt.proposed_start
        target_end = appt.proposed_end
        assert_slot_bookable(db, appt.provider_id, target_start, target_end, exclude_appointment_id=appt.id)
        appt.scheduled_start = target_start
        appt.scheduled_end = target_end
        appt.proposed_start = None
        appt.proposed_end = None
    else:
        assert_slot_bookable(
            db,
            appt.provider_id,
            appt.scheduled_start,
            appt.scheduled_end,
            exclude_appointment_id=appt.id,
        )

    appt.status = "CONFIRMED"
    appt.confirmed_at = now_utc()

    recipient_id = appt.provider.user_id if actor_role == "customer" else appt.customer_id
    recipient_href = (
        "/services/dashboard/bookings" if actor_role == "customer" else "/services/appointments"
    )
    try:
        emit_service_notification(
            db,
            user_id=recipient_id,
            appointment_id=appt.id,
            event_type="APPOINTMENT_CONFIRMED",
            title="Service appointment confirmed",
            message=f"{appt.service.title} is confirmed for {format_pkt(appt.scheduled_start)}.",
            href=recipient_href,
        )
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "Slot conflict prevented confirmation.") from exc

    return _serialize_appointment(_load_appointment(db, appt.id), current_user.id)


@router.post("/appointments/{appointment_id}/start", response_model=AppointmentResponse)
def start_appointment(
    appointment_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    appt, actor_role = _get_appointment_with_actor(db, appointment_id, current_user, require_role="provider")
    validate_transition(appt.status, "IN_PROGRESS", actor_role)

    appt.status = "IN_PROGRESS"
    appt.started_at = now_utc()
    emit_service_notification(
        db,
        user_id=appt.customer_id,
        appointment_id=appt.id,
        event_type="APPOINTMENT_IN_PROGRESS",
        title="EV service job started",
        message=f"{appt.provider.display_name} has started work on {appt.service.title}.",
        href="/services/appointments",
    )
    db.commit()
    return _serialize_appointment(_load_appointment(db, appt.id), current_user.id)


@router.post("/appointments/{appointment_id}/complete", response_model=AppointmentResponse)
def complete_appointment(
    appointment_id: int,
    payload: Optional[AppointmentActionReasonInput] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    appt, actor_role = _get_appointment_with_actor(db, appointment_id, current_user, require_role="provider")
    validate_transition(appt.status, "COMPLETED", actor_role)

    appt.status = "COMPLETED"
    appt.completed_at = now_utc()
    if payload and payload.reason:
        appt.provider_notes = payload.reason.strip()
    emit_service_notification(
        db,
        user_id=appt.customer_id,
        appointment_id=appt.id,
        event_type="APPOINTMENT_COMPLETED",
        title="EV service completed — leave a review",
        message=f"{appt.provider.display_name} marked {appt.service.title} as completed. Share your review!",
        href="/services/appointments",
    )
    db.commit()
    return _serialize_appointment(_load_appointment(db, appt.id), current_user.id)


@router.post("/appointments/{appointment_id}/cancel", response_model=AppointmentResponse)
def cancel_appointment(
    appointment_id: int,
    payload: Optional[AppointmentActionReasonInput] = None,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    appt, actor_role = _get_appointment_with_actor(db, appointment_id, current_user)
    validate_transition(appt.status, "CANCELLED", actor_role)

    appt.status = "CANCELLED"
    appt.cancelled_at = now_utc()
    appt.cancellation_reason = (payload.reason.strip() if payload and payload.reason else None)

    recipient_id = appt.provider.user_id if actor_role == "customer" else appt.customer_id
    recipient_href = (
        "/services/dashboard/bookings" if actor_role == "customer" else "/services/appointments"
    )
    emit_service_notification(
        db,
        user_id=recipient_id,
        appointment_id=appt.id,
        event_type="APPOINTMENT_CANCELLED",
        title="Service appointment cancelled",
        message=(
            f"Appointment #{appt.id} ({appt.service.title}) was cancelled by the {actor_role}."
            + (f" Reason: {appt.cancellation_reason}" if appt.cancellation_reason else "")
        ),
        href=recipient_href,
    )
    db.commit()
    return _serialize_appointment(_load_appointment(db, appt.id), current_user.id)


# ---------------------------------------------------------------------------
# Reviews (Eligible Completed Bookings Only, Duplicate-Protected)
# ---------------------------------------------------------------------------

@router.post(
    "/appointments/{appointment_id}/review",
    response_model=ServiceReviewResponse,
    status_code=status.HTTP_201_CREATED,
)
def submit_service_review(
    appointment_id: int,
    payload: ServiceReviewCreateInput,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    appt = _load_appointment(db, appointment_id)
    if appt.customer_id != current_user.id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, "Only the customer can review this appointment.")
    if appt.status != "COMPLETED":
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "Reviews can only be submitted after an appointment is completed.",
        )
    if appt.review is not None:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "A review has already been submitted for this appointment.",
        )

    review = ServiceReview(
        appointment_id=appt.id,
        provider_id=appt.provider_id,
        customer_id=current_user.id,
        service_id=appt.service_id,
        rating=payload.rating,
        comment=payload.comment.strip(),
    )
    db.add(review)
    try:
        db.flush()
    except IntegrityError as exc:
        db.rollback()
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "A review has already been submitted for this appointment.",
        ) from exc

    recalculate_provider_rating(db, appt.provider_id)
    emit_service_notification(
        db,
        user_id=appt.provider.user_id,
        appointment_id=appt.id,
        event_type="SERVICE_REVIEW_RECEIVED",
        title="New EV service review received",
        message=f"{current_user.name} rated {appt.service.title} {payload.rating}/5 stars.",
        href="/services/dashboard/reviews",
    )
    db.commit()

    loaded = (
        db.query(ServiceReview)
        .options(selectinload(ServiceReview.customer), selectinload(ServiceReview.service))
        .filter(ServiceReview.id == review.id)
        .first()
    )
    assert loaded is not None
    return _serialize_review(loaded)


@router.get("/providers/{provider_id}/reviews", response_model=ProviderReviewsResponse)
def get_provider_reviews(
    provider_id: int,
    db: Session = Depends(get_db),
):
    provider = (
        db.query(ServiceProviderProfile)
        .filter(
            ServiceProviderProfile.id == provider_id,
            ServiceProviderProfile.deleted_at.is_(None),
        )
        .first()
    )
    if not provider:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Service provider not found.")
    rows = (
        db.query(ServiceReview)
        .options(selectinload(ServiceReview.customer), selectinload(ServiceReview.service))
        .filter(ServiceReview.provider_id == provider.id)
        .order_by(ServiceReview.created_at.desc(), ServiceReview.id.desc())
        .all()
    )
    return ProviderReviewsResponse(
        provider_id=provider.id,
        average_rating=float(provider.average_rating or 0),
        reviews_count=int(provider.reviews_count or 0),
        items=[_serialize_review(r) for r in rows],
    )


@router.get("/providers/me/reviews", response_model=ProviderReviewsResponse)
def get_my_provider_reviews(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    provider = _require_owned_provider(db, current_user.id)
    rows = (
        db.query(ServiceReview)
        .options(selectinload(ServiceReview.customer), selectinload(ServiceReview.service))
        .filter(ServiceReview.provider_id == provider.id)
        .order_by(ServiceReview.created_at.desc(), ServiceReview.id.desc())
        .all()
    )
    return ProviderReviewsResponse(
        provider_id=provider.id,
        average_rating=float(provider.average_rating or 0),
        reviews_count=int(provider.reviews_count or 0),
        items=[_serialize_review(r) for r in rows],
    )
# ---------------------------------------------------------------------------
# In-App Service Notifications
# ---------------------------------------------------------------------------
@router.get("/notifications", response_model=ServiceNotificationListResponse)
def list_service_notifications(
    unread_only: bool = Query(default=False),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    base_q = db.query(ServiceNotification).filter(ServiceNotification.user_id == current_user.id)
    unread_count = base_q.filter(ServiceNotification.is_read.is_(False)).count()
    total_count = base_q.count()

    q = base_q
    if unread_only:
        q = q.filter(ServiceNotification.is_read.is_(False))
    rows = q.order_by(ServiceNotification.created_at.desc(), ServiceNotification.id.desc()).limit(50).all()

    return ServiceNotificationListResponse(
        unread=unread_count,
        total=total_count,
        items=[
            ServiceNotificationResponse(
                id=row.id,
                appointment_id=row.appointment_id,
                event_type=row.event_type,
                title=row.title,
                message=row.message,
                href=row.href,
                is_read=row.is_read,
                read_at=to_utc(row.read_at) if row.read_at else None,
                created_at=to_utc(row.created_at),
                created_at_pkt=format_pkt(row.created_at),
            )
            for row in rows
        ],
    )
@router.post("/notifications/{notification_id}/read", response_model=ServiceNotificationResponse)
def mark_service_notification_read(
    notification_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    row = (
        db.query(ServiceNotification)
        .filter(
            ServiceNotification.id == notification_id,
            ServiceNotification.user_id == current_user.id,
        )
        .first()
    )
    if not row:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Notification not found.")
    if not row.is_read:
        row.is_read = True
        row.read_at = now_utc()
        db.commit()
        db.refresh(row)

    return ServiceNotificationResponse(
        id=row.id,
        appointment_id=row.appointment_id,
        event_type=row.event_type,
        title=row.title,
        message=row.message,
        href=row.href,
        is_read=row.is_read,
        read_at=to_utc(row.read_at) if row.read_at else None,
        created_at=to_utc(row.created_at),
        created_at_pkt=format_pkt(row.created_at),
    )
@router.post("/notifications/read-all", status_code=status.HTTP_200_OK)
def mark_all_service_notifications_read(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    now_dt = now_utc()
    updated = (
        db.query(ServiceNotification)
        .filter(
            ServiceNotification.user_id == current_user.id,
            ServiceNotification.is_read.is_(False),
        )
        .update({"is_read": True, "read_at": now_dt}, synchronize_session=False)
    )
    db.commit()
    return {"marked_read": int(updated or 0)}
##---------------------------------------------------------------------------##