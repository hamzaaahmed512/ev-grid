"""Strict EV-only scope and input validation helpers for EV Services Marketplace."""

from __future__ import annotations

import re
from typing import Iterable, Optional

from fastapi import HTTPException, status

SUPPORTED_EV_TYPES = (
    "Electric Cars",
    "Electric Motorcycles",
    "Electric Scooters",
    "Electric Bicycles",
    "Electric Three-Wheelers",
    "Commercial EVs",
    "Other EVs",
)

# Forbidden non-EV / household service terms so the platform stays strictly EV-focused.
_FORBIDDEN_SERVICE_PATTERNS = (
    re.compile(r"\bplumb(?:er|ing)\b", re.IGNORECASE),
    re.compile(r"\bhousehold\s+electrician\b", re.IGNORECASE),
    re.compile(r"\bhome\s+(?:wiring|repair|repairs|renovation|appliance)\b", re.IGNORECASE),
    re.compile(r"\bgeneral\s+home\s+repair(?:s)?\b", re.IGNORECASE),
    re.compile(r"\bconstruction\s+service(?:s)?\b", re.IGNORECASE),
    re.compile(r"\b(?:carpenter|carpentry|masonry|bricklayer|roofing|tile\s+work)\b", re.IGNORECASE),
    re.compile(r"\b(?:pest\s+control|house\s+cleaning|maid\s+service|gardening)\b", re.IGNORECASE),
    re.compile(r"\bkitchen\s+remodel\b", re.IGNORECASE),
)


def validate_ev_only_text(*fields: Optional[str]) -> None:
    """Reject general household, plumbing, or construction service content."""

    for raw in fields:
        if not raw:
            continue
        for pattern in _FORBIDDEN_SERVICE_PATTERNS:
            if pattern.search(raw):
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail=(
                        "EV Grid Services is exclusively for EV mechanics, battery, motor, "
                        "diagnostic, charging, and conversion specialists. General household, "
                        "plumbing, or construction services are not allowed."
                    ),
                )


def validate_ev_only_list(items: Iterable[str]) -> list[str]:
    """Normalize non-empty strings and enforce EV-only scope."""

    cleaned: list[str] = []
    seen: set[str] = set()
    for item in items:
        text = item.strip()
        if not text:
            continue
        validate_ev_only_text(text)
        key = text.casefold()
        if key not in seen:
            seen.add(key)
            cleaned.append(text)
    return cleaned


def validate_safe_media_reference(value: str, label: str = "Image reference") -> str:
    """Validate an image URL or Supabase Storage object path safely."""

    trimmed = value.strip()
    if not trimmed or len(trimmed) > 500:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, f"{label} is invalid.")
    lower = trimmed.lower()
    if lower.startswith(("javascript:", "data:", "vbscript:", "file:")):
        raise HTTPException(status.HTTP_400_BAD_REQUEST, f"{label} uses an unsafe scheme.")
    if "\\" in trimmed or ".." in trimmed.split("/") or "\x00" in trimmed:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, f"{label} contains an invalid path.")
    return trimmed
