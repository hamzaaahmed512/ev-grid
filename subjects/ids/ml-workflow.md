# EV Charging ML — Project Workflow (M9 → M10 → v2)

> **Decision D8 — Offline train, online serve.** Training happens only in offline teaching notebooks (`notebooks/01_clean_eda.ipynb` through `05_extras.ipynb`); trained artifacts are saved to `models/*.joblib` + `models/metadata.json` at the repo root. FastAPI only calls `ml/predict.py`. **Training never runs inside the API.**

## Repository Alignment
- **Offline data:** `data/raw/` (read-only), `data/interim/` (cleaned snapshots), `data/processed/` (split-tagged feature tables & occupancy grid)
- **Notebook run order (top-to-bottom from a clean kernel):**
  1. `notebooks/01_clean_eda.ipynb` — Clean ACN + Pakistan data separately, set split date (`2018-07-04`), save 10 EDA charts to `reports/figures/`
  2. `notebooks/02_occupancy.ipynb` — Build station × hour grid, verify past-only lags (`shift >= 1`), train LR/DT/RF, save `models/occupancy.joblib`
  3. `notebooks/03_duration.ipynb` — Physics baseline vs. Linear/RF duration regression, slot suggestion worked example, save `models/duration.joblib`
  4. `notebooks/04_clustering.ipynb` — Lahore simulated-search K-Means (`k=6`) & DBSCAN comparison, save `models/clustering.joblib`
  5. `notebooks/05_extras.ipynb` — v2 dynamic price suggestion, preset ranking weights, and `IsolationForest` anomaly detection (`models/anomaly.joblib`)
- **Shared ML package:** `ml/features.py` (shared feature engineering), `ml/download_data.py` (raw data ingestion), `ml/predict.py` (online inference only), `ml/README.md`
- **Trained artifacts:** `models/occupancy.joblib`, `models/duration.joblib`, `models/clustering.joblib`, `models/anomaly.joblib`, `models/metadata.json`
- **FastAPI serving:** `backend/app/main.py` (lifespan startup model loading) and `backend/app/routers/recommendations.py`
- **Reports & figures:** `reports/figures/` and `reports/report.md`
- **Tests:** `tests/test_predict.py` and `backend/tests/test_recommendations.py`

## Hard Rules
1. **Time-based split (no shuffling):** Oldest dates for training, fixed split date (`2018-07-04 00:00:00-07:00`), newest 4 weeks held out for testing. Past-only rolling/lag features.
2. **Baselines first:** Compare occupancy against same-hour-last-week baseline and duration against physics baseline (`energy / min(charger_kw, vehicle_kw)`). Report honest metrics even if a model underperforms a baseline.
3. **Dataset separation & provenance:** Caltech ACN-Data (US, real) and Pakistan data (partly synthetic) remain in separate tables. Occupancy evaluation runs strictly on the held-out real ACN period. Clustering search demand is explicitly documented as simulated.
4. **Online serving contract:** `ml/predict.py` contains zero `fit()`, zero downloads, and zero training loops. Models load once at startup lifespan and inference runs in plain `def` endpoints (FastAPI threadpool) so the async event loop is never blocked.
5. **v2 features:** Configurable price suggestion (`tariff + margin_band * demand_factor` with hard cap), preset personalization weights (`0.20` default availability weight), and optional `IsolationForest` anomaly detection.
