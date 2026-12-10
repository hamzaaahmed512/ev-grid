"""FastAPI recommendation, occupancy, duration, and pricing endpoint smoke tests."""

from __future__ import annotations

import asyncio
from dataclasses import dataclass
import json
import unittest
from urllib.parse import urlsplit

from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.database import Base, get_db
from app.main import app, fastapi_app, lifespan
from app.models.connector import Connector
from app.models.station import Station
from tests.test_cors_and_vehicles import FRONTEND_ORIGIN


@dataclass
class _Response:
    status_code: int
    headers: dict[str, str]
    body: bytes

    @property
    def text(self) -> str:
        return self.body.decode()

    def json(self):
        return json.loads(self.body)


def _request(asgi_app, method: str, target: str, headers: dict[str, str] | None = None, body: dict | None = None):
    parsed = urlsplit(target)

    async def _send():
        messages = []
        sent = False
        raw_body = json.dumps(body).encode() if body is not None else b""

        async def receive():
            nonlocal sent
            if not sent:
                sent = True
                return {"type": "http.request", "body": raw_body, "more_body": False}
            return {"type": "http.disconnect"}

        async def send(msg):
            messages.append(msg)

        scope = {
            "type": "http",
            "asgi": {"version": "3.0", "spec_version": "2.3"},
            "http_version": "1.1",
            "method": method,
            "scheme": "http",
            "path": parsed.path,
            "raw_path": parsed.path.encode(),
            "query_string": parsed.query.encode(),
            "root_path": "",
            "headers": [(k.lower().encode(), v.encode()) for k, v in (headers or {}).items()],
            "client": ("testclient", 50000),
            "server": ("testserver", 80),
        }
        await asgi_app(scope, receive, send)
        start = next(m for m in messages if m["type"] == "http.response.start")
        resp_body = b"".join(m.get("body", b"") for m in messages if m["type"] == "http.response.body")
        resp_headers = {k.decode().lower(): v.decode() for k, v in start.get("headers", [])}
        return _Response(status_code=start["status"], headers=resp_headers, body=resp_body)

    return asyncio.run(_send())


class RecommendationsApiTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine(
            "sqlite://",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        Base.metadata.create_all(self.engine, tables=[Station.__table__, Connector.__table__])
        self.db = sessionmaker(bind=self.engine)()

        def override_db():
            yield self.db

        fastapi_app.dependency_overrides[get_db] = override_db

        s1 = Station(
            id=1, name="Gulberg Hub", city="Lahore",
            latitude=31.517, longitude=74.349, address="Gulberg III",
            status="AVAILABLE", price_per_kwh=65.0, is_active=True,
        )
        s2 = Station(
            id=2, name="Johar Express", city="Lahore",
            latitude=31.471, longitude=74.281, address="Johar Town",
            status="AVAILABLE", price_per_kwh=50.0, is_active=True,
        )
        self.db.add_all([s1, s2])
        self.db.flush()
        self.db.add_all([
            Connector(id=1, station_id=1, connector_type="CCS2", power_kw=120.0, status="AVAILABLE", charging_type="DC"),
            Connector(id=2, station_id=2, connector_type="CCS2", power_kw=50.0, status="AVAILABLE", charging_type="DC"),
        ])
        self.db.commit()

    def tearDown(self):
        fastapi_app.dependency_overrides.clear()
        self.db.close()
        self.engine.dispose()

    def test_lifespan_loads_models_and_serves_recommendations(self):
        async def _verify_lifespan():
            async with lifespan(fastapi_app):
                self.assertIn("occupancy", fastapi_app.state.ml_models)
                self.assertIn("duration", fastapi_app.state.ml_models)

        asyncio.run(_verify_lifespan())

        headers = {"Origin": FRONTEND_ORIGIN, "Content-Type": "application/json"}

        r_presets = _request(app, "GET", "/recommendations/presets", headers=headers)
        self.assertEqual(r_presets.status_code, 200, r_presets.text)
        self.assertAlmostEqual(r_presets.json()["availability_weight_default"], 0.20, places=4)

        r_occ = _request(app, "GET", "/recommendations/occupancy?station_id=1", headers=headers)
        self.assertEqual(r_occ.status_code, 200, r_occ.text)
        self.assertTrue(0.0 <= r_occ.json()["free_probability"] <= 1.0)

        r_slot = _request(
            app, "POST", "/recommendations/slot-duration",
            headers=headers,
            body={"kwh_requested": 24.0, "charger_power_kw": 50.0, "vehicle_max_kw": 11.0},
        )
        self.assertEqual(r_slot.status_code, 200, r_slot.text)
        self.assertGreater(r_slot.json()["suggested_slot_minutes"], 0)

        r_price = _request(
            app, "POST", "/recommendations/price-suggestion",
            headers=headers,
            body={"station_id": "1", "base_tariff_pkr": 90.0},
        )
        self.assertEqual(r_price.status_code, 200, r_price.text)
        self.assertLessEqual(
            r_price.json()["suggested_price_pkr"],
            r_price.json()["hard_cap_pkr"],
        )

        r_rank = _request(
            app, "GET", "/recommendations/stations?lat=31.517&lon=74.349",
            headers=headers,
        )
        self.assertEqual(r_rank.status_code, 200, r_rank.text)
        recs = r_rank.json()["recommendations"]
        self.assertEqual(len(recs), 2)
        self.assertGreaterEqual(recs[0]["recommendation_score"], recs[1]["recommendation_score"])

        r_hot = _request(app, "GET", "/recommendations/hotspots", headers=headers)
        self.assertEqual(r_hot.status_code, 200, r_hot.text)
        self.assertEqual(r_hot.json()["best_k"], 6)

        r_anom = _request(
            app, "POST", "/recommendations/anomaly-check",
            headers=headers,
            body={"duration_minutes": 180.0, "kwh_delivered": 12.0, "implied_power_kw": 4.0},
        )
        self.assertEqual(r_anom.status_code, 200, r_anom.text)
        self.assertIn("is_anomaly", r_anom.json())


if __name__ == "__main__":
    unittest.main()
