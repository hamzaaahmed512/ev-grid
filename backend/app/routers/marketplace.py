"""Marketplace API: profiles, categories, listings, images, favorites, inquiries."""

from datetime import datetime, timezone
from math import ceil
from typing import Optional

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, or_
from sqlalchemy.orm import Session, joinedload, selectinload

from app.core.dependencies import get_current_user, get_optional_current_user
from app.core.marketplace_permissions import (
    ensure_listing_owner,
    ensure_profile_owner,
    ensure_storage_prefix,
    get_marketplace_profile,
    is_platform_admin,
    require_marketplace_profile,
)
from app.database import get_db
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
    MarketplaceCategoryResponse,
    MarketplaceFavoriteResponse,
    MarketplaceInquiryCreate,
    MarketplaceInquiryReply,
    MarketplaceInquiryResponse,
    MarketplaceInquiryStatusUpdate,
    MarketplaceListingCreate,
    MarketplaceListingPage,
    MarketplaceListingResponse,
    MarketplaceListingUpdate,
    MarketplaceProfileCreate,
    MarketplaceProfileResponse,
    MarketplaceProfileUpdate,
    PartSpecCreate,
    PartSpecUpdate,
    VehicleSpecCreate,
    VehicleSpecUpdate,
)

router = APIRouter(prefix="/marketplace", tags=["Marketplace"])

_LISTING_RELATIONSHIPS = (
    joinedload(MarketplaceListing.category),
    joinedload(MarketplaceListing.vehicle_spec),
    joinedload(MarketplaceListing.part_spec),
    selectinload(MarketplaceListing.images),
)


def _get_active_category(
    db: Session,
    category_id: int,
    kind: str,
) -> MarketplaceCategory:
    category = (
        db.query(MarketplaceCategory)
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
        ensure_storage_prefix(image.storage_path, user, str(listing.id))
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


# =============================================================================
# Profiles
# =============================================================================
@router.get("/profiles/me", response_model=MarketplaceProfileResponse)
def get_my_marketplace_profile(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    profile = get_marketplace_profile(db, current_user)
    if profile is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Marketplace profile not found.")
    return profile


@router.put("/profiles/me", response_model=MarketplaceProfileResponse)
def upsert_my_marketplace_profile(
    payload: MarketplaceProfileCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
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


@router.patch("/profiles/me", response_model=MarketplaceProfileResponse)
def update_my_marketplace_profile(
    payload: MarketplaceProfileUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    profile = require_marketplace_profile(db, current_user)
    ensure_profile_owner(profile, current_user)
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(profile, field, value)
    db.commit()
    db.refresh(profile)
    return profile


@router.get("/profiles/{user_id}", response_model=MarketplaceProfileResponse)
def get_public_marketplace_profile(
    user_id: int,
    db: Session = Depends(get_db),
):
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
@router.get("/categories", response_model=list[MarketplaceCategoryResponse])
def list_marketplace_categories(
    kind: Optional[str] = Query(default=None, pattern="^(vehicle|part)$"),
    db: Session = Depends(get_db),
):
    query = db.query(MarketplaceCategory).filter(
        MarketplaceCategory.is_active.is_(True)
    )
    if kind:
        query = query.filter(MarketplaceCategory.kind == kind)
    return query.order_by(
        MarketplaceCategory.kind,
        MarketplaceCategory.sort_order,
        MarketplaceCategory.name,
    ).all()


# =============================================================================
# Listings
# =============================================================================
@router.get("/listings", response_model=MarketplaceListingPage)
def browse_marketplace_listings(
    listing_type: Optional[str] = Query(default=None, pattern="^(vehicle|part)$"),
    category_id: Optional[int] = Query(default=None, gt=0),
    city: Optional[str] = Query(default=None, max_length=100),
    condition: Optional[str] = Query(
        default=None,
        pattern="^(NEW|USED|REFURBISHED|FOR_PARTS)$",
    ),
    brand: Optional[str] = Query(default=None, max_length=80),
    q: Optional[str] = Query(default=None, max_length=120),
    min_price: Optional[float] = Query(default=None, ge=0),
    max_price: Optional[float] = Query(default=None, ge=0),
    sort: str = Query(default="newest", pattern="^(newest|price_asc|price_desc)$"),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=20, ge=1, le=50),
    db: Session = Depends(get_db),
):
    query = _listing_query(db).filter(
        MarketplaceListing.status == "ACTIVE",
        MarketplaceListing.deleted_at.is_(None),
    )
    if listing_type:
        query = query.filter(MarketplaceListing.listing_type == listing_type)
    if category_id:
        child_ids = [
            row[0]
            for row in db.query(MarketplaceCategory.id)
            .filter(MarketplaceCategory.parent_id == category_id)
            .all()
        ]
        query = query.filter(
            MarketplaceListing.category_id.in_([category_id, *child_ids])
        )
    if city:
        query = query.filter(MarketplaceListing.city.ilike(f"%{city.strip()}%"))
    if condition:
        query = query.filter(MarketplaceListing.condition == condition)
    if brand:
        query = query.filter(MarketplaceListing.brand.ilike(f"%{brand.strip()}%"))
    if q:
        term = f"%{q.strip()}%"
        query = query.filter(
            or_(
                MarketplaceListing.title.ilike(term),
                MarketplaceListing.brand.ilike(term),
                MarketplaceListing.model.ilike(term),
                MarketplaceListing.description.ilike(term),
            )
        )
    if min_price is not None:
        query = query.filter(MarketplaceListing.price >= min_price)
    if max_price is not None:
        query = query.filter(MarketplaceListing.price <= max_price)

    total = query.order_by(None).count()
    if sort == "price_asc":
        query = query.order_by(MarketplaceListing.price.asc())
    elif sort == "price_desc":
        query = query.order_by(MarketplaceListing.price.desc())
    else:
        query = query.order_by(
            MarketplaceListing.is_featured.desc(),
            func.coalesce(
                MarketplaceListing.published_at,
                MarketplaceListing.created_at,
            ).desc(),
            MarketplaceListing.created_at.desc(),
        )

    items = query.offset((page - 1) * page_size).limit(page_size).all()
    return {
        "items": items,
        "total": total,
        "page": page,
        "page_size": page_size,
        "pages": ceil(total / page_size) if total else 0,
    }


@router.get("/listings/mine", response_model=list[MarketplaceListingResponse])
def list_my_marketplace_listings(
    status_filter: Optional[str] = Query(
        default=None,
        alias="status",
        pattern="^(DRAFT|ACTIVE|PAUSED|SOLD|ARCHIVED|PENDING_REVIEW|REJECTED)$",
    ),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    query = _listing_query(db).filter(
        MarketplaceListing.seller_id == current_user.id,
        MarketplaceListing.deleted_at.is_(None),
    )
    if status_filter:
        query = query.filter(MarketplaceListing.status == status_filter)
    return query.order_by(MarketplaceListing.created_at.desc()).all()


@router.get("/listings/{listing_id}", response_model=MarketplaceListingResponse)
def get_marketplace_listing(
    listing_id: int,
    db: Session = Depends(get_db),
    current_user: Optional[User] = Depends(get_optional_current_user),
):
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
)
def create_marketplace_listing(
    payload: MarketplaceListingCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    profile = require_marketplace_profile(db, current_user)
    _get_active_category(db, payload.category_id, payload.listing_type)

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


@router.patch("/listings/{listing_id}", response_model=MarketplaceListingResponse)
def update_marketplace_listing(
    listing_id: int,
    payload: MarketplaceListingUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    listing = _load_listing(db, listing_id)
    if listing is None or listing.deleted_at is not None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Listing not found.")
    ensure_listing_owner(listing, current_user, db)

    data = payload.model_dump(exclude_unset=True, exclude={"vehicle_spec", "part_spec"})
    if "category_id" in data:
        _get_active_category(db, data["category_id"], listing.listing_type)
    for field, value in data.items():
        setattr(listing, field, value)

    if payload.vehicle_spec is not None:
        if listing.listing_type != "vehicle":
            raise HTTPException(
                status.HTTP_400_BAD_REQUEST,
                "Part listings cannot include vehicle specifications.",
            )
        spec = listing.vehicle_spec or MarketplaceVehicleSpec(listing_id=listing.id)
        for field, value in payload.vehicle_spec.model_dump(exclude_unset=True).items():
            setattr(spec, field, value)
        db.add(spec)
    if payload.part_spec is not None:
        if listing.listing_type != "part":
            raise HTTPException(
                status.HTTP_400_BAD_REQUEST,
                "Vehicle listings cannot include part specifications.",
            )
        spec = listing.part_spec or MarketplacePartSpec(listing_id=listing.id)
        for field, value in payload.part_spec.model_dump(exclude_unset=True).items():
            setattr(spec, field, value)
        db.add(spec)

    db.commit()
    return _load_listing(db, listing.id)


@router.delete("/listings/{listing_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_marketplace_listing(
    listing_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    listing = _load_listing(db, listing_id)
    if listing is None or listing.deleted_at is not None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Listing not found.")
    ensure_listing_owner(listing, current_user, db)
    listing.status = "ARCHIVED"
    listing.deleted_at = datetime.now(timezone.utc)
    db.commit()
    return None


@router.post(
    "/listings/{listing_id}/publish",
    response_model=MarketplaceListingResponse,
)
def publish_marketplace_listing(
    listing_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    listing = _load_listing(db, listing_id)
    if listing is None or listing.deleted_at is not None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Listing not found.")
    ensure_listing_owner(listing, current_user, db)
    if listing.status not in {"DRAFT", "PAUSED", "REJECTED", "PENDING_REVIEW"}:
        raise HTTPException(
            status.HTTP_409_CONFLICT,
            "Only draft, paused or rejected listings can be published.",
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
)
def pause_marketplace_listing(
    listing_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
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
)
def mark_marketplace_listing_sold(
    listing_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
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
)
def add_marketplace_listing_image(
    listing_id: int,
    payload: ListingImageCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    listing = _load_listing(db, listing_id)
    if listing is None or listing.deleted_at is not None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Listing not found.")
    ensure_listing_owner(listing, current_user, db)
    ensure_storage_prefix(payload.storage_path, current_user, str(listing.id))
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


@router.delete(
    "/listings/{listing_id}/images/{image_id}",
    status_code=status.HTTP_204_NO_CONTENT,
)
def delete_marketplace_listing_image(
    listing_id: int,
    image_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    listing = _load_listing(db, listing_id)
    if listing is None or listing.deleted_at is not None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Listing not found.")
    ensure_listing_owner(listing, current_user, db)
    image = (
        db.query(MarketplaceListingImage)
        .filter(
            MarketplaceListingImage.id == image_id,
            MarketplaceListingImage.listing_id == listing.id,
        )
        .first()
    )
    if image is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Image not found.")
    was_primary = image.is_primary
    db.delete(image)
    db.flush()
    if was_primary:
        replacement = (
            db.query(MarketplaceListingImage)
            .filter(MarketplaceListingImage.listing_id == listing.id)
            .order_by(
                MarketplaceListingImage.sort_order,
                MarketplaceListingImage.created_at,
            )
            .first()
        )
        if replacement is not None:
            replacement.is_primary = True
    db.commit()
    return None


# =============================================================================
# Favorites
# =============================================================================
@router.get("/favorites", response_model=list[MarketplaceFavoriteResponse])
def list_marketplace_favorites(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    return (
        db.query(MarketplaceFavorite)
        .options(joinedload(MarketplaceFavorite.listing).options(*_LISTING_RELATIONSHIPS))
        .filter(MarketplaceFavorite.user_id == current_user.id)
        .order_by(MarketplaceFavorite.created_at.desc())
        .all()
    )


@router.post(
    "/listings/{listing_id}/favorite",
    response_model=MarketplaceFavoriteResponse,
    status_code=status.HTTP_201_CREATED,
)
def add_marketplace_favorite(
    listing_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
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
)
def remove_marketplace_favorite(
    listing_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    favorite = db.get(MarketplaceFavorite, (current_user.id, listing_id))
    if favorite is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Favourite not found.")
    db.delete(favorite)
    db.commit()
    return None


# =============================================================================
# Inquiries
# =============================================================================
@router.get("/inquiries", response_model=list[MarketplaceInquiryResponse])
def list_marketplace_inquiries(
    box: str = Query(default="received", pattern="^(received|sent)$"),
    status_filter: Optional[str] = Query(
        default=None,
        alias="status",
        pattern="^(NEW|READ|REPLIED|CLOSED|SPAM)$",
    ),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    query = db.query(MarketplaceInquiry).options(
        joinedload(MarketplaceInquiry.listing)
    )
    if box == "sent":
        query = query.filter(MarketplaceInquiry.buyer_id == current_user.id)
    else:
        query = query.filter(MarketplaceInquiry.seller_id == current_user.id)
    if status_filter:
        query = query.filter(MarketplaceInquiry.status == status_filter)
    return query.order_by(MarketplaceInquiry.created_at.desc()).all()


@router.get(
    "/inquiries/{inquiry_id}",
    response_model=MarketplaceInquiryResponse,
)
def get_marketplace_inquiry(
    inquiry_id: int,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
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
)
def create_marketplace_inquiry(
    listing_id: int,
    payload: MarketplaceInquiryCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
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
)
def reply_to_marketplace_inquiry(
    inquiry_id: int,
    payload: MarketplaceInquiryReply,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    inquiry = (
        db.query(MarketplaceInquiry)
        .options(joinedload(MarketplaceInquiry.listing))
        .filter(MarketplaceInquiry.id == inquiry_id)
        .first()
    )
    if inquiry is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Inquiry not found.")
    if inquiry.seller_id != current_user.id and not is_platform_admin(current_user, db):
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
)
def update_marketplace_inquiry_status(
    inquiry_id: int,
    payload: MarketplaceInquiryStatusUpdate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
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
