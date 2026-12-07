"""Reproducible exploratory analysis and baseline scoring for EV Grid."""
import argparse
from collections import Counter
from dataclasses import asdict, dataclass
import json
import math
from pathlib import Path
from statistics import median

FIXTURE = Path(__file__).resolve().parents[1] / "scripts/fixtures/lahore-locations.json"


@dataclass(frozen=True)
class Station:
    key: str
    kind: str
    latitude: float | None
    longitude: float | None
    power_kw: float | None
    price_pkr_per_kwh: float | None
    connectors: dict[str, int]


def number(value, minimum, maximum=math.inf):
    if isinstance(value, bool):
        return None
    try:
        value = float(value)
    except (TypeError, ValueError, OverflowError):
        return None
    return value if math.isfinite(value) and minimum <= value <= maximum else None


def connector_key(value):
    return "".join(char for char in value.casefold() if not char.isspace() and char not in "-_")


def load_stations(path=FIXTURE):
    stations = {}
    for row in json.loads(path.read_text(encoding="utf-8")):
        key = row["key"].strip()
        if not key or key in stations:
            raise ValueError(f"Missing or duplicate station key: {key!r}")
        connectors = Counter()
        for unit in row.get("units") or []:
            connector = connector_key(unit["connector"])
            ports = number(unit.get("ports"), 1)
            if connector and ports is not None and ports.is_integer():
                connectors[connector] += int(ports)
        latitude = number(row.get("latitude"), -90, 90)
        longitude = number(row.get("longitude"), -180, 180)
        if latitude is None or longitude is None:
            latitude = longitude = None
        stations[key] = Station(
            key, row["kind"], latitude, longitude, number(row.get("power"), 0),
            number(row.get("price"), 0), dict(connectors),
        )
    return list(stations.values())


def summarize(stations):
    ports = Counter()
    for station in stations:
        ports.update(station.connectors)
    summary = {
        "stations": len(stations),
        "listings_by_kind": dict(Counter(station.kind for station in stations)),
        "mapped_listings": sum(station.latitude is not None for station in stations),
        "ports_by_connector": dict(sorted(ports.items())),
    }
    for field in ("power_kw", "price_pkr_per_kwh"):
        values = [value for station in stations if (value := getattr(station, field)) is not None]
        summary[field] = {
            "known": len(values),
            "missing": len(stations) - len(values),
            "min": min(values, default=None),
            "median": median(values) if values else None,
            "max": max(values, default=None),
        }
    return summary


def distance_km(origin, destination):
    lat1, lon1 = map(math.radians, origin)
    lat2, lon2 = map(math.radians, destination)
    haversine = math.sin((lat2 - lat1) / 2)**2
    haversine += math.cos(lat1) * math.cos(lat2) * math.sin((lon2 - lon1) / 2)**2
    return 6371 * 2 * math.asin(math.sqrt(min(1, haversine)))


def recommend(stations, origin, connector, min_power_kw=0, max_price=None, *, nearest_only=False):
    latitude, longitude = origin
    latitude, longitude = number(latitude, -90, 90), number(longitude, -180, 180)
    if latitude is None or longitude is None:
        raise ValueError("Origin requires valid latitude and longitude.")
    min_power_kw = number(min_power_kw, 0)
    price_limit = number(max_price, 0)
    if min_power_kw is None or (max_price is not None and price_limit is None):
        raise ValueError("Power and tariff limits must be finite nonnegative numbers.")
    connector = connector_key(connector)
    results = []
    for station in stations:
        power, price = station.power_kw, station.price_pkr_per_kwh
        if connector not in station.connectors or station.latitude is None:
            continue
        if min_power_kw and (power is None or power < min_power_kw):
            continue
        if price_limit is not None and (price is None or price > price_limit):
            continue
        distance = distance_km((latitude, longitude), (station.latitude, station.longitude))
        features = {
            "proximity": 1 / (1 + distance / 5),
            "power": min(power / 120, 1) if power is not None else 0,
            "affordability": 1 / (1 + price / 50) if price is not None else 0,
        }
        score = 0.6 * features["proximity"] + 0.25 * features["power"] + 0.15 * features["affordability"]
        results.append({
            "station_id": station.key, "score": score, "distance_km": distance,
            "power_kw": power, "price_pkr_per_kwh": price, "features": features,
        })
    return sorted(results, key=lambda row: (
        row["distance_km"] if nearest_only else -row["score"], row["distance_km"], row["station_id"]
    ))


def evaluate(stations):
    # Hand-authored fixture scenarios with an explicit expected station.
    scenarios = [
        ("fast CCS2", (31.517, 74.349), "CCS2", 100, None, "gulberg"),
        ("budget CCS2", (31.517, 74.349), "CCS2", 0, 50, "johartown"),
        ("budget residential", (31.48, 74.30), "Type 2", 0, 27, "faisaltown"),
        ("near Gulberg with CHAdeMO", (31.517, 74.349), "CHAdeMO", 0, None, "gulberg"),
    ]
    results = {}
    for nearest_only in (True, False):
        ranks = []
        for name, origin, connector, power, price, expected in scenarios:
            candidates = recommend(stations, origin, connector, power, price, nearest_only=nearest_only)
            ids = [row["station_id"] for row in candidates]
            rank = ids.index(expected) + 1 if expected in ids else None
            ranks.append({"scenario": name, "expected": expected, "rank": rank})
        results["nearest" if nearest_only else "weighted"] = {
            "top_1_accuracy": sum(row["rank"] == 1 for row in ranks) / len(ranks),
            "mean_reciprocal_rank": sum(1 / row["rank"] for row in ranks if row["rank"]) / len(ranks),
            "scenarios": ranks,
        }
    return results


def plot(stations, summary, destination):
    import matplotlib
    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    fig, axes = plt.subplots(1, 3, figsize=(12, 4), layout="constrained")
    fig.suptitle("EV Grid Lahore demo catalog")
    ports = summary["ports_by_connector"]
    axes[0].bar(list(ports), list(ports.values()))
    axes[0].set(title="Connector inventory", ylabel="Seeded ports")
    for station in stations:
        if station.latitude is not None:
            axes[1].scatter(station.longitude, station.latitude, color="#247c73")
        if station.power_kw is not None and station.price_pkr_per_kwh is not None:
            axes[2].scatter(station.power_kw, station.price_pkr_per_kwh, color="#247c73")
    axes[1].set(title="Fixture locations", xlabel="Longitude", ylabel="Latitude")
    axes[1].ticklabel_format(useOffset=False)
    axes[2].set(title="Tariff and listed power", xlabel="Power (kW)", ylabel="Tariff (PKR/kWh)")
    fig.savefig(destination, dpi=150)
    plt.close(fig)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output", type=Path, required=True)
    parser.add_argument("--plot", action="store_true", help="Generate a PNG with Matplotlib.")
    args = parser.parse_args()
    stations = load_stations()
    summary = summarize(stations)
    args.output.mkdir(parents=True, exist_ok=True)
    artifacts = {
        "cleaned_stations.json": [asdict(station) for station in stations],
        "analysis.json": summary,
        "evaluation.json": evaluate(stations),
    }
    for filename, content in artifacts.items():
        (args.output / filename).write_text(json.dumps(content, indent=2) + "\n", encoding="utf-8")
    if args.plot:
        plot(stations, summary, args.output / "lahore_catalog.png")


if __name__ == "__main__":
    main()
