# VoltRelay (EV Grid) — Final Data Science & MLOps Engineering Report

| Field | Value |
| --- | --- |
| **Title** | VoltRelay (EV Grid) — Machine Learning & Data Science Final Report |
| **Course** | Introduction to Data Science |
| **Team** | Muhammad Saim (`2025-DS-129`), Sidratul Muntaha (`2025-DS-144`), Hamza Ahmed (`2025-DS-145`), Sheraz ul Haq (`2025-DS-148`) |
| **University** | University of Engineering and Technology (UET), Lahore |
| **Supervisor** | [Supervisor Name] |
| **Version** | `1.0` |
| **Date** | `2026-12-18` |
| **Status** | Final Handover (Documentation-Only Release) |
| **Verified against commit** | `6b78b47` |

---

## Table of Contents

- [1. Abstract](#1-abstract)
- [2. Introduction](#2-introduction)
- [3. System Overview and Architecture](#3-system-overview-and-architecture)
- [4. Data](#4-data)
- [5. Data Cleaning and Splitting](#5-data-cleaning-and-splitting)
- [6. Exploratory Data Analysis](#6-exploratory-data-analysis)
- [7. Model 1: Station Occupancy Classifier](#7-model-1-station-occupancy-classifier)
- [8. Model 2: Session Duration Regressor](#8-model-2-session-duration-regressor)
- [9. Model 3: Lahore Demand Hotspot Clustering](#9-model-3-lahore-demand-hotspot-clustering)
- [10. Additional Components (v2 Features & Ranking)](#10-additional-components-v2-features--ranking)
- [11. Deployment and Integration](#11-deployment-and-integration)
- [12. MLOps and Operations](#12-mlops-and-operations)
- [13. Reproducibility](#13-reproducibility)
- [14. Testing and Validation](#14-testing-and-validation)
- [15. Risks and Limitations](#15-risks-and-limitations)
- [16. Future Work](#16-future-work)
- [17. Conclusion](#17-conclusion)
- [Appendix A: Glossary](#appendix-a-glossary)
- [Appendix B: Architecture Decision Records (ADRs)](#appendix-b-architecture-decision-records-adrs)
- [Appendix C: 25 Viva Questions and Answers](#appendix-c-25-viva-questions-and-answers)
- [Appendix D: 2-Minute Presentation Speaking Script](#appendix-d-2-minute-presentation-speaking-script)

---

## 1. Abstract

VoltRelay (EV Grid) is a Pakistan-focused electric vehicle charging marketplace built with Next.js, FastAPI, and PostgreSQL. This report documents the end-to-end Data Science and Machine Learning subsystem (`ml/`, `notebooks/`, `models/`, `reports/`), covering offline training, evaluation, and online serving. Because VoltRelay lacks historical Pakistani charging telemetry, all supervised models are trained and evaluated strictly on 6,000 real sessions across 53 chargers from Caltech ACN-Data (`2018-04-25` to `2018-08-01`), expanded into a 125,928-row station-hour occupancy grid and split chronologically at `2018-07-04 00:00:00-07:00` without shuffling. For hourly occupancy prediction (`33.19%` busy overall), a Random Forest classifier at threshold `0.55` outperforms the same-hour-last-week baseline (`F1 = 0.7452` vs. `0.6543`, recall `0.7640`, precision `0.7274`), reducing busy-shown-as-free errors (`FN`) from `4,609` to `3,045`. For booking slot duration, Random Forest reduces MAE from `264.585` minutes (physics baseline) to `164.5` minutes (`R² = 0.1729`), limited by `118` test sessions exceeding 12 hours. For Lahore expansion analysis, K-Means (`k = 6`, Silhouette `0.6246`) partitions 783 simulated searches. An optional `IsolationForest` flags `2.02%` train and `2.33%` test anomalies. Seven FastAPI `/recommendations/*` endpoints serve pre-trained `.joblib` artifacts via `ml/predict.py`.

---

## 2. Introduction

### 2.1 Problem Statement

EV drivers in Pakistan face three practical uncertainties when planning a charge: (1) whether a station bay will actually be free on arrival, (2) how long to reserve a connector slot given both energy needs and typical idle parking behavior, and (3) how station operators should set competitive tariffs during peak versus quiet hours. Meanwhile, platform planners need spatial demand visibility to identify underserved city neighborhoods.

### 2.2 Objectives

1. **Data Hygiene & Provenance:** Separate real US session telemetry (`Caltech ACN-Data`), real/fixture Pakistan station catalogs, synthetic Pakistan session logs, and simulated driver searches so synthetic data never inflates evaluation metrics.
2. **Occupancy Prediction (Model 1):** Predict hourly station busy probability `P(busy)` and expose `chance_of_being_free = 1 - P(busy)` for station ranking and dynamic pricing.
3. **Slot Duration Estimation (Model 2):** Predict total connected duration (charging plus idle parking) and suggest padded, 15-minute-aligned booking slots.
4. **Demand Hotspot Clustering (Model 3):** Cluster simulated Lahore search coordinates to quantify nearest-station distance gaps.
5. **Production-Safe Serving:** Load serialized `.joblib` models once at FastAPI startup with zero online training, strict timeouts on the frontend, and graceful UI fallbacks.

### 2.3 Scope and Non-Goals

- **In Scope:** Offline cleaning/EDA (`notebooks/01_clean_eda.ipynb`), time-based splitting, past-only feature engineering (`ml/features.py`), baseline vs. ML benchmarking (`02`–`05`), artifact export (`models/*.joblib`, `models/metadata.json`), FastAPI `/recommendations/*` router, Next.js client integration, and smoke tests.
- **Non-Goals:** Online model retraining inside FastAPI; physical OCPP/hardware charger control; claiming US Caltech metrics represent live Pakistani driver behavior; or integrating the standalone C# DSA module (`subjects/dsa/`) into the Python recommendation path (planned in `ROADMAP.md` but not wired in runtime code).

### 2.4 Connection to Introduction to Data Science (IDS) Topics

| IDS Course Topic | Project Implementation | Evidence |
| --- | --- | --- |
| Data Ingestion & Wrangling | REST API pagination, SQL seed regex/CSV parsing, Parquet export | `ml/download_data.py`, `notebooks/01_clean_eda.ipynb` |
| Data Cleaning & Validation | Null, timestamp, positive duration/kWh, coordinate, and dedup guards | `notebooks/01_clean_eda.ipynb`, `data/interim/cleaning_summary.json` |
| Exploratory Data Analysis | 10 diagnostic visualizations covering temporal, energy, and utilization skew | `reports/figures/01_*.png` – `10_*.png` |
| Feature Engineering & Leakage | Cyclical trig encodings, physics duration, `shift >= 1` lags | `ml/features.py`, `notebooks/02_occupancy.ipynb` |
| Supervised Classification | Baseline vs. LR, Decision Tree, Random Forest; validation threshold tuning | `notebooks/02_occupancy.ipynb` |
| Supervised Regression | Physics baseline vs. Linear Regression and Random Forest Regressor | `notebooks/03_duration.ipynb` |
| Unsupervised Clustering | K-Means (`k=2..10`) Elbow/Silhouette vs. DBSCAN density sweep | `notebooks/04_clustering.ipynb` |
| Anomaly Detection & MLOps | `IsolationForest` outlier auditing, `.joblib` serving, smoke tests | `notebooks/05_extras.ipynb`, `ml/predict.py`, `tests/test_predict.py` |

---

## 3. System Overview and Architecture

### 3.1 Offline Training vs. Online Serving

VoltRelay enforces **Decision D8** (`docs/ml-workflow.md`): model training, hyperparameter tuning, and evaluation execute strictly offline in five sequential Jupyter notebooks (`notebooks/01_clean_eda.ipynb` through `05_extras.ipynb`). Serialized model bundles (`models/*.joblib`) and provenance/metric metadata (`models/metadata.json`) are committed to the repository. At runtime, the FastAPI backend (`backend/app/main.py`) loads these artifacts once during the ASGI `lifespan` startup hook and exposes synchronous (`def`) `/recommendations/*` endpoints that run in FastAPI's worker threadpool without blocking the async event loop.

```mermaid
flowchart LR
    subgraph Offline["Offline Training Pipeline (Jupyter Notebooks)"]
        RAW["data/raw/ (ACN JSON, PK CSVs)"] --> NB1["01_clean_eda.ipynb"]
        NB1 --> INT["data/interim/ & data/processed/"]
        INT --> NB2["02_occupancy.ipynb"]
        INT --> NB3["03_duration.ipynb"]
        RAW --> NB4["04_clustering.ipynb"]
        INT --> NB5["05_extras.ipynb"]
        FEAT["ml/features.py (Shared Features)"] -.-> NB1
        FEAT -.-> NB2
        NB2 --> ART["models/*.joblib + metadata.json"]
        NB3 --> ART
        NB4 --> ART
        NB5 --> ART
    end

    subgraph Online["Online Serving (FastAPI + Next.js)"]
        ART -->|"Startup lifespan load_models()"| API["backend/app/main.py"]
        FEAT -.->|"Single-row transforms"| PRED["ml/predict.py"]
        API -->|"app.state.ml_models"| RTR["routers/recommendations.py"]
        RTR --> PRED
        DB[("PostgreSQL / SQLite")] -->|"Active Stations + Connectors"| RTR
        FE["Next.js Frontend (4s Timeout)"] -->|"HTTPS JSON (NEXT_PUBLIC_API_URL)"| RTR
    end
```

### 3.2 Repository Map (ML & Serving Files)

| Directory / File | Role |
| --- | --- |
| `ml/__init__.py` | Package marker for `ml` |
| `ml/download_data.py` | Downloads Caltech ACN JSON; parses SQL seeds & fixtures into raw CSVs |
| `ml/features.py` | Shared calendar, physics, past-only rolling/lag, and single-row inference features |
| `ml/predict.py` | Startup loader (`load_models`) and stateless inference/ranking functions (zero `fit()`) |
| `ml/README.md` | Quick-start notebook order and serving contract |
| `notebooks/01_clean_eda.ipynb` | Cleans ACN and Pakistan data separately; time split; saves 10 EDA figures |
| `notebooks/02_occupancy.ipynb` | Builds occupancy grid, verifies `shift >= 1`, trains LR/DT/RF, exports `occupancy.joblib` |
| `notebooks/03_duration.ipynb` | Benchmarks physics baseline vs. LR/RF duration models; exports `duration.joblib` |
| `notebooks/04_clustering.ipynb` | Runs K-Means (`k=2..10`) vs. DBSCAN on Lahore searches; exports `clustering.joblib` |
| `notebooks/05_extras.ipynb` | Demonstrates v2 dynamic pricing & presets; trains `IsolationForest` (`anomaly.joblib`) |
| `data/raw/` | Read-only raw inputs (`acn_caltech_sessions.json`, `pakistan_*.csv`, `README.md`) |
| `data/interim/` | Cleaned Parquet snapshots and `cleaning_summary.json` |
| `data/processed/` | Split-tagged Parquet tables (`acn_occupancy_matrix.parquet`, `acn_duration_features.parquet`, etc.) |
| `models/` | Serialized `occupancy.joblib`, `duration.joblib`, `clustering.joblib`, `anomaly.joblib`, `metadata.json` |
| `reports/figures/` | 13 PNG charts (`01_...` through `13_...`) generated by notebooks `01`, `02`, `04` |
| `reports/report.md` | Concise ML summary report (M9 -> M10 -> v2) |
| `docs/ml-workflow.md` | Offline/online workflow contract and hard rules |
| `backend/app/main.py` | FastAPI entrypoint; calls `load_models()` in `lifespan` and mounts `recommendations.router` |
| `backend/app/routers/recommendations.py` | Seven `/recommendations/*` REST endpoints |
| `frontend/lib/api/recommendations.ts` | Browser fetch client (`4000 ms` timeout, typed responses) |
| `frontend/components/PublicDiscovery.tsx` | Calls `/recommendations/stations` for smart ranking presets |
| `frontend/components/ReservationDialog.tsx` | Calls `/recommendations/slot-duration` for booking duration suggestion |
| `frontend/components/SuggestedPriceHint.tsx` | Calls `/recommendations/price-suggestion` in station/connector forms |
| `tests/test_predict.py` | Pytest smoke suite for `ml/predict.py` |
| `backend/tests/test_recommendations.py` | ASGI integration tests for `/recommendations/*` endpoints |

### 3.3 Technology Stack & Pinned Versions

An important operational finding from inspecting `backend/requirements.txt` and `frontend/package.json` is that **Python ML dependencies are unpinned** in `backend/requirements.txt`.

| Layer | File | Specified Versions in Repo | Observed Artifact / Environment Evidence |
| --- | --- | --- | --- |
| **Backend Web & Auth** | `backend/requirements.txt` | `google-auth[requests]>=2.0,<3`; **all others unpinned**: `fastapi`, `uvicorn[standard]`, `SQLAlchemy`, `python-dotenv`, `python-multipart`, `psycopg2-binary`, `psycopg[binary]`, `bcrypt`, `python-jose[cryptography]`, `email-validator`, `pydantic[email]`, `requests`, `pytest`, `httpx` | `backend/venv/Lib/site-packages/` contains `fastapi-0.142.2`, `uvicorn-0.54.0`, `sqlalchemy-2.1.3`, `pydantic-2.13.5`, `pytest-9.2.0`, `httpx-0.28.1` |
| **ML & Notebooks** | `backend/requirements.txt` | **Unpinned**: `joblib`, `numpy`, `pandas`, `scikit-learn`, `matplotlib`, `seaborn`, `pyarrow`, `ipykernel`, `jupyter_client` | `.joblib` headers show `_sklearn_version = 1.9.0` and `numpy._core` (NumPy 2.x); notebooks & `__pycache__` show Python `3.13`. **Gap:** `backend/venv` does not currently have ML packages installed. Live `pip list`: **NOT VERIFIED** (check system Python 3.13 or reinstall venv). |
| **Frontend** | `frontend/package.json` | `next: ^15.5.0`, `react: ^19.1.0`, `react-dom: ^19.1.0`, `@tanstack/react-query: ^5.108.4`, `@supabase/ssr: ^0.12.7`, `@supabase/supabase-js: ^2.119.0`, `leaflet: ^1.9.4`, `recharts: ^2.15.0`, `lucide-react: ^0.468.0`, `fast-equals: ^6.2.1`, `sharp: 0.35.5`, `typescript: ^5.7.0` | `frontend/package-lock.json` present |
| **Root Tooling** | `package.json` | `@electric-sql/pglite: ^0.6.1` (devDependency for SQL/marketplace checks) | — |

---

## 4. Data

### 4.1 Dataset Datasheets

#### Dataset 1: Caltech ACN-Data (`data/raw/acn_caltech_sessions.json`)

| Attribute | Details |
| --- | --- |
| **Source** | Caltech Adaptive Charging Network API (`https://ev.caltech.edu/api/v1/sessions/caltech`) |
| **Collection Method** | Downloaded via `ml/download_data.py` (`download_acn_sessions`) using HTTP Basic Auth (`ACN_TOKEN = "DEMO_TOKEN"`, `page_size=100`, downloaded `2026-12-10T18:20:25.354600+00:00`) |
| **Size** | `6,000` sessions across `53` unique stations (out of `31,424` `total_reported_by_api`); `3,225,731` bytes raw JSON |
| **Time Range** | `2018-04-25 04:08:04-07:00` to `2018-08-01 15:28:21-07:00` (`America/Los_Angeles`, ~14 weeks) |
| **Schema** | `_id` (record ID), `sessionID` (unique session string), `stationID` (EVSE bay ID), `spaceID` (parking space, e.g., `CA-496`), `siteID` (`0002`), `clusterID` (`0039`), `connectionTime` (RFC 1123 GMT plug-in time), `disconnectTime` (plug-out time), `doneChargingTime` (battery full/stop charging time), `kWhDelivered` (energy in kWh), `timezone` (`America/Los_Angeles`), `userID` (`null` in raw items), `userInputs` (`null` in raw items) |
| **Known Biases** | Single US university workplace garage (Caltech); Level-2 AC hardware only (`charger_power_kw` & `vehicle_max_kw` fixed to `6.6 kW` in `01_clean_eda.ipynb`); skewed toward morning commuter arrivals (`08:00` peak) and long workplace parking stays (`402` sessions >12h); spring/summer window misses winter/monsoon weather effects |
| **Allowed Usage** | M9 EDA, occupancy grid construction, M10 occupancy classification, M10 duration regression, v2 `IsolationForest` anomaly training/evaluation |
| **License** | **NOT VERIFIED** — no license text or URL is stated in `data/raw/README.md`, `README.md`, or `ml/download_data.py` (check Caltech ACN-Data portal terms at `https://ev.caltech.edu`) |

#### Dataset 2: Pakistan Station Catalog (`data/raw/pakistan_stations.csv`)

| Attribute | Details |
| --- | --- |
| **Source** | Combined from `db/seeds/007Seedstations.sql` (`169` stations) + `db/seeds/008SeedConnectors.sql` (connector rows for stations 67..169) and `scripts/fixtures/lahore-locations.json` (`10` fictional demo stations) |
| **Collection Method** | Extracted deterministically by `extract_pakistan_stations()` in `ml/download_data.py` using regex tuple parsing (`_parse_sql_tuples`) and JSON reading |
| **Size** | `179` stations total (`169` `is_synthetic=False`, `10` `is_synthetic=True`), `27,015` bytes. Top cities: Lahore (`45`), Karachi (`21`), Islamabad (`18`), Faisalabad (`7`), Multan (`6`), Murree (`5`), Rawalpindi (`4`), Sargodha (`4`) |
| **Time Range** | Static catalog snapshot (no timestamps) |
| **Schema** | `station_id` (`pk_seed_001..169` or `pk_fixture_<key>`), `name`, `city`, `latitude`, `longitude`, `address`, `status` (`AVAILABLE`), `price_per_kwh` (PKR/kWh, nullable), `power_kw` (max connector kW, nullable — empty for stations 1..66 without `008SeedConnectors` entries), `connector_types` (semicolon-delimited), `source_file`, `is_synthetic` (`False`/`True`) |
| **Known Biases** | Heavy concentration in Lahore (`45`), Karachi (`21`), and Islamabad (`18`); missing `power_kw` and `connector_types` for seed indices 1..66 (`connectors_by_sid` only covers 67..169); 10 Lahore fixture entries are explicitly fictional demo points with OSM/Askari anchor references |
| **Allowed Usage** | Spatial catalog, station ranking evaluation/APIs, Lahore hotspot gap distance calculation |
| **License** | **NOT VERIFIED** — no dataset license is stated in `db/seeds/` or `data/raw/README.md` (`scripts/fixtures/lahore-locations.json` cites OpenStreetMap and Askari Bank URLs as coordinate sources) |

#### Dataset 3: Pakistan Synthetic Sessions (`data/raw/pakistan_sessions.csv`)

| Attribute | Details |
| --- | --- |
| **Source** | Generated synthetically by `generate_pakistan_synthetic_sessions_and_searches()` in `ml/download_data.py` |
| **Collection Method** | Deterministic simulation (`random.Random(seed=42)`) sampling `30` urban stations (`[s for s in stations if s["city"] in {"Lahore", "Islamabad", "Karachi"}][:30]`), hour weights peaking at 17:00–19:00, Gaussian kWh (`N(24.0, 11.0)` clipped to `[4.0, 75.0]`), and duration `ideal_hours * U(1.05, 1.45) + U(0.05, 0.35)` |
| **Size** | `2,000` raw rows (`259,666` bytes); `1,974` clean rows after notebook `01` cleaning. City counts in raw CSV: `1,178` Islamabad, `822` Karachi, **`0` Lahore** |
| **Time Range** | `2026-07-01` to `2026-09-22` (`Asia/Karachi`, `day_offset` 0..83 from `2026-07-01`) |
| **Schema** | `session_id` (`pk_syn_00001..02000`), `station_id`, `city`, `connection_time`, `disconnect_time`, `kwh_delivered`, `charger_power_kw`, `tariff_pkr_per_kwh`, `timezone` (`Asia/Karachi`), `is_synthetic` (all `True`) |
| **Known Biases** | Entirely synthetic; because `007Seedstations.sql` is sorted alphabetically by city, `[:30]` selected only Islamabad and Karachi stations and **excluded all Lahore stations**; duration formula lacks realistic multi-hour idle workplace tails |
| **Allowed Usage** | Offline schema parity only — **strictly excluded from occupancy and duration evaluation** |
| **License** | Internal project-generated fixture; no external license applies |

#### Dataset 4: Simulated Driver Searches (`data/raw/pakistan_simulated_searches.csv`)

| Attribute | Details |
| --- | --- |
| **Source** | Generated synthetically by `generate_pakistan_synthetic_sessions_and_searches()` in `ml/download_data.py` anchored to `scripts/fixtures/lahore-neighborhoods.json` (10 Lahore neighborhoods, weight `2.0` each) plus 5 hardcoded Islamabad/Karachi anchors |
| **Collection Method** | Deterministic simulation (`seed=42`) adding 2D Gaussian jitter `N(0, 0.012)` degrees (~1.3 km) around anchor coordinates |
| **Size** | `1,200` simulated search points (`88,446` bytes): `783` Lahore, `269` Karachi, `148` Islamabad; all `is_simulated = True` |
| **Time Range** | No calendar dates (`search_hour` 0..23 and `is_weekend` sampled with `P(weekend) < 0.28`) |
| **Schema** | `search_id` (`sim_search_00001..01200`), `city`, `area_hint`, `latitude`, `longitude`, `search_hour`, `is_weekend`, `requested_connector` (`CCS2`, `Type 2`, `GB/T`, `CHAdeMO`), `is_simulated` (all `True`) |
| **Known Biases** | Equal `2.0` sampling weights across all 10 Lahore neighborhoods with isotropic `0.012°` Gaussian spread; reflects programmer anchor assumptions, not actual Pakistani EV driver demand |
| **Allowed Usage** | M10.5 clustering demonstration & Lahore hotspot gap visualization only (must be labeled as simulated) |
| **License** | Internal project-generated fixture; neighborhood anchors cite OpenStreetMap/Askari URLs |

### 4.2 Real vs. Synthetic vs. Simulated Separation Policy

Per `docs/ml-workflow.md` (Hard Rule 3) and `data/raw/README.md`:
1. Caltech ACN-Data (US real) and Pakistan tables are never concatenated or mixed in `data/interim/` or `data/processed/`.
2. Every synthetic record carries `is_synthetic=True` (`pakistan_sessions.csv` and the 10 Lahore fixture stations in `pakistan_stations.csv`); simulated searches carry `is_simulated=True`.
3. Occupancy classification (`02_occupancy.ipynb`), duration regression (`03_duration.ipynb`), and anomaly detection (`05_extras.ipynb`) are trained and evaluated **solely** on real Caltech ACN-Data.

### 4.3 Data Lineage

```mermaid
flowchart TD
    API["Caltech ACN REST API"] -->|"ml/download_data.py"| R1["data/raw/acn_caltech_sessions.json (6,000)"]
    SQL["db/seeds/007*.sql & 008*.sql + lahore-locations.json"] -->|"ml/download_data.py"| R2["data/raw/pakistan_stations.csv (179)"]
    R2 -->|"ml/download_data.py (seed=42)"| R3["data/raw/pakistan_sessions.csv (2,000 synthetic)"]
    ANCH["scripts/fixtures/lahore-neighborhoods.json"] -->|"ml/download_data.py (seed=42)"| R4["data/raw/pakistan_simulated_searches.csv (1,200 simulated)"]

    R1 -->|"01_clean_eda.ipynb"| I1["data/interim/acn_sessions_clean.parquet (6,000)"]
    R2 -->|"01_clean_eda.ipynb"| I2["data/interim/pakistan_stations_clean.parquet (179)"]
    R3 -->|"01_clean_eda.ipynb"| I3["data/interim/pakistan_sessions_clean.parquet (1,974)"]
    R1 -->|"01_clean_eda.ipynb"| I4["data/interim/cleaning_summary.json"]

    I1 -->|"01_clean_eda.ipynb"| P1["data/processed/acn_sessions_clean.parquet (6,000)"]
    I1 -->|"01_clean_eda.ipynb + ml/features.py"| P2["data/processed/acn_duration_features.parquet (6,000)"]
    I2 -->|"01_clean_eda.ipynb"| P3["data/processed/pakistan_stations_clean.parquet (179)"]
    I3 -->|"01_clean_eda.ipynb"| P4["data/processed/pakistan_sessions_clean.parquet (1,974)"]
    P1 -->|"02_occupancy.ipynb + ml/features.py"| P5["data/processed/acn_occupancy_matrix.parquet (125,928)"]

    P5 -->|"02_occupancy.ipynb"| M1["models/occupancy.joblib"]
    P2 -->|"03_duration.ipynb"| M2["models/duration.joblib"]
    R4 -->|"04_clustering.ipynb (Lahore=783)"| M3["models/clustering.joblib"]
    P3 -->|"04_clustering.ipynb (gap calc)"| M3
    P1 -->|"05_extras.ipynb"| M4["models/anomaly.joblib"]
```

---

## 5. Data Cleaning and Splitting

### 5.1 Cleaning Rules and Exact Row Counts

All cleaning guards run in `notebooks/01_clean_eda.ipynb` and write `data/interim/cleaning_summary.json` (mirrored into `models/metadata.json`):

| Dataset | Cleaning Rule | Raw Rows | Dropped | Clean Rows | Notes |
| --- | --- | ---: | ---: | ---: | --- |
| **Caltech ACN** | Missing core fields (`sessionID`, `stationID`, `connectionTime`, `disconnectTime`, `kWhDelivered`) | 6,000 | 0 | 6,000 | All 53 stations retained |
| **Caltech ACN** | Unparseable `connectionTime` or `disconnectTime` UTC timestamps | 6,000 | 0 | 6,000 | Converted to `America/Los_Angeles` |
| **Caltech ACN** | Non-positive connected duration (`duration_minutes <= 0`) | 6,000 | 0 | 6,000 | `402` sessions >12h; `74` >24h |
| **Caltech ACN** | Non-positive energy (`kWhDelivered <= 0` or non-numeric) | 6,000 | 0 | 6,000 | Median `7.47 kWh`, mean `9.08 kWh` |
| **Caltech ACN** | Duplicate `sessionID` | 6,000 | 0 | **6,000** | Guards retained for future API refreshes |
| **Pakistan Stations** | Numeric coercion; `-90 <= lat <= 90`, `-180 <= lon <= 180`; dedup `station_id` | 179 | 0 | **179** | `169` real (`False`), `10` synthetic (`True`) |
| **Pakistan Sessions** | Valid local timestamps (`Asia/Karachi`), positive duration & kWh, dedup `session_id` | 2,000 | **26** | **1,974** | **Code audit finding:** `26` rows have integer-second `disconnect_time` (no `.microseconds`), causing `pd.to_datetime(..., errors='coerce')` without `format='ISO8601'` to emit `NaT` and drop them |
| **Simulated Searches** | Loaded as-is in `04_clustering.ipynb` (filtered `city == 'Lahore'`) | 1,200 | 0 | 783 (Lahore) | All `is_simulated=True` |

### 5.2 Time-Based Split (No Shuffling)

To prevent temporal data leakage across consecutive sessions and overlapping hourly occupancy states:
- **Split Formula (`01_clean_eda.ipynb` Cell 20):** `split_ts = (acn_df['connection_local'].max() - pd.Timedelta(days=28)).normalize()`
- **Fixed Split Timestamp:** `2018-07-04 00:00:00-07:00` (`America/Los_Angeles`)
- **Sessions Split:** `4,065` train (`2018-04-25` to `2018-07-03`) / `1,935` held-out test (`2018-07-04` to `2018-08-01`, final 4 weeks)
- **Occupancy Grid Split:** `88,828` train (`busy = 0.3252`) / `37,100` held-out test (`busy = 0.3478`)

### 5.3 Station × Hour Occupancy Grid

In `notebooks/02_occupancy.ipynb` Cell 4, `acn_sessions_clean.parquet` is rasterized onto a continuous Cartesian grid of `53` stations × `2,376` hourly slots (`2018-04-25 04:00` through `2018-08-01 23:00` local time) = **`125,928` rows**. A cell is labeled `busy = 1` if any session for that `station_id` overlaps `[floor_hour(connection_local), floor_hour(disconnect_local)]` inclusively; otherwise `busy = 0`. Overall busy rate is **`33.19%`** (`0.3319`).

### 5.4 Past-Only Features and Leakage Control

`compute_past_only_occupancy_features()` in `ml/features.py` generates four historical lag/rolling features per station:
- `occ_same_hour_last_week`: `grouped["busy"].shift(168)` (exact same hour 7 days prior)
- `station_past_7d_busy_rate`: `grouped["busy"].transform(lambda s: s.shift(1).rolling(window=168, min_periods=24).mean())`
- `occ_same_hour_past_4w_mean`: `df.groupby(["station_id", "hour"], sort=False)["busy"].transform(lambda s: s.shift(1).rolling(window=28, min_periods=3).mean())`
- `occ_same_weekday_hour_past_4w_mean`: `df.groupby(["station_id", "weekday", "hour"], sort=False)["busy"].transform(lambda s: s.shift(1).rolling(window=4, min_periods=1).mean())`

Cell 8 of `02_occupancy.ipynb` asserts `'shift(1)' in src and 'shift(168)' in src` and verifies that flipping the very last row's `busy` label leaves all prior rows' feature values identical.

### 5.5 Cold-Start Handling & Honest Leakage Audit

Cold-start `NaN`s occur in two distinct places in the codebase, and exact inspection reveals an important discrepancy and a subtle offline leakage bug:

1. **Offline Cold-Start (`ml/features.py` lines 124–131) — Leakage Risk Flagged:**
   After computing the four shifted rolling/lag columns on `df = grid_df.sort_values(["station_id", "hour_ts"]).copy()`, `ml/features.py` fills initial `NaN` values using:
   ```python
   global_expanding_prior = df["busy"].expanding(min_periods=1).mean().shift(1).fillna(0.0)
   ```
   **Leakage Risk:** Because `df` is sorted by `["station_id", "hour_ts"]` (station-major order) rather than `["hour_ts", "station_id"]` (time-major order), `df["busy"].expanding().mean().shift(1)` at the early April timestamps of stations 2 through 53 aggregates **all April–August hours (including July test-period hours)** of every alphabetically preceding station! The Cell 8 leakage test only flipped the final row of the final station alphabetically, so it did not catch this cross-station temporal leakage. Because every station has 2,376 continuous hours, cold-start `NaN` fills affect early `train_df` rows (first 168 hours / 3 days per station) rather than `test_df` rows (`2018-07-04` onward, after ~10 weeks of history), but it remains a real defect in `ml/features.py` that must be fixed by computing expanding priors grouped/sorted strictly by `hour_ts` before filling.
2. **Online Cold-Start (`build_single_occupancy_feature_row` in `ml/features.py` lines 136–167):**
   At serving time, `ml/predict.py` does not query live session history from PostgreSQL. Instead, it looks up hierarchical static priors computed strictly from `train_df` in `02_occupancy.ipynb` Cell 26 and stored inside `models/occupancy.joblib`:
   - `global_hw = global_weekday_hour_means.get(f"{weekday}:{hour}", global_hour_means.get(str(hour), global_mean))` (default `global_mean = 0.15` if missing)
   - `station_overall = station_overall_means.get(sid, global_hw)`
   - `station_hour = station_hour_means.get(f"{sid}|{hour}", station_overall)`
   - `station_wh = station_weekday_hour_means.get(f"{sid}|{weekday}:{hour}", station_hour)`
   - Maps `occ_same_hour_last_week = station_wh`, `occ_same_hour_past_4w_mean = station_hour`, `occ_same_weekday_hour_past_4w_mean = station_wh`, and `station_past_7d_busy_rate = station_overall`.
   - **Consequence:** For any Pakistan station (e.g., `pk_seed_001` or DB integer ID `1`), `sid` is absent from `station_overall_means`, so all four lag/rolling features collapse to the same Caltech global `(weekday, hour)` training mean (`global_hw`). There is no live telemetry feedback loop.

---

## 6. Exploratory Data Analysis

All 10 EDA figures were generated on the 6,000 cleaned Caltech ACN sessions (`notebooks/01_clean_eda.ipynb`) and stored in `reports/figures/`.

1. ![01_sessions_per_day](../../reports/figures/01_sessions_per_day.png)
   **Finding:** Daily session volume follows repeating weekday/weekend cycles across April–August 2018, and the `2018-07-04` boundary isolates the final 4 weeks for testing.
2. ![02_sessions_by_hour](../../reports/figures/02_sessions_by_hour.png)
   **Finding:** Charging arrivals peak sharply during the morning commute at hour `8` (`1,106` session starts), with near-zero overnight starts.
3. ![03_weekday_vs_weekend](../../reports/figures/03_weekday_vs_weekend.png)
   **Finding:** Average weekday hourly arrivals substantially exceed weekend arrivals and peak earlier in the morning, confirming distinct weekday vs. weekend demand curves.
4. ![04_duration_distribution](../../reports/figures/04_duration_distribution.png)
   **Finding:** Connected duration is strongly right-skewed (`299.23 min` median, `366.37 min` mean) due to full-workday and overnight parking stays.
5. ![05_kwh_distribution](../../reports/figures/05_kwh_distribution.png)
   **Finding:** Delivered energy clusters around modest commuter top-ups (`7.47 kWh` median, `9.08 kWh` mean) with a moderate upper tail past `20 kWh`.
6. ![06_duration_vs_kwh](../../reports/figures/06_duration_vs_kwh.png)
   **Finding:** Sessions delivering identical energy exhibit wide vertical duration spread because vehicles stay plugged in long after charging completes.
7. ![07_hour_weekday_heatmap](../../reports/figures/07_hour_weekday_heatmap.png)
   **Finding:** Station occupancy peaks during Monday–Friday `08:00–17:00` business hours and drops sharply on Saturdays and Sundays.
8. ![08_top_stations_utilization](../../reports/figures/08_top_stations_utilization.png)
   **Finding:** Station utilization is highly skewed—the busiest bay (`2-39-79-379`) is occupied `77.57%` of all hours, justifying per-station historical priors.
9. ![09_charging_power_distribution](../../reports/figures/09_charging_power_distribution.png)
   **Finding:** Implied average charging power clusters between `3` and `6.6 kW` (`2.95 kW` median), matching Level-2 AC workplace chargers.
10. ![10_monthly_seasonal_pattern](../../reports/figures/10_monthly_seasonal_pattern.png)
    **Finding:** Monthly volume grows from late April (partial month) through May–July, while mean energy delivered per session remains stable.

---

## 7. Model 1: Station Occupancy Classifier

### 7.1 Model Card

| Field | Specification |
| --- | --- |
| **Model Name / Version** | `random_forest` (`RandomForestClassifier`), trained `2026-12-10T19:21:54.704865+00:00` |
| **Artifact File** | `models/occupancy.joblib` (contains `model`, `model_name`, `threshold=0.55`, `feature_columns`, `priors`) |
| **Intended Use** | Estimate hourly `P(busy)` and `chance_of_being_free = 1 - P(busy)` for station ranking (`GET /recommendations/stations`) and dynamic pricing (`POST /recommendations/price-suggestion`) |
| **Out-of-Scope Use** | Authoritative real-time bay lock/reservation confirmation (handled transactionally by PostgreSQL); claiming calibrated probabilities for Pakistani DC fast chargers without local telemetry |
| **Features (12)** | `hour`, `weekday`, `is_weekend`, `month`, `hour_sin`, `hour_cos`, `weekday_sin`, `weekday_cos`, `occ_same_hour_last_week`, `occ_same_hour_past_4w_mean`, `occ_same_weekday_hour_past_4w_mean`, `station_past_7d_busy_rate` |
| **Target** | Binary `busy` (`1` if >=1 session overlaps that station-hour, else `0`; `32.52%` positive in train, `34.78%` in test) |
| **Hyperparameters** | **Logistic Regression:** `Pipeline([('scaler', StandardScaler()), ('clf', LogisticRegression(class_weight='balanced', max_iter=1000, random_state=42))])`<br>**Decision Tree:** `DecisionTreeClassifier(max_depth=8, min_samples_leaf=50, class_weight='balanced', random_state=42)`<br>**Random Forest (Champion):** `RandomForestClassifier(n_estimators=120, max_depth=12, min_samples_leaf=20, class_weight='balanced', n_jobs=-1, random_state=42)` |
| **Seed** | `RANDOM_SEED = 42` |

### 7.2 Baseline vs. Candidate Models (Held-Out Test: `37,100` Rows)

| Model | Threshold | Val F1 (Busy) | Recall (Busy) | Precision (Busy) | F1 (Busy) | Accuracy | Confusion Matrix (`TN / FP / FN / TP`) | Busy Shown as Free (`FN`) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | --- | ---: |
| **Baseline: Same hour last week** | 0.50 | — | 0.642852 (0.6429) | 0.666238 (0.6662) | 0.654336 (0.6543) | 0.763747 (0.7637) | `20,039 / 4,156 / 4,609 / 8,296` | 4,609 |
| Logistic Regression (`balanced`) | 0.55 | 0.7273 | **0.779310 (0.7793)** | 0.701178 (0.7012) | 0.738183 (0.7382) | 0.807709 (0.8077) | `19,909 / 4,286 / 2,848 / 10,057` | **2,848** |
| Decision Tree (`max_depth=8`) | 0.55 | 0.7257 | 0.755754 (0.7558) | 0.705512 (0.7055) | 0.729769 (0.7298) | 0.805310 (0.8053) | `20,124 / 4,071 / 3,152 / 9,753` | 3,152 |
| **Random Forest (Champion)** | **0.55** | **0.7308** | 0.764045 (0.7640) | **0.727353 (0.7274)** | **0.745248 (0.7452)** | **0.818302 (0.8183)** | `20,499 / 3,696 / 3,045 / 9,860` | 3,045 |

*Note: Exact unrounded floats from `models/metadata.json` are shown alongside 4-decimal values from `reports/report.md`.*

### 7.3 Threshold Choice (`0.55`) and Confusion Matrices

In EV charging discovery, a **False Negative (`FN`)**—predicting a busy charger as free—causes a wasted driver trip and queue frustration, whereas a False Positive (`FP`) merely steers a driver toward another available charger. However, training with `class_weight="balanced"` shifts predicted probabilities upward (because the minority `32.52%` busy class is upweighted). In `02_occupancy.ipynb` Cell 15, thresholds `{0.35, 0.40, 0.45, 0.50, 0.55}` were evaluated strictly on the final `20%` validation slice of `train_df`, selecting the threshold that maximizes `val_f1_busy` subject to `recall_busy >= 0.65`. All three balanced classifiers selected `0.55`: keeping recall well above `0.75` while suppressing excess false positives from balanced weighting.

![11_occupancy_confusion_matrices](../../reports/figures/11_occupancy_confusion_matrices.png)

### 7.4 Error Analysis & Champion Selection Rationale

- **Error Profile (Random Forest on `37,100` test station-hours):** `9,860` true busy hours caught (`TP`), `20,499` true free hours caught (`TN`), `3,045` busy hours missed (`FN`), and `3,696` false busy alarms (`FP`). Compared to the same-hour-last-week baseline (`FN = 4,609`), Random Forest eliminates `1,564` wasted-trip errors (`-33.9%`) and `460` false alarms (`FP` drops from `4,156` to `3,696`).
- **Why Random Forest was chosen over Logistic Regression (highest recall `0.7793`):**
  1. **Protocol compliance (`val_f1_busy`):** Notebook `02_occupancy.ipynb` Cell 26 automatically selects the champion by highest validation F1 (`0.7308` for Random Forest vs. `0.7273` for Logistic Regression), avoiding test-set cherry-picking.
  2. **Precision-Recall balance:** Logistic Regression achieved `197` fewer `FN`s (`2,848` vs. `3,045`), but at the cost of `590` more `FP`s (`4,286` vs. `3,696`), lowering precision (`0.7012` vs. `0.7274`) and F1 (`0.7382` vs. `0.7452`). Moreover, online ranking (`rank_stations`) uses continuous `1 - P(busy)` rather than the hard binary label, benefiting from Random Forest's non-linear feature interactions (hour × weekday × station priors).

---

## 8. Model 2: Session Duration Regressor

### 8.1 Model Card

| Field | Specification |
| --- | --- |
| **Model Name** | `random_forest_regressor` (`RandomForestRegressor`) |
| **Artifact File** | `models/duration.joblib` (contains `model`, `model_name`, `feature_columns`, `slot_round_minutes=15`, `buffer_minutes=15`) |
| **Intended Use** | Predict expected connected session duration (`duration_minutes`) and compute rounded booking slot suggestions (`POST /recommendations/slot-duration`) |
| **Out-of-Scope Use** | Estimating pure battery charge time without parking dwell, or billing/metering calculations |
| **Features (10)** | `kwh_delivered`, `charger_power_kw`, `vehicle_max_kw`, `effective_power_kw`, `physics_duration_minutes`, `hour`, `weekday`, `is_weekend`, `hour_sin`, `hour_cos` |
| **Target** | `duration_minutes` (continuous, positive; predictions clipped at `>= 5.0` min at inference/test) |
| **Hyperparameters** | **Linear Regression:** `Pipeline([('scaler', StandardScaler()), ('reg', LinearRegression())])`<br>**Random Forest Regressor (Champion):** `RandomForestRegressor(n_estimators=120, max_depth=10, min_samples_leaf=15, n_jobs=-1, random_state=42)` |
| **Seed** | `RANDOM_SEED = 42` |

### 8.2 Baseline vs. Models (Held-Out Test: `1,935` Sessions, `118` > 12h)

| Model | MAE (minutes) | RMSE (minutes) | RMSE − MAE (minutes) | R² |
| --- | ---: | ---: | ---: | ---: |
| **Baseline: Physics (`energy / min(charger_kW, vehicle_kW)`)** | 264.585 | 468.741 | 204.157 | -0.3593 |
| Linear Regression | 189.37 | 376.889 | 187.519 | 0.1212 |
| **Random Forest Regressor (Champion)** | **164.5** | **365.633** | 201.133 | **0.1729** |

### 8.3 MAE vs. RMSE Analysis and Why R² Is Low

- **Improvement over Physics:** The physics baseline achieves negative `R²` (`-0.3593`) and `MAE = 264.585 min` because it models only active energy transfer (`kwh / eff_kw * 60`) and ignores idle parking after the battery reaches target SoC. Random Forest cuts MAE by `100.085 min` (`-37.8%`) by learning arrival-hour and weekday parking patterns (e.g., morning workplace arrivals stay plugged in for a full shift).
- **Large `RMSE - MAE` Gap (`201.133 min`) & Low `R²` (`0.1729`):** Because RMSE squares errors, it is heavily penalized by extreme outliers. Across the full 6,000 ACN sessions, `402` exceed 12 hours and `74` exceed 24 hours; in the `1,935`-row test set alone, `118` sessions exceed `720` minutes (12 hours). Whether a driver unplugs immediately or leaves a vehicle parked overnight cannot be inferred from `kwh_delivered` and arrival timestamp alone without driver intent, trip purpose, or vehicle departure schedules.

### 8.4 Slot Suggestion Logic

`suggest_slot_minutes()` in `ml/predict.py` executes:
1. `predicted = round(max(5.0, model.predict(X)[0]), 2)`
2. `raw_with_buffer = predicted + buffer_minutes` (`buffer_minutes = 15`)
3. `suggested_slot = max(15, ceil(raw_with_buffer / 15) * 15)` (rounds up to `15`-minute booking increments).

**Verified Worked Example (`03_duration.ipynb` Cell 6):** Inputs `kwh_requested=24.0`, `charger_power_kw=50.0`, `vehicle_max_kw=11.0`, `dt='2026-12-10T10:00:00+05:00'` -> `predicted_minutes = 498.15`, `buffer_minutes = 15`, `suggested_slot_minutes = 525`.

---

## 9. Model 3: Lahore Demand Hotspot Clustering

### 9.1 Model Card

| Field | Specification |
| --- | --- |
| **Model Name** | `KMeans` (`k = 6`, `n_init = 10`, `random_state = 42`) with `StandardScaler` |
| **Artifact File** | `models/clustering.joblib` (contains `kmeans`, `scaler`, `clusters`) |
| **Intended Use** | Partition intra-city Lahore simulated search coordinates into geographic demand hubs and compute nearest-station distances (`GET /recommendations/hotspots`) |
| **Out-of-Scope Use** | Real capital-allocation / site-lease decisions prior to replacing simulated points with real user telemetry |
| **Features (2)** | Standardized `[latitude, longitude]` (`783` Lahore rows from `pakistan_simulated_searches.csv`) |
| **Seed** | `RANDOM_SEED = 42` |

### 9.2 K-Means vs. DBSCAN Comparison

| Algorithm / Configuration | Clusters | Noise (%) | Silhouette Score | Inertia (SSE) | Notes |
| --- | ---: | ---: | ---: | ---: | --- |
| K-Means (`k=2`) | 2 | 0.0% | 0.5463 | 570.95 | Coarsely splits North/South Lahore |
| K-Means (`k=3`) | 3 | 0.0% | 0.536 | 306.9 | — |
| K-Means (`k=4`) | 4 | 0.0% | 0.5418 | 180.21 | — |
| K-Means (`k=5`) | 5 | 0.0% | 0.5832 | 123.32 | Merges adjacent southern zones |
| **K-Means (`k=6`, Chosen)** | **6** | **0.0%** | **0.6246** | **68.0** | **Peak Silhouette; clear elbow** |
| K-Means (`k=7`) | 7 | 0.0% | 0.5684 | 58.69 | Over-splits existing hubs |
| K-Means (`k=8`) | 8 | 0.0% | 0.5052 | 51.04 | — |
| K-Means (`k=9`) | 9 | 0.0% | 0.4768 | 46.48 | — |
| K-Means (`k=10`) | 10 | 0.0% | 0.476 | 42.68 | — |
| DBSCAN (`eps=0.22, min_samples=10`) | 4 | 1.28% | 0.5335 | N/A | Preserves density cores; flags sparse edges as noise |
| DBSCAN (`eps=0.35, min_samples=12`) | 3 | 0.0% | 0.3823 | N/A | Over-merges central neighborhoods |
| DBSCAN (`eps=0.50, min_samples=15`) | 1 | 0.0% | `null` (N/A) | N/A | Collapses entire metro into 1 cluster |

### 9.3 How `k` Was Chosen & Hotspot Map

In `04_clustering.ipynb` Cell 6, `k` was swept from `2` to `10`. Silhouette peaked sharply at `k = 6` (`0.6246`) while inertia dropped from `570.95` (`k=2`) to `68.0` (`k=6`) with diminishing returns thereafter (`58.69` at `k=7`). K-Means (`k=6`) also outperformed the best DBSCAN run (`0.5335`) while assigning all 783 searches.

![12_clustering_elbow_silhouette](../../reports/figures/12_clustering_elbow_silhouette.png)

![13_pakistan_hotspot_map](../../reports/figures/13_pakistan_hotspot_map.png)

> [!WARNING]
> **Simulated-Data Warning:** All `783` Lahore points (and `1,200` total points across Lahore, Karachi, and Islamabad) in `data/raw/pakistan_simulated_searches.csv` are synthetic Gaussian samples (`is_simulated=True`) generated around 10 neighborhood anchors in `scripts/fixtures/lahore-neighborhoods.json`. They do **not** represent real driver search logs, and `GET /recommendations/hotspots` explicitly includes a warning `"note": "Clusters derived from simulated search demand points (not live user search logs)."`

### 9.4 Lahore Cluster-to-Station Gap Table (`45` Lahore Catalog Stations)

| Cluster ID | City | Top Area Hint | Center Lat | Center Lon | Simulated Searches | Nearest Station (km) |
| ---: | --- | --- | ---: | ---: | ---: | ---: |
| 0 | Lahore | Johar Town | 31.47418 | 74.29563 | 211 | 0.94 |
| 5 | Lahore | DHA Phase 5 | 31.45908 | 74.42025 | 163 | 1.07 |
| 4 | Lahore | Valencia Town | 31.42734 | 74.2585 | 129 | **1.40** |
| 1 | Lahore | Bahria Town | 31.35223 | 74.16804 | 94 | 0.09 |
| 3 | Lahore | Lake City | 31.35585 | 74.25286 | 94 | 0.21 |
| 2 | Lahore | Gulberg III | 31.5137 | 74.34705 | 92 | 0.11 |

---

## 10. Additional Components (v2 Features & Ranking)

### 10.1 Learned vs. Rule-Based Decomposition

| Component | Learned vs. Rule-Based | Exact Mechanism |
| --- | --- | --- |
| Occupancy `P(busy)` | **Learned** (`RandomForestClassifier`) | Trained on 88,828 ACN station-hours |
| Duration `predicted_minutes` | **Learned** (`RandomForestRegressor`) | Trained on 4,065 ACN sessions |
| Hotspot Clusters | **Learned** (`KMeans`, `k=6`) | Trained on 783 simulated Lahore coordinates |
| Anomaly Score / Flag | **Learned** (`IsolationForest`, optional v2) | Trained on 4,065 ACN sessions (`contamination=0.02`) |
| Slot Padding & Rounding | **Rule-Based** | `+ 15 min` buffer, `ceil` to `15 min` grid |
| Dynamic Price Suggestion | **Hybrid** (Learned `P(busy)` + Rule-Based band/cap) | Linear markup bounded by configurable floor and hard cap |
| Station Ranking & Presets | **Hybrid** (Learned `1 - P(busy)` + Rule-Based weighted sum) | Deterministic Haversine, power cap, tariff curve, and preset weights |

### 10.2 Dynamic Price Suggestion

Formula in `suggest_price()` (`ml/predict.py` lines 166–194):
- `demand_factor = P(busy)` from `models/occupancy.joblib`
- `raw_price = base_tariff_pkr + (margin_band_pkr * demand_factor)`
- `suggested_price_pkr = round(min(hard_cap_pkr, max(floor_pkr, raw_price)), 2)`

Configuration variables (env overrides `models/metadata.json` defaults):
- `ML_PRICE_MARGIN_BAND_PKR` (default `25.0`)
- `ML_PRICE_HARD_CAP_PKR` (default `250.0`)
- `ML_PRICE_FLOOR_PKR` (default `25.0`)

Verified examples (`05_extras.ipynb` Cell 2, `station_id='pk_seed_001'`, `base_tariff_pkr=100.0`, `Asia/Karachi`):
- Off-peak (`2026-12-10T03:00:00+05:00`): `demand_factor = 0.0624`, `free_probability = 0.9376`, `suggested_price_pkr = 101.56`
- Peak evening (`2026-12-10T18:00:00+05:00`): `demand_factor = 0.5500`, `free_probability = 0.4500`, `suggested_price_pkr = 113.75`

### 10.3 Station Ranking Formula & Four Presets

`rank_stations()` (`ml/predict.py` lines 230–280) computes normalized components per active station:
- `f_prox = 1.0 / (1.0 + dist_km / 5.0)` (Haversine `dist_km`)
- `f_power = min(power_kw / 120.0, 1.0)` (`0.0` if `power_kw` is `None`)
- `f_afford = 1.0 / (1.0 + price_per_kwh / 100.0)` (`0.0` if `price_per_kwh` is `None`)
- `f_avail = free_prob = 1.0 - P(busy)`
- `recommendation_score = w_prox * f_prox + w_power * f_power + w_afford * f_afford + w_avail * f_avail`

| Preset Key | `proximity` | `power` | `affordability` | `availability` |
| --- | ---: | ---: | ---: | ---: |
| `balanced` (default) | 0.45 | 0.20 | 0.15 | **0.20** |
| `availability_first` | 0.30 | 0.15 | 0.15 | **0.40** |
| `fastest` | 0.25 | **0.45** | 0.10 | 0.20 |
| `cheapest` | 0.25 | 0.10 | **0.45** | 0.20 |

Custom query weights (`w_proximity`, `w_power`, `w_affordability`, `w_availability`) are clamped to `>= 0` and normalized to sum to `1.0` (falling back to `balanced` if sum `<= 0`). Ties break by `(distance_km, str(id))`.

### 10.4 Implemented Weights vs. Original Roadmap Weights

A direct comparison between the earlier Phase 7 baseline script (`data-science/ev_grid_analysis.py`, removed in commit `9058739`) / `ROADMAP.md` and the current `ml/predict.py` implementation shows three concrete differences:

| Dimension | Original Roadmap / Pre-`9058739` Baseline | Implemented (`ml/predict.py`, commit `6b78b47`) |
| --- | --- | --- |
| **Default Weights (`prox / power / afford / avail`)** | `0.60 / 0.25 / 0.15 / 0.00` (no ML availability term) | `0.45 / 0.20 / 0.15 / 0.20` (`balanced` preset) |
| **Affordability Scaling** | `1 / (1 + price / 50)` | `1 / (1 + price / 100.0)` |
| **Top-k Execution Architecture** | `ROADMAP.md` planned FastAPI -> internal C# `.NET` DSA service (`subjects/dsa/`) for top-k heap selection | FastAPI calls `ml/predict.py` directly; Python sorts all candidates (`ranked.sort(...)[:limit]`). `subjects/dsa/` remains standalone. |

### 10.5 Optional Anomaly Detection (`IsolationForest`)

Trained in `05_extras.ipynb` Cell 4 on `acn_sessions_clean.parquet` (`train` split) using `IsolationForest(contamination=0.02, random_state=42)` over `['duration_minutes', 'kwh_delivered', 'implied_power_kw']`:
- **Flagged rate (`predict == -1`):** `2.02%` on ACN train (`4,065` rows) and `2.33%` on ACN held-out test (`1,935` rows).
- **Artifact:** `models/anomaly.joblib` (optional at startup in `load_models()`, required if `POST /recommendations/anomaly-check` is called).
- **Scope:** Post-session offline/admin auditing only; precision/recall against labeled faults is **NOT VERIFIED** because ACN-Data contains no anomaly ground-truth labels.

---

## 11. Deployment and Integration

### 11.1 Startup Model Loading

`backend/app/main.py` defines an async `lifespan(app: FastAPI)` context manager (lines 35–48) that calls `app.state.ml_models = load_models()` before yielding. If `occupancy.joblib`, `duration.joblib`, or `metadata.json` is missing or corrupt, `load_models()` raises `FileNotFoundError` or `RuntimeError` immediately (fail-loud startup, no silent fallback). `clustering.joblib` and `anomaly.joblib` are loaded if present and stored as `None` if absent.

### 11.2 Public Functions in `ml/predict.py`

| Function Signature | Inputs | Outputs | Example Call / Result |
| --- | --- | --- | --- |
| `load_models(models_dir: str \| Path = DEFAULT_MODELS_DIR) -> dict[str, Any]` | Path to models directory | Dict with `models_dir`, `occupancy`, `duration`, `clustering`, `anomaly`, `metadata`; caches in `_MODEL_CACHE` | `models = load_models("models")` |
| `get_loaded_models() -> dict[str, Any]` | None | Returns `_MODEL_CACHE` (calls `load_models()` once if unset) | `models = get_loaded_models()` |
| `predict_occupancy_detail(station_id: str \| int, dt: datetime \| str, models: dict \| None = None, tz_name: str = PAKISTAN_TIMEZONE) -> dict[str, Any]` | Station ID, timestamp, optional models & TZ | `{busy_probability, free_probability, predicted_busy, threshold}` | `predict_occupancy_detail("pk_seed_001", "2026-12-10T18:00:00+05:00")` -> `busy_probability: 0.55` |
| `predict_free_probability(station_id: str \| int, dt: datetime \| str, models: dict \| None = None, tz_name: str = PAKISTAN_TIMEZONE) -> float` | Station ID, timestamp | `1.0 - P(busy)` rounded to 4 decimals in `[0.0, 1.0]` | `predict_free_probability("2-39-78-362", dt)` |
| `predict_duration_minutes(kwh_requested: float, charger_power_kw: float, vehicle_max_kw: float = 11.0, dt: datetime \| str \| None = None, models: dict \| None = None, tz_name: str = PAKISTAN_TIMEZONE) -> float` | Requested kWh, charger kW, vehicle max kW, timestamp (defaults `datetime.now()`) | Predicted duration in minutes (`>= 5.0`, rounded to 2 decimals) | `predict_duration_minutes(24.0, 50.0, 11.0, "2026-12-10T10:00:00+05:00")` -> `498.15` |
| `suggest_slot_minutes(kwh_requested: float, charger_power_kw: float, vehicle_max_kw: float = 11.0, dt: datetime \| str \| None = None, models: dict \| None = None) -> dict[str, Any]` | Same as above | `{predicted_minutes, buffer_minutes, suggested_slot_minutes}` | `suggest_slot_minutes(24.0, 50.0, 11.0, "2026-12-10T10:00:00+05:00")` -> `525` |
| `suggest_price(base_tariff_pkr: float, station_id: str \| int, dt: datetime \| str, models: dict \| None = None) -> dict[str, Any]` | Base tariff (PKR), station ID, timestamp | `{base_tariff_pkr, demand_factor, free_probability, margin_band_pkr, hard_cap_pkr, suggested_price_pkr}` | `suggest_price(100.0, "pk_seed_001", "2026-12-10T18:00:00+05:00")` -> `113.75` |
| `resolve_ranking_weights(preset: str = "balanced", custom_weights: dict[str, float] \| None = None, models: dict \| None = None) -> dict[str, float]` | Preset name or custom dict | Normalized 4-key weight dict summing to ~`1.0` | `resolve_ranking_weights("fastest")` |
| `rank_stations(stations: list[dict], origin_lat: float, origin_lon: float, dt: datetime \| str, preset: str = "balanced", custom_weights: dict \| None = None, models: dict \| None = None) -> list[dict[str, Any]]` | List of station dicts, origin coords, timestamp, preset/custom weights | Sorted list with `distance_km`, `chance_of_being_free`, `recommendation_score`, `weights_used`, `score_components` | `rank_stations(sample_stations, 31.517, 74.349, dt)` -> Gulberg Hub `0.8309` |
| `score_session_anomaly(duration_minutes: float, kwh_delivered: float, implied_power_kw: float, models: dict \| None = None) -> dict[str, Any]` | Session duration, energy, power | `{is_anomaly: bool, anomaly_score: float}` (raises `FileNotFoundError` if `anomaly.joblib` absent) | `score_session_anomaly(180.0, 12.0, 4.0)` |

### 11.3 API Reference (`/recommendations/*`)

All endpoints in `backend/app/routers/recommendations.py` are plain `def` functions (threadpool-dispatched) and **currently require no authentication** (no `Depends(get_current_user)`).

| Method & Path | Parameters / Body | Response Fields | Status Codes | Auth | Example |
| --- | --- | --- | --- | --- | --- |
| `GET /recommendations/presets` | None | `presets`, `default_preset`, `availability_weight_default` | `200` | None | `GET /recommendations/presets` -> `{"default_preset": "balanced", "availability_weight_default": 0.2, ...}` |
| `GET /recommendations/occupancy` | Query: `station_id` (required `str`), `at` (optional ISO `datetime`, default UTC now) | `station_id`, `target_time`, `busy_probability`, `free_probability`, `predicted_busy`, `threshold` | `200`, `422` | None | `GET /recommendations/occupancy?station_id=1` |
| `POST /recommendations/slot-duration` | JSON `SlotDurationRequest`: `kwh_requested` (`0 < x <= 200`), `charger_power_kw` (`0 < x <= 500`), `vehicle_max_kw` (default `11.0`, `0 < x <= 350`), `start_time` (optional ISO `datetime`) | `predicted_minutes`, `buffer_minutes`, `suggested_slot_minutes` | `200`, `422` | None | `{"kwh_requested": 24.0, "charger_power_kw": 50.0, "vehicle_max_kw": 11.0}` |
| `POST /recommendations/price-suggestion` | JSON `PriceSuggestionRequest`: `station_id` (`str \| int`), `base_tariff_pkr` (`>= 0`), `booking_time` (optional ISO `datetime`) | `base_tariff_pkr`, `demand_factor`, `free_probability`, `margin_band_pkr`, `hard_cap_pkr`, `suggested_price_pkr` | `200`, `422` | None | `{"station_id": "1", "base_tariff_pkr": 90.0}` |
| `GET /recommendations/stations` | Query: `lat` (`-90..90`), `lon` (`-180..180`), `preset` (default `"balanced"`), `w_proximity`, `w_power`, `w_affordability`, `w_availability` (`>= 0`), `limit` (`1..50`, default `10`), `at` (optional ISO `datetime`) | `preset`, `target_time`, `total_candidates`, `recommendations[]` (each includes `distance_km`, `chance_of_being_free`, `recommendation_score`, `weights_used`, `score_components`) | `200`, `422` | None | `GET /recommendations/stations?lat=31.517&lon=74.349` |
| `GET /recommendations/hotspots` | None | `note`, `best_k`, `silhouette`, `clusters[]` | `200`, `404` (if `clustering` missing in metadata) | None | `GET /recommendations/hotspots` -> `best_k: 6, silhouette: 0.6246` |
| `POST /recommendations/anomaly-check` | JSON `AnomalyCheckRequest`: `duration_minutes` (`> 0`), `kwh_delivered` (`> 0`), `implied_power_kw` (`> 0`) | `is_anomaly`, `anomaly_score` | `200`, `422` (`500` unhandled if `anomaly.joblib` absent) | None | `{"duration_minutes": 180.0, "kwh_delivered": 12.0, "implied_power_kw": 4.0}` |

### 11.4 Online Serving Sequence Diagram

```mermaid
sequenceDiagram
    actor User as Browser (Next.js UI)
    participant Client as frontend/lib/api/recommendations.ts
    participant API as FastAPI (/recommendations/*)
    participant DB as PostgreSQL / SQLite
    participant ML as ml/predict.py + app.state.ml_models

    User->>Client: Select Smart Ranking / Open Booking / Edit Tariff
    Client->>Client: Start 4000ms AbortController timeout
    Client->>API: HTTP GET/POST NEXT_PUBLIC_API_URL/recommendations/...
    alt /recommendations/stations
        API->>DB: Query active Stations + joined Connectors
        DB-->>API: Candidate list
        API->>ML: rank_stations(candidates, lat, lon, dt, preset)
        ML-->>API: Sorted top-k recommendations
    else /occupancy, /slot-duration, /price-suggestion, /anomaly-check
        API->>ML: predict_* / suggest_* / score_session_anomaly()
        ML-->>API: JSON prediction payload
    end
    API-->>Client: 200 OK JSON (CORS headers via CORSMiddleware)
    Client-->>User: Update ranking order / slot duration / tariff hint
    Note over Client,User: On timeout (>4s) or network/HTTP error, UI falls back silently to local sort, 30/60 min default, or hidden price hint
```

### 11.5 Frontend Integration & Live Verification Status

`frontend/lib/api/recommendations.ts` calls `${NEXT_PUBLIC_API_URL || "http://127.0.0.1:8000"}/recommendations/*` directly with `ML_TIMEOUT_MS = 4000` (`4` seconds) and raises `RecommendationApiError(408, ..., true)` on timeout:
- **`frontend/components/PublicDiscovery.tsx`:** When the user selects a `smart:<preset>` sort option (`balanced`, `fastest`, `cheapest`, `availability_first`), calls `recommendationsApi.stations({ lat, lon, preset, limit: 50 })`. If geolocation is absent, it falls back to `FALLBACK_ORIGIN = { lat: 31.517, lng: 74.349 }` (Gulberg III, Lahore). On error/timeout, `mlOrder` resets to `null` and UI falls back to client-side `discoveryResults()` ordering.
- **`frontend/components/ReservationDialog.tsx`:** On dialog open or vehicle/port/start-time change, computes `kwhRequested = clamp(round(battery_kwh * 0.5), 10, 80)` (default `24`) and calls `recommendationsApi.slotDuration(...)`. On success, sets `suggestedDuration` and updates `duration`; on failure, sets `suggestedDuration(null)` and retains the responsive default (`30` or `60` min).
- **`frontend/components/SuggestedPriceHint.tsx`:** Used in `frontend/components/business/StationForm.tsx`, `frontend/components/PartnerResourceEditor.tsx`, and `frontend/app/business/stations/[id]/page.tsx`. Debounces `200 ms`, calls `recommendationsApi.priceSuggestion(...)` with `fallbackTariff = 95`, and renders an **Accept / Edit** banner—or `null` (hidden) on failure.

**Live Verification Status:** `README.md` (lines 194–195) records historical localhost `200` responses for `slot-duration` (`405 min` case) with zero browser console errors. However, **live end-to-end execution of FastAPI + Next.js in the current environment is NOT VERIFIED** (Python execution was blocked in this documentation-only session, and `backend/venv` lacks ML packages). Check by starting FastAPI and Next.js locally per Section 13.

---

## 12. MLOps and Operations

### 12.1 Current Maturity Assessment

- **What Exists:** Clear offline/online separation (`D8`); shared feature engineering (`ml/features.py`); fail-loud artifact loading in FastAPI `lifespan`; structured run metadata (`models/metadata.json`); configurable price parameters via env vars; unit/ASGI smoke tests (`tests/test_predict.py`, `backend/tests/test_recommendations.py`); 4-second frontend timeouts with graceful fallbacks.
- **What Does Not Exist:** Automated CI/CD workflows (no `.github/` directory); model registry or artifact checksums; pinned ML dependency lockfile; live data/prediction drift monitoring; request latency/error metrics; structured inference logging; automated retraining triggers; auth/rate-limiting on `/recommendations/*`; or a production feature store for real-time station lag features.

### 12.2 Model Artifact Management, Versioning & Rollback

- **Git Sharing:** `models/occupancy.joblib` (~17.9 MB), `models/duration.joblib` (~1.7 MB), `models/anomaly.joblib` (~1.1 MB), `models/clustering.joblib` (~4.8 KB), and `models/metadata.json` are tracked directly in Git. Local scratch backups (`models_backup/` in `.gitignore` and `models.zip` at repo root) also exist in the workspace.
- **Versioning:** `models/metadata.json` records `trained_at_utc` (`2026-12-10T19:21:54.704865+00:00`) and `split_date_local`, though API responses do **not** currently return a `model_version` field.
- **Rollback Procedure:** Restore the previous known-good `models/*.joblib` and `models/metadata.json` via `git checkout <previous-commit> -- models/` and restart the FastAPI process so `lifespan` reloads `app.state.ml_models`.

### 12.3 Recommended CI/CD Pipeline *(Recommendation)*

1. **Pull Request Gate:** Run `pytest tests/test_predict.py backend/tests/test_recommendations.py` alongside existing backend tests; verify `ml/predict.py` contains no `.fit()` calls and loads committed `models/*.joblib` cleanly.
2. **Offline Retraining Workflow (Scheduled / Manual Dispatch):** Run notebooks `01` -> `05` via `papermill` or `jupyter nbconvert --execute`, verify leakage assertions, enforce promotion gates (below), and open a PR updating `models/` + `models/metadata.json`.
3. **Deployment Gate:** Smoke-test `GET /health`, `GET /recommendations/presets`, and `POST /recommendations/slot-duration` after container/Render boot.

### 12.4 Monitoring Plan *(Recommendation)*

| Signal | Metric to Track | Alert Threshold |
| --- | --- | --- |
| **Data Drift** | Distribution of `kwh_requested`, `charger_power_kw`, `base_tariff_pkr`, and `station_id` hit rate against `priors` | `station_id` miss rate `> 95%` (expected until Pakistan priors exist) or PSI `> 0.25` on energy/power requests |
| **Prediction Drift** | Rolling 24h mean of `P(busy)`, `predicted_minutes`, and `%` flagged by `IsolationForest` | `P(busy)` mean shifts `> ±0.10` or anomaly flag rate `> 5%` |
| **Latency** | `p50` / `p95` / `p99` server latency on `GET /recommendations/stations` and `POST /slot-duration` | `p95 > 500 ms` (well below frontend `4000 ms` timeout) |
| **Errors** | HTTP `422` / `5xx` counts and frontend `RecommendationApiError` timeout rate | `5xx > 0.5%` or timeout rate `> 2%` |

### 12.5 Retraining Policy & Promotion Gates *(Recommendation)*

- **Cadence:** Retrain once >= 4–8 weeks of consented real Pakistan session/booking telemetry is collected (replacing ACN-only priors), and quarterly thereafter or when prediction drift triggers.
- **Promotion Gates (Candidate Must Beat Champion on Held-Out Future Split):**
  1. Leakage check (`shift >= 1` and time-sorted expanding prior) passes with zero violations.
  2. Occupancy champion achieves `recall_busy >= 0.65` and `f1_busy` strictly greater than same-hour-last-week baseline and current production champion.
  3. Duration champion achieves `MAE` strictly lower than physics baseline and current champion.
  4. All `tests/test_predict.py` and `backend/tests/test_recommendations.py` checks pass under pinned package versions.

### 12.6 Environment Variables & Compatibility

| Variable | Where Used | Default / Notes |
| --- | --- | --- |
| `ML_PRICE_MARGIN_BAND_PKR` | `ml/predict.py` | `25.0` (overrides `metadata.json`) |
| `ML_PRICE_HARD_CAP_PKR` | `ml/predict.py` | `250.0` |
| `ML_PRICE_FLOOR_PKR` | `ml/predict.py` | `25.0` |
| `NEXT_PUBLIC_API_URL` | `frontend/lib/api/recommendations.ts` | `"http://127.0.0.1:8000"` |
| `DATABASE_URL` | `backend/app/database.py` | Required PostgreSQL/SQLite URL |
| `ALLOWED_ORIGINS` / `CORS_ORIGINS` | `backend/app/config.py` | Always includes `http://localhost:3000`, `http://127.0.0.1:3000`, `https://ev-grid-eta.vercel.app` |

**Joblib Compatibility:** Binary header inspection confirms all four `.joblib` files were pickled with **`scikit-learn == 1.9.0`**, **NumPy 2.x (`numpy._core`)**, and **Python 3.13**. Loading them in Python `<= 3.11` with NumPy `1.x` (`ModuleNotFoundError: No module named 'numpy._core'`) or an older `scikit-learn` (`InconsistentVersionWarning` / `AttributeError` on internal tree state) will fail or misbehave.

### 12.7 Security and Privacy Notes

- **Unauthenticated ML Routes:** None of the seven `/recommendations/*` endpoints verify a Supabase JWT or enforce rate limits. `GET /recommendations/stations` triggers a full active-station DB query with `joinedload(Station.connectors)` on every call.
- **CORS vs. Docs Drift:** `docs/hosting.md` states `NEXT_PUBLIC_API_URL` is only used by `useLiveStations.ts`, omitting `recommendations.ts`. Production deployments must keep the frontend origin in `ALLOWED_ORIGINS` and serve `app` (with `CORSMiddleware`), not `fastapi_app`.
- **Privacy:** `acn_caltech_sessions.json` has `userID: null` and `userInputs: null`; `pakistan_sessions.csv` and `pakistan_simulated_searches.csv` are synthetic/simulated with no PII.

### 12.8 Operations Runbook

| Failure | Symptom | Root Cause | Fix |
| --- | --- | --- | --- |
| **Backend fails to start (`FileNotFoundError`)** | `FileNotFoundError: Required ML artifacts missing` during `lifespan` | `models/occupancy.joblib`, `duration.joblib`, or `metadata.json` missing or CWD wrong | Verify repo root `models/` contains all 5 files (`git status` / `git checkout -- models/`); start uvicorn from `backend/` (`main.py` resolves `REPO_ROOT`) |
| **Backend fails to start (`ModuleNotFoundError: joblib`)** | `No module named 'joblib'` or `'sklearn'` on import | `backend/venv` currently lacks ML packages from `backend/requirements.txt` | Activate `backend/venv` and run `pip install -r backend/requirements.txt` with Python 3.13 |
| **Version mismatch on `joblib.load`** | `No module named 'numpy._core'` or `InconsistentVersionWarning` / `ValueError: node array from the pickle has an incompatible dtype` | Runtime NumPy `< 2.0` or `scikit-learn != 1.9.0` | Install Python 3.13 + `numpy>=2.0` + `scikit-learn==1.9.0`, or re-run notebooks `01`–`05` cleanly in the target runtime to re-serialize artifacts |
| **Frontend ML features silently missing** | Smart ranking returns normal nearest order; slot duration stays `30/60 min`; `SuggestedPriceHint` renders nothing | FastAPI unreachable, CORS origin blocked, or `NEXT_PUBLIC_API_URL` wrong; 4s timeout triggers fallback | Check browser DevTools Network tab for `/recommendations/*`, verify `NEXT_PUBLIC_API_URL`, and verify `uvicorn app.main:app` (not `fastapi_app`) |

---

## 13. Reproducibility

### 13.1 Clean-Machine Setup

1. Install **Python 3.13** (matching `.joblib` artifacts) and Node.js 18+.
2. Clone the repository at commit `6b78b47`.
3. Create and populate the Python environment:
   ```powershell
   cd backend
   python -m venv venv
   .\venv\Scripts\activate
   pip install -r requirements.txt
   ```
   *(Recommended: pin `scikit-learn==1.9.0` and `numpy>=2.0` if loading existing `.joblib` artifacts without retraining.)*
4. *(Optional raw data refresh)* From repo root: `python ml/download_data.py --skip-acn` (or omit `--skip-acn` to re-query Caltech ACN API).

### 13.2 Notebook Execution Order & Expected Outputs

Run top-to-bottom from a clean kernel in `notebooks/` (from repo root or `notebooks/`):

| Order | Notebook | Expected Key Outputs | Expected Success Metrics |
| --- | --- | --- | --- |
| 1 | `01_clean_eda.ipynb` | `data/interim/*`, `data/processed/*` (except occupancy matrix), `reports/figures/01..10.png` | `6,000` clean ACN (`4,065` train / `1,935` test), `179` PK stations, `1,974` PK sessions |
| 2 | `02_occupancy.ipynb` | `data/processed/acn_occupancy_matrix.parquet`, `models/occupancy.joblib`, `reports/figures/11_occupancy_confusion_matrices.png` | `125,928` grid rows (`88,828` train / `37,100` test); RF `val_f1_busy = 0.7308`, test `f1_busy = 0.7452`, `recall_busy = 0.7640`, `FN = 3,045` |
| 3 | `03_duration.ipynb` | `models/duration.joblib` | RF `mae_minutes = 164.50`, `rmse_minutes = 365.63`, `r2 = 0.1729`; worked slot example `498.15` -> `525 min` |
| 4 | `04_clustering.ipynb` | `models/clustering.joblib`, `reports/figures/12_*.png`, `13_*.png` | `783` Lahore searches; K-Means `k = 6`, `silhouette = 0.6246` |
| 5 | `05_extras.ipynb` | `models/anomaly.joblib`, finalized `models/metadata.json` | Pricing `101.56` (off-peak) vs `113.75` (peak); `IsolationForest` `2.02%` train / `2.33%` test |

---

## 14. Testing and Validation

### 14.1 ML-Touching Tests

| Test File | What It Checks | Execution Result in Current Session |
| --- | --- | --- |
| `tests/test_predict.py` | Asserts `.fit(` and `train_test_split` absent from `ml/predict.py`; `load_models(tmp_path)` raises `FileNotFoundError`; loads `models/` and smoke-tests `predict_free_probability` (seen ACN ID & unseen `pk_seed_001`), `predict_duration_minutes`, `suggest_slot_minutes`, `suggest_price`, and `rank_stations` (`availability == 0.20`) | **NOT VERIFIED** live in this session (`Access is denied` on WindowsApps Python 3.13 alias inside sandbox; `tests/__pycache__/test_predict.cpython-313-pytest-9.2.0.pyc` shows prior Python 3.13 / pytest 9.2.0 compilation; run `pytest tests/test_predict.py`) |
| `backend/tests/test_recommendations.py` | Creates isolated SQLite DB with 2 Lahore stations + connectors; enters FastAPI `lifespan` verifying `app.state.ml_models`; issues ASGI requests to all 7 `/recommendations/*` endpoints checking `200` status, `0.20` availability weight, `[0,1]` probabilities, positive slot minutes, price `<= hard_cap`, descending score order, `best_k == 6`, and `is_anomaly` key | **NOT VERIFIED** live in this session (same sandbox Python restriction, plus `backend/venv` lacks `joblib`, `numpy`, `pandas`, `scikit-learn`; run `pytest backend/tests/test_recommendations.py` after installing ML deps into `backend/venv`) |

### 14.2 Offline Validation Strategy & Unvalidated Areas

- **Offline Strategy:** Strict chronological holdout (`2018-07-04`, 4 weeks), 80/20 train-tail validation slice for threshold/model selection without test peeking, `shift >= 1` leakage assertion, and mandatory baseline comparisons.
- **What Is NOT Validated:**
  1. **Pakistan Accuracy:** Zero real Pakistani charging sessions exist; occupancy/duration accuracy on Pakistani DC/AC stations is unmeasured.
  2. **Anomaly Precision/Recall:** `IsolationForest` has no labeled anomaly ground truth.
  3. **Frontend E2E ML Flows:** `scripts/` has no automated Playwright/Node test covering `/recommendations/*` UI flows.
  4. **Load & Concurrency:** No latency or memory benchmark exists for `GET /recommendations/stations` under concurrent traffic.
  5. **Time-Sorted Cold-Start:** Cell 8 leakage test did not test cross-station leakage in `global_expanding_prior`.

### 14.3 Traceability Table

| Requirement | Component | Verification Evidence |
| --- | --- | --- |
| Separate US real vs. Pakistan synthetic/simulated data | `ml/download_data.py`, `notebooks/01_clean_eda.ipynb` | `data/interim/cleaning_summary.json`, `models/metadata.json` (`data_provenance`) |
| Time-based split without shuffling | `notebooks/01_clean_eda.ipynb`, `02_occupancy.ipynb` | `split_date_local = "2018-07-04 00:00:00-07:00"`, `split_policy = "time_based_no_shuffle"` |
| Past-only lag/rolling features | `ml/features.py` (`compute_past_only_occupancy_features`) | `02_occupancy.ipynb` Cell 8 assertion (partially flawed for cold-start fill — see Section 5.5) |
| Occupancy beats baseline & reduces `FN` | `notebooks/02_occupancy.ipynb`, `models/occupancy.joblib` | `metadata.json`: RF `F1 = 0.7452` vs baseline `0.6543`; `FN = 3,045` vs `4,609` |
| Duration beats physics & suggests 15-min slots | `notebooks/03_duration.ipynb`, `ml/predict.py` | `metadata.json`: RF `MAE = 164.5` vs `264.585`; `tests/test_predict.py` |
| Lahore demand clustering with simulated warning | `notebooks/04_clustering.ipynb`, `recommendations.py` | `metadata.json` (`searches_are_simulated: true`), `GET /recommendations/hotspots` |
| Configurable dynamic pricing & presets | `ml/predict.py`, `backend/app/routers/recommendations.py` | `05_extras.ipynb`, `backend/tests/test_recommendations.py` |
| Offline-only training, threadpool serving | `ml/predict.py`, `backend/app/main.py` | `tests/test_predict.py` (`test_predict_module_contains_no_training`), `def` route handlers |

---

## 15. Risks and Limitations

| Risk | Impact | Likelihood | Mitigation | Status |
| --- | --- | --- | --- | --- |
| **US Caltech data used for Pakistan** | High — workplace Level-2 AC patterns differ from Pakistani DC fast-charging hubs | High | Fall back to global priors for unseen IDs; label as baseline estimates; retrain once local telemetry accrues | Open |
| **Short 14-week ACN window** | Medium — winter/monsoon demand shifts unobserved | High | Collect multi-season local logs and schedule quarterly retraining | Open |
| **Synthetic PK sessions (`0` Lahore) & simulated searches** | High — cannot validate real PK occupancy or site selection | High | Excluded PK sessions from evaluation; added explicit simulated warnings in API/reports | Mitigated in docs |
| **Low Duration R² (`0.1729`) & >12h tail** | Medium — wide prediction variance (`RMSE = 365.63 min`) | High | Add `+15 min` buffer, 15-min rounding, and user-adjustable duration stepper in UI | Partially mitigated |
| **Class imbalance (`33.19%` busy)** | Medium — naive classifiers over-predict free bays (`FN`) | Medium | `class_weight="balanced"` + validation-tuned `0.55` threshold | Mitigated |
| **Cold-start priors & offline `global_expanding_prior` leakage** | Medium — early `train_df` rows leak across stations; online PK stations get identical global priors | High | Sort by `["hour_ts", "station_id"]` (or group-exclude) in `ml/features.py`; ingest live DB booking/session counts | Open (code bug) |
| **Roadmap vs. code weight/architecture mismatch** | Low — `0.60/0.25/0.15` + C# top-k vs. `0.45/0.20/0.15/0.20` Python-only | Confirmed | Documented divergence transparently in Section 10.4 and `docs/` | Documented |
| **Unauthenticated `/recommendations/*` + unpinned `requirements.txt`** | Medium/High — DoS/scraping risk; `backend/venv` missing ML libs breaks startup | High | Add rate limiting/auth where appropriate; pin `scikit-learn==1.9.0`, `numpy>=2.0`, and populate `backend/venv` | Open |

---

## 16. Future Work

1. **Short Term (Before Submission / Pilot):**
   - Install and pin `scikit-learn==1.9.0`, `numpy>=2.0`, `joblib`, `pandas`, `pyarrow` inside `backend/requirements.txt` and `backend/venv` so `uvicorn app.main:app` and `pytest` run cleanly out of the box.
   - Fix the cross-station `global_expanding_prior` sort order in `ml/features.py` (sort by `hour_ts` before expanding) and update `docs/hosting.md` to document `recommendations.ts`.
   - Add rate limiting (and authentication on `POST /recommendations/anomaly-check` and `POST /recommendations/price-suggestion`) plus `model_version` in API responses.
2. **Medium Term (Pilot Data Collection):**
   - Log consented live driver searches, booking completions, and charger `status_logs` in PostgreSQL to replace simulated clustering points and ACN-based station priors.
   - Pass user-selected discovery filters (`city`, `connector`, `maxPrice`) into `/recommendations/stations` and remove the hardcoded Lahore `FALLBACK_ORIGIN` when a driver selects another city.
3. **Long Term (Production Scale):**
   - Collect driver planned-departure inputs in `ReservationDialog.tsx` to lift duration `R²` above `0.1729`.
   - Automate offline retraining, drift alerting, and promotion gates in GitHub Actions; optionally connect the C# `subjects/dsa/` top-k engine if station counts scale significantly.

---

## 17. Conclusion

VoltRelay delivers a disciplined, reproducible, and honestly evaluated Machine Learning subsystem that bridges offline data science notebooks (`01`–`05`) with a fault-tolerant FastAPI and Next.js serving stack. On held-out real Caltech ACN-Data, the champion Random Forest occupancy classifier cuts wasted-trip false negatives by `33.9%` over the weekly heuristic baseline (`F1 = 0.7452`), while Random Forest duration regression reduces slot error by `100.085` minutes over naive physics (`MAE = 164.5` min) despite an unavoidable long-stay parking tail (`R² = 0.1729`). By strictly isolating synthetic Pakistan fixtures from evaluation, bounding dynamic pricing with configurable guardrails, and failing gracefully in the UI within 4 seconds, the system establishes a clean engineering foundation ready for live Pakistani telemetry once platform adoption begins.

---

## Appendix A: Glossary

| Term | Definition & Project Example |
| --- | --- |
| **ACN-Data** | Caltech Adaptive Charging Network public EV session dataset (`data/raw/acn_caltech_sessions.json`, 6,000 real sessions). |
| **Time-Based Split** | Partitioning chronological data by a cutoff date (`2018-07-04 00:00:00-07:00`) rather than random shuffling, preventing future-to-past leakage. |
| **Data Leakage** | Information from future timestamps or the test set entering training features; prevented via `shift(1)` / `shift(168)` in `ml/features.py` (except the noted `global_expanding_prior` sort bug). |
| **Cold Start** | Making predictions for a station with little or no historical telemetry, such as `pk_seed_001` falling back to Caltech global `(weekday, hour)` priors. |
| **Confusion Matrix (`TN/FP/FN/TP`)** | `2×2` error breakdown; e.g., Random Forest test `FN = 3,045` (busy charger predicted free). |
| **F1 Score** | Harmonic mean of precision and recall on the busy class (`0.7452` for champion Random Forest). |
| **Classification Threshold** | Probability cutoff (`0.55`, tuned on train-tail validation) converting `P(busy)` to `predicted_busy`. |
| **MAE / RMSE** | Mean Absolute Error (`164.5` min) vs. Root Mean Squared Error (`365.633` min); `RMSE - MAE = 201.133` highlights sensitivity to `118` sessions >12h. |
| **Coefficient of Determination (`R²`)** | Proportion of variance explained (`0.1729` for RF duration vs. `-0.3593` physics baseline). |
| **Silhouette Score** | Cluster cohesion vs. separation metric in `[-1, 1]`; peaked at `0.6246` for K-Means `k = 6`. |
| **DBSCAN** | Density-based clustering tested against K-Means (`eps=0.22, min_samples=10` yielded 4 clusters, `1.28%` noise). |
| **IsolationForest** | Unsupervised tree ensemble flagging rare feature combinations (`2.02%` train / `2.33%` test anomalies in `models/anomaly.joblib`). |
| **Lifespan Hook** | FastAPI startup/shutdown manager (`backend/app/main.py`) loading `.joblib` files once into `app.state.ml_models`. |
| **Joblib** | Python serialization library used to persist scikit-learn estimators (`models/*.joblib`). |

---

## Appendix B: Architecture Decision Records (ADRs)

### ADR-1: Offline Training and Online Serving (`D8`)
- **Context:** Training scikit-learn ensembles and scanning Parquet tables inside FastAPI startup or HTTP handlers would spike latency, block requests, and create non-deterministic deployments.
- **Decision:** Train strictly in `notebooks/01`–`05`, export `models/*.joblib` + `metadata.json`, and restrict `ml/predict.py` to stateless inference (enforced by `tests/test_predict.py`).
- **Consequences:** Fast predictable startup and threadpool inference; requires re-running notebooks and updating Git artifacts to refresh models.

### ADR-2: Fixed Time-Based Split (No Shuffling)
- **Context:** Random `train_test_split` would place adjacent hours of the same charging session into both train and test, artificially inflating metrics.
- **Decision:** Split strictly at `2018-07-04 00:00:00-07:00`, holding out the last 4 weeks (`1,935` sessions / `37,100` station-hours).
- **Consequences:** Honest temporal generalization metrics; slightly higher test busy rate (`34.78%` vs. `32.52%` train).

### ADR-3: Baseline-First Benchmarking
- **Context:** Complex ML models are unjustified unless they beat simple domain heuristics.
- **Decision:** Evaluate same-hour-last-week occupancy (`F1 = 0.6543`) and physics charging duration (`MAE = 264.585` min) before fitting ML models.
- **Consequences:** Clear quantitative proof of ML lift (`+0.0909` F1, `-100.085` min MAE).

### ADR-4: Random Forest as Occupancy Champion
- **Context:** Logistic Regression achieved slightly higher test recall (`0.7793` vs. `0.7640`), while Random Forest achieved higher validation F1 (`0.7308` vs. `0.7273`) and test precision (`0.7274` vs. `0.7012`).
- **Decision:** Select the champion strictly by validation `val_f1_busy` (`random_forest`).
- **Consequences:** Avoids post-hoc test-set selection bias and cuts false busy alarms by `590` hours, at the cost of `197` additional `FN`s vs. Logistic Regression.

### ADR-5: Classification Threshold `0.55`
- **Context:** `class_weight="balanced"` inflates `P(busy)` outputs, causing default `0.50` to over-predict busy states.
- **Decision:** Tune threshold over `{0.35..0.55}` on the final 20% training validation slice maximizing F1 subject to `recall_busy >= 0.65`, selecting `0.55`.
- **Consequences:** Maintains `76.40%` busy recall while preserving `72.74%` precision.

### ADR-6: Keeping Synthetic Pakistan Data Out of Evaluation
- **Context:** `pakistan_sessions.csv` (`seed=42`) and `pakistan_simulated_searches.csv` are deterministic simulations, not field telemetry.
- **Decision:** Isolate Pakistan tables from ACN evaluation (`02`–`03`) and label simulated clusters explicitly in `metadata.json`, `report.md`, and `GET /recommendations/hotspots`.
- **Consequences:** Preserves academic integrity; exposes the cross-region transfer gap transparently.

### ADR-7: Direct FastAPI Calls from Frontend (`4s` Timeout)
- **Context:** Next.js `/api/*` routes proxy database CRUD via Supabase cookies, whereas ML inference runs inside Python FastAPI.
- **Decision:** `frontend/lib/api/recommendations.ts` calls `NEXT_PUBLIC_API_URL/recommendations/*` directly with `ML_TIMEOUT_MS = 4000` and silent UI fallbacks.
- **Consequences:** Simpler architecture with resilient UX when ML API is offline; requires `ALLOWED_ORIGINS` CORS configuration on FastAPI and leaves ML endpoints unauthenticated.

---

## Appendix C: 25 Viva Questions and Answers

1. **[TRAP] Why is accuracy (`81.83%`) not enough for the occupancy classifier?**
   Because `66.81%` of station-hours are free (`33.19%` busy); a dummy "always free" model gets `66.8%` accuracy with `0%` busy recall. Furthermore, `FN` (busy shown as free) wastes driver trips, so busy recall (`0.7640`), precision (`0.7274`), and F1 (`0.7452`) are primary.
2. **[TRAP] Why did you NOT shuffle the dataset before splitting?**
   Shuffling time-series sessions leaks adjacent hours of the exact same session and same-day traffic across train and test. Our fixed `2018-07-04` chronological split forces the model to predict unseen future weeks.
3. **[TRAP] Why not train the models inside FastAPI at startup so they stay fresh?**
   Online training blocks server boot, consumes CPU/RAM, risks non-reproducible weights if data changes, and fails if raw data is absent. Decision D8 separates offline notebook training from stateless `ml/predict.py` serving.
4. **[TRAP] Is the occupancy model validated and accurate for Pakistani EV stations today?**
   No. It is validated only on US Caltech Level-2 workplace data. Unseen Pakistani station IDs fall back to Caltech global `(weekday, hour)` priors, so local accuracy is unverified until real Pakistani session telemetry is collected.
5. **[TRAP] Are all datasets in `data/raw/` real?**
   No. Only Caltech ACN-Data (`6,000` sessions) and `169` SQL seed stations are real. `10` Lahore fixture stations, all `2,000` Pakistan sessions, and all `1,200` search points are synthetic or simulated.
6. **How many rows are in the occupancy grid and how is `busy` defined?**
   `125,928` rows (`53` stations × `2,376` hours); `busy = 1` if any session overlaps `[floor_hour(connection), floor_hour(disconnect)]`.
7. **How do you verify no future leakage in lag features?**
   Every lag/rolling feature uses `shift(1)` or `shift(168)`, verified via source inspection and label-flip testing in `02_occupancy.ipynb` Cell 8 (though we also identified a cross-station sort order bug in the cold-start `expanding()` fill).
8. **Why was Random Forest chosen over Logistic Regression despite LR's higher recall (`0.7793` vs. `0.7640`)?**
   Model selection used validation `val_f1_busy` (`0.7308` RF vs. `0.7273` LR) to avoid test peeking; RF also gained higher test precision (`0.7274` vs. `0.7012`) and `590` fewer false alarms.
9. **Why is the classification threshold `0.55` instead of `0.50`?**
   `class_weight="balanced"` shifts predicted probabilities upward; `0.55` maximized validation F1 while keeping busy recall `>= 0.65`.
10. **What are the 12 features of the occupancy model?**
    `hour`, `weekday`, `is_weekend`, `month`, `hour_sin`, `hour_cos`, `weekday_sin`, `weekday_cos`, `occ_same_hour_last_week`, `occ_same_hour_past_4w_mean`, `occ_same_weekday_hour_past_4w_mean`, `station_past_7d_busy_rate`.
11. **Why use `sin`/`cos` encodings for `hour` and `weekday`?**
    Cyclical encoding preserves wrap-around continuity (e.g., hour `23` is adjacent to hour `0`), helping linear models and smooth boundary splits.
12. **What is the duration physics baseline and why did it get negative `R²` (`-0.3593`)?**
    `energy / min(charger_kw, vehicle_kw) * 60` measures only active charging time and ignores multi-hour post-charge parking, performing worse than predicting the test mean.
13. **Why is duration `RMSE` (`365.633` min) more than double `MAE` (`164.5` min)?**
    Because `118` test sessions stay plugged in over 12 hours (`402` >12h, `74` >24h overall), and squared errors amplify those outliers.
14. **How does `suggest_slot_minutes()` convert predicted duration into a booking slot?**
    Clips prediction to `>= 5.0` min, adds a `15`-minute buffer, and rounds up to `15`-minute increments (`498.15` -> `525` min).
15. **Why did you choose `k = 6` for K-Means clustering?**
    Across `k = 2..10`, `k = 6` achieved the peak Silhouette score (`0.6246`) and formed a clear inertia elbow (`68.0`).
16. **How did K-Means compare to DBSCAN on Lahore searches?**
    K-Means (`k = 6`) achieved `0.6246` Silhouette with `0%` noise, outperforming the best DBSCAN run (`eps=0.22, min_samples=10`, `4` clusters, `1.28%` noise, `0.5335` Silhouette).
17. **Which simulated Lahore zones had the largest nearest-station distance gaps?**
    Valencia Town (`129` searches, `1.40 km`) and DHA Phase 5 (`163` searches, `1.07 km`).
18. **How does dynamic price suggestion work?**
    `min(hard_cap, max(floor, base_tariff + margin_band * P(busy)))` with defaults `margin_band=25.0`, `hard_cap=250.0`, `floor=25.0` PKR (overridable via `ML_PRICE_*` env vars).
19. **What are the four ranking presets and default `balanced` weights?**
    `balanced` (`0.45` proximity, `0.20` power, `0.15` affordability, `0.20` availability), `availability_first` (`0.40` avail), `fastest` (`0.45` power), `cheapest` (`0.45` afford).
20. **How did ranking weights change from the earlier roadmap script?**
    The pre-`9058739` script used `0.60 / 0.25 / 0.15` without ML availability and scaled affordability by `price / 50` instead of `price / 100`.
21. **What does the optional `IsolationForest` model do?**
    Flags unusual completed sessions (`duration_minutes`, `kwh_delivered`, `implied_power_kw`) at `contamination=0.02` (`2.02%` train, `2.33%` test) via `POST /recommendations/anomaly-check`.
22. **Why are `/recommendations/*` endpoints written as `def` instead of `async def`?**
    FastAPI dispatches plain `def` routes to a worker threadpool, preventing CPU-bound scikit-learn inference from blocking the async event loop.
23. **What happens in the Next.js UI if the FastAPI ML service is down?**
    `frontend/lib/api/recommendations.ts` aborts after `4,000 ms`; discovery falls back to client-side sorting, booking keeps `30/60 min`, and price hints hide cleanly.
24. **Why did `pakistan_sessions.csv` drop 26 rows during cleaning and have 0 Lahore sessions?**
    `ml/download_data.py` sliced `[:30]` alphabetically (selecting only Islamabad and Karachi), and `26` generated `disconnect_time` values landed on integer seconds without microseconds, causing pandas `to_datetime` to coerce them to `NaT`.
25. **What is the main operational risk found in `backend/requirements.txt` and `backend/venv`?**
    ML libraries are unpinned in `requirements.txt` and absent from `backend/venv`, while `.joblib` artifacts require `scikit-learn 1.9.0`, `numpy 2.x`, and Python `3.13`.

---

## Appendix D: 2-Minute Presentation Speaking Script

> "Good afternoon. I'm presenting the Data Science and Machine Learning architecture for **VoltRelay**, our EV charging platform.
>
> Our goal was to answer three real driver and operator questions—will a charger be free, how long should a slot be reserved, and how should tariffs respond to demand—while remaining strictly honest about data limitations. Since VoltRelay does not yet have historical Pakistani session logs, we kept real and synthetic data strictly separated: all supervised models are trained and evaluated solely on **6,000 real sessions** from Caltech ACN-Data across 53 chargers, expanded into a **125,928-row** hourly occupancy grid.
>
> To prevent future leakage, we used a fixed chronological split on **July 4, 2018** with zero shuffling and strictly past-only lag features. For hourly occupancy, our **Random Forest** classifier at threshold **0.55** beat the same-hour-last-week baseline, raising busy F1 from **0.6543** to **0.7452** and cutting wasted-trip false negatives by **33.9%**—from 4,609 down to 3,045.
>
> For slot duration, Random Forest cut mean absolute error by **100 minutes** compared to a naive physics formula—from 264.6 down to **164.5 minutes**—though **R²** stays modest at **0.1729** because 118 test drivers parked over 12 hours after charging finished. We mitigate this with a 15-minute buffer rounded to 15-minute booking slots.
>
> For Lahore expansion analysis, **K-Means with k=6** achieved a **0.6246 Silhouette score** on 783 clearly flagged simulated searches, highlighting Valencia Town and DHA Phase 5 as potential coverage gaps.
>
> Finally, all training happens offline in five notebooks. FastAPI loads the serialized `.joblib` models once at startup via `ml/predict.py`, powering seven `/recommendations/*` endpoints with a 4-second frontend timeout and clean UI fallbacks. Thank you."
