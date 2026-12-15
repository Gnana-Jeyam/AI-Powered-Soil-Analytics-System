import argparse
import hashlib
import json
import time
from pathlib import Path

import numpy as np
import pandas as pd
import torch
from sklearn.metrics import (
    accuracy_score,
    balanced_accuracy_score,
    classification_report,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
    roc_auc_score,
)
from torch.utils.data import DataLoader
from torchvision import datasets

from ml_service.explainability import image_transform
from ml_service.image_architectures import (
    SUPPORTED_IMAGE_ARCHITECTURES,
    build_image_model,
)


def load_candidate(directory):
    directory = Path(directory)
    metadata_path = directory / "metadata.json"
    model_path = directory / "model.pth"
    if not metadata_path.is_file() or not model_path.is_file():
        raise ValueError(f"{directory} must contain metadata.json and model.pth.")

    metadata = json.loads(metadata_path.read_text(encoding="utf-8"))
    architecture = metadata.get("architecture")
    classes = metadata.get("classes")
    if (
        metadata.get("task") != "classification"
        or metadata.get("target") != "soil_type"
        or architecture not in SUPPORTED_IMAGE_ARCHITECTURES
        or not isinstance(classes, list)
        or len(classes) < 2
        or len(classes) != len(set(classes))
    ):
        raise ValueError(f"{metadata_path} is not a supported soil-type model.")

    model = build_image_model(architecture, len(classes))
    model.load_state_dict(
        torch.load(model_path, map_location="cpu", weights_only=True)
    )
    model.eval()
    return {
        "name": directory.name,
        "path": str(directory),
        "model": model,
        "metadata": metadata,
        "model_size_bytes": model_path.stat().st_size,
    }


def evaluate_model(candidate, split_directory, device, batch_size):
    metadata = candidate["metadata"]
    dataset = datasets.ImageFolder(
        split_directory,
        transform=image_transform(metadata),
    )
    classes = metadata["classes"]
    if dataset.classes != classes:
        raise ValueError(
            f"{candidate['name']} class mapping does not match the dataset split."
        )
    loader = DataLoader(
        dataset,
        batch_size=batch_size,
        shuffle=False,
        num_workers=0,
        pin_memory=device.type == "cuda",
    )
    model = candidate["model"].to(device)
    temperature = float(metadata.get("temperature", 1.0) or 1.0)
    if temperature <= 0:
        temperature = 1.0
    actual = []
    predicted = []
    probabilities = []
    inference_seconds = 0.0
    with torch.inference_mode():
        for inputs, labels in loader:
            inputs = inputs.to(device)
            if device.type == "cuda":
                torch.cuda.synchronize(device)
            started = time.perf_counter()
            outputs = model(inputs)
            if device.type == "cuda":
                torch.cuda.synchronize(device)
            inference_seconds += time.perf_counter() - started
            probs = torch.softmax(outputs / temperature, dim=1)
            probabilities.extend(probs.cpu().tolist())
            actual.extend(labels.tolist())
            predicted.extend(probs.argmax(dim=1).cpu().tolist())

    labels = list(range(len(classes)))
    support = np.bincount(actual, minlength=len(classes))
    roc_auc = None
    if len(set(actual)) == len(classes):
        try:
            roc_auc = float(
                roc_auc_score(
                    actual,
                    np.asarray(probabilities, dtype=np.float64),
                    multi_class="ovr",
                    average="macro",
                )
            )
        except ValueError:
            roc_auc = None
    return {
        "image_count": len(dataset),
        "accuracy": float(accuracy_score(actual, predicted)),
        "balanced_accuracy": float(balanced_accuracy_score(actual, predicted)),
        "macro_precision": float(
            precision_score(
                actual,
                predicted,
                labels=labels,
                average="macro",
                zero_division=0,
            )
        ),
        "macro_recall": float(
            recall_score(
                actual,
                predicted,
                labels=labels,
                average="macro",
                zero_division=0,
            )
        ),
        "macro_f1": float(
            f1_score(
                actual,
                predicted,
                labels=labels,
                average="macro",
                zero_division=0,
            )
        ),
        "weighted_f1": float(f1_score(actual, predicted, average="weighted")),
        "roc_auc_ovr_macro": roc_auc,
        "per_image_inference_ms": inference_seconds * 1000 / max(len(dataset), 1),
        "class_support": {
            class_name: int(support[index])
            for index, class_name in enumerate(classes)
        },
        "uncertain_classes_below_20_test_samples": [
            class_name
            for index, class_name in enumerate(classes)
            if support[index] < 20
        ],
        "classification_report": classification_report(
            actual,
            predicted,
            labels=labels,
            target_names=classes,
            output_dict=True,
            zero_division=0,
        ),
        "confusion_matrix": confusion_matrix(
            actual,
            predicted,
            labels=labels,
        ).tolist(),
    }


def select_model(results):
    if not results:
        raise ValueError("At least one model result is required.")
    return min(
        results,
        key=lambda result: (
            -result["validation"]["macro_f1"],
            -result["validation"]["balanced_accuracy"],
            result["validation"]["per_image_inference_ms"],
            result["model_size_bytes"],
        ),
    )


def compare_models(model_directories, dataset_root, output, batch_size):
    dataset_root = Path(dataset_root)
    manifest_path = dataset_root / "manifest.csv"
    if not manifest_path.is_file():
        raise ValueError("The curated dataset manifest.csv is required.")
    manifest_digest = hashlib.sha256(manifest_path.read_bytes()).hexdigest()

    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    if device.type == "cpu":
        torch.set_num_threads(min(8, torch.get_num_threads()))
    candidates = [load_candidate(path) for path in model_directories]
    if not candidates:
        raise ValueError("At least one model directory is required.")

    results = []
    for candidate in candidates:
        version = candidate["metadata"].get("dataset_version")
        if version and version != f"sha256:{manifest_digest}":
            raise ValueError(
                f"{candidate['name']} was trained against a different dataset manifest."
            )
        candidate["model"].to(device)
        results.append(
            {
                "name": candidate["name"],
                "architecture": candidate["metadata"]["architecture"],
                "model_version": candidate["metadata"].get(
                    "model_version", "unversioned"
                ),
                "training_scope": candidate["metadata"].get("training_scope"),
                "model_size_bytes": candidate["model_size_bytes"],
                "validation": evaluate_model(
                    candidate,
                    dataset_root / "validation",
                    device,
                    batch_size,
                ),
                "test": evaluate_model(
                    candidate,
                    dataset_root / "test",
                    device,
                    batch_size,
                ),
            }
        )

    selected = select_model(results)
    report = {
        "task": "soil_type",
        "dataset_manifest_sha256": manifest_digest,
        "device": str(device),
        "model_selection_basis": (
            "Validation macro-F1, then validation balanced accuracy, then "
            "inference latency and model size. The test set is not used to select."
        ),
        "test_set_use": "Final held-out reporting only; not used for model selection.",
        "selected_by_validation": selected["name"],
        "models": results,
    }
    output = Path(output)
    output.parent.mkdir(parents=True, exist_ok=True)
    output.write_text(
        json.dumps(report, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
    markdown_path = output.with_suffix(".md")
    markdown_lines = [
        "# Soil-type model comparison",
        "",
        f"- Dataset manifest SHA-256: `{manifest_digest}`",
        f"- Evaluation device: `{device}`",
        f"- Selected by validation only: `{selected['name']}`",
        "- The test split is reserved for final reporting and was not used for model selection.",
        "",
        "| Model | Architecture | Validation macro-F1 | Validation balanced accuracy | Test accuracy | Test balanced accuracy | Test macro-F1 | Test ms/image | Size (MB) |",
        "|---|---|---:|---:|---:|---:|---:|---:|---:|",
    ]
    for result in results:
        validation = result["validation"]
        test = result["test"]
        markdown_lines.append(
            "| {name} | {architecture} | {val_f1:.4f} | {val_balanced:.4f} | "
            "{test_accuracy:.4f} | {test_balanced:.4f} | {test_f1:.4f} | "
            "{latency:.2f} | {size:.2f} |".format(
                name=result["name"],
                architecture=result["architecture"],
                val_f1=validation["macro_f1"],
                val_balanced=validation["balanced_accuracy"],
                test_accuracy=test["accuracy"],
                test_balanced=test["balanced_accuracy"],
                test_f1=test["macro_f1"],
                latency=test["per_image_inference_ms"],
                size=result["model_size_bytes"] / (1024 * 1024),
            )
        )
    markdown_lines.extend(
        [
            "",
            "Per-class test supports below 20 are reported as statistically uncertain in the JSON report.",
        ]
    )
    markdown_path.write_text("\n".join(markdown_lines) + "\n", encoding="utf-8")
    return report


def parse_args():
    parser = argparse.ArgumentParser(
        description="Compare soil-type model candidates on the same validation/test split."
    )
    parser.add_argument("--dataset", type=Path, required=True)
    parser.add_argument("--models", type=Path, nargs="+", required=True)
    parser.add_argument(
        "--output",
        type=Path,
        default=Path("data/ml/reports/soil-type-model-comparison.json"),
    )
    parser.add_argument("--batch-size", type=int, default=16)
    return parser.parse_args()


def main():
    args = parse_args()
    if args.batch_size < 1:
        raise SystemExit("Batch size must be positive.")
    report = compare_models(
        args.models,
        args.dataset,
        args.output,
        args.batch_size,
    )
    print(
        json.dumps(
            {
                "selected_by_validation": report["selected_by_validation"],
                "report": str(args.output),
                "models": [
                    {
                        "name": model["name"],
                        "validation_macro_f1": model["validation"]["macro_f1"],
                        "test_accuracy": model["test"]["accuracy"],
                        "test_macro_f1": model["test"]["macro_f1"],
                    }
                    for model in report["models"]
                ],
            },
            indent=2,
        )
    )


if __name__ == "__main__":
    main()
