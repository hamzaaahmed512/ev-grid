"""Pydantic schemas for EV service-provider profiles and service listings."""

from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, EmailStr, Field, model_validator

VerificationStatus = Literal["DRAFT", "PENDING", "APPROVED", "REJECTED", "SUSPENDED"]
ProviderBadgeStatus = Literal["UNVERIFIED", "PENDING", "VERIFIED", "REJECTED", "SUSPENDED"]
PricingType = Literal[
    "FIXED",
    "STARTING_FROM",
    "QUOTE_REQUIRED",
    "HOURLY",
    "DAILY",
    "QUOTE",
]
ServiceListingStatus = Literal["DRAFT", "ACTIVE", "PAUSED", "ARCHIVED"]


def is_quote_pricing(pricing_type: str) -> bool:
    return pricing_type in {"QUOTE", "QUOTE_REQUIRED"}


class ServiceCategoryResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    slug: str
    name: str
    description: Optional[str] = None
    icon: Optional[str] = None
    sort_order: int
    is_active: bool


class ServiceAreaCreate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    city: str = Field(..., min_length=1, max_length=100)
    area: Optional[str] = Field(default=None, max_length=120)
    radius_km: int = Field(default=10, ge=1, le=200)
    is_primary: bool = False


class ServiceAreaUpdate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    city: Optional[str] = Field(default=None, min_length=1, max_length=100)
    area: Optional[str] = Field(default=None, max_length=120)
    radius_km: Optional[int] = Field(default=None, ge=1, le=200)
    is_primary: Optional[bool] = None


class ServiceAreaResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    provider_id: int
    city: str
    area: Optional[str] = None
    radius_km: int
    is_primary: bool
    created_at: datetime


class ServiceProviderProfileCreate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    display_name: str = Field(..., min_length=2, max_length=120)
    business_name: Optional[str] = Field(default=None, max_length=160)
    bio: Optional[str] = Field(default=None, max_length=2000)
    profile_image_url: Optional[str] = Field(default=None, max_length=500)
    city: str = Field(..., min_length=1, max_length=100)
    area: Optional[str] = Field(default=None, max_length=120)
    contact_phone: Optional[str] = Field(default=None, max_length=50)
    contact_email: Optional[EmailStr] = None
    website: Optional[str] = Field(default=None, max_length=200)
    years_experience: Optional[int] = Field(default=None, ge=0, le=80)
    skills: list[str] = Field(default_factory=list, max_length=30)
    certifications: list[str] = Field(default_factory=list, max_length=20)
    workshop_address: Optional[str] = Field(default=None, max_length=500)
    workshop_hours: Optional[str] = Field(default=None, max_length=200)
    offers_workshop: bool = True
    offers_onsite: bool = False
    is_mobile: Optional[bool] = None
    portfolio_images: list[str] = Field(default_factory=list, max_length=12)
    specialization_ids: list[int] = Field(default_factory=list, max_length=12)
    areas: list[ServiceAreaCreate] = Field(default_factory=list, max_length=10)

    @model_validator(mode="after")
    def validate_delivery_options(self):
        onsite = self.offers_onsite or bool(self.is_mobile)
        if not (self.offers_workshop or onsite):
            raise ValueError(
                "Select at least one service delivery option: workshop-based or on-site EV repair."
            )
        return self


class ServiceProviderProfileUpdate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    display_name: Optional[str] = Field(default=None, min_length=2, max_length=120)
    business_name: Optional[str] = Field(default=None, max_length=160)
    bio: Optional[str] = Field(default=None, max_length=2000)
    profile_image_url: Optional[str] = Field(default=None, max_length=500)
    city: Optional[str] = Field(default=None, min_length=1, max_length=100)
    area: Optional[str] = Field(default=None, max_length=120)
    contact_phone: Optional[str] = Field(default=None, max_length=50)
    contact_email: Optional[EmailStr] = None
    website: Optional[str] = Field(default=None, max_length=200)
    years_experience: Optional[int] = Field(default=None, ge=0, le=80)
    skills: Optional[list[str]] = Field(default=None, max_length=30)
    certifications: Optional[list[str]] = Field(default=None, max_length=20)
    workshop_address: Optional[str] = Field(default=None, max_length=500)
    workshop_hours: Optional[str] = Field(default=None, max_length=200)
    offers_workshop: Optional[bool] = None
    offers_onsite: Optional[bool] = None
    is_mobile: Optional[bool] = None
    is_active: Optional[bool] = None
    portfolio_images: Optional[list[str]] = Field(default=None, max_length=12)
    specialization_ids: Optional[list[int]] = Field(default=None, max_length=12)


class ServiceProviderSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    display_name: str
    business_name: Optional[str] = None
    profile_image_url: Optional[str] = None
    city: str
    area: Optional[str] = None
    years_experience: Optional[int] = None
    offers_workshop: bool
    offers_onsite: bool
    is_mobile: bool
    average_rating: float = 0.0
    reviews_count: int = 0
    verification_status: ProviderBadgeStatus


class PublicServiceProviderResponse(BaseModel):
    """Public provider profile schema — intentionally omits private contact email/phone and user_id."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    display_name: str
    business_name: Optional[str] = None
    bio: Optional[str] = None
    profile_image_url: Optional[str] = None
    city: str
    area: Optional[str] = None
    website: Optional[str] = None
    years_experience: Optional[int] = None
    skills: list[str] = Field(default_factory=list)
    certifications: list[str] = Field(default_factory=list)
    workshop_address: Optional[str] = None
    workshop_hours: Optional[str] = None
    offers_workshop: bool
    offers_onsite: bool
    is_mobile: bool
    portfolio_images: list[str] = Field(default_factory=list)
    average_rating: float = 0.0
    reviews_count: int = 0
    verification_status: ProviderBadgeStatus
    is_active: bool
    created_at: datetime
    updated_at: datetime
    specializations: list[ServiceCategoryResponse] = Field(default_factory=list)
    areas: list[ServiceAreaResponse] = Field(default_factory=list)


class ServiceProviderProfileResponse(PublicServiceProviderResponse):
    """Full owner/admin provider profile schema including private contact details."""

    user_id: int
    contact_phone: Optional[str] = None
    contact_email: Optional[str] = None


class ServiceProviderPage(BaseModel):
    items: list[PublicServiceProviderResponse]
    total: int
    page: int
    page_size: int
    pages: int


class SpecializationUpdate(BaseModel):
    category_ids: list[int] = Field(default_factory=list, max_length=12)


class VerificationUpdate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    legal_name: Optional[str] = Field(default=None, max_length=160)
    business_registration_number: Optional[str] = Field(default=None, max_length=80)
    identity_document_path: Optional[str] = Field(default=None, max_length=500)
    business_document_path: Optional[str] = Field(default=None, max_length=500)
    certification_document_path: Optional[str] = Field(default=None, max_length=500)
    notes: Optional[str] = Field(default=None, max_length=2000)


class VerificationReview(BaseModel):
    status: Literal["APPROVED", "REJECTED", "SUSPENDED"]
    rejection_reason: Optional[str] = Field(default=None, max_length=2000)

    @model_validator(mode="after")
    def validate_rejection_reason(self):
        if self.status in {"REJECTED", "SUSPENDED"} and not self.rejection_reason:
            raise ValueError("A reason is required when rejecting or suspending verification.")
        return self


class VerificationResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    provider_id: int
    status: VerificationStatus
    legal_name: Optional[str] = None
    business_registration_number: Optional[str] = None
    identity_document_path: Optional[str] = None
    business_document_path: Optional[str] = None
    certification_document_path: Optional[str] = None
    notes: Optional[str] = None
    rejection_reason: Optional[str] = None
    submitted_at: Optional[datetime] = None
    reviewed_by: Optional[int] = None
    reviewed_at: Optional[datetime] = None
    created_at: datetime
    updated_at: datetime


class ServiceListingCreate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    category_id: int = Field(..., gt=0)
    title: str = Field(..., min_length=5, max_length=160)
    description: str = Field(..., min_length=20, max_length=5000)
    supported_ev_types: list[str] = Field(default_factory=list, max_length=12)
    pricing_type: PricingType = "FIXED"
    price: Optional[float] = Field(default=None, ge=0)
    duration_minutes: Optional[int] = Field(default=None, gt=0)
    offers_workshop: bool = True
    offers_onsite: bool = False
    is_mobile: Optional[bool] = None
    images: list[str] = Field(default_factory=list, max_length=10)
    city: str = Field(..., min_length=1, max_length=100)
    area: Optional[str] = Field(default=None, max_length=120)
    latitude: Optional[float] = Field(default=None, ge=-90, le=90)
    longitude: Optional[float] = Field(default=None, ge=-180, le=180)

    @model_validator(mode="after")
    def validate_price_and_delivery(self):
        if not is_quote_pricing(self.pricing_type) and self.price is None:
            raise ValueError("A price is required unless pricing_type is QUOTE or QUOTE_REQUIRED.")
        if is_quote_pricing(self.pricing_type):
            self.price = None
        onsite = self.offers_onsite or bool(self.is_mobile)
        if not (self.offers_workshop or onsite):
            raise ValueError("Service must be available at workshop, on-site, or both.")
        return self


class ServiceListingUpdate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    category_id: Optional[int] = Field(default=None, gt=0)
    title: Optional[str] = Field(default=None, min_length=5, max_length=160)
    description: Optional[str] = Field(default=None, min_length=20, max_length=5000)
    supported_ev_types: Optional[list[str]] = Field(default=None, max_length=12)
    pricing_type: Optional[PricingType] = None
    price: Optional[float] = Field(default=None, ge=0)
    duration_minutes: Optional[int] = Field(default=None, gt=0)
    offers_workshop: Optional[bool] = None
    offers_onsite: Optional[bool] = None
    is_mobile: Optional[bool] = None
    images: Optional[list[str]] = Field(default=None, max_length=10)
    city: Optional[str] = Field(default=None, min_length=1, max_length=100)
    area: Optional[str] = Field(default=None, max_length=120)
    latitude: Optional[float] = Field(default=None, ge=-90, le=90)
    longitude: Optional[float] = Field(default=None, ge=-180, le=180)


class ServiceListingResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    provider_id: int
    category_id: int
    title: str
    description: str
    supported_ev_types: list[str] = Field(default_factory=list)
    pricing_type: PricingType
    price: Optional[float] = None
    currency: str
    duration_minutes: Optional[int] = None
    offers_workshop: bool
    offers_onsite: bool
    is_mobile: bool
    images: list[str] = Field(default_factory=list)
    city: str
    area: Optional[str] = None
    latitude: Optional[float] = None
    longitude: Optional[float] = None
    status: ServiceListingStatus
    published_at: Optional[datetime] = None
    created_at: datetime
    updated_at: datetime
    category: Optional[ServiceCategoryResponse] = None
    provider: Optional[ServiceProviderSummary] = None


class ServiceListingPage(BaseModel):
    items: list[ServiceListingResponse]
    total: int
    page: int
    page_size: int
    pages: int
