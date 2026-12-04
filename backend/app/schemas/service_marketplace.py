"""Pydantic schemas for EV service-provider profiles and service listings."""

from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, EmailStr, Field, model_validator

VerificationStatus = Literal["DRAFT", "PENDING", "APPROVED", "REJECTED", "SUSPENDED"]
ProviderBadgeStatus = Literal["UNVERIFIED", "PENDING", "VERIFIED", "REJECTED", "SUSPENDED"]
PricingType = Literal["FIXED", "HOURLY", "DAILY", "QUOTE"]
ServiceListingStatus = Literal["DRAFT", "ACTIVE", "PAUSED", "ARCHIVED"]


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
    city: str = Field(..., min_length=1, max_length=100)
    area: Optional[str] = Field(default=None, max_length=120)
    contact_phone: Optional[str] = Field(default=None, max_length=50)
    contact_email: Optional[EmailStr] = None
    website: Optional[str] = Field(default=None, max_length=200)
    years_experience: Optional[int] = Field(default=None, ge=0, le=80)
    is_mobile: bool = False
    specialization_ids: list[int] = Field(default_factory=list, max_length=12)
    areas: list[ServiceAreaCreate] = Field(default_factory=list, max_length=10)


class ServiceProviderProfileUpdate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    display_name: Optional[str] = Field(default=None, min_length=2, max_length=120)
    business_name: Optional[str] = Field(default=None, max_length=160)
    bio: Optional[str] = Field(default=None, max_length=2000)
    city: Optional[str] = Field(default=None, min_length=1, max_length=100)
    area: Optional[str] = Field(default=None, max_length=120)
    contact_phone: Optional[str] = Field(default=None, max_length=50)
    contact_email: Optional[EmailStr] = None
    website: Optional[str] = Field(default=None, max_length=200)
    years_experience: Optional[int] = Field(default=None, ge=0, le=80)
    is_mobile: Optional[bool] = None
    is_active: Optional[bool] = None
    specialization_ids: Optional[list[int]] = Field(default=None, max_length=12)


class ServiceProviderSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    display_name: str
    city: str
    area: Optional[str] = None
    is_mobile: bool
    verification_status: ProviderBadgeStatus


class ServiceProviderProfileResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: int
    display_name: str
    business_name: Optional[str] = None
    bio: Optional[str] = None
    city: str
    area: Optional[str] = None
    contact_phone: Optional[str] = None
    contact_email: Optional[str] = None
    website: Optional[str] = None
    years_experience: Optional[int] = None
    is_mobile: bool
    verification_status: ProviderBadgeStatus
    is_active: bool
    created_at: datetime
    updated_at: datetime
    specializations: list[ServiceCategoryResponse] = Field(default_factory=list)
    areas: list[ServiceAreaResponse] = Field(default_factory=list)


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
    pricing_type: PricingType = "FIXED"
    price: Optional[float] = Field(default=None, ge=0)
    duration_minutes: Optional[int] = Field(default=None, gt=0)
    is_mobile: bool = False
    city: str = Field(..., min_length=1, max_length=100)
    area: Optional[str] = Field(default=None, max_length=120)
    latitude: Optional[float] = Field(default=None, ge=-90, le=90)
    longitude: Optional[float] = Field(default=None, ge=-180, le=180)

    @model_validator(mode="after")
    def validate_price(self):
        if self.pricing_type != "QUOTE" and self.price is None:
            raise ValueError("A price is required unless the pricing type is QUOTE.")
        return self


class ServiceListingUpdate(BaseModel):
    model_config = ConfigDict(str_strip_whitespace=True)

    category_id: Optional[int] = Field(default=None, gt=0)
    title: Optional[str] = Field(default=None, min_length=5, max_length=160)
    description: Optional[str] = Field(default=None, min_length=20, max_length=5000)
    pricing_type: Optional[PricingType] = None
    price: Optional[float] = Field(default=None, ge=0)
    duration_minutes: Optional[int] = Field(default=None, gt=0)
    is_mobile: Optional[bool] = None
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
    pricing_type: PricingType
    price: Optional[float] = None
    currency: str
    duration_minutes: Optional[int] = None
    is_mobile: bool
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
