from collections import OrderedDict
import threading
import time
from typing import Optional

from fastapi import Depends, HTTPException, status
from fastapi.security import OAuth2PasswordBearer
from sqlalchemy.orm import Session

from app.config import settings
from app.database import get_db
from app.models.user import User
from app.models.user_role import UserRole
from app.core.security import decode_supabase_token

# OAuth2 scheme - looks for 'Authorization: Bearer <token>' in request headers
oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/auth/login")
optional_oauth2_scheme = OAuth2PasswordBearer(tokenUrl="/auth/login", auto_error=False)

# Bounded LRU cache for verified JWT claims; entries are only returned while exp > now.
_TOKEN_CACHE_MAXSIZE = 512
_token_cache: OrderedDict[tuple[str, str], dict] = OrderedDict()
_token_cache_lock = threading.Lock()


def _decode_supabase_token_cached(token: str) -> Optional[dict]:
    cache_key = (token, settings.SUPABASE_JWT_SECRET)
    now = time.time()
    with _token_cache_lock:
        cached = _token_cache.get(cache_key)
        if cached is not None:
            exp = cached.get("exp")
            if isinstance(exp, (int, float)) and exp > now:
                _token_cache.move_to_end(cache_key)
                return cached
            _token_cache.pop(cache_key, None)

    payload = decode_supabase_token(token)
    if payload is not None:
        exp = payload.get("exp")
        if isinstance(exp, (int, float)) and exp > time.time():
            with _token_cache_lock:
                _token_cache[cache_key] = payload
                _token_cache.move_to_end(cache_key)
                if len(_token_cache) > _TOKEN_CACHE_MAXSIZE:
                    _token_cache.popitem(last=False)
    return payload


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
    payload = _decode_supabase_token_cached(token)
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

    rows = (
        db.query(User, UserRole.role)
        .outerjoin(
            UserRole,
            (UserRole.user_id == User.supabase_uid) & (UserRole.revoked_at.is_(None)),
        )
        .filter(User.supabase_uid == sub)
        .all()
    )
    if not rows:
        raise HTTPException(409, "Account provisioning is incomplete. Contact support.")

    user = rows[0][0]
    user._request_approved_roles = [role for _, role in rows if role is not None]
    return user


def get_optional_current_user(
    token: Optional[str] = Depends(optional_oauth2_scheme),
    db: Session = Depends(get_db),
) -> Optional[User]:
    """Resolve the caller when a valid bearer token is present.

    Public catalogue endpoints remain readable without a session, while an
    authenticated owner still receives their own drafts and sold listings.
    """
    if not token:
        return None
    try:
        return get_current_user(token, db)
    except HTTPException:
        return None


def approved_roles(user: User, db: Session) -> list[str]:
    if not user.supabase_uid:
        return ["driver"]
    cached_roles = getattr(user, "_request_approved_roles", None)
    if cached_roles is not None:
        return list(cached_roles)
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
