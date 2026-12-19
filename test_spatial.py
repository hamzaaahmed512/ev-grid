import sys
sys.path.insert(0, r'C:\Users\mssai\OneDrive\Desktop\ev-grid\backend')
from app.services.spatial_index import GridIndex, haversine_km, deg_to_grid_cell

# Test 1: Grid index
print('=== Test 1: Grid Index ===')
grid = GridIndex(cell_km=5.0)

# Add some chargers
grid.add_charger(1, 31.517, 74.349)  # Gulberg Hub
grid.add_charger(2, 31.471, 74.281)  # Johar Express
grid.add_charger(3, 31.550, 74.300)  # Some other station

# Test get_nearby_chargers
nearby = grid.get_nearby_chargers(31.517, 74.349, radius_km=10.0)
print(f'Nearby chargers within 10km: {len(nearby)}')
for c in nearby:
    print(f'  - charger id={c["id"]}, lat={c["lat"]}, lon={c["lon"]}')

print()
print('Grid index test completed!')