"""Battery-aware charger reachability filtering backed by the C# DSA engine."""

from __future__ import annotations

from typing import Any, Dict, List, Optional

from sqlalchemy.orm import Session

from app.dsa_bridge.csharp_engine import get_dsa_engine
from app.models.connector import Connector
from app.models.vehicle import Vehicle

DEFAULT_EFFICIENCY_KM_PER_KWH = 5.5
DEFAULT_SAFETY_FACTOR = 0.8


def calculate_available_range(
    vehicle: Vehicle,
    safety_factor: float = DEFAULT_SAFETY_FACTOR,
    efficiency_km_per_kwh: float = DEFAULT_EFFICIENCY_KM_PER_KWH,
    battery_percentage: Optional[float] = None,
) -> float:
    """Calculate maximum available driving range (km) via C# BatteryReachability."""
    battery_capacity = float(vehicle.battery_capacity_kwh) if vehicle.battery_capacity_kwh else 0.0
    if battery_capacity <= 0:
        return 0.0

    pct = (
        float(battery_percentage)
        if battery_percentage is not None
        else float(getattr(vehicle, "battery_percentage", 100.0) or 100.0)
    )
    res = get_dsa_engine().execute(
        "calculate_battery_range",
        {
            "battery_capacity_kwh": battery_capacity,
            "efficiency_km_per_kwh": float(efficiency_km_per_kwh),
            "safety_factor": float(safety_factor),
            "battery_percentage": pct,
        },
    )
    return float(res.get("available_range_km", 0.0))


def filter_chargers_by_range(
    db: Session,
    vehicle: Vehicle,
    chargers: List[Connector],
    safety_factor: float = DEFAULT_SAFETY_FACTOR,
    origin_lat: Optional[float] = None,
    origin_lon: Optional[float] = None,
    efficiency_km_per_kwh: float = DEFAULT_EFFICIENCY_KM_PER_KWH,
    battery_percentage: Optional[float] = None,
) -> List[Connector]:
    """Filter connectors reachable within the vehicle's usable battery range."""
    if origin_lat is None or origin_lon is None:
        if calculate_available_range(vehicle, safety_factor=safety_factor, efficiency_km_per_kwh=efficiency_km_per_kwh, battery_percentage=battery_percentage) <= 0:
            return []
        return [
            c for c in chargers
            if c.station and c.station.latitude is not None and c.station.longitude is not None
        ]

    summary = compute_range_filter_response(
        vehicle=vehicle,
        chargers=chargers,
        safety_factor=safety_factor,
        vehicle_lat=origin_lat,
        vehicle_lon=origin_lon,
        efficiency_km_per_kwh=efficiency_km_per_kwh,
        battery_percentage=battery_percentage,
    )
    within_ids = {int(item["id"]) for item in summary["within_range"]}
    return [c for c in chargers if c.id in within_ids]


def compute_range_filter_response(
    vehicle: Vehicle,
    chargers: List[Connector],
    safety_factor: float = DEFAULT_SAFETY_FACTOR,
    vehicle_lat: Optional[float] = None,
    vehicle_lon: Optional[float] = None,
    efficiency_km_per_kwh: float = DEFAULT_EFFICIENCY_KM_PER_KWH,
    battery_percentage: Optional[float] = None,
    route_distances_by_station: Optional[Dict[int, float]] = None,
) -> Dict[str, Any]:
    """Compute battery reachability filtering via the C# DSA engine."""
    battery_capacity = float(vehicle.battery_capacity_kwh) if vehicle.battery_capacity_kwh else 0.0
    pct = (
        float(battery_percentage)
        if battery_percentage is not None
        else float(getattr(vehicle, "battery_percentage", 100.0) or 100.0)
    )

    candidate_payload: List[Dict[str, Any]] = []
    skipped_no_coords: List[Dict[str, Any]] = []

    for connector in chargers:
        station = connector.station
        if not station or station.latitude is None or station.longitude is None:
            skipped_no_coords.append({
                "id": connector.id,
                "label": connector.label or f"Connector #{connector.id}",
                "station_name": station.name if station else "Unknown",
                "reason": "no_coordinates",
            })
            continue

        item: Dict[str, Any] = {
            "id": int(connector.id),
            "station_id": int(station.id),
            "label": connector.label or f"Connector #{connector.id}",
            "station_name": station.name,
            "latitude": float(station.latitude),
            "longitude": float(station.longitude),
            "power_kw": float(connector.power_kw) if connector.power_kw is not None else None,
        }
        if route_distances_by_station and station.id in route_distances_by_station:
            item["route_distance_km"] = float(route_distances_by_station[station.id])
        candidate_payload.append(item)

    payload: Dict[str, Any] = {
        "battery_capacity_kwh": battery_capacity,
        "efficiency_km_per_kwh": float(efficiency_km_per_kwh),
        "safety_factor": float(safety_factor),
        "battery_percentage": pct,
        "chargers": candidate_payload,
    }
    if vehicle_lat is not None and vehicle_lon is not None:
        payload["origin_lat"] = float(vehicle_lat)
        payload["origin_lon"] = float(vehicle_lon)

    res = get_dsa_engine().execute("filter_battery_range", payload)

    within = res.get("within_range") or []
    outside = (res.get("outside_range") or []) + skipped_no_coords

    return {
        "available_range_km": float(res.get("available_range_km", 0.0)),
        "usable_capacity_kwh": float(res.get("usable_capacity_kwh", 0.0)),
        "reserve_capacity_kwh": float(res.get("reserve_capacity_kwh", 0.0)),
        "efficiency_km_per_kwh": float(res.get("efficiency_km_per_kwh", efficiency_km_per_kwh)),
        "safety_factor": float(res.get("safety_factor", safety_factor)),
        "vehicle_battery_pct": pct,
        "total_chargers": len(chargers),
        "within_range": within,
        "outside_range": outside,
    }
