"""Spatial indexing service backed by C# GridIndex and KD-Tree.

Maintains synchronized spatial indexes in the internal C# DSA worker:
- Hydrates once per database engine bind (never rebuilt on every request).
- Updates incrementally when stations/connectors are created, updated, or deleted.
- Supports explicit refresh from PostgreSQL (`refresh_indexes_from_db`).
"""

from __future__ import annotations

import math
import threading
from dataclasses import dataclass
from typing import Any, Dict, List, Optional, Tuple

from sqlalchemy.orm import Session

from app.dsa_bridge.csharp_engine import get_dsa_engine
from app.models.station import Station

EARTH_RADIUS_KM = 6371.0
DEFAULT_GRID_CELL_KM = 5.0

_sync_lock = threading.Lock()
_synced_bind_id: Optional[int] = None


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Great-circle Haversine distance in kilometers."""
    rlat1, rlon1 = math.radians(lat1), math.radians(lon1)
    rlat2, rlon2 = math.radians(lat2), math.radians(lon2)
    dlat = rlat2 - rlat1
    dlon = rlon2 - rlon1
    a = math.sin(dlat / 2) ** 2 + math.cos(rlat1) * math.cos(rlat2) * math.sin(dlon / 2) ** 2
    return 2.0 * EARTH_RADIUS_KM * math.asin(math.sqrt(min(1.0, max(0.0, a))))


def deg_to_grid_cell(lat: float, lon: float, cell_km: float = DEFAULT_GRID_CELL_KM) -> Tuple[int, int]:
    """Convert geographical coordinates to grid cell indices."""
    step_deg = cell_km / 111.32
    return (int(math.floor(lat / step_deg)), int(math.floor(lon / step_deg)))


class GridIndex:
    """Python facade over the C# GridIndex implementation."""

    def __init__(self, cell_km: float = DEFAULT_GRID_CELL_KM) -> None:
        self.cell_km = float(cell_km)
        self._points: Dict[int, Dict[str, Any]] = {}
        get_dsa_engine().execute("sync_spatial_index", {"cell_km": self.cell_km, "points": []})

    def add_charger(self, charger_id: int, latitude: float, longitude: float, station_id: int = 0) -> None:
        pt = {"id": int(charger_id), "station_id": int(station_id), "latitude": float(latitude), "longitude": float(longitude)}
        self._points[int(charger_id)] = pt
        get_dsa_engine().execute("upsert_spatial_point", {"point": pt})

    def remove_charger(self, charger_id: int) -> bool:
        existed = int(charger_id) in self._points
        self._points.pop(int(charger_id), None)
        res = get_dsa_engine().execute("remove_spatial_point", {"point_id": int(charger_id)})
        return bool(res.get("deleted", existed))

    def update_charger(self, charger_id: int, latitude: float, longitude: float, station_id: int = 0) -> bool:
        if int(charger_id) not in self._points:
            return False
        self.add_charger(charger_id, latitude, longitude, station_id=station_id)
        return True

    def get_nearby_chargers(self, origin_lat: float, origin_lon: float, radius_km: float) -> List[Dict[str, Any]]:
        res = get_dsa_engine().execute(
            "nearby_chargers",
            {
                "origin_lat": float(origin_lat),
                "origin_lon": float(origin_lon),
                "radius_km": float(radius_km),
                "strategy": "grid",
            },
        )
        return [
            {
                "id": h["id"],
                "station_id": h.get("station_id", 0),
                "lat": h["latitude"],
                "lon": h["longitude"],
                "distance_km": h["distance_km"],
            }
            for h in (res.get("hits") or [])
        ]


@dataclass
class KDNode:
    point: Tuple[float, float]
    charger_id: int
    distance_km: float = 0.0


class KDTree:
    """Python facade over the C# KDTree implementation."""

    def __init__(self, points: Optional[List[Tuple[Tuple[float, float], int]]] = None) -> None:
        if points:
            self.build(points)

    def build(self, points: List[Tuple[Tuple[float, float], int]]) -> None:
        payload = [
            {
                "id": int(cid),
                "station_id": int(cid),
                "latitude": float(coord[0]),
                "longitude": float(coord[1]),
            }
            for coord, cid in points
        ]
        get_dsa_engine().execute("sync_spatial_index", {"points": payload})

    def nearest_neighbor(self, query: Tuple[float, float]) -> Optional[KDNode]:
        res = get_dsa_engine().execute(
            "nearest_chargers",
            {"origin_lat": float(query[0]), "origin_lon": float(query[1]), "k": 1},
        )
        nearest = res.get("nearest")
        if not nearest:
            return None
        return KDNode(
            point=(float(nearest["latitude"]), float(nearest["longitude"])),
            charger_id=int(nearest["id"]),
            distance_km=float(nearest["distance_km"]),
        )

    def radius_search(self, query: Tuple[float, float], radius_km: float) -> List[KDNode]:
        res = get_dsa_engine().execute(
            "nearby_chargers",
            {
                "origin_lat": float(query[0]),
                "origin_lon": float(query[1]),
                "radius_km": float(radius_km),
                "strategy": "kd_tree",
            },
        )
        return [
            KDNode(
                point=(float(h["latitude"]), float(h["longitude"])),
                charger_id=int(h["id"]),
                distance_km=float(h["distance_km"]),
            )
            for h in (res.get("hits") or [])
        ]


def init_grid_index(cell_km: float = DEFAULT_GRID_CELL_KM) -> GridIndex:
    return GridIndex(cell_km=cell_km)


def init_kd_tree(charger_points: Optional[List[Tuple[Tuple[float, float], int]]] = None) -> KDTree:
    return KDTree(charger_points)


def reset_spatial_index_sync_state() -> None:
    """Clear the cached bind tracking (useful in isolated tests)."""
    global _synced_bind_id
    with _sync_lock:
        _synced_bind_id = None


def refresh_indexes_from_db(db: Session, cell_km: float = DEFAULT_GRID_CELL_KM) -> int:
    """Explicitly sync the C# GridIndex and KD-Tree with active stations in PostgreSQL."""
    global _synced_bind_id
    stations = (
        db.query(Station.id, Station.latitude, Station.longitude)
        .filter(Station.is_active == True)  # noqa: E712
        .all()
    )
    points = [
        {
            "id": int(s.id),
            "station_id": int(s.id),
            "latitude": float(s.latitude),
            "longitude": float(s.longitude),
        }
        for s in stations
        if s.latitude is not None and s.longitude is not None
    ]
    res = get_dsa_engine().execute(
        "sync_spatial_index",
        {"cell_km": float(cell_km), "points": points},
    )
    bind = db.get_bind()
    with _sync_lock:
        _synced_bind_id = id(bind) if bind is not None else None
    return int(res.get("indexed_count", len(points)))


def ensure_spatial_index_synced(db: Session) -> None:
    """Ensure the C# spatial index is hydrated for the current DB bind without rebuilding per request."""
    bind = db.get_bind()
    bind_id = id(bind) if bind is not None else None
    with _sync_lock:
        already_synced = (_synced_bind_id == bind_id and bind_id is not None)
    if already_synced:
        return
    refresh_indexes_from_db(db)


def upsert_station_in_index(station: Station) -> None:
    """Incrementally add or update a single station in the C# spatial index."""
    if station.latitude is None or station.longitude is None or not getattr(station, "is_active", True):
        remove_station_from_index(int(station.id))
        return
    get_dsa_engine().execute(
        "upsert_spatial_point",
        {
            "point": {
                "id": int(station.id),
                "station_id": int(station.id),
                "latitude": float(station.latitude),
                "longitude": float(station.longitude),
            }
        },
    )


def remove_station_from_index(station_id: int) -> None:
    """Incrementally remove a station from the C# spatial index."""
    get_dsa_engine().execute("remove_spatial_point", {"point_id": int(station_id)})


def query_nearby_stations(
    db: Session,
    origin_lat: float,
    origin_lon: float,
    radius_km: float = 10.0,
    strategy: str = "grid",
    limit: Optional[int] = None,
) -> List[Dict[str, Any]]:
    """Query nearby active stations using the synchronized C# spatial index."""
    ensure_spatial_index_synced(db)
    payload: Dict[str, Any] = {
        "origin_lat": float(origin_lat),
        "origin_lon": float(origin_lon),
        "radius_km": float(radius_km),
        "strategy": strategy,
    }
    if limit is not None:
        payload["k"] = int(limit)
    res = get_dsa_engine().execute("nearby_chargers", payload)
    return list(res.get("hits") or [])


def query_nearest_stations(
    db: Session,
    origin_lat: float,
    origin_lon: float,
    k: int = 5,
) -> List[Dict[str, Any]]:
    """Query the k nearest active stations using the C# KD-Tree."""
    ensure_spatial_index_synced(db)
    res = get_dsa_engine().execute(
        "nearest_chargers",
        {
            "origin_lat": float(origin_lat),
            "origin_lon": float(origin_lon),
            "k": int(k),
        },
    )
    return list(res.get("hits") or [])
