# VoltRelay ML Package

- **Notebook run order:** `01_clean_eda.ipynb` -> `02_occupancy.ipynb` -> `03_duration.ipynb` -> `04_clustering.ipynb` -> `05_extras.ipynb` (in `notebooks/`).
- **Retraining:** Restart the kernel and run all cells top-to-bottom in notebooks `01` through `05`.
- **Optional raw download:** Run `py ml/download_data.py` only when refreshing `data/raw/`.
- **Serving (`ml/predict.py`):** `backend/app/main.py` calls `load_models()` once at startup, loading `models/*.joblib` and `models/metadata.json` from `subjects/ids/models/`.
- **Shared features:** `ml/features.py` is imported by both notebooks and `ml/predict.py`.
- **Data layout:** `data/raw/` (read-only inputs), `data/interim/` (cleaned snapshots), `data/processed/` (split-tagged tables & occupancy grid).
- **Pakistan data policy:** US ACN-Data and Pakistan tables stay separate; synthetic Pakistan data is never used for occupancy evaluation.
