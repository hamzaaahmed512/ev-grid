"""Authorization helpers shared by marketplace and service-provider routers.

Every helper is enforced on the server. Frontend checks are never trusted as
the source of authorization.
"""

from typing import Optional

from fastapi import HTTPException, status
from sqlalchemy.orm import Session

from app.core.dependencies import approved_roles
from app.models.marketplace import MarketplaceListing, MarketplaceProfile
from app.models.service_marketplace import (
    ServiceListing,
    ServiceProviderProfile,
)
from app.models.user import User


def is_platform_admin(user: User, db: Session) -> bool:
    return "admin" in approved_roles(user, db)


def ensure_profile_owner(profile: MarketplaceProfile, user: User) -> None:
    if profile.user_id != user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not own this marketplace profile.",
        )


def ensure_listing_owner(listing: MarketplaceListing, user: User, db: Session) -> None:
    if listing.seller_id != user.id and not is_platform_admin(user, db):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not own this marketplace listing.",
        )


def ensure_provider_owner(provider: ServiceProviderProfile, user: User) -> None:
    if provider.user_id != user.id:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not own this service-provider profile.",
        )


def ensure_service_listing_owner(
    listing: ServiceListing,
    user: User,
    db: Session,
) -> None:
    if listing.provider.user_id != user.id and not is_platform_admin(user, db):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="You do not own this service listing.",
        )


def get_marketplace_profile(
    db: Session,
    user: User,
) -> Optional[MarketplaceProfile]:
    return (
        db.query(MarketplaceProfile)
        .filter(
            MarketplaceProfile.user_id == user.id,
            MarketplaceProfile.deleted_at.is_(None),
        )
        .first()
    )


def require_marketplace_profile(db: Session, user: User) -> MarketplaceProfile:
    profile = get_marketplace_profile(db, user)
    if profile is None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Create your marketplace profile before listing an item.",
        )
    return profile


def get_service_provider(
    db: Session,
    user: User,
) -> Optional[ServiceProviderProfile]:
    return (
        db.query(ServiceProviderProfile)
        .filter(
            ServiceProviderProfile.user_id == user.id,
            ServiceProviderProfile.deleted_at.is_(None),
        )
        .first()
    )


def require_service_provider(db: Session, user: User) -> ServiceProviderProfile:
    provider = get_service_provider(db, user)
    if provider is None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Create your service-provider profile first.",
        )
    return provider


def ensure_storage_prefix(path: str, user: User, folder: str) -> None:
    """Require uploads to live under the caller's Supabase identity folder.

    Supabase Storage policies use ``auth.uid()`` (a UUID), so the backend must
    reject paths that point at another account even when the database metadata
    write would otherwise succeed.
    """
    if not user.supabase_uid:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Account provisioning is incomplete. Contact support.",
        )
    prefix = f"{user.supabase_uid}/{folder}/"
    normalized = path.strip().lstrip("/")
    if not normalized.startswith(prefix) or ".." in normalized.split("/"):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded file path is not valid for this account.",
        )
