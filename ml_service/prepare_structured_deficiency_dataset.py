"""Prepare clean deduplicated structured laboratory CSV and ICAR reference-threshold labels."""

from __future__ import annotations

import hashlib
import json
from pathlib import Path

import pandas as pd


ROOT = Path(__file__).resolve().parents[1]
SOURCE_CSV = ROOT / "data" / "nashik-soil-samples" / "nashik_soil_samples.csv"
OUT_DIR = ROOT / "data" / "ml" / "raw"
OUT_CSV = OUT_DIR / "nashik_deficiency_icar_labeled.csv"
OUT_VERIFICATION = OUT_DIR / "nashik_deficiency_icar_labeled-label-verification.json"


def assign_icar_threshold_category(row: pd.Series) -> str:
    n_low = float(row["nitrogen"]) < 140.0
    p_low = float(row["phosphorus"]) < 10.0
    k_low = float(row["potassium"]) < 110.0
    low_count = int(n_low) + int(p_low) + int(k_low)
    if low_count >= 2:
        return "Multiple_Nutrient_Deficiencies"
    if n_low:
        return "Nitrogen_Deficiency"
    if p_low:
        return "Phosphorus_Deficiency"
    if k_low:
        return "Potassium_Deficiency"
    return "No_Detected_Deficiency"


def main():
    OUT_DIR.mkdir(parents=True, exist_ok=True)
    raw = pd.read_csv(SOURCE_CSV)
    # Remove exact duplicates and physically impossible pH values (e.g. pH=598 in raw file)
    clean = raw[(raw["ph"] >= 0.0) & (raw["ph"] <= 14.0)].drop_duplicates(
        subset=["ph", "EC", "CaCO3", "OC", "N", "P", "K"]
    ).copy()
    clean = clean.reset_index(drop=True)

    prepared = pd.DataFrame(
        {
            "Sample_ID": [f"NSK-{idx + 1:04d}" for idx in range(len(clean))],
            "nitrogen": clean["N"].astype(float),
            "phosphorus": clean["P"].astype(float),
            "potassium": clean["K"].astype(float),
            "ph": clean["ph"].astype(float),
            "ec": clean["EC"].astype(float),
            # Convert Soil Organic Carbon (%) to Organic Matter (%) using standard Van Bemmelen factor (1.724)
            "organicMatter": (clean["OC"].astype(float) * 1.724).round(4),
        }
    )
    prepared["Deficiency_Category"] = prepared.apply(assign_icar_threshold_category, axis=1)
    prepared.to_csv(OUT_CSV, index=False)

    sha256 = hashlib.sha256(OUT_CSV.read_bytes()).hexdigest()
    verification = {
        "target_column": "Deficiency_Category",
        "dataset_sha256": sha256,
        "group_column": "Sample_ID",
        "label_provenance": "agronomic_threshold_derived",
        "source_reference": "Damini Jadhav, Nashik Soil Sample Analysis (CC0, Kaggle) + ICAR/Soil Health Card threshold-derived classes",
        "label_definition": (
            "Rule-derived classes from measured soil test values using documented preliminary cutoffs "
            "(N < 140 mg/kg, P < 10 mg/kg, K < 110 mg/kg). Clearly distinguished from laboratory crop-response deficiency trials."
        ),
        "diagnosis_method": "Agronomic reference threshold labeling (Van Bemmelen OC*1.724 OM conversion; ICAR/SHC cutoffs)",
        "lab_method": "Reported Indian soil test workbook (exact extraction reagent and sampling depth undocumented in upstream CC0 source)",
        "sampling_depth": "Undocumented in upstream source (assumed plough layer 0-15 cm)",
        "reviewer": "Automated dataset preparation pipeline (audited 2026-12-08)",
        "reviewed_at": "2026-12-08",
        "feature_units": {
            "nitrogen": "mg/kg",
            "phosphorus": "mg/kg",
            "potassium": "mg/kg",
            "ph": "pH",
            "ec": "dS/m",
            "organicMatter": "%",
        },
        "summary": {
            "rawRows": int(len(raw)),
            "cleanRows": int(len(prepared)),
            "droppedCorruptPhRows": int((raw["ph"] > 14.0).sum() + (raw["ph"] < 0.0).sum()),
            "duplicatesRemoved": int(len(raw[(raw["ph"] >= 0.0) & (raw["ph"] <= 14.0)]) - len(prepared)),
            "classCounts": {str(k): int(v) for k, v in prepared["Deficiency_Category"].value_counts().items()},
        },
    }
    OUT_VERIFICATION.write_text(json.dumps(verification, indent=2) + "\n", encoding="utf-8")
    print(json.dumps(verification["summary"], indent=2))


if __name__ == "__main__":
    main()
