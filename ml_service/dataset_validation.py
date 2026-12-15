import argparse
import hashlib
import json
from pathlib import Path

import numpy as np
import pandas as pd


MANIFEST_COLUMNS = {
    "sha256",
    "source_group",
    "label",
    "split",
    "relative_path",
    "augmentation",
    "source_id",
    "source_name",
    "source_url",
    "license",
    "attribution",
    "permits_training",
}

EXPECTED_SOIL_IMAGE_CLASSES = (
    "alluvial_soil",
    "arid_soil",
    "black_soil",
    "laterite_soil",
    "mountain_soil",
    "red_soil",
    "yellow_soil",
)

SOIL_FEATURE_BOUNDS = {
    "nitrogen": (0.0, 10_000.0),
    "phosphorus": (0.0, 10_000.0),
    "potassium": (0.0, 10_000.0),
    "ph": (0.0, 14.0),
    "moisture": (0.0, 100.0),
    "temperature": (-20.0, 100.0),
    "organicMatter": (0.0, 100.0),
    "ec": (0.0, 50.0),
}

VERIFIED_DEFICIENCY_CATEGORIES = (
    "Nitrogen Deficiency",
    "Phosphorus Deficiency",
    "Potassium Deficiency",
    "Multiple Nutrient Deficiencies",
    "No Detected Deficiency",
    "No NPK Deficiency Detected",
)


def validate_dataset_manifest(manifest, dataset_root, split_samples):
    """Validate curated image manifest integrity, provenance, and split isolation."""
    if not MANIFEST_COLUMNS.issubset(manifest.columns):
        raise ValueError("The curated manifest is missing required provenance fields.")
    if manifest.empty:
        raise ValueError("The curated manifest contains no source records.")
    if not manifest["permits_training"].astype(str).str.lower().eq("true").all():
        raise ValueError("The curated manifest contains a source not approved for training.")
    for column in ("source_id", "source_name", "source_url", "license", "attribution"):
        if (
            manifest[column].isna().any()
            or not manifest[column].astype(str).str.strip().ne("").all()
        ):
            raise ValueError(f"The curated manifest contains an empty {column} value.")
    if manifest["label"].isna().any() or manifest["relative_path"].isna().any():
        raise ValueError("The curated manifest contains an empty label or image path.")
    if (
        manifest["source_group"].isna().any()
        or not manifest["source_group"]
        .astype(str)
        .str.fullmatch(r"[0-9a-f]{64}")
        .all()
    ):
        raise ValueError("The curated manifest contains an invalid source group.")

    digests = manifest["sha256"].astype(str).str.lower()
    if not digests.str.fullmatch(r"[0-9a-f]{64}").all():
        raise ValueError("The curated manifest contains an invalid source image hash.")
    if manifest["split"].isin({"train", "validation", "test"}).sum() != len(manifest):
        raise ValueError("The curated manifest contains an unknown data split.")

    grouped = manifest.assign(_digest=digests).groupby("_digest")
    if (grouped["split"].nunique() > 1).any():
        raise ValueError("A source image hash occurs in multiple data splits.")
    if (grouped["label"].nunique() > 1).any():
        raise ValueError("A source image hash has conflicting labels.")
    source_groups = manifest.groupby("source_group")
    if (source_groups["split"].nunique() > 1).any():
        raise ValueError("A perceptual source group occurs in multiple data splits.")
    if (source_groups["label"].nunique() > 1).any():
        raise ValueError("A perceptual source group has conflicting labels.")

    if not set(manifest["augmentation"].astype(str)).issubset(
        {"none", "horizontal-flip", "rotate-90"}
    ):
        raise ValueError("The curated manifest contains an unknown augmentation.")
    if manifest.loc[
        manifest["augmentation"] != "none", "split"
    ].ne("train").any():
        raise ValueError("Augmented images must be confined to the training split.")

    originals = manifest.loc[manifest["augmentation"] == "none"]
    if originals["sha256"].duplicated().any():
        raise ValueError("Each source image must have one original manifest row.")
    if originals["source_group"].duplicated().any():
        raise ValueError("Each perceptual source group must have one original image.")
    if set(originals["split"]) != {"train", "validation", "test"}:
        raise ValueError("Every data split must contain original source images.")

    dataset_root = Path(dataset_root).resolve()
    manifest_paths = {
        (row.split, Path(row.relative_path).as_posix())
        for row in manifest.itertuples(index=False)
    }
    dataset_paths = {
        (
            split,
            Path(sample_path).resolve().relative_to(dataset_root).as_posix(),
        )
        for split, samples in split_samples.items()
        for sample_path in samples
    }
    if manifest_paths != dataset_paths:
        raise ValueError(
            "The curated manifest paths do not match the train/validation/test images."
        )


def audit_image_dataset(dataset_root: Path):
    """Audit a curated image dataset folder and return class counts, split balance, and integrity."""
    dataset_root = Path(dataset_root)
    manifest_path = dataset_root / "manifest.csv"
    if not manifest_path.is_file():
        raise FileNotFoundError(f"Missing manifest.csv in {dataset_root}")

    manifest = pd.read_csv(manifest_path)
    split_samples = {}
    for split in ("train", "validation", "test"):
        split_dir = dataset_root / split
        if not split_dir.is_dir():
            raise ValueError(f"Missing {split} directory in {dataset_root}")
        split_samples[split] = [
            str(path)
            for path in split_dir.rglob("*")
            if path.is_file()
        ]

    validate_dataset_manifest(manifest, dataset_root, split_samples)
    originals = manifest.loc[manifest["augmentation"] == "none"]
    class_distribution = (
        originals.groupby(["label", "split"]).size().unstack(fill_value=0).to_dict(orient="index")
    )
    low_support_classes = [
        label
        for label, counts in class_distribution.items()
        if counts.get("test", 0) < 20 or counts.get("train", 0) < 20
    ]
    return {
        "dataset_root": str(dataset_root),
        "manifest_sha256": hashlib.sha256(manifest_path.read_bytes()).hexdigest(),
        "total_rows": int(len(manifest)),
        "original_images": int(len(originals)),
        "augmented_images": int((manifest["augmentation"] != "none").sum()),
        "classes": sorted(manifest["label"].astype(str).unique().tolist()),
        "class_distribution_originals": class_distribution,
        "low_support_classes": sorted(low_support_classes),
        "leakage_checks_passed": True,
    }


def validate_structured_dataset(
    csv_path: Path,
    target_column: str = "Deficiency_Category",
    group_column: str | None = "Sample_ID",
    feature_columns: list[str] | None = None,
):
    """Audit a structured soil CSV for target validity, missingness, duplicates, and outliers."""
    csv_path = Path(csv_path)
    if not csv_path.is_file():
        raise FileNotFoundError(f"CSV file not found: {csv_path}")

    frame = pd.read_csv(csv_path)
    columns = list(frame.columns)
    duplicate_rows = int(frame.duplicated().sum())
    missing_by_column = {
        col: int(frame[col].isna().sum())
        for col in columns
        if int(frame[col].isna().sum()) > 0
    }

    has_target = target_column in frame.columns
    has_group = bool(group_column and group_column in frame.columns)
    target_distribution = {}
    if has_target:
        target_distribution = (
            frame[target_column].dropna().astype(str).str.strip().value_counts().to_dict()
        )

    outliers = {}
    check_columns = feature_columns or [col for col in columns if col in SOIL_FEATURE_BOUNDS]
    for col in check_columns:
        if col in frame.columns and col in SOIL_FEATURE_BOUNDS and pd.api.types.is_numeric_dtype(frame[col]):
            low, high = SOIL_FEATURE_BOUNDS[col]
            series = pd.to_numeric(frame[col], errors="coerce")
            out_of_bounds = int(((series < low) | (series > high)).sum())
            non_finite = int((~np.isfinite(series.dropna())).sum())
            if out_of_bounds or non_finite:
                outliers[col] = {
                    "expected_bounds": [low, high],
                    "out_of_bounds_count": out_of_bounds,
                    "non_finite_count": non_finite,
                }

    issues = []
    if not has_target:
        issues.append(f"Missing target column '{target_column}'.")
    if group_column and not has_group:
        issues.append(f"Missing sample/profile identifier column '{group_column}'.")
    if duplicate_rows > 0:
        issues.append(f"Found {duplicate_rows} exact duplicate row(s).")
    if outliers:
        issues.append(f"Found out-of-range measurements in: {', '.join(sorted(outliers))}.")

    return {
        "csv_path": str(csv_path),
        "sha256": hashlib.sha256(csv_path.read_bytes()).hexdigest(),
        "rows": int(len(frame)),
        "columns": columns,
        "has_target": has_target,
        "target_column": target_column,
        "target_distribution": target_distribution,
        "has_group_column": has_group,
        "group_column": group_column,
        "unique_groups": int(frame[group_column].nunique()) if has_group else 0,
        "duplicate_rows": duplicate_rows,
        "missing_by_column": missing_by_column,
        "outliers": outliers,
        "valid_for_supervised_training": bool(has_target and has_group and not issues),
        "issues": issues,
    }


def validate_paired_multimodal_dataset(
    csv_path: Path,
    image_column: str = "image_path",
    sample_id_column: str = "Sample_ID",
    target_column: str = "Deficiency_Category",
    base_dir: Path | None = None,
):
    """Validate paired image + structured soil records sharing a common sample identifier."""
    csv_path = Path(csv_path)
    if not csv_path.is_file():
        raise FileNotFoundError(f"Paired dataset manifest not found: {csv_path}")

    frame = pd.read_csv(csv_path)
    missing_cols = [
        col for col in (sample_id_column, image_column, target_column) if col not in frame.columns
    ]
    if missing_cols:
        raise ValueError(f"Paired dataset is missing required columns: {missing_cols}")

    root = Path(base_dir) if base_dir else csv_path.parent
    missing_images = []
    for raw_path in frame[image_column].astype(str):
        candidate = Path(raw_path)
        if not candidate.is_absolute():
            candidate = root / candidate
        if not candidate.is_file():
            missing_images.append(raw_path)

    return {
        "csv_path": str(csv_path),
        "rows": int(len(frame)),
        "unique_sample_ids": int(frame[sample_id_column].astype(str).nunique()),
        "missing_images_count": len(missing_images),
        "target_distribution": frame[target_column].astype(str).value_counts().to_dict(),
        "valid": len(missing_images) == 0 and len(frame) >= 20,
    }


def main():
    parser = argparse.ArgumentParser(description="Validate soil image or structured datasets.")
    parser.add_argument("--image-dataset", type=Path)
    parser.add_argument("--csv", type=Path)
    parser.add_argument("--target", default="Deficiency_Category")
    parser.add_argument("--group-column", default="Sample_ID")
    args = parser.parse_args()

    report = {}
    if args.image_dataset:
        report["image_dataset"] = audit_image_dataset(args.image_dataset)
    if args.csv:
        report["structured_dataset"] = validate_structured_dataset(
            args.csv,
            target_column=args.target,
            group_column=args.group_column,
        )
    if not report:
        raise SystemExit("Provide --image-dataset and/or --csv.")
    print(json.dumps(report, indent=2))


if __name__ == "__main__":
    main()
