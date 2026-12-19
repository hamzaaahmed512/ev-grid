import sys
sys.path.insert(0, r'C:\Users\mssai\OneDrive\Desktop\ev-grid\backend')
from app.services.spatial_index import KDTree, init_kd_tree

# Test KD-Tree
print('=== KD-Tree Tests ===')
# Points format: ((latitude, longitude), charger_id)
charger_points = [((31.517, 74.349), 1), ((31.471, 74.281), 2), ((31.550, 74.300), 3)]
kd = init_kd_tree(charger_points)

# Nearest neighbor - query at the same point as charger 1
node = kd.nearest_neighbor((31.517, 74.349))
if node:
    print(f'Nearest to (31.517, 74.349): charger {node.charger_id} at {node.point}')
    assert node.charger_id == 1, f'Expected charger 1, got {node.charger_id}'

# Nearest neighbor - query near charger 2
node = kd.nearest_neighbor((31.471, 74.281))
if node:
    print(f'Nearest to (31.471, 74.281): charger {node.charger_id} at {node.point}')
    assert node.charger_id == 2, f'Expected charger 2, got {node.charger_id}'

# Radius search - within 5km of charger 1
results = kd.radius_search((31.517, 74.349), radius_km=5.0)
print(f'Radius search within 5km of charger 1: {len(results)} chargers')
charger_ids = [r.charger_id for r in results]
assert 1 in charger_ids, f'Expected charger 1 in results'
assert 2 not in charger_ids, f'Expected charger 2 NOT in results (too far)'

# Radius search - larger radius should find all
results = kd.radius_search((31.517, 74.349), radius_km=50.0)
print(f'Radius search within 50km: {len(results)} chargers')
assert len(results) == 3, f'Expected 3 chargers, got {len(results)}'

print()
print('All KD-Tree tests passed!')