# IDS — Introduction to Data Science

This folder holds the EV Grid data science coursework: data cleaning, exploratory analysis, model training, and the prediction module that the backend serves.

```text
subjects/ids/
├── data/            # raw/, interim/ and processed/ datasets
├── notebooks/       # 01_clean_eda → 05_extras; run in order from a clean kernel
├── ml/              # features.py, predict.py, download_data.py (importable package)
├── models/          # trained .joblib artifacts and metadata.json
├── reports/         # report.md and figures/
├── tests/           # test_predict.py
└── ml-workflow.md   # workflow and serving contract
```

The backend adds `subjects/ids` to its import path in `backend/app/main.py`, so `from ml.predict import ...` keeps working and the models load from `subjects/ids/models/`.

Run the notebooks with `subjects/ids/` or `subjects/ids/notebooks/` as the working directory. Run the tests from this folder:

```sh
python -m pytest tests -q
```
