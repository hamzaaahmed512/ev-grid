"""Typed request/response protocol helpers for the internal C# DSA engine."""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any, Dict, List, Optional
from pydantic import BaseModel, Field


class DsaEngineError(RuntimeError):
    """Base error raised when the C# DSA engine fails or returns an error."""


class DsaEngineTimeoutError(DsaEngineError):
    """Raised when the C# DSA engine exceeds the configured IPC timeout."""


class DsaEngineUnavailableError(DsaEngineError):
    """Raised when the C# DSA executable cannot be located or started."""


class EngineHealthResponse(BaseModel):
    success: bool
    engine: Optional[str] = None
    spatial_count: int = 0
    connector_trees: int = 0
    graph_vertices: int = 0
    message: Optional[str] = None


class RouteRequestPayload(BaseModel):
    operation: str = "calculate_route"
    start: Optional[List[float]] = None
    destination: Optional[List[float]] = None
    algorithm: str = "AStar"
    start_node_id: Optional[int] = None
    target_node_id: Optional[int] = None
    graph: Optional[Dict[str, Any]] = None


class BatteryFilterRequestPayload(BaseModel):
    operation: str = "filter_battery_range"
    battery_capacity_kwh: float = Field(..., ge=0)
    efficiency_km_per_kwh: float = Field(5.5, gt=0)
    safety_factor: float = Field(0.8, gt=0, le=1.0)
    battery_percentage: float = Field(100.0, ge=0, le=100.0)
    origin_lat: Optional[float] = Field(None, ge=-90, le=90)
    origin_lon: Optional[float] = Field(None, ge=-180, le=180)
    chargers: List[Dict[str, Any]] = Field(default_factory=list)


def to_unix_ms(dt: datetime) -> int:
    """Convert a datetime (naive assumed UTC) to integer Unix milliseconds."""
    aware = dt.replace(tzinfo=timezone.utc) if dt.tzinfo is None else dt.astimezone(timezone.utc)
    return int(round(aware.timestamp() * 1000))


def validate_coordinates(lat: float, lon: float, label: str = "coordinate") -> None:
    if not (-90.0 <= lat <= 90.0) or not (-180.0 <= lon <= 180.0):
        raise ValueError(f"Invalid {label}: ({lat}, {lon})")
