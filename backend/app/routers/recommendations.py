"""VoltRelay - ML Recommendations, Slot Duration, & Dynamic Pricing Router.

All endpoints calling sklearn inference are plain `def` functions so FastAPI
executes them in a worker threadpool without blocking the async event loop.
No model training occurs anywhere in this module.
"""

from __future__ import annotations

from datetime import datetime, timezone
from typing import Any

from fastapi import APIRouter, Depends, HTTPException, Query, Request, status
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session, joinedload

from app.database import get_db
from app.models.station import Station
from ml.predict import (
    PRESET_WEIGHTS,
    get_loaded_models,
    predict_occupancy_detail,
    rank_stations,
    score_session_anomaly,
    suggest_price,
    suggest_slot_minutes,
)

router = APIRouter(prefix="/recommendations", tags=["Recommendations"])


class SlotDurationRequest(BaseModel):
    kwh_requested: float = Field(..., gt=0, le=200)
    charger_power_kw: float = Field(..., gt=0, le=500)
    vehicle_max_kw: float = Field(11.0, gt=0, le=350)
    start_time: datetime | None = None


class PriceSuggestionRequest(BaseModel):
    station_id: str | int
    base_tariff_pkr: float = Field(..., ge=0)
    booking_time: datetime | None = None


class AnomalyCheckRequest(BaseModel):
    duration_minutes: float = Field(..., gt=0)
    kwh_delivered: float = Field(..., gt=0)
    implied_power_kw: float = Field(..., gt=0)


def _models_from_request(request: Request) -> dict[str, Any]:
    state_models = getattr(request.app.state, "ml_models", None)
    return state_models if state_models is not None else get_loaded_models()


@router.get("/presets", summary="List preset personalization weights")
def get_ranking_presets(request: Request) -> dict[str, Any]:
    models = _models_from_request(request)
    return {
        "presets": PRESET_WEIGHTS,
        "default_preset": "balanced",
        "availability_weight_default": models["metadata"]["ranking_weights_default"]["availability"],
    }


@router.get("/occupancy", summary="Predict station occupancy and chance of being free")
def get_station_occupancy(
    request: Request,
    station_id: str = Query(..., description="Station identifier"),
    at: datetime | None = Query(None, description="Target ISO timestamp (defaults to now UTC)"),
) -> dict[str, Any]:
    models = _models_from_request(request)
    when = at or datetime.now(timezone.utc)
    detail = predict_occupancy_detail(station_id=station_id, dt=when, models=models)
    return {"station_id": station_id, "target_time": when.isoformat(), **detail}


@router.post("/slot-duration", summary="Predict session duration and suggested booking slot length")
def post_slot_duration(request: Request, payload: SlotDurationRequest) -> dict[str, Any]:
    models = _models_from_request(request)
    when = payload.start_time or datetime.now(timezone.utc)
    return suggest_slot_minutes(
        kwh_requested=payload.kwh_requested,
        charger_power_kw=payload.charger_power_kw,
        vehicle_max_kw=payload.vehicle_max_kw,
        dt=when,
        models=models,
    )


@router.post("/price-suggestion", summary="Suggest dynamic tariff with configurable band and hard cap")
def post_price_suggestion(request: Request, payload: PriceSuggestionRequest) -> dict[str, Any]:
    models = _models_from_request(request)
    when = payload.booking_time or datetime.now(timezone.utc)
    return suggest_price(
        base_tariff_pkr=payload.base_tariff_pkr,
        station_id=payload.station_id,
        dt=when,
        models=models,
    )


@router.get("/stations", summary="Rank active stations using ML free-probability and preset/custom weights")
def recommend_stations(
    request: Request,
    lat: float = Query(..., ge=-90, le=90, description="Driver origin latitude"),
    lon: float = Query(..., ge=-180, le=180, description="Driver origin longitude"),
    preset: str = Query("balanced", description="balanced | availability_first | fastest | cheapest"),
    w_proximity: float | None = Query(None, ge=0),
    w_power: float | None = Query(None, ge=0),
    w_affordability: float | None = Query(None, ge=0),
    w_availability: float | None = Query(None, ge=0),
    limit: int = Query(10, ge=1, le=50),
    at: datetime | None = Query(None),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    models = _models_from_request(request)
    when = at or datetime.now(timezone.utc)
    stations = (
        db.query(Station)
        .options(joinedload(Station.connectors))
        .filter(Station.is_active == True)
        .all()
    )

    candidate_dicts: list[dict[str, Any]] = []
    for s in stations:
        active_conns = [c for c in (s.connectors or []) if getattr(c, "is_active", True) is not False]
        powers = [float(c.power_kw) for c in active_conns if getattr(c, "power_kw", None) is not None]
        max_power = max(powers) if powers else None
        candidate_dicts.append({
            "id": s.id,
            "name": s.name,
            "city": s.city,
            "latitude": float(s.latitude) if s.latitude is not None else None,
            "longitude": float(s.longitude) if s.longitude is not None else None,
            "price_per_kwh": float(s.price_per_kwh) if s.price_per_kwh is not None else None,
            "power_kw": max_power,
            "status": s.status,
        })

    custom = None
    if any(v is not None for v in (w_proximity, w_power, w_affordability, w_availability)):
        custom = {
            "proximity": w_proximity or 0.0,
            "power": w_power or 0.0,
            "affordability": w_affordability or 0.0,
            "availability": w_availability or 0.0,
        }

    ranked = rank_stations(
        stations=candidate_dicts,
        origin_lat=lat,
        origin_lon=lon,
        dt=when,
        preset=preset,
        custom_weights=custom,
        models=models,
    )[:limit]

    return {
        "preset": "custom" if custom else preset,
        "target_time": when.isoformat(),
        "total_candidates": len(candidate_dicts),
        "recommendations": ranked,
    }


@router.get("/hotspots", summary="Return M10 clustering hotspot summary (simulated search demand)")
def get_hotspots(request: Request) -> dict[str, Any]:
    models = _models_from_request(request)
    clustering_meta = models["metadata"].get("clustering")
    if not clustering_meta:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Clustering summary unavailable")
    return {
        "note": "Clusters derived from simulated search demand points (not live user search logs).",
        "best_k": clustering_meta["kmeans_best_k"],
        "silhouette": clustering_meta["kmeans_best_silhouette"],
        "clusters": clustering_meta["clusters"],
    }


@router.post("/anomaly-check", summary="Optional v2 session outlier check via IsolationForest")
def post_anomaly_check(request: Request, payload: AnomalyCheckRequest) -> dict[str, Any]:
    models = _models_from_request(request)
    return score_session_anomaly(
        duration_minutes=payload.duration_minutes,
        kwh_delivered=payload.kwh_delivered,
        implied_power_kw=payload.implied_power_kw,
        models=models,
    )
