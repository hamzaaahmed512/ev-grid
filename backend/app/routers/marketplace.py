"""Marketplace API: profiles, categories, listings, images, favorites, inquiries."""

from datetime import datetime, timezone
import json
from math import ceil
from typing import Any, Optional

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile, status
from sqlalchemy import func, or_
from sqlalchemy.orm import Session, joinedload, selectinload

from app.core.dependencies import get_current_user, get_optional_current_user
from app.core.marketplace_permissions import (
    ensure_listing_owner,
    ensure_profile_owner,
    get_marketplace_profile,
    is_platform_admin,
    require_marketplace_profile,
    validate_listing_image_path,
)
from app.core.marketplace_specs import (
    get_spec_fields,
    spec_object_to_dict,
    validate_spec_payload,
)
from app.database import get_db
from app.models.audit_log import AuditLog
from app.models.marketplace import (
    MarketplaceCategory,
    MarketplaceFavorite,
    MarketplaceInquiry,
    MarketplaceListing,
    MarketplaceListingImage,
    MarketplacePartSpec,
    MarketplaceProfile,
    MarketplaceVehicleSpec,
)
from app.models.user import User
from app.schemas.marketplace import (
    ListingImageCreate,
    ListingImageResponse,
    ListingImageUpdate,
    MarketplaceCategoryCreate,
    MarketplaceCategoryResponse,
    MarketplaceCategorySpecResponse,
    MarketplaceCategoryUpdate,
    MarketplaceFavoriteResponse,
    MarketplaceInquiryCreate,
    MarketplaceInquiryReply,
    MarketplaceInquiryResponse,
    MarketplaceInquiryStatusUpdate,
    MarketplaceListingCreate,
    MarketplaceListingPage,
    MarketplaceListingReportCreate,
    MarketplaceListingReportResponse,
    MarketplaceListingResponse,
    MarketplaceListingUpdate,
    MarketplaceProfileCreate,
    MarketplaceProfileResponse,
    MarketplaceProfileUpdate,
)
from app.services.marketplace_storage import (
    MAX_LISTING_IMAGE_BYTES,
    build_listing_image_storage_path,
    delete_listing_image,
    upload_listing_image,
    validate_uploaded_image,
)

router = APIRouter(prefix="/marketplace", tags=["Marketplace"])

_LISTING_RELATIONSHIPS = (
    joinedload(MarketplaceListing.category).joinedload(MarketplaceCategory.parent),
    joinedload(MarketplaceListing.vehicle_spec),
    joinedload(MarketplaceListing.part_spec),
    selectinload(MarketplaceListing.images),
)


def _require_admin(user: User, db: Session) -> None:
    if not is_platform_admin(user, db):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Administrator access is required for this operation.",
        )


def _category_fallback_slug(category: MarketplaceCategory) -> Optional[str]:
    if category.parent is not None:
        return category.parent.slug
    return None


def _get_active_category(
    db: Session,
    category_id: int,
    kind: str,
) -> MarketplaceCategory:
    category = (
        db.query(MarketplaceCategory)
        .options(joinedload(MarketplaceCategory.parent))
        .filter(
            MarketplaceCategory.id == category_id,
            MarketplaceCategory.is_active.is_(True),
        )
        .first()
    )
    if category is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Category not found.")
    if category.kind != kind:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "The selected category does not match the listing type.",
        )
    return category


def _descendant_category_ids(db: Session, root_ids: list[int]) -> list[int]:
    if not root_ids:
        return []
    rows = db.query(MarketplaceCategory.id, MarketplaceCategory.parent_id).all()
    children_map: dict[Optional[int], list[int]] = {}
    for cid, pid in rows:
        children_map.setdefault(pid, []).append(cid)

    collected: list[int] = []
    seen: set[int] = set()
    queue = list(root_ids)
    while queue:
        current = queue.pop(0)
        if current in seen:
            continue
        seen.add(current)
        collected.append(current)
        queue.extend(children_map.get(current, []))
    return collected


def _validate_listing_specs_for_publish_or_update(
    *,
    listing_type: str,
    category: MarketplaceCategory,
    spec_data: dict[str, Any],
    brand: Optional[str],
    require_complete: bool,
) -> None:
    validate_spec_payload(
        listing_type,
        category.slug,
        spec_data,
        require_complete=require_complete,
        fallback_slug=_category_fallback_slug(category),
    )
    if require_complete and listing_type == "part" and not (brand or "").strip():
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "Brand is required before publishing a part listing.",
        )


def _listing_query(db: Session):
    return db.query(MarketplaceListing).options(*_LISTING_RELATIONSHIPS)


def _load_listing(db: Session, listing_id: int) -> Optional[MarketplaceListing]:
    return _listing_query(db).filter(MarketplaceListing.id == listing_id).first()


def _visible_listing(
    db: Session,
    listing_id: int,
    user: Optional[User],
) -> MarketplaceListing:
    listing = _load_listing(db, listing_id)
    if listing is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Listing not found.")
    if listing.deleted_at is not None and listing.status != "ARCHIVED":
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Listing not found.")
    if listing.status == "ACTIVE" and listing.deleted_at is None:
        return listing
    if user is not None and (
        listing.seller_id == user.id or is_platform_admin(user, db)
    ):
        return listing
    raise HTTPException(status.HTTP_404_NOT_FOUND, "Listing not found.")


def _apply_images(
    db: Session,
    listing: MarketplaceListing,
    images: list[ListingImageCreate],
    user: User,
) -> None:
    existing = len(listing.images or [])
    if existing + len(images) > 10:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "A listing can have at most 10 images.",
        )
    seen_paths: set[str] = {image.storage_path for image in (listing.images or [])}
    primary_selected = any(image.is_primary for image in (listing.images or []))
    for image in images:
        validate_listing_image_path(
            image.storage_path,
            image.mime_type,
            user,
            listing.id,
        )
        if image.storage_path in seen_paths:
            raise HTTPException(
                status.HTTP_409_CONFLICT,
                "That image has already been added to this listing.",
            )
        seen_paths.add(image.storage_path)
        is_primary = image.is_primary and not primary_selected
        primary_selected = primary_selected or is_primary
        db.add(
            MarketplaceListingImage(
                listing_id=listing.id,
                storage_path=image.storage_path,
                alt_text=image.alt_text,
                mime_type=image.mime_type,
                size_bytes=image.size_bytes,
                width=image.width,
                height=image.height,
                sort_order=image.sort_order,
                is_primary=is_primary,
            )
        )
    if not primary_selected and not existing and images:
        db.flush()
        first = min(images, key=lambda item: item.sort_order)
        target = (
            db.query(MarketplaceListingImage)
            .filter(
                MarketplaceListingImage.listing_id == listing.id,
                MarketplaceListingImage.storage_path == first.storage_path,
            )
            .first()
        )
        if target is not None:
            target.is_primary = True


def _set_primary_image(
    db: Session,
    listing_id: int,
    image_id: int,
) -> None:
    db.query(MarketplaceListingImage).filter(
        MarketplaceListingImage.listing_id == listing_id,
        MarketplaceListingImage.id != image_id,
    ).update({"is_primary": False})
    db.query(MarketplaceListingImage).filter(
        MarketplaceListingImage.id == image_id,
        MarketplaceListingImage.listing_id == listing_id,
    ).update({"is_primary": True})


def _load_listing_image(
    db: Session,
    listing_id: int,
    image_id: int,
) -> Optional[MarketplaceListingImage]:
    return (
        db.query(MarketplaceListingImage)
        .filter(
            MarketplaceListingImage.id == image_id,
            MarketplaceListingImage.listing_id == listing_id,
        )
        .first()
    )


def _promote_replacement_image(
    db: Session,
    listing_id: int,
    exclude_image_id: Optional[int] = None,
) -> None:
    query = db.query(MarketplaceListingImage).filter(
        MarketplaceListingImage.listing_id == listing_id
    )
    if exclude_image_id is not None:
        query = query.filter(MarketplaceListingImage.id != exclude_image_id)
    replacement = query.order_by(
        MarketplaceListingImage.sort_order,
        MarketplaceListingImage.created_at,
        MarketplaceListingImage.id,
    ).first()
    if replacement is not None:
        replacement.is_primary = True


# =============================================================================
# Profiles
# =============================================================================
@router.get(
    "/profiles/me",
    response_model=MarketplaceProfileResponse,
    summary="Get current user's marketplace profile",
    responses={401: {"description": "Authentication required"}, 404: {"description": "Profile not found"}},
)
def get_my_marketplace_profile(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Return the authenticated seller's marketplace profile."""
    profile = get_marketplace_profile(db, current_user)
    if profile is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Marketplace profile not found.")
    return profile


@router.put(
    "/profiles/me",
    response_model=MarketplaceProfileResponse,
    summary="Create or replace current user's marketplace profile",
    responses={401: {"description": "Authentication required"}},
)
def upsert_my_marketplace_profile(
    payload: MarketplaceProfileCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Create a seller marketplace profile or replace its fields if one already exists."""
    profile = get_marketplace_profile(db, current_user)
    if profile is None:
        profile = MarketplaceProfile(user_id=current_user.id, **payload.model_dump())
        db.add(profile)
    else:
        for field, value in payload.model_dump().items():
            setattr(profile, field, value)
    db.commit()
    db.refresh(profile)
    return profile


@router.patch(
    "/profiles/me",
    response_model=MarketplaceProfileResponse,
    summary="Partially update current user's marketplace profile",
    responses={401: {"description": "Authentication required"}, 409: {"description": "Profile does not exist yet"}},
)
def update_my_marketplace_profile(
    payload: MarketplaceProfileUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Update one or more fields on the authenticated user's marketplace profile."""
    profile = require_marketplace_profile(db, current_user)
    ensure_profile_owner(profile, current_user)
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(profile, field, value)
    db.commit()
    db.refresh(profile)
    return profile


@router.get(
    "/profiles/{user_id}",
    response_model=MarketplaceProfileResponse,
    summary="Get a seller's public marketplace profile",
    responses={404: {"description": "Profile not found"}},
)
def get_public_marketplace_profile(
    user_id: int,
    db: Session = Depends(get_db),
):
    """Return non-sensitive public seller profile details (display name, bio, city, avatar)."""
    profile = (
        db.query(MarketplaceProfile)
        .filter(
            MarketplaceProfile.user_id == user_id,
            MarketplaceProfile.deleted_at.is_(None),
        )
        .first()
    )
    if profile is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Marketplace profile not found.")
    return profile


# =============================================================================
# Categories
# =============================================================================
@router.get(
    "/categories",
    response_model=list[MarketplaceCategoryResponse],
    summary="List active marketplace categories",
)
def list_marketplace_categories(
    kind: Optional[str] = Query(
        default=None,
        pattern="^(vehicle|part)$",
        description="Filter categories by 'vehicle' or 'part'.",
    ),
    parent_id: Optional[int] = Query(
        default=None,
        gt=0,
        description="Filter categories by parent category ID.",
    ),
    db: Session = Depends(get_db),
):
    """Return active vehicle and parts marketplace categories ordered for display."""
    query = db.query(MarketplaceCategory).filter(
        MarketplaceCategory.is_active.is_(True)
    )
    if kind:
        query = query.filter(MarketplaceCategory.kind == kind)
    if parent_id is not None:
        query = query.filter(MarketplaceCategory.parent_id == parent_id)
    return query.order_by(
        MarketplaceCategory.kind,
        MarketplaceCategory.sort_order,
        MarketplaceCategory.name,
    ).all()


@router.post(
    "/categories",
    response_model=MarketplaceCategoryResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create an extensible marketplace category",
    responses={
        400: {"description": "Invalid parent category"},
        403: {"description": "Administrator role required"},
        404: {"description": "Parent category not found"},
        409: {"description": "Category slug already exists for this kind"},
    },
)
def create_marketplace_category(
    payload: MarketplaceCategoryCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Create a new vehicle or parts category or subcategory (platform admins only)."""
    _require_admin(current_user, db)
    if payload.parent_id is not None:
        parent = (
            db.query(MarketplaceCategory)
            .filter(MarketplaceCategory.id == payload.parent_id)
            .first()
        )
        if parent is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Parent category not found.")
        if parent.kind != payload.kind:
            raise HTTPException(
                status.HTTP_400_BAD_REQUEST,
                "Parent category kind must match the new category kind.",
            )

    duplicate = (
        db.query(MarketplaceCategory)
        .filter(
            MarketplaceCategory.kind == payload.kind,
            MarketplaceCategory.slug == payload.slug,
        )
        .first()
    )
    if duplicate is not None:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "A category with this kind and slug already exists.",
        )

    category = MarketplaceCategory(**payload.model_dump())
    db.add(category)
    db.commit()
    db.refresh(category)
    return category


@router.patch(
    "/categories/{category_id}",
    response_model=MarketplaceCategoryResponse,
    summary="Update a marketplace category",
    responses={
        400: {"description": "Invalid parent category"},
        403: {"description": "Administrator role required"},
        404: {"description": "Category not found"},
    },
)
def update_marketplace_category(
    category_id: int,
    payload: MarketplaceCategoryUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Update an existing marketplace category or toggle its availability (admins only)."""
    _require_admin(current_user, db)
    category = (
        db.query(MarketplaceCategory)
        .filter(MarketplaceCategory.id == category_id)
        .first()
    )
    if category is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Category not found.")

    data = payload.model_dump(exclude_unset=True)
    if "parent_id" in data and data["parent_id"] is not None:
        if data["parent_id"] == category.id:
            raise HTTPException(
                status.HTTP_400_BAD_REQUEST,
                "A category cannot be its own parent.",
            )
        parent = (
            db.query(MarketplaceCategory)
            .filter(MarketplaceCategory.id == data["parent_id"])
            .first()
        )
        if parent is None:
            raise HTTPException(status.HTTP_404_NOT_FOUND, "Parent category not found.")
        if parent.kind != category.kind:
            raise HTTPException(
                status.HTTP_400_BAD_REQUEST,
                "Parent category kind must match the category kind.",
            )

    for field, value in data.items():
        setattr(category, field, value)
    db.commit()
    db.refresh(category)
    return category


@router.get(
    "/categories/{category_id}/spec-fields",
    response_model=MarketplaceCategorySpecResponse,
    summary="Get specification schema metadata for a category",
    responses={404: {"description": "Category not found"}},
)
def get_marketplace_category_spec_fields(
    category_id: int,
    db: Session = Depends(get_db),
):
    """Return ordered specification fields and requirement rules for the given category."""
    category = (
        db.query(MarketplaceCategory)
        .options(joinedload(MarketplaceCategory.parent))
        .filter(
            MarketplaceCategory.id == category_id,
            MarketplaceCategory.is_active.is_(True),
        )
        .first()
    )
    if category is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Category not found.")
    return {
        "category_id": category.id,
        "kind": category.kind,
        "slug": category.slug,
        "name": category.name,
        "fields": [
            field.as_dict()
            for field in get_spec_fields(
                category.kind,
                category.slug,
                fallback_slug=_category_fallback_slug(category),
            )
        ],
    }


# =============================================================================
# Listings
# =============================================================================
@router.get(
    "/listings",
    response_model=MarketplaceListingPage,
    summary="Search and browse active marketplace listings",
    responses={400: {"description": "Invalid filter combination (e.g., min_price > max_price)"}},
)
def browse_marketplace_listings(
    listing_type: Optional[str] = Query(
        default=None,
        pattern="^(vehicle|part)$",
        description="Filter by 'vehicle' or 'part'.",
    ),
    category_id: Optional[int] = Query(
        default=None,
        gt=0,
        description="Filter by category ID (includes subcategories).",
    ),
    category_slug: Optional[str] = Query(
        default=None,
        max_length=80,
        description="Filter by category slug (includes subcategories).",
    ),
    city: Optional[str] = Query(default=None, max_length=100, description="Filter by city."),
    area: Optional[str] = Query(default=None, max_length=120, description="Filter by neighborhood/area."),
    location: Optional[str] = Query(
        default=None,
        max_length=120,
        description="Match location text across city or area.",
    ),
    condition: Optional[str] = Query(
        default=None,
        pattern="^(NEW|USED|REFURBISHED|FOR_PARTS)$",
        description="Filter by item condition.",
    ),
    brand: Optional[str] = Query(default=None, max_length=80, description="Filter by brand."),
    q: Optional[str] = Query(
        default=None,
        max_length=120,
        description="Search title, brand, model, description, city, and area.",
    ),
    min_price: Optional[float] = Query(default=None, ge=0, description="Minimum price in PKR."),
    max_price: Optional[float] = Query(default=None, ge=0, description="Maximum price in PKR."),
    sort: str = Query(
        default="newest",
        pattern="^(newest|oldest|price_asc|price_desc|views)$",
        description="Sort order: newest, oldest, price_asc, price_desc, or views.",
    ),
    page: int = Query(default=1, ge=1, description="1-based page number."),
    page_size: int = Query(default=20, ge=1, le=50, description="Results per page (max 50)."),
    db: Session = Depends(get_db),
):
    """Discover published marketplace listings with search, filtering, sorting, and pagination."""
    if min_price is not None and max_price is not None and min_price > max_price:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "min_price cannot be greater than max_price.",
        )

    filters = [
        MarketplaceListing.status == "ACTIVE",
        MarketplaceListing.deleted_at.is_(None),
    ]
    if listing_type:
        filters.append(MarketplaceListing.listing_type == listing_type)
    if category_id is not None:
        filters.append(
            MarketplaceListing.category_id.in_(
                _descendant_category_ids(db, [category_id])
            )
        )
    if category_slug:
        slug_query = db.query(MarketplaceCategory.id).filter(
            MarketplaceCategory.slug == category_slug.strip().lower(),
            MarketplaceCategory.is_active.is_(True),
        )
        if listing_type:
            slug_query = slug_query.filter(MarketplaceCategory.kind == listing_type)
        root_ids = [row[0] for row in slug_query.all()]
        if not root_ids:
            return {
                "items": [],
                "total": 0,
                "page": page,
                "page_size": page_size,
                "pages": 0,
            }
        filters.append(
            MarketplaceListing.category_id.in_(
                _descendant_category_ids(db, root_ids)
            )
        )
    if city:
        filters.append(MarketplaceListing.city.ilike(f"%{city.strip()}%"))
    if area:
        filters.append(MarketplaceListing.area.ilike(f"%{area.strip()}%"))
    if location:
        loc_term = f"%{location.strip()}%"
        filters.append(
            or_(
                MarketplaceListing.city.ilike(loc_term),
                MarketplaceListing.area.ilike(loc_term),
            )
        )
    if condition:
        filters.append(MarketplaceListing.condition == condition)
    if brand:
        filters.append(MarketplaceListing.brand.ilike(f"%{brand.strip()}%"))
    if q and q.strip():
        term = f"%{q.strip()}%"
        filters.append(
            or_(
                MarketplaceListing.title.ilike(term),
                MarketplaceListing.brand.ilike(term),
                MarketplaceListing.model.ilike(term),
                MarketplaceListing.description.ilike(term),
                MarketplaceListing.city.ilike(term),
                MarketplaceListing.area.ilike(term),
            )
        )
    if min_price is not None:
        filters.append(MarketplaceListing.price >= min_price)
    if max_price is not None:
        filters.append(MarketplaceListing.price <= max_price)

    total = db.query(func.count(MarketplaceListing.id)).filter(*filters).scalar() or 0

    query = _listing_query(db).filter(*filters)
    if sort == "price_asc":
        query = query.order_by(
            MarketplaceListing.price.asc(),
            MarketplaceListing.id.asc(),
        )
    elif sort == "price_desc":
        query = query.order_by(
            MarketplaceListing.price.desc(),
            MarketplaceListing.id.desc(),
        )
    elif sort == "oldest":
        query = query.order_by(
            MarketplaceListing.created_at.asc(),
            MarketplaceListing.id.asc(),
        )
    elif sort == "views":
        query = query.order_by(
            MarketplaceListing.views_count.desc(),
            MarketplaceListing.created_at.desc(),
            MarketplaceListing.id.desc(),
        )
    else:
        query = query.order_by(
            MarketplaceListing.is_featured.desc(),
            func.coalesce(
                MarketplaceListing.published_at,
                MarketplaceListing.created_at,
            ).desc(),
            MarketplaceListing.created_at.desc(),
            MarketplaceListing.id.desc(),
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
    response_model=list[MarketplaceListingResponse],
    summary="Retrieve authenticated seller's listings",
    responses={401: {"description": "Authentication required"}},
)
def list_my_marketplace_listings(
    status_filter: Optional[str] = Query(
        default=None,
        alias="status",
        pattern="^(DRAFT|ACTIVE|PAUSED|SOLD|ARCHIVED|PENDING_REVIEW|REJECTED)$",
        description="Optional listing status filter.",
    ),
    include_archived: bool = Query(
        default=False,
        description="Include archived/soft-deleted listings when status is not specified.",
    ),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Return listings owned by the authenticated seller across their lifecycle statuses."""
    query = _listing_query(db).filter(
        MarketplaceListing.seller_id == current_user.id
    )
    if status_filter == "ARCHIVED":
        query = query.filter(MarketplaceListing.status == "ARCHIVED")
    else:
        if not include_archived:
            query = query.filter(MarketplaceListing.deleted_at.is_(None))
        if status_filter:
            query = query.filter(MarketplaceListing.status == status_filter)
    return query.order_by(
        MarketplaceListing.created_at.desc(),
        MarketplaceListing.id.desc(),
    ).all()


@router.get(
    "/listings/{listing_id}",
    response_model=MarketplaceListingResponse,
    summary="Retrieve a marketplace listing by ID",
    responses={404: {"description": "Listing not found or not publicly visible"}},
)
def get_marketplace_listing(
    listing_id: int,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_optional_current_user),
):
    """Return a single listing. Active listings are public; non-active listings require ownership or admin access."""
    listing = _visible_listing(db, listing_id, current_user)
    if (
        listing.status == "ACTIVE"
        and listing.deleted_at is None
        and (current_user is None or listing.seller_id != current_user.id)
    ):
        db.query(MarketplaceListing).filter(
            MarketplaceListing.id == listing.id
        ).update(
            {MarketplaceListing.views_count: MarketplaceListing.views_count + 1}
        )
        db.commit()
        db.refresh(listing)
    return listing


@router.post(
    "/listings",
    response_model=MarketplaceListingResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a new marketplace listing draft",
    responses={
        400: {"description": "Invalid category or specification values"},
        401: {"description": "Authentication required"},
        404: {"description": "Category not found"},
        409: {"description": "Seller marketplace profile required or duplicate image path"},
    },
)
def create_marketplace_listing(
    payload: MarketplaceListingCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Create a vehicle or parts listing in DRAFT status for the authenticated seller."""
    profile = require_marketplace_profile(db, current_user)
    category = _get_active_category(db, payload.category_id, payload.listing_type)

    if payload.listing_type == "vehicle":
        spec_data = (
            payload.vehicle_spec.model_dump(exclude_unset=True)
            if payload.vehicle_spec is not None
            else {}
        )
    else:
        spec_data = (
            payload.part_spec.model_dump(exclude_unset=True)
            if payload.part_spec is not None
            else {}
        )
    validate_spec_payload(
        payload.listing_type,
        category.slug,
        spec_data,
        require_complete=False,
        fallback_slug=_category_fallback_slug(category),
    )

    data = payload.model_dump(
        exclude={"vehicle_spec", "part_spec", "images"},
    )
    listing = MarketplaceListing(seller_id=profile.user_id, status="DRAFT", **data)
    db.add(listing)
    db.flush()

    if payload.listing_type == "vehicle" and payload.vehicle_spec is not None:
        db.add(
            MarketplaceVehicleSpec(
                listing_id=listing.id,
                **payload.vehicle_spec.model_dump(),
            )
        )
    if payload.listing_type == "part" and payload.part_spec is not None:
        db.add(
            MarketplacePartSpec(
                listing_id=listing.id,
                **payload.part_spec.model_dump(),
            )
        )
    _apply_images(db, listing, payload.images, current_user)
    db.commit()
    return _load_listing(db, listing.id)


@router.patch(
    "/listings/{listing_id}",
    response_model=MarketplaceListingResponse,
    summary="Update a marketplace listing",
    responses={
        400: {"description": "Invalid specification or category update"},
        401: {"description": "Authentication required"},
        403: {"description": "Listing ownership required"},
        404: {"description": "Listing or category not found"},
    },
)
def update_marketplace_listing(
    listing_id: int,
    payload: MarketplaceListingUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Update listing details or category-specific specifications (owner or admin only)."""
    listing = _load_listing(db, listing_id)
    if listing is None or listing.deleted_at is not None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Listing not found.")
    ensure_listing_owner(listing, current_user, db)

    data = payload.model_dump(exclude_unset=True, exclude={"vehicle_spec", "part_spec"})
    category = listing.category
    if "category_id" in data:
        category = _get_active_category(db, data["category_id"], listing.listing_type)

    if payload.vehicle_spec is not None and listing.listing_type != "vehicle":
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "Part listings cannot include vehicle specifications.",
        )
    if payload.part_spec is not None and listing.listing_type != "part":
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "Vehicle listings cannot include part specifications.",
        )

    effective_brand = data.get("brand", listing.brand)
    if listing.listing_type == "vehicle":
        merged_spec = spec_object_to_dict("vehicle", listing.vehicle_spec)
        if payload.vehicle_spec is not None:
            merged_spec.update(payload.vehicle_spec.model_dump(exclude_unset=True))
    else:
        merged_spec = spec_object_to_dict("part", listing.part_spec)
        if payload.part_spec is not None:
            merged_spec.update(payload.part_spec.model_dump(exclude_unset=True))

    if (
        payload.vehicle_spec is not None
        or payload.part_spec is not None
        or "category_id" in data
        or (listing.status == "ACTIVE" and "brand" in data)
    ):
        _validate_listing_specs_for_publish_or_update(
            listing_type=listing.listing_type,
            category=category,
            spec_data=merged_spec,
            brand=effective_brand,
            require_complete=(listing.status == "ACTIVE"),
        )

    for field, value in data.items():
        setattr(listing, field, value)

    if payload.vehicle_spec is not None:
        spec = listing.vehicle_spec or MarketplaceVehicleSpec(listing_id=listing.id)
        for field, value in payload.vehicle_spec.model_dump(exclude_unset=True).items():
            setattr(spec, field, value)
        db.add(spec)
    if payload.part_spec is not None:
        spec = listing.part_spec or MarketplacePartSpec(listing_id=listing.id)
        for field, value in payload.part_spec.model_dump(exclude_unset=True).items():
            setattr(spec, field, value)
        db.add(spec)

    db.commit()
    return _load_listing(db, listing.id)


@router.delete(
    "/listings/{listing_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete (soft-archive) a marketplace listing",
    responses={
        401: {"description": "Authentication required"},
        403: {"description": "Listing ownership required"},
        404: {"description": "Listing not found"},
    },
)
def delete_marketplace_listing(
    listing_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Archive and soft-delete a listing owned by the caller (or admin)."""
    listing = _load_listing(db, listing_id)
    if listing is None or listing.deleted_at is not None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Listing not found.")
    ensure_listing_owner(listing, current_user, db)
    listing.status = "ARCHIVED"
    listing.deleted_at = datetime.now(timezone.utc)
    db.commit()
    return None


@router.post(
    "/listings/{listing_id}/archive",
    response_model=MarketplaceListingResponse,
    summary="Archive a marketplace listing",
    responses={
        401: {"description": "Authentication required"},
        403: {"description": "Listing ownership required"},
        404: {"description": "Listing not found"},
    },
)
def archive_marketplace_listing(
    listing_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Archive and soft-delete a listing, returning the archived record."""
    listing = _load_listing(db, listing_id)
    if listing is None or listing.deleted_at is not None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Listing not found.")
    ensure_listing_owner(listing, current_user, db)
    listing.status = "ARCHIVED"
    listing.deleted_at = datetime.now(timezone.utc)
    db.commit()
    return _load_listing(db, listing.id)


@router.post(
    "/listings/{listing_id}/publish",
    response_model=MarketplaceListingResponse,
    summary="Publish (activate) a marketplace listing",
    responses={
        400: {"description": "Missing required category specifications, brand, or photographs"},
        401: {"description": "Authentication required"},
        403: {"description": "Listing ownership required"},
        404: {"description": "Listing not found"},
        409: {"description": "Listing status cannot transition to ACTIVE"},
    },
)
@router.post(
    "/listings/{listing_id}/activate",
    response_model=MarketplaceListingResponse,
    summary="Activate a marketplace listing",
    responses={
        400: {"description": "Missing required category specifications, brand, or photographs"},
        401: {"description": "Authentication required"},
        403: {"description": "Listing ownership required"},
        404: {"description": "Listing not found"},
        409: {"description": "Listing status cannot transition to ACTIVE"},
    },
)
def publish_marketplace_listing(
    listing_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Validate required category specs and images, then mark a draft or paused listing ACTIVE."""
    listing = _load_listing(db, listing_id)
    if listing is None or listing.deleted_at is not None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Listing not found.")
    ensure_listing_owner(listing, current_user, db)
    if listing.status not in {"DRAFT", "PAUSED", "REJECTED", "PENDING_REVIEW"}:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "Only draft, paused or rejected listings can be published.",
        )
    spec_obj = listing.vehicle_spec if listing.listing_type == "vehicle" else listing.part_spec
    _validate_listing_specs_for_publish_or_update(
        listing_type=listing.listing_type,
        category=listing.category,
        spec_data=spec_object_to_dict(listing.listing_type, spec_obj),
        brand=listing.brand,
        require_complete=True,
    )
    if not listing.images:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "Add at least one photograph before publishing.",
        )
    listing.status = "ACTIVE"
    listing.published_at = listing.published_at or datetime.now(timezone.utc)
    listing.sold_at = None
    db.commit()
    return _load_listing(db, listing.id)


@router.post(
    "/listings/{listing_id}/pause",
    response_model=MarketplaceListingResponse,
    summary="Pause an active marketplace listing",
    responses={
        401: {"description": "Authentication required"},
        403: {"description": "Listing ownership required"},
        404: {"description": "Listing not found"},
        409: {"description": "Only active listings can be paused"},
    },
)
def pause_marketplace_listing(
    listing_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Temporarily hide an active listing from public discovery without deleting it."""
    listing = _load_listing(db, listing_id)
    if listing is None or listing.deleted_at is not None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Listing not found.")
    ensure_listing_owner(listing, current_user, db)
    if listing.status != "ACTIVE":
        raise HTTPException(status.HTTP_409_CONFLICT, "Only active listings can be paused.")
    listing.status = "PAUSED"
    db.commit()
    return _load_listing(db, listing.id)


@router.post(
    "/listings/{listing_id}/sold",
    response_model=MarketplaceListingResponse,
    summary="Mark a marketplace listing as sold",
    responses={
        401: {"description": "Authentication required"},
        403: {"description": "Listing ownership required"},
        404: {"description": "Listing not found"},
        409: {"description": "Only active or paused listings can be marked as sold"},
    },
)
def mark_marketplace_listing_sold(
    listing_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Transition an active or paused listing to SOLD and record sold_at timestamp."""
    listing = _load_listing(db, listing_id)
    if listing is None or listing.deleted_at is not None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Listing not found.")
    ensure_listing_owner(listing, current_user, db)
    if listing.status not in {"ACTIVE", "PAUSED"}:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "Only active or paused listings can be marked as sold.",
        )
    listing.status = "SOLD"
    listing.sold_at = datetime.now(timezone.utc)
    db.commit()
    return _load_listing(db, listing.id)


# =============================================================================
# Listing images
# =============================================================================
@router.post(
    "/listings/{listing_id}/images",
    response_model=ListingImageResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Register an uploaded Supabase Storage listing image",
    responses={
        400: {"description": "Invalid path, extension, MIME type, or image limit exceeded"},
        401: {"description": "Authentication required"},
        403: {"description": "Listing ownership required"},
        404: {"description": "Listing not found"},
        409: {"description": "Image path already registered"},
    },
)
def add_marketplace_listing_image(
    listing_id: int,
    payload: ListingImageCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Validate and record metadata for a photograph uploaded to Supabase Storage."""
    listing = _load_listing(db, listing_id)
    if listing is None or listing.deleted_at is not None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Listing not found.")
    ensure_listing_owner(listing, current_user, db)
    validate_listing_image_path(
        payload.storage_path,
        payload.mime_type,
        current_user,
        listing.id,
    )
    if len(listing.images) >= 10:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "A listing can have at most 10 images.",
        )
    if any(image.storage_path == payload.storage_path for image in listing.images):
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "That image has already been added to this listing.",
        )
    image = MarketplaceListingImage(
        listing_id=listing.id,
        storage_path=payload.storage_path,
        alt_text=payload.alt_text,
        mime_type=payload.mime_type,
        size_bytes=payload.size_bytes,
        width=payload.width,
        height=payload.height,
        sort_order=payload.sort_order,
        is_primary=payload.is_primary and not any(
            item.is_primary for item in listing.images
        ),
    )
    if not any(item.is_primary for item in listing.images):
        image.is_primary = True
    db.add(image)
    db.flush()
    if image.is_primary:
        _set_primary_image(db, listing.id, image.id)
    db.commit()
    db.refresh(image)
    return image


@router.post(
    "/listings/{listing_id}/images/upload",
    response_model=ListingImageResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Upload a listing image directly to Supabase Storage",
    responses={
        400: {"description": "Invalid file type, signature, size (>5 MB), or image limit"},
        401: {"description": "Authentication required"},
        403: {"description": "Listing ownership required"},
        404: {"description": "Listing not found"},
        409: {"description": "Account Supabase provisioning incomplete"},
        502: {"description": "Supabase Storage upload failed"},
        503: {"description": "Backend Supabase Storage service credentials not configured"},
    },
)
async def upload_marketplace_listing_image(
    listing_id: int,
    file: UploadFile = File(..., description="JPEG, PNG, or WebP image file (max 5 MB)."),
    alt_text: Optional[str] = Form(default=None, max_length=200),
    sort_order: int = Form(default=0, ge=0),
    is_primary: bool = Form(default=False),
    width: Optional[int] = Form(default=None, gt=0),
    height: Optional[int] = Form(default=None, gt=0),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Validate file bytes/type/size, upload to Supabase Storage, and record image metadata."""
    listing = _load_listing(db, listing_id)
    if listing is None or listing.deleted_at is not None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Listing not found.")
    ensure_listing_owner(listing, current_user, db)
    if not current_user.supabase_uid:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "Account provisioning is incomplete. Contact support.",
        )
    if len(listing.images) >= 10:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "A listing can have at most 10 images.",
        )

    data = await file.read(MAX_LISTING_IMAGE_BYTES + 1)
    mime_type = validate_uploaded_image(data, file.content_type, file.filename)
    storage_path = build_listing_image_storage_path(
        current_user.supabase_uid,
        listing.id,
        mime_type,
    )
    upload_listing_image(storage_path, data, mime_type)

    # Promote after insertion so the unique primary-photo index stays valid.
    make_primary = is_primary or not any(item.is_primary for item in listing.images)
    image = MarketplaceListingImage(
        listing_id=listing.id,
        storage_path=storage_path,
        alt_text=alt_text.strip() if alt_text else None,
        mime_type=mime_type,
        size_bytes=len(data),
        width=width,
        height=height,
        sort_order=sort_order,
        is_primary=False,
    )
    try:
        db.add(image)
        db.flush()
        if make_primary:
            _set_primary_image(db, listing.id, image.id)
        db.commit()
    except Exception:
        db.rollback()
        delete_listing_image(storage_path)
        raise
    db.refresh(image)
    return image


@router.patch(
    "/listings/{listing_id}/images/{image_id}",
    response_model=ListingImageResponse,
    summary="Update listing image metadata or ordering",
    responses={
        401: {"description": "Authentication required"},
        403: {"description": "Listing ownership required"},
        404: {"description": "Listing or image not found"},
    },
)
def update_marketplace_listing_image(
    listing_id: int,
    image_id: int,
    payload: ListingImageUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Update alt_text, sort_order, or primary flag for a listing image."""
    listing = _load_listing(db, listing_id)
    if listing is None or listing.deleted_at is not None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Listing not found.")
    ensure_listing_owner(listing, current_user, db)
    image = _load_listing_image(db, listing.id, image_id)
    if image is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Image not found.")

    data = payload.model_dump(exclude_unset=True)
    if "alt_text" in data:
        image.alt_text = data["alt_text"]
    if "sort_order" in data:
        image.sort_order = data["sort_order"]
    if "is_primary" in data:
        if data["is_primary"]:
            _set_primary_image(db, listing.id, image.id)
        else:
            image.is_primary = False
            db.flush()
            has_primary = (
                db.query(MarketplaceListingImage)
                .filter(
                    MarketplaceListingImage.listing_id == listing.id,
                    MarketplaceListingImage.is_primary.is_(True),
                )
                .first()
            )
            if has_primary is None:
                _promote_replacement_image(db, listing.id, image.id)

    db.commit()
    db.refresh(image)
    return image


@router.post(
    "/listings/{listing_id}/images/{image_id}/primary",
    response_model=ListingImageResponse,
    summary="Set a listing image as primary",
    responses={
        401: {"description": "Authentication required"},
        403: {"description": "Listing ownership required"},
        404: {"description": "Listing or image not found"},
    },
)
def set_marketplace_listing_primary_image(
    listing_id: int,
    image_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Mark the specified image as the primary photograph for the listing."""
    listing = _load_listing(db, listing_id)
    if listing is None or listing.deleted_at is not None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Listing not found.")
    ensure_listing_owner(listing, current_user, db)
    image = _load_listing_image(db, listing.id, image_id)
    if image is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Image not found.")
    _set_primary_image(db, listing.id, image.id)
    db.commit()
    db.refresh(image)
    return image


@router.delete(
    "/listings/{listing_id}/images/{image_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Delete a listing image",
    responses={
        401: {"description": "Authentication required"},
        403: {"description": "Listing ownership required"},
        404: {"description": "Listing or image not found"},
    },
)
def delete_marketplace_listing_image(
    listing_id: int,
    image_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Remove an image from a listing, delete from Supabase Storage when configured, and promote a replacement primary."""
    listing = _load_listing(db, listing_id)
    if listing is None or listing.deleted_at is not None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Listing not found.")
    ensure_listing_owner(listing, current_user, db)
    image = _load_listing_image(db, listing.id, image_id)
    if image is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Image not found.")
    storage_path = image.storage_path
    was_primary = image.is_primary
    db.delete(image)
    db.flush()
    if was_primary:
        _promote_replacement_image(db, listing.id)
    db.commit()
    delete_listing_image(storage_path)
    return None


# =============================================================================
# Favorites
# =============================================================================
@router.get(
    "/favorites",
    response_model=list[MarketplaceFavoriteResponse],
    summary="Retrieve authenticated user's favorited listings",
    responses={401: {"description": "Authentication required"}},
)
def list_marketplace_favorites(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Return listings saved as favorites by the authenticated user (excluding deleted listings)."""
    return (
        db.query(MarketplaceFavorite)
        .join(MarketplaceFavorite.listing)
        .options(joinedload(MarketplaceFavorite.listing).options(*_LISTING_RELATIONSHIPS))
        .filter(
            MarketplaceFavorite.user_id == current_user.id,
            MarketplaceListing.deleted_at.is_(None),
        )
        .order_by(MarketplaceFavorite.created_at.desc())
        .all()
    )


@router.post(
    "/listings/{listing_id}/favorite",
    response_model=MarketplaceFavoriteResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Add a listing to favorites",
    responses={
        400: {"description": "Cannot favorite your own listing"},
        401: {"description": "Authentication required"},
        404: {"description": "Active listing not found"},
        409: {"description": "Listing is already favorited"},
    },
)
def add_marketplace_favorite(
    listing_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Save an active marketplace listing to the authenticated user's favorites."""
    listing = _load_listing(db, listing_id)
    if (
        listing is None
        or listing.deleted_at is not None
        or listing.status != "ACTIVE"
    ):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Listing not found.")
    if listing.seller_id == current_user.id:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "You cannot favourite your own listing.",
        )
    existing = db.get(MarketplaceFavorite, (current_user.id, listing.id))
    if existing is not None:
        raise HTTPException(status.HTTP_409_CONFLICT, "Listing is already a favourite.")
    favorite = MarketplaceFavorite(user_id=current_user.id, listing_id=listing.id)
    db.add(favorite)
    db.commit()
    db.refresh(favorite)
    return favorite


@router.delete(
    "/listings/{listing_id}/favorite",
    status_code=status.HTTP_204_NO_CONTENT,
    summary="Remove a listing from favorites",
    responses={
        401: {"description": "Authentication required"},
        404: {"description": "Favorite not found"},
    },
)
def remove_marketplace_favorite(
    listing_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Remove a listing from the authenticated user's favorites."""
    favorite = db.get(MarketplaceFavorite, (current_user.id, listing_id))
    if favorite is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Favourite not found.")
    db.delete(favorite)
    db.commit()
    return None


# =============================================================================
# Inquiries
# =============================================================================
def _query_inquiries(
    *,
    db: Session,
    current_user: User,
    box: str,
    status_filter: Optional[str],
    listing_id: Optional[int],
) -> list[MarketplaceInquiry]:
    query = db.query(MarketplaceInquiry).options(
        joinedload(MarketplaceInquiry.listing)
    )
    if box == "sent":
        query = query.filter(MarketplaceInquiry.buyer_id == current_user.id)
    else:
        query = query.filter(MarketplaceInquiry.seller_id == current_user.id)
    if status_filter:
        query = query.filter(MarketplaceInquiry.status == status_filter)
    if listing_id is not None:
        query = query.filter(MarketplaceInquiry.listing_id == listing_id)
    return query.order_by(MarketplaceInquiry.created_at.desc(), MarketplaceInquiry.id.desc()).all()


@router.get(
    "/inquiries",
    response_model=list[MarketplaceInquiryResponse],
    summary="Retrieve seller or buyer inquiries",
    responses={401: {"description": "Authentication required"}},
)
def list_marketplace_inquiries(
    box: str = Query(
        default="received",
        pattern="^(received|sent)$",
        description="'received' for seller inquiries or 'sent' for buyer inquiries.",
    ),
    status_filter: Optional[str] = Query(
        default=None,
        alias="status",
        pattern="^(NEW|READ|REPLIED|CLOSED|SPAM)$",
        description="Optional inquiry status filter.",
    ),
    listing_id: Optional[int] = Query(
        default=None,
        gt=0,
        description="Optional listing ID filter.",
    ),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Return inquiries received as a seller or sent as a buyer."""
    return _query_inquiries(
        db=db,
        current_user=current_user,
        box=box,
        status_filter=status_filter,
        listing_id=listing_id,
    )


@router.get(
    "/inquiries/received",
    response_model=list[MarketplaceInquiryResponse],
    summary="Retrieve inquiries received by the authenticated seller",
    responses={401: {"description": "Authentication required"}},
)
def list_seller_marketplace_inquiries(
    status_filter: Optional[str] = Query(
        default=None,
        alias="status",
        pattern="^(NEW|READ|REPLIED|CLOSED|SPAM)$",
    ),
    listing_id: Optional[int] = Query(default=None, gt=0),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Return inquiries received by the authenticated seller."""
    return _query_inquiries(
        db=db,
        current_user=current_user,
        box="received",
        status_filter=status_filter,
        listing_id=listing_id,
    )


@router.get(
    "/inquiries/sent",
    response_model=list[MarketplaceInquiryResponse],
    summary="Retrieve inquiries sent by the authenticated buyer",
    responses={401: {"description": "Authentication required"}},
)
def list_buyer_marketplace_inquiries(
    status_filter: Optional[str] = Query(
        default=None,
        alias="status",
        pattern="^(NEW|READ|REPLIED|CLOSED|SPAM)$",
    ),
    listing_id: Optional[int] = Query(default=None, gt=0),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Return inquiries sent by the authenticated buyer."""
    return _query_inquiries(
        db=db,
        current_user=current_user,
        box="sent",
        status_filter=status_filter,
        listing_id=listing_id,
    )


@router.get(
    "/inquiries/{inquiry_id}",
    response_model=MarketplaceInquiryResponse,
    summary="Retrieve a specific inquiry",
    responses={
        401: {"description": "Authentication required"},
        404: {"description": "Inquiry not found or caller is not a participant"},
    },
)
def get_marketplace_inquiry(
    inquiry_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Return an inquiry if the caller is the buyer, seller, or platform admin."""
    inquiry = (
        db.query(MarketplaceInquiry)
        .options(joinedload(MarketplaceInquiry.listing))
        .filter(MarketplaceInquiry.id == inquiry_id)
        .first()
    )
    if inquiry is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Inquiry not found.")
    if (
        inquiry.buyer_id != current_user.id
        and inquiry.seller_id != current_user.id
        and not is_platform_admin(current_user, db)
    ):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Inquiry not found.")
    return inquiry


@router.post(
    "/listings/{listing_id}/inquiries",
    response_model=MarketplaceInquiryResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Create a buyer inquiry for an active listing",
    responses={
        400: {"description": "Cannot send an inquiry about your own listing"},
        401: {"description": "Authentication required"},
        404: {"description": "Active listing not found"},
        409: {"description": "An open inquiry already exists for this listing"},
    },
)
def create_marketplace_inquiry(
    listing_id: int,
    payload: MarketplaceInquiryCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Send an inquiry to the seller of an active marketplace listing."""
    listing = _load_listing(db, listing_id)
    if (
        listing is None
        or listing.deleted_at is not None
        or listing.status != "ACTIVE"
    ):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Listing not found.")
    if listing.seller_id == current_user.id:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "You cannot send an inquiry about your own listing.",
        )
    existing = (
        db.query(MarketplaceInquiry)
        .filter(
            MarketplaceInquiry.listing_id == listing.id,
            MarketplaceInquiry.buyer_id == current_user.id,
            MarketplaceInquiry.status.notin_(["CLOSED", "SPAM"]),
        )
        .first()
    )
    if existing is not None:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "You already have an open inquiry for this listing.",
        )
    inquiry = MarketplaceInquiry(
        listing_id=listing.id,
        buyer_id=current_user.id,
        seller_id=listing.seller_id,
        message=payload.message,
        contact_phone=payload.contact_phone,
        status="NEW",
    )
    db.add(inquiry)
    db.commit()
    db.refresh(inquiry)
    return inquiry


@router.post(
    "/inquiries/{inquiry_id}/reply",
    response_model=MarketplaceInquiryResponse,
    summary="Reply to a buyer inquiry as the listing seller",
    responses={
        401: {"description": "Authentication required"},
        403: {"description": "Only the seller can reply to this inquiry"},
        404: {"description": "Inquiry not found"},
    },
)
def reply_to_marketplace_inquiry(
    inquiry_id: int,
    payload: MarketplaceInquiryReply,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Post a seller reply to an inquiry and transition its status to REPLIED."""
    inquiry = (
        db.query(MarketplaceInquiry)
        .options(joinedload(MarketplaceInquiry.listing))
        .filter(MarketplaceInquiry.id == inquiry_id)
        .first()
    )
    if inquiry is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Inquiry not found.")
    is_participant = (
        inquiry.buyer_id == current_user.id or inquiry.seller_id == current_user.id
    )
    is_admin = is_platform_admin(current_user, db)
    if not is_participant and not is_admin:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Inquiry not found.")
    if inquiry.seller_id != current_user.id and not is_admin:
        raise HTTPException(
            status.HTTP_403_FORBIDDEN,
            "Only the seller can reply to this inquiry.",
        )
    inquiry.seller_reply = payload.seller_reply
    inquiry.replied_at = datetime.now(timezone.utc)
    inquiry.status = "REPLIED"
    db.commit()
    db.refresh(inquiry)
    return inquiry


@router.patch(
    "/inquiries/{inquiry_id}/status",
    response_model=MarketplaceInquiryResponse,
    summary="Update inquiry status",
    responses={
        401: {"description": "Authentication required"},
        403: {"description": "Buyers can only close their own inquiries"},
        404: {"description": "Inquiry not found"},
    },
)
def update_marketplace_inquiry_status(
    inquiry_id: int,
    payload: MarketplaceInquiryStatusUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Update inquiry status. Sellers/admins may set READ, CLOSED, or SPAM; buyers may only set CLOSED."""
    inquiry = (
        db.query(MarketplaceInquiry)
        .options(joinedload(MarketplaceInquiry.listing))
        .filter(MarketplaceInquiry.id == inquiry_id)
        .first()
    )
    if inquiry is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Inquiry not found.")
    is_seller = inquiry.seller_id == current_user.id
    is_buyer = inquiry.buyer_id == current_user.id
    is_admin = is_platform_admin(current_user, db)
    if not (is_seller or is_buyer or is_admin):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Inquiry not found.")
    if is_buyer and not (is_seller or is_admin) and payload.status != "CLOSED":
        raise HTTPException(
            status.HTTP_403_FORBIDDEN,
            "Buyers can only close their own inquiries.",
        )
    inquiry.status = payload.status
    db.commit()
    db.refresh(inquiry)
    return inquiry


@router.post(
    "/listings/{listing_id}/report",
    response_model=MarketplaceListingReportResponse,
    status_code=status.HTTP_201_CREATED,
    summary="Report a marketplace listing for moderator review",
    responses={
        400: {"description": "Cannot report your own listing"},
        401: {"description": "Authentication required"},
        404: {"description": "Active listing not found"},
        409: {"description": "You have already reported this listing"},
    },
)
def report_marketplace_listing(
    listing_id: int,
    payload: MarketplaceListingReportCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    """Record a listing report in the moderation audit log."""
    listing = _load_listing(db, listing_id)
    if (
        listing is None
        or listing.deleted_at is not None
        or listing.status != "ACTIVE"
    ):
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Listing not found.")
    if listing.seller_id == current_user.id:
        raise HTTPException(
            status.HTTP_400_BAD_REQUEST,
            "You cannot report your own listing.",
        )

    target = f"marketplace_listing:{listing.id}"
    existing = (
        db.query(AuditLog)
        .filter(
            AuditLog.actor_id == current_user.id,
            AuditLog.action == "marketplace_listing_reported",
            AuditLog.target == target,
        )
        .first()
    )
    if existing is not None:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "You have already reported this listing.",
        )

    entry = AuditLog(
        actor_id=current_user.id,
        actor_email=current_user.email,
        action="marketplace_listing_reported",
        target=target,
        after_state=json.dumps(
            {
                "listing_id": listing.id,
                "reason": payload.reason,
                "details": payload.details,
            }
        ),
    )
    db.add(entry)
    db.commit()
    db.refresh(entry)
    return {
        "id": entry.id,
        "listing_id": listing.id,
        "reason": payload.reason,
        "status": "REPORTED",
        "created_at": entry.timestamp or datetime.now(timezone.utc),
    }
