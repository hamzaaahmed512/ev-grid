"""Pydantic schemas for EV service availability, appointments, reviews, and notifications."""

from __future__ import annotations

from datetime import date, datetime
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, model_validator

AppointmentStatus = Literal[
    "REQUESTED",
    "ACCEPTED",
    "REJECTED",
    "RESCHEDULE_REQUESTED",
    "CONFIRMED",
    "IN_PROGRESS",
    "COMPLETED",
    "CANCELLED",
]
ServiceDeliveryMode = Literal["WORKSHOP", "ONSITE"]


class AvailabilityRuleInput(BaseModel):
    day_of_week: int = Field(..., ge=0, le=6)
    is_working: bool = True
    start_time: str = Field(default="09:00", pattern=r"^\d{2}:\d{2}$")
    end_time: str = Field(default="18:00", pattern=r"^\d{2}:\d{2}$")
    slot_duration_minutes: int = Field(default=60, ge=15, le=480)
    buffer_minutes: int = Field(default=0, ge=0, le=120)

    @model_validator(mode="after")
    def validate_hours(self):
        if self.is_working and self.start_time >= self.end_time:
            raise ValueError("Working start_time must be earlier than end_time.")
        return self


class AvailabilityScheduleUpdate(BaseModel):
    rules: list[AvailabilityRuleInput] = Field(..., min_length=1, max_length=7)


class AvailabilityRuleResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int = 0
    provider_id: int
    day_of_week: int
    is_working: bool
    start_time: str
    end_time: str
    slot_duration_minutes: int
    buffer_minutes: int


class TimeOffCreateInput(BaseModel):
    start_at: datetime
    end_at: datetime
    reason: Optional[str] = Field(default=None, max_length=300)
    is_all_day: bool = False

    @model_validator(mode="after")
    def check_range(self):
        if self.end_at <= self.start_at:
            raise ValueError("end_at must be after start_at.")
        return self


class TimeOffResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    provider_id: int
    start_at: datetime
    end_at: datetime
    start_pkt: Optional[str] = None
    end_pkt: Optional[str] = None
    reason: Optional[str] = None
    is_all_day: bool
    created_at: datetime


class ProviderAvailabilityResponse(BaseModel):
    provider_id: int
    timezone: str = "Asia/Karachi"
    rules: list[AvailabilityRuleResponse]
    time_off: list[TimeOffResponse]


class SlotItem(BaseModel):
    start_utc: datetime
    end_utc: datetime
    start_time_pkt: str
    end_time_pkt: str
    label_pkt: str
    available: bool
    reason: Optional[str] = None


class ProviderSlotsResponse(BaseModel):
    date: date
    timezone: str = "Asia/Karachi"
    is_working_day: bool
    working_hours: Optional[str] = None
    slots: list[SlotItem]


class AppointmentCreateInput(BaseModel):
    provider_id: int = Field(..., ge=1)
    service_id: int = Field(..., ge=1)
    scheduled_start: Optional[datetime] = None
    appointment_date: Optional[date] = None
    appointment_time: Optional[str] = Field(default=None, pattern=r"^\d{2}:\d{2}$")
    delivery_mode: ServiceDeliveryMode = "WORKSHOP"
    service_address: Optional[str] = Field(default=None, max_length=400)
    ev_make: str = Field(..., min_length=1, max_length=80)
    ev_model: str = Field(..., min_length=1, max_length=80)
    ev_year: Optional[int] = Field(default=None, ge=1995, le=2100)
    ev_type: Optional[str] = Field(default=None, max_length=60)
    ev_registration: Optional[str] = Field(default=None, max_length=40)
    problem_description: str = Field(..., min_length=5, max_length=2500)

    @model_validator(mode="after")
    def validate_schedule_and_address(self):
        if self.scheduled_start is None and (self.appointment_date is None or self.appointment_time is None):
            raise ValueError("Provide either scheduled_start (UTC) or appointment_date and appointment_time (PKT).")
        if self.delivery_mode == "ONSITE" and not (self.service_address or "").strip():
            raise ValueError("service_address is required when selecting on-site EV service.")
        return self


class AppointmentActionReasonInput(BaseModel):
    reason: Optional[str] = Field(default=None, max_length=1000)


class AppointmentRescheduleInput(BaseModel):
    proposed_start: Optional[datetime] = None
    appointment_date: Optional[date] = None
    appointment_time: Optional[str] = Field(default=None, pattern=r"^\d{2}:\d{2}$")
    note: Optional[str] = Field(default=None, max_length=1000)

    @model_validator(mode="after")
    def validate_target(self):
        if self.proposed_start is None and (self.appointment_date is None or self.appointment_time is None):
            raise ValueError("Provide either proposed_start or appointment_date and appointment_time.")
        return self


class AppointmentParticipantInfo(BaseModel):
    id: int
    name: str
    city: Optional[str] = None
    profile_image_url: Optional[str] = None


class AppointmentServiceSummary(BaseModel):
    id: int
    title: str
    pricing_type: str
    price: Optional[float] = None
    currency: str = "PKR"
    duration_minutes: Optional[int] = None


class ServiceReviewResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    appointment_id: int
    provider_id: int
    customer_id: int
    customer_name: str
    service_id: int
    service_title: Optional[str] = None
    rating: int
    comment: str
    created_at: datetime
    created_at_pkt: Optional[str] = None


class AppointmentResponse(BaseModel):
    id: int
    customer_id: int
    provider_id: int
    service_id: int
    status: AppointmentStatus
    delivery_mode: ServiceDeliveryMode
    service_address: Optional[str] = None
    scheduled_start: datetime
    scheduled_end: datetime
    scheduled_start_pkt: str
    scheduled_end_pkt: str
    timezone: str = "Asia/Karachi"
    proposed_start: Optional[datetime] = None
    proposed_end: Optional[datetime] = None
    proposed_start_pkt: Optional[str] = None
    proposed_end_pkt: Optional[str] = None
    ev_make: str
    ev_model: str
    ev_year: Optional[int] = None
    ev_type: Optional[str] = None
    ev_registration: Optional[str] = None
    problem_description: str
    provider_notes: Optional[str] = None
    rejection_reason: Optional[str] = None
    cancellation_reason: Optional[str] = None
    reschedule_note: Optional[str] = None
    confirmed_at: Optional[datetime] = None
    started_at: Optional[datetime] = None
    completed_at: Optional[datetime] = None
    cancelled_at: Optional[datetime] = None
    created_at: datetime
    updated_at: datetime
    service: AppointmentServiceSummary
    provider: AppointmentParticipantInfo
    customer: AppointmentParticipantInfo
    review: Optional[ServiceReviewResponse] = None
    can_review: bool = False


class AppointmentListResponse(BaseModel):
    items: list[AppointmentResponse]
    total: int


class ServiceReviewCreateInput(BaseModel):
    rating: int = Field(..., ge=1, le=5)
    comment: str = Field(..., min_length=3, max_length=2000)


class ProviderReviewsResponse(BaseModel):
    provider_id: int
    average_rating: float
    reviews_count: int
    items: list[ServiceReviewResponse]


class ServiceNotificationResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    appointment_id: Optional[int] = None
    event_type: str
    title: str
    message: str
    href: str
    is_read: bool
    read_at: Optional[datetime] = None
    created_at: datetime
    created_at_pkt: Optional[str] = None


class ServiceNotificationListResponse(BaseModel):
    unread: int
    total: int
    items: list[ServiceNotificationResponse]
