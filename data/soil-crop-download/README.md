# Crop Recommendation CSV: Audit and Limitations

This folder currently contains `Crop_recommendationV2.csv`, not the
`soil-dataset.csv` described in the original copy of this README.

## What is in the current file

The CSV has 2,200 data rows and 23 columns. The `label` column contains 22
crop classes, with 100 rows per class. The inspected file has no blank fields
or exact duplicate rows.

Its core fields are `N`, `P`, `K`, `temperature`, `humidity`, `ph`, and
`rainfall`; `label` is the crop class. It also has 15 added columns:
`soil_moisture`, `soil_type`, `sunlight_exposure`, `wind_speed`,
`co2_concentration`, `organic_matter`, `irrigation_frequency`, `crop_density`,
`pest_pressure`, `fertilizer_usage`, `growth_stage`,
`urban_area_proximity`, `water_source_type`, `frost_risk`, and
`water_usage_efficiency`.

## Provenance and safe use

The original README in this folder describes a different file with 130,050
records and 8 columns, and says it was collected by the Cyber Physical
Laboratory in Dinajpur using an NPK sensor. That documentation does not
establish that those claims, units, collection details, or licensing terms
apply to `Crop_recommendationV2.csv`. The replacement file and its 15 added
columns have no matching source record or data dictionary here. Verify the
source, license, collection process, units, and feature definitions with the
provider before treating the values as measured soil-test data or using them
for model training.

The current file is labeled for crop recommendation, not nutrient deficiency.
It contains no observed N, P, K, multiple-nutrient, or no-deficiency target.
Therefore it may support crop-label experiments only after its provenance is
verified; it cannot train the requested nutrient-deficiency classifier.
Do not derive deficiency labels from N/P/K values using arbitrary thresholds.

`soil_type` is stored as numeric codes 1–3 without a mapping, so it cannot be
interpreted as the seven named soil categories. `humidity` is not a substitute
for `soil_moisture`. Exclude the 15 added columns until their source,
measurement status, units, and encodings are verified.
