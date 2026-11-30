import threading
import time
from typing import Any, Optional
from urllib.parse import urlsplit

import bcrypt
import requests
from jose import JWTError, jwt
from jose.exceptions import JWKError
from jose.jwk import construct as construct_jwk

from app.config import settings

# ==========================================
# 1. PASSWORD HASHING (DIRECT BCRYPT)
# ==========================================

def hash_password(password: str) -> str:
    """
    Hashes a plain-text password securely using bcrypt.
    """
    pwd_bytes = password.encode('utf-8')
    salt = bcrypt.gensalt()
    hashed = bcrypt.hashpw(pwd_bytes, salt)
    return hashed.decode('utf-8')

def verify_password(plain_password: str, hashed_password: str) -> bool:
    """
    Verifies if a plain password matches a bcrypt hash.
    """
    password_bytes = plain_password.encode('utf-8')
    hashed_bytes = hashed_password.encode('utf-8')
    return bcrypt.checkpw(password_bytes, hashed_bytes)

# ==========================================
# 2. SUPABASE TOKEN VERIFICATION
# ==========================================
# Supabase Auth issues and refreshes all sessions. This service only verifies
# access tokens. Newer Supabase projects sign tokens with asymmetric keys
# (ES256/RS256) published through the project's JWKS endpoint, while older
# projects use a shared HS256 JWT secret. Both are supported here.

_ASYMMETRIC_ALGORITHMS = frozenset({
    "ES256", "ES384", "ES512",
    "RS256", "RS384", "RS512",
    "PS256", "PS384", "PS512",
})
_JWKS_TTL_SECONDS = 60 * 60
_JWKS_FAILURE_TTL_SECONDS = 30

_jwks_lock = threading.Lock()
_jwks_cache: dict[str, Any] = {
    "url": None,
    "keys": {},
    "fetched_at": 0.0,
    "last_attempt": 0.0,
}


def _project_url_from_database_url(database_url: str) -> Optional[str]:
    """Derive the Supabase project URL from the configured database URL.

    This keeps existing deployments working without a new mandatory setting.
    Direct database hosts look like ``db.<ref>.supabase.co``; the Supabase
    connection pooler uses ``postgres.<ref>`` as the username.
    """
    if not database_url:
        return None
    try:
        parsed = urlsplit(database_url)
    except ValueError:
        return None

    host = (parsed.hostname or "").lower()
    if host.startswith("db.") and host.endswith(".supabase.co"):
        ref = host[len("db."):-len(".supabase.co")]
        if ref:
            return f"https://{ref}.supabase.co"

    username = parsed.username or ""
    if username.startswith("postgres."):
        ref = username.split(".", 1)[1].strip()
        if ref:
            return f"https://{ref}.supabase.co"
    return None


def _supabase_url() -> Optional[str]:
    configured = (getattr(settings, "SUPABASE_URL", "") or "").strip().rstrip("/")
    if configured:
        return configured
    return _project_url_from_database_url(getattr(settings, "DATABASE_URL", "") or "")


def _jwks_url() -> Optional[str]:
    configured = (getattr(settings, "SUPABASE_JWKS_URL", "") or "").strip()
    if configured:
        return configured
    base = _supabase_url()
    return f"{base}/auth/v1/.well-known/jwks.json" if base else None


def _load_jwks(force: bool = False) -> dict[str, dict[str, Any]]:
    """Fetch and cache the project's public signing keys.

    A short negative-cache window prevents every request from retrying the
    network when Supabase is temporarily unreachable.
    """
    url = _jwks_url()
    if not url:
        return {}

    now = time.monotonic()
    with _jwks_lock:
        same_url = _jwks_cache["url"] == url
        cache_is_fresh = same_url and (now - _jwks_cache["fetched_at"]) < _JWKS_TTL_SECONDS
        failed_recently = (
            same_url
            and not _jwks_cache["keys"]
            and (now - _jwks_cache["last_attempt"]) < _JWKS_FAILURE_TTL_SECONDS
        )
        if not force and (cache_is_fresh or failed_recently):
            return dict(_jwks_cache["keys"])

    try:
        response = requests.get(
            url,
            timeout=5,
            headers={"Accept": "application/json"},
        )
        response.raise_for_status()
        payload = response.json()
    except Exception:
        with _jwks_lock:
            _jwks_cache["url"] = url
            _jwks_cache["last_attempt"] = time.monotonic()
            if _jwks_cache["keys"] is None:
                _jwks_cache["keys"] = {}
        return {}

    keys: dict[str, dict[str, Any]] = {}
    for item in payload.get("keys", []) if isinstance(payload, dict) else []:
        if isinstance(item, dict) and isinstance(item.get("kid"), str):
            keys[item["kid"]] = item

    with _jwks_lock:
        _jwks_cache.update({
            "url": url,
            "keys": keys,
            "fetched_at": time.monotonic(),
            "last_attempt": time.monotonic(),
        })
    return keys


def _decode_with_jwks(token: str, header: dict[str, Any]) -> Optional[dict]:
    algorithm = header.get("alg")
    key_id = header.get("kid")
    if not isinstance(algorithm, str) or algorithm not in _ASYMMETRIC_ALGORITHMS:
        return None

    keys = _load_jwks()
    jwk = keys.get(key_id) if isinstance(key_id, str) else None

    # A missing key usually means Supabase rotated its signing keys. Refetch
    # once before rejecting the token.
    if jwk is None:
        keys = _load_jwks(force=True)
        jwk = keys.get(key_id) if isinstance(key_id, str) else None
        if jwk is None and len(keys) == 1:
            jwk = next(iter(keys.values()))

    if jwk is None:
        return None

    key_algorithm = jwk.get("alg")
    if isinstance(key_algorithm, str) and key_algorithm != algorithm:
        return None

    try:
        key = construct_jwk(jwk, algorithm)
        return jwt.decode(
            token,
            key,
            algorithms=[algorithm],
            audience="authenticated",
        )
    except (JWTError, JWKError, ValueError, KeyError, TypeError):
        return None


def decode_supabase_token(token: str) -> Optional[dict]:
    """
    Verifies a Supabase Auth access token and returns its claims.
    Returns None when the token is missing configuration, malformed,
    expired, or fails signature/audience validation.
    """
    if not token:
        return None

    try:
        header = jwt.get_unverified_header(token)
    except JWTError:
        return None

    algorithm = header.get("alg")
    if algorithm == "HS256":
        secret = settings.SUPABASE_JWT_SECRET
        if not secret:
            return None
        try:
            return jwt.decode(
                token,
                secret,
                algorithms=["HS256"],
                audience="authenticated",
            )
        except JWTError:
            return None

    if algorithm in _ASYMMETRIC_ALGORITHMS:
        return _decode_with_jwks(token, header)

    return None


def create_access_token(data: dict, expires_delta: Optional[object] = None) -> str:
    """Compatibility helper for tests and token signing."""
    to_encode = data.copy()
    if "aud" not in to_encode:
        to_encode["aud"] = "authenticated"
    if "email" not in to_encode:
        to_encode["email"] = f"{to_encode.get('sub', 'user')}@example.com"
    secret = settings.SUPABASE_JWT_SECRET or getattr(settings, "SECRET_KEY", "default-secret-key")
    algo = getattr(settings, "ALGORITHM", "HS256")
    return jwt.encode(to_encode, secret, algorithm=algo)


def decode_access_token(token: str) -> Optional[dict]:
    """Compatibility helper for decoding tokens."""
    return decode_supabase_token(token)
