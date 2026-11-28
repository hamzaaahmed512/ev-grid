from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.user import User
from app.core.security import decode_supabase_token

# OAuth2 scheme - looks for 'Authorization: Bearer <token>' in request headers
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/auth/login")

def get_current_user(
    token: str = Depends(oauth2_scheme),
    db: Session = Depends(get_db)
) -> User:
    """
    Verify the Supabase token and resolve the existing supabase_uid link.
    The trusted database trigger provisions users; requests never relink
    identities by email or modify historic record ownership.
    """
    credentials_exception = HTTPException(
        status_code=status.HTTP_401_UNAUTHORIZED,
        detail="Could not validate credentials",
        headers={"WWW-Authenticate": "Bearer"},
    )

    # 1. Verify the Supabase token (signature, audience and expiry)
    payload = decode_supabase_token(token)
    if payload is None:
        raise credentials_exception

    # 2. Resolve the identity from standard Supabase claims
    sub = payload.get("sub")
    email = (payload.get("email") or "").strip().lower()
    if not sub or not email:
        raise credentials_exception

    # Resolve only the existing stable identity bridge. Never relink accounts
    # by email in a request; the trusted migration/provisioning trigger owns it.
    from uuid import UUID
    try:
        sub = str(UUID(str(sub)))
    except ValueError:
        raise credentials_exception
    user = db.query(User).filter(User.supabase_uid == sub).first()
    if user is None:
        raise HTTPException(409, "Account provisioning is incomplete. Contact support.")

    return user


from app.models.user_role import UserRole


def approved_roles(user: User, db: Session) -> list[str]:
    if not user.supabase_uid:
        return ["driver"]
    return [row.role for row in db.query(UserRole).filter(
        UserRole.user_id == user.supabase_uid, UserRole.revoked_at.is_(None)
    ).all()]


def require_roles(*allowed: str):
    def authorize(current_user: User = Depends(get_current_user), db: Session = Depends(get_db)):
        if not set(approved_roles(current_user, db)).intersection(allowed):
            raise HTTPException(403, "An approved role is required for this workspace.")
        return current_user
    return authorize


# Preserve existing dependencies used by owner and platform settings routers.
require_business_owner = require_roles("station_operator")
require_admin = require_roles("admin")
