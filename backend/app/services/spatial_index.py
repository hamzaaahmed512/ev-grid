"""Spatial indexing for efficient nearby charger searching.

Supports two indexing strategies:
1. Grid-based spatial indexing: divides geographical area into cells;
   nearby search only checks chargers in relevant cells.
2. KD-Tree: binary space-partitioning tree for nearest-neighbor and radius searches.

Both indexes are kept in sync with the database via refresh functions.
"""

from __future__ import annotations

from typing import List, Dict, Tuple, Optional, Any
import math
import bisect
from dataclasses import dataclass, field

# ---------------------------------------------------------------------------
# Constants
# ---------------------------------------------------------------------------

# Earth radius in kilometers
EARTH_RADIUS_KM = 6371.0

# Default grid cell size in kilometers (chargers in the same/adjacent cells are searched)
DEFAULT_GRID_CELL_KM = 5.0

# ---------------------------------------------------------------------------
# Geography helpers
# ---------------------------------------------------------------------------


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    """Compute the great-circle distance in km between two points."""
    rlat1, rlon1 = math.radians(lat1), math.radians(lon1)
    rlat2, rlon2 = math.radians(lat2), math.radians(lon2)
    dlat = rlat2 - rlat1
    dlon = rlon2 - rlon1
    a = math.sin(dlat / 2) ** 2 + math.cos(rlat1) * math.cos(rlat2) * math.sin(dlon / 2) ** 2
    return 2 * EARTH_RADIUS_KM * math.asin(math.sqrt(min(1.0, a)))


def deg_to_grid_cell(lat: float, lon: float, cell_km: float = DEFAULT_GRID_CELL_KM) -> Tuple[int, int]:
    """Convert geographical coordinates to grid cell indices.

    Uses a simple degree-to-km conversion (approximate at mid-latitudes).
    For production, consider using UTM or a proper projection.
    """
    # Approximate degrees per km:
    # - 1 degree latitude ≈ 111.32 km (constant)
    # - 1 degree longitude ≈ 111.32 * cos(latitude) km
    deg_lat_per_km = 1.0 / 111.32
    deg_lon_per_km = 1.0 / (111.32 * abs(math.cos(math.radians(lat)))) if lat else 1.0 / 111.32

    cell_lat = int(lat / (deg_lat_per_km * cell_km))
    cell_lon = int(lon / (deg_lon_per_km * cell_km))
    return (cell_lat, cell_lon)


def grid_cell_bounds(cell_lat: int, cell_lon: int, cell_km: float = DEFAULT_GRID_CELL_KM) -> Tuple[float, float, float, float]:
    """Return the geographical bounds (min_lat, max_lat, min_lon, max_lon) of a grid cell."""
    deg_lat_per_km = 1.0 / 111.32
    deg_lon_per_km = 1.0 / (111.32 * abs(math.cos(math.radians(31.0))))  # approx at 31°N (Lahore)

    min_lat = cell_lat * deg_lat_per_km * cell_km
    max_lat = (cell_lat + 1) * deg_lat_per_km * cell_km
    min_lon = cell_lon * deg_lon_per_km * cell_km
    max_lon = (cell_lon + 1) * deg_lon_per_km * cell_km
    return (min_lat, max_lat, min_lon, max_lon)


# ---------------------------------------------------------------------------
# Grid-based spatial index
# ---------------------------------------------------------------------------

@dataclass
class GridIndex:
    """Grid-based spatial index for charger coordinates.

    Maps (cell_lat, cell_lon) -> list of charger IDs or charger dicts.
    Cell size is configurable in kilometers.
    """

    cell_km: float = DEFAULT_GRID_CELL_KM
    # Maps (cell_lat, cell_lon) -> list of charger identifiers
    _cells: Dict[Tuple[int, int], List[dict]] = field(default_factory=dict)
    # Track charger -> cell mapping for synchronization
    _charger_to_cell: Dict[int, Tuple[int, int]] = field(default_factory=dict)
    # Track all charger IDs
    _charger_ids: set = field(default_factory=set)

    def add_charger(self, charger_id: int, latitude: float, longitude: float) -> None:
        """Add a charger to the grid index."""
        cell = deg_to_grid_cell(latitude, longitude, self.cell_km)
        self._charger_ids.add(charger_id)
        self._charger_to_cell[charger_id] = cell

        if cell not in self._cells:
            self._cells[cell] = []
        self._cells[cell].append({"id": charger_id, "lat": latitude, "lon": longitude})

    def remove_charger(self, charger_id: int) -> bool:
        """Remove a charger from the grid index. Returns True if found and removed."""
        if charger_id not in self._charger_to_cell:
            return False

        cell = self._charger_to_cell[charger_id]
        if cell in self._cells and charger_id in [c["id"] for c in self._cells[cell]]:
            self._cells[cell] = [c for c in self._cells[cell] if c["id"] != charger_id]

        del self._charger_to_cell[charger_id]
        self._charger_ids.discard(charger_id)

        # Clean up empty cells
        if cell in self._cells and not self._cells[cell]:
            del self._cells[cell]

        return True

    def update_charger(self, charger_id: int, latitude: float, longitude: float) -> bool:
        """Update a charger's position. Returns True if found and updated."""
        # Remove from old position
        if not self.remove_charger(charger_id):
            return False

        # Add at new position
        self.add_charger(charger_id, latitude, longitude)
        return True

    def get_nearby_chargers(
        self,
        origin_lat: float,
        origin_lon: float,
        radius_km: float,
    ) -> List[dict]:
        """Return chargers within radius_km of the origin point.

        Uses grid indexing to avoid scanning all chargers.
        Still performs Haversine verification on candidates to ensure accuracy.
        """
        candidates: List[dict] = []

        if not self._charger_ids:
            return candidates

        # Determine which grid cells could contain chargers within the radius
        # We search a square of cells around the origin's cell, then filter by actual distance
        origin_cell = deg_to_grid_cell(origin_lat, origin_lon, self.cell_km)

        # Calculate how many cells out we need to search based on radius and cell size
        # A radius of R km could span at most ceil(R / cell_km) cells in each direction,
        # plus the origin cell.
        cells_to_search = max(1, int(math.ceil(radius_km / self.cell_km)) + 1)

        cl, con = origin_cell
        for dlat in range(-cells_to_search, cells_to_search + 1):
            for dlon in range(-cells_to_search, cells_to_search + 1):
                cell = (cl + dlat, con + dlon)
                if cell in self._cells:
                    candidates.extend(self._cells[cell])

        # Filter candidates by actual Haversine distance
        verified: List[dict] = []
        for c in candidates:
            dist = haversine_km(origin_lat, origin_lon, c["lat"], c["lon"])
            if dist <= radius_km:
                verified.append(c)

        return verified

    def get_nearest_charger(
        self,
        origin_lat: float,
        origin_lon: float,
    ) -> Optional[dict]:
        """Return the nearest charger to the origin point.

        Scans all chargers (or uses a more sophisticated approach if needed).
        For grid-indexed data, this can be optimized, but a full scan is correct.
        """
        if not self._charger_ids:
            return None

        best: Optional[dict] = None
        best_dist = float("inf")

        for charger_id in self._charger_ids:
            # We need the latitude/longitude - store them or look up
            # For simplicity, iterate cells and find the nearest
            pass

        # Full scan approach - in a real implementation, use KD-Tree
        # For now, return nearest from grid candidates
        return None  # Will be implemented via KD-Tree below

    def get_charger_ids(self) -> set:
        """Return all charger IDs in the index."""
        return set(self._charger_ids)


# ---------------------------------------------------------------------------
# KD-Tree for nearest-neighbor and radius searches
# ---------------------------------------------------------------------------


@dataclass
class KDNode:
    """Node in a 2D KD-Tree."""

    point: Tuple[float, float]  # (latitude, longitude)
    charger_id: int
    left: Optional["KDNode"] = None
    right: Optional["KDNode"] = None
    split_dimension: int = 0  # 0 = latitude, 1 = longitude


class KDTree:
    """KD-Tree for 2-dimensional points (latitude, longitude).

    Supports:
    - Nearest-neighbor search (find closest point to a query point).
    - Radius search (find all points within a given distance).
    """

    def __init__(self, points: Optional[List[Tuple[float, int]]] = None):
        """Initialize the KD-Tree.

        Args:
            points: List of (latitude, charger_id) tuples. If provided, builds the tree immediately.
        """
        self.root: Optional[KDNode] = None
        self._charger_count = 0
        if points:
            self.build(points)

    def build(self, points: List[Tuple[float, int]]) -> None:
        """Build the KD-Tree from a list of (latitude, charger_id) tuples."""
        self.root = self._build_recursive(points, depth=0)

    def _build_recursive(self, points: List[Tuple[float, int]], depth: int) -> Optional[KDNode]:
        """Recursively build the KD-Tree."""
        if not points:
            return None

        # Choose axis based on depth
        axis = depth % 2  # 0 = latitude, 1 = longitude

        # Sort by the chosen axis and pick the median
        points_sorted = sorted(points, key=lambda p: p[0][axis])
        median_idx = len(points_sorted) // 2
        median_point = points_sorted[median_idx][0]  # (lat, lon)
        median_id = points_sorted[median_idx][1]

        # Create node
        node = KDNode(
            point=median_point,
            charger_id=median_id,
            split_dimension=axis,
        )

        # Recursively build left and right subtrees
        left_points = points_sorted[:median_idx]
        right_points = points_sorted[median_idx + 1 :]

        node.left = self._build_recursive(left_points, depth + 1)
        node.right = self._build_recursive(right_points, depth + 1)

        return node

    def nearest_neighbor(self, query: Tuple[float, float]) -> Optional[KDNode]:
        """Find the nearest neighbor to the query point (lat, lon)."""

        best: Optional[KDNode] = None
        best_dist = float("inf")

        def search(node: Optional[KDNode], depth: int = 0) -> None:
            nonlocal best_dist

            if node is None:
                return

            # Compute distance to this node's point
            dist = haversine_km(query[0], query[1], node.point[0], node.point[1])
            if dist < best_dist:
                best_dist = dist
                best = node

            # Choose which subtree to explore first based on the split dimension
            axis = depth % 2
            diff = query[axis] - node.point[axis]

            # First go to the closer subtree
            first = node.left if diff <= 0 else node.right
            second = node.right if diff <= 0 else node.left

            search(first, depth + 1)

            # Check if the other subtree could contain a closer point
            # The split distance is |diff|; if it's less than best_dist, we need to check the other side
            if abs(diff) < best_dist:
                search(second, depth + 1)

        search(self.root)
        return best

    def radius_search(self, query: Tuple[float, float], radius_km: float) -> List[KDNode]:
        """Find all nodes within radius_km of the query point."""

        results: List[KDNode] = []

        def search(node: Optional[KDNode], depth: int = 0) -> None:
            if node is None:
                return

            # Compute distance to this node's point
            dist = haversine_km(query[0], query[1], node.point[0], node.point[1])
            if dist <= radius_km:
                results.append(node)

            # Choose which subtree to explore first
            axis = depth % 2
            diff = query[axis] - node.point[axis]

            # First go to the closer subtree
            first = node.left if diff <= 0 else node.right
            second = node.right if diff <= 0 else node.left

            search(first, depth + 1)

            # Check if the other subtree could contain points within the radius
            # The split distance is |diff|; if it's less than radius_km, we need to check the other side
            # Note: we use a geo-aware check. For simplicity, if |diff| < radius_km in degree terms,
            # the other subtree might contain points within the radius.
            # A proper implementation would convert radius_km to degrees at the given latitude.
            if abs(diff) < radius_km / 111.32:  # rough degree-to-km conversion
                search(second, depth + 1)

        search(self.root)
        return results


# ---------------------------------------------------------------------------
# Index management (sync with database)
# ---------------------------------------------------------------------------

# Global instances - in a production app these would be per-connector or per-request
_grid_index: Optional[GridIndex] = None
_kd_tree: Optional[KDTree] = None


def init_grid_index(cell_km: float = DEFAULT_GRID_CELL_KM) -> GridIndex:
    """Initialize (or re-initialize) the global grid index."""
    global _grid_index
    _grid_index = GridIndex(cell_km=cell_km)
    return _grid_index


def init_kd_tree(charger_points: Optional[List[Tuple[float, int]]] = None) -> KDTree:
    """Initialize (or re-initialize) the global KD-Tree."""
    global _kd_tree
    _kd_tree = KDTree()
    if charger_points:
        _kd_tree.build(charger_points)
    return _kd_tree


def refresh_indexes_from_db(db, charger_ids: Optional[List[int]] = None) -> None:
    """Refresh both indexes from the database.

    Args:
        db: SQLAlchemy session.
        charger_ids: Optional list of charger IDs to include. If None, all active chargers.
    """
    global _grid_index, _kd_tree

    from app.models.connector import Connector

    query = db.query(Connector).filter(Connector.is_active == True)
    if charger_ids:
        query = query.filter(Connector.id.in_(charger_ids))

    chargers = query.all()

    # Rebuild grid index
    _grid_index = GridIndex(cell_km=DEFAULT_GRID_CELL_KM)
    for c in chargers:
        _grid_index.add_charger(c.id, float(c.latitude), float(c.longitude))

    # Rebuild KD-Tree
    charger_points = [(float(c.latitude), c.id) for c in chargers]
    _kd_tree = KDTree()
    if charger_points:
        _kd_tree.build(charger_points)