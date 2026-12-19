import sys
sys.path.insert(0, r'C:\Users\mssai\OneDrive\Desktop\ev-grid\backend')
from app.services.road_graph import (
    RoadGraph, RoadEdge, dijkstra_shortest_path, a_star_search,
    compute_route_to_station
)

# Test 1: Basic graph operations
print('=== Test 1: Road Graph Basic Operations ===')
graph = RoadGraph()

# Add intersections (street intersections)
graph.add_intersection(1, 31.520, 74.350)  # Near Gulberg
graph.add_intersection(2, 31.480, 74.290)  # Near Johar Town
graph.add_intersection(3, 31.550, 74.320)  # Near DHA

# Add roads (street connections with distances)
graph.add_road(1, 2, 8.5)  # Gulberg to Johar Town, 8.5 km
graph.add_road(2, 3, 12.0)  # Johar Town to DHA, 12.0 km
graph.add_road(1, 3, 15.0)  # Gulberg to DHA, 15.0 km (longer route)

# Test get_neighbors
neighbors = graph.get_neighbors(1)
print(f'Neighbors of vertex 1: {len(neighbors)} edges')
for edge in neighbors:
    print(f'  -> vertex {edge.target_intersection_id}, distance {edge.distance_km} km')

# Test Dijkstra shortest path
print()
print('=== Test 2: Dijkstra Shortest Path ===')
path = dijkstra_shortest_path(graph, 1, 3)
print(f'Dijkstra path from 1 to 3: {path}')
# Expected: 1 -> 2 -> 3 (8.5 + 12.0 = 20.5 km) vs 1 -> 3 (15.0 km)
# Dijkstra should find 1 -> 3 at 15.0 km (shorter)

# Test A* search
print()
print('=== Test 3: A* Search ===')
a_path = a_star_search(graph, 1, 3)
print(f'A* path from 1 to 3: {a_path}')

# Test compute_route_to_station
print()
print('=== Test 4: Compute Route to Station ===')
route = compute_route_to_station(graph, 31.517, 74.349, 31.550, 74.300)
print(f'Route result: success={route["success"]}, ref_dist_km={route["reference_distance_km"]}')
print(f'  message: {route["message"]}')

print()
print('Road graph tests completed!')