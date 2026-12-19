"""Cross-language Performance Benchmarking Suite (Python vs C# DSA Engine).

Compares on reproducible synthetic datasets:
1. Spatial Queries: Linear Scan vs Grid Index vs KD-Tree (Python vs C#)
2. Top-K Selection: Full Sorting vs Heap Top-K (Python vs C#)
3. Booking Overlap: Linear Scan vs Sorted Array vs Interval Tree (Python vs C#)
4. Routing: Dijkstra vs A* (Python vs C#)
5. Python <-> C# persistent worker IPC overhead (mean, p50, p95, p99)

Never executed automatically on backend startup.
"""

from __future__ import annotations

import bisect
import heapq
import json
import math
import os
import random
import statistics
import time
from pathlib import Path
from typing import Any, Callable, Dict, List, Optional, Tuple

import matplotlib
matplotlib.use("Agg")
import matplotlib.pyplot as plt

from app.dsa_bridge.csharp_engine import get_dsa_engine

EARTH_RADIUS_KM = 6371.0
DEFAULT_RESULTS_DIR = Path(__file__).resolve().parent / "results"


def _haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    rlat1, rlon1 = math.radians(lat1), math.radians(lon1)
    rlat2, rlon2 = math.radians(lat2), math.radians(lon2)
    dlat = rlat2 - rlat1
    dlon = rlon2 - rlon1
    a = math.sin(dlat * 0.5) ** 2 + math.cos(rlat1) * math.cos(rlat2) * math.sin(dlon * 0.5) ** 2
    return 2.0 * EARTH_RADIUS_KM * math.asin(math.sqrt(min(1.0, max(0.0, a))))


def _percentile(sorted_vals: List[float], p: float) -> float:
    if not sorted_vals:
        return 0.0
    if len(sorted_vals) == 1:
        return sorted_vals[0]
    idx = p * (len(sorted_vals) - 1)
    lo = int(math.floor(idx))
    hi = int(math.ceil(idx))
    if lo == hi:
        return sorted_vals[lo]
    w = idx - lo
    return sorted_vals[lo] * (1.0 - w) + sorted_vals[hi] * w


def _measure(n: int, algorithm: str, iterations: int, fn: Callable[[], int]) -> Dict[str, Any]:
    samples: List[float] = []
    count = 0
    for _ in range(iterations):
        t0 = time.perf_counter()
        count = fn()
        samples.append((time.perf_counter() - t0) * 1000.0)
    samples.sort()
    return {
        "n": n,
        "algorithm": algorithm,
        "iterations": iterations,
        "mean_ms": round(statistics.mean(samples), 5),
        "min_ms": round(samples[0], 5),
        "p50_ms": round(_percentile(samples, 0.50), 5),
        "p95_ms": round(_percentile(samples, 0.95), 5),
        "p99_ms": round(_percentile(samples, 0.99), 5),
        "result_count": count,
    }


# ---------------------------------------------------------------------------
# Pure-Python Reference Implementations (for apples-to-apples comparison)
# ---------------------------------------------------------------------------

class _PyGridIndex:
    def __init__(self, cell_km: float = 5.0) -> None:
        self.cell_km = cell_km
        self.step = cell_km / 111.32
        self.cells: Dict[Tuple[int, int], List[Tuple[int, float, float]]] = {}

    def add(self, pid: int, lat: float, lon: float) -> None:
        cell = (int(math.floor(lat / self.step)), int(math.floor(lon / self.step)))
        self.cells.setdefault(cell, []).append((pid, lat, lon))

    def nearby(self, lat: float, lon: float, radius_km: float) -> List[int]:
        clat = int(math.floor(lat / self.step))
        clon = int(math.floor(lon / self.step))
        max_lat = min(89.5, abs(lat) + radius_km / 110.57)
        min_cos = max(0.01, math.cos(math.radians(max_lat)))
        lat_span = int(math.ceil(radius_km / (self.cell_km * 0.99))) + 1
        lon_span = int(math.ceil(radius_km / (self.cell_km * min_cos * 0.99))) + 1
        hits: List[int] = []
        for dl in range(-lat_span, lat_span + 1):
            for dn in range(-lon_span, lon_span + 1):
                for pid, plat, plon in self.cells.get((clat + dl, clon + dn), ()):
                    if _haversine_km(lat, lon, plat, plon) <= radius_km:
                        hits.append(pid)
        return hits


class _PyKDNode:
    __slots__ = ("pid", "lat", "lon", "left", "right")

    def __init__(self, pid: int, lat: float, lon: float, left=None, right=None) -> None:
        self.pid = pid
        self.lat = lat
        self.lon = lon
        self.left = left
        self.right = right


def _build_py_kd(pts: List[Tuple[int, float, float]], depth: int = 0) -> Optional[_PyKDNode]:
    if not pts:
        return None
    axis = 1 if (depth & 1) == 0 else 2
    pts_sorted = sorted(pts, key=lambda x: x[axis])
    mid = len(pts_sorted) // 2
    pid, lat, lon = pts_sorted[mid]
    return _PyKDNode(
        pid,
        lat,
        lon,
        _build_py_kd(pts_sorted[:mid], depth + 1),
        _build_py_kd(pts_sorted[mid + 1:], depth + 1),
    )


def _py_kd_radius(root: Optional[_PyKDNode], qlat: float, qlon: float, radius_km: float) -> List[int]:
    hits: List[int] = []

    def search(node: Optional[_PyKDNode], depth: int) -> None:
        if node is None:
            return
        if _haversine_km(qlat, qlon, node.lat, node.lon) <= radius_km:
            hits.append(node.pid)
        axis = depth & 1
        diff = (qlat - node.lat) if axis == 0 else (qlon - node.lon)
        first, second = (node.left, node.right) if diff <= 0 else (node.right, node.left)
        search(first, depth + 1)
        if axis == 0:
            plane_km = abs(qlat - node.lat) * 110.57
        else:
            dlon = abs(qlon - node.lon)
            plane_km = 0.0 if dlon > 90.0 else EARTH_RADIUS_KM * math.asin(min(1.0, abs(math.cos(math.radians(qlat)) * math.sin(math.radians(dlon)))))
        if plane_km <= radius_km + 1e-9:
            search(second, depth + 1)

    search(root, 0)
    return hits


def _py_dijkstra(adj: Dict[int, List[Tuple[int, float]]], start: int, target: int) -> int:
    pq: List[Tuple[float, int]] = [(0.0, start)]
    best = {start: 0.0}
    while pq:
        d, u = heapq.heappop(pq)
        if d > best.get(u, float("inf")):
            continue
        if u == target:
            return 1
        for v, w in adj.get(u, ()):
            nd = d + w
            if nd < best.get(v, float("inf")):
                best[v] = nd
                heapq.heappush(pq, (nd, v))
    return 0


def _py_astar(adj: Dict[int, List[Tuple[int, float]]], coords: Dict[int, Tuple[float, float]], start: int, target: int) -> int:
    tlat, tlon = coords[target]
    pq: List[Tuple[float, int]] = [(_haversine_km(*coords[start], tlat, tlon), start)]
    g = {start: 0.0}
    while pq:
        f, u = heapq.heappop(pq)
        if u == target:
            return 1
        gu = g[u]
        if f > gu + _haversine_km(*coords[u], tlat, tlon) + 1e-12:
            continue
        for v, w in adj.get(u, ()):
            ng = gu + w
            if ng < g.get(v, float("inf")):
                g[v] = ng
                nf = ng + _haversine_km(*coords[v], tlat, tlon)
                heapq.heappush(pq, (nf, v))
    return 0


# ---------------------------------------------------------------------------
# Python Benchmark Runners
# ---------------------------------------------------------------------------

def run_python_benchmarks(iterations: int = 10, seed: int = 42) -> Dict[str, Any]:
    spatial_sizes = [100, 500, 2000, 5000]
    topk_sizes = [100, 1000, 5000, 20000]
    booking_sizes = [50, 200, 1000, 5000]
    routing_sizes = [100, 500, 1500, 3000]

    spatial_results: List[Dict[str, Any]] = []
    origin_lat, origin_lon, radius_km = 31.517, 74.349, 10.0

    for n in spatial_sizes:
        rng = random.Random(seed + n)
        pts = [(i + 1, 31.5 + (rng.random() - 0.5) * 0.6, 74.3 + (rng.random() - 0.5) * 0.6) for i in range(n)]
        grid = _PyGridIndex(5.0)
        for pid, lat, lon in pts:
            grid.add(pid, lat, lon)
        kd = _build_py_kd(pts)

        spatial_results.append(_measure(n, "LinearScan", iterations, lambda: sum(
            1 for _, lat, lon in pts if _haversine_km(origin_lat, origin_lon, lat, lon) <= radius_km
        )))
        spatial_results.append(_measure(n, "GridIndex", iterations, lambda: len(grid.nearby(origin_lat, origin_lon, radius_km))))
        spatial_results.append(_measure(n, "KDTree", iterations, lambda: len(_py_kd_radius(kd, origin_lat, origin_lon, radius_km))))

    topk_results: List[Dict[str, Any]] = []
    k = 10
    for n in topk_sizes:
        rng = random.Random(seed + n)
        cands = [(i + 1, rng.random(), rng.random() * 50.0) for i in range(n)]
        topk_results.append(_measure(n, "FullSort", iterations, lambda: len(sorted(cands, key=lambda c: (-c[1], c[2], c[0]))[:k])))
        topk_results.append(_measure(n, "HeapTopK", iterations, lambda: len(heapq.nlargest(k, cands, key=lambda c: (c[1], -c[2], -c[0])))))

    booking_results: List[Dict[str, Any]] = []
    base_ms = 1_700_000_000_000
    for n in booking_sizes:
        rng = random.Random(seed + n)
        occupied: List[Tuple[int, int]] = []
        cursor = base_ms
        for _ in range(n):
            s = cursor + rng.randint(0, 60) * 60_000
            e = s + rng.randint(15, 90) * 60_000
            occupied.append((s, e))
            cursor = e
        span = max(60_000, cursor - base_ms)
        queries = []
        for _ in range(200):
            qs = base_ms + int(rng.random() * span)
            queries.append((qs, qs + 45 * 60_000))

        starts = [iv[0] for iv in occupied]
        latest_ends = []
        mx = 0
        for _, e in occupied:
            mx = max(mx, e)
            latest_ends.append(mx)

        def _scan():
            ok = 0
            for qs, qe in queries:
                if not any(s < qe and qs < e for s, e in occupied):
                    ok += 1
            return ok

        def _sorted_bisect():
            ok = 0
            for qs, qe in queries:
                pos = bisect.bisect_left(starts, qe)
                if pos == 0 or latest_ends[pos - 1] <= qs:
                    ok += 1
            return ok

        booking_results.append(_measure(n, "LinearBookingScan", iterations, _scan))
        booking_results.append(_measure(n, "SortedArrayBinarySearch", iterations, _sorted_bisect))

    routing_results: List[Dict[str, Any]] = []
    for n in routing_sizes:
        side = max(5, math.ceil(math.sqrt(n)))
        total_nodes = side * side
        rng = random.Random(seed + n)
        adj: Dict[int, List[Tuple[int, float]]] = {}
        coords: Dict[int, Tuple[float, float]] = {}

        def nid(r: int, c: int) -> int:
            return r * side + c + 1

        for r in range(side):
            for c in range(side):
                u = nid(r, c)
                coords[u] = (31.3 + r * 0.015 + (rng.random() - 0.5) * 0.002, 74.1 + c * 0.015 + (rng.random() - 0.5) * 0.002)
                adj[u] = []
        for r in range(side):
            for c in range(side):
                u = nid(r, c)
                if c + 1 < side:
                    v = nid(r, c + 1)
                    d = _haversine_km(*coords[u], *coords[v]) * (1.05 + rng.random() * 0.25)
                    adj[u].append((v, d))
                    adj[v].append((u, d))
                if r + 1 < side:
                    v = nid(r + 1, c)
                    d = _haversine_km(*coords[u], *coords[v]) * (1.05 + rng.random() * 0.25)
                    adj[u].append((v, d))
                    adj[v].append((u, d))

        s_id, t_id = nid(0, 0), nid(side - 1, side - 1)
        routing_results.append(_measure(total_nodes, "Dijkstra", iterations, lambda: _py_dijkstra(adj, s_id, t_id)))
        routing_results.append(_measure(total_nodes, "AStar", iterations, lambda: _py_astar(adj, coords, s_id, t_id)))

    return {
        "spatial": spatial_results,
        "top_k": topk_results,
        "booking": booking_results,
        "routing": routing_results,
    }


def benchmark_ipc_overhead(iterations: int = 100) -> Dict[str, Any]:
    engine = get_dsa_engine()
    engine.start()
    # Warmup
    engine.execute("health")
    engine.execute("calculate_route", {"start": [31.5204, 74.3587], "destination": [31.4504, 73.1350]})

    health_stats = _measure(1, "WorkerIPC_Health", iterations, lambda: 1 if engine.execute("health").get("success") else 0)
    route_stats = _measure(1, "WorkerIPC_Route", iterations, lambda: 1 if engine.execute("calculate_route", {
        "start": [31.5204, 74.3587],
        "destination": [31.4504, 73.1350],
    }).get("success") else 0)
    battery_stats = _measure(1, "WorkerIPC_BatteryRange", iterations, lambda: 1 if engine.execute("calculate_battery_range", {
        "battery_capacity_kwh": 64.0,
        "safety_factor": 0.8,
    }).get("success") else 0)

    return {"health": health_stats, "route": route_stats, "battery_range": battery_stats}


# ---------------------------------------------------------------------------
# Plotting
# ---------------------------------------------------------------------------

def _plot_category(
    py_rows: List[Dict[str, Any]],
    cs_rows: List[Dict[str, Any]],
    title: str,
    xlabel: str,
    output_path: Path,
) -> str:
    plt.figure(figsize=(10, 6))

    def _series(rows: List[Dict[str, Any]], prefix: str, marker: str, linestyle: str) -> None:
        by_algo: Dict[str, List[Tuple[int, float]]] = {}
        for row in rows:
            by_algo.setdefault(row["algorithm"], []).append((int(row["n"]), float(row["mean_ms"])))
        for algo, pts in sorted(by_algo.items()):
            pts.sort(key=lambda x: x[0])
            xs = [p[0] for p in pts]
            ys = [max(p[1], 1e-4) for p in pts]
            plt.plot(xs, ys, marker=marker, linestyle=linestyle, linewidth=2, label=f"{prefix} {algo}")

    _series(py_rows, "Python", "o", "--")
    _series(cs_rows, "C#", "s", "-")

    plt.xscale("log")
    plt.yscale("log")
    plt.xlabel(xlabel)
    plt.ylabel("Mean Execution Time (ms)")
    plt.title(title)
    plt.grid(True, which="both", linestyle="--", alpha=0.5)
    plt.legend(fontsize=8, ncol=2)
    plt.tight_layout()
    plt.savefig(output_path, dpi=150)
    plt.close()
    return str(output_path)


def run_all_benchmarks(output_dir: Optional[str | Path] = None, iterations: int = 10, seed: int = 42) -> Dict[str, Any]:
    out_dir = Path(output_dir) if output_dir else DEFAULT_RESULTS_DIR
    out_dir.mkdir(parents=True, exist_ok=True)

    py_results = run_python_benchmarks(iterations=iterations, seed=seed)
    cs_response = get_dsa_engine().execute(
        "run_benchmarks",
        {"iterations": iterations, "seed": seed},
        timeout_seconds=60.0,
    )
    cs_results = cs_response["benchmarks"]
    ipc_results = benchmark_ipc_overhead(iterations=100)

    plots = {
        "spatial": _plot_category(
            py_results["spatial"],
            cs_results["spatial"],
            "Spatial Search: Linear vs Grid Index vs KD-Tree (Python vs C#)",
            "Number of Chargers (n)",
            out_dir / "spatial_benchmark.png",
        ),
        "top_k": _plot_category(
            py_results["top_k"],
            cs_results["top_k"],
            "Ranking Selection: Full Sort vs Heap Top-K (Python vs C#)",
            "Number of Candidates (n)",
            out_dir / "topk_benchmark.png",
        ),
        "booking": _plot_category(
            py_results["booking"],
            cs_results["booking"],
            "Booking Overlap (200 queries): Linear Scan vs Sorted Array vs Interval Tree",
            "Existing Bookings (n)",
            out_dir / "booking_benchmark.png",
        ),
        "routing": _plot_category(
            py_results["routing"],
            cs_results["routing"],
            "Shortest-Path Routing: Dijkstra vs A* (Python vs C#)",
            "Road Graph Intersections (n)",
            out_dir / "routing_benchmark.png",
        ),
    }

    report = {
        "seed": seed,
        "iterations": iterations,
        "python": py_results,
        "csharp": cs_results,
        "ipc_overhead": ipc_results,
        "plots": plots,
    }
    report_path = out_dir / "benchmark_results.json"
    report_path.write_text(json.dumps(report, indent=2), encoding="utf-8")
    return report


if __name__ == "__main__":
    summary = run_all_benchmarks()
    print(json.dumps({
        "ipc_overhead": summary["ipc_overhead"],
        "plots": summary["plots"],
        "csharp_spatial": summary["csharp"]["spatial"],
        "csharp_topk": summary["csharp"]["top_k"],
        "csharp_booking": summary["csharp"]["booking"],
        "csharp_routing": summary["csharp"]["routing"],
    }, indent=2))
