"""EV Service-provider API: categories, profiles, verification, discovery, listings."""

from datetime import datetime, timezone
from math import ceil
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import String, and_, cast, func, or_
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
from app.core.service_scope import (
    validate_ev_only_list,
    validate_ev_only_text,
    validate_safe_media_reference,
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
    PublicServiceProviderResponse,
    ServiceAreaCreate,
    ServiceAreaResponse,
    ServiceAreaUpdate,
    ServiceCategoryResponse,
    ServiceListingCreate,
    ServiceListingPage,
    ServiceListingResponse,
    ServiceListingUpdate,
    ServiceProviderPage,
    ServiceProviderProfileCreate,
    ServiceProviderProfileResponse,
    ServiceProviderProfileUpdate,
    SpecializationUpdate,
    VerificationResponse,
    VerificationReview,
    VerificationUpdate,
    is_quote_pricing,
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

_VERIFICATION_TO_BADGE = {
    "DRAFT": "UNVERIFIED",
    "PENDING": "PENDING",
    "APPROVED": "VERIFIED",
    "REJECTED": "REJECTED",
    "SUSPENDED": "SUSPENDED",
}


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


def _sanitize_provider_data(
    data: dict,
    *,
    existing: Optional[ServiceProviderProfile] = None,
) -> dict:
    validate_ev_only_text(
        data.get("display_name"),
        data.get("business_name"),
        data.get("bio"),
        data.get("workshop_address"),
    )
    if "skills" in data and data["skills"] is not None:
        data["skills"] = validate_ev_only_list(data["skills"])
    if "certifications" in data and data["certifications"] is not None:
        data["certifications"] = validate_ev_only_list(data["certifications"])
    if data.get("profile_image_url"):
        data["profile_image_url"] = validate_safe_media_reference(
            data["profile_image_url"], "Profile image URL"
        )
    if "portfolio_images" in data and data["portfolio_images"] is not None:
        data["portfolio_images"] = [
            validate_safe_media_reference(item, "Portfolio image")
            for item in data["portfolio_images"]
        ]

    # Sync offers_onsite <-> is_mobile cleanly
    if "offers_onsite" in data and data["offers_onsite"] is not None:
        data["is_mobile"] = bool(data["offers_onsite"])
    elif "is_mobile" in data and data["is_mobile"] is not None:
        data["offers_onsite"] = bool(data["is_mobile"])
    elif existing is None:
        data["offers_onsite"] = False
        data["is_mobile"] = False

    effective_workshop = data.get(
        "offers_workshop",
        existing.offers_workshop if existing else True,
    )
    effective_onsite = data.get(
        "offers_onsite",
        existing.offers_onsite if existing else False,
    )
    if not (effective_workshop or effective_onsite):
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "Select at least one service delivery option: workshop-based or on-site EV repair.",
        )
    return data


def _sanitize_service_listing_data(
    data: dict,
    *,
    existing: Optional[ServiceListing] = None,
) -> dict:
    validate_ev_only_text(data.get("title"), data.get("description"))
    if "supported_ev_types" in data and data["supported_ev_types"] is not None:
        data["supported_ev_types"] = validate_ev_only_list(data["supported_ev_types"])
    if "images" in data and data["images"] is not None:
        data["images"] = [
            validate_safe_media_reference(item, "Service image")
            for item in data["images"]
        ]

    if "offers_onsite" in data and data["offers_onsite"] is not None:
        data["is_mobile"] = bool(data["offers_onsite"])
    elif "is_mobile" in data and data["is_mobile"] is not None:
        data["offers_onsite"] = bool(data["is_mobile"])
    elif existing is None:
        data["offers_onsite"] = False
        data["is_mobile"] = False

    effective_workshop = data.get(
        "offers_workshop",
        existing.offers_workshop if existing else True,
    )
    effective_onsite = data.get(
        "offers_onsite",
        existing.offers_onsite if existing else False,
    )
    if not (effective_workshop or effective_onsite):
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "Service must be available at workshop, on-site, or both.",
        )
    return data


def _build_provider_filters(
    *,
    db: Session,
    category_id: Optional[int],
    category_slug: Optional[str],
    city: Optional[str],
    area: Optional[str],
    location: Optional[str],
    q: Optional[str],
    min_experience: Optional[int],
    min_price: Optional[float],
    max_price: Optional[float],
    min_rating: Optional[float],
    delivery_mode: Optional[str],
    offers_workshop: Optional[bool],
    offers_onsite: Optional[bool],
    is_mobile: Optional[bool],
    verified_only: bool,
    verification_status: Optional[str],
) -> tuple[list, bool]:
    if min_price is not None and max_price is not None and min_price > max_price:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "min_price cannot be greater than max_price.",
        )

    filters = [
        ServiceProviderProfile.is_active.is_(True),
        ServiceProviderProfile.deleted_at.is_(None),
    ]
    if verified_only:
        filters.append(ServiceProviderProfile.verification_status == "VERIFIED")
    elif verification_status:
        filters.append(ServiceProviderProfile.verification_status == verification_status)

    if category_id is not None:
        filters.append(
            ServiceProviderProfile.specialization_links.any(
                ServiceProviderSpecialization.category_id == category_id
            )
        )
    if category_slug:
        cat = (
            db.query(ServiceCategory.id)
            .filter(
                ServiceCategory.slug == category_slug.strip().lower(),
                ServiceCategory.is_active.is_(True),
            )
            .first()
        )
        if cat is None:
            return filters, True
        filters.append(
            ServiceProviderProfile.specialization_links.any(
                ServiceProviderSpecialization.category_id == cat[0]
            )
        )

    if city:
        filters.append(ServiceProviderProfile.city.ilike(f"%{city.strip()}%"))
    if area:
        filters.append(ServiceProviderProfile.area.ilike(f"%{area.strip()}%"))
    if location:
        loc_term = f"%{location.strip()}%"
        filters.append(
            or_(
                ServiceProviderProfile.city.ilike(loc_term),
                ServiceProviderProfile.area.ilike(loc_term),
                ServiceProviderProfile.areas.any(
                    or_(
                        ServiceProviderArea.city.ilike(loc_term),
                        ServiceProviderArea.area.ilike(loc_term),
                    )
                ),
            )
        )
    if min_experience is not None:
        filters.append(ServiceProviderProfile.years_experience >= min_experience)
    if min_rating is not None:
        filters.append(ServiceProviderProfile.average_rating >= min_rating)

    if delivery_mode == "workshop":
        filters.append(ServiceProviderProfile.offers_workshop.is_(True))
    elif delivery_mode == "onsite":
        filters.append(
            or_(
                ServiceProviderProfile.offers_onsite.is_(True),
                ServiceProviderProfile.is_mobile.is_(True),
            )
        )
    elif delivery_mode == "both":
        filters.append(ServiceProviderProfile.offers_workshop.is_(True))
        filters.append(
            or_(
                ServiceProviderProfile.offers_onsite.is_(True),
                ServiceProviderProfile.is_mobile.is_(True),
            )
        )
    if offers_workshop is not None:
        filters.append(ServiceProviderProfile.offers_workshop.is_(offers_workshop))
    if offers_onsite is not None:
        filters.append(ServiceProviderProfile.offers_onsite.is_(offers_onsite))
    if is_mobile is not None:
        filters.append(
            or_(
                ServiceProviderProfile.is_mobile.is_(is_mobile),
                ServiceProviderProfile.offers_onsite.is_(is_mobile),
            )
        )

    if min_price is not None or max_price is not None:
        price_conds = [
            ServiceListing.status == "ACTIVE",
            ServiceListing.deleted_at.is_(None),
            ServiceListing.price.isnot(None),
        ]
        if min_price is not None:
            price_conds.append(ServiceListing.price >= min_price)
        if max_price is not None:
            price_conds.append(ServiceListing.price <= max_price)
        filters.append(ServiceProviderProfile.listings.any(and_(*price_conds)))

    if q and q.strip():
        term = f"%{q.strip()}%"
        filters.append(
            or_(
                ServiceProviderProfile.display_name.ilike(term),
                ServiceProviderProfile.business_name.ilike(term),
                ServiceProviderProfile.bio.ilike(term),
                ServiceProviderProfile.city.ilike(term),
                ServiceProviderProfile.area.ilike(term),
                cast(ServiceProviderProfile.skills, String).ilike(term),
                cast(ServiceProviderProfile.certifications, String).ilike(term),
            )
        )

    return filters, False


# =============================================================================
# Categories
# =============================================================================
@router.get(
    "/categories",
    response_model=list[ServiceCategoryResponse],
    summary="List EV-exclusive professional service categories",
)
def list_service_categories(db: Session = Depends(get_db)):
    return (
        db.query(ServiceCategory)
        .filter(ServiceCategory.is_active.is_(True))
        .order_by(ServiceCategory.sort_order, ServiceCategory.name)
        .all()
    )


# =============================================================================
# Provider profiles & discovery
# =============================================================================
@router.get(
    "/providers",
    response_model=list[PublicServiceProviderResponse],
    summary="Discover EV service providers with multi-criteria filtering",
)
def browse_service_providers(
    category_id: Optional[int] = Query(default=None, gt=0),
    category_slug: Optional[str] = Query(default=None, max_length=80),
    city: Optional[str] = Query(default=None, max_length=100),
    area: Optional[str] = Query(default=None, max_length=120),
    location: Optional[str] = Query(default=None, max_length=120),
    q: Optional[str] = Query(default=None, max_length=120),
    min_experience: Optional[int] = Query(default=None, ge=0, le=80),
    min_price: Optional[float] = Query(default=None, ge=0),
    max_price: Optional[float] = Query(default=None, ge=0),
    min_rating: Optional[float] = Query(default=None, ge=0, le=5),
    delivery_mode: Optional[str] = Query(
        default=None,
        pattern="^(workshop|onsite|both)$",
    ),
    offers_workshop: Optional[bool] = None,
    offers_onsite: Optional[bool] = None,
    is_mobile: Optional[bool] = None,
    verified_only: bool = False,
    verification_status: Optional[str] = Query(
        default=None,
        pattern="^(UNVERIFIED|PENDING|VERIFIED|REJECTED|SUSPENDED)$",
    ),
    sort: str = Query(
        default="recommended",
        pattern="^(recommended|rating|experience|newest)$",
    ),
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
):
    filters, empty = _build_provider_filters(
        db=db,
        category_id=category_id,
        category_slug=category_slug,
        city=city,
        area=area,
        location=location,
        q=q,
        min_experience=min_experience,
        min_price=min_price,
        max_price=max_price,
        min_rating=min_rating,
        delivery_mode=delivery_mode,
        offers_workshop=offers_workshop,
        offers_onsite=offers_onsite,
        is_mobile=is_mobile,
        verified_only=verified_only,
        verification_status=verification_status,
    )
    if empty:
        return []

    query = _provider_query(db).filter(*filters)
    if sort == "rating":
        query = query.order_by(
            ServiceProviderProfile.average_rating.desc(),
            ServiceProviderProfile.reviews_count.desc(),
            ServiceProviderProfile.id.desc(),
        )
    elif sort == "experience":
        query = query.order_by(
            func.coalesce(ServiceProviderProfile.years_experience, 0).desc(),
            ServiceProviderProfile.average_rating.desc(),
            ServiceProviderProfile.id.desc(),
        )
    elif sort == "newest":
        query = query.order_by(
            ServiceProviderProfile.created_at.desc(),
            ServiceProviderProfile.id.desc(),
        )
    else:
        query = query.order_by(
            (ServiceProviderProfile.verification_status == "VERIFIED").desc(),
            ServiceProviderProfile.average_rating.desc(),
            func.coalesce(ServiceProviderProfile.years_experience, 0).desc(),
            ServiceProviderProfile.created_at.desc(),
        )
    return query.offset(offset).limit(limit).all()


@router.get(
    "/providers/verified",
    response_model=ServiceProviderPage,
    summary="Paginated public directory of verified (approved) EV service providers",
)
def browse_verified_service_providers(
    category_id: Optional[int] = Query(default=None, gt=0),
    category_slug: Optional[str] = Query(default=None, max_length=80),
    city: Optional[str] = Query(default=None, max_length=100),
    area: Optional[str] = Query(default=None, max_length=120),
    location: Optional[str] = Query(default=None, max_length=120),
    q: Optional[str] = Query(default=None, max_length=120),
    min_experience: Optional[int] = Query(default=None, ge=0, le=80),
    min_price: Optional[float] = Query(default=None, ge=0),
    max_price: Optional[float] = Query(default=None, ge=0),
    min_rating: Optional[float] = Query(default=None, ge=0, le=5),
    delivery_mode: Optional[str] = Query(
        default=None,
        pattern="^(workshop|onsite|both)$",
    ),
    sort: str = Query(
        default="recommended",
        pattern="^(recommended|rating|experience|newest)$",
    ),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=50),
    db: Session = Depends(get_db),
):
    filters, empty = _build_provider_filters(
        db=db,
        category_id=category_id,
        category_slug=category_slug,
        city=city,
        area=area,
        location=location,
        q=q,
        min_experience=min_experience,
        min_price=min_price,
        max_price=max_price,
        min_rating=min_rating,
        delivery_mode=delivery_mode,
        offers_workshop=None,
        offers_onsite=None,
        is_mobile=None,
        verified_only=True,
        verification_status="VERIFIED",
    )
    if empty:
        return {
            "items": [],
            "total": 0,
            "page": page,
            "page_size": page_size,
            "pages": 0,
        }

    total = db.query(func.count(ServiceProviderProfile.id)).filter(*filters).scalar() or 0
    query = _provider_query(db).filter(*filters)
    if sort == "rating":
        query = query.order_by(
            ServiceProviderProfile.average_rating.desc(),
            ServiceProviderProfile.reviews_count.desc(),
        )
    elif sort == "experience":
        query = query.order_by(
            func.coalesce(ServiceProviderProfile.years_experience, 0).desc(),
            ServiceProviderProfile.average_rating.desc(),
        )
    elif sort == "newest":
        query = query.order_by(ServiceProviderProfile.created_at.desc())
    else:
        query = query.order_by(
            ServiceProviderProfile.average_rating.desc(),
            func.coalesce(ServiceProviderProfile.years_experience, 0).desc(),
            ServiceProviderProfile.created_at.desc(),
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
    "/providers/me",
    response_model=ServiceProviderProfileResponse,
    summary="Get authenticated provider's profile",
)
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


@router.put(
    "/providers/me",
    response_model=ServiceProviderProfileResponse,
    summary="Create or replace authenticated provider profile",
)
@router.post(
    "/providers/apply",
    response_model=ServiceProviderProfileResponse,
    summary="Apply as an EV service provider",
)
def upsert_my_service_provider_profile(
    payload: ServiceProviderProfileCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    specialization_ids = _validate_specializations(db, payload.specialization_ids)
    raw_data = payload.model_dump(exclude={"specialization_ids", "areas"})
    data = _sanitize_provider_data(raw_data)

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


@router.patch(
    "/providers/me",
    response_model=ServiceProviderProfileResponse,
    summary="Partially update authenticated provider profile",
)
def update_my_service_provider_profile(
    payload: ServiceProviderProfileUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    provider = require_service_provider(db, current_user)
    ensure_provider_owner(provider, current_user)
    raw_data = payload.model_dump(exclude_unset=True, exclude={"specialization_ids"})
    data = _sanitize_provider_data(raw_data, existing=provider)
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
    response_model=PublicServiceProviderResponse,
    summary="Get a public EV service provider profile (private contact fields omitted)",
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


@router.get(
    "/providers/{provider_id}/listings",
    response_model=ServiceListingPage,
    summary="Get service listings offered by a specific provider",
)
def get_provider_service_listings(
    provider_id: int,
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=50),
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_optional_current_user),
):
    provider = _load_provider(db, provider_id)
    if provider is None or provider.deleted_at is not None:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND,
            "Service-provider profile not found.",
        )
    is_owner_or_admin = current_user is not None and (
        provider.user_id == current_user.id or is_platform_admin(current_user, db)
    )
    if not is_owner_or_admin and (
        not provider.is_active or provider.verification_status != "VERIFIED"
    ):
        return {
            "items": [],
            "total": 0,
            "page": page,
            "page_size": page_size,
            "pages": 0,
        }

    filters = [
        ServiceListing.provider_id == provider.id,
        ServiceListing.deleted_at.is_(None),
    ]
    if not is_owner_or_admin:
        filters.append(ServiceListing.status == "ACTIVE")

    total = db.query(func.count(ServiceListing.id)).filter(*filters).scalar() or 0
    items = (
        _service_listing_query(db)
        .filter(*filters)
        .order_by(
            func.coalesce(ServiceListing.published_at, ServiceListing.created_at).desc(),
            ServiceListing.id.desc(),
        )
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )
    return {
        "items": items,
        "total": total,
        "page": page,
        "page_size": page_size,
        "pages": ceil(total / page_size) if total else 0,
    }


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
            "Verification cannot be edited while it is pending, approved, or suspended.",
        )
    data = payload.model_dump(exclude_unset=True)
    if verification is None:
        verification = ServiceProviderVerification(
            provider_id=provider.id,
            status="DRAFT",
            **data,
        )
        db.add(verification)
        provider.verification_status = "UNVERIFIED"
    else:
        for field, value in data.items():
            setattr(verification, field, value)
        if verification.status == "REJECTED":
            verification.status = "DRAFT"
            verification.rejection_reason = None
            verification.reviewed_by = None
            verification.reviewed_at = None
            provider.verification_status = "UNVERIFIED"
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
    provider.verification_status = "PENDING"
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


def _apply_verification_review(
    *,
    db: Session,
    verification: ServiceProviderVerification,
    payload: VerificationReview,
    admin: User,
) -> VerificationResponse:
    now = datetime.now(timezone.utc)
    verification.status = payload.status
    verification.submitted_at = verification.submitted_at or now
    verification.reviewed_by = admin.id
    verification.reviewed_at = now
    verification.rejection_reason = (
        payload.rejection_reason
        if payload.status in {"REJECTED", "SUSPENDED"}
        else None
    )
    provider = db.get(ServiceProviderProfile, verification.provider_id)
    if provider is not None:
        provider.verification_status = _VERIFICATION_TO_BADGE[payload.status]
        if payload.status in {"REJECTED", "SUSPENDED"}:
            # Pause any active public service listings when a provider is rejected or suspended.
            db.query(ServiceListing).filter(
                ServiceListing.provider_id == provider.id,
                ServiceListing.status == "ACTIVE",
                ServiceListing.deleted_at.is_(None),
            ).update({"status": "PAUSED"})
    db.commit()
    db.refresh(verification)
    return verification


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
    return _apply_verification_review(
        db=db,
        verification=verification,
        payload=payload,
        admin=admin,
    )


@router.post(
    "/admin/providers/{provider_id}/review",
    response_model=VerificationResponse,
)
def review_provider_by_provider_id(
    provider_id: int,
    payload: VerificationReview,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin),
):
    provider = db.get(ServiceProviderProfile, provider_id)
    if provider is None or provider.deleted_at is not None:
        raise HTTPException(
            status.HTTP_404_NOT_FOUND,
            "Service-provider profile not found.",
        )
    verification = _get_verification(db, provider)
    if verification is None:
        verification = ServiceProviderVerification(
            provider_id=provider.id,
            status="PENDING",
            submitted_at=datetime.now(timezone.utc),
        )
        db.add(verification)
        db.flush()
    return _apply_verification_review(
        db=db,
        verification=verification,
        payload=payload,
        admin=admin,
    )


# =============================================================================
# Service listings
# =============================================================================
@router.get("/listings", response_model=ServiceListingPage)
def browse_service_listings(
    category_id: Optional[int] = Query(default=None, gt=0),
    category_slug: Optional[str] = Query(default=None, max_length=80),
    provider_id: Optional[int] = Query(default=None, gt=0),
    city: Optional[str] = Query(default=None, max_length=100),
    area: Optional[str] = Query(default=None, max_length=120),
    location: Optional[str] = Query(default=None, max_length=120),
    pricing_type: Optional[str] = Query(
        default=None,
        pattern="^(FIXED|STARTING_FROM|QUOTE_REQUIRED|HOURLY|DAILY|QUOTE)$",
    ),
    min_price: Optional[float] = Query(default=None, ge=0),
    max_price: Optional[float] = Query(default=None, ge=0),
    min_experience: Optional[int] = Query(default=None, ge=0, le=80),
    min_rating: Optional[float] = Query(default=None, ge=0, le=5),
    delivery_mode: Optional[str] = Query(
        default=None,
        pattern="^(workshop|onsite|both)$",
    ),
    offers_workshop: Optional[bool] = None,
    offers_onsite: Optional[bool] = None,
    is_mobile: Optional[bool] = None,
    q: Optional[str] = Query(default=None, max_length=120),
    sort: str = Query(
        default="newest",
        pattern="^(newest|price_asc|price_desc|rating)$",
    ),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=50),
    db: Session = Depends(get_db),
):
    if min_price is not None and max_price is not None and min_price > max_price:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "min_price cannot be greater than max_price.",
        )

    filters = [
        ServiceListing.status == "ACTIVE",
        ServiceListing.deleted_at.is_(None),
        ServiceProviderProfile.is_active.is_(True),
        ServiceProviderProfile.deleted_at.is_(None),
        ServiceProviderProfile.verification_status == "VERIFIED",
    ]
    if category_id:
        filters.append(ServiceListing.category_id == category_id)
    if category_slug:
        cat = (
            db.query(ServiceCategory.id)
            .filter(
                ServiceCategory.slug == category_slug.strip().lower(),
                ServiceCategory.is_active.is_(True),
            )
            .first()
        )
        if cat is None:
            return {
                "items": [],
                "total": 0,
                "page": page,
                "page_size": page_size,
                "pages": 0,
            }
        filters.append(ServiceListing.category_id == cat[0])
    if provider_id:
        filters.append(ServiceListing.provider_id == provider_id)
    if city:
        filters.append(ServiceListing.city.ilike(f"%{city.strip()}%"))
    if area:
        filters.append(ServiceListing.area.ilike(f"%{area.strip()}%"))
    if location:
        loc_term = f"%{location.strip()}%"
        filters.append(
            or_(
                ServiceListing.city.ilike(loc_term),
                ServiceListing.area.ilike(loc_term),
            )
        )
    if pricing_type:
        filters.append(ServiceListing.pricing_type == pricing_type)
    if min_price is not None:
        filters.append(ServiceListing.price >= min_price)
    if max_price is not None:
        filters.append(ServiceListing.price <= max_price)
    if min_experience is not None:
        filters.append(ServiceProviderProfile.years_experience >= min_experience)
    if min_rating is not None:
        filters.append(ServiceProviderProfile.average_rating >= min_rating)

    if delivery_mode == "workshop":
        filters.append(ServiceListing.offers_workshop.is_(True))
    elif delivery_mode == "onsite":
        filters.append(
            or_(
                ServiceListing.offers_onsite.is_(True),
                ServiceListing.is_mobile.is_(True),
            )
        )
    elif delivery_mode == "both":
        filters.append(ServiceListing.offers_workshop.is_(True))
        filters.append(
            or_(
                ServiceListing.offers_onsite.is_(True),
                ServiceListing.is_mobile.is_(True),
            )
        )
    if offers_workshop is not None:
        filters.append(ServiceListing.offers_workshop.is_(offers_workshop))
    if offers_onsite is not None:
        filters.append(ServiceListing.offers_onsite.is_(offers_onsite))
    if is_mobile is not None:
        filters.append(
            or_(
                ServiceListing.is_mobile.is_(is_mobile),
                ServiceListing.offers_onsite.is_(is_mobile),
            )
        )
    if q and q.strip():
        term = f"%{q.strip()}%"
        filters.append(
            or_(
                ServiceListing.title.ilike(term),
                ServiceListing.description.ilike(term),
                ServiceListing.city.ilike(term),
                ServiceListing.area.ilike(term),
                cast(ServiceListing.supported_ev_types, String).ilike(term),
                ServiceProviderProfile.display_name.ilike(term),
                ServiceProviderProfile.business_name.ilike(term),
            )
        )

    total = (
        db.query(func.count(ServiceListing.id))
        .join(ServiceListing.provider)
        .filter(*filters)
        .scalar()
        or 0
    )

    query = (
        _service_listing_query(db)
        .join(ServiceListing.provider)
        .filter(*filters)
    )
    if sort == "price_asc":
        query = query.order_by(ServiceListing.price.asc(), ServiceListing.id.asc())
    elif sort == "price_desc":
        query = query.order_by(ServiceListing.price.desc(), ServiceListing.id.desc())
    elif sort == "rating":
        query = query.order_by(
            ServiceProviderProfile.average_rating.desc(),
            ServiceListing.id.desc(),
        )
    else:
        query = query.order_by(
            func.coalesce(
                ServiceListing.published_at,
                ServiceListing.created_at,
            ).desc(),
            ServiceListing.created_at.desc(),
            ServiceListing.id.desc(),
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
    include_archived: bool = False,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    provider = require_service_provider(db, current_user)
    query = _service_listing_query(db).filter(
        ServiceListing.provider_id == provider.id
    )
    if status_filter == "ARCHIVED":
        query = query.filter(ServiceListing.status == "ARCHIVED")
    else:
        if not include_archived:
            query = query.filter(ServiceListing.deleted_at.is_(None))
        if status_filter:
            query = query.filter(ServiceListing.status == status_filter)
    return query.order_by(ServiceListing.created_at.desc(), ServiceListing.id.desc()).all()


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
    if (
        listing.status == "ACTIVE"
        and listing.deleted_at is None
        and listing.provider.is_active
        and listing.provider.deleted_at is None
        and listing.provider.verification_status == "VERIFIED"
    ):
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
    data = _sanitize_service_listing_data(payload.model_dump())
    listing = ServiceListing(
        provider_id=provider.id,
        status="DRAFT",
        **data,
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
    raw_data = payload.model_dump(exclude_unset=True)
    data = _sanitize_service_listing_data(raw_data, existing=listing)
    if "category_id" in data:
        category = db.get(ServiceCategory, data["category_id"])
        if category is None or not category.is_active:
            raise HTTPException(
                status.HTTP_404_NOT_FOUND,
                "Service category not found.",
            )
    new_pricing_type = data.get("pricing_type", listing.pricing_type)
    new_price = data.get("price", listing.price)
    if is_quote_pricing(new_pricing_type):
        data["price"] = None
    elif new_price is None:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "A price is required unless pricing_type is QUOTE or QUOTE_REQUIRED.",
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
    "/listings/{listing_id}/archive",
    response_model=ServiceListingResponse,
)
def archive_service_listing_post(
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
    return _load_service_listing(db, listing.id)


@router.post(
    "/listings/{listing_id}/publish",
    response_model=ServiceListingResponse,
)
@router.post(
    "/listings/{listing_id}/activate",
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
    if listing.provider.verification_status != "VERIFIED" or not listing.provider.is_active:
        raise HTTPException(
            status.HTTP_403_FORBIDDEN,
            "Only approved EV service providers can publish public services.",
        )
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
@router.post(
    "/listings/{listing_id}/deactivate",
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
