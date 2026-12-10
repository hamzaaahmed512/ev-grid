"""Download raw Caltech ACN-Data sessions and extract raw Pakistan datasets (M9.1)."""

from __future__ import annotations

import argparse
from concurrent.futures import ThreadPoolExecutor, as_completed
import csv
from datetime import datetime, timedelta, timezone
import json
from pathlib import Path
import random
import re
import requests

REPO_ROOT = Path(__file__).resolve().parents[1]
RAW_DIR = REPO_ROOT / "data" / "raw"

ACN_ENDPOINT = "https://ev.caltech.edu/api/v1/sessions/caltech"
ACN_TOKEN = "DEMO_TOKEN"


def _fetch_acn_page(session: requests.Session, page: int, page_size: int = 100) -> tuple[int, list[dict], int | None]:
    resp = session.get(
        ACN_ENDPOINT,
        auth=(ACN_TOKEN, ""),
        params={"max_results": page_size, "page": page},
        timeout=25,
    )
    resp.raise_for_status()
    payload = resp.json()
    return page, payload.get("_items", []), payload.get("_meta", {}).get("total")


def download_acn_sessions(
    output_path: Path,
    max_pages: int = 60,
    page_size: int = 100,
    workers: int = 1,
) -> dict:
    """Download real charging sessions from Caltech ACN-Data REST API."""
    output_path.parent.mkdir(parents=True, exist_ok=True)
    items: list[dict] = []
    meta_total: int | None = None

    with requests.Session() as session:
        for page in range(1, max_pages + 1):
            _, batch, total = _fetch_acn_page(session, page, page_size)
            if meta_total is None and total is not None:
                meta_total = total
            if not batch:
                break
            items.extend(batch)
            if page % 10 == 0:
                print(f"Fetched {page}/{max_pages} pages ({len(items)} sessions)...", flush=True)

    raw_doc = {
        "source": ACN_ENDPOINT,
        "site": "caltech",
        "downloaded_at_utc": datetime.now(timezone.utc).isoformat(),
        "total_reported_by_api": meta_total,
        "downloaded_count": len(items),
        "_items": items,
    }
    output_path.write_text(json.dumps(raw_doc, indent=2), encoding="utf-8")
    return {"downloaded": len(items), "api_total": meta_total}


def _parse_sql_tuples(sql_text: str) -> list[tuple[str, ...]]:
    """Parse VALUES (...) tuples from repository SQL seed files."""
    rows: list[tuple[str, ...]] = []
    tuple_pattern = re.compile(r"\(([^()]+)\)\s*[,;]")
    for match in tuple_pattern.finditer(sql_text):
        raw = match.group(1).strip()
        parts = next(csv.reader([raw], delimiter=",", quotechar="'", skipinitialspace=True))
        rows.append(tuple(p.strip() for p in parts))
    return rows


def extract_pakistan_stations(output_path: Path) -> int:
    """Extract unique raw Pakistan stations from SQL seeds and testing fixtures."""
    output_path.parent.mkdir(parents=True, exist_ok=True)
    stations_sql = (REPO_ROOT / "db" / "seeds" / "007Seedstations.sql").read_text(encoding="utf-8")
    connectors_sql = (REPO_ROOT / "db" / "seeds" / "008SeedConnectors.sql").read_text(encoding="utf-8")

    # Parse connectors for stations 67..169
    connectors_by_sid: dict[int, list[tuple[str, float | None]]] = {}
    if "INSERT INTO connectors" in connectors_sql:
        conn_block = connectors_sql.split("INSERT INTO connectors", 1)[1]
        for tup in _parse_sql_tuples(conn_block):
            if len(tup) < 4:
                continue
            sid = int(tup[0])
            ctype = tup[1]
            power = None if tup[2].upper() == "NULL" else float(tup[2])
            connectors_by_sid.setdefault(sid, []).append((ctype, power))

    records: list[dict] = []
    station_idx = 0
    for tup in _parse_sql_tuples(stations_sql):
        if len(tup) < 7:
            continue
        name, city, lat, lon, address, status, price = tup[:7]
        station_idx += 1
        conn_info = connectors_by_sid.get(station_idx, [])
        powers = [p for _, p in conn_info if p is not None]
        max_power = max(powers) if powers else None
        connector_str = ";".join(dict.fromkeys(c for c, _ in conn_info))
        records.append({
            "station_id": f"pk_seed_{station_idx:03d}",
            "name": name,
            "city": city,
            "latitude": float(lat),
            "longitude": float(lon),
            "address": address,
            "status": status,
            "price_per_kwh": None if price.upper() == "NULL" else float(price),
            "power_kw": max_power,
            "connector_types": connector_str,
            "source_file": "db/seeds/007Seedstations.sql",
            "is_synthetic": False,
        })

    fixture_path = REPO_ROOT / "scripts" / "fixtures" / "lahore-locations.json"
    fixture_rows = json.loads(fixture_path.read_text(encoding="utf-8"))
    for row in fixture_rows:
        units = row.get("units") or []
        connectors = ";".join(f"{u['connector']}x{u.get('ports', 1)}" for u in units)
        records.append({
            "station_id": f"pk_fixture_{row['key']}",
            "name": row["name"],
            "city": "Lahore",
            "latitude": float(row["latitude"]),
            "longitude": float(row["longitude"]),
            "address": row.get("neighborhood", ""),
            "status": "AVAILABLE",
            "price_per_kwh": float(row["price"]) if row.get("price") else None,
            "power_kw": float(row["power"]) if row.get("power") else None,
            "connector_types": connectors,
            "source_file": "scripts/fixtures/lahore-locations.json",
            "is_synthetic": True,
        })

    fieldnames = [
        "station_id", "name", "city", "latitude", "longitude", "address",
        "status", "price_per_kwh", "power_kw", "connector_types",
        "source_file", "is_synthetic",
    ]
    with output_path.open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=fieldnames)
        writer.writeheader()
        writer.writerows(records)
    return len(records)


def generate_pakistan_synthetic_sessions_and_searches(
    stations_csv: Path,
    sessions_out: Path,
    searches_out: Path,
    seed: int = 42,
) -> tuple[int, int]:
    """Generate clearly flagged synthetic Pakistan session logs and simulated searches."""
    rng = random.Random(seed)
    with stations_csv.open("r", encoding="utf-8") as f:
        stations = list(csv.DictReader(f))

    start_dt = datetime(2026, 7, 1, 0, 0, tzinfo=timezone(timedelta(hours=5)))
    session_rows: list[dict] = []
    urban = [s for s in stations if s["city"] in {"Lahore", "Islamabad", "Karachi"}][:30]
    hour_weights = [
        0.2, 0.15, 0.1, 0.1, 0.15, 0.3,
        0.7, 1.2, 1.8, 2.0, 1.7, 1.5,
        1.6, 1.5, 1.4, 1.6, 2.1, 2.5,
        2.6, 2.3, 1.8, 1.2, 0.7, 0.4,
    ]
    hours = list(range(24))

    for idx in range(2000):
        st = rng.choice(urban)
        day_offset = rng.randint(0, 83)
        hour = rng.choices(hours, weights=hour_weights, k=1)[0]
        minute = rng.randint(0, 59)
        connect_dt = start_dt + timedelta(days=day_offset, hours=hour, minutes=minute)

        power_kw = float(st["power_kw"]) if st["power_kw"] else rng.choice([22.0, 50.0, 60.0])
        kwh = round(max(4.0, min(75.0, rng.gauss(24.0, 11.0))), 3)
        ideal_hours = kwh / min(power_kw, 50.0)
        duration_hours = max(0.25, ideal_hours * rng.uniform(1.05, 1.45) + rng.uniform(0.05, 0.35))
        disconnect_dt = connect_dt + timedelta(hours=duration_hours)
        tariff = float(st["price_per_kwh"]) if st["price_per_kwh"] else 100.0

        session_rows.append({
            "session_id": f"pk_syn_{idx + 1:05d}",
            "station_id": st["station_id"],
            "city": st["city"],
            "connection_time": connect_dt.isoformat(),
            "disconnect_time": disconnect_dt.isoformat(),
            "kwh_delivered": kwh,
            "charger_power_kw": power_kw,
            "tariff_pkr_per_kwh": tariff,
            "timezone": "Asia/Karachi",
            "is_synthetic": True,
        })

    with sessions_out.open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=list(session_rows[0].keys()))
        writer.writeheader()
        writer.writerows(session_rows)

    neighborhoods_path = REPO_ROOT / "scripts" / "fixtures" / "lahore-neighborhoods.json"
    neighborhoods = json.loads(neighborhoods_path.read_text(encoding="utf-8"))
    search_anchors = [
        {"name": n["neighborhood"], "city": "Lahore", "lat": float(n["latitude"]), "lon": float(n["longitude"]), "weight": 2.0}
        for n in neighborhoods
    ] + [
        {"name": "Blue Area", "city": "Islamabad", "lat": 33.7077, "lon": 73.0501, "weight": 2.2},
        {"name": "F-10 Markaz", "city": "Islamabad", "lat": 33.6940, "lon": 73.0120, "weight": 1.6},
        {"name": "Clifton Block 4", "city": "Karachi", "lat": 24.8138, "lon": 67.0299, "weight": 2.4},
        {"name": "Shahrah-e-Faisal", "city": "Karachi", "lat": 24.8615, "lon": 67.0650, "weight": 2.0},
        {"name": "DHA Phase 6", "city": "Karachi", "lat": 24.8000, "lon": 67.0680, "weight": 1.8},
    ]
    anchor_weights = [a["weight"] for a in search_anchors]
    search_rows: list[dict] = []
    for idx in range(1200):
        anchor = rng.choices(search_anchors, weights=anchor_weights, k=1)[0]
        hour = rng.choices(hours, weights=hour_weights, k=1)[0]
        search_rows.append({
            "search_id": f"sim_search_{idx + 1:05d}",
            "city": anchor["city"],
            "area_hint": anchor["name"],
            "latitude": round(anchor["lat"] + rng.gauss(0, 0.012), 6),
            "longitude": round(anchor["lon"] + rng.gauss(0, 0.012), 6),
            "search_hour": hour,
            "is_weekend": int(rng.random() < 0.28),
            "requested_connector": rng.choice(["CCS2", "Type 2", "GB/T", "CHAdeMO"]),
            "is_simulated": True,
        })

    with searches_out.open("w", newline="", encoding="utf-8") as f:
        writer = csv.DictWriter(f, fieldnames=list(search_rows[0].keys()))
        writer.writeheader()
        writer.writerows(search_rows)

    return len(session_rows), len(search_rows)


def main() -> None:
    parser = argparse.ArgumentParser(description="Download ACN-Data and extract raw Pakistan files.")
    parser.add_argument("--max-pages", type=int, default=100, help="Pages of 100 ACN sessions to fetch.")
    parser.add_argument("--skip-acn", action="store_true", help="Skip downloading ACN JSON if already present.")
    args = parser.parse_args()

    acn_path = RAW_DIR / "acn_caltech_sessions.json"
    pk_stations = RAW_DIR / "pakistan_stations.csv"
    pk_sessions = RAW_DIR / "pakistan_sessions.csv"
    pk_searches = RAW_DIR / "pakistan_simulated_searches.csv"

    if args.skip_acn and acn_path.exists():
        raw_acn = json.loads(acn_path.read_text(encoding="utf-8"))
        acn_info = {"downloaded": len(raw_acn.get("_items", [])), "skipped": True}
    else:
        acn_info = download_acn_sessions(acn_path, max_pages=args.max_pages)

    n_stations = extract_pakistan_stations(pk_stations)
    n_sessions, n_searches = generate_pakistan_synthetic_sessions_and_searches(
        pk_stations, pk_sessions, pk_searches
    )
    print(json.dumps({
        "acn": acn_info,
        "pakistan_stations": n_stations,
        "pakistan_synthetic_sessions": n_sessions,
        "pakistan_simulated_searches": n_searches,
    }, indent=2))


if __name__ == "__main__":
    main()
