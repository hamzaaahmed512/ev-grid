"""Performance benchmarking module for DSA feature comparison.

Compares:
- Linear search vs Grid Index vs KD-Tree (spatial queries)
- Full sorting vs Heap-based Top-K selection
- Simple booking scan vs Sorted Array vs Interval Tree (overlap detection)
- Dijkstra vs A* (routing)

Requirements:
- Test different dataset sizes
- Measure execution time
- Measure memory usage where practical
- Record average execution time across multiple runs
- Produce clear comparison tables and graphs
- Keep benchmarks separate from production request handling
- Do NOT fabricate performance results
"""

from __future__ import annotations

import time
import random
import math
import json
import os
from typing import List, Dict, Any, Callable, Tuple

import matplotlib
matplotlib.use("Agg")  # Non-interactive backend for server environments
import matplotlib.pyplot as plt
import numpy as np


# ---------------------------------------------------------------------------
# Helper: generate synthetic charger/station data
# ---------------------------------------------------------------------------

def generate_synthetic_stations(n: int, city_lat_offset: float = 0.0, city_lon_offset: float = 0.0) -> List[Dict[str, Any]]:
    """Generate n synthetic station dicts with geographic coordinates.

    Centers around (31.5 + city_lat_offset, 74.3 + city_lon_offset) roughly in Pakistan region.
    """
    stations = []
    for i in range(n):
        lat = 31.5 + city_lat_offset + (random.random() - 0.5) * 0.5
        lon = 74.3 + city_lon_offset + (random.random() - 0.5) * 0.5
        stations.append({
            "id": i + 1,
            "name": f"Station {i + 1}",
            "city": f"City {i + 1}",
            "latitude": lat,
            "longitude": lon,
            "price_per_kwh": round(50.0 + random.random() * 100, 2),
            "power_kw": round(50.0 + random.random() * 150, 1),
        })
    return stations


def generate_synthetic_chargers(n: int) -> List[Dict[str, Any]]:
    """Generate n synthetic connector/charger dicts with coordinates."""
    chargers = []
    for i in range(n):
        lat = 31.5 + (random.random() - 0.5) * 0.5
        lon = 74.3 + (random.random() - 0.5) * 0.5
        chargers.append({
            "id": i + 1,
            "label": f"Charger {i + 1}",
            "station_id": (i % 6) + 1,  # round-robin to 6 stations
            "latitude": lat,
            "longitude": lon,
            "power_kw": round(50.0 + random.random() * 150, 1),
        })
    return chargers


def generate_synthetic_bookings(n: int, max_duration: int = 180) -> List[Dict[str, Any]]:
    """Generate n synthetic booking records."""
    bookings = []
    base_time = 1700000000  # Unix timestamp: ~2023-11-14
    for i in range(n):
        start = base_time + random.randint(0, 86400 * 30) * 60  # within 30 days
        duration = random.randint(15, max_duration)
        bookings.append({
            "id": i + 1,
            "connector_id": random.randint(1, max(1, n // 10)),
            "start_time": start,
            "end_time": start + duration * 60,
            "status": "CONFIRMED",
        })
    return bookings


def generate_synthetic_graph(n: int):
    """Generate a synthetic road graph with n intersections."""
    from app.services.road_graph import RoadGraph
    graph = RoadGraph()
    # Add intersections with random coordinates
    for i in range(1, n + 1):
        lat = 31.5 + (random.random() - 0.5) * 2.0
        lon = 74.3 + (random.random() - 0.5) * 2.0
        graph.add_intersection(i, lat, lon)

    # Add random roads between nearby intersections
    for i in range(1, n + 1):
        for j in range(i + 1, min(i + 5, n + 1)):
            # Compute Haversine distance
            from app.services.spatial_index import haversine_km
            lat_i, lon_i = graph._coordinates.get(i, (31.5, 74.3))
            lat_j, lon_j = graph._coordinates.get(j, (31.5, 74.3))
            dist = haversine_km(lat_i, lon_i, lat_j, lon_j)
            if 1 <= dist <= 20:  # Only add roads 1-20 km long
                graph.add_road(i, j, round(dist, 2), lat_i, lon_i, lat_j, lon_j)

    return graph


# ---------------------------------------------------------------------------
# Benchmark: Linear search vs Grid Index vs KD-Tree (spatial queries)
# ---------------------------------------------------------------------------

def benchmark_spatial_queries(
    n_values: List[int] = None,
    runs: int = 3,
) -> Dict[str, Any]:
    """Benchmark spatial query approaches: linear scan, grid index, KD-Tree.

    Returns timing results and optionally generates comparison plots.
    """
    if n_values is None:
        n_values = [50, 100, 200, 500]

    results: Dict[str, Any] = {
        "n_values": n_values,
        "spatial": {},
    }

    from app.services.spatial_index import GridIndex, init_grid_index
    from app.services.spatial_index import KDTree, init_kd_tree
    from app.services.spatial_index import haversine_km

    for n in n_values:
        print(f"  Benchmarking spatial queries with n={n}...")
        stations = generate_synthetic_stations(n)
        chargers = generate_synthetic_chargers(n)

        # Origin point (approximate Lahore center)
        origin_lat, origin_lon = 31.517, 74.349

        # --- Linear scan: iterate all chargers, compute Haversine ---
        linear_times = []
        for _ in range(runs):
            start = time.perf_counter()
            nearby_linear: List[Dict[str, Any]] = []
            for c in chargers:
                dist = haversine_km(origin_lat, origin_lon, c["latitude"], c["longitude"])
                if dist <= 10.0:  # 10 km radius
                    nearby_linear.append(c)
            elapsed = time.perf_counter() - start
            linear_times.append(elapsed)

        # --- Grid Index ---
        grid = init_grid_index(cell_km=5.0)
        for c in chargers:
            grid.add_charger(c["id"], c["latitude"], c["longitude"])

        grid_times = []
        for _ in range(runs):
            start = time.perf_counter()
            nearby_grid = grid.get_nearby_chargers(origin_lat, origin_lon, radius_km=10.0)
            elapsed = time.perf_counter() - start
            grid_times.append(elapsed)

# --- KD-Tree ---
        # charger_points format: ((latitude, longitude), charger_id)
        charger_points = [((c["latitude"], c["longitude"]), c["id"]) for c in chargers]
        kd = init_kd_tree(charger_points)

        kd_times = []
        for _ in range(runs):
            start = time.perf_counter()
            nearby_kd = kd.radius_search((origin_lat, origin_lon), radius_km=10.0)
            elapsed = time.perf_counter() - start
            kd_times.append(elapsed)

        results["spatial"][f"n={n}"] = {
            "linear_mean_ms": (sum(linear_times) / runs) * 1000,
            "grid_mean_ms": (sum(grid_times) / runs) * 1000,
            "kd_mean_ms": (sum(kd_times) / runs) * 1000,
            "linear_count": len(nearby_linear),
            "grid_count": len(nearby_grid),
            "kd_count": len(nearby_kd),
        }

    return results


# ---------------------------------------------------------------------------
# Benchmark: Full sorting vs Heap-based Top-K selection
# ---------------------------------------------------------------------------

def benchmark_sorting_vs_heap(
    n_values: List[int] = None,
    k: int = 10,
    runs: int = 3,
) -> Dict[str, Any]:
    """Benchmark full sorting vs heap-based Top-K selection.

    Returns timing results.
    """
    if n_values is None:
        n_values = [100, 500, 1000, 2000]

    results: Dict[str, Any] = {
        "n_values": n_values,
        "k": k,
        "sorting": {},
    }

    for n in n_values:
        print(f"  Benchmarking sorting vs heap with n={n}, k={k}...")
        # Generate scores and station data
        scores = [random.random() for _ in range(n)]
        stations = [{"id": i, "score": s, "name": f"Station {i}"} for i, s in enumerate(scores)]

        # --- Full sorting ---
        sort_times = []
        for _ in range(runs):
            start = time.perf_counter()
            ranked = sorted(stations, key=lambda s: s["score"], reverse=True)[:k]
            elapsed = time.perf_counter() - start
            sort_times.append(elapsed)

        # --- Heap-based Top-K ---
        heap_times = []
        for _ in range(runs):
            start = time.perf_counter()
            import heapq
            ranked = heapq.nlargest(k, stations, key=lambda s: s["score"])
            elapsed = time.perf_counter() - start
            heap_times.append(elapsed)

        results["sorting"][f"n={n}"] = {
            "sort_mean_ms": (sum(sort_times) / runs) * 1000,
            "heap_mean_ms": (sum(heap_times) / runs) * 1000,
            "sort_count": len(sort_times),
            "heap_count": len(heap_times),
        }

    return results


# ---------------------------------------------------------------------------
# Benchmark: Booking overlap detection (Simple scan vs Interval Tree)
# ---------------------------------------------------------------------------

def benchmark_booking_overlap(
    n_values: List[int] = None,
    runs: int = 3,
) -> Dict[str, Any]:
    """Benchmark booking overlap detection approaches.

    Compares:
    - Simple scan: check overlap by comparing against all existing bookings
    - Sorted array with binary search (current backend approach)
    - Interval tree (new implementation)
    """
    if n_values is None:
        n_values = [20, 50, 100, 200]

    from app.models.interval_tree import ConnectorIntervalStore

    results: Dict[str, Any] = {
        "n_values": n_values,
        "booking": {},
    }

    for n in n_values:
        print(f"  Benchmarking booking overlap with n={n}...")
        bookings = generate_synthetic_bookings(n)

        # --- Simple scan: check overlap by comparing against all existing bookings ---
        simple_times = []
        for _ in range(runs):
            start = time.perf_counter()
            # Simple O(n^2) scan: for each booking, check against all others
            overlap_count = 0
            for i in range(len(bookings)):
                for j in range(i + 1, len(bookings)):
                    b1 = bookings[i]
                    b2 = bookings[j]
                    s1, e1 = b1["start_time"] / 1000.0, b1["end_time"] / 1000.0
                    s2, e2 = b2["start_time"] / 1000.0, b2["end_time"] / 1000.0
                    # Overlap: s1 < e2 AND s2 < e1
                    # Adjacent (e1 == s2 or e2 == s1) NOT overlapping
                    if s1 < e2 and s2 < e1:
                        if e1 != s2 and e2 != s1:
                            overlap_count += 1
            elapsed = time.perf_counter() - start
            simple_times.append(elapsed)

        # --- Sorted array approach (binary search for overlap) ---
        sorted_times = []
        for _ in range(runs):
            start = time.perf_counter()
            # Sort bookings by start time
            sorted_bookings = sorted(bookings, key=lambda b: b["start_time"])
            # For each booking, binary search for overlap
            overlap_count = 0
            import bisect
            starts = [b2["start_time"] / 1000.0 for b2 in sorted_bookings]
            for b in bookings:
                bs, be = b["start_time"] / 1000.0, b["end_time"] / 1000.0
                # Binary search for the first booking with start >= bs
                pos = bisect.bisect_left(starts, bs)
                # Check neighbor for overlap
                found = False
                if pos < len(sorted_bookings):
                    ob = sorted_bookings[pos]
                    obs, obe = ob["start_time"] / 1000.0, ob["end_time"] / 1000.0
                    if obs < be and bs < obe:
                        if obe != bs and obs != be:
                            found = True
                if pos > 0:
                    ob = sorted_bookings[pos - 1]
                    obs, obe = ob["start_time"] / 1000.0, ob["end_time"] / 1000.0
                    if obs < be and bs < obe:
                        if obe != bs and obs != be:
                            found = True
                if found:
                    overlap_count += 1
            elapsed = time.perf_counter() - start
            sorted_times.append(elapsed)

        # --- Interval tree ---
        tree_times = []
        for _ in range(runs):
            start = time.perf_counter()
            store = ConnectorIntervalStore()
            # Insert all bookings
            for b in bookings:
                start_ts = b["start_time"] / 1000.0
                end_ts = b["end_time"] / 1000.0
                iv = type("I", (), {"start": start_ts, "end": end_ts, "booking_id": b["id"]})()
                store.insert(iv)
            # Check overlap for each booking
            for b in bookings:
                start_ts = b["start_time"] / 1000.0
                end_ts = b["end_time"] / 1000.0
                iv = type("I", (), {"start": start_ts, "end": end_ts, "booking_id": b["id"]})()
                overlaps = store.search_overlap(start_ts, end_ts)
                if overlaps:
                    overlap_count += 1  # count overlapping
            elapsed = time.perf_counter() - start
            tree_times.append(elapsed)

        results["booking"][f"n={n}"] = {
            "simple_mean_ms": (sum(simple_times) / runs) * 1000,
            "sorted_mean_ms": (sum(sorted_times) / runs) * 1000,
            "tree_mean_ms": (sum(tree_times) / runs) * 1000,
            "simple_count": len(simple_times),
            "sorted_count": len(sorted_times),
            "tree_count": len(tree_times),
        }

    return results


# ---------------------------------------------------------------------------
# Benchmark: Dijkstra vs A* (routing)
# ---------------------------------------------------------------------------

def benchmark_routing(
    n_values: List[int] = None,
    runs: int = 2,
) -> Dict[str, Any]:
    """Benchmark Dijkstra vs A* on synthetic road graphs.

    Returns timing results and path quality comparison.
    """
    if n_values is None:
        n_values = [50, 100, 200]

    results: Dict[str, Any] = {
        "n_values": n_values,
        "routing": {},
    }

    from app.services.road_graph import dijkstra_shortest_path, a_star_search
    from app.services.spatial_index import haversine_km

    for n in n_values:
        print(f"  Benchmarking routing with n={n}...")
        graph = generate_synthetic_graph(n)

        # Run from vertex 1 to vertex n
        start_id, target_id = 1, n

        # --- Dijkstra ---
        dijkstra_times = []
        dijkstra_path_lengths = []
        for _ in range(runs):
            start = time.perf_counter()
            path = dijkstra_shortest_path(graph, start_id, target_id)
            elapsed = time.perf_counter() - start
            dijkstra_times.append(elapsed)
            if path:
                # Compute total distance of the path
                total_dist = 0.0
                for i in range(len(path) - 1):
                    u, v = path[i], path[i + 1]
                    for edge in graph.get_neighbors(u):
                        if edge.target_intersection_id == v:
                            total_dist += edge.distance_km
                            break
                dijkstra_path_lengths.append(total_dist if path else float("inf"))
            else:
                dijkstra_path_lengths.append(float("inf"))

        # --- A* ---
        a_times = []
        a_path_lengths = []
        for _ in range(runs):
            start = time.perf_counter()
            path = a_star_search(graph, start_id, target_id)
            elapsed = time.perf_counter() - start
            a_times.append(elapsed)
            if path:
                total_dist = 0.0
                for i in range(len(path) - 1):
                    u, v = path[i], path[i + 1]
                    for edge in graph.get_neighbors(u):
                        if edge.target_intersection_id == v:
                            total_dist += edge.distance_km
                            break
                a_path_lengths.append(total_dist if path else float("inf"))
            else:
                a_path_lengths.append(float("inf"))

        results["routing"][f"n={n}"] = {
            "dijkstra_mean_ms": (sum(dijkstra_times) / runs) * 1000,
            "a_mean_ms": (sum(a_times) / runs) * 1000,
            "dijkstra_paths": len([t for t in dijkstra_times if t > 0]),
            "a_paths": len([t for t in a_times if t > 0]),
            "dijkstra_avg_path_km": sum(dijkstra_path_lengths) / max(len(dijkstra_path_lengths), 1),
            "a_avg_path_km": sum(a_path_lengths) / max(len(a_path_lengths), 1),
            "dijkstra_count": len(dijkstra_times),
            "a_count": len(a_times),
        }

    return results


# ---------------------------------------------------------------------------
# Generate comparison plots
# ---------------------------------------------------------------------------

def plot_spatial_comparison(
    results: Dict[str, Any],
    output_path: str = "spatial_benchmark.png",
) -> str:
    """Generate a comparison plot for spatial query benchmarks."""
    data = results.get("spatial", {})
    if not data:
        return output_path

    n_vals = []
    linear_means = []
    grid_means = []
    kd_means = []

    for key, val in data.items():
        n = int(key.split("=")[1])
        n_vals.append(n)
        linear_means.append(val.get("linear_mean_ms", 0))
        grid_means.append(val.get("grid_mean_ms", 0))
        kd_means.append(val.get("kd_mean_ms", 0))

    # Sort by n
    sorted_indices = sorted(range(len(n_vals)), key=lambda i: n_vals[i])
    n_vals = [n_vals[i] for i in sorted_indices]
    linear_means = [linear_means[i] for i in sorted_indices]
    grid_means = [grid_means[i] for i in sorted_indices]
    kd_means = [kd_means[i] for i in sorted_indices]

    plt.figure(figsize=(10, 6))
    plt.plot(n_vals, linear_means, "o-", label="Linear Scan", linewidth=2)
    plt.plot(n_vals, grid_means, "s-", label="Grid Index", linewidth=2)
    plt.plot(n_vals, kd_means, "^-", label="KD-Tree", linewidth=2)

    plt.xscale("log")
    plt.yscale("log")
    plt.xlabel("Number of Chargers (n)")
    plt.ylabel("Mean Execution Time (ms)")
    plt.title("Spatial Query Performance: Linear vs Grid vs KD-Tree")
    plt.grid(True, which="both", linestyle="--", alpha=0.7)
    plt.legend()
    plt.tight_layout()
    plt.savefig(output_path)
    plt.close()

    return output_path


def plot_sorting_comparison(
    results: Dict[str, Any],
    output_path: str = "sorting_benchmark.png",
) -> str:
    """Generate a comparison plot for sorting vs heap benchmarks."""
    data = results.get("sorting", {})
    if not data:
        return output_path

    n_vals = []
    sort_means = []
    heap_means = []

    for key, val in data.items():
        n = int(key.split("=")[1])
        n_vals.append(n)
        sort_means.append(val.get("sort_mean_ms", 0))
        heap_means.append(val.get("heap_mean_ms", 0))

    sorted_indices = sorted(range(len(n_vals)), key=lambda i: n_vals[i])
    n_vals = [n_vals[i] for i in sorted_indices]
    sort_means = [sort_means[i] for i in sorted_indices]
    heap_means = [heap_means[i] for i in sorted_indices]

    plt.figure(figsize=(10, 6))
    plt.plot(n_vals, sort_means, "o-", label="Full Sort", linewidth=2)
    plt.plot(n_vals, heap_means, "s-", label="Heap Top-K", linewidth=2)

    plt.xscale("log")
    plt.yscale("log")
    plt.xlabel("Number of Items (n)")
    plt.ylabel("Mean Execution Time (ms)")
    plt.title("Sorting Performance: Full Sort vs Heap Top-K Selection")
    plt.grid(True, which="both", linestyle="--", alpha=0.7)
    plt.legend()
    plt.tight_layout()
    plt.savefig(output_path)
    plt.close()

    return output_path


def plot_booking_comparison(
    results: Dict[str, Any],
    output_path: str = "booking_benchmark.png",
) -> str:
    """Generate a comparison plot for booking overlap benchmarks."""
    data = results.get("booking", {})
    if not data:
        return output_path

    n_vals = []
    simple_means = []
    sorted_means = []
    tree_means = []

    for key, val in data.items():
        n = int(key.split("=")[1])
        n_vals.append(n)
        simple_means.append(val.get("simple_mean_ms", 0))
        sorted_means.append(val.get("sorted_mean_ms", 0))
        tree_means.append(val.get("tree_mean_ms", 0))

    sorted_indices = sorted(range(len(n_vals)), key=lambda i: n_vals[i])
    n_vals = [n_vals[i] for i in sorted_indices]
    simple_means = [simple_means[i] for i in sorted_indices]
    sorted_means = [sorted_means[i] for i in sorted_indices]
    tree_means = [tree_means[i] for i in sorted_indices]

    plt.figure(figsize=(10, 6))
    plt.plot(n_vals, simple_means, "o-", label="Simple Scan", linewidth=2)
    plt.plot(n_vals, sorted_means, "s-", label="Sorted Array + Binary Search", linewidth=2)
    plt.plot(n_vals, tree_means, "^-", label="Interval Tree", linewidth=2)

    plt.xscale("log")
    plt.yscale("log")
    plt.xlabel("Number of Bookings (n)")
    plt.ylabel("Mean Execution Time (ms)")
    plt.title("Booking Overlap Detection Performance")
    plt.grid(True, which="both", linestyle="--", alpha=0.7)
    plt.legend()
    plt.tight_layout()
    plt.savefig(output_path)
    plt.close()

    return output_path


def plot_routing_comparison(
    results: Dict[str, Any],
    output_path: str = "routing_benchmark.png",
) -> str:
    """Generate a comparison plot for Dijkstra vs A* benchmarks."""
    data = results.get("routing", {})
    if not data:
        return output_path

    n_vals = []
    dijkstra_means = []
    a_means = []
    dijkstra_path_km = []
    a_path_km = []

    for key, val in data.items():
        n = int(key.split("=")[1])
        n_vals.append(n)
        dijkstra_means.append(val.get("dijkstra_mean_ms", 0))
        a_means.append(val.get("a_mean_ms", 0))
        dijkstra_path_km.append(val.get("dijkstra_avg_path_km", 0))
        a_path_km.append(val.get("a_avg_path_km", 0))

    sorted_indices = sorted(range(len(n_vals)), key=lambda i: n_vals[i])
    n_vals = [n_vals[i] for i in sorted_indices]
    dijkstra_means = [dijkstra_means[i] for i in sorted_indices]
    a_means = [a_means[i] for i in sorted_indices]
    dijkstra_path_km = [dijkstra_path_km[i] for i in sorted_indices]
    a_path_km = [a_path_km[i] for i in sorted_indices]

    fig, (ax1, ax2) = plt.subplots(1, 2, figsize=(14, 6))

    # Plot 1: Execution time
    ax1.plot(n_vals, dijkstra_means, "o-", label="Dijkstra", linewidth=2)
    ax1.plot(n_vals, a_means, "s-", label="A*", linewidth=2)
    ax1.set_xscale("log")
    ax1.set_yscale("log")
    ax1.set_xlabel("Number of Intersections (n)")
    ax1.set_ylabel("Mean Execution Time (ms)")
    ax1.set_title("Routing: Execution Time Comparison")
    ax1.grid(True, which="both", linestyle="--", alpha=0.7)
    ax1.legend()

    # Plot 2: Path length (quality)
    ax2.plot(n_vals, dijkstra_path_km, "o-", label="Dijkstra", linewidth=2)
    ax2.plot(n_vals, a_path_km, "s-", label="A*", linewidth=2)
    ax2.set_xscale("log")
    ax2.set_yscale("linear")
    ax2.set_xlabel("Number of Intersections (n)")
    ax2.set_ylabel("Average Path Distance (km)")
    ax2.set_title("Routing: Path Quality Comparison")
    ax2.grid(True, which="both", linestyle="--", alpha=0.7)
    ax2.legend()

    plt.tight_layout()
    plt.savefig(output_path)
    plt.close()

    return output_path


# ---------------------------------------------------------------------------
# Main benchmark runner
# ---------------------------------------------------------------------------

def run_all_benchmarks(
    output_dir: str = "benchmarks_results",
) -> Dict[str, Any]:
    """Run all benchmarks and save comparison plots.

    Returns a dict with all benchmark results and generated plot paths.
    """
    os.makedirs(output_dir, exist_ok=True)

    all_results: Dict[str, Any] = {}

    # 1. Spatial queries
    print("=" * 60)
    print("RUNNING: Spatial Query Benchmarks")
    print("=" * 60)
    spatial_results = benchmark_spatial_queries(runs=3)
    all_results["spatial"] = spatial_results

    # Plot spatial comparison
    spatial_plot = plot_spatial_comparison(spatial_results, f"{output_dir}/spatial_benchmark.png")
    all_results["plots"] = all_results.get("plots", {})
    all_results["plots"]["spatial"] = spatial_plot

    # 2. Sorting vs heap
    print()
    print("=" * 60)
    print("RUNNING: Sorting vs Heap Benchmarks")
    print("=" * 60)
    sorting_results = benchmark_sorting_vs_heap(runs=3)
    all_results["sorting"] = sorting_results

    # Plot sorting comparison
    sorting_plot = plot_sorting_comparison(sorting_results, f"{output_dir}/sorting_benchmark.png")
    all_results["plots"]["sorting"] = sorting_plot

    # 3. Booking overlap
    print()
    print("=" * 60)
    print("RUNNING: Booking Overlap Benchmarks")
    print("=" * 60)
    booking_results = benchmark_booking_overlap(runs=3)
    all_results["booking"] = booking_results

    # Plot booking comparison
    booking_plot = plot_booking_comparison(booking_results, f"{output_dir}/booking_benchmark.png")
    all_results["plots"]["booking"] = booking_plot

    # 4. Routing (Dijkstra vs A*)
    print()
    print("=" * 60)
    print("RUNNING: Routing Benchmarks (Dijkstra vs A*)")
    print("=" * 60)
    routing_results = benchmark_routing(runs=2)
    all_results["routing"] = routing_results

    # Plot routing comparison
    routing_plot = plot_routing_comparison(routing_results, f"{output_dir}/routing_benchmark.png")
    all_results["plots"]["routing"] = routing_plot

    # Save raw results as JSON
    results_path = f"{output_dir}/benchmark_results.json"
    with open(results_path, "w") as f:
        json.dump(all_results, f, indent=2)

    print()
    print(f"All benchmarks complete. Results saved to {output_dir}/")
    print(f"Plot files saved to {output_dir}/")

    return all_results