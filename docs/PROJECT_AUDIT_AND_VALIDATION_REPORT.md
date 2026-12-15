# NEER-SETU Soil Analysis System – Technical Audit & Validation Report

**Date:** 2026-12-11  
**Project Directory:** `D:\Infosys_\soil-analysis-system`

---

## 1. Problems Identified During Project Audit

1. **Broken OpenCV Soil Background Removal (`src/lib/opencvProcessing.mjs`, `scripts/curate-dataset.mjs`)**:
   - The previous GrabCut initialization blindly set the entire outer 2% border to `cv.GC_BGD` (definite background) with a hardcoded `15% × 15%` center `cv.GC_FGD` seed and ran full-channel `cv.equalizeHist`.
   - On close-up field and macro soil photos, outer soil borders were learned as GrabCut's background GMM—erasing **83.07%–94.39%** of soil pixels (`94.39%` of `Alluvial_Soil` zeroed black), washing out Black soil into gray, shifting Red/Yellow hues, and retaining green grass when sky was absent.
   - Missing image-quality checks (blur/sharpness, under/overexposure, resolution, insufficient soil visibility) and no segmentation mask/visual comparison persistence.
2. **Low Soil-Type CNN Minority Performance (`data/ml/models/image`)**:
   - Active `efficientnet_b0-v2` had trained on the corrupted `grouped-v3` crops with uniform `1.0` weights (`class_weight_mode=none`), achieving `75.70%` test accuracy (`0.6764` macro F1) and `0.0000` precision/recall/F1 on `alluvial_soil`.
3. **Structured Deficiency & SHAP Failures on Omitted Optional EC (`ml_service/deficiency_predictor.py`, `ml_service/app.py`, `src/app/api/ml/explain/tabular/route.js`)**:
   - Leaving `ec` blank on the Step 2 form caused `/predict-deficiency`, `/predict/hybrid`, and `/explain/shap` (`422 invalid_features`) to fail ML inference/SHAP despite `SimpleImputer(strategy="median")` inside the trained Scikit-Learn pipeline.
   - Non-JSON HTTP 500 responses from `npm run ml:serve` (when launched via mismatched global Python `sklearn 1.7.2` instead of `.venv-ml` `sklearn 1.9.1`) were masked as `"Unable to reach the nutrient deficiency prediction service..."`.
4. **Static Hybrid Weighting (`ml_service/app.py`) & Unused Code (`src/lib/opencv.js`)**:
   - `/predict-hybrid` used fixed `0.35 / 0.65` modality blending regardless of image blur/contrast or laboratory completeness.
   - Legacy `src/lib/opencv.js` external CDN loader was unused anywhere in `src/`, `tests/`, or `scripts/`.
5. **Startup Script Resilience (`start_project.ps1`) & Soil Texture UI Copy (`src/components/SoilMlPanels.jsx`)**:
   - `start_project.ps1` failed if local PostgreSQL service was stopped instead of attempting startup, and printed incomplete ML capability summaries.
   - `SoilImageResultPanel` duplicated the secondary task block and showed an alarming `"Unavailable: ..."` text banner for soil texture instead of a constructive `Manual Input` guidance card.

---

## 2. Files Modified & Created

- **OpenCV & Image Quality**: [opencvProcessing.mjs](file:///D:/Infosys_/soil-analysis-system/src/lib/opencvProcessing.mjs), [imageProcessing.js](file:///D:/Infosys_/soil-analysis-system/src/lib/imageProcessing.js), [preprocess/route.js](file:///D:/Infosys_/soil-analysis-system/src/app/api/images/preprocess/route.js), [predict/image/route.js](file:///D:/Infosys_/soil-analysis-system/src/app/api/ml/predict/image/route.js), [images/[recordId]/route.js](file:///D:/Infosys_/soil-analysis-system/src/app/api/images/[recordId]/route.js); removed dead [src/lib/opencv.js](file:///D:/Infosys_/soil-analysis-system/src/lib/opencv.js).
- **ML Pipeline, Serving & Explainability**: [train_image.py](file:///D:/Infosys_/soil-analysis-system/ml_service/train_image.py), [deficiency_predictor.py](file:///D:/Infosys_/soil-analysis-system/ml_service/deficiency_predictor.py), [explainability.py](file:///D:/Infosys_/soil-analysis-system/ml_service/explainability.py), [soil_health.py](file:///D:/Infosys_/soil-analysis-system/ml_service/soil_health.py), [app.py](file:///D:/Infosys_/soil-analysis-system/ml_service/app.py).
- **Next.js Proxy, Database & Frontend**: [mlProxy.mjs](file:///D:/Infosys_/soil-analysis-system/src/lib/mlProxy.mjs), [soilHealth.mjs](file:///D:/Infosys_/soil-analysis-system/src/lib/soilHealth.mjs), [explain/tabular/route.js](file:///D:/Infosys_/soil-analysis-system/src/app/api/ml/explain/tabular/route.js), [reports/route.js](file:///D:/Infosys_/soil-analysis-system/src/app/api/reports/route.js), [SoilMlPanels.jsx](file:///D:/Infosys_/soil-analysis-system/src/components/SoilMlPanels.jsx), [analysis/page.js](file:///D:/Infosys_/soil-analysis-system/src/app/analysis/page.js), [reports/page.js](file:///D:/Infosys_/soil-analysis-system/src/app/reports/page.js), [009_segmentation_masks.sql](file:///D:/Infosys_/soil-analysis-system/migrations/009_segmentation_masks.sql).
- **Launcher & Tests**: [package.json](file:///D:/Infosys_/soil-analysis-system/package.json), [run-ml-service.mjs](file:///D:/Infosys_/soil-analysis-system/scripts/run-ml-service.mjs), [start_project.ps1](file:///D:/Infosys_/soil-analysis-system/start_project.ps1), [soilPipeline.test.mjs](file:///D:/Infosys_/soil-analysis-system/tests/soilPipeline.test.mjs), [test_service.py](file:///D:/Infosys_/soil-analysis-system/ml_service/tests/test_service.py).

---

## 3. Datasets Used & Provenance

| Task | Dataset & Source | License | Clean Sample Summary |
|---|---|---|---|
| **Soil Type Image Classification** | Seven-class Soil Classification Dataset (`ai4a-lab/comprehensive-soil-classification-datasets`) | CC BY-NC 4.0 | Curated in `data/curated/soil-types-7class-grouped-v4` (`1,103` leak-free unique source groups; `33` near-duplicates omitted; `4` cross-label conflicts excluded; `2,667` train incl. 2× aug, `107` val, `107` test) |
| **Visible Plant Deficiency Symptoms** | Nutrient Deficiency in Lettuce (`ayberkgezer/nutrient-deficiency-in-lettuce`) | MIT | Curated in `data/curated/visible-deficiency-symptoms` (`572` unique parent photos -> `1,200` train, `86` val, `86` test across `Healthy_Leaf`, `Nitrogen_Deficiency`, `Phosphorus_Deficiency`, `Potassium_Deficiency`; foliar visual scope only) |
| **Structured Soil Deficiency ML** | Cleaned Nashik Soil Lab Samples (`data/nashik-soil-samples/nashik_soil_samples.csv` -> `nashik_deficiency_icar_labeled.csv`) | CC0 | `1,158` cleaned rows (`4` corrupt `pH=598` & `77` duplicates dropped), `1,156` retained after pipeline dedup (`231` held-out test); `label_provenance: "agronomic_threshold_derived"` (ICAR cutoffs `N<140`, `P<10`, `K<110`) |
| **Soil Texture Images** | Audited & kept unavailable | — | Candidate sets rejected (`GeoTIFF` maps, HTTP `403` Zenodo `20404766`, scraped Adobe Stock `240_F_*`, regional/geotechnical gravels); manual USDA selection retained in UI |

---

## 4. Models Trained & Candidate Comparison

### A. Soil Type Image Models (`n = 107` Held-Out Test)

| Model | Dataset / Curation | Val Macro F1 | Test Accuracy | Test Balanced Acc | Test Macro F1 | ROC-AUC OvR | Top-3 Acc | CPU ms/img |
|---|---|---:|---:|---:|---:|---:|---:|---:|
| `resnet50` (`grouped-v3` candidate) | Old OpenCV (`grouped-v3`) | — | `74.77%` | `67.91%` | `0.6596` | — | — | `197.09` |
| `efficientnet_b0-v2` (Before active) | Old OpenCV (`grouped-v3`) | — | `75.70%` | `69.03%` | `0.6764` | `0.9369` | — | `19.35` |
| **`efficientnet_b0-v3` (After promoted)** | **Repaired OpenCV (`grouped-v4`)** | **`0.8030` (Ep 9, Val Acc `86.92%`)** | **`94.39%`** | **`90.56%`** | **`0.9003`** | **`0.9804`** | **`98.13%`** | **`18.76`** |

**`efficientnet_b0-v3` Per-Class Held-Out Test Metrics (`ECE = 0.0495`, `T = 0.875`):**

| Class | Support | Precision | Recall | F1-Score (`v3` vs `v2`) |
|---|---:|---:|---:|---:|
| `alluvial_soil` *(exploratory)* | 4 | `0.4000` | `0.5000` | **`0.4444`** *(was `0.0000`)* |
| `arid_soil` | 27 | `0.9231` | `0.8889` | **`0.9057`** *(was `0.6923`)* |
| `black_soil` | 22 | `0.9565` | `1.0000` | **`0.9778`** *(was `0.9545`)* |
| `laterite_soil` | 20 | `1.0000` | `0.9500` | **`0.9744`** *(was `0.7368`)* |
| `mountain_soil` | 18 | `1.0000` | `1.0000` | **`1.0000`** *(was `0.7368`)* |
| `red_soil` | 10 | `1.0000` | `1.0000` | **`1.0000`** *(was `0.9000`)* |
| `yellow_soil` | 6 | `1.0000` | `1.0000` | **`1.0000`** *(was `0.7143`)* |

### B. Visible Plant Deficiency Symptom CNN (`visible-deficiency-efficientnet-b0-v1`, `n = 86`)
- Accuracy: **`98.84%`** | Balanced Accuracy: **`97.73%`** | Macro F1: **`98.23%`** | Weighted F1: **`98.82%`** | ROC-AUC OvR: **`0.9998`** (`T = 0.725`).

### C. Structured Nutrient Deficiency Classifier (`data/ml/models/tabular`, `n = 1,156`, `test = 231`)

| Candidate Model | 4-Fold CV Macro F1 (mean ± std) | Validation Accuracy | Validation Macro F1 |
|---|---:|---:|---:|
| **`XGBClassifier` (`xgboost-v1`, selected)** | **`0.9991 ± 0.0016`** | **`1.0000`** | **`1.0000`** |
| `XGBClassifier (tuned depth=5)` | `0.9991 ± 0.0016` | `1.0000` | `1.0000` |
| `HistGradientBoostingClassifier` | `0.9991 ± 0.0016` | `1.0000` | `1.0000` |
| `RandomForestClassifier` | `0.9991 ± 0.0016` | `1.0000` | `1.0000` |
| `LGBMClassifier` | `0.9784 ± 0.0353` | `1.0000` | `1.0000` |

- Calibrated `XGBClassifier` (`CalibratedClassifierCV`) Held-Out Test (`n = 231`): Accuracy **`1.0000`**, Balanced Accuracy **`1.0000`**, Macro F1 **`1.0000`**, Overfitting gap **`0.0`**. *(Note: reflects learnability of ICAR cutoff labels on Nashik chemical measurements; `label_provenance = "agronomic_threshold_derived"`.)*

---

## 5. Image Segmentation Evaluation
1. **Real Dataset Pixel Retention (`grouped-v3` Before -> `grouped-v4` After on Test Split)**:
   - `Alluvial_Soil` zeroed dark pixels (`RGB < 8`): `94.39%` -> **`0.15%`**
   - `Laterite_Soil`: `94.02%` -> **`0.003%`** | `Yellow_Soil`: `84.79%` -> **`0.002%`** | `Red_Soil`: `88.91%` -> **`3.62%`** | `Black_Soil`: `88.59%` -> **`18.82%`** | `Mountain_Soil` (sky/clouds/foliage removed): `84.47%` -> **`35.92%`**.
2. **Ground-Truth Synthetic Segmentation Benchmark (1-channel mask evaluation)**:
   - `Paper_Border`: **IoU = `0.9985`**, Pixel Accuracy = **`0.9994`**, Confidence = `0.81` (`adaptive_lab_border_grabcut`)
   - `Grass_Border`: **IoU = `0.9984`**, Pixel Accuracy = **`0.9994`**, Confidence = `0.99` (`adaptive_vegetation_exg_grabcut`)
   - `Sky_Horizon`: **IoU = `1.0000`**, Pixel Accuracy = **`1.0000`**, Confidence = `0.99` (`adaptive_horizon_exg_grabcut`)
   - `Black_Soil_Macro`: **IoU = `1.0000`**, Pixel Accuracy = **`1.0000`**, Confidence = `0.90` (`closeup_soil_preserved`)

---

## 6. Hybrid Fusion, Grad-CAM & SHAP Validation
- **Hybrid Fusion**: Supervised cross-modal meta-learner (`train_hybrid.py`) remains gated (`available: false`) because no paired image + laboratory NPK sample dataset exists. Live `/predict-hybrid` uses **reliability-weighted diagnostic late fusion** (`assess_image_quality` sharpness/contrast/exposure + lab completenessRatio); verified that a flat/poor image automatically drops image weight to `< 0.25` while structured weight rises to `> 0.75`.
- **Grad-CAM**: Verified on `efficientnet_b0` (`features[-1]`) and `resnet50` (`layer4[-1]`) for both `soil_type` and `visible_deficiency` tasks using the argmax predicted class index.
- **SHAP**: Verified genuine `TreeExplainer` global (`nitrogen: 1.8454`, `phosphorus: 1.6581`, `potassium: 0.2713`, `organicMatter: 0.0947`, `ec: 0.0466`, `ph: 0.0267`) and per-sample local explanations, including omitted optional `ec` imputation (`imputed: true`).

---

## 7. API, Frontend & Database Test Summary
- **Node.js & ESLint**: `npm run lint` (`0` errors) and `npm test` (`30/30` tests pass).
- **Python Unit Tests**: `.\.venv-ml\Scripts\python.exe -u -m unittest discover -s ml_service\tests -v` (`29/29` tests pass).
- **Live FastAPI + Next.js + PostgreSQL E2E**: Verified `/health`, `/model-status`, `/model-metrics`, `/api/ml/capabilities`, `/api/images/preprocess?format=bundle`, `/api/ml/predict/image` (`alluvial_soil`, `94.97%`), `/api/ml/explain/image`, `/api/ml/predict/deficiency` (w/ omitted `ec`), `/api/ml/explain/tabular` (w/ omitted `ec`), `/api/ml/predict/hybrid`, `/api/ml/predict/soil-health`, `POST /api/reports`, and `GET /api/images/<id>?variant=mask` PNG mask persistence (`ALL_AUDIT_E2E_CHECKS_PASSED`).

---

## 8. Remaining Limitations
1. `alluvial_soil` only has `4` independent held-out test images (`39` training originals); its per-class test score (`F1 = 0.4444`) remains statistically uncertain until more verified alluvial soil photos are added.
2. Soil Texture image classification stays disabled (`Manual Input`) until an open-license, close-up, lab-verified USDA texture photo set is obtainable.
3. Tabular NPK deficiency labels are derived via ICAR agronomic thresholds (`agronomic_threshold_derived`) on Nashik lab measurements rather than field fertilizer-response trial outcomes; `moisture` and `temperature` remain context/health indicators rather than Nashik GBDT features.

---

## 9. Exact Commands to Start the Application
```powershell
# 1. Ensure database migrations (001-009) are applied
npm run db:migrate

# 2. Option A: Single-command startup (PostgreSQL + FastAPI on 8000 + Next.js on 3000)
.\start_project.ps1

# 2. Option B: Separate terminals
# Terminal 1 (FastAPI ML Service using .venv-ml):
npm run ml:serve

# Terminal 2 (Next.js Frontend):
npm run dev
```
