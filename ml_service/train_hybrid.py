import argparse
import json
import sys
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from PIL import Image
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import (
    accuracy_score,
    balanced_accuracy_score,
    confusion_matrix,
    f1_score,
    log_loss,
)
from sklearn.model_selection import StratifiedGroupKFold

from ml_service.dataset_validation import validate_paired_multimodal_dataset
from ml_service.explainability import predict_image
from ml_service.models import load_image_artifact, load_tabular_artifact


def extract_image_probabilities(image_model, image_metadata, image_paths, base_dir):
    probs = []
    for raw_path in image_paths:
        img_path = Path(raw_path)
        if not img_path.is_absolute():
            img_path = base_dir / img_path
        with Image.open(img_path) as img:
            rgb = img.convert("RGB")
            probs.append(predict_image(image_model, rgb, image_metadata))
    return np.asarray(probs, dtype=np.float64)


def evaluate_predictions(actual, probabilities, classes):
    preds = [classes[int(idx)] for idx in np.argmax(probabilities, axis=1)]
    return {
        "accuracy": float(accuracy_score(actual, preds)),
        "balanced_accuracy": float(balanced_accuracy_score(actual, preds)),
        "macro_f1": float(f1_score(actual, preds, average="macro", zero_division=0)),
        "log_loss": float(log_loss(actual, probabilities, labels=classes)),
        "confusion_matrix": confusion_matrix(actual, preds, labels=classes).tolist(),
    }


def train_hybrid_fusion(
    csv_path: Path,
    target_column: str,
    group_column: str,
    image_column: str,
    output_dir: Path,
    seed: int = 42,
):
    """Train and evaluate a late-fusion meta-classifier on paired image + tabular records."""
    image_artifact = load_image_artifact()
    tabular_artifact = load_tabular_artifact()
    if image_artifact is None or tabular_artifact is None:
        raise RuntimeError(
            "Both a trained image model and a trained tabular deficiency model must be available."
        )

    image_model, image_metadata = image_artifact
    tabular_model, tabular_metadata = tabular_artifact
    if image_metadata.get("target") != target_column or tabular_metadata.get("target") != target_column:
        raise ValueError(
            f"Image target ({image_metadata.get('target')}) and tabular target "
            f"({tabular_metadata.get('target')}) must match '{target_column}' for unified fusion."
        )

    audit = validate_paired_multimodal_dataset(
        csv_path,
        image_column=image_column,
        sample_id_column=group_column,
        target_column=target_column,
    )
    if not audit["valid"]:
        raise ValueError("Paired dataset failed validation (missing images or insufficient rows).")

    frame = pd.read_csv(csv_path)
    feature_names = tabular_metadata["feature_names"]
    missing_features = [f for f in feature_names if f not in frame.columns]
    if missing_features:
        raise ValueError(f"Paired dataset is missing tabular features: {missing_features}")

    labels = frame[target_column].astype(str).str.strip()
    groups = frame[group_column].astype(str).str.strip()
    classes = sorted(tabular_metadata["classes"])

    splitter = StratifiedGroupKFold(n_splits=5, shuffle=True, random_state=seed)
    dev_idx, test_idx = next(splitter.split(frame, labels, groups))
    if set(groups.iloc[dev_idx]) & set(groups.iloc[test_idx]):
        raise RuntimeError("Sample leakage detected across fusion train/test split.")

    base_dir = csv_path.parent
    image_probs = extract_image_probabilities(
        image_model, image_metadata, frame[image_column].astype(str).tolist(), base_dir
    )
    tabular_probs = np.asarray(
        tabular_model.predict_proba(frame[feature_names]), dtype=np.float64
    )
    fusion_features = np.hstack([image_probs, tabular_probs])

    meta_model = LogisticRegression(max_iter=1000, class_weight="balanced", random_state=seed)
    meta_model.fit(fusion_features[dev_idx], labels.iloc[dev_idx])
    fusion_test_probs = meta_model.predict_proba(fusion_features[test_idx])

    y_test = labels.iloc[test_idx].tolist()
    image_metrics = evaluate_predictions(y_test, image_probs[test_idx], image_metadata["classes"])
    tabular_metrics = evaluate_predictions(y_test, tabular_probs[test_idx], classes)
    fusion_metrics = evaluate_predictions(y_test, fusion_test_probs, list(meta_model.classes_))

    improves = fusion_metrics["macro_f1"] > max(
        image_metrics["macro_f1"], tabular_metrics["macro_f1"]
    )

    output_dir.mkdir(parents=True, exist_ok=True)
    joblib.dump(meta_model, output_dir / "model.joblib")
    metadata = {
        "task": "multimodal_late_fusion",
        "strategy": "stacked_probability_logistic_regression",
        "target": target_column,
        "classes": [str(c) for c in meta_model.classes_],
        "model_version": "late-fusion-logreg-v1",
        "image_model_version": image_metadata.get("model_version"),
        "tabular_model_version": tabular_metadata.get("model_version"),
        "paired_rows": int(len(frame)),
        "unique_samples": int(groups.nunique()),
        "comparison": {
            "image_only": image_metrics,
            "structured_only": tabular_metrics,
            "fusion": fusion_metrics,
        },
        "hybrid_improves_over_single_modalities": improves,
        "probabilities_calibrated": bool(
            image_metadata.get("probabilities_calibrated")
            and tabular_metadata.get("probabilities_calibrated")
        ),
    }
    (output_dir / "metadata.json").write_text(
        json.dumps(metadata, indent=2) + "\n", encoding="utf-8"
    )
    return metadata


def main():
    parser = argparse.ArgumentParser(description="Train late-fusion multimodal classifier.")
    parser.add_argument("--csv", required=True, type=Path)
    parser.add_argument("--target", default="Deficiency_Category")
    parser.add_argument("--group-column", default="Sample_ID")
    parser.add_argument("--image-column", default="image_path")
    parser.add_argument("--output", type=Path, default=Path("data/ml/models/hybrid"))
    parser.add_argument("--seed", type=int, default=42)
    args = parser.parse_args()

    result = train_hybrid_fusion(
        args.csv,
        args.target,
        args.group_column,
        args.image_column,
        args.output,
        args.seed,
    )
    print(json.dumps(result, indent=2))


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, RuntimeError) as error:
        print(f"Hybrid fusion training failed: {error}", file=sys.stderr)
        raise SystemExit(1) from error
