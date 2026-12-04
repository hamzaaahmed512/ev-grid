"""Service-provider API: categories, profiles, areas, verification, listings."""

from datetime import datetime, timezone
from math import ceil
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, or_
from sqlalchemy.orm import Session, joinedload, selectinload

from app.core.dependencies import (
    get_current_user,
    get_optional_current_user,
    require_admin,
)
from app.core.marketplace_permissions import (
    ensure_provider_owner,
    ensure_service_listing_owner,
    ensure_storage_prefix,
    get_service_provider,
    is_platform_admin,
    require_service_provider,
)
from app.database import get_db
from app.models.service_marketplace import (
    ServiceCategory,
    ServiceListing,
    ServiceProviderArea,
    ServiceProviderProfile,
    ServiceProviderSpecialization,
    ServiceProviderVerification,
)
from app.models.user import User
from app.schemas.service_marketplace import (
    ServiceAreaCreate,
    ServiceAreaResponse,
    ServiceAreaUpdate,
    ServiceCategoryResponse,
    ServiceListingCreate,
    ServiceListingPage,
    ServiceListingResponse,
    ServiceListingUpdate,
    ServiceProviderProfileCreate,
    ServiceProviderProfileResponse,
    ServiceProviderProfileUpdate,
    SpecializationUpdate,
    VerificationResponse,
    VerificationReview,
    VerificationUpdate,
)

router = APIRouter(prefix="/services", tags=["Service Providers"])

_LISTING_RELATIONSHIPS = (
    joinedload(ServiceListing.category),
    joinedload(ServiceListing.provider),
)
_PROVIDER_RELATIONSHIPS = (
    selectinload(ServiceProviderProfile.specialization_links).joinedload(
        ServiceProviderSpecialization.category
    ),
    selectinload(ServiceProviderProfile.areas),
)


def _provider_query(db: Session):
    return db.query(ServiceProviderProfile).options(*_PROVIDER_RELATIONSHIPS)


def _load_provider(db: Session, provider_id: int) -> Optional[ServiceProviderProfile]:
    return (
        _provider_query(db)
        .filter(ServiceProviderProfile.id == provider_id)
        .first()
    )


def _service_listing_query(db: Session):
    return db.query(ServiceListing).options(*_LISTING_RELATIONSHIPS)


def _load_service_listing(db: Session, listing_id: int) -> Optional[ServiceListing]:
    return (
        _service_listing_query(db)
        .filter(ServiceListing.id == listing_id)
        .first()
    )


def _validate_specializations(db: Session, category_ids: list[int]) -> list[int]:
    unique_ids = list(dict.fromkeys(category_ids))
    if not unique_ids:
        return []
    found = {
        row[0]
        for row in db.query(ServiceCategory.id)
        .filter(
            ServiceCategory.id.in_(unique_ids),
            ServiceCategory.is_active.is_(True),
        )
        .all()
    }
    missing = [category_id for category_id in unique_ids if category_id not in found]
    if missing:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            f"Unknown or inactive service categories: {missing}",
        )
    return unique_ids


def _set_areas(
    db: Session,
    provider: ServiceProviderProfile,
    areas: list[ServiceAreaCreate],
) -> None:
    primary_seen = False
    seen: set[tuple[str, Optional[str]]] = set()
    for area in areas:
        key = (area.city.casefold(), (area.area or "").casefold() or None)
        if key in seen:
            raise HTTPException(
                status.HTTP_400_BAD_REQUEST,
                "Duplicate service areas are not allowed.",
            )
        seen.add(key)
        is_primary = area.is_primary and not primary_seen
        primary_seen = primary_seen or is_primary
        db.add(
            ServiceProviderArea(
                provider_id=provider.id,
                city=area.city,
                area=area.area,
                radius_km=area.radius_km,
                is_primary=is_primary,
            )
        )


def _get_verification(
    db: Session,
    provider: ServiceProviderProfile,
) -> Optional[ServiceProviderVerification]:
    return (
        db.query(ServiceProviderVerification)
        .filter(ServiceProviderVerification.provider_id == provider.id)
        .first()
    )


def _validate_document_paths(
    payload: VerificationUpdate,
    user: User,
) -> None:
    for field in (
        "identity_document_path",
        "business_document_path",
        "certification_document_path",
    ):
        value = getattr(payload, field)
        if value:
            ensure_storage_prefix(value, user, "verification")


# =============================================================================
# Categories
# =============================================================================
@router.get("/categories", response_model=list[ServiceCategoryResponse])
def list_service_categories(db: Session = Depends(get_db)):
    return (
        db.query(ServiceCategory)
        .filter(ServiceCategory.is_active.is_(True))
        .order_by(ServiceCategory.sort_order, ServiceCategory.name)
        .all()
    )


# =============================================================================
# Provider profiles
# =============================================================================
@router.get("/providers", response_model=list[ServiceProviderProfileResponse])
def browse_service_providers(
    category_id: Optional[int] = Query(default=None, gt=0),
    city: Optional[str] = Query(default=None, max_length=100),
    q: Optional[str] = Query(default=None, max_length=120),
    verified_only: bool = False,
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
):
    query = _provider_query(db).filter(
        ServiceProviderProfile.is_active.is_(True),
        ServiceProviderProfile.deleted_at.is_(None),
    )
    if verified_only:
        query = query.filter(
            ServiceProviderProfile.verification_status == "VERIFIED"
        )
    if category_id:
        query = query.filter(
            ServiceProviderProfile.specialization_links.any(
                ServiceProviderSpecialization.category_id == category_id
            )
        )
    if city:
        query = query.filter(ServiceProviderProfile.city.ilike(f"%{city.strip()}%"))
    if q:
        term = f"%{q.strip()}%"
        query = query.filter(
            or_(
                ServiceProviderProfile.display_name.ilike(term),
                ServiceProviderProfile.business_name.ilike(term),
                ServiceProviderProfile.bio.ilike(term),
            )
        )
    return (
        query.order_by(
            ServiceProviderProfile.verification_status.desc(),
            ServiceProviderProfile.created_at.desc(),
        )
        .offset(offset)
        .limit(limit)
        .all()
    )


@router.get("/providers/me", response_model=ServiceProviderProfileResponse)
def get_my_service_provider_profile(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    provider = get_service_provider(db, current_user)
    if provider is None:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND,
            "Service-provider profile not found.",
        )
    return _load_provider(db, provider.id)


@router.put("/providers/me", response_model=ServiceProviderProfileResponse)
def upsert_my_service_provider_profile(
    payload: ServiceProviderProfileCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    specialization_ids = _validate_specializations(db, payload.specialization_ids)
    data = payload.model_dump(exclude={"specialization_ids", "areas"})
    provider = get_service_provider(db, current_user)
    if provider is None:
        provider = ServiceProviderProfile(user_id=current_user.id, **data)
        db.add(provider)
        db.flush()
        for category_id in specialization_ids:
            db.add(
                ServiceProviderSpecialization(
                    provider_id=provider.id,
                    category_id=category_id,
                )
            )
        _set_areas(db, provider, payload.areas)
    else:
        for field, value in data.items():
            setattr(provider, field, value)
        db.query(ServiceProviderSpecialization).filter(
            ServiceProviderSpecialization.provider_id == provider.id
        ).delete()
        for category_id in specialization_ids:
            db.add(
                ServiceProviderSpecialization(
                    provider_id=provider.id,
                    category_id=category_id,
                )
            )
        db.query(ServiceProviderArea).filter(
            ServiceProviderArea.provider_id == provider.id
        ).delete()
        _set_areas(db, provider, payload.areas)
    db.commit()
    return _load_provider(db, provider.id)


@router.patch("/providers/me", response_model=ServiceProviderProfileResponse)
def update_my_service_provider_profile(
    payload: ServiceProviderProfileUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    provider = require_service_provider(db, current_user)
    ensure_provider_owner(provider, current_user)
    data = payload.model_dump(exclude_unset=True, exclude={"specialization_ids"})
    for field, value in data.items():
        setattr(provider, field, value)
    if payload.specialization_ids is not None:
        specialization_ids = _validate_specializations(
            db, payload.specialization_ids
        )
        db.query(ServiceProviderSpecialization).filter(
            ServiceProviderSpecialization.provider_id == provider.id
        ).delete()
        for category_id in specialization_ids:
            db.add(
                ServiceProviderSpecialization(
                    provider_id=provider.id,
                    category_id=category_id,
                )
            )
    db.commit()
    return _load_provider(db, provider.id)


@router.get(
    "/providers/{provider_id}",
    response_model=ServiceProviderProfileResponse,
)
def get_service_provider_profile(
    provider_id: int,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_optional_current_user),
):
    provider = _load_provider(db, provider_id)
    if provider is None or provider.deleted_at is not None:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND,
            "Service-provider profile not found.",
        )
    if not provider.is_active and (
        current_user is None
        or (
            provider.user_id != current_user.id
            and not is_platform_admin(current_user, db)
        )
    ):
        raise HTTPException(
            status.HTTP_404_NOT_FOUND,
            "Service-provider profile not found.",
        )
    return provider


# =============================================================================
# Specializations and service areas
# =============================================================================
@router.put(
    "/providers/me/specializations",
    response_model=ServiceProviderProfileResponse,
)
def replace_my_specializations(
    payload: SpecializationUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    provider = require_service_provider(db, current_user)
    ensure_provider_owner(provider, current_user)
    category_ids = _validate_specializations(db, payload.category_ids)
    db.query(ServiceProviderSpecialization).filter(
        ServiceProviderSpecialization.provider_id == provider.id
    ).delete()
    for category_id in category_ids:
        db.add(
            ServiceProviderSpecialization(
                provider_id=provider.id,
                category_id=category_id,
            )
        )
    db.commit()
    return _load_provider(db, provider.id)


@router.get(
    "/providers/me/areas",
    response_model=list[ServiceAreaResponse],
)
def list_my_service_areas(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    provider = require_service_provider(db, current_user)
    return (
        db.query(ServiceProviderArea)
        .filter(ServiceProviderArea.provider_id == provider.id)
        .order_by(
            ServiceProviderArea.is_primary.desc(),
            ServiceProviderArea.city,
            ServiceProviderArea.area,
        )
        .all()
    )


@router.post(
    "/providers/me/areas",
    response_model=ServiceAreaResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_my_service_area(
    payload: ServiceAreaCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    provider = require_service_provider(db, current_user)
    ensure_provider_owner(provider, current_user)
    duplicate = (
        db.query(ServiceProviderArea)
        .filter(
            ServiceProviderArea.provider_id == provider.id,
            ServiceProviderArea.city == payload.city,
            ServiceProviderArea.area.is_(None)
            if payload.area is None
            else ServiceProviderArea.area == payload.area,
        )
        .first()
    )
    if duplicate is not None:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "That service area already exists.",
        )
    if payload.is_primary:
        db.query(ServiceProviderArea).filter(
            ServiceProviderArea.provider_id == provider.id
        ).update({"is_primary": False})
    area = ServiceProviderArea(
        provider_id=provider.id,
        city=payload.city,
        area=payload.area,
        radius_km=payload.radius_km,
        is_primary=payload.is_primary,
    )
    db.add(area)
    db.commit()
    db.refresh(area)
    return area


@router.patch(
    "/providers/me/areas/{area_id}",
    response_model=ServiceAreaResponse,
)
def update_my_service_area(
    area_id: int,
    payload: ServiceAreaUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    provider = require_service_provider(db, current_user)
    ensure_provider_owner(provider, current_user)
    area = (
        db.query(ServiceProviderArea)
        .filter(
            ServiceProviderArea.id == area_id,
            ServiceProviderArea.provider_id == provider.id,
        )
        .first()
    )
    if area is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Service area not found.")
    data = payload.model_dump(exclude_unset=True)
    if data.get("is_primary"):
        db.query(ServiceProviderArea).filter(
            ServiceProviderArea.provider_id == provider.id,
            ServiceProviderArea.id != area.id,
        ).update({"is_primary": False})
    for field, value in data.items():
        setattr(area, field, value)
    db.commit()
    db.refresh(area)
    return area


@router.delete(
    "/providers/me/areas/{area_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def delete_my_service_area(
    area_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    provider = require_service_provider(db, current_user)
    ensure_provider_owner(provider, current_user)
    area = (
        db.query(ServiceProviderArea)
        .filter(
            ServiceProviderArea.id == area_id,
            ServiceProviderArea.provider_id == provider.id,
        )
        .first()
    )
    if area is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Service area not found.")
    was_primary = area.is_primary
    db.delete(area)
    db.flush()
    if was_primary:
        replacement = (
            db.query(ServiceProviderArea)
            .filter(ServiceProviderArea.provider_id == provider.id)
            .order_by(ServiceProviderArea.created_at)
            .first()
        )
        if replacement is not None:
            replacement.is_primary = True
    db.commit()
    return None


# =============================================================================
# Verification
# =============================================================================
@router.get(
    "/providers/me/verification",
    response_model=VerificationResponse,
)
def get_my_verification(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    provider = require_service_provider(db, current_user)
    verification = _get_verification(db, provider)
    if verification is None:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND,
            "Verification record not found.",
        )
    return verification


@router.put(
    "/providers/me/verification",
    response_model=VerificationResponse,
)
def upsert_my_verification(
    payload: VerificationUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    provider = require_service_provider(db, current_user)
    ensure_provider_owner(provider, current_user)
    _validate_document_paths(payload, current_user)
    verification = _get_verification(db, provider)
    if verification is not None and verification.status in {
        "PENDING",
        "APPROVED",
        "SUSPENDED",
    }:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "Verification cannot be edited while it is pending or approved.",
        )
    data = payload.model_dump(exclude_unset=True)
    if verification is None:
        verification = ServiceProviderVerification(
            provider_id=provider.id,
            status="DRAFT",
            **data,
        )
        db.add(verification)
    else:
        for field, value in data.items():
            setattr(verification, field, value)
        if verification.status == "REJECTED":
            verification.status = "DRAFT"
            verification.rejection_reason = None
            verification.reviewed_by = None
            verification.reviewed_at = None
    db.commit()
    db.refresh(verification)
    return verification


@router.post(
    "/providers/me/verification/submit",
    response_model=VerificationResponse,
)
def submit_my_verification(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    provider = require_service_provider(db, current_user)
    ensure_provider_owner(provider, current_user)
    verification = _get_verification(db, provider)
    if verification is None or not verification.identity_document_path:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "Upload an identity document before submitting verification.",
        )
    if verification.status not in {"DRAFT", "REJECTED"}:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "Verification has already been submitted.",
        )
    verification.status = "PENDING"
    verification.submitted_at = datetime.now(timezone.utc)
    verification.rejection_reason = None
    verification.reviewed_by = None
    verification.reviewed_at = None
    db.commit()
    db.refresh(verification)
    return verification


@router.get(
    "/admin/verifications",
    response_model=list[VerificationResponse],
)
def list_verifications_for_review(
    status_filter: Optional[str] = Query(
        default=None,
        alias="status",
        pattern="^(DRAFT|PENDING|APPROVED|REJECTED|SUSPENDED)$",
    ),
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    query = db.query(ServiceProviderVerification)
    if status_filter:
        query = query.filter(ServiceProviderVerification.status == status_filter)
    return query.order_by(
        ServiceProviderVerification.submitted_at.desc(),
        ServiceProviderVerification.created_at.desc(),
    ).all()


@router.post(
    "/admin/verifications/{verification_id}/review",
    response_model=VerificationResponse,
)
def review_service_provider_verification(
    verification_id: int,
    payload: VerificationReview,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    verification = db.get(ServiceProviderVerification, verification_id)
    if verification is None:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND,
            "Verification record not found.",
        )
    verification.status = payload.status
    verification.reviewed_by = admin.id
    verification.reviewed_at = datetime.now(timezone.utc)
    verification.rejection_reason = (
        payload.rejection_reason
        if payload.status in {"REJECTED", "SUSPENDED"}
        else None
    )
    db.commit()
    db.refresh(verification)
    return verification


# =============================================================================
# Service listings
# =============================================================================
@router.get("/listings", response_model=ServiceListingPage)
def browse_service_listings(
    category_id: Optional[int] = Query(default=None, gt=0),
    provider_id: Optional[int] = Query(default=None, gt=0),
    city: Optional[str] = Query(default=None, max_length=100),
    pricing_type: Optional[str] = Query(
        default=None,
        pattern="^(FIXED|HOURLY|DAILY|QUOTE)$",
    ),
    is_mobile: Optional[bool] = None,
    q: Optional[str] = Query(default=None, max_length=120),
    sort: str = Query(default="newest", pattern="^(newest|price_asc|price_desc)$"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=50),
    db: Session = Depends(get_db),
):
    query = _service_listing_query(db).filter(
        ServiceListing.status == "ACTIVE",
        ServiceListing.deleted_at.is_(None),
    )
    if category_id:
        query = query.filter(ServiceListing.category_id == category_id)
    if provider_id:
        query = query.filter(ServiceListing.provider_id == provider_id)
    if city:
        query = query.filter(ServiceListing.city.ilike(f"%{city.strip()}%"))
    if pricing_type:
        query = query.filter(ServiceListing.pricing_type == pricing_type)
    if is_mobile is not None:
        query = query.filter(ServiceListing.is_mobile.is_(is_mobile))
    if q:
        term = f"%{q.strip()}%"
        query = query.filter(
            or_(
                ServiceListing.title.ilike(term),
                ServiceListing.description.ilike(term),
                ServiceListing.city.ilike(term),
            )
        )
    total = query.order_by(None).count()
    if sort == "price_asc":
        query = query.order_by(ServiceListing.price.asc())
    elif sort == "price_desc":
        query = query.order_by(ServiceListing.price.desc())
    else:
        query = query.order_by(
            func.coalesce(
                ServiceListing.published_at,
                ServiceListing.created_at,
            ).desc(),
            ServiceListing.created_at.desc(),
        )
    items = query.offset((page - 1) * page_size).limit(page_size).all()
    return {
        "items": items,
        "total": total,
        "page": page,
        "page_size": page_size,
        "pages": ceil(total / page_size) if total else 0,
    }


@router.get(
    "/listings/mine",
    response_model=list[ServiceListingResponse],
)
def list_my_service_listings(
    status_filter: Optional[str] = Query(
        default=None,
        alias="status",
        pattern="^(DRAFT|ACTIVE|PAUSED|ARCHIVED)$",
    ),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    provider = require_service_provider(db, current_user)
    query = _service_listing_query(db).filter(
        ServiceListing.provider_id == provider.id,
        ServiceListing.deleted_at.is_(None),
    )
    if status_filter:
        query = query.filter(ServiceListing.status == status_filter)
    return query.order_by(ServiceListing.created_at.desc()).all()


@router.get(
    "/listings/{listing_id}",
    response_model=ServiceListingResponse,
)
def get_service_listing(
    listing_id: int,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_optional_current_user),
):
    listing = _load_service_listing(db, listing_id)
    if listing is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Service listing not found.")
    if listing.status == "ACTIVE" and listing.deleted_at is None:
        return listing
    if current_user is not None and (
        listing.provider.user_id == current_user.id
        or is_platform_admin(current_user, db)
    ):
        return listing
    raise HTTPException(status.HTTP_404_NOT_FOUND, "Service listing not found.")


@router.post(
    "/listings",
    response_model=ServiceListingResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_service_listing(
    payload: ServiceListingCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    provider = require_service_provider(db, current_user)
    category = db.get(ServiceCategory, payload.category_id)
    if category is None or not category.is_active:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Service category not found.")
    listing = ServiceListing(
        provider_id=provider.id,
        status="DRAFT",
        **payload.model_dump(),
    )
    db.add(listing)
    db.commit()
    return _load_service_listing(db, listing.id)


@router.patch(
    "/listings/{listing_id}",
    response_model=ServiceListingResponse,
)
def update_service_listing(
    listing_id: int,
    payload: ServiceListingUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    listing = _load_service_listing(db, listing_id)
    if listing is None or listing.deleted_at is not None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Service listing not found.")
    ensure_service_listing_owner(listing, current_user, db)
    data = payload.model_dump(exclude_unset=True)
    if "category_id" in data:
        category = db.get(ServiceCategory, data["category_id"])
        if category is None or not category.is_active:
            raise HTTPException(
                status.HTTP_404_NOT_FOUND,
                "Service category not found.",
            )
    new_pricing_type = data.get("pricing_type", listing.pricing_type)
    new_price = data.get("price", listing.price)
    if new_pricing_type == "QUOTE":
        data["price"] = None
    elif new_price is None:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "A price is required unless the pricing type is QUOTE.",
        )
    for field, value in data.items():
        setattr(listing, field, value)
    db.commit()
    return _load_service_listing(db, listing.id)


@router.delete(
    "/listings/{listing_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def archive_service_listing(
    listing_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    listing = _load_service_listing(db, listing_id)
    if listing is None or listing.deleted_at is not None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Service listing not found.")
    ensure_service_listing_owner(listing, current_user, db)
    listing.status = "ARCHIVED"
    listing.deleted_at = datetime.now(timezone.utc)
    db.commit()
    return None


@router.post(
    "/listings/{listing_id}/publish",
    response_model=ServiceListingResponse,
)
def publish_service_listing(
    listing_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    listing = _load_service_listing(db, listing_id)
    if listing is None or listing.deleted_at is not None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Service listing not found.")
    ensure_service_listing_owner(listing, current_user, db)
    if listing.status not in {"DRAFT", "PAUSED"}:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "Only draft or paused service listings can be published.",
        )
    if not listing.provider.specializations:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "Add at least one specialization before publishing.",
        )
    listing.status = "ACTIVE"
    listing.published_at = listing.published_at or datetime.now(timezone.utc)
    db.commit()
    return _load_service_listing(db, listing.id)


@router.post(
    "/listings/{listing_id}/pause",
    response_model=ServiceListingResponse,
)
def pause_service_listing(
    listing_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    listing = _load_service_listing(db, listing_id)
    if listing is None or listing.deleted_at is not None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Service listing not found.")
    ensure_service_listing_owner(listing, current_user, db)
    if listing.status != "ACTIVE":
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "Only active service listings can be paused.",
        )
    listing.status = "PAUSED"
    db.commit()
    return _load_service_listing(db, listing.id)
