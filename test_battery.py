import sys
sys.path.insert(0, r'C:\Users\mssai\OneDrive\Desktop\ev-grid\backend')
from app.services.battery_range import calculate_available_range, compute_range_filter_response
from app.models.vehicle import Vehicle

# Test 1: Calculate available range
print('=== Test 1: Calculate Available Range ===')
# Create a vehicle with 64 kWh battery
vehicle = Vehicle(
    id=1,
    user_id=1,
    make="TestMake",
    model="TestModel",
    year=2024,
    battery_capacity_kwh=64.0,
    connector_type="CCS2",
)
range_km = calculate_available_range(vehicle, safety_factor=0.8)
print(f'Vehicle with 64 kWh battery, safety factor 0.8: {range_km:.1f} km available range')
# Usable = 64 * 0.8 = 51.2 kWh; range = 51.2 * 5.5 = 281.6 km

range_km_05 = calculate_available_range(vehicle, safety_factor=0.5)
print(f'Vehicle with 64 kWh battery, safety factor 0.5: {range_km_05:.1f} km available range')
# Usable = 64 * 0.5 = 32 kWh; range = 32 * 5.5 = 176.0 km

print()

# Test 2: Compute range filter response (without GPS coords - will use placeholder distances)
print('=== Test 2: Compute Range Filter Response ===')
vehicle2 = Vehicle(
    id=2,
    user_id=1,
    make="Nissan",
    model="Leaf",
    year=2023,
    battery_capacity_kwh=40.0,
    connector_type="CHAdeMO",
)
response = compute_range_filter_response(
    vehicle=vehicle2,
    chargers=[],  # empty - just testing the range calculation
    safety_factor=0.8,
    vehicle_lat=31.517,
    vehicle_lon=74.349,
)
print(f'Available range: {response["available_range_km"]:.1f} km')
print(f'Total chargers: {response["total_chargers"]}')
print(f'Within range: {len(response["within_range"])}')
print(f'Outside range: {len(response["outside_range"])}')

print()
print('Battery range tests completed!')