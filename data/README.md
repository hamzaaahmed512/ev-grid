# EV Grid data science assets

The data science workflow spans existing top-level directories. Keeping those paths stable preserves notebook inputs and model serving in the backend.

- `data/raw/` holds source and simulated Pakistan inputs. `data/interim/` holds cleaned snapshots. `data/processed/` holds features and occupancy matrices.
- `notebooks/01_clean_eda.ipynb` cleans and explores the inputs. Notebooks `02_occupancy.ipynb`, `03_duration.ipynb`, `04_clustering.ipynb`, and `05_extras.ipynb` build and evaluate the subsequent analyses.
- `ml/features.py` provides shared features. `ml/download_data.py` refreshes optional source data. `ml/predict.py` loads model artifacts for application use.
- `models/` contains the occupancy, duration, clustering, and anomaly artifacts plus `metadata.json`. `reports/` contains the written analysis and generated figures.

Read `ml/README.md` for notebook order, retraining, and serving details. IDS security documentation and runtime code stay under `subjects/ids/`, `frontend/`, `backend/`, and `db/`.
