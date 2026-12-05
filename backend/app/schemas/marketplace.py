"""Pydantic schemas for the vehicle/parts marketplace."""

from datetime import datetime
from typing import Any, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, computed_field, model_validator

from app.services.marketplace_storage import get_public_listing_image_url

MarketplaceKind = Literal["vehicle", "part"]
ListingCondition = Literal["NEW", "USED", "REFURBISHED", "FOR_PARTS"]
ListingStatus = Literal[
    "DRAFT",
    "ACTIVE",
    "PAUSED",
    "SOLD",
    "ARCHIVED",
    "PENDING_REVIEW",
    "REJECTED",
]
InquiryStatus = Literal["NEW", "READ", "REPLIED", "CLOSED", "SPAM"]


class MarketplaceProfileBase(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    display_name: str = Field(
        ...,
        min_length=2,
        max_length=120,
        description="Public seller display name shown on marketplace listings.",
    )
    bio: Optional[str] = Field(
        default=None,
        max_length=2000,
        description="Optional seller biography or workshop summary.",
    )
    city: Optional[str] = Field(
        default=None,
        max_length=100,
        description="Primary city where the seller operates.",
    )
    avatar_url: Optional[str] = Field(
        default=None,
        max_length=2000,
        description="Optional public avatar image URL.",
    )


class MarketplaceProfileCreate(MarketplaceProfileBase):
    pass


class MarketplaceProfileUpdate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    display_name: Optional[str] = Field(default=None, min_length=2, max_length=120)
    bio: Optional[str] = Field(default=None, max_length=2000)
    city: Optional[str] = Field(default=None, max_length=100)
    avatar_url: Optional[str] = Field(default=None, max_length=2000)

    @model_validator(mode="after")
    def reject_null_display_name(self):
        if "display_name" in self.model_fields_set and self.display_name is None:
            raise ValueError("display_name cannot be null.")
        return self


class MarketplaceProfileResponse(MarketplaceProfileBase):
    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: int
    created_at: datetime
    updated_at: datetime


class MarketplaceCategoryCreate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    parent_id: Optional[int] = Field(
        default=None,
        gt=0,
        description="Optional parent category ID for nested subcategories.",
    )
    kind: MarketplaceKind = Field(
        ...,
        description="Taxonomy branch: 'vehicle' or 'part'.",
    )
    slug: str = Field(
        ...,
        min_length=2,
        max_length=80,
        pattern="^[a-z0-9]+(?:-[a-z0-9]+)*$",
        description="Lowercase URL-safe slug unique within the kind.",
    )
    name: str = Field(
        ...,
        min_length=2,
        max_length=120,
        description="Human-readable category name.",
    )
    description: Optional[str] = Field(
        default=None,
        max_length=1000,
        description="Optional category description.",
    )
    sort_order: int = Field(
        default=0,
        ge=0,
        description="Display ordering weight (ascending).",
    )
    is_active: bool = Field(
        default=True,
        description="Whether new listings can target this category.",
    )


class MarketplaceCategoryUpdate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    parent_id: Optional[int] = Field(default=None, gt=0)
    name: Optional[str] = Field(default=None, min_length=2, max_length=120)
    description: Optional[str] = Field(default=None, max_length=1000)
    sort_order: Optional[int] = Field(default=None, ge=0)
    is_active: Optional[bool] = None

    @model_validator(mode="after")
    def reject_null_non_nullable_fields(self):
        for field in ("name", "sort_order", "is_active"):
            if field in self.model_fields_set and getattr(self, field) is None:
                raise ValueError(f"{field} cannot be null.")
        return self


class MarketplaceCategoryResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    parent_id: Optional[int] = None
    kind: MarketplaceKind
    slug: str
    name: str
    description: Optional[str] = None
    sort_order: int
    is_active: bool


class MarketplaceSpecFieldResponse(BaseModel):
    key: str
    label: str
    type: Literal["integer", "number", "string", "boolean"]
    storage: Literal["column", "extra"]
    required: bool
    unit: Optional[str] = None
    options: list[str] = Field(default_factory=list)
    min_value: Optional[float] = None
    max_value: Optional[float] = None
    description: Optional[str] = None


class MarketplaceCategorySpecResponse(BaseModel):
    category_id: int
    kind: MarketplaceKind
    slug: str
    name: str
    fields: list[MarketplaceSpecFieldResponse]


class VehicleSpecBase(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    model_year: Optional[int] = Field(
        default=None,
        ge=1950,
        le=2100,
        description="Model year (required when publishing electric cars).",
    )
    battery_capacity_kwh: Optional[float] = Field(
        default=None,
        ge=0,
        le=9999.99,
        description="Battery pack energy capacity in kWh.",
    )
    range_km: Optional[int] = Field(
        default=None,
        ge=0,
        le=2147483647,
        description="Estimated single-charge range in kilometers.",
    )
    mileage_km: Optional[int] = Field(
        default=None,
        ge=0,
        le=2147483647,
        description="Odometer reading in kilometers.",
    )
    battery_health_percent: Optional[float] = Field(
        default=None,
        ge=0,
        le=100,
        description="Battery State of Health percentage (0-100).",
    )
    charging_type: Optional[str] = Field(
        default=None,
        max_length=40,
        description="Supported charging port or standard (e.g., CCS2, Type 2, AC/DC).",
    )
    battery_voltage_v: Optional[float] = Field(
        default=None,
        ge=0,
        le=99999.99,
        description="Nominal battery voltage in Volts (motorcycles, scooters, e-bikes).",
    )
    motor_power_kw: Optional[float] = Field(
        default=None,
        ge=0,
        le=99999.99,
        description="Rated electric motor power in kW.",
    )
    charging_time_hours: Optional[float] = Field(
        default=None,
        ge=0,
        le=9999.9,
        description="Typical full charge time in hours.",
    )
    extra_attributes: dict[str, Any] = Field(
        default_factory=dict,
        description="Extensible key-value specification attributes.",
    )


class VehicleSpecCreate(VehicleSpecBase):
    pass


class VehicleSpecUpdate(VehicleSpecBase):
    pass


class VehicleSpecResponse(VehicleSpecBase):
    model_config = ConfigDict(from_attributes=True)

    listing_id: int


class PartSpecBase(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    part_number: Optional[str] = Field(
        default=None,
        max_length=80,
        description="Optional OEM or manufacturer part number.",
    )
    compatibility: Optional[str] = Field(
        default=None,
        max_length=2000,
        description="Compatible EV models, voltages, or connectors (required before publishing parts).",
    )
    quantity: int = Field(
        default=1,
        ge=0,
        description="Available unit count (required for part listings).",
    )
    warranty_months: Optional[int] = Field(
        default=None,
        ge=0,
        description="Optional seller or manufacturer warranty in months.",
    )
    extra_attributes: dict[str, Any] = Field(
        default_factory=dict,
        description="Category-specific technical specifications (e.g., capacity_ah, max_current_a).",
    )


class PartSpecCreate(PartSpecBase):
    pass


class PartSpecUpdate(PartSpecBase):
    pass


class PartSpecResponse(PartSpecBase):
    model_config = ConfigDict(from_attributes=True)

    listing_id: int


class ListingImageCreate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    storage_path: str = Field(
        ...,
        min_length=1,
        max_length=500,
        description="Supabase Storage path scoped to '{supabase_uid}/{listing_id}/<filename>'.",
    )
    alt_text: Optional[str] = Field(default=None, max_length=200)
    mime_type: Literal["image/jpeg", "image/png", "image/webp"] = Field(
        ...,
        description="Validated image MIME type.",
    )
    size_bytes: int = Field(
        ...,
        gt=0,
        le=5_242_880,
        description="File size in bytes (maximum 5 MB / 5,242,880 bytes).",
    )
    width: Optional[int] = Field(default=None, gt=0)
    height: Optional[int] = Field(default=None, gt=0)
    sort_order: int = Field(default=0, ge=0)
    is_primary: bool = False


class ListingImageUpdate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    alt_text: Optional[str] = Field(default=None, max_length=200)
    sort_order: Optional[int] = Field(default=None, ge=0)
    is_primary: Optional[bool] = None

    @model_validator(mode="after")
    def reject_null_non_nullable_fields(self):
        if "sort_order" in self.model_fields_set and self.sort_order is None:
            raise ValueError("sort_order cannot be null.")
        if "is_primary" in self.model_fields_set and self.is_primary is None:
            raise ValueError("is_primary cannot be null.")
        return self


class ListingImageResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    listing_id: int
    storage_path: str
    alt_text: Optional[str] = None
    mime_type: str
    size_bytes: int
    width: Optional[int] = None
    height: Optional[int] = None
    sort_order: int
    is_primary: bool
    created_at: datetime

    @computed_field
    @property
    def public_url(self) -> Optional[str]:
        return get_public_listing_image_url(self.storage_path)


class MarketplaceListingCreate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    listing_type: MarketplaceKind = Field(
        ...,
        description="Whether the listing is a 'vehicle' or 'part'.",
    )
    category_id: int = Field(
        ...,
        gt=0,
        description="Active marketplace category ID matching listing_type.",
    )
    title: str = Field(..., min_length=5, max_length=160)
    description: str = Field(..., min_length=20, max_length=5000)
    price: float = Field(..., ge=0, le=9999999999.99, description="Asking price in PKR.")
    condition: ListingCondition
    brand: Optional[str] = Field(
        default=None,
        max_length=80,
        description="Manufacturer/brand name (required when publishing part listings).",
    )
    model: Optional[str] = Field(default=None, max_length=80)
    city: str = Field(..., min_length=1, max_length=100)
    area: Optional[str] = Field(default=None, max_length=120)
    latitude: Optional[float] = Field(default=None, ge=-90, le=90)
    longitude: Optional[float] = Field(default=None, ge=-180, le=180)
    vehicle_spec: Optional[VehicleSpecCreate] = None
    part_spec: Optional[PartSpecCreate] = None
    images: list[ListingImageCreate] = Field(default_factory=list, max_length=10)

    @model_validator(mode="after")
    def validate_specs(self):
        if self.listing_type == "vehicle" and self.part_spec is not None:
            raise ValueError("Vehicle listings cannot include part specifications.")
        if self.listing_type == "part" and self.vehicle_spec is not None:
            raise ValueError("Part listings cannot include vehicle specifications.")
        return self


class MarketplaceListingUpdate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    category_id: Optional[int] = Field(default=None, gt=0)
    title: Optional[str] = Field(default=None, min_length=5, max_length=160)
    description: Optional[str] = Field(default=None, min_length=20, max_length=5000)
    price: Optional[float] = Field(default=None, ge=0, le=9999999999.99)
    condition: Optional[ListingCondition] = None
    brand: Optional[str] = Field(default=None, max_length=80)
    model: Optional[str] = Field(default=None, max_length=80)
    city: Optional[str] = Field(default=None, min_length=1, max_length=100)
    area: Optional[str] = Field(default=None, max_length=120)
    latitude: Optional[float] = Field(default=None, ge=-90, le=90)
    longitude: Optional[float] = Field(default=None, ge=-180, le=180)
    vehicle_spec: Optional[VehicleSpecUpdate] = None
    part_spec: Optional[PartSpecUpdate] = None

    @model_validator(mode="after")
    def reject_null_non_nullable_fields(self):
        for field in ("category_id", "title", "description", "price", "condition", "city"):
            if field in self.model_fields_set and getattr(self, field) is None:
                raise ValueError(f"{field} cannot be null.")
        return self


class MarketplaceListingResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    seller_id: int
    category_id: int
    listing_type: MarketplaceKind
    title: str
    description: str
    price: float
    currency: str
    condition: ListingCondition
    brand: Optional[str] = None
    model: Optional[str] = None
    city: str
    area: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    status: ListingStatus
    is_featured: bool
    views_count: int
    published_at: Optional[datetime] = None
    sold_at: Optional[datetime] = None
    created_at: datetime
    updated_at: datetime
    category: Optional[MarketplaceCategoryResponse] = None
    vehicle_spec: Optional[VehicleSpecResponse] = None
    part_spec: Optional[PartSpecResponse] = None
    images: list[ListingImageResponse] = Field(default_factory=list)


class MarketplaceListingPage(BaseModel):
    items: list[MarketplaceListingResponse]
    total: int
    page: int
    page_size: int
    pages: int


class MarketplaceFavoriteResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    user_id: int
    listing_id: int
    created_at: datetime
    listing: Optional[MarketplaceListingResponse] = None


class MarketplaceInquiryCreate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    message: str = Field(
        ...,
        min_length=10,
        max_length=2000,
        description="Buyer inquiry message sent to the listing seller.",
    )
    contact_phone: Optional[str] = Field(
        default=None,
        max_length=50,
        description="Optional contact phone number shared only with the listing participants.",
    )


class MarketplaceInquiryReply(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    seller_reply: str = Field(..., min_length=1, max_length=2000)


class MarketplaceInquiryStatusUpdate(BaseModel):
    status: Literal["READ", "CLOSED", "SPAM"]


class MarketplaceInquiryResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    listing_id: int
    buyer_id: int
    seller_id: int
    message: str
    contact_phone: Optional[str] = None
    status: InquiryStatus
    seller_reply: Optional[str] = None
    replied_at: Optional[datetime] = None
    created_at: datetime
    updated_at: datetime
    listing_title: Optional[str] = None


class MarketplaceListingReportCreate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    reason: str = Field(
        ...,
        min_length=5,
        max_length=500,
        description="Short reason why this listing is being reported.",
    )
    details: Optional[str] = Field(
        default=None,
        max_length=1500,
        description="Optional supporting context for marketplace moderators.",
    )


class MarketplaceListingReportResponse(BaseModel):
    id: int
    listing_id: int
    reason: str
    status: Literal["REPORTED"] = "REPORTED"
    created_at: datetime
