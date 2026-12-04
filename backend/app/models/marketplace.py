"""SQLAlchemy models for the vehicle/parts marketplace.

These tables are intentionally separate from the charging-finance tables that
already use the ``marketplace_*`` prefix (audit, configuration, ledger and
payout accounts).
"""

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
from sqlalchemy.orm import backref, relationship
from sqlalchemy.sql import func

from app.database import Base


class MarketplaceProfile(Base):
    __tablename__ = "marketplace_profiles"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        unique=True,
        nullable=False,
        index=True,
    )
    display_name = Column(String(120), nullable=False)
    bio = Column(Text, nullable=True)
    city = Column(String(100), nullable=True)
    avatar_url = Column(Text, nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )
    deleted_at = Column(DateTime(timezone=True), nullable=True)

    user = relationship("User")


class MarketplaceCategory(Base):
    __tablename__ = "marketplace_categories"
    __table_args__ = (
        UniqueConstraint("kind", "slug", name="marketplace_categories_kind_slug_unique"),
    )

    id = Column(Integer, primary_key=True, index=True)
    parent_id = Column(
        Integer,
        ForeignKey("marketplace_categories.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )
    kind = Column(String(10), nullable=False)
    slug = Column(String(80), nullable=False)
    name = Column(String(120), nullable=False)
    description = Column(Text, nullable=True)
    sort_order = Column(Integer, nullable=False, default=0, server_default="0")
    is_active = Column(Boolean, nullable=False, default=True, server_default="true")
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )

    parent = relationship(
        "MarketplaceCategory",
        remote_side=[id],
        backref=backref("children", cascade="all"),
    )
    listings = relationship("MarketplaceListing", back_populates="category")


class MarketplaceListing(Base):
    __tablename__ = "marketplace_listings"

    id = Column(Integer, primary_key=True, index=True)
    seller_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    category_id = Column(
        Integer,
        ForeignKey("marketplace_categories.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )
    listing_type = Column(String(10), nullable=False)
    title = Column(String(160), nullable=False)
    description = Column(Text, nullable=False)
    price = Column(Numeric(12, 2), nullable=False)
    currency = Column(String(3), nullable=False, default="PKR", server_default="PKR")
    condition = Column(String(20), nullable=False)
    brand = Column(String(80), nullable=True)
    model = Column(String(80), nullable=True)
    city = Column(String(100), nullable=False)
    area = Column(String(120), nullable=True)
    latitude = Column(Numeric(9, 6), nullable=True)
    longitude = Column(Numeric(9, 6), nullable=True)
    status = Column(String(20), nullable=False, default="DRAFT", server_default="DRAFT")
    is_featured = Column(Boolean, nullable=False, default=False, server_default="false")
    views_count = Column(Integer, nullable=False, default=0, server_default="0")
    published_at = Column(DateTime(timezone=True), nullable=True)
    sold_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )
    deleted_at = Column(DateTime(timezone=True), nullable=True)

    seller = relationship("User", foreign_keys=[seller_id])
    category = relationship("MarketplaceCategory", back_populates="listings")
    vehicle_spec = relationship(
        "MarketplaceVehicleSpec",
        back_populates="listing",
        uselist=False,
        cascade="all, delete-orphan",
    )
    part_spec = relationship(
        "MarketplacePartSpec",
        back_populates="listing",
        uselist=False,
        cascade="all, delete-orphan",
    )
    images = relationship(
        "MarketplaceListingImage",
        back_populates="listing",
        cascade="all, delete-orphan",
        order_by="MarketplaceListingImage.sort_order",
    )
    favorites = relationship(
        "MarketplaceFavorite",
        back_populates="listing",
        cascade="all, delete-orphan",
    )
    inquiries = relationship(
        "MarketplaceInquiry",
        back_populates="listing",
        cascade="all, delete-orphan",
    )


class MarketplaceVehicleSpec(Base):
    __tablename__ = "marketplace_vehicle_specs"

    listing_id = Column(
        Integer,
        ForeignKey("marketplace_listings.id", ondelete="CASCADE"),
        primary_key=True,
    )
    model_year = Column(Integer, nullable=True)
    battery_capacity_kwh = Column(Numeric(6, 2), nullable=True)
    range_km = Column(Integer, nullable=True)
    mileage_km = Column(Integer, nullable=True)
    battery_health_percent = Column(Numeric(5, 2), nullable=True)
    charging_type = Column(String(40), nullable=True)
    battery_voltage_v = Column(Numeric(7, 2), nullable=True)
    motor_power_kw = Column(Numeric(7, 2), nullable=True)
    charging_time_hours = Column(Numeric(5, 1), nullable=True)
    extra_attributes = Column(JSON, nullable=False, default=dict, server_default="{}")
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )

    listing = relationship("MarketplaceListing", back_populates="vehicle_spec")


class MarketplacePartSpec(Base):
    __tablename__ = "marketplace_part_specs"

    listing_id = Column(
        Integer,
        ForeignKey("marketplace_listings.id", ondelete="CASCADE"),
        primary_key=True,
    )
    part_number = Column(String(80), nullable=True)
    compatibility = Column(Text, nullable=True)
    quantity = Column(Integer, nullable=False, default=1, server_default="1")
    warranty_months = Column(Integer, nullable=True)
    extra_attributes = Column(JSON, nullable=False, default=dict, server_default="{}")
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )

    listing = relationship("MarketplaceListing", back_populates="part_spec")


class MarketplaceListingImage(Base):
    __tablename__ = "marketplace_listing_images"

    id = Column(Integer, primary_key=True, index=True)
    listing_id = Column(
        Integer,
        ForeignKey("marketplace_listings.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    storage_path = Column(Text, nullable=False)
    alt_text = Column(String(200), nullable=True)
    mime_type = Column(String(80), nullable=False)
    size_bytes = Column(Integer, nullable=False)
    width = Column(Integer, nullable=True)
    height = Column(Integer, nullable=True)
    sort_order = Column(Integer, nullable=False, default=0, server_default="0")
    is_primary = Column(Boolean, nullable=False, default=False, server_default="false")
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    listing = relationship("MarketplaceListing", back_populates="images")


class MarketplaceFavorite(Base):
    __tablename__ = "marketplace_favorites"

    user_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        primary_key=True,
    )
    listing_id = Column(
        Integer,
        ForeignKey("marketplace_listings.id", ondelete="CASCADE"),
        primary_key=True,
    )
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    listing = relationship("MarketplaceListing", back_populates="favorites")
    user = relationship("User")


class MarketplaceInquiry(Base):
    __tablename__ = "marketplace_inquiries"

    id = Column(Integer, primary_key=True, index=True)
    listing_id = Column(
        Integer,
        ForeignKey("marketplace_listings.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    buyer_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    seller_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    message = Column(Text, nullable=False)
    contact_phone = Column(String(50), nullable=True)
    status = Column(String(20), nullable=False, default="NEW", server_default="NEW")
    seller_reply = Column(Text, nullable=True)
    replied_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    updated_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )

    listing = relationship("MarketplaceListing", back_populates="inquiries")
    buyer = relationship("User", foreign_keys=[buyer_id])
    seller = relationship("User", foreign_keys=[seller_id])

    @property
    def listing_title(self) -> str | None:
        return self.listing.title if self.listing is not None else None
