"""Road graph and route calculation service backed by the internal C# DSA engine.

Preserves the existing Python API (`RoadGraph`, `RoadEdge`, `dijkstra_shortest_path`,
`a_star_search`, `compute_route_to_station`) while delegating Dijkstra, A*, and
Haversine route computation to the C# NativeAOT DSA engine via `csharp_engine`.
"""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any, Dict, List, Optional, Tuple

from app.dsa_bridge.csharp_engine import get_dsa_engine
from app.services.spatial_index import haversine_km


@dataclass
class RoadEdge:
    """Represents a road connection between two intersections."""
    target_intersection_id: int
    distance_km: float


class RoadGraph:
    """Directed road graph using adjacency-list representation."""

    def __init__(self) -> None:
        self._adjacency: Dict[int, List[RoadEdge]] = {}
        self._coordinates: Dict[int, Tuple[float, float]] = {}

    def add_intersection(self, intersection_id: int, latitude: float, longitude: float) -> None:
        if not (-90.0 <= latitude <= 90.0) or not (-180.0 <= longitude <= 180.0):
            raise ValueError(f"Invalid coordinates ({latitude}, {longitude}) for intersection {intersection_id}")
        if intersection_id not in self._adjacency:
            self._adjacency[intersection_id] = []
        self._coordinates[intersection_id] = (float(latitude), float(longitude))

    def add_road(
        self,
        source_id: int,
        target_id: int,
        distance_km: float,
        source_lat: Optional[float] = None,
        source_lon: Optional[float] = None,
        target_lat: Optional[float] = None,
        target_lon: Optional[float] = None,
        bidirectional: bool = False,
    ) -> None:
        if distance_km < 0:
            raise ValueError("distance_km must be non-negative")

        if source_id not in self._adjacency:
            self.add_intersection(source_id, source_lat or 0.0, source_lon or 0.0)
        if target_id not in self._adjacency:
            self.add_intersection(target_id, target_lat or 0.0, target_lon or 0.0)

        if source_lat is not None:
            self._coordinates[source_id] = (
                float(source_lat),
                float(source_lon if source_lon is not None else self._coordinates[source_id][1]),
            )
        if target_lat is not None:
            self._coordinates[target_id] = (
                float(target_lat),
                float(target_lon if target_lon is not None else self._coordinates[target_id][1]),
            )

        existing_targets = {edge.target_intersection_id for edge in self._adjacency[source_id]}
        if target_id not in existing_targets:
            self._adjacency[source_id].append(RoadEdge(target_intersection_id=target_id, distance_km=float(distance_km)))

        if bidirectional:
            rev_targets = {edge.target_intersection_id for edge in self._adjacency[target_id]}
            if source_id not in rev_targets:
                self._adjacency[target_id].append(RoadEdge(target_intersection_id=source_id, distance_km=float(distance_km)))

    def get_neighbors(self, vertex_id: int) -> List[RoadEdge]:
        return self._adjacency.get(vertex_id, [])

    def has_vertex(self, vertex_id: int) -> bool:
        return vertex_id in self._adjacency

    def to_protocol_dict(self) -> Dict[str, Any]:
        intersections = [
            {"id": int(vid), "latitude": float(lat), "longitude": float(lon)}
            for vid, (lat, lon) in self._coordinates.items()
        ]
        for vid in self._adjacency:
            if vid not in self._coordinates:
                intersections.append({"id": int(vid), "latitude": 0.0, "longitude": 0.0})

        roads = [
            {
                "source_id": int(src),
                "target_id": int(edge.target_intersection_id),
                "distance_km": float(edge.distance_km),
                "bidirectional": False,
            }
            for src, edges in self._adjacency.items()
            for edge in edges
        ]
        return {"intersections": intersections, "roads": roads}


def dijkstra_shortest_path(
    graph: RoadGraph,
    start_id: int,
    target_id: int,
) -> Optional[List[int]]:
    """Find the shortest path from start to target using C# Dijkstra's algorithm."""
    if not graph.has_vertex(start_id) or not graph.has_vertex(target_id):
        return None

    res = get_dsa_engine().execute(
        "calculate_route",
        {
            "algorithm": "Dijkstra",
            "start_node_id": int(start_id),
            "target_node_id": int(target_id),
            "graph": graph.to_protocol_dict(),
        },
    )
    if not res.get("success"):
        return None
    return [int(n) for n in (res.get("path") or [])]


def a_star_search(
    graph: RoadGraph,
    start_id: int,
    target_id: int,
) -> Optional[List[int]]:
    """Find the shortest path from start to target using C# A* search with Haversine heuristic."""
    if not graph.has_vertex(start_id) or not graph.has_vertex(target_id):
        return None

    res = get_dsa_engine().execute(
        "calculate_route",
        {
            "algorithm": "AStar",
            "start_node_id": int(start_id),
            "target_node_id": int(target_id),
            "graph": graph.to_protocol_dict(),
        },
    )
    if not res.get("success"):
        return None
    return [int(n) for n in (res.get("path") or [])]


def compute_route_to_station(
    graph: Optional[RoadGraph],
    driver_lat: float,
    driver_lon: float,
    target_station_lat: float,
    target_station_lon: float,
    algorithm: str = "AStar",
) -> Dict[str, Any]:
    """Compute a route from the driver's location to a charging station via C# DSA engine."""
    payload: Dict[str, Any] = {
        "start": [float(driver_lat), float(driver_lon)],
        "destination": [float(target_station_lat), float(target_station_lon)],
        "algorithm": algorithm,
    }
    if graph is not None and graph._adjacency:
        payload["graph"] = graph.to_protocol_dict()

    res = get_dsa_engine().execute("calculate_route", payload)
    distance = res.get("distance")
    waypoints = res.get("waypoints") or []
    is_road = bool(res.get("is_road_network", False))

    return {
        "success": bool(res.get("success", False)),
        "algorithm": res.get("algorithm", algorithm),
        "distance_km": distance,
        "reference_distance_km": round(float(distance), 2) if distance is not None else round(
            haversine_km(driver_lat, driver_lon, target_station_lat, target_station_lon), 2
        ),
        "distance_kind": res.get("distance_kind", "straight_line_haversine"),
        "is_road_network": is_road,
        "path": res.get("path") or [],
        "waypoints": waypoints,
        "message": res.get("message") or res.get("error") or "",
    }
