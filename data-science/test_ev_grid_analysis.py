import json
from pathlib import Path
import sys
import tempfile
import unittest

sys.path.insert(0, str(Path(__file__).resolve().parent))

from ev_grid_analysis import evaluate, load_stations, recommend, summarize


class AnalysisTests(unittest.TestCase):
    def test_fixture_inventory(self):
        stations = load_stations()
        summary = summarize(stations)
        self.assertEqual(summary["listings_by_kind"], {"station": 5, "host": 5})
        self.assertEqual(sum(summary["ports_by_connector"].values()), 21)
        self.assertEqual(summary["price_pkr_per_kwh"]["median"], 39)

    def test_missing_values_and_connector_normalization(self):
        rows = [
            {"key": "unknown-price", "kind": "host", "latitude": "31", "longitude": 74,
             "price": "NaN", "units": [{"connector": "Type_2", "ports": "2"}]},
            {"key": "invalid-point", "kind": "host", "latitude": 95, "longitude": 74,
             "units": [{"connector": "Type 2", "ports": 1}]},
        ]
        with tempfile.TemporaryDirectory() as folder:
            path = Path(folder) / "fixture.json"
            path.write_text(json.dumps(rows), encoding="utf-8")
            stations = load_stations(path)
        self.assertEqual(stations[0].connectors, {"type2": 2})
        self.assertEqual(summarize(stations)["mapped_listings"], 1)
        results = recommend(stations, (31, 74), "Type-2")
        self.assertEqual([result["station_id"] for result in results], ["unknown-price"])
        self.assertEqual(results[0]["features"]["affordability"], 0)
        self.assertEqual(recommend(stations, (31, 74), "Type 2", max_price=100), [])

    def test_weighted_scoring_can_change_order(self):
        stations = load_stations()
        origin = (31.46, 74.31)
        nearest = recommend(stations, origin, "CCS2", nearest_only=True)
        weighted = recommend(stations, origin, "CCS2")
        self.assertEqual({row["station_id"] for row in nearest}, {row["station_id"] for row in weighted})
        self.assertEqual(nearest[0]["station_id"], "johartown")
        self.assertEqual(weighted[0]["station_id"], "gulberg")
        self.assertEqual(weighted, sorted(weighted, key=lambda row: -row["score"]))
        self.assertEqual(evaluate(stations)["weighted"]["top_1_accuracy"], 1)
