# EV Grid (VoltRelay) — Machine Learning & Data Science Report (M9 → M10 → v2)

> **How to reproduce:** Restart the kernel and run the notebooks in order (`notebooks/01_clean_eda.ipynb` → `02_occupancy.ipynb` → `03_duration.ipynb` → `04_clustering.ipynb` → `05_extras.ipynb`), or see [ml/README.md](../ml/README.md).

## 1. Data Provenance & Separation Policy

| Dataset | Location | Provenance | Usage Scope |
| --- | --- | --- | --- |
| **Caltech ACN-Data** | `data/raw/acn_caltech_sessions.json` | **Real US charging sessions** downloaded from `https://ev.caltech.edu/api/v1/sessions/caltech` (6,000 sessions across 53 stations, `2018-04-25` to `2018-08-01` local time) | M9 EDA, occupancy grid, M10 occupancy classification, M10 duration regression, v2 anomaly check |
| **Pakistan Station Catalog** | `data/raw/pakistan_stations.csv` | **Partly synthetic:** 169 real station records from `db/seeds/007Seedstations.sql` & `008SeedConnectors.sql` (`is_synthetic=False`) + 10 fictional Lahore demo listings from `scripts/fixtures/lahore-locations.json` (`is_synthetic=True`) | Spatial catalog, station ranking endpoints, hotspot gap comparison |
| **Pakistan Sessions** | `data/raw/pakistan_sessions.csv` | **Synthetic (`is_synthetic=True`):** 2,000 raw / 1,974 cleaned deterministic simulated sessions across urban stations (seed=42) | Offline schema parity only — **excluded from occupancy evaluation** |
| **Simulated Driver Searches** | `data/raw/pakistan_simulated_searches.csv` | **Simulated (`is_simulated=True`):** 1,200 simulated search points (783 in Lahore anchored to `scripts/fixtures/lahore-neighborhoods.json`, plus Islamabad/Karachi) | M10.5 clustering & hotspot map (**not real user search logs**) |

ACN-Data (US real) and Pakistan tables are kept strictly separated in `data/interim/` and `data/processed/`. Feature engineering logic is shared via [`ml/features.py`](../ml/features.py).

---

## 2. M9 Cleaning Summary & Time-Based Split

- **ACN Cleaning ([`notebooks/01_clean_eda.ipynb`](../notebooks/01_clean_eda.ipynb)):**
  - Raw rows: `6,000` | Dropped (missing fields, invalid timestamps, `duration <= 0`, `kWh <= 0`, duplicate `sessionID`): `0` | Clean rows: `6,000` across `53` unique stations.
  - Long-stay tail: `402` sessions exceed 12 hours and `74` sessions exceed 24 hours.
  - Median connected duration: `299.23 min` (mean `366.37 min`); median energy: `7.47 kWh` (mean `9.08 kWh`); median implied charging power: `2.95 kW`.
- **Pakistan Cleaning:** `179` valid unique stations (`169` real, `10` synthetic) and `1,974` cleaned synthetic sessions (`is_synthetic=True`).
- **Fixed Time-Based Split (No Shuffling):**
  - Split timestamp: **`2018-07-04 00:00:00-07:00`** (`America/Los_Angeles`).
  - Sessions split: **`4,065` train** (`2018-04-25` to `2018-07-03`) / **`1,935` held-out test** (`2018-07-04` to `2018-08-01`, 4 weeks).
  - Station × Hour occupancy grid: **`125,928` rows** (`88,828` train / `37,100` test), overall busy rate **`33.19%`** (test busy rate **`34.78%`**).
  - All lag/rolling occupancy features (`occ_same_hour_last_week`, `occ_same_hour_past_4w_mean`, `occ_same_weekday_hour_past_4w_mean`, `station_past_7d_busy_rate`) are strictly past-only (`shift >= 1`).

---

## 3. Exploratory Data Analysis (EDA) Figures

1. ![01_sessions_per_day](figures/01_sessions_per_day.png)
   **Takeaway:** Daily Caltech session volume shows clear weekday/weekend periodicity across April–August 2018; the fixed `2018-07-04` split cleanly holds out the final four weeks without shuffling.
2. ![02_sessions_by_hour](figures/02_sessions_by_hour.png)
   **Takeaway:** Arrivals concentrate strongly in the morning workplace commute window, peaking at hour `8` (`1,106` session starts), with minimal overnight starts.
3. ![03_weekday_vs_weekend](figures/03_weekday_vs_weekend.png)
   **Takeaway:** Weekday start volume far exceeds weekend starts and peaks earlier in the morning, confirming distinct weekday vs. weekend demand curves.
4. ![04_duration_distribution](figures/04_duration_distribution.png)
   **Takeaway:** Connected duration is right-skewed (median `299.23 min`, mean `366.37 min`), driven by drivers leaving vehicles plugged in during full workdays or overnight.
5. ![05_kwh_distribution](figures/05_kwh_distribution.png)
   **Takeaway:** Delivered energy is centered around small-to-medium top-ups (median `7.47 kWh`, mean `9.08 kWh`) with a moderate tail above `20 kWh`.
6. ![06_duration_vs_kwh](figures/06_duration_vs_kwh.png)
   **Takeaway:** Connected time and delivered energy show wide vertical spread at identical kWh values because idle parking after charging completes inflates total bay occupancy duration.
7. ![07_hour_weekday_heatmap](figures/07_hour_weekday_heatmap.png)
   **Takeaway:** Station occupancy peaks sharply during Monday–Friday business hours (`08:00–17:00`) and drops steeply on Saturdays and Sundays.
8. ![08_top_stations_utilization](figures/08_top_stations_utilization.png)
   **Takeaway:** Utilization is uneven across stations; the busiest station (`2-39-79-379`) is busy **`77.57%`** of all hours, motivating per-station historical priors.
9. ![09_charging_power_distribution](figures/09_charging_power_distribution.png)
   **Takeaway:** Implied average charging power clusters around `3–6.6 kW` (median `2.95 kW`), consistent with Level-2 AC workplace chargers and tapered charging curves.
10. ![10_monthly_seasonal_pattern](figures/10_monthly_seasonal_pattern.png)
    **Takeaway:** Session counts grow from late April (`2018-04` partial month) into May–July (`2018-05` to `2018-07`), while mean energy per session remains relatively stable.

---

## 4. M10 Occupancy Classification (Held-Out Real ACN Period Only)

Evaluated strictly on the held-out real Caltech ACN test period (**`2018-07-04` to `2018-08-01`**, `37,100` station-hours, `34.78%` busy). Synthetic Pakistan data was **never** used in occupancy evaluation.

| Model | Threshold | Busy Recall | Busy Precision | Busy F1 | Accuracy | Confusion Matrix (`TN / FP / FN / TP`) | Busy Shown as Free (`FN`) |
| --- | ---: | ---: | ---: | ---: | ---: | --- | ---: |
| **Baseline: Same hour last week** | 0.50 | 0.6429 | 0.6662 | 0.6543 | 0.7637 | `20,039 / 4,156 / 4,609 / 8,296` | 4,609 |
| Logistic Regression (`balanced`) | 0.55 | **0.7793** | 0.7012 | 0.7382 | 0.8077 | `19,909 / 4,286 / 2,848 / 10,057` | **2,848** |
| Decision Tree (`max_depth=8`) | 0.55 | 0.7558 | 0.7055 | 0.7298 | 0.8053 | `20,124 / 4,071 / 3,152 / 9,753` | 3,152 |
| **Random Forest (Champion)** | **0.55** | 0.7640 | **0.7274** | **0.7452** | **0.8183** | `20,499 / 3,696 / 3,045 / 9,860` | 3,045 |

![11_occupancy_confusion_matrices](figures/11_occupancy_confusion_matrices.png)

- **Decision & Threshold Policy:** Showing a busy charger as free (`FN`) causes wasted driver trips. Tuning threshold on the training validation slice (`0.55` with `class_weight="balanced"`) lifted busy recall from `64.29%` (baseline) to `76.40%` (Random Forest) and cut `FN` from `4,609` to `3,045` (`-33.9%`) while keeping precision at `72.74%`.
- **Deployment Integration:** `ml/predict.py` exposes `chance_of_being_free = 1 - P(busy)`, which carries **`20%` (`0.20`) default weight** in the station ranking formula (`0.45 * proximity + 0.20 * power + 0.15 * affordability + 0.20 * chance_of_being_free`).

---

## 5. M10 Duration Regression (Slot Length Suggestion)

Evaluated on the same held-out real ACN period (`1,935` sessions, `118` sessions over 12 hours).

| Model | MAE (min) | RMSE (min) | RMSE − MAE (min) | R² |
| --- | ---: | ---: | ---: | ---: |
| **Baseline: Physics (`energy / min(charger_kW, vehicle_kW)`)** | 264.59 | 468.74 | 204.16 | -0.3593 |
| Linear Regression | 189.37 | 376.89 | 187.52 | 0.1212 |
| **Random Forest Regressor (Champion)** | **164.50** | **365.63** | 201.13 | **0.1729** |

- **RMSE vs. MAE Analysis:** Random Forest reduces MAE by `100.09 min` vs. the naive physics baseline (`R²` improves from `-0.3593` to `0.1729`), because physics ignores arrival-hour parking patterns. However, `RMSE - MAE = 201.13 min` remains large due to the `118` test sessions exceeding `12 hours` (overnight/multi-day workplace parking) that cannot be predicted from energy demand and arrival hour alone.
- **Deployment:** `suggest_slot_minutes()` adds a `15-minute` buffer to the predicted duration and rounds up to `15-minute` booking increments.

---

## 6. M10 Clustering & Hotspot Map (Lahore Metro — Simulated Searches)

> **Important Limitation:** No live driver search logs exist yet. Clustering uses **783 simulated Lahore search points** (from `data/raw/pakistan_simulated_searches.csv`) rather than real user search telemetry.

| Algorithm / Config | Clusters | Noise (%) | Silhouette Score | Notes |
| --- | ---: | ---: | ---: | --- |
| **K-Means (`k=6`, Chosen)** | **6** | 0.0% | **0.6246** | Peak Silhouette across `k=2..10`; clear elbow at `k=6` (`inertia = 68.00`) |
| K-Means (`k=5`) | 5 | 0.0% | 0.5832 | Merges adjacent southern Lahore neighborhoods |
| DBSCAN (`eps=0.22, min_samples=10`) | 4 | 1.28% | 0.5335 | Preserves density cores and flags sparse edge searches as noise |
| DBSCAN (`eps=0.35, min_samples=12`) | 3 | 0.0% | 0.3823 | Over-merges central neighborhoods |
| DBSCAN (`eps=0.50, min_samples=15`) | 1 | 0.0% | N/A | Collapses entire metro into one cluster |

![12_clustering_elbow_silhouette](figures/12_clustering_elbow_silhouette.png)
![13_pakistan_hotspot_map](figures/13_pakistan_hotspot_map.png)

- **Rationale:** K-Means (`k=6`) achieved the highest Silhouette score (`0.6246` vs. `0.5335` best DBSCAN) and cleanly partitions Lahore demand into six neighborhood hubs.
- **Top Expansion Gap Candidates (Simulated):** Valencia Town (`129` searches, `1.40 km` to nearest catalog station) and DHA Phase 5 (`163` searches, `1.07 km`) show the widest distance-to-station gaps among high-demand zones.

---

## 7. v2 Additions

### 7.1 Dynamic Price Suggestion (Configurable Band & Hard Cap)
Formula: `suggested_price = min(hard_cap, max(floor, base_tariff + margin_band * demand_factor))`, where `demand_factor = P(busy)` from `occupancy.joblib`, `margin_band = 25.0 PKR`, `hard_cap = 250.0 PKR`, and `floor = 25.0 PKR` (configurable via `ML_PRICE_MARGIN_BAND_PKR`, `ML_PRICE_HARD_CAP_PKR`, `ML_PRICE_FLOOR_PKR`).

| Scenario (`station=pk_seed_001`, `base_tariff=100 PKR/kWh`) | Local Time (`Asia/Karachi`) | Predicted `P(busy)` | `chance_of_being_free` | Suggested Price (PKR/kWh) |
| --- | --- | ---: | ---: | ---: |
| Quiet off-peak hour | `2026-12-10 03:00+05:00` | 0.0624 | 0.9376 | **101.56** |
| Peak evening hour | `2026-12-10 18:00+05:00` | 0.5500 | 0.4500 | **113.75** |

### 7.2 Personalization Presets
Preset weight profiles are exposed via `GET /recommendations/presets` and `GET /recommendations/stations`:
- `balanced` (default): `0.45` proximity, `0.20` power, `0.15` affordability, **`0.20` availability**
- `availability_first`: `0.30` proximity, `0.15` power, `0.15` affordability, `0.40` availability
- `fastest`: `0.25` proximity, `0.45` power, `0.10` affordability, `0.20` availability
- `cheapest`: `0.25` proximity, `0.10` power, `0.45` affordability, `0.20` availability

### 7.3 Optional Anomaly Detection (Nice-to-Have)
An `IsolationForest` (`contamination=0.02`) trained on `[duration_minutes, kwh_delivered, implied_power_kw]` flagged `2.02%` of ACN training sessions and `2.33%` of held-out test sessions (`models/anomaly.joblib`). Exposed via `POST /recommendations/anomaly-check` for offline/post-session auditing only.

---

## 8. Limitations
1. **Cross-region transfer:** Occupancy and duration models are trained on US Caltech workplace sessions (Level-2 AC); for unseen Pakistan stations without historical telemetry, `ml/predict.py` falls back to learned global hour/weekday priors.
2. **Coverage window:** The downloaded ACN slice covers ~14 weeks (`2018-04-25` to `2018-08-01`), so seasonal winter/monsoon shifts are unobserved.
3. **Class imbalance & parking outliers:** Overall ACN occupancy is `33.19%` busy (`66.81%` free), and prolonged post-charge parking (`>12h`) limits duration `R²` (`0.1729`).
4. **Simulated searches & synthetic Pakistan sessions:** Pakistan session logs (`is_synthetic=True`) and clustering search points (`is_simulated=True`) are simulated and must be replaced with consented production telemetry once live.
