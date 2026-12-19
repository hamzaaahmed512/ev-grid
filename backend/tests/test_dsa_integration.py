"""Integration, workflow, and concurrency tests for the Python <-> C# DSA Engine."""

from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
import os
import threading
import unittest
from unittest.mock import patch

from fastapi import HTTPException
from sqlalchemy import create_engine
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.core.dependencies import get_current_user
from app.database import Base, get_db
from app.dsa_bridge.csharp_engine import CSharpDsaEngine, get_dsa_engine
from app.dsa_bridge.engine_protocol import DsaEngineError
from app.main import app, fastapi_app, lifespan
from app.models.booking import Booking
from app.models.connector import Connector
from app.models.station import Station
from app.models.user import User
from app.models.vehicle import Vehicle
from app.services.booking_service import (
    create_booking_atomic,
    is_interval_available,
    reset_booking_index_cache,
)
from app.services.road_graph import RoadGraph, a_star_search, dijkstra_shortest_path
from app.services.spatial_index import (
    GridIndex,
    KDTree,
    reset_spatial_index_sync_state,
)
from tests.test_cors_and_vehicles import FRONTEND_ORIGIN, perform_request
from tests.test_recommendations import _request


class CSharpBridgeTests(unittest.TestCase):
    def test_worker_health_and_route_protocol(self):
        engine = get_dsa_engine()
        health = engine.execute("health")
        self.assertTrue(health["success"])
        self.assertIn("EvGrid.DsaEngine", health["engine"])

        route = engine.execute(
            "calculate_route",
            {"start": [31.5204, 74.3587], "destination": [31.4504, 73.1350]},
        )
        self.assertTrue(route["success"])
        self.assertEqual(route["algorithm"], "AStar")
        self.assertFalse(route["is_road_network"])
        self.assertGreater(route["distance"], 110.0)
        self.assertLess(route["distance"], 125.0)

    def test_invalid_coordinates_raise_dsa_error(self):
        engine = get_dsa_engine()
        with self.assertRaises(DsaEngineError):
            engine.execute(
                "calculate_route",
                {"start": [99.0, 74.3], "destination": [31.45, 73.13]},
            )

    def test_worker_recovers_after_stop(self):
        local_engine = CSharpDsaEngine()
        try:
            r1 = local_engine.execute("health")
            self.assertTrue(r1["success"])
            local_engine.stop()
            self.assertFalse(local_engine.is_running())
            r2 = local_engine.execute("health")
            self.assertTrue(r2["success"])
            self.assertTrue(local_engine.is_running())
        finally:
            local_engine.stop()


class DsaFastApiIntegrationTests(unittest.TestCase):
    def setUp(self):
        reset_spatial_index_sync_state()
        reset_booking_index_cache()

        self.engine = create_engine(
            "sqlite://",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        Base.metadata.create_all(
            self.engine,
            tables=[
                User.__table__,
                Vehicle.__table__,
                Station.__table__,
                Connector.__table__,
                Booking.__table__,
            ],
        )
        self.SessionLocal = sessionmaker(bind=self.engine)
        self.db = self.SessionLocal()

        self.driver = User(
            id=1,
            name="Driver Ali",
            email="ali@evgrid.test",
            password_hash="unused",
            role="driver",
        )
        self.vehicle = Vehicle(
            id=1,
            user_id=1,
            make="BYD",
            model="Atto 3",
            year=2025,
            connector_type="CCS2",
            battery_capacity_kwh=60.0,
        )
        # Lahore Gulberg (31.517, 74.349), Johar Town (31.471, 74.281), Islamabad (33.6844, 73.0479)
        self.s1 = Station(
            id=1,
            name="Gulberg Hub",
            city="Lahore",
            latitude=31.517,
            longitude=74.349,
            address="Gulberg III",
            status="AVAILABLE",
            price_per_kwh=65.0,
            is_active=True,
        )
        self.s2 = Station(
            id=2,
            name="Johar Express",
            city="Lahore",
            latitude=31.471,
            longitude=74.281,
            address="Johar Town",
            status="AVAILABLE",
            price_per_kwh=50.0,
            is_active=True,
        )
        self.s3 = Station(
            id=3,
            name="Islamabad Super",
            city="Islamabad",
            latitude=33.6844,
            longitude=73.0479,
            address="Blue Area",
            status="AVAILABLE",
            price_per_kwh=80.0,
            is_active=True,
        )
        self.db.add_all([self.driver, self.vehicle, self.s1, self.s2, self.s3])
        self.db.flush()

        self.c1 = Connector(
            id=1,
            station_id=1,
            label="Bay 1",
            connector_type="CCS2",
            power_kw=120.0,
            status="AVAILABLE",
            charging_type="DC",
            is_active=True,
        )
        self.c2 = Connector(
            id=2,
            station_id=2,
            label="Bay 2",
            connector_type="CCS2",
            power_kw=60.0,
            status="AVAILABLE",
            charging_type="DC",
            is_active=True,
        )
        self.c3 = Connector(
            id=3,
            station_id=3,
            label="Bay 3",
            connector_type="CCS2",
            power_kw=150.0,
            status="AVAILABLE",
            charging_type="DC",
            is_active=True,
        )
        self.db.add_all([self.c1, self.c2, self.c3])
        self.db.commit()

        def override_db():
            yield self.db

        fastapi_app.dependency_overrides[get_db] = override_db
        fastapi_app.dependency_overrides[get_current_user] = lambda: self.driver

    def tearDown(self):
        fastapi_app.dependency_overrides.clear()
        self.db.close()
        self.engine.dispose()

    def test_spatial_endpoints_grid_and_kdtree(self):
        res_grid = _request(app, "GET", "/stations/nearby?lat=31.517&lon=74.349&radius_km=12&strategy=grid")
        self.assertEqual(res_grid.status_code, 200, res_grid.text)
        grid_ids = [s["id"] for s in res_grid.json()["stations"]]
        self.assertEqual(grid_ids, [1, 2])

        res_kd = _request(app, "GET", "/stations/nearby?lat=31.517&lon=74.349&radius_km=12&strategy=kd_tree")
        self.assertEqual(res_kd.status_code, 200, res_kd.text)
        kd_ids = [s["id"] for s in res_kd.json()["stations"]]
        self.assertEqual(kd_ids, grid_ids)

        res_nearest = _request(app, "GET", "/stations/nearest?lat=31.517&lon=74.349&k=2")
        self.assertEqual(res_nearest.status_code, 200, res_nearest.text)
        self.assertEqual([s["id"] for s in res_nearest.json()["stations"]], [1, 2])

        # Existing /stations/ endpoint with optional spatial params preserves shape
        res_list = _request(app, "GET", "/stations/?lat=31.517&lon=74.349&radius_km=12")
        self.assertEqual(res_list.status_code, 200, res_list.text)
        self.assertEqual(len(res_list.json()), 2)

    def test_battery_reachable_and_recommendations_filtering(self):
        # 60 kWh * 5.5 km/kWh * 0.8 = 264 km; Islamabad (~270 km) is outside range, Lahore stations are within
        res_reach = _request(
            app,
            "GET",
            "/stations/reachable?lat=31.517&lon=74.349&vehicle_id=1",
        )
        self.assertEqual(res_reach.status_code, 200, res_reach.text)
        data = res_reach.json()
        self.assertAlmostEqual(data["available_range_km"], 264.0, places=1)
        within_ids = {item["station_id"] for item in data["within_range"]}
        outside_ids = {item["station_id"] for item in data["outside_range"]}
        self.assertEqual(within_ids, {1, 2})
        self.assertEqual(outside_ids, {3})

        # Recommendations endpoint with C# spatial filter + battery reachability + Top-K
        import asyncio

        async def _load():
            async with lifespan(fastapi_app):
                pass

        asyncio.run(_load())
        res_rec = _request(
            app,
            "GET",
            "/recommendations/stations?lat=31.517&lon=74.349&radius_km=20&battery_capacity_kwh=60&limit=5",
            headers={"Origin": FRONTEND_ORIGIN},
        )
        self.assertEqual(res_rec.status_code, 200, res_rec.text)
        recs = res_rec.json()["recommendations"]
        self.assertEqual(len(recs), 2)
        self.assertGreaterEqual(recs[0]["recommendation_score"], recs[1]["recommendation_score"])

    def test_road_routing_endpoints_and_graph_algorithms(self):
        # Straight-line fallback to station 3
        res_straight = _request(app, "GET", "/stations/route?start_lat=31.517&start_lon=74.349&station_id=3")
        self.assertEqual(res_straight.status_code, 200, res_straight.text)
        self.assertFalse(res_straight.json()["is_road_network"])
        self.assertGreater(res_straight.json()["distance_km"], 250.0)

        # Graph-based A* route
        res_graph = _request(
            app,
            "POST",
            "/stations/route",
            headers={"Content-Type": "application/json"},
            body={
                "start_lat": 31.520,
                "start_lon": 74.350,
                "destination_lat": 31.460,
                "destination_lon": 74.290,
                "algorithm": "AStar",
                "graph": {
                    "intersections": [
                        {"id": 1, "latitude": 31.520, "longitude": 74.350},
                        {"id": 2, "latitude": 31.490, "longitude": 74.320},
                        {"id": 3, "latitude": 31.460, "longitude": 74.290},
                    ],
                    "roads": [
                        {"source_id": 1, "target_id": 2, "distance_km": 5.0},
                        {"source_id": 2, "target_id": 3, "distance_km": 5.0},
                        {"source_id": 1, "target_id": 3, "distance_km": 15.0},
                    ],
                },
            },
        )
        self.assertEqual(res_graph.status_code, 200, res_graph.text)
        gdata = res_graph.json()
        self.assertTrue(gdata["success"])
        self.assertTrue(gdata["is_road_network"])
        self.assertEqual(gdata["path"], [1, 2, 3])
        self.assertAlmostEqual(gdata["distance_km"], 10.0, places=2)

        # Python service wrapper consistency check
        g = RoadGraph()
        g.add_intersection(1, 31.520, 74.350)
        g.add_intersection(2, 31.490, 74.320)
        g.add_intersection(3, 31.460, 74.290)
        g.add_road(1, 2, 5.0)
        g.add_road(2, 3, 5.0)
        g.add_road(1, 3, 15.0)
        self.assertEqual(dijkstra_shortest_path(g, 1, 3), [1, 2, 3])
        self.assertEqual(a_star_search(g, 1, 3), [1, 2, 3])

    def test_booking_adjacent_overlap_reschedule_cancel_and_recovery(self):
        base = datetime.now(timezone.utc).replace(minute=0, second=0, microsecond=0) + timedelta(days=1)

        # Create booking 10:00 - 11:00
        res1 = _request(
            app,
            "POST",
            "/bookings/",
            headers={"Content-Type": "application/json"},
            body={
                "vehicle_id": 1,
                "connector_id": 1,
                "start_time": base.isoformat(),
                "duration_minutes": 60,
            },
        )
        self.assertEqual(res1.status_code, 201, res1.text)
        b1_id = res1.json()["id"]

        # Adjacent booking 11:00 - 12:00 MUST succeed
        res_adj = _request(
            app,
            "POST",
            "/bookings/",
            headers={"Content-Type": "application/json"},
            body={
                "vehicle_id": 1,
                "connector_id": 1,
                "start_time": (base + timedelta(hours=1)).isoformat(),
                "duration_minutes": 60,
            },
        )
        self.assertEqual(res_adj.status_code, 201, res_adj.text)

        # Overlapping booking 10:30 - 11:30 MUST fail with 409
        res_overlap = _request(
            app,
            "POST",
            "/bookings/",
            headers={"Content-Type": "application/json"},
            body={
                "vehicle_id": 1,
                "connector_id": 1,
                "start_time": (base + timedelta(minutes=30)).isoformat(),
                "duration_minutes": 60,
            },
        )
        self.assertEqual(res_overlap.status_code, 409, res_overlap.text)

        # Availability endpoint agrees
        avail_overlap = _request(
            app,
            "GET",
            f"/bookings/availability?connector_id=1&start_time={(base + timedelta(minutes=30)).strftime('%Y-%m-%dT%H:%M:%SZ')}&duration_minutes=60",
        )
        self.assertEqual(avail_overlap.status_code, 200, avail_overlap.text)
        self.assertFalse(avail_overlap.json()["available"])

        # Cancel first booking -> slot becomes available again
        res_cancel = _request(app, "PUT", f"/bookings/{b1_id}/cancel")
        self.assertEqual(res_cancel.status_code, 200, res_cancel.text)
        self.assertEqual(res_cancel.json()["status"], "CANCELLED")

        # Simulate process restart: clear Python cache & restart C# engine, verify recovery from DB
        reset_booking_index_cache()
        get_dsa_engine().stop()
        self.assertTrue(is_interval_available(self.db, 1, base, base + timedelta(hours=1)))
        self.assertFalse(is_interval_available(self.db, 1, base + timedelta(hours=1), base + timedelta(hours=2)))

        # Re-book 10:00 - 11:00 and reschedule to 12:00 - 13:00 (adjacent to 11:00 - 12:00)
        res_rebook = _request(
            app,
            "POST",
            "/bookings/",
            headers={"Content-Type": "application/json"},
            body={
                "vehicle_id": 1,
                "connector_id": 1,
                "start_time": base.isoformat(),
                "duration_minutes": 60,
            },
        )
        self.assertEqual(res_rebook.status_code, 201, res_rebook.text)
        b_new_id = res_rebook.json()["id"]

        res_update = _request(
            app,
            "PUT",
            f"/bookings/{b_new_id}",
            headers={"Content-Type": "application/json"},
            body={
                "start_time": (base + timedelta(hours=2)).isoformat(),
                "duration_minutes": 60,
            },
        )
        self.assertEqual(res_update.status_code, 200, res_update.text)

    def test_concurrent_booking_attempts_allow_exactly_one(self):
        slot_start = datetime.now(timezone.utc).replace(minute=0, second=0, microsecond=0) + timedelta(days=2)
        slot_end = slot_start + timedelta(hours=1)
        barrier = threading.Barrier(8)

        def attempt_booking(idx: int) -> int:
            local_db = self.SessionLocal()
            try:
                barrier.wait(timeout=5.0)
                create_booking_atomic(
                    local_db,
                    user_id=1,
                    vehicle_id=1,
                    connector_id=2,
                    station_id=2,
                    start_time=slot_start,
                    end_time=slot_end,
                )
                return 201
            except HTTPException as exc:
                return exc.status_code
            finally:
                local_db.close()

        with ThreadPoolExecutor(max_workers=8) as pool:
            statuses = list(pool.map(attempt_booking, range(8)))

        self.assertEqual(statuses.count(201), 1, f"Expected exactly 1 success, got {statuses}")
        self.assertEqual(statuses.count(409), 7, f"Expected 7 conflicts, got {statuses}")

    def test_spatial_python_facades_grid_and_kdtree(self):
        grid = GridIndex(cell_km=5.0)
        grid.add_charger(10, 31.517, 74.349, station_id=1)
        grid.add_charger(11, 31.471, 74.281, station_id=2)
        self.assertEqual([h["id"] for h in grid.get_nearby_chargers(31.517, 74.349, 10.0)], [10, 11])
        self.assertTrue(grid.remove_charger(11))
        self.assertEqual([h["id"] for h in grid.get_nearby_chargers(31.517, 74.349, 10.0)], [10])

        kd = KDTree([((31.517, 74.349), 10), ((31.471, 74.281), 11)])
        nearest = kd.nearest_neighbor((31.517, 74.349))
        self.assertIsNotNone(nearest)
        self.assertEqual(nearest.charger_id, 10)

    def test_postgresql_for_update_lock_and_exclusion_conflict_mapping(self):
        # Verify query uses FOR UPDATE on PostgreSQL dialect
        from sqlalchemy.dialects import postgresql

        stmt = self.db.query(Connector).filter(Connector.id == 1).with_for_update().statement
        compiled = str(stmt.compile(dialect=postgresql.dialect()))
        self.assertIn("FOR UPDATE", compiled.upper())

        # Verify IntegrityError (e.g. PostgreSQL 23P01 trigger/exclusion) maps to HTTP 409
        slot_start = datetime.now(timezone.utc).replace(minute=0, second=0, microsecond=0) + timedelta(days=3)
        slot_end = slot_start + timedelta(hours=1)
        with patch.object(
            self.db,
            "commit",
            side_effect=IntegrityError("INSERT", {}, Exception("23P01 exclusion violation")),
        ):
            with self.assertRaises(HTTPException) as ctx:
                create_booking_atomic(
                    self.db,
                    user_id=1,
                    vehicle_id=1,
                    connector_id=1,
                    station_id=1,
                    start_time=slot_start,
                    end_time=slot_end,
                )
            self.assertEqual(ctx.exception.status_code, 409)

    def test_real_postgresql_concurrency_when_configured(self):
        pg_url = os.getenv("TEST_POSTGRES_URL", "").strip()
        if not pg_url:
            self.skipTest("TEST_POSTGRES_URL not set; skipping live PostgreSQL concurrency test.")

        pg_engine = create_engine(pg_url)
        PgSession = sessionmaker(bind=pg_engine)
        slot_start = datetime.now(timezone.utc).replace(minute=0, second=0, microsecond=0) + timedelta(days=10)
        slot_end = slot_start + timedelta(hours=1)
        barrier = threading.Barrier(6)

        def pg_attempt(_idx: int) -> int:
            s = PgSession()
            try:
                barrier.wait(timeout=5.0)
                create_booking_atomic(
                    s,
                    user_id=int(os.getenv("TEST_PG_USER_ID", "1")),
                    vehicle_id=int(os.getenv("TEST_PG_VEHICLE_ID", "1")),
                    connector_id=int(os.getenv("TEST_PG_CONNECTOR_ID", "1")),
                    station_id=int(os.getenv("TEST_PG_STATION_ID", "1")),
                    start_time=slot_start,
                    end_time=slot_end,
                )
                return 201
            except HTTPException as exc:
                return exc.status_code
            finally:
                s.close()

        with ThreadPoolExecutor(max_workers=6) as pool:
            results = list(pool.map(pg_attempt, range(6)))

        self.assertEqual(results.count(201), 1)
        self.assertEqual(results.count(409), 5)


if __name__ == "__main__":
    unittest.main()
