"""Pydantic schemas for the vehicle/parts marketplace."""

from datetime import datetime
from typing import Any, Literal, Optional

from pydantic import BaseModel, ConfigDict, Field, model_validator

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

    display_name: str = Field(..., min_length=2, max_length=120)
    bio: Optional[str] = Field(default=None, max_length=2000)
    city: Optional[str] = Field(default=None, max_length=100)
    avatar_url: Optional[str] = Field(default=None, max_length=2000)


class MarketplaceProfileCreate(MarketplaceProfileBase):
    pass


class MarketplaceProfileUpdate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    display_name: Optional[str] = Field(default=None, min_length=2, max_length=120)
    bio: Optional[str] = Field(default=None, max_length=2000)
    city: Optional[str] = Field(default=None, max_length=100)
    avatar_url: Optional[str] = Field(default=None, max_length=2000)


class MarketplaceProfileResponse(MarketplaceProfileBase):
    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: int
    created_at: datetime
    updated_at: datetime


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


class VehicleSpecBase(BaseModel):
    model_year: Optional[int] = Field(default=None, ge=1950, le=2100)
    battery_capacity_kwh: Optional[float] = Field(default=None, ge=0)
    range_km: Optional[int] = Field(default=None, ge=0)
    mileage_km: Optional[int] = Field(default=None, ge=0)
    battery_health_percent: Optional[float] = Field(default=None, ge=0, le=100)
    charging_type: Optional[str] = Field(default=None, max_length=40)
    battery_voltage_v: Optional[float] = Field(default=None, ge=0)
    motor_power_kw: Optional[float] = Field(default=None, ge=0)
    charging_time_hours: Optional[float] = Field(default=None, ge=0)
    extra_attributes: dict[str, Any] = Field(default_factory=dict)


class VehicleSpecCreate(VehicleSpecBase):
    pass


class VehicleSpecUpdate(VehicleSpecBase):
    pass


class VehicleSpecResponse(VehicleSpecBase):
    model_config = ConfigDict(from_attributes=True)

    listing_id: int


class PartSpecBase(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    part_number: Optional[str] = Field(default=None, max_length=80)
    compatibility: Optional[str] = Field(default=None, max_length=2000)
    quantity: int = Field(default=1, ge=0)
    warranty_months: Optional[int] = Field(default=None, ge=0)
    extra_attributes: dict[str, Any] = Field(default_factory=dict)


class PartSpecCreate(PartSpecBase):
    pass


class PartSpecUpdate(PartSpecBase):
    pass


class PartSpecResponse(PartSpecBase):
    model_config = ConfigDict(from_attributes=True)

    listing_id: int


class ListingImageCreate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    storage_path: str = Field(..., min_length=1, max_length=500)
    alt_text: Optional[str] = Field(default=None, max_length=200)
    mime_type: Literal["image/jpeg", "image/png", "image/webp"]
    size_bytes: int = Field(..., gt=0, le=5_242_880)
    width: Optional[int] = Field(default=None, gt=0)
    height: Optional[int] = Field(default=None, gt=0)
    sort_order: int = Field(default=0, ge=0)
    is_primary: bool = False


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


class MarketplaceListingCreate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    listing_type: MarketplaceKind
    category_id: int = Field(..., gt=0)
    title: str = Field(..., min_length=5, max_length=160)
    description: str = Field(..., min_length=20, max_length=5000)
    price: float = Field(..., ge=0)
    condition: ListingCondition
    brand: Optional[str] = Field(default=None, max_length=80)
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
    price: Optional[float] = Field(default=None, ge=0)
    condition: Optional[ListingCondition] = None
    brand: Optional[str] = Field(default=None, max_length=80)
    model: Optional[str] = Field(default=None, max_length=80)
    city: Optional[str] = Field(default=None, min_length=1, max_length=100)
    area: Optional[str] = Field(default=None, max_length=120)
    latitude: Optional[float] = Field(default=None, ge=-90, le=90)
    longitude: Optional[float] = Field(default=None, ge=-180, le=180)
    vehicle_spec: Optional[VehicleSpecUpdate] = None
    part_spec: Optional[PartSpecUpdate] = None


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

    message: str = Field(..., min_length=10, max_length=2000)
    contact_phone: Optional[str] = Field(default=None, max_length=50)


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
