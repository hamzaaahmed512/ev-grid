"""Smoke tests for ml/predict.py serving contract (no training inside predict.py)."""

from __future__ import annotations

from datetime import datetime, timezone
import inspect

import pytest

from ml import predict


def test_predict_module_contains_no_training():
    src = inspect.getsource(predict)
    assert ".fit(" not in src
    assert "train_test_split" not in src


def test_load_models_missing_dir_fails_loudly(tmp_path):
    with pytest.raises(FileNotFoundError):
        predict.load_models(tmp_path)


def test_load_and_predict_smoke():
    models = predict.load_models("models")
    assert "occupancy" in models
    assert "duration" in models
    assert "metadata" in models

    dt = datetime(2026, 12, 10, 18, 0, tzinfo=timezone.utc)
    free_prob = predict.predict_free_probability("2-39-78-362", dt, models=models)
    assert 0.0 <= free_prob <= 1.0

    unseen_prob = predict.predict_free_probability("pk_seed_001", dt, models=models)
    assert 0.0 <= unseen_prob <= 1.0

    dur = predict.predict_duration_minutes(
        kwh_requested=22.0,
        charger_power_kw=50.0,
        vehicle_max_kw=11.0,
        dt=dt,
        models=models,
    )
    assert dur > 0.0

    slot = predict.suggest_slot_minutes(22.0, 50.0, 11.0, dt=dt, models=models)
    assert slot["suggested_slot_minutes"] >= slot["predicted_minutes"]

    price = predict.suggest_price(base_tariff_pkr=110.0, station_id="pk_seed_001", dt=dt, models=models)
    assert price["suggested_price_pkr"] <= price["hard_cap_pkr"]

    ranked = predict.rank_stations(
        stations=[
            {"id": 1, "latitude": 31.517, "longitude": 74.349, "power_kw": 120.0, "price_per_kwh": 65.0},
            {"id": 2, "latitude": 31.471, "longitude": 74.281, "power_kw": 50.0, "price_per_kwh": 50.0},
        ],
        origin_lat=31.517,
        origin_lon=74.349,
        dt=dt,
        preset="balanced",
        models=models,
    )
    assert len(ranked) == 2
    assert ranked[0]["recommendation_score"] >= ranked[1]["recommendation_score"]
    assert ranked[0]["weights_used"]["availability"] == pytest.approx(0.20, abs=1e-4)
