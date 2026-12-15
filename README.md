# AI-Powered Soil Analytics System for Nutrient Assessment and Intelligent Crop Advisory

This Next.js soil-sample assessment prototype accepts field-level laboratory
results and a soil image, preprocesses the image with OpenCV.js, and stores
reports and image bytes in PostgreSQL. With a trained image model configured,
it can also classify the uploaded image into one of the dataset's seven soil
types.

## Run locally

Requirements: Node.js 20.9+, npm, Python 3.11+, and either a running PostgreSQL server (16/18+) or Docker Compose.

1. If using Docker Compose, copy `.env.example` to `.env`. The example password
   is for local development only. Compose uses port `5433` by default so it
   does not conflict with an existing local PostgreSQL on port `5432`.
2. Start PostgreSQL and wait for its health check:

   ```powershell
   docker compose up -d
   ```

   Alternatively, connect to an existing PostgreSQL server. On a default
   Windows install, start `psql` with:

   ```powershell
   & "C:\Program Files\PostgreSQL\18\bin\psql.exe" -U postgres -h localhost -d postgres
   ```

   In the SQL prompt, create a dedicated application role and database using
   a password you choose:

   ```sql
   CREATE ROLE soil_app LOGIN PASSWORD 'replace-with-a-strong-local-password';
   CREATE DATABASE soil_analysis OWNER soil_app;
   ```

   Set `DATABASE_URL` in the local `.env` file to
   `postgresql://soil_app:<password>@localhost:5432/soil_analysis`. URL-encode
   special characters in the password. Never commit `.env`.

3. Install the application and ML dependencies. The startup script verifies
   PostgreSQL and the migrated schema, then starts FastAPI and Next.js:

   ```powershell
   npm install
   npm run db:setup
   py -3 -m venv .venv-ml
   .\.venv-ml\Scripts\python.exe -m pip install -r ml_service\requirements.txt
   .\start_project.ps1
   ```

   If `.env` already exists or you prefer manual startup in two terminals:

   ```powershell
   # Terminal 1 (FastAPI ML Service on http://127.0.0.1:8000)
   .\.venv-ml\Scripts\python.exe -m uvicorn ml_service.app:app --host 127.0.0.1 --port 8000
   # or: npm run ml:serve

   # Terminal 2 (Database migration once + Next.js production or dev server on http://localhost:3000)
   npm run db:migrate
   npm run build
   npm run start
   # or for development: npm run dev
   ```

   `npm run db:setup` securely prompts for your local PostgreSQL administrator
   password without printing it, creates an isolated `soil_app` role and
   `soil_analysis` database, writes a local `.env` containing a randomly
   generated app password, and applies the migration. It will not overwrite
   an existing `.env`, role, or database. To connect to an existing app
   database, set its `DATABASE_URL` yourself and run `npm run db:migrate`.
   If Python ML dependencies are already installed in `.venv` or `.venv-ml`,
   skip the virtual-environment setup and run `.\start_project.ps1` directly.
   The script does not run migrations or train models automatically.
   If it reports that an already-running FastAPI service has an outdated
   capability contract, stop that service from its owning terminal and rerun
   the script; it deliberately does not kill existing listeners.

4. Open <http://localhost:3000>, create an account, and sign in to open the
   dashboard.

## Languages

The interface and downloadable PDF reports support **English (`en`)**, **Hindi (`hi`)**, **Kannada (`kn`)**, and **Tamil (`ta`)** across the entire application (`LanguageProvider.jsx` and `reportLocalization.mjs`). Use the language switcher in the header or Settings page; the selection persists in browser `localStorage` and passes `?lang=<en|ta|hi|kn>` to `/api/reports/[recordId]/pdf`. Localized PDFs embed SIL Open Font License Noto fonts from `public/fonts/` (`NotoSans-Regular.ttf`, `NotoSans-Bold.ttf`, `NotoSansTamil-VF.ttf`, `NotoSansDevanagari-VF.ttf`, `NotoSansKannada-VF.ttf`). Only unrecognized raw external diagnostics or numeric measurements stay untranslated.

## Crop advisory, trends, reports, and PWA

The Crop & Fertilizer page applies preliminary, rule-based crop checks to
entered laboratory measurements. Its crop score is the percentage of four
heuristic checks matched, not a probability or a locally calibrated agronomic
recommendation. Soil health is a transparent 0-100 rule score and uses the
provisional N/P/K cutoffs documented above. Fertilizer guidance omits exact
dosages; consult local laboratory and agricultural extension recommendations.

Analysis history supports field filters and displays first-to-last measurement
changes when at least two records exist. Each saved record has an authenticated
multi-page A4 PDF download containing the account name, farm and field, sample date,
original & OpenCV-segmented images, Grad-CAM visual explainability (when run),
image-model soil type classification, supplied laboratory readings,
preliminary nutrient assessment / ML deficiency classification with SHAP drivers,
soil health & degradation risk scores, crop rule matches, fertilizer guidance,
and recorded screening recommendations — with zero external branding (no `NEER-SETU` / `NEERU SETTU` watermarks). Browser print is also available.

The web manifest and service worker provide installation metadata and an offline
fallback page. The worker does not cache authenticated pages, API responses, or
farmer data. Offline operation does not support creating or saving analyses.

To stop the local database, run `docker compose down`. The named volume keeps
records between restarts; remove it only when you intentionally want to erase
your local database.

The production build does not need a running database.

## Sample intake

- Choose a JPEG, PNG, or WebP file, use the Android rear-camera capture hint,
  or grant camera permission to the live `getUserMedia` camera.
- Browser camera access requires HTTPS or `localhost`. The photo-picker capture
  hint is provided as a fallback for mobile browsers.
- Enter farm and field names, N/P/K in mg/kg, pH, moisture and organic matter in
  percent, and soil temperature in Celsius.
- Images are validated from their decoded format and pixel dimensions on the
  server, EXIF-rotated, resized to fit 1200x1200, and normalized to JPEG.
- OpenCV performs white-balance / luminance normalization and adaptive soil-region segmentation (preserving dark soil and full original pixels with safe fallback when background segmentation confidence is low), saving original, segmentation mask, and processed image bytes with the field history.
- Soil measurements, analysis results, SHA-256 image fingerprints, and recommendations are stored in
  relational PostgreSQL columns and tables (`migrations/001`–`010`) rather than JSON columns. Running
  `npm run db:migrate` applies migrations cleanly and preserves existing reports. Downloadable dynamic multi-page laboratory-grade PDF reports are exposed via `GET /api/reports/[recordId]/pdf`.
- Reports are shown 50 per page; dashboard totals cover all matching saved
  reports, and farm/field filters support partial, case-insensitive matches.
- Accounts use scrypt password hashes and expiring, database-backed sessions.
  Reports and images created after registration are scoped to their account;
  legacy reports created before accounts existed are not assigned to a user.

The parameter-based nutrient check is a preliminary, rule-based screen, not a
trained deficiency model or certified agronomic advice. It classifies N, P,
and K as low using provisional cutoffs of `<140`, `<10`, and `<110 mg/kg`,
respectively; one low nutrient yields its nutrient-specific category, and
multiple low nutrients yield `Multiple Nutrient Deficiencies`. pH, moisture,
and organic matter are shown only as contextual factors and do not independently
create an NPK deficiency. These cutoffs are not calibrated for crop, region,
soil-test extraction method, or lab reporting convention; confirm findings with
a local soil laboratory before making fertilizer decisions. The optional image
classifier is experimental and predicts dataset-defined visual classes; it
does not assess soil health or nutrient status.
This prototype does not yet include password reset, email verification,
multi-factor authentication, or login rate limiting.

## Machine-learning service

The FastAPI service (`ml_service/app.py`) exposes `/health`, `/model-status`,
`/model-metrics`, `/model-info`, `/v1/capabilities`, `/predict-soil`,
`/predict-soil-type`, `/predict-texture`, `/predict-deficiency`,
`/predict/visible-deficiency`, `/predict-hybrid`, `/explain/gradcam`,
`/explain-gradcam`, `/explain/shap`, `/explain-shap`, and `/analyze-soil`. Start it in a second terminal after
installing its Python requirements:

```powershell
py -m venv .venv-ml
.\.venv-ml\Scripts\Activate.ps1
python -m pip install -r ml_service\requirements.txt
npm run ml:serve
```

Set `ML_SERVICE_URL=http://127.0.0.1:8000` in `.env` and restart Next.js to
connect `/analysis` and `/reports`. Model artifacts are loaded from
`data/ml/models/image` (soil type CNN), `data/ml/models/visible_deficiency`
(plant leaf visible symptom CNN), and `data/ml/models/tabular` (gradient-boosted
nutrient deficiency classifier, or `SOIL_MODEL_DIR`):

- **Soil Type CNN**: `efficientnet_b0-v3` trained on `data/curated/soil-types-7class-grouped-v3`
  with OpenCV preprocessing and Grad-CAM visual explanations (`POST /predict-soil`, `POST /predict-soil-type`, `POST /explain/gradcam`, `POST /explain-gradcam`).
- **Visible Plant Nutrient Deficiency Symptom CNN**: `efficientnet_b0` trained on
  non-augmented leaf crops (`data/curated/visible-deficiency-symptoms/`, MIT License,
  classes `Healthy_Leaf`, `Nitrogen_Deficiency`, `Phosphorus_Deficiency`, `Potassium_Deficiency`).
  Visible foliar symptoms do not directly measure soil laboratory NPK concentration.
- **Soil Texture CNN**: Remains explicitly unavailable (`soilTextureClassification.available: false`)
  because audited candidates either lacked redistribution licenses (`phd-latha/latha-soil`),
  were civil-engineering materials (`INSA`), or were behind Cloudflare/non-photo formats.
- **Gradient-Boosted Deficiency Classifier (`XGBClassifier`)**: Trained on cleaned,
  deduplicated Nashik laboratory soil test data (`data/ml/raw/nashik_deficiency_icar_labeled.csv`,
  1,156 retained rows after removing exact duplicates and corrupt `pH=598` rows) labeled with
  documented ICAR/Soil Health Card agronomic reference thresholds (`N < 140`, `P < 10`, `K < 110`).
  Rule-derived label provenance (`agronomic_threshold_derived`) is explicitly disclosed alongside
  calibrated probabilities and genuine `TreeExplainer` SHAP contributions (`POST /predict-deficiency`, `POST /explain/shap`).
- **Training commands**:
  ```powershell
  .\.venv-ml\Scripts\python.exe -m ml_service.prepare_structured_deficiency_dataset
  .\.venv-ml\Scripts\python.exe -m ml_service.train_tabular --csv data\ml\raw\nashik_deficiency_icar_labeled.csv --target Deficiency_Category --group-column Sample_ID --features nitrogen,phosphorus,potassium,ph,ec,organicMatter --output data\ml\models\tabular --source-id nashik-soil-sample-analysis --license "CC0: Public Domain (labels: ICAR threshold-derived)" --attribution "Damini Jadhav, Nashik Soil Sample Analysis + ICAR thresholds" --target-meaning "ICAR reference-threshold nutrient deficiency category" --label-verification-record data\ml\raw\nashik_deficiency_icar_labeled-label-verification.json --scale-features --calibrate --tune
  .\.venv-ml\Scripts\python.exe -m ml_service.curate_visible_deficiency_dataset
  .\.venv-ml\Scripts\python.exe -m ml_service.train_image --dataset data\curated\visible-deficiency-symptoms --output data\ml\models\visible_deficiency --target visible_deficiency --training-scope "MIT Lettuce foliar symptoms" --architecture efficientnet_b0 --pretrained-imagenet --unfreeze-strategy partial --epochs 12 --batch-size 16 --weighted-sampler --calibrate-temperature --uncertainty-threshold 0.45 --model-version visible-deficiency-efficientnet-b0-v1
  ```

Only load trusted local artifacts; scikit-learn joblib files can execute code when loaded.

### Dataset acquisition and limits

The seven-class soil image dataset in `data/soil-images` contains original
images labeled Alluvial, Arid, Black, Laterite, Mountain, Red, and Yellow Soil.
It is licensed CC BY-NC 4.0, so its use is limited to non-commercial purposes;
the source paper and attribution are recorded in `data/dataset-sources.json`.
To prepare a separate curated split and train the image classifier, run:

```powershell
npm run dataset:curate -- --source soil-types-7class --output data\curated\soil-types-7class-grouped-v3
python -m ml_service.train_image --dataset data\curated\soil-types-7class-grouped-v3 --output data\ml\models\soil-type-resnet50-grouped-v3-candidate --target soil_type --training-scope "seven-class soil image dataset (CC BY-NC 4.0)" --architecture resnet50 --pretrained-imagenet --freeze-backbone --epochs 5
python -m ml_service.train_image --dataset data\curated\soil-types-7class-grouped-v3 --output data\ml\models\soil-type-efficientnet-b0-grouped-v3-candidate --target soil_type --training-scope "seven-class soil image dataset (CC BY-NC 4.0)" --architecture efficientnet_b0 --pretrained-imagenet --freeze-backbone --epochs 5
python -m ml_service.compare_image_models --dataset data\curated\soil-types-7class-grouped-v3 --models data\ml\models\image data\ml\models\image-previous-20261130 data\ml\models\soil-type-resnet50-grouped-v3-candidate data\ml\models\soil-type-efficientnet-b0-grouped-v3-candidate --output data\ml\reports\soil-type-model-comparison-grouped-v3.json
```

The curated split is kept separate from the INSA engineering-material dataset.
The source has exact byte duplicates and same-scene copies with different
encodings, crops, or sizes. Curation combines SHA-256 deduplication with
64-bit normalized-DCT perceptual and difference hashes (maximum distances 4
and 8) before assigning perceptual source groups to train, validation, and test.
Near-duplicate images with the same label are represented once; likely
same-scene collisions across labels are excluded from the candidate data and
listed in `curation-audit.json`. The manifest records a `source_group` for each
original and training-only augmentation, and the trainer rejects any group
crossing splits. In this grouped-v3 run, 1,140 byte-unique images yielded 1,103
retained groups: 33 same-label near-duplicates were omitted and four images
across two cross-label conflicts were excluded. The split contains 889 training,
107 validation, and 107 test originals; the 1,778 flip/rotation derivatives are
training-only. Alluvial support is 39/4/4 across train/validation/test, so its
test estimate remains especially uncertain. Hash matching is a conservative
near-duplicate heuristic, not proof of specimen identity; the source does not
provide original sample IDs, so it cannot certify specimen-level independence.
The previous
`soil-types-7class` split only grouped byte-identical images; a later visual
audit found same-scene copies on different splits, so results from that legacy
split are not treated as an independent test evaluation.

The trainer supports ResNet-50 and EfficientNet-B0, ImageNet initialization,
class-weighted loss, deterministic settings, training-only augmentation,
validation-based scheduling and early stopping, resumable checkpoints, and
per-class held-out metrics. It writes training/validation loss plots, an
accuracy plot, a confusion-matrix image/CSV, and classification reports.
Candidates are written to separate directories; the active model is never
overwritten by training. The comparison tool selects by validation macro-F1,
then validation balanced accuracy and inference cost; test results are for
final reporting only. A candidate is not automatically promoted. Review its
held-out test metrics and class supports before manually installing it under
`data/ml/models/image`, then restart the ML service.
The model's score is uncalibrated and dataset-based; this image classifier is
experimental and is not a laboratory soil test or certified agronomic advice.
The active trained model inventory (loaded from `data/ml/models/`) and held-out evaluation status are:

- **Soil Type CNN (`data/ml/models/image`, `efficientnet_b0-v3`)**: Temperature-calibrated (`T = 0.875`, uncertainty threshold `0.45`) 7-class soil classifier evaluated on the grouped `107`-image held-out test set (`94.39%` accuracy, `90.56%` balanced accuracy, `90.03%` macro-F1, `98.13%` top-3 accuracy, `0.9804` OVR macro ROC-AUC, `0.0495` ECE). Small-support classes (`alluvial_soil`, `n=4` test samples, F1 `0.4444`; `yellow_soil`, `n=6`; `red_soil`, `n=10`; `mountain_soil`, `n=18`) remain flagged as low-support estimates. An earlier frozen-backbone comparison report (`soil-type-model-comparison-grouped-v3.json`) documented baseline candidates including `resnet50-v1` (`68.22%` validation accuracy / `63.87%` macro-F1), which was outperformed by fine-tuned `efficientnet_b0-v3`.
- **Visible Plant Nutrient Deficiency Symptom CNN (`data/ml/models/visible_deficiency`, `visible-deficiency-efficientnet-b0-v1`)**: `efficientnet_b0` trained on MIT-licensed `Lettuce-NPK` foliar symptom imagery (`data/curated/visible-deficiency-symptoms/`, classes `Healthy_Leaf`, `Nitrogen_Deficiency`, `Phosphorus_Deficiency`, `Potassium_Deficiency`). Held-out test evaluation (`n=86`): `98.84%` accuracy, `97.73%` balanced accuracy, `98.23%` macro-F1, `0.9998` OVR macro ROC-AUC, with Grad-CAM spatial heatmaps. Foliar symptom screening does not directly measure soil laboratory NPK concentration.
- **Gradient-Boosted Nutrient Deficiency Classifier (`data/ml/models/tabular`, `XGBClassifier`, `xgboost-v1`)**: Calibrated 5-class classifier (`Multiple_Nutrient_Deficiencies`, `Nitrogen_Deficiency`, `No_Detected_Deficiency`, `Phosphorus_Deficiency`, `Potassium_Deficiency`) using 6 features (`nitrogen`, `phosphorus`, `potassium`, `ph`, `ec`, `organicMatter`) trained on 1,156 cleaned Nashik samples labeled from ICAR Soil Health Card thresholds (`agronomic_threshold_derived` provenance; 5-fold stratified CV macro-F1 `0.9991`, held-out `n=232` test accuracy/macro-F1 `1.0` due to deterministic ICAR-threshold ground truth). Includes live per-sample `TreeExplainer` SHAP contributions via `POST /explain/shap`.
- **Soil Texture CNN (`soilTextureClassification.available: false`)**: Deliberately disabled rather than inferred from soil-type or civil-engineering labels. Candidate repositories inspected (`phd-latha/latha-soil` with no open redistribution license and 23 exact duplicates; `INSA` civil-engineering soils) do not provide licensed agricultural texture ground truth. Users can optionally select field texture manually during analysis.

USDA-NRCS [SSURGO](https://www.nrcs.usda.gov/resources/data-and-reports/soil-survey-geographic-database-ssurgo)
and ICAR-NBSS&LUP [BHOOMI](https://bhoomigeoportal-nbsslup.in/) currently
provide soil maps, geospatial layers, and soil attributes, not a verified,
openly licensed collection of labeled soil-sample photographs. Those map
products are intentionally excluded from photo-model training; using rendered
map tiles as soil photos would train on cartographic styling instead of soil
appearance. Add either institution as an image source only after a labeled
photo dataset and its explicit training-use terms have been verified.

The existing `data/curated-soil-types` export predates preprocessing for every
JPEG. Regenerate it to the ignored `data/curated/soil-types-7class` directory
with the command above before using it for training.

The INSA image dataset is licensed CC BY 4.0, but its classes are
civil-engineering materials (including gravel, sands, kaolin, silt, and
mixtures), not agricultural soil-health or crop labels. Download a bounded
starter subset (3 RGB images per source label by default, up to 10) using HTTP
range requests; the 1.4 GB archive itself is not downloaded:

```powershell
npm run dataset:download
```

An optional integer argument from 1 to 10 controls the maximum images per
label, for example `npm run dataset:download -- 5`. Downloaded files are
git-ignored under `data/raw`; source metadata and required attribution are
recorded in `data/dataset-sources.json`.

To add another dataset, first verify its license, attribution, training
permission, and redistribution terms; then add its metadata to
`data/dataset-sources.json` and place its labeled images under
`data/raw/<source-id>/<soil-label>/<image-file>`. Run:

```powershell
npm run dataset:curate
```

The curation command checks source metadata, rejects unapproved sources,
detects conflicting duplicate labels, and creates a stable stratified 80/10/10
train/validation/test split. Every image is normalized with OpenCV color
correction and GrabCut background removal; training images also receive
feature-preserving horizontal-flip and 90-degree-rotation augmentations.
Augmentations are limited to training data and recorded in the manifest. Use
`--input <directory>` to curate a separate labeled dataset tree; the default is
`data/raw`.

The downloaded Austrian Zenodo dataset is CC BY 4.0 and contains 2,203
profiles, but its 5,788 chemical rows contain only 412 observed total-nitrogen
measurements across 128 profiles. Those are continuous measurements, not
nutrient-deficiency labels. The Kediri CC BY 4.0 dataset reports only 69
agricultural lab samples and a roughly 1.8 GB archive; it likewise has
continuous nutrient measurements, not deficiency classes. LUCAS 2018 TOPSOIL
reports larger sample counts, but requires an access request and has
source-specific use terms. Source details and attribution are recorded in
[`data/ml-sources.json`](./data/ml-sources.json).

The seven-class dataset provides image labels only; it does not pair images
with laboratory measurements or observed nutrient-deficiency/degradation
outcomes. Its labels are not a substitute for local laboratory testing. Do not
derive deficiency classes from the app's demonstration thresholds or relabel
INSA engineering classes as agricultural categories. Collect or license
suitable, agronomically defined labels before claiming soil-health
classification.

### Structured soil data and deficiency-model readiness

The current `data/soil-crop-download/Crop_recommendationV2.csv` has 2,200
records, 23 columns, and 22 crop labels with 100 records per crop. The audit
found no blank cells or exact duplicate rows. Its `label` column is the
recommended crop; it is not a nutrient-deficiency target. The file has no
observed deficiency category, so it cannot train the requested deficiency
classifier.

The folder's `README.md` describes a different, removed `soil-dataset.csv`
(130,050 records and 8 columns). It does not document the current CSV, its
additional columns, or a license for this replacement. The current file's
collection method, units, and provenance must be confirmed before treating its
values as verified soil tests or training data.

An additional CC0 Kaggle workbook is available at
[`data/nashik-soil-samples/`](./data/nashik-soil-samples/). Its converted CSV
contains 1,239 reported Nashik soil analyses with pH, EC, CaCO3, OC, N, P, K,
and a crop label. The source describes these as measured soil samples, but
does not document units, laboratory methods, sampling depth, or sample IDs.
The label is crop, not nutrient deficiency. The dataset page claims 14 crops,
while the CSV contains 15 labels. It also has 28 identical-row groups (80
repeated extra rows) and four rows with pH=598; original values are preserved.
See its folder README and `data/ml-sources.json`. This file does not provide
the observed deficiency categories needed by the requested classifier.

For a supervised deficiency model, provide one record per identified soil
sample with:

- A stable `Sample_ID` (and a shared profile/site group ID where samples are
  related), to keep related records together during the held-out split.
- A source-verified `Deficiency_Category` label: Nitrogen, Phosphorus,
  Potassium, Multiple Nutrient Deficiencies, or No Deficiency. Each label must
  be diagnosed or annotated from a documented agronomic/laboratory reference;
  do not generate it from arbitrary thresholds.
- Measured N, P, and K values with units, lab/extraction method, and sampling
  depth. These are core model inputs; their scales and methods must be
  consistent or recorded.
- Optionally, measured pH, soil moisture, temperature, organic matter, and
  mapped soil type. Include only fields with known units/encoding that will
  also be available when making predictions.
- Optionally, the crop actually planted or intended for that sample if
  deficiency diagnosis is crop-specific. Do not substitute a crop-recommendation
  output for the observed crop.

In the current CSV, `label` is a crop target and must not be used as the
deficiency target. `soil_type` contains numeric codes 1–3 with no mapping and
does not represent the requested seven named soil classes. `humidity` is not
the same measurement as soil moisture. The 15 added columns
(`soil_moisture`, `soil_type`, `sunlight_exposure`, `wind_speed`,
`co2_concentration`, `organic_matter`, `irrigation_frequency`, `crop_density`,
`pest_pressure`, `fertilizer_usage`, `growth_stage`,
`urban_area_proximity`, `water_source_type`, `frost_risk`, and
`water_usage_efficiency`) are not described by the source README; exclude them
until their origins, definitions, units, and measurement status are verified.
Weather/context columns such as `humidity` and `rainfall` are optional, not
core soil-test inputs, and should only be included when justified and present
at inference time.

### Training and API

Image training consumes the curated train/validation/test folders, uses
inverse-frequency class weights to reduce majority-class bias, records held-out
metrics, and warns when the dataset is too small for stable evaluation:

```powershell
python -m ml_service.train_image --dataset data/curated --training-scope "insa-engineering-materials" --epochs 10
```

The structured trainer compares HistGradientBoosting and Random Forest using
validation macro-F1 (with balanced accuracy and accuracy as tie-breakers), then
evaluates the selected model once on an untouched test set. It accepts only the
exact target `Deficiency_Category` and numeric features present in the analysis
form. It requires an independent sample/profile group identifier and a
source-review JSON record whose SHA-256
matches the dataset. The record documents the label definition, diagnosis and
laboratory methods, sampling depth, feature units, reviewer, and source
reference. This is an auditable human review record; the software cannot
independently prove that labels are genuine. Verify them against the cited
laboratory or agronomic source before training. Stratified 60/20/20 grouped
train/validation/test splits keep related samples out of every partition.
Training refuses to overwrite an existing model or metadata file.

```powershell
python -m ml_service.train_tabular --csv path\to\verified-deficiency-data.csv --target Deficiency_Category --group-column Sample_ID --features nitrogen,phosphorus,potassium,ph,moisture,temperature,organicMatter --output data\ml\models\tabular --source-id verified-source --license "verified license" --attribution "Dataset attribution" --target-meaning "Source-verified sample-level nutrient deficiency category" --label-verification-record path\to\label-verification.json
```

This is a template, not a command for the current crop-labeled CSV. The
CSV columns must be mapped to the listed form feature names before training.
The verification JSON must include the lowercase SHA-256 of the CSV,
`target_column`, `group_column`, `source_reference`, `label_definition`,
`diagnosis_method`, `lab_method`, `sampling_depth`, `feature_units`, `reviewer`,
and `reviewed_at`. Feature units must match the form (N/P/K in mg/kg, pH,
moisture and organic matter in their documented units, and temperature in
Celsius). Training saves accuracy, balanced accuracy, macro-F1, per-class
metrics, confusion matrices, and the review/source metadata. Generated scores
are explicitly marked uncalibrated. Hybrid prediction remains unavailable
until both modalities have the same validated target/classes, calibrated
scores, and matching validation-calibrated fusion weights.

Run the ML service tests with (activate `.venv-ml` or invoke its Python directly):

```powershell
.\.venv-ml\Scripts\python.exe -u -m unittest discover -s ml_service\tests -v
```
