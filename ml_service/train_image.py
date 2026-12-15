import argparse
import hashlib
import json
import random
import sys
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
    top_k_accuracy_score,
)
from torch import nn
from torch.utils.data import DataLoader, WeightedRandomSampler
from torchvision import datasets, transforms

from ml_service.dataset_validation import validate_dataset_manifest
from ml_service.image_architectures import (
    SUPPORTED_IMAGE_ARCHITECTURES,
    build_image_model,
    configure_backbone_grad,
    image_classifier_head,
)

NORMALIZE = transforms.Normalize(
    mean=[0.485, 0.456, 0.406],
    std=[0.229, 0.224, 0.225],
)


def _replace_with_retry(source: Path, destination: Path, attempts: int = 10) -> None:
    """Replace destination with brief backoff for transient Windows Defender locks."""
    last_error = None
    for attempt in range(attempts):
        try:
            source.replace(destination)
            return
        except PermissionError as exc:
            last_error = exc
            time.sleep(0.25 * (attempt + 1))
    raise last_error


def inverse_frequency_class_weights(class_counts, mode="inverse"):
    """Compute class weights for imbalanced image datasets."""
    if not class_counts or any(count < 1 for count in class_counts):
        raise ValueError("Each image class must contain at least one training sample.")

    if mode == "none":
        return torch.ones(len(class_counts), dtype=torch.float32)

    sample_count = sum(class_counts)
    class_count = len(class_counts)
    raw = [sample_count / (class_count * count) for count in class_counts]
    if mode == "sqrt":
        raw = [weight**0.5 for weight in raw]
        mean_weight = sum(raw) / len(raw)
        raw = [weight / mean_weight for weight in raw]
    elif mode != "inverse":
        raise ValueError(f"Unsupported class weight mode: {mode}")

    return torch.tensor(raw, dtype=torch.float32)


def fit_temperature_scaling(logits_list, labels_list):
    """Fit scalar temperature > 0 on validation logits to minimize cross-entropy NLL."""
    if not logits_list:
        return 1.0, False
    logits = torch.cat(logits_list, dim=0).float()
    labels = torch.tensor(labels_list, dtype=torch.long)
    criterion = nn.CrossEntropyLoss()
    base_nll = float(criterion(logits, labels).item())

    best_temp = 1.0
    best_nll = base_nll
    for candidate in np.linspace(0.4, 3.0, 105):
        nll = float(criterion(logits / float(candidate), labels).item())
        if nll < best_nll:
            best_nll = nll
            best_temp = float(candidate)

    return round(best_temp, 4), best_nll <= base_nll + 1e-6


def compute_roc_auc(actual, probabilities, class_count):
    """Compute macro OvR ROC-AUC when all classes are represented in ground truth."""
    unique_actual = set(actual)
    if len(unique_actual) < 2 or len(unique_actual) != class_count:
        return None
    try:
        return float(
            roc_auc_score(
                actual,
                np.asarray(probabilities, dtype=np.float64),
                multi_class="ovr",
                average="macro",
            )
        )
    except ValueError:
        return None


def compute_top_k_accuracy(actual, probabilities, k=3):
    """Compute top-k multiclass accuracy safely when k <= number of classes."""
    probs = np.asarray(probabilities, dtype=np.float64)
    if probs.ndim != 2 or probs.shape[0] == 0:
        return None
    eff_k = min(k, probs.shape[1])
    try:
        return float(
            top_k_accuracy_score(
                actual,
                probs,
                k=eff_k,
                labels=list(range(probs.shape[1])),
            )
        )
    except ValueError:
        return None


def compute_expected_calibration_error(actual, probabilities, n_bins=10):
    """Compute Expected Calibration Error (ECE) over predicted confidence bins."""
    probs = np.asarray(probabilities, dtype=np.float64)
    y_true = np.asarray(actual, dtype=np.int64)
    if probs.ndim != 2 or probs.shape[0] == 0:
        return None
    confidences = probs.max(axis=1)
    correct = (probs.argmax(axis=1) == y_true).astype(np.float64)
    bin_edges = np.linspace(0.0, 1.0, n_bins + 1)
    ece = 0.0
    for idx in range(n_bins):
        low, high = bin_edges[idx], bin_edges[idx + 1]
        if idx == 0:
            mask = (confidences >= low) & (confidences <= high)
        else:
            mask = (confidences > low) & (confidences <= high)
        if mask.any():
            ece += (mask.sum() / len(y_true)) * abs(
                float(correct[mask].mean()) - float(confidences[mask].mean())
            )
    return float(ece)


def save_training_plots(output, history, classes, matrix):
    import matplotlib

    matplotlib.use("Agg")
    import matplotlib.pyplot as plt

    epochs = [entry["epoch"] for entry in history]
    for metric, title, filename, series in (
        (
            "loss",
            "Training loss",
            "training_loss.png",
            ("train_loss",),
        ),
        (
            "loss",
            "Validation loss",
            "validation_loss.png",
            ("validation_loss",),
        ),
        (
            "accuracy",
            "Training and validation accuracy",
            "accuracy.png",
            ("train_accuracy", "validation_accuracy"),
        ),
    ):
        figure, axis = plt.subplots(figsize=(8, 5))
        for key in series:
            axis.plot(
                epochs,
                [entry[key] for entry in history],
                marker="o",
                label=key.replace("_", " "),
            )
        axis.set_xlabel("Epoch")
        axis.set_ylabel(metric.capitalize())
        axis.set_title(title)
        axis.legend()
        figure.tight_layout()
        figure.savefig(output / filename, dpi=140)
        plt.close(figure)

    figure, axis = plt.subplots(
        figsize=(max(8, len(classes) * 1.15), max(6, len(classes) * 0.9))
    )
    image = axis.imshow(matrix, cmap="Blues")
    figure.colorbar(image, ax=axis, label="Image count")
    axis.set(
        xticks=np.arange(len(classes)),
        yticks=np.arange(len(classes)),
        xticklabels=classes,
        yticklabels=classes,
        xlabel="Predicted label",
        ylabel="True label",
        title="Held-out test confusion matrix",
    )
    plt.setp(axis.get_xticklabels(), rotation=35, ha="right", rotation_mode="anchor")
    threshold = matrix.max() / 2 if matrix.size else 0
    for row in range(matrix.shape[0]):
        for column in range(matrix.shape[1]):
            axis.text(
                column,
                row,
                str(matrix[row, column]),
                ha="center",
                va="center",
                color="white" if matrix[row, column] > threshold else "black",
            )
    figure.tight_layout()
    figure.savefig(output / "confusion_matrix.png", dpi=140)
    plt.close(figure)


def parse_args():
    parser = argparse.ArgumentParser(
        description="Train and evaluate a supported CNN on curated soil-image labels."
    )
    parser.add_argument("--dataset", type=Path, default=Path("data/curated"))
    parser.add_argument(
        "--output",
        type=Path,
        default=Path("data/ml/models/image-candidate-run"),
        help="Candidate output directory; the active image model is never overwritten by default.",
    )
    parser.add_argument("--target", default="source_dataset_soil_label")
    parser.add_argument("--training-scope", required=True)
    parser.add_argument(
        "--architecture",
        choices=SUPPORTED_IMAGE_ARCHITECTURES,
        default="resnet50",
    )
    parser.add_argument("--image-size", type=int, default=224)
    parser.add_argument("--epochs", type=int, default=12)
    parser.add_argument("--batch-size", type=int, default=16)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--patience", type=int, default=5)
    parser.add_argument("--min-delta", type=float, default=0.0005)
    parser.add_argument("--pretrained-imagenet", action="store_true")
    parser.add_argument(
        "--freeze-backbone",
        action="store_true",
        help="Train only the final classifier layer (requires pretrained weights).",
    )
    parser.add_argument(
        "--unfreeze-strategy",
        choices=("frozen", "partial", "full"),
        default=None,
        help="Backbone fine-tuning scope (default: frozen if --freeze-backbone else partial).",
    )
    parser.add_argument(
        "--class-weight-mode",
        choices=("inverse", "sqrt", "none"),
        default="inverse",
    )
    parser.add_argument("--weighted-sampler", action="store_true")
    parser.add_argument("--label-smoothing", type=float, default=0.05)
    parser.add_argument(
        "--selection-metric",
        choices=("macro_f1", "loss"),
        default="macro_f1",
    )
    parser.add_argument("--calibrate-temperature", action="store_true")
    parser.add_argument("--uncertainty-threshold", type=float, default=0.45)
    parser.add_argument("--backbone-lr", type=float, default=1.5e-4)
    parser.add_argument("--head-lr", type=float, default=None)
    parser.add_argument("--weight-decay", type=float, default=2e-4)
    parser.add_argument(
        "--resume",
        type=Path,
        help="Resume from a last_checkpoint.pth created by this trainer.",
    )
    parser.add_argument(
        "--model-version",
        help="Explicit candidate version label; defaults to <architecture>-candidate-v2.",
    )
    return parser.parse_args()


def main():
    args = parse_args()
    if (
        args.epochs < 1
        or args.batch_size < 1
        or args.image_size < 32
        or args.image_size > 1024
        or args.patience < 1
        or args.min_delta < 0
        or not (0.0 <= args.label_smoothing < 0.5)
        or not (0.0 <= args.uncertainty_threshold < 1.0)
    ):
        raise SystemExit(
            "Epochs, batch size, image size, patience, label-smoothing, and uncertainty-threshold must be valid."
        )
    strategy = args.unfreeze_strategy or ("frozen" if args.freeze_backbone else "partial")
    if strategy == "frozen" and not args.pretrained_imagenet:
        raise SystemExit("--freeze-backbone / frozen strategy requires --pretrained-imagenet.")

    random.seed(args.seed)
    np.random.seed(args.seed)
    torch.manual_seed(args.seed)
    if not torch.cuda.is_available():
        torch.set_num_threads(min(8, torch.get_num_threads()))
    if torch.cuda.is_available():
        torch.cuda.manual_seed_all(args.seed)
    if hasattr(torch.backends, "cudnn"):
        torch.backends.cudnn.benchmark = False
        torch.backends.cudnn.deterministic = True
    device = torch.device("cuda" if torch.cuda.is_available() else "cpu")
    image_size = (args.image_size, args.image_size)
    image_transform = transforms.Compose(
        [
            transforms.Resize(image_size),
            transforms.RandomHorizontalFlip(),
            transforms.RandomVerticalFlip(p=0.3),
            transforms.RandomAffine(degrees=15, translate=(0.05, 0.05), scale=(0.94, 1.06)),
            transforms.ColorJitter(brightness=0.08, contrast=0.08, saturation=0.06),
            transforms.ToTensor(),
            NORMALIZE,
        ]
    )
    eval_transform = transforms.Compose(
        [
            transforms.Resize(image_size),
            transforms.ToTensor(),
            NORMALIZE,
        ]
    )
    train_data = datasets.ImageFolder(args.dataset / "train", image_transform)
    validation_data = datasets.ImageFolder(
        args.dataset / "validation", eval_transform
    )
    test_data = datasets.ImageFolder(args.dataset / "test", eval_transform)
    manifest_path = args.dataset / "manifest.csv"
    if not manifest_path.is_file():
        raise SystemExit("Curated dataset manifest.csv is required for provenance.")
    manifest = pd.read_csv(manifest_path)
    try:
        validate_dataset_manifest(
            manifest,
            args.dataset,
            {
                "train": [sample_path for sample_path, _ in train_data.samples],
                "validation": [
                    sample_path for sample_path, _ in validation_data.samples
                ],
                "test": [sample_path for sample_path, _ in test_data.samples],
            },
        )
    except ValueError as error:
        raise SystemExit(str(error)) from error
    classes = train_data.classes
    if not set(manifest["label"].astype(str)).issuperset(classes):
        raise SystemExit("Training classes are missing from the curated manifest.")
    dataset_sources = (
        manifest[
            ["source_id", "source_name", "source_url", "license", "attribution"]
        ]
        .drop_duplicates()
        .to_dict(orient="records")
    )
    if len(classes) < 2:
        raise SystemExit("At least two training classes are required.")
    for split_name, dataset in (
        ("validation", validation_data),
        ("test", test_data),
    ):
        if dataset.classes != classes:
            raise SystemExit(f"{split_name} classes do not match training classes.")
    if not validation_data or not test_data:
        raise SystemExit("Validation and test splits must both contain images.")

    class_counts = {
        split_name: {
            class_name: sum(label == index for _, label in dataset.samples)
            for index, class_name in enumerate(classes)
        }
        for split_name, dataset in (
            ("train", train_data),
            ("validation", validation_data),
            ("test", test_data),
        )
    }
    original_rows = manifest.loc[manifest["augmentation"] == "none"]
    original_class_counts = {
        split_name: {
            class_name: int(
                (
                    (original_rows["split"] == split_name)
                    & (original_rows["label"] == class_name)
                ).sum()
            )
            for class_name in classes
        }
        for split_name in ("train", "validation", "test")
    }
    if any(count < 2 for count in class_counts["train"].values()):
        raise SystemExit("Each training class needs at least two curated images.")
    if any(count < 1 for count in class_counts["validation"].values()):
        raise SystemExit("Each class needs at least one validation image.")
    if any(count < 1 for count in class_counts["test"].values()):
        raise SystemExit("Each class needs at least one held-out test image.")

    uncertain_training_classes = [
        class_name
        for class_name, count in original_class_counts["train"].items()
        if count < 20
    ]
    if uncertain_training_classes:
        print(
            "WARNING: fewer than 20 independent training images for classes: "
            f"{', '.join(uncertain_training_classes)}; results are exploratory.",
            file=sys.stderr,
        )
    uncertain_test_classes = [
        class_name
        for class_name, count in class_counts["test"].items()
        if count < 20
    ]
    if uncertain_test_classes:
        print(
            "WARNING: test metrics are statistically uncertain for classes with "
            f"fewer than 20 examples: {', '.join(uncertain_test_classes)}.",
            file=sys.stderr,
        )

    training_class_counts = [
        sum(label == index for _, label in train_data.samples)
        for index in range(len(classes))
    ]
    generator = torch.Generator().manual_seed(args.seed)
    sampler = None
    shuffle_train = True
    if args.weighted_sampler:
        per_class_sample_weight = [
            1.0 / (count**0.75) for count in training_class_counts
        ]
        sample_weights = [per_class_sample_weight[label] for _, label in train_data.samples]
        sampler = WeightedRandomSampler(
            weights=sample_weights,
            num_samples=len(sample_weights),
            replacement=True,
            generator=generator,
        )
        shuffle_train = False

    loaders = {
        "train": DataLoader(
            train_data,
            batch_size=args.batch_size,
            shuffle=shuffle_train,
            sampler=sampler,
            generator=generator if shuffle_train else None,
            num_workers=0,
            pin_memory=device.type == "cuda",
        ),
        "validation": DataLoader(
            validation_data,
            batch_size=args.batch_size,
            shuffle=False,
            num_workers=0,
            pin_memory=device.type == "cuda",
        ),
        "test": DataLoader(
            test_data,
            batch_size=args.batch_size,
            shuffle=False,
            num_workers=0,
            pin_memory=device.type == "cuda",
        ),
    }

    model = build_image_model(
        args.architecture,
        len(classes),
        pretrained=args.pretrained_imagenet,
    )
    head = image_classifier_head(model, args.architecture)
    backbone_params, head_params = configure_backbone_grad(
        model, args.architecture, strategy
    )
    model.to(device)
    param_groups = []
    if backbone_params:
        param_groups.append({"params": backbone_params, "lr": args.backbone_lr})
    head_lr = (
        args.head_lr
        if args.head_lr is not None
        else (1e-3 if strategy == "frozen" else 5e-4)
    )
    param_groups.append({"params": head_params, "lr": head_lr})
    optimizer = torch.optim.AdamW(param_groups, weight_decay=args.weight_decay)

    loss_weights = inverse_frequency_class_weights(
        training_class_counts,
        mode=args.class_weight_mode,
    ).to(device)
    loss_function = nn.CrossEntropyLoss(
        weight=loss_weights,
        label_smoothing=args.label_smoothing,
    )
    scheduler = torch.optim.lr_scheduler.ReduceLROnPlateau(
        optimizer,
        mode="min",
        factor=0.5,
        patience=2,
        min_lr=1e-6,
    )
    best_validation_score = float("-inf")
    best_validation_loss = float("inf")
    early_stopping_best_loss = float("inf")
    best_state = None
    best_epoch = 0
    epochs_without_improvement = 0
    history = []
    args.output.mkdir(parents=True, exist_ok=True)
    checkpoint_path = args.output / "best_checkpoint.pth"
    last_checkpoint_path = args.output / "last_checkpoint.pth"

    if args.resume:
        if not args.resume.is_file():
            raise SystemExit(f"Resume checkpoint does not exist: {args.resume}")
        resume_state = torch.load(args.resume, map_location=device, weights_only=True)
        if (
            resume_state.get("architecture") != args.architecture
            or resume_state.get("classes") != classes
            or resume_state.get("seed") != args.seed
        ):
            raise SystemExit(
                "Resume checkpoint architecture, classes, or seed do not match."
            )
        model.load_state_dict(resume_state["model_state_dict"])
        optimizer.load_state_dict(resume_state["optimizer_state_dict"])
        scheduler.load_state_dict(resume_state["scheduler_state_dict"])
        best_state = resume_state.get("best_model_state_dict")
        best_validation_loss = resume_state["best_validation_loss"]
        best_validation_score = resume_state.get("best_validation_score", -best_validation_loss)
        early_stopping_best_loss = resume_state["early_stopping_best_loss"]
        best_epoch = resume_state["best_epoch"]
        epochs_without_improvement = resume_state["epochs_without_improvement"]
        history = resume_state["history"]
        start_epoch = resume_state["epoch"]
    else:
        start_epoch = 0

    if start_epoch >= args.epochs:
        raise SystemExit("The resume checkpoint has already reached the epoch limit.")

    for epoch in range(start_epoch, args.epochs):
        model.train()
        if strategy == "frozen":
            model.eval()
            head.train()
        train_loss = 0.0
        train_correct = 0
        train_count = 0
        for inputs, labels in loaders["train"]:
            inputs, labels = inputs.to(device), labels.to(device)
            optimizer.zero_grad(set_to_none=True)
            outputs = model(inputs)
            loss = loss_function(outputs, labels)
            loss.backward()
            torch.nn.utils.clip_grad_norm_(model.parameters(), max_norm=2.0)
            optimizer.step()
            train_loss += loss.item() * len(labels)
            train_correct += int((outputs.argmax(dim=1) == labels).sum().item())
            train_count += len(labels)
        train_loss /= max(train_count, 1)
        train_accuracy = train_correct / max(train_count, 1)

        model.eval()
        validation_loss = 0.0
        validation_actual = []
        validation_predicted = []
        with torch.inference_mode():
            for inputs, labels in loaders["validation"]:
                inputs, labels = inputs.to(device), labels.to(device)
                outputs = model(inputs)
                validation_loss += loss_function(outputs, labels).item() * len(labels)
                validation_predicted.extend(outputs.argmax(dim=1).cpu().tolist())
                validation_actual.extend(labels.cpu().tolist())
        validation_loss /= max(len(validation_actual), 1)
        validation_accuracy = accuracy_score(validation_actual, validation_predicted)
        validation_macro_f1 = float(
            f1_score(
                validation_actual,
                validation_predicted,
                labels=list(range(len(classes))),
                average="macro",
                zero_division=0,
            )
        )
        scheduler.step(validation_loss)

        current_score = (
            validation_macro_f1 if args.selection_metric == "macro_f1" else -validation_loss
        )
        improved_model = (
            current_score > best_validation_score + 1e-6
            or (
                abs(current_score - best_validation_score) <= 1e-6
                and validation_loss < best_validation_loss
            )
        )
        if improved_model:
            best_validation_score = current_score
            best_validation_loss = validation_loss
            best_epoch = epoch + 1
            best_state = {
                name: value.detach().cpu().clone()
                for name, value in model.state_dict().items()
            }
        if validation_loss < early_stopping_best_loss - args.min_delta or improved_model:
            early_stopping_best_loss = min(early_stopping_best_loss, validation_loss)
            epochs_without_improvement = 0
        else:
            epochs_without_improvement += 1

        history.append(
            {
                "epoch": epoch + 1,
                "train_loss": train_loss,
                "validation_loss": validation_loss,
                "train_accuracy": train_accuracy,
                "validation_accuracy": validation_accuracy,
                "validation_macro_f1": validation_macro_f1,
            }
        )
        checkpoint = {
            "architecture": args.architecture,
            "epoch": epoch + 1,
            "model_state_dict": {
                name: value.detach().cpu().clone()
                for name, value in model.state_dict().items()
            },
            "best_model_state_dict": best_state,
            "optimizer_state_dict": optimizer.state_dict(),
            "scheduler_state_dict": scheduler.state_dict(),
            "best_validation_loss": best_validation_loss,
            "best_validation_score": best_validation_score,
            "early_stopping_best_loss": early_stopping_best_loss,
            "best_epoch": best_epoch,
            "epochs_without_improvement": epochs_without_improvement,
            "seed": args.seed,
            "classes": classes,
            "history": history,
        }
        checkpoint_temporary = last_checkpoint_path.with_suffix(".tmp")
        torch.save(checkpoint, checkpoint_temporary)
        _replace_with_retry(checkpoint_temporary, last_checkpoint_path)
        if best_epoch == epoch + 1:
            best_checkpoint = {
                **checkpoint,
                "model_state_dict": best_state,
            }
            checkpoint_temporary = checkpoint_path.with_suffix(".tmp")
            torch.save(best_checkpoint, checkpoint_temporary)
            _replace_with_retry(checkpoint_temporary, checkpoint_path)
        print(
            f"epoch={epoch + 1}/{args.epochs} "
            f"train_loss={train_loss:.4f} "
            f"validation_loss={validation_loss:.4f} "
            f"train_accuracy={train_accuracy:.4f} "
            f"validation_accuracy={validation_accuracy:.4f} "
            f"validation_macro_f1={validation_macro_f1:.4f} "
            f"learning_rate={optimizer.param_groups[-1]['lr']:.2g}"
        )
        if epochs_without_improvement >= args.patience:
            print(f"early_stopping=patience_{args.patience}")
            break

    if best_state is None:
        raise RuntimeError("Training did not produce a validation checkpoint.")
    model.load_state_dict(best_state)
    model.eval()

    temperature = 1.0
    probabilities_calibrated = False
    if args.calibrate_temperature:
        val_logits = []
        val_labels = []
        with torch.inference_mode():
            for inputs, labels in loaders["validation"]:
                inputs = inputs.to(device)
                val_logits.append(model(inputs).cpu())
                val_labels.extend(labels.tolist())
        temperature, probabilities_calibrated = fit_temperature_scaling(
            val_logits, val_labels
        )

    actual = []
    predicted = []
    test_probabilities = []
    inference_seconds = 0.0
    with torch.inference_mode():
        for inputs, labels in loaders["test"]:
            inputs = inputs.to(device)
            if device.type == "cuda":
                torch.cuda.synchronize(device)
            inference_started = time.perf_counter()
            outputs = model(inputs)
            if device.type == "cuda":
                torch.cuda.synchronize(device)
            inference_seconds += time.perf_counter() - inference_started
            probs = torch.softmax(outputs / temperature, dim=1)
            test_probabilities.extend(probs.cpu().tolist())
            predicted.extend(probs.argmax(dim=1).cpu().tolist())
            actual.extend(labels.tolist())
    inference_time_ms_per_image = (
        inference_seconds * 1000 / max(len(test_data), 1)
    )

    report = classification_report(
        actual,
        predicted,
        labels=list(range(len(classes))),
        target_names=classes,
        output_dict=True,
        zero_division=0,
    )
    weighted_f1 = f1_score(actual, predicted, average="weighted")
    macro_precision = precision_score(
        actual,
        predicted,
        labels=list(range(len(classes))),
        average="macro",
        zero_division=0,
    )
    macro_recall = recall_score(
        actual,
        predicted,
        labels=list(range(len(classes))),
        average="macro",
        zero_division=0,
    )
    roc_auc_macro = compute_roc_auc(actual, test_probabilities, len(classes))
    top_3_acc = compute_top_k_accuracy(actual, test_probabilities, k=3)
    ece_score = compute_expected_calibration_error(actual, test_probabilities)
    matrix = confusion_matrix(actual, predicted, labels=list(range(len(classes))))
    model_path = args.output / "model.pth"
    model_temporary = model_path.with_suffix(".tmp")
    torch.save(model.state_dict(), model_temporary)
    _replace_with_retry(model_temporary, model_path)
    (args.output / "classification_report.json").write_text(
        json.dumps(report, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
    (args.output / "classification_report.txt").write_text(
        classification_report(
            actual,
            predicted,
            labels=list(range(len(classes))),
            target_names=classes,
            zero_division=0,
        )
        + "\n",
        encoding="utf-8",
    )
    pd.DataFrame(matrix, index=classes, columns=classes).to_csv(
        args.output / "confusion_matrix.csv",
        index_label="actual/predicted",
    )
    (args.output / "training_history.json").write_text(
        json.dumps(history, indent=2) + "\n",
        encoding="utf-8",
    )
    save_training_plots(args.output, history, classes, matrix)
    manifest_digest = hashlib.sha256(manifest_path.read_bytes()).hexdigest()
    model_size_bytes = model_path.stat().st_size
    metadata = {
        "task": "classification",
        "architecture": args.architecture,
        "target": args.target,
        "classes": classes,
        "class_to_idx": train_data.class_to_idx,
        "model_version": args.model_version
        or f"{args.architecture}-candidate-v2",
        "dataset_version": f"sha256:{manifest_digest}",
        "training_scope": args.training_scope,
        "dataset_sources": dataset_sources,
        "label_provenance": "source dataset folders; see dataset_sources",
        "input_size": list(image_size),
        "normalization": {
            "mean": [0.485, 0.456, 0.406],
            "std": [0.229, 0.224, 0.225],
        },
        "pretrained_imagenet": args.pretrained_imagenet,
        "unfreeze_strategy": strategy,
        "loss": f"{args.class_weight_mode}-weighted cross entropy (label_smoothing={args.label_smoothing})",
        "class_weights": {
            class_name: float(loss_weights[index].item())
            for index, class_name in enumerate(classes)
        },
        "temperature": temperature,
        "probabilities_calibrated": probabilities_calibrated,
        "uncertainty_threshold": args.uncertainty_threshold,
        "split": {
            "strategy": (
                "curated SHA-256 deduplication and perceptual source-group "
                "train/validation/test manifest"
            ),
            "grouping_key": "source_group",
            "curation_split_is_deterministic": True,
        },
        "class_counts": class_counts,
        "original_class_counts": original_class_counts,
        "training": {
            "epochs_configured": args.epochs,
            "epochs_completed": epoch + 1,
            "best_epoch": best_epoch,
            "selection_metric": args.selection_metric,
            "early_stopping_patience": args.patience,
            "early_stopping_min_delta": args.min_delta,
            "scheduler": "ReduceLROnPlateau(factor=0.5, patience=2, min_lr=1e-6)",
            "weighted_sampler": args.weighted_sampler,
            "seed": args.seed,
            "batch_size": args.batch_size,
            "image_size": list(image_size),
            "augmentation": "curated training-only flip/rotation plus training-only flip, affine, and color jitter",
            "checkpoint_file": checkpoint_path.name,
            "resume_checkpoint_file": last_checkpoint_path.name,
            "device": str(device),
            "cpu_threads": torch.get_num_threads() if device.type == "cpu" else None,
        },
        "metrics": {
            "accuracy": float(accuracy_score(actual, predicted)),
            "balanced_accuracy": float(balanced_accuracy_score(actual, predicted)),
            "macro_precision": float(macro_precision),
            "macro_recall": float(macro_recall),
            "macro_f1": float(f1_score(actual, predicted, average="macro")),
            "weighted_f1": float(weighted_f1),
            "roc_auc_ovr_macro": roc_auc_macro,
            "top_3_accuracy": top_3_acc,
            "expected_calibration_error": ece_score,
            "per_image_inference_ms": float(inference_time_ms_per_image),
            "model_size_bytes": model_size_bytes,
            "test_support_uncertain_classes": uncertain_test_classes,
            "per_class": report,
            "classification_report": report,
            "confusion_matrix": matrix.tolist(),
        },
        "hybrid_compatible": False,
    }
    (args.output / "metadata.json").write_text(
        json.dumps(metadata, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
    print(
        json.dumps(
            {
                "architecture": args.architecture,
                "model_version": metadata["model_version"],
                "metrics": metadata["metrics"],
                "artifacts": [
                    checkpoint_path.name,
                    last_checkpoint_path.name,
                    model_path.name,
                    "classification_report.json",
                    "classification_report.txt",
                    "confusion_matrix.csv",
                    "confusion_matrix.png",
                    "training_history.json",
                    "training_loss.png",
                    "validation_loss.png",
                    "accuracy.png",
                ],
            },
            indent=2,
        )
    )


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, KeyError, RuntimeError) as error:
        print(f"Image model training failed: {error}", file=sys.stderr)
        raise SystemExit(1) from error
