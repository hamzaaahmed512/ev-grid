import json
import secrets
from typing import Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy.orm import Session
from sqlalchemy import case, func

from app.database import get_db
from app.models.user import User
from app.models.station import Station
from app.models.audit_log import AuditLog
from app.models.marketplace import MarketplaceListing, MarketplaceReport
from app.core.dependencies import require_admin
from app.core.security import hash_password

router = APIRouter(prefix="/admin", tags=["Administrator Console"])

def generate_secure_password(length=16) -> str:
    # Exclude ambiguous characters (l, I, 1, o, O, 0) for phone readability
    alphabet = "abcdefghijkmnpqrstuvwxyzABCDEFGHJKLMNPQRSTUVWXYZ23456789"
    return "".join(secrets.choice(alphabet) for _ in range(length))


# ==========================================
# PHASE 1: ADMIN CONSOLE READ-ONLY VIEWS
# ==========================================

@router.get("/overview")
def get_global_overview(
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin)
):
    """Global Overview headline numbers, marketplace stats, and recent audit log feed."""
    total_users = db.query(func.count(User.id)).scalar() or 0

    station_counts = db.query(
        func.count(Station.id).label("total"),
        func.count(case((func.lower(Station.status) == "live", 1))).label("live"),
        func.count(case((func.lower(Station.status) == "pending", 1))).label("pending"),
        func.count(case((func.lower(Station.status) == "suspended", 1))).label("suspended"),
        func.count(case((func.lower(Station.status) == "decommissioned", 1))).label("decommissioned"),
    ).one()

    total_listings = db.query(func.count(MarketplaceListing.id)).scalar() or 0
    reported_listings_count = db.query(func.count(MarketplaceReport.id)).filter(MarketplaceReport.status == "pending").scalar() or 0

    recent_logs = (
        db.query(AuditLog)
        .order_by(AuditLog.timestamp.desc())
        .limit(10)
        .all()
    )

    return {
        "users": total_users,
        "stations": {
            "total": station_counts.total or 0,
            "live": station_counts.live or 0,
            "pending": station_counts.pending or 0,
            "suspended": station_counts.suspended or 0,
            "decommissioned": station_counts.decommissioned or 0,
        },
        "marketplace": {
            "total_listings": total_listings,
            "pending_reports": reported_listings_count,
        },
        "recent_audit_logs": [
            {
                "id": log.id,
                "timestamp": log.timestamp,
                "actor_email": log.actor_email,
                "action": log.action,
                "target": log.target,
            }
            for log in recent_logs
        ]
    }


@router.get("/users")
def get_all_users(
    role: Optional[str] = None,
    skip: int = Query(0, ge=0),
    limit: int = Query(100, ge=1, le=500),
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin)
):
    """Searchable & filterable users view."""
    query = db.query(
        User.id,
        User.name,
        User.email,
        User.phone,
        User.city,
        User.profile_image_url,
        User.role,
        User.created_at,
        User.updated_at,
    )
    if role:
        query = query.filter(User.role == role)
    rows = query.order_by(User.id.asc()).offset(skip).limit(limit).all()
    return [
        {
            "id": r.id,
            "name": r.name,
            "email": r.email,
            "phone": r.phone,
            "city": r.city,
            "profile_image_url": r.profile_image_url,
            "role": r.role,
            "created_at": r.created_at,
            "updated_at": r.updated_at,
        }
        for r in rows
    ]


@router.get("/audit-logs")
def get_audit_logs(
    skip: int = 0,
    limit: int = 50,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin)
):
    """Paginated read-only audit log view."""
    return db.query(AuditLog).order_by(AuditLog.timestamp.desc()).offset(skip).limit(limit).all()


# ==========================================
# PHASE 2: MARKETPLACE MODERATION ENDPOINTS
# ==========================================

@router.get("/marketplace/reports")
def get_marketplace_reports(
    status_filter: Optional[str] = Query("pending", alias="status"),
    skip: int = 0,
    limit: int = 50,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin)
):
    """View reported marketplace listings requiring admin review."""
    query = db.query(MarketplaceReport)
    if status_filter:
        query = query.filter(MarketplaceReport.status == status_filter)
    reports = query.order_by(MarketplaceReport.created_at.desc()).offset(skip).limit(limit).all()
    return reports


@router.post("/marketplace/listings/{listing_id}/moderate")
def moderate_marketplace_listing(
    listing_id: int,
    payload: dict,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin)
):
    """Take moderation action on a marketplace listing (suspend, remove, approve)."""
    action = payload.get("action", "").strip().lower()
    reason = payload.get("reason", "").strip()

    if action not in ["suspend", "remove", "approve"]:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Invalid action. Must be 'suspend', 'remove', or 'approve'."
        )

    listing = db.query(MarketplaceListing).filter(MarketplaceListing.id == listing_id).first()
    if not listing:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Marketplace listing not found."
        )

    old_status = listing.status
    if action == "suspend":
        listing.status = "SUSPENDED"
    elif action == "remove":
        listing.status = "REMOVED"
    elif action == "approve":
        listing.status = "ACTIVE"

    try:
        audit_entry = AuditLog(
            actor_id=admin.id,
            actor_email=admin.email,
            action=f"marketplace_listing_{action}",
            target=f"listing_{listing_id}",
            before_state=json.dumps({"status": old_status}),
            after_state=json.dumps({"status": listing.status, "reason": reason})
        )
        db.add(audit_entry)
        db.commit()
    except Exception as e:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to apply listing moderation: {str(e)}"
        )

    return {
        "status": "success",
        "message": f"Listing {listing_id} successfully {action}ed.",
        "listing_id": listing_id,
        "new_status": listing.status
    }


# ==========================================
# PHASE 3: CREDENTIAL GENERATION & STATION SHELL
# ==========================================

@router.post("/stations/shell")
def create_station_shell(
    payload: dict,
    db: Session = Depends(get_db),
    admin: User = Depends(require_admin)
):
    """
    Creates an empty station shell (status = Pending) and generates 
    an invite-only credential for the Station Master or Business owner.
    """
    email = payload.get("email", "").strip().lower()
    working_title = payload.get("working_title", "").strip()
    city = payload.get("city", "").strip()
    tier = payload.get("tier", "station_master").strip().lower()

    if not email or not working_title or not city:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Email, working_title, and city are required fields."
        )

    existing_user = db.query(User).filter(func.lower(User.email) == email).first()
    if existing_user:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="An account with this email already exists."
        )

    raw_password = generate_secure_password(16)
    hashed_pwd = hash_password(raw_password)

    account_role = "business" if tier == "business" else "station_master"

    try:
        new_user = User(
            name=working_title,
            email=email,
            password_hash=hashed_pwd,
            role=account_role,
        )
        db.add(new_user)
        db.flush()

        new_station = Station(
            name=working_title,
            city=city,
            status="Pending",
            type=tier.upper(),
            owner_id=new_user.id,
            latitude=0.0,
            longitude=0.0,
        )
        db.add(new_station)
        db.flush()

        audit_entry = AuditLog(
            actor_id=admin.id,
            actor_email=admin.email,
            action="credential_generated_and_station_shell_created",
            target=email,
            before_state=json.dumps({"status": "none"}),
            after_state=json.dumps({"station_id": new_station.id, "role": account_role, "status": "Pending"})
        )
        db.add(audit_entry)

        db.commit()
    except Exception as e:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail=f"Failed to create station shell: {str(e)}"
        )

    return {
        "status": "success",
        "message": "Station shell and owner credential successfully generated.",
        "station_id": new_station.id,
        "owner_email": email,
        "temporary_password": raw_password,
        "warning": "Deliver this password securely to the partner out-of-band. It will never be shown again."
    }