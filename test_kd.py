import sys
sys.path.insert(0, r'C:\Users\mssai\OneDrive\Desktop\ev-grid\backend')
from app.services.spatial_index import KDTree, init_kd_tree

# Test 2: KD-Tree
print('=== Test 2: KD-Tree ===')
# Points format: ((latitude, longitude), charger_id)
charger_points = [((31.517, 74.349), 1), ((31.471, 74.281), 2), ((31.550, 74.300), 3)]
kd = init_kd_tree(charger_points)

# Nearest neighbor
node = kd.nearest_neighbor((31.517, 74.349))
if node:
    print(f'Nearest to (31.517, 74.349): charger {node.charger_id} at {node.point}')

# Radius search
results = kd.radius_search((31.517, 74.349), radius_km=10.0)
print(f'Radius search within 10km: {len(results)} chargers')
for r in results:
    print(f'  - charger {r.charger_id} at {r.point}')

print()
print('KD-Tree test completed!')