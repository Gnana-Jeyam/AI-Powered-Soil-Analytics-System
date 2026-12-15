# Nashik Soil Sample Dataset

This folder contains a Kaggle workbook and a CSV conversion of its first
worksheet:

- `Crop_Predication_dataset.xlsx` — downloaded source workbook.
- `nashik_soil_samples.csv` — converted records, with source values preserved.

## Source and license

- Dataset: [Crop Prediction Dataset based on Nashik region](https://www.kaggle.com/datasets/daminijadhav2003/crop-predication-dataset-based-on-nashik-region)
- Publisher: Damini Jadhav
- License shown by Kaggle: CC0: Public Domain
- The dataset page describes the records as soil analyses from Nashik and says
  pH, EC, CaCO3, OC, and NPK were measured. It does not provide sample IDs,
  units, lab/extraction methods, or sampling depth.

## CSV contents and audit

The CSV has 1,239 data rows and 8 columns: `ph`, `EC`, `CaCO3`, `OC`, `N`,
`P`, `K`, and `label`. `label` is the crop associated with the record; it is
not a nutrient-deficiency diagnosis. The dataset page says it covers 14 crops,
but the CSV contains 15 crop labels, with uneven counts from 6 cauliflower
records to 116 grapes records.

The source values were kept unchanged. An audit found 28 groups of identical
rows (80 repeated extra rows) and four rows with `ph=598`, which is outside the
valid pH scale. The latter may be a source-data error, but it has not been
corrected or guessed. No sample identifier is available to distinguish true
replicates from accidental duplicates.

## Intended use and limitations

This is a supplemental sample-level soil-measurement dataset, not the
requested nutrient-deficiency dataset. It has no observed
`Deficiency_Category`; the crop label must not be used as one. Do not derive
deficiency classes from NPK values using arbitrary thresholds. Do not train a
deficiency classifier with this file unless the source supplies documented
deficiency labels and resolves the measurement-unit, provenance, sample-ID,
duplicate, and pH-quality questions.
