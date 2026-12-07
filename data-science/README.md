# EV Grid data science

Run from the repository root with Python 3.10 or later. Matplotlib is needed only when generating the plot.

```sh
python data-science/ev_grid_analysis.py --output data-science/results
python data-science/ev_grid_analysis.py --output data-science/results --plot
python -m unittest discover -s data-science -p "test_*.py"
```

The source is the repository's seeded [Lahore demo catalog](../scripts/fixtures/lahore-locations.json). The pipeline validates numeric fields and coordinate pairs, normalizes connector names, and counts the seeded ports. Missing or invalid numeric values become JSON null. Power and tariff apply at listing level. The fixture has no observed usage, operational availability, or booking outcomes.

The [analysis](results/analysis.json) covers five station listings and five host listings with 21 configured ports. Median listed power is 22 kW and median tariff is PKR 39/kWh. The [plot](results/lahore_catalog.png) shows fixture locations, connector inventory and tariff versus power. These figures describe the seeded records.

The recommendation function filters incompatible connectors and enforces optional minimum power and maximum tariff. A listing needs known coordinates to enter the ranking and known values to meet active power or tariff limits. The score combines straight-line proximity (60%), capped listed power (25%) and affordability (15%). Each recommendation exposes its feature values, distance in kilometers and raw specifications. Unknown power or tariff contributes zero for that feature. The weights are manually chosen.

The [evaluation](results/evaluation.json) compares the weighted score with a nearest-first baseline using four hand-authored scenarios. Both ranked the expected candidate first in all four scenarios. Three scenarios have a single eligible candidate, so these checks mainly exercise eligibility and offer limited evidence about ranking quality. The pipeline runs offline and is independent of the public charger discovery workflow.
