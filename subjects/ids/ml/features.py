"""Shared feature engineering logic for offline training and online serving (ml/predict.py)."""

from __future__ import annotations

import math
from datetime import datetime
from typing import Any
from zoneinfo import ZoneInfo

import numpy as np
import pandas as pd

DEFAULT_SITE_TIMEZONE = "America/Los_Angeles"
PAKISTAN_TIMEZONE = "Asia/Karachi"

OCCUPANCY_FEATURE_COLUMNS = [
    "hour",
    "weekday",
    "is_weekend",
    "month",
    "hour_sin",
    "hour_cos",
    "weekday_sin",
    "weekday_cos",
    "occ_same_hour_last_week",
    "occ_same_hour_past_4w_mean",
    "occ_same_weekday_hour_past_4w_mean",
    "station_past_7d_busy_rate",
]

DURATION_FEATURE_COLUMNS = [
    "kwh_delivered",
    "charger_power_kw",
    "vehicle_max_kw",
    "effective_power_kw",
    "physics_duration_minutes",
    "hour",
    "weekday",
    "is_weekend",
    "hour_sin",
    "hour_cos",
]


def ensure_aware_datetime(dt: datetime | str, tz_name: str = PAKISTAN_TIMEZONE) -> datetime:
    """Parse or localize a datetime into the target timezone."""
    tz = ZoneInfo(tz_name)
    if isinstance(dt, str):
        parsed = datetime.fromisoformat(dt.replace("Z", "+00:00"))
    else:
        parsed = dt
    if parsed.tzinfo is None:
        return parsed.replace(tzinfo=tz)
    return parsed.astimezone(tz)


def extract_calendar_features(dt: datetime | str, tz_name: str = PAKISTAN_TIMEZONE) -> dict[str, float]:
    """Extract deterministic calendar and cyclical features for a single timestamp."""
    local_dt = ensure_aware_datetime(dt, tz_name=tz_name)
    hour = local_dt.hour
    weekday = local_dt.weekday()
    is_weekend = 1.0 if weekday >= 5 else 0.0
    month = local_dt.month

    return {
        "hour": float(hour),
        "weekday": float(weekday),
        "is_weekend": is_weekend,
        "month": float(month),
        "hour_sin": math.sin(2.0 * math.pi * hour / 24.0),
        "hour_cos": math.cos(2.0 * math.pi * hour / 24.0),
        "weekday_sin": math.sin(2.0 * math.pi * weekday / 7.0),
        "weekday_cos": math.cos(2.0 * math.pi * weekday / 7.0),
    }


def add_calendar_columns(df: pd.DataFrame, ts_col: str) -> pd.DataFrame:
    """Vectorized calendar feature columns from a timezone-aware timestamp column."""
    out = df.copy()
    ts = pd.to_datetime(out[ts_col])
    out["hour"] = ts.dt.hour.astype(int)
    out["weekday"] = ts.dt.weekday.astype(int)
    out["is_weekend"] = (out["weekday"] >= 5).astype(int)
    out["month"] = ts.dt.month.astype(int)
    out["date"] = ts.dt.date.astype(str)
    out["hour_sin"] = np.sin(2.0 * np.pi * out["hour"] / 24.0)
    out["hour_cos"] = np.cos(2.0 * np.pi * out["hour"] / 24.0)
    out["weekday_sin"] = np.sin(2.0 * np.pi * out["weekday"] / 7.0)
    out["weekday_cos"] = np.cos(2.0 * np.pi * out["weekday"] / 7.0)
    return out


def compute_past_only_occupancy_features(grid_df: pd.DataFrame) -> pd.DataFrame:
    """Compute strictly past-only lag and rolling occupancy features on a station x hour grid.

    Expects columns: ['station_id', 'hour_ts', 'busy'] sorted by ['station_id', 'hour_ts']
    with a continuous hourly index per station.
    """
    df = grid_df.sort_values(["station_id", "hour_ts"]).copy()
    df = add_calendar_columns(df, "hour_ts")

    # 1. Exact same hour 7 days (168 hours) ago — strictly past (also used as baseline)
    grouped = df.groupby("station_id", sort=False)
    df["occ_same_hour_last_week"] = grouped["busy"].shift(168)

    # 2. Past 7-day rolling mean (168 hours), shifted by 1 hour so current hour is never included
    df["station_past_7d_busy_rate"] = grouped["busy"].transform(
        lambda s: s.shift(1).rolling(window=168, min_periods=24).mean()
    )

    # 3. Past 4 occurrences of the same (station_id, hour) across prior days (shifted by 1 day)
    df["occ_same_hour_past_4w_mean"] = (
        df.groupby(["station_id", "hour"], sort=False)["busy"]
        .transform(lambda s: s.shift(1).rolling(window=28, min_periods=3).mean())
    )

    # 4. Past 4 occurrences of the same (station_id, weekday, hour) (shifted by 1 week)
    df["occ_same_weekday_hour_past_4w_mean"] = (
        df.groupby(["station_id", "weekday", "hour"], sort=False)["busy"]
        .transform(lambda s: s.shift(1).rolling(window=4, min_periods=1).mean())
    )

    # Fill cold-start NaNs using ONLY expanding global/hour priors up to each prior step (no future peek)
    global_expanding_prior = df["busy"].expanding(min_periods=1).mean().shift(1).fillna(0.0)
    for col in [
        "occ_same_hour_last_week",
        "station_past_7d_busy_rate",
        "occ_same_hour_past_4w_mean",
        "occ_same_weekday_hour_past_4w_mean",
    ]:
        df[col] = df[col].fillna(global_expanding_prior)

    return df


def build_single_occupancy_feature_row(
    station_id: str,
    dt: datetime | str,
    priors: dict[str, Any],
    tz_name: str = PAKISTAN_TIMEZONE,
) -> pd.DataFrame:
    """Build a single-row DataFrame matching OCCUPANCY_FEATURE_COLUMNS for online inference."""
    cal = extract_calendar_features(dt, tz_name=tz_name)
    hour = int(cal["hour"])
    weekday = int(cal["weekday"])

    station_hour_map = priors.get("station_hour_means", {})
    station_weekday_hour_map = priors.get("station_weekday_hour_means", {})
    station_overall_map = priors.get("station_overall_means", {})
    global_hour_map = priors.get("global_hour_means", {})
    global_weekday_hour_map = priors.get("global_weekday_hour_means", {})
    global_mean = float(priors.get("global_mean", 0.15))

    sid = str(station_id)
    global_hw = float(global_weekday_hour_map.get(f"{weekday}:{hour}", global_hour_map.get(str(hour), global_mean)))
    station_overall = float(station_overall_map.get(sid, global_hw))
    station_hour = float(station_hour_map.get(f"{sid}|{hour}", station_overall))
    station_wh = float(station_weekday_hour_map.get(f"{sid}|{weekday}:{hour}", station_hour))

    row = {
        **cal,
        "occ_same_hour_last_week": station_wh,
        "occ_same_hour_past_4w_mean": station_hour,
        "occ_same_weekday_hour_past_4w_mean": station_wh,
        "station_past_7d_busy_rate": station_overall,
    }
    return pd.DataFrame([row])[OCCUPANCY_FEATURE_COLUMNS]


def physics_duration_minutes(
    kwh: float,
    charger_power_kw: float,
    vehicle_max_kw: float = 11.0,
) -> float:
    """Naive physics baseline: energy / min(charger_kw, vehicle_kw) in minutes."""
    eff_kw = max(0.5, min(float(charger_power_kw), float(vehicle_max_kw)))
    return (max(0.0, float(kwh)) / eff_kw) * 60.0


def build_duration_feature_df(df: pd.DataFrame) -> pd.DataFrame:
    """Vectorized duration features from cleaned session DataFrame."""
    out = df.copy()
    if "hour" not in out.columns:
        out = add_calendar_columns(out, "connection_local")
    out["effective_power_kw"] = np.minimum(
        out["charger_power_kw"].astype(float),
        out["vehicle_max_kw"].astype(float),
    ).clip(lower=0.5)
    out["physics_duration_minutes"] = (
        out["kwh_delivered"].astype(float).clip(lower=0.0) / out["effective_power_kw"]
    ) * 60.0
    return out[DURATION_FEATURE_COLUMNS]


def build_single_duration_feature_row(
    kwh_requested: float,
    charger_power_kw: float,
    vehicle_max_kw: float,
    dt: datetime | str,
    tz_name: str = PAKISTAN_TIMEZONE,
) -> pd.DataFrame:
    """Build a single-row DataFrame matching DURATION_FEATURE_COLUMNS for online inference."""
    cal = extract_calendar_features(dt, tz_name=tz_name)
    eff_kw = max(0.5, min(float(charger_power_kw), float(vehicle_max_kw)))
    phys_min = (max(0.0, float(kwh_requested)) / eff_kw) * 60.0
    row = {
        "kwh_delivered": float(kwh_requested),
        "charger_power_kw": float(charger_power_kw),
        "vehicle_max_kw": float(vehicle_max_kw),
        "effective_power_kw": eff_kw,
        "physics_duration_minutes": phys_min,
        "hour": cal["hour"],
        "weekday": cal["weekday"],
        "is_weekend": cal["is_weekend"],
        "hour_sin": cal["hour_sin"],
        "hour_cos": cal["hour_cos"],
    }
    return pd.DataFrame([row])[DURATION_FEATURE_COLUMNS]
