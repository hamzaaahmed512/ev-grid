"""Supabase Storage helpers for marketplace listing images."""

from __future__ import annotations

import logging
import os
from typing import Optional
from uuid import uuid4

from fastapi import HTTPException, status
import requests

from app.config import settings
from app.core.security import _supabase_url

logger = logging.getLogger("app.marketplace_storage")

MARKETPLACE_LISTINGS_BUCKET = "marketplace-listings"
MAX_LISTING_IMAGE_BYTES = 5_242_880

IMAGE_MIME_EXTENSIONS: dict[str, set[str]] = {
    "image/jpeg": {".jpg", ".jpeg"},
    "image/png": {".png"},
    "image/webp": {".webp"},
}

CANONICAL_IMAGE_EXTENSION: dict[str, str] = {
    "image/jpeg": ".jpg",
    "image/png": ".png",
    "image/webp": ".webp",
}


def detect_image_mime_type(data: bytes) -> Optional[str]:
    """Identify image MIME type from file header magic bytes."""

    if len(data) >= 3 and data[:3] == b"\xff\xd8\xff":
        return "image/jpeg"
    if len(data) >= 8 and data[:8] == b"\x89PNG\r\n\x1a\n":
        return "image/png"
    if len(data) >= 12 and data[:4] == b"RIFF" and data[8:12] == b"WEBP":
        return "image/webp"
    return None


def validate_uploaded_image(
    data: bytes,
    declared_mime_type: Optional[str],
    filename: Optional[str] = None,
) -> str:
    """Validate uploaded image size, file header signature, and extension."""

    if not data:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Uploaded image file cannot be empty.",
        )
    if len(data) > MAX_LISTING_IMAGE_BYTES:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Image size exceeds the 5 MB limit.",
        )

    detected_mime = detect_image_mime_type(data)
    if detected_mime is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported image format. Upload a valid JPEG, PNG, or WebP file.",
        )

    normalized_declared = (declared_mime_type or "").strip().lower()
    if normalized_declared and normalized_declared not in IMAGE_MIME_EXTENSIONS:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Unsupported image MIME type. Allowed: image/jpeg, image/png, image/webp.",
        )
    if normalized_declared and normalized_declared != detected_mime:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Image content does not match the declared MIME type.",
        )

    if filename and "." in filename:
        ext = "." + filename.rsplit(".", 1)[-1].lower()
        if ext not in IMAGE_MIME_EXTENSIONS[detected_mime]:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="The image file extension does not match its content type.",
            )

    return detected_mime


def build_listing_image_storage_path(
    user_supabase_uid: str,
    listing_id: int,
    mime_type: str,
) -> str:
    """Generate an owner-scoped object path inside the listing folder."""

    ext = CANONICAL_IMAGE_EXTENSION[mime_type]
    return f"{user_supabase_uid}/{listing_id}/{uuid4().hex}{ext}"


def _configured_supabase_url() -> Optional[str]:
    url = (os.getenv("SUPABASE_URL") or "").strip().rstrip("/") or _supabase_url()
    if not url or "YOUR_PROJECT_REF" in url:
        return None
    return url


def _configured_service_role_key() -> Optional[str]:
    key = (
        os.getenv("SUPABASE_SERVICE_ROLE_KEY")
        or getattr(settings, "SUPABASE_SERVICE_ROLE_KEY", "")
        or ""
    ).strip()
    return key or None


def get_public_listing_image_url(storage_path: str) -> Optional[str]:
    """Return the public Supabase Storage URL when Supabase URL is configured."""

    base_url = _configured_supabase_url()
    if not base_url:
        return None
    normalized = storage_path.strip().lstrip("/")
    return f"{base_url}/storage/v1/object/public/{MARKETPLACE_LISTINGS_BUCKET}/{normalized}"


def upload_listing_image(storage_path: str, data: bytes, mime_type: str) -> None:
    """Upload validated image bytes to the Supabase Storage listing bucket."""

    base_url = _configured_supabase_url()
    service_key = _configured_service_role_key()
    if not base_url or not service_key:
        raise HTTPException(
            status_code=status.HTTP_503_SERVICE_UNAVAILABLE,
            detail="Supabase Storage server upload is not configured. Upload directly to Supabase Storage and register metadata via POST /marketplace/listings/{listing_id}/images.",
        )

    normalized = storage_path.strip().lstrip("/")
    endpoint = f"{base_url}/storage/v1/object/{MARKETPLACE_LISTINGS_BUCKET}/{normalized}"
    headers = {
        "Authorization": f"Bearer {service_key}",
        "apikey": service_key,
        "Content-Type": mime_type,
        "x-upsert": "false",
    }
    try:
        response = requests.post(endpoint, headers=headers, data=data, timeout=15)
    except requests.RequestException as exc:
        logger.warning("Supabase Storage upload failed for %s: %s", normalized, exc)
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Failed to reach Supabase Storage.",
        ) from exc

    if response.status_code not in {200, 201}:
        logger.warning(
            "Supabase Storage upload rejected (%s) for %s: %s",
            response.status_code,
            normalized,
            response.text[:300],
        )
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Supabase Storage rejected the image upload.",
        )


def delete_listing_image(storage_path: str) -> None:
    """Remove an image object from Supabase Storage when configured (best-effort)."""

    base_url = _configured_supabase_url()
    service_key = _configured_service_role_key()
    if not base_url or not service_key:
        return

    normalized = storage_path.strip().lstrip("/")
    endpoint = f"{base_url}/storage/v1/object/{MARKETPLACE_LISTINGS_BUCKET}"
    headers = {
        "Authorization": f"Bearer {service_key}",
        "apikey": service_key,
        "Content-Type": "application/json",
    }
    try:
        response = requests.delete(
            endpoint,
            headers=headers,
            json={"prefixes": [normalized]},
            timeout=10,
        )
        if response.status_code not in {200, 204, 404}:
            logger.warning(
                "Supabase Storage delete returned %s for %s: %s",
                response.status_code,
                normalized,
                response.text[:300],
            )
    except requests.RequestException as exc:
        logger.warning("Supabase Storage delete failed for %s: %s", normalized, exc)
