import json
import os
from pathlib import Path
from urllib.parse import urlsplit

from dotenv import load_dotenv

# Load variables from .env file
load_dotenv(Path(__file__).resolve().parent.parent / ".env")


REQUIRED_ORIGINS = (
    "https://ev-grid-eta.vercel.app",
    "http://localhost:3000",
    "http://127.0.0.1:3000",
)


def parse_allowed_origins(value: str | None) -> list[str]:
    """Parse comma-separated or JSON-array origins and retain required app origins."""
    configured_origins: list[str] = []
    if value and value.strip():
        raw_value = value.strip()
        if raw_value.startswith("["):
            try:
                parsed_value = json.loads(raw_value)
            except json.JSONDecodeError as exc:
                raise ValueError("CORS origins must be a comma-separated list or JSON array") from exc
            if not isinstance(parsed_value, list) or not all(
                isinstance(origin, str) for origin in parsed_value
            ):
                raise ValueError("A JSON CORS origin configuration must be an array of strings")
            configured_origins = parsed_value
        else:
            configured_origins = raw_value.split(",")

    normalized_origins = list(REQUIRED_ORIGINS)
    for origin in configured_origins:
        normalized = origin.strip()
        if not normalized:
            continue
        if normalized.endswith("/"):
            normalized = normalized.rstrip("/")
        try:
            parsed_origin = urlsplit(normalized)
            parsed_origin.port
        except ValueError as exc:
            raise ValueError(f"Invalid CORS origin: {origin!r}") from exc
        if (
            normalized == "*"
            or parsed_origin.scheme not in {"http", "https"}
            or not parsed_origin.hostname
            or "*" in parsed_origin.hostname
            or parsed_origin.path
            or parsed_origin.query
            or parsed_origin.fragment
            or parsed_origin.username
            or parsed_origin.password
        ):
            raise ValueError(f"Invalid CORS origin: {origin!r}")
        normalized_origins.append(normalized)

    return list(dict.fromkeys(normalized_origins))


class Settings:
    # Database
    DATABASE_URL: str = os.getenv("DATABASE_URL", "")
    GOOGLE_CLIENT_ID: str = os.getenv("GOOGLE_CLIENT_ID", "").strip()

    # Supabase Auth (only verification — all sessions are issued by Supabase)
    # SUPABASE_URL is used to discover the project's JWKS endpoint for
    # asymmetric (ES256/RS256) tokens. SUPABASE_JWT_SECRET remains supported
    # for older projects that still sign with a shared HS256 secret.
    SUPABASE_URL: str = os.getenv("SUPABASE_URL", "").strip().rstrip("/")
    SUPABASE_JWKS_URL: str = os.getenv("SUPABASE_JWKS_URL", "").strip()
    SUPABASE_JWT_SECRET: str = os.getenv("SUPABASE_JWT_SECRET", "").strip()
    SUPABASE_SERVICE_ROLE_KEY: str = os.getenv("SUPABASE_SERVICE_ROLE_KEY", "").strip()
    
    # CORS (Frontend permissions)
    _configured_origins: str | None = (
        os.getenv("ALLOWED_ORIGINS")
        or os.getenv("CORS_ORIGINS")
    )
    ALLOWED_ORIGINS: list[str] = parse_allowed_origins(_configured_origins)
    
    # Application Info
    PROJECT_NAME: str = "VoltRelay API"
    VERSION: str = "1.0.0"

    # TCP Live Gateway (Module 5)
    TCP_GATEWAY_HOST: str = os.getenv("TCP_GATEWAY_HOST", "0.0.0.0")
    TCP_GATEWAY_PORT: int = int(os.getenv("TCP_GATEWAY_PORT", "9000"))
    HEARTBEAT_TIMEOUT_SECONDS: int = int(os.getenv("HEARTBEAT_TIMEOUT_SECONDS", "30"))

    # Internal C# DSA Engine (NativeAOT / .NET binary)
    DSA_ENGINE_PATH: str = os.getenv("DSA_ENGINE_PATH", "").strip()
    DSA_ENGINE_TIMEOUT_SECONDS: float = float(os.getenv("DSA_ENGINE_TIMEOUT_SECONDS", "5.0"))

# Global settings object
settings = Settings()
