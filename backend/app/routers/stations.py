"""VoltRelay - Stations, Spatial Discovery, Battery Reachability & Routing Router"""

from typing import Any, Dict, List, Optional
from fastapi import APIRouter, Depends, HTTPException, Query, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session, joinedload
from sqlalchemy import text

from app.database import get_db
from app.core.dependencies import get_current_user
from app.models.user import User
from app.models.vehicle import Vehicle
from app.models.station import Station
from app.models.connector import Connector
from app.services.battery_range import compute_range_filter_response
from app.services.road_graph import RoadGraph, compute_route_to_station
from app.services.spatial_index import query_nearby_stations, query_nearest_stations

router = APIRouter(prefix="/stations", tags=["Stations"])


class RouteGraphIntersection(BaseModel):
    id: int
    latitude: float = Field(..., ge=-90, le=90)
    longitude: float = Field(..., ge=-180, le=180)


class RouteGraphRoad(BaseModel):
    source_id: int
    target_id: int
    distance_km: float = Field(..., ge=0)
    bidirectional: bool = False


class RouteGraphPayload(BaseModel):
    intersections: List[RouteGraphIntersection] = Field(default_factory=list)
    roads: List[RouteGraphRoad] = Field(default_factory=list)


class StationRouteRequest(BaseModel):
    start_lat: float = Field(..., ge=-90, le=90)
    start_lon: float = Field(..., ge=-180, le=180)
    destination_lat: Optional[float] = Field(None, ge=-90, le=90)
    destination_lon: Optional[float] = Field(None, ge=-180, le=180)
    station_id: Optional[int] = Field(None, ge=1)
    algorithm: str = Field("AStar")
    graph: Optional[RouteGraphPayload] = None


def serialize_connector(c: Any, station_price: Any = None) -> dict:
    """Helper to format database Connector object into clean JSON."""
    power = getattr(c, "power_kw", None)
    if power is None:
        power = getattr(c, "max_power_kw", 0.0)

    price = getattr(c, "price_per_kwh", None)
    if price is None:
        price = station_price

    return {
        "id": c.id,
        "connector_type": c.connector_type,
        "power_kw": float(power) if power is not None else 0.0,
        "max_power_kw": float(power) if power is not None else 0.0,
        "charging_type": getattr(c, "charging_type", None),
        "price_per_kwh": float(price) if price is not None else 0.0,
        "status": c.status,
    }


def serialize_station(s: Any, matching_connector_type: str | None = None) -> dict:
    """Helper function to format database Station object into JSON response."""
    lat = getattr(s, "latitude", None)
    lng = getattr(s, "longitude", None)
    price = getattr(s, "price_per_kwh", None)
    created = getattr(s, "created_at", None)

    iso_func = getattr(created, "isoformat", None)
    created_str = iso_func() if callable(iso_func) else (str(created) if created else None)

    connectors_list = []
    if hasattr(s, "connectors") and s.connectors:
        for c in s.connectors:
            if getattr(c, "is_active", True) is not False:
                connectors_list.append(serialize_connector(c, station_price=price))

    is_compatible = True
    if matching_connector_type:
        is_compatible = any(
            c.get("connector_type", "").upper() == matching_connector_type.upper()
            for c in connectors_list
        )

    return {
        "id": s.id,
        "name": s.name,
        "city": s.city,
        "address": s.address,
        "latitude": float(lat) if lat is not None else None,
        "longitude": float(lng) if lng is not None else None,
        "status": s.status,
        "price_per_kwh": float(price) if price is not None else None,
        "is_compatible": is_compatible,
        "connectors": connectors_list,
        "created_at": created_str,
    }


def _load_stations_map(db: Session, station_ids: List[int]) -> Dict[int, dict]:
    if not station_ids:
        return {}
    if db.bind.dialect.name == "postgresql":
        rows = db.execute(text("SELECT public.catalog_discovery(NULL,NULL)")).scalar() or []
        id_set = set(station_ids)
        return {int(row["id"]): row for row in rows if int(row["id"]) in id_set}

    stations = (
        db.query(Station)
        .options(joinedload(Station.connectors))
        .filter(Station.id.in_(station_ids), Station.is_active == True)
        .all()
    )
    return {int(s.id): serialize_station(s) for s in stations}


# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# 1. LIST ALL STATIONS (WITH OPTIONAL SPATIAL SEARCH)
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
@router.get(
    "/",
    summary="Fetch all charging stations",
    description="Fetch active EV charging stations, optionally filtered by city, status, or C# spatial radius.",
)
def get_all_stations(
    city: str | None = Query(None, description="Filter stations by city"),
    status_filter: str | None = Query(None, alias="status", description="Filter by status"),
    lat: float | None = Query(None, ge=-90, le=90, description="Optional origin latitude for spatial search"),
    lon: float | None = Query(None, ge=-180, le=180, description="Optional origin longitude for spatial search"),
    radius_km: float | None = Query(None, gt=0, le=1000, description="Optional search radius in km"),
    strategy: str = Query("grid", description="Spatial index strategy: grid | kd_tree"),
    db: Session = Depends(get_db),
):
    if lat is not None and lon is not None and radius_km is not None:
        hits = query_nearby_stations(db, origin_lat=lat, origin_lon=lon, radius_km=radius_km, strategy=strategy)
        station_map = _load_stations_map(db, [int(h["id"]) for h in hits])
        ordered = []
        for hit in hits:
            st = station_map.get(int(hit["id"]))
            if not st:
                continue
            if city and city.lower() not in (st.get("city") or "").lower():
                continue
            if status_filter and st.get("status") != status_filter.upper():
                continue
            ordered.append({**st, "distance_km": hit["distance_km"]})
        return ordered

    if db.bind.dialect.name == "postgresql":
        rows = db.execute(text("SELECT public.catalog_discovery(NULL,:city)"), {"city": city}).scalar() or []
        return [s for s in rows if not status_filter or s["status"] == status_filter.upper()]

    query = db.query(Station).options(joinedload(Station.connectors)).filter(Station.is_active == True)
    if city:
        query = query.filter(Station.city.ilike(f"%{city}%"))
    if status_filter:
        query = query.filter(Station.status == status_filter.upper())

    stations = query.all()
    return [serialize_station(s) for s in stations]


# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# 2. SPATIAL NEARBY & NEAREST ENDPOINTS (C# GridIndex / KD-Tree)
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
@router.get("/nearby", summary="Find stations within radius via C# GridIndex or KD-Tree")
def get_nearby_stations(
    lat: float = Query(..., ge=-90, le=90),
    lon: float = Query(..., ge=-180, le=180),
    radius_km: float = Query(10.0, gt=0, le=1000),
    strategy: str = Query("grid", description="grid | kd_tree"),
    limit: int = Query(50, ge=1, le=200),
    db: Session = Depends(get_db),
):
    hits = query_nearby_stations(
        db,
        origin_lat=lat,
        origin_lon=lon,
        radius_km=radius_km,
        strategy=strategy,
        limit=limit,
    )
    station_map = _load_stations_map(db, [int(h["id"]) for h in hits])
    results = []
    for hit in hits:
        st = station_map.get(int(hit["id"]))
        if st:
            results.append({**st, "distance_km": hit["distance_km"]})
    return {
        "origin": {"latitude": lat, "longitude": lon},
        "radius_km": radius_km,
        "strategy": "kd_tree" if strategy.lower() in {"kd", "kdtree", "kd_tree"} else "grid",
        "count": len(results),
        "stations": results,
    }


@router.get("/nearest", summary="Find K nearest stations via C# KD-Tree")
def get_nearest_stations(
    lat: float = Query(..., ge=-90, le=90),
    lon: float = Query(..., ge=-180, le=180),
    k: int = Query(5, ge=1, le=50),
    db: Session = Depends(get_db),
):
    hits = query_nearest_stations(db, origin_lat=lat, origin_lon=lon, k=k)
    station_map = _load_stations_map(db, [int(h["id"]) for h in hits])
    results = []
    for hit in hits:
        st = station_map.get(int(hit["id"]))
        if st:
            results.append({**st, "distance_km": hit["distance_km"]})
    return {
        "origin": {"latitude": lat, "longitude": lon},
        "k": k,
        "strategy": "kd_tree",
        "count": len(results),
        "stations": results,
    }


# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# 3. BATTERY-AWARE REACHABILITY ENDPOINT (C# BatteryReachability)
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
@router.get("/reachable", summary="Filter reachable chargers using vehicle battery & safety factor")
def get_reachable_chargers(
    lat: float = Query(..., ge=-90, le=90),
    lon: float = Query(..., ge=-180, le=180),
    vehicle_id: Optional[int] = Query(None, ge=1),
    battery_capacity_kwh: Optional[float] = Query(None, gt=0, le=300),
    battery_percentage: float = Query(100.0, gt=0, le=100),
    safety_factor: float = Query(0.8, gt=0, le=1.0),
    efficiency_km_per_kwh: float = Query(5.5, gt=0, le=20.0),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    if vehicle_id is not None:
        vehicle = (
            db.query(Vehicle)
            .filter(Vehicle.id == vehicle_id, Vehicle.user_id == current_user.id)
            .first()
        )
        if not vehicle:
            raise HTTPException(status.HTTP_404_NOT_FOUND, f"Vehicle with ID {vehicle_id} not found in your garage")
    elif battery_capacity_kwh is not None:
        vehicle = Vehicle(
            id=0,
            user_id=current_user.id,
            make="Custom",
            model="EV",
            year=2026,
            connector_type="CCS2",
            battery_capacity_kwh=battery_capacity_kwh,
        )
    else:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Provide either vehicle_id or battery_capacity_kwh")

    connectors = (
        db.query(Connector)
        .options(joinedload(Connector.station))
        .join(Station, Connector.station_id == Station.id)
        .filter(Station.is_active == True, Connector.is_active == True)
        .all()
    )
    return compute_range_filter_response(
        vehicle=vehicle,
        chargers=connectors,
        safety_factor=safety_factor,
        vehicle_lat=lat,
        vehicle_lon=lon,
        efficiency_km_per_kwh=efficiency_km_per_kwh,
        battery_percentage=battery_percentage,
    )


# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# 4. DRIVER ROUTING ENDPOINTS (C# RoadGraph Dijkstra / A*)
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
@router.get("/route", summary="Calculate route from driver coordinates to a station via C# RoadGraph")
def get_route_to_station(
    start_lat: float = Query(..., ge=-90, le=90),
    start_lon: float = Query(..., ge=-180, le=180),
    station_id: Optional[int] = Query(None, ge=1),
    dest_lat: Optional[float] = Query(None, ge=-90, le=90),
    dest_lon: Optional[float] = Query(None, ge=-180, le=180),
    algorithm: str = Query("AStar", description="AStar | Dijkstra"),
    db: Session = Depends(get_db),
):
    if station_id is not None:
        station = db.query(Station).filter(Station.id == station_id, Station.is_active == True).first()
        if not station:
            raise HTTPException(status.HTTP_404_NOT_FOUND, f"Station with ID {station_id} not found")
        target_lat = float(station.latitude)
        target_lon = float(station.longitude)
    elif dest_lat is not None and dest_lon is not None:
        target_lat = dest_lat
        target_lon = dest_lon
    else:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Provide station_id or dest_lat and dest_lon")

    return compute_route_to_station(
        graph=None,
        driver_lat=start_lat,
        driver_lon=start_lon,
        target_station_lat=target_lat,
        target_station_lon=target_lon,
        algorithm=algorithm,
    )


@router.post("/route", summary="Calculate route over a supplied road graph via C# Dijkstra or A*")
def post_route_with_graph(
    payload: StationRouteRequest,
    db: Session = Depends(get_db),
):
    if payload.station_id is not None:
        station = db.query(Station).filter(Station.id == payload.station_id, Station.is_active == True).first()
        if not station:
            raise HTTPException(status.HTTP_404_NOT_FOUND, f"Station with ID {payload.station_id} not found")
        target_lat = float(station.latitude)
        target_lon = float(station.longitude)
    elif payload.destination_lat is not None and payload.destination_lon is not None:
        target_lat = payload.destination_lat
        target_lon = payload.destination_lon
    else:
        raise HTTPException(status.HTTP_400_BAD_REQUEST, "Provide station_id or destination_lat and destination_lon")

    graph: Optional[RoadGraph] = None
    if payload.graph is not None:
        graph = RoadGraph()
        for node in payload.graph.intersections:
            graph.add_intersection(node.id, node.latitude, node.longitude)
        for road in payload.graph.roads:
            graph.add_road(road.source_id, road.target_id, road.distance_km, bidirectional=road.bidirectional)

    return compute_route_to_station(
        graph=graph,
        driver_lat=payload.start_lat,
        driver_lon=payload.start_lon,
        target_station_lat=target_lat,
        target_station_lon=target_lon,
        algorithm=payload.algorithm,
    )


# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# 5. GET COMPATIBLE STATIONS FOR VEHICLE
# (MUST BE PLACED BEFORE /{station_id})
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
@router.get(
    "/compatible",
    summary="Fetch stations compatible with user's vehicle",
    description="Returns only charging stations that have connectors matching the user's selected EV.",
)
def get_compatible_stations(
    vehicle_id: int = Query(..., description="ID of the registered vehicle"),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_current_user),
):
    vehicle = (
        db.query(Vehicle)
        .filter(Vehicle.id == vehicle_id, Vehicle.user_id == current_user.id)
        .first()
    )

    if not vehicle:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Vehicle with ID {vehicle_id} not found in your garage",
        )

    target_connector = vehicle.connector_type.strip()

    if db.bind.dialect.name == "postgresql":
        rows = db.execute(text("SELECT public.catalog_discovery(NULL,NULL)")).scalar() or []
        normalize = lambda value: "".join(c for c in value.lower() if c.isalnum())
        rows = [s for s in rows if any(normalize(c["connector_type"]) == normalize(target_connector) for c in s["connectors"])]
        return {
            "vehicle": {"id": vehicle.id, "name": f"{vehicle.make} {vehicle.model}", "year": vehicle.year, "connector_type": target_connector},
            "total_compatible": len(rows),
            "stations": [{**s, "is_compatible": True} for s in rows],
        }

    compatible_stations = (
        db.query(Station)
        .options(joinedload(Station.connectors))
        .join(Connector, Station.id == Connector.station_id)
        .filter(Station.is_active == True, Connector.is_active == True)
        .filter(Connector.connector_type.ilike(f"%{target_connector}%"))
        .distinct()
        .all()
    )

    return {
        "vehicle": {
            "id": vehicle.id,
            "name": f"{vehicle.make} {vehicle.model}",
            "year": vehicle.year,
            "connector_type": target_connector,
            "battery_capacity_kwh": float(vehicle.battery_capacity_kwh) if vehicle.battery_capacity_kwh else None,
            "battery_kwh": float(vehicle.battery_capacity_kwh) if vehicle.battery_capacity_kwh else None,
        },
        "total_compatible": len(compatible_stations),
        "stations": [serialize_station(s, matching_connector_type=target_connector) for s in compatible_stations],
    }


# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
# 6. GET SINGLE STATION BY ID
# ━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━━
@router.get(
    "/{station_id}",
    summary="Fetch station by ID",
)
def get_station_by_id(station_id: int, db: Session = Depends(get_db)):
    if db.bind.dialect.name == "postgresql":
        rows = db.execute(text("SELECT public.catalog_discovery(:station,NULL)"), {"station": station_id}).scalar() or []
        if not rows:
            raise HTTPException(status_code=404, detail="Station not found")
        return rows[0]
    s = (
        db.query(Station)
        .options(joinedload(Station.connectors))
        .filter(Station.id == station_id, Station.is_active == True)
        .first()
    )
    if not s:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail=f"Station with ID {station_id} not found",
        )
    return serialize_station(s)
