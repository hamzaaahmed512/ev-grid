"""SQLAlchemy models for EV service-provider profiles and listings."""

from sqlalchemy import (
    JSON,
    Boolean,
    Column,
    DateTime,
    ForeignKey,
    Integer,
    Numeric,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import relationship
from sqlalchemy.sql import func

from app.database import Base


class ServiceCategory(Base):
    __tablename__ = "service_categories"

    id = Column(Integer, primary_key=True, index=True)
    slug = Column(String(80), nullable=False, unique=True)
    name = Column(String(120), nullable=False)
    description = Column(Text, nullable=True)
    icon = Column(String(60), nullable=True)
    sort_order = Column(Integer, nullable=False, default=0, server_default="0")
    is_active = Column(Boolean, nullable=False, default=True, server_default="true")
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )

    specializations = relationship(
        "ServiceProviderSpecialization",
        back_populates="category",
    )
    listings = relationship("ServiceListing", back_populates="category")


class ServiceProviderProfile(Base):
    __tablename__ = "service_provider_profiles"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        unique=True,
        nullable=False,
        index=True,
    )
    display_name = Column(String(120), nullable=False)
    business_name = Column(String(160), nullable=True)
    bio = Column(Text, nullable=True)
    city = Column(String(100), nullable=False)
    area = Column(String(120), nullable=True)
    contact_phone = Column(String(50), nullable=True)
    contact_email = Column(String(150), nullable=True)
    website = Column(String(200), nullable=True)
    profile_image_url = Column(Text, nullable=True)
    years_experience = Column(Integer, nullable=True)
    skills = Column(JSON, nullable=False, default=list, server_default="[]")
    certifications = Column(JSON, nullable=False, default=list, server_default="[]")
    workshop_address = Column(Text, nullable=True)
    workshop_hours = Column(String(200), nullable=True)
    offers_workshop = Column(Boolean, nullable=False, default=True, server_default="true")
    offers_onsite = Column(Boolean, nullable=False, default=False, server_default="false")
    is_mobile = Column(Boolean, nullable=False, default=False, server_default="false")
    portfolio_images = Column(JSON, nullable=False, default=list, server_default="[]")
    average_rating = Column(Numeric(3, 2), nullable=False, default=0, server_default="0")
    reviews_count = Column(Integer, nullable=False, default=0, server_default="0")
    verification_status = Column(
        String(20),
        nullable=False,
        default="UNVERIFIED",
        server_default="UNVERIFIED",
    )
    is_active = Column(Boolean, nullable=False, default=True, server_default="true")
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )
    deleted_at = Column(DateTime(timezone=True), nullable=True)

    user = relationship("User")
    specialization_links = relationship(
        "ServiceProviderSpecialization",
        back_populates="provider",
        cascade="all, delete-orphan",
    )
    areas = relationship(
        "ServiceProviderArea",
        back_populates="provider",
        cascade="all, delete-orphan",
    )
    verification = relationship(
        "ServiceProviderVerification",
        back_populates="provider",
        uselist=False,
        cascade="all, delete-orphan",
    )
    listings = relationship(
        "ServiceListing",
        back_populates="provider",
        cascade="all, delete-orphan",
    )

    @property
    def specializations(self) -> list["ServiceCategory"]:
        return [
            link.category
            for link in self.specialization_links
            if link.category is not None
        ]


class ServiceProviderSpecialization(Base):
    __tablename__ = "service_provider_specializations"

    provider_id = Column(
        Integer,
        ForeignKey("service_provider_profiles.id", ondelete="CASCADE"),
        primary_key=True,
    )
    category_id = Column(
        Integer,
        ForeignKey("service_categories.id", ondelete="RESTRICT"),
        primary_key=True,
    )
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    provider = relationship(
        "ServiceProviderProfile",
        back_populates="specialization_links",
    )
    category = relationship("ServiceCategory", back_populates="specializations")


class ServiceProviderArea(Base):
    __tablename__ = "service_provider_areas"
    __table_args__ = (
        UniqueConstraint(
            "provider_id",
            "city",
            "area",
            name="service_provider_areas_unique",
        ),
    )

    id = Column(Integer, primary_key=True, index=True)
    provider_id = Column(
        Integer,
        ForeignKey("service_provider_profiles.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    city = Column(String(100), nullable=False)
    area = Column(String(120), nullable=True)
    radius_km = Column(Integer, nullable=False, default=10, server_default="10")
    is_primary = Column(Boolean, nullable=False, default=False, server_default="false")
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    provider = relationship("ServiceProviderProfile", back_populates="areas")


class ServiceProviderVerification(Base):
    __tablename__ = "service_provider_verifications"

    id = Column(Integer, primary_key=True, index=True)
    provider_id = Column(
        Integer,
        ForeignKey("service_provider_profiles.id", ondelete="CASCADE"),
        unique=True,
        nullable=False,
        index=True,
    )
    status = Column(String(20), nullable=False, default="DRAFT", server_default="DRAFT")
    legal_name = Column(String(160), nullable=True)
    business_registration_number = Column(String(80), nullable=True)
    identity_document_path = Column(Text, nullable=True)
    business_document_path = Column(Text, nullable=True)
    certification_document_path = Column(Text, nullable=True)
    notes = Column(Text, nullable=True)
    rejection_reason = Column(Text, nullable=True)
    submitted_at = Column(DateTime(timezone=True), nullable=True)
    reviewed_by = Column(
        Integer,
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )
    reviewed_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )

    provider = relationship("ServiceProviderProfile", back_populates="verification")
    reviewer = relationship("User", foreign_keys=[reviewed_by])


class ServiceListing(Base):
    __tablename__ = "service_listings"

    id = Column(Integer, primary_key=True, index=True)
    provider_id = Column(
        Integer,
        ForeignKey("service_provider_profiles.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    category_id = Column(
        Integer,
        ForeignKey("service_categories.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    title = Column(String(160), nullable=False)
    description = Column(Text, nullable=False)
    pricing_type = Column(String(20), nullable=False, default="FIXED", server_default="FIXED")
    price = Column(Numeric(12, 2), nullable=True)
    currency = Column(String(3), nullable=False, default="PKR", server_default="PKR")
    duration_minutes = Column(Integer, nullable=True)
    supported_ev_types = Column(JSON, nullable=False, default=list, server_default="[]")
    offers_workshop = Column(Boolean, nullable=False, default=True, server_default="true")
    offers_onsite = Column(Boolean, nullable=False, default=False, server_default="false")
    is_mobile = Column(Boolean, nullable=False, default=False, server_default="false")
    images = Column(JSON, nullable=False, default=list, server_default="[]")
    city = Column(String(100), nullable=False)
    area = Column(String(120), nullable=True)
    latitude = Column(Numeric(9, 6), nullable=True)
    longitude = Column(Numeric(9, 6), nullable=True)
    status = Column(String(20), nullable=False, default="DRAFT", server_default="DRAFT")
    published_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )
    deleted_at = Column(DateTime(timezone=True), nullable=True)

    provider = relationship("ServiceProviderProfile", back_populates="listings")
    category = relationship("ServiceCategory", back_populates="listings")
    appointments = relationship("ServiceAppointment", back_populates="service")


class ServiceProviderAvailabilityRule(Base):
    __tablename__ = "service_provider_availability_rules"
    __table_args__ = (
        UniqueConstraint(
            "provider_id",
            "day_of_week",
            name="service_provider_availability_rules_unique",
        ),
    )

    id = Column(Integer, primary_key=True, index=True)
    provider_id = Column(
        Integer,
        ForeignKey("service_provider_profiles.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    day_of_week = Column(Integer, nullable=False)  # 0=Mon .. 6=Sun (Asia/Karachi)
    is_working = Column(Boolean, nullable=False, default=True, server_default="true")
    start_time = Column(String(5), nullable=False, default="09:00", server_default="09:00")
    end_time = Column(String(5), nullable=False, default="18:00", server_default="18:00")
    slot_duration_minutes = Column(Integer, nullable=False, default=60, server_default="60")
    buffer_minutes = Column(Integer, nullable=False, default=0, server_default="0")
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )

    provider = relationship("ServiceProviderProfile")


class ServiceProviderTimeOff(Base):
    __tablename__ = "service_provider_time_off"

    id = Column(Integer, primary_key=True, index=True)
    provider_id = Column(
        Integer,
        ForeignKey("service_provider_profiles.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    start_at = Column(DateTime(timezone=True), nullable=False)
    end_at = Column(DateTime(timezone=True), nullable=False)
    reason = Column(Text, nullable=True)
    is_all_day = Column(Boolean, nullable=False, default=False, server_default="false")
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    provider = relationship("ServiceProviderProfile")


class ServiceAppointment(Base):
    __tablename__ = "service_appointments"

    id = Column(Integer, primary_key=True, index=True)
    customer_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    provider_id = Column(
        Integer,
        ForeignKey("service_provider_profiles.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    service_id = Column(
        Integer,
        ForeignKey("service_listings.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    scheduled_start = Column(DateTime(timezone=True), nullable=False, index=True)
    scheduled_end = Column(DateTime(timezone=True), nullable=False)
    proposed_start = Column(DateTime(timezone=True), nullable=True)
    proposed_end = Column(DateTime(timezone=True), nullable=True)
    delivery_mode = Column(String(20), nullable=False, default="WORKSHOP", server_default="WORKSHOP")
    service_address = Column(Text, nullable=True)
    ev_make = Column(String(80), nullable=False)
    ev_model = Column(String(80), nullable=False)
    ev_year = Column(Integer, nullable=True)
    ev_type = Column(String(60), nullable=True)
    ev_registration = Column(String(40), nullable=True)
    problem_description = Column(Text, nullable=False)
    status = Column(String(30), nullable=False, default="REQUESTED", server_default="REQUESTED", index=True)
    provider_notes = Column(Text, nullable=True)
    rejection_reason = Column(Text, nullable=True)
    cancellation_reason = Column(Text, nullable=True)
    reschedule_note = Column(Text, nullable=True)
    confirmed_at = Column(DateTime(timezone=True), nullable=True)
    started_at = Column(DateTime(timezone=True), nullable=True)
    completed_at = Column(DateTime(timezone=True), nullable=True)
    cancelled_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )

    customer = relationship("User", foreign_keys=[customer_id])
    provider = relationship("ServiceProviderProfile")
    service = relationship("ServiceListing", back_populates="appointments")
    review = relationship(
        "ServiceReview",
        back_populates="appointment",
        uselist=False,
        cascade="all, delete-orphan",
    )


class ServiceReview(Base):
    __tablename__ = "service_reviews"

    id = Column(Integer, primary_key=True, index=True)
    appointment_id = Column(
        Integer,
        ForeignKey("service_appointments.id", ondelete="CASCADE"),
        nullable=False,
        unique=True,
        index=True,
    )
    provider_id = Column(
        Integer,
        ForeignKey("service_provider_profiles.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    customer_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    service_id = Column(
        Integer,
        ForeignKey("service_listings.id", ondelete="CASCADE"),
        nullable=False,
    )
    rating = Column(Integer, nullable=False)
    comment = Column(Text, nullable=False)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )

    appointment = relationship("ServiceAppointment", back_populates="review")
    provider = relationship("ServiceProviderProfile")
    customer = relationship("User", foreign_keys=[customer_id])
    service = relationship("ServiceListing")


class ServiceNotification(Base):
    __tablename__ = "service_notifications"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    appointment_id = Column(
        Integer,
        ForeignKey("service_appointments.id", ondelete="CASCADE"),
        nullable=True,
        index=True,
    )
    event_type = Column(String(40), nullable=False)
    title = Column(String(160), nullable=False)
    message = Column(Text, nullable=False)
    href = Column(String(160), nullable=False, default="/services/appointments", server_default="/services/appointments")
    is_read = Column(Boolean, nullable=False, default=False, server_default="false")
    read_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    user = relationship("User", foreign_keys=[user_id])
    appointment = relationship("ServiceAppointment")
