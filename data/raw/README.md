# Raw Data Provenance (`data/raw/` — Read-Only)

Files in this directory are raw inputs and must **not** be edited in place.

## 1. Caltech ACN-Data (US, Real Data)
- **File:** `acn_caltech_sessions.json`
- **Source:** Caltech Adaptive Charging Network API (`https://ev.caltech.edu/api/v1/sessions/caltech`)
- **Provenance:** Real EV charging session records from the Caltech site (California, US).
- **Usage boundary:** Used for M9 EDA, occupancy matrix construction, M10 occupancy classification (evaluated strictly on held-out real ACN dates), and M10 duration regression. Never mixed into the Pakistan tables.

## 2. Pakistan Station Catalog & Synthetic Activity (Partly Synthetic)
- **File:** `pakistan_stations.csv`
  - **Real records (`is_synthetic=False`):** 169 Pakistan EV charging station records extracted from `db/seeds/007Seedstations.sql` and `db/seeds/008SeedConnectors.sql`.
  - **Synthetic testing listings (`is_synthetic=True`):** 10 fictional Lahore demo locations extracted from `scripts/fixtures/lahore-locations.json`.
- **File:** `pakistan_sessions.csv`
  - **Synthetic (`is_synthetic=True`):** Deterministic seeded simulation (seed=42) across urban Pakistan stations because no real historical Pakistan session log exists in the repository. Excluded from occupancy model evaluation.
- **File:** `pakistan_simulated_searches.csv`
  - **Simulated (`is_simulated=True`):** Seeded simulated driver search points anchored to `scripts/fixtures/lahore-neighborhoods.json` and major Islamabad/Karachi hubs for M10.5 clustering hotspot mapping. Clearly documented as simulated demand (not real user search logs).
