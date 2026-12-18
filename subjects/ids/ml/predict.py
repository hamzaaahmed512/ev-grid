"""Online ML inference and ranking module (NO training, NO fit(), NO data download)."""

from __future__ import annotations

import json
import math
import os
from datetime import datetime
from pathlib import Path
from typing import Any

import joblib
import pandas as pd

from ml.features import (
    PAKISTAN_TIMEZONE,
    build_single_duration_feature_row,
    build_single_occupancy_feature_row,
)

REPO_ROOT = Path(__file__).resolve().parents[1]
DEFAULT_MODELS_DIR = REPO_ROOT / "models"

PRESET_WEIGHTS: dict[str, dict[str, float]] = {
    "balanced": {"proximity": 0.45, "power": 0.20, "affordability": 0.15, "availability": 0.20},
    "availability_first": {"proximity": 0.30, "power": 0.15, "affordability": 0.15, "availability": 0.40},
    "fastest": {"proximity": 0.25, "power": 0.45, "affordability": 0.10, "availability": 0.20},
    "cheapest": {"proximity": 0.25, "power": 0.10, "affordability": 0.45, "availability": 0.20},
}

_MODEL_CACHE: dict[str, Any] | None = None


def load_models(models_dir: str | Path = DEFAULT_MODELS_DIR) -> dict[str, Any]:
    """Load trained joblib bundles and metadata once at application startup.

    Raises FileNotFoundError or RuntimeError on missing/corrupt artifacts (no silent fallback).
    """
    global _MODEL_CACHE
    base = Path(models_dir)
    if not base.is_absolute():
        base = (REPO_ROOT / base).resolve()

    occ_path = base / "occupancy.joblib"
    dur_path = base / "duration.joblib"
    meta_path = base / "metadata.json"

    missing = [str(p) for p in (occ_path, dur_path, meta_path) if not p.exists()]
    if missing:
        raise FileNotFoundError(f"Required ML artifacts missing: {', '.join(missing)}")

    try:
        occupancy_bundle = joblib.load(occ_path)
        duration_bundle = joblib.load(dur_path)
        metadata = json.loads(meta_path.read_text(encoding="utf-8"))
        clustering_path = base / "clustering.joblib"
        anomaly_path = base / "anomaly.joblib"
        clustering_bundle = joblib.load(clustering_path) if clustering_path.exists() else None
        anomaly_bundle = joblib.load(anomaly_path) if anomaly_path.exists() else None
    except Exception as exc:
        raise RuntimeError(f"Failed to load ML artifacts from {base}: {exc}") from exc

    loaded = {
        "models_dir": str(base),
        "occupancy": occupancy_bundle,
        "duration": duration_bundle,
        "clustering": clustering_bundle,
        "anomaly": anomaly_bundle,
        "metadata": metadata,
    }
    _MODEL_CACHE = loaded
    return loaded


def get_loaded_models() -> dict[str, Any]:
    """Return startup-loaded model cache, loading once if called standalone."""
    if _MODEL_CACHE is None:
        return load_models()
    return _MODEL_CACHE


def predict_occupancy_detail(
    station_id: str | int,
    dt: datetime | str,
    models: dict[str, Any] | None = None,
    tz_name: str = PAKISTAN_TIMEZONE,
) -> dict[str, Any]:
    """Return P(busy), chance of being free (1 - P(busy)), and thresholded label."""
    bundle = (models or get_loaded_models())["occupancy"]
    X = build_single_occupancy_feature_row(
        station_id=str(station_id),
        dt=dt,
        priors=bundle["priors"],
        tz_name=tz_name,
    )
    proba = float(bundle["model"].predict_proba(X)[0, 1])
    proba = max(0.0, min(1.0, proba))
    threshold = float(bundle.get("threshold", 0.5))
    return {
        "busy_probability": round(proba, 4),
        "free_probability": round(1.0 - proba, 4),
        "predicted_busy": bool(proba >= threshold),
        "threshold": threshold,
    }


def predict_free_probability(
    station_id: str | int,
    dt: datetime | str,
    models: dict[str, Any] | None = None,
    tz_name: str = PAKISTAN_TIMEZONE,
) -> float:
    """Occupancy model -> 1 - P(busy) ('chance of being free') in [0.0, 1.0]."""
    return float(predict_occupancy_detail(station_id, dt, models=models, tz_name=tz_name)["free_probability"])


def predict_duration_minutes(
    kwh_requested: float,
    charger_power_kw: float,
    vehicle_max_kw: float = 11.0,
    dt: datetime | str | None = None,
    models: dict[str, Any] | None = None,
    tz_name: str = PAKISTAN_TIMEZONE,
) -> float:
    """Predict expected connected session duration in minutes (positive float)."""
    bundle = (models or get_loaded_models())["duration"]
    when = dt if dt is not None else datetime.now()
    X = build_single_duration_feature_row(
        kwh_requested=kwh_requested,
        charger_power_kw=charger_power_kw,
        vehicle_max_kw=vehicle_max_kw,
        dt=when,
        tz_name=tz_name,
    )
    pred = float(bundle["model"].predict(X)[0])
    return round(max(5.0, pred), 2)


def suggest_slot_minutes(
    kwh_requested: float,
    charger_power_kw: float,
    vehicle_max_kw: float = 11.0,
    dt: datetime | str | None = None,
    models: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Return predicted duration and rounded booking slot length with safety buffer."""
    bundle = (models or get_loaded_models())["duration"]
    predicted = predict_duration_minutes(
        kwh_requested=kwh_requested,
        charger_power_kw=charger_power_kw,
        vehicle_max_kw=vehicle_max_kw,
        dt=dt,
        models=models,
    )
    buffer_min = int(bundle.get("buffer_minutes", 15))
    round_step = int(bundle.get("slot_round_minutes", 15))
    raw_with_buffer = predicted + buffer_min
    suggested_slot = int(math.ceil(raw_with_buffer / round_step) * round_step)
    return {
        "predicted_minutes": predicted,
        "buffer_minutes": buffer_min,
        "suggested_slot_minutes": max(round_step, suggested_slot),
    }


def _price_config(models: dict[str, Any] | None = None) -> tuple[float, float, float]:
    """Resolve price suggestion margin band, hard cap, and floor from env/metadata (never hardcoded)."""
    defaults = (models or get_loaded_models())["metadata"].get("price_suggestion_defaults", {})
    margin_band = float(os.getenv("ML_PRICE_MARGIN_BAND_PKR", defaults.get("margin_band_pkr", 25.0)))
    hard_cap = float(os.getenv("ML_PRICE_HARD_CAP_PKR", defaults.get("hard_cap_pkr", 250.0)))
    floor_pkr = float(os.getenv("ML_PRICE_FLOOR_PKR", defaults.get("floor_pkr", 25.0)))
    return margin_band, hard_cap, floor_pkr


def suggest_price(
    base_tariff_pkr: float,
    station_id: str | int,
    dt: datetime | str,
    models: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """v2.1 Dynamic price suggestion: tariff + (margin_band * demand_factor) with hard cap."""
    occ = predict_occupancy_detail(station_id, dt, models=models)
    demand_factor = occ["busy_probability"]
    margin_band, hard_cap, floor_pkr = _price_config(models=models)
    raw_price = float(base_tariff_pkr) + (margin_band * demand_factor)
    suggested = round(min(hard_cap, max(floor_pkr, raw_price)), 2)
    return {
        "base_tariff_pkr": float(base_tariff_pkr),
        "demand_factor": demand_factor,
        "free_probability": occ["free_probability"],
        "margin_band_pkr": margin_band,
        "hard_cap_pkr": hard_cap,
        "suggested_price_pkr": suggested,
    }


def resolve_ranking_weights(
    preset: str = "balanced",
    custom_weights: dict[str, float] | None = None,
    models: dict[str, Any] | None = None,
) -> dict[str, float]:
    """Resolve and normalize ranking weights from preset or custom sliders."""
    if custom_weights:
        raw = {
            "proximity": max(0.0, float(custom_weights.get("proximity", 0.0))),
            "power": max(0.0, float(custom_weights.get("power", 0.0))),
            "affordability": max(0.0, float(custom_weights.get("affordability", 0.0))),
            "availability": max(0.0, float(custom_weights.get("availability", 0.0))),
        }
    elif preset in PRESET_WEIGHTS:
        raw = dict(PRESET_WEIGHTS[preset])
    else:
        defaults = (models or get_loaded_models())["metadata"].get("ranking_weights_default")
        raw = dict(defaults or PRESET_WEIGHTS["balanced"])

    total = sum(raw.values())
    if total <= 0:
        return dict(PRESET_WEIGHTS["balanced"])
    return {k: round(v / total, 4) for k, v in raw.items()}


def _haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r_lat1, r_lon1, r_lat2, r_lon2 = map(math.radians, (lat1, lon1, lat2, lon2))
    dlat = r_lat2 - r_lat1
    dlon = r_lon2 - r_lon1
    a = math.sin(dlat / 2) ** 2 + math.cos(r_lat1) * math.cos(r_lat2) * math.sin(dlon / 2) ** 2
    return 6371.0 * 2.0 * math.asin(math.sqrt(min(1.0, a)))


def rank_stations(
    stations: list[dict[str, Any]],
    origin_lat: float,
    origin_lon: float,
    dt: datetime | str,
    preset: str = "balanced",
    custom_weights: dict[str, float] | None = None,
    models: dict[str, Any] | None = None,
) -> list[dict[str, Any]]:
    """Score and rank candidate stations using proximity, power, affordability, and ML availability."""
    loaded = models or get_loaded_models()
    weights = resolve_ranking_weights(preset=preset, custom_weights=custom_weights, models=loaded)

    ranked: list[dict[str, Any]] = []
    for st in stations:
        lat = st.get("latitude")
        lon = st.get("longitude")
        if lat is None or lon is None:
            continue
        dist_km = _haversine_km(origin_lat, origin_lon, float(lat), float(lon))
        power_kw = st.get("power_kw")
        price_pkr = st.get("price_per_kwh")
        station_id = st.get("id", st.get("station_id", "unknown"))

        free_prob = predict_free_probability(station_id, dt, models=loaded)
        f_prox = 1.0 / (1.0 + dist_km / 5.0)
        f_power = min(float(power_kw) / 120.0, 1.0) if power_kw is not None else 0.0
        f_afford = 1.0 / (1.0 + float(price_pkr) / 100.0) if price_pkr is not None else 0.0

        score = (
            weights["proximity"] * f_prox
            + weights["power"] * f_power
            + weights["affordability"] * f_afford
            + weights["availability"] * free_prob
        )
        ranked.append({
            **st,
            "distance_km": round(dist_km, 3),
            "chance_of_being_free": round(free_prob, 4),
            "recommendation_score": round(score, 4),
            "weights_used": weights,
            "score_components": {
                "proximity": round(f_prox, 4),
                "power": round(f_power, 4),
                "affordability": round(f_afford, 4),
                "availability": round(free_prob, 4),
            },
        })

    ranked.sort(key=lambda row: (-row["recommendation_score"], row["distance_km"], str(row.get("id", ""))))
    return ranked


def score_session_anomaly(
    duration_minutes: float,
    kwh_delivered: float,
    implied_power_kw: float,
    models: dict[str, Any] | None = None,
) -> dict[str, Any]:
    """Optional v2.3 IsolationForest outlier check for completed charging sessions."""
    loaded = models or get_loaded_models()
    bundle = loaded.get("anomaly")
    if bundle is None:
        raise FileNotFoundError("Optional anomaly.joblib artifact not found.")
    X = pd.DataFrame([{
        "duration_minutes": float(duration_minutes),
        "kwh_delivered": float(kwh_delivered),
        "implied_power_kw": float(implied_power_kw),
    }])[bundle["features"]]
    pred = int(bundle["model"].predict(X)[0])
    score = float(bundle["model"].decision_function(X)[0])
    return {"is_anomaly": pred == -1, "anomaly_score": round(score, 4)}
