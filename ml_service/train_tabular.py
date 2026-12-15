import argparse
import hashlib
import json
import sys
from pathlib import Path

import joblib
import numpy as np
import pandas as pd
from sklearn.base import clone
from sklearn.calibration import CalibratedClassifierCV
from sklearn.compose import ColumnTransformer
from sklearn.ensemble import HistGradientBoostingClassifier, RandomForestClassifier
from sklearn.frozen import FrozenEstimator
from sklearn.impute import SimpleImputer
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
from sklearn.model_selection import StratifiedGroupKFold
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import OneHotEncoder, RobustScaler

from ml_service.dataset_validation import SOIL_FEATURE_BOUNDS
from ml_service.explainability import explain_tabular_global
from ml_service.tabular_estimators import EncodedXGBClassifier


DEFICIENCY_TARGET = "Deficiency_Category"
CATEGORICAL_FEATURES = {"soilType"}
FEATURE_UNITS = {
    "nitrogen": "mg/kg",
    "phosphorus": "mg/kg",
    "potassium": "mg/kg",
    "ph": "pH",
    "moisture": "%",
    "temperature": "°C",
    "organicMatter": "%",
    "ec": "dS/m",
    "soilType": "category",
}


def parse_args():
    parser = argparse.ArgumentParser(
        description="Train an auditable gradient-boosted classifier from observed soil deficiency labels."
    )
    parser.add_argument("--csv", required=True, type=Path)
    parser.add_argument("--target", required=True)
    parser.add_argument("--group-column", required=True)
    parser.add_argument("--features", required=True)
    parser.add_argument("--output", required=True, type=Path)
    parser.add_argument("--source-id", required=True)
    parser.add_argument("--license", required=True)
    parser.add_argument("--attribution", required=True)
    parser.add_argument("--target-meaning", required=True)
    parser.add_argument(
        "--label-verification-record",
        required=True,
        type=Path,
        help="JSON evidence record for source-verified laboratory deficiency labels.",
    )
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--calibrate", action="store_true")
    parser.add_argument("--scale-features", action="store_true")
    parser.add_argument("--tune", action="store_true", help="Evaluate extra tuned GBDT hyperparameter configurations.")
    return parser.parse_args()


def sha256_file(path):
    digest = hashlib.sha256()
    with path.open("rb") as source_file:
        for chunk in iter(lambda: source_file.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def load_label_verification(path, dataset_sha256, target, group_column, features):
    verification = json.loads(path.read_text(encoding="utf-8"))
    if not isinstance(verification, dict):
        raise ValueError("The label-verification record must be a JSON object.")
    required_fields = (
        "source_reference",
        "label_definition",
        "diagnosis_method",
        "lab_method",
        "sampling_depth",
        "reviewer",
        "reviewed_at",
    )
    if (
        not isinstance(verification, dict)
        or verification.get("target_column") != target
        or verification.get("dataset_sha256") != dataset_sha256
        or verification.get("group_column") != group_column
        or any(
            not isinstance(verification.get(field), str)
            or not verification[field].strip()
            for field in required_fields
        )
    ):
        raise ValueError(
            "The label-verification record must match the dataset hash, target, "
            "group column, and document the label source and laboratory method."
        )

    feature_units = verification.get("feature_units")
    if not isinstance(feature_units, dict) or any(
        feature_units.get(feature) != FEATURE_UNITS[feature]
        for feature in features
    ):
        raise ValueError(
            "The label-verification record must specify the form's expected units "
            "for every selected feature."
        )
    return verification


def split_grouped_stratified_data(frame, labels, groups, classes, seed):
    class_group_counts = (
        pd.DataFrame({"label": labels, "group": groups})
        .drop_duplicates()
        .groupby("label")["group"]
        .nunique()
    )
    if class_group_counts.empty or class_group_counts.min() < 5:
        raise SystemExit(
            "At least five independent groups per class are required for "
            "stratified grouped train/validation/test evaluation."
        )

    outer_splitter = StratifiedGroupKFold(
        n_splits=5,
        shuffle=True,
        random_state=seed,
    )
    development_indices, test_indices = next(
        outer_splitter.split(frame, labels, groups)
    )
    development_groups = groups.iloc[development_indices]
    development_labels = labels.iloc[development_indices]
    inner_splitter = StratifiedGroupKFold(
        n_splits=4,
        shuffle=True,
        random_state=seed,
    )
    train_relative_indices, validation_relative_indices = next(
        inner_splitter.split(
            frame.iloc[development_indices],
            development_labels,
            development_groups,
        )
    )
    train_indices = development_indices[train_relative_indices]
    validation_indices = development_indices[validation_relative_indices]

    partitions = (
        train_indices,
        validation_indices,
        test_indices,
    )
    for indices in partitions:
        if set(labels.iloc[indices]) != set(classes):
            raise SystemExit(
                "The stratified grouped split does not contain every class in "
                "train, validation, and test. Add independent groups per class."
            )
    group_partitions = [
        set(groups.iloc[indices])
        for indices in partitions
    ]
    if any(
        group_partitions[left] & group_partitions[right]
        for left in range(len(group_partitions))
        for right in range(left + 1, len(group_partitions))
    ):
        raise SystemExit("A sample group crossed a data split.")
    return train_indices, validation_indices, test_indices


def clip_feature_outliers(frame: pd.DataFrame, feature_names: list[str]) -> pd.DataFrame:
    """Clip physically impossible outliers to documented domain bounds."""
    cleaned = frame.copy()
    for feature in feature_names:
        if feature in SOIL_FEATURE_BOUNDS:
            low, high = SOIL_FEATURE_BOUNDS[feature]
            cleaned[feature] = pd.to_numeric(cleaned[feature], errors="coerce").clip(low, high)
    return cleaned


def analyze_and_clean_dataset(frame: pd.DataFrame, feature_names: list[str], numeric_features: list[str], categorical_features: list[str], target_col: str, group_col: str):
    """Audit missing values, duplicates, invalid/out-of-bounds values, and IQR outliers before splitting."""
    working = frame[[target_col, group_col, *feature_names]].copy()
    raw_rows = len(working)

    missing_values = {
        col: int(working[col].isna().sum()) for col in working.columns
    }
    working = working.dropna(subset=[target_col, group_col]).copy()
    labels = working[target_col].astype("string").str.strip()
    groups = working[group_col].astype("string").str.strip()
    valid_target_mask = labels.ne("") & groups.ne("")
    working = working.loc[valid_target_mask].copy()
    working[target_col] = labels.loc[valid_target_mask].astype(str)
    working[group_col] = groups.loc[valid_target_mask].astype(str)

    for col in categorical_features:
        working[col] = working[col].astype("string").str.strip()
        working.loc[working[col].isna() | working[col].eq(""), col] = np.nan

    duplicate_mask = working.duplicated(subset=[*feature_names, target_col], keep="first")
    duplicates_removed = int(duplicate_mask.sum())
    if duplicates_removed > 0:
        working = working.loc[~duplicate_mask].copy()

    out_of_bounds_clipped = {}
    iqr_outliers = {}
    for col in numeric_features:
        numeric_series = pd.to_numeric(working[col], errors="coerce")
        invalid_non_numeric = int((working[col].notna() & numeric_series.isna()).sum())
        if col in SOIL_FEATURE_BOUNDS:
            low, high = SOIL_FEATURE_BOUNDS[col]
            oob_count = int(((numeric_series < low) | (numeric_series > high)).sum())
            clipped = numeric_series.clip(low, high)
        else:
            oob_count = 0
            clipped = numeric_series
        out_of_bounds_clipped[col] = {
            "non_numeric_coerced": invalid_non_numeric,
            "out_of_domain_clipped": oob_count,
        }
        q1 = clipped.quantile(0.25)
        q3 = clipped.quantile(0.75)
        iqr = q3 - q1
        if pd.notna(iqr) and iqr > 0:
            outlier_count = int(((clipped < (q1 - 1.5 * iqr)) | (clipped > (q3 + 1.5 * iqr))).sum())
        else:
            outlier_count = 0
        iqr_outliers[col] = outlier_count
        working[col] = clipped

    class_counts = working[target_col].value_counts().to_dict()
    max_class = max(class_counts.values()) if class_counts else 0
    min_class = min(class_counts.values()) if class_counts else 0
    summary = {
        "raw_rows": raw_rows,
        "retained_rows": len(working),
        "duplicates_removed": duplicates_removed,
        "missing_values": missing_values,
        "out_of_bounds_summary": out_of_bounds_clipped,
        "iqr_outlier_counts": iqr_outliers,
        "class_distribution": {str(k): int(v) for k, v in class_counts.items()},
        "imbalance_ratio": float(max_class / min_class) if min_class > 0 else None,
    }
    return working, summary


def build_pipeline(numeric_features, classifier, scale_features=False, categorical_features=None):
    categorical_features = list(categorical_features or [])
    transformers = []
    if numeric_features:
        numeric_steps = [("imputer", SimpleImputer(strategy="median"))]
        if scale_features:
            numeric_steps.append(("scaler", RobustScaler()))
        transformers.append(("numeric", Pipeline(numeric_steps), list(numeric_features)))
    if categorical_features:
        cat_steps = [
            ("imputer", SimpleImputer(strategy="most_frequent")),
            ("encoder", OneHotEncoder(handle_unknown="ignore", sparse_output=False)),
        ]
        transformers.append(("categorical", Pipeline(cat_steps), categorical_features))
    preprocessor = ColumnTransformer(
        transformers,
        remainder="drop",
    )
    return Pipeline(
        [
            ("preprocessor", preprocessor),
            ("classifier", classifier),
        ]
    )


def classification_metrics(actual, predicted, classes, probabilities=None):
    report = classification_report(
        actual,
        predicted,
        labels=classes,
        output_dict=True,
        zero_division=0,
    )
    roc_auc = None
    if probabilities is not None and len(set(actual)) == len(classes):
        try:
            probs = np.asarray(probabilities, dtype=np.float64)
            if len(classes) == 2:
                roc_auc = float(roc_auc_score([1 if v == classes[1] else 0 for v in actual], probs[:, 1]))
            else:
                roc_auc = float(
                    roc_auc_score(actual, probs, labels=classes, multi_class="ovr", average="macro")
                )
        except ValueError:
            roc_auc = None
    return {
        "accuracy": float(accuracy_score(actual, predicted)),
        "balanced_accuracy": float(balanced_accuracy_score(actual, predicted)),
        "macro_precision": float(
            precision_score(actual, predicted, labels=classes, average="macro", zero_division=0)
        ),
        "macro_recall": float(
            recall_score(actual, predicted, labels=classes, average="macro", zero_division=0)
        ),
        "macro_f1": float(f1_score(actual, predicted, average="macro", zero_division=0)),
        "weighted_f1": float(f1_score(actual, predicted, average="weighted", zero_division=0)),
        "roc_auc_ovr_macro": roc_auc,
        "per_class": report,
        "confusion_matrix": confusion_matrix(
            actual,
            predicted,
            labels=classes,
        ).tolist(),
    }


def available_model_candidates(seed, tune=False):
    candidates = [
        (
            "XGBClassifier",
            EncodedXGBClassifier(random_state=seed),
            "xgboost-v1",
        ),
    ]
    availability = {
        "XGBoost": True,
        "LightGBM": False,
        "CatBoost": False,
        "HistGradientBoosting": True,
        "RandomForest": True,
    }
    if tune:
        candidates.append(
            (
                "XGBClassifier (tuned depth=5)",
                EncodedXGBClassifier(
                    n_estimators=320,
                    max_depth=5,
                    learning_rate=0.05,
                    subsample=0.9,
                    colsample_bytree=0.9,
                    random_state=seed,
                ),
                "xgboost-v1",
            )
        )
    try:
        from lightgbm import LGBMClassifier

        availability["LightGBM"] = True
        candidates.append(
            (
                "LGBMClassifier",
                LGBMClassifier(
                    n_estimators=250,
                    learning_rate=0.06,
                    num_leaves=31,
                    class_weight="balanced",
                    random_state=seed,
                    n_jobs=1,
                    verbose=-1,
                ),
                "lightgbm-v1",
            )
        )
        if tune:
            candidates.append(
                (
                    "LGBMClassifier (tuned leaves=15)",
                    LGBMClassifier(
                        n_estimators=320,
                        learning_rate=0.04,
                        num_leaves=15,
                        min_child_samples=10,
                        class_weight="balanced",
                        random_state=seed,
                        n_jobs=1,
                        verbose=-1,
                    ),
                    "lightgbm-v1",
                )
            )
    except ImportError:
        pass

    try:
        from catboost import CatBoostClassifier

        availability["CatBoost"] = True
        candidates.append(
            (
                "CatBoostClassifier",
                CatBoostClassifier(
                    iterations=300,
                    depth=5,
                    learning_rate=0.06,
                    auto_class_weights="Balanced",
                    random_seed=seed,
                    verbose=0,
                ),
                "catboost-v1",
            )
        )
    except ImportError:
        pass

    candidates.extend(
        [
            (
                "HistGradientBoostingClassifier",
                HistGradientBoostingClassifier(
                    max_iter=300,
                    learning_rate=0.08,
                    max_leaf_nodes=15,
                    min_samples_leaf=5,
                    class_weight="balanced",
                    random_state=seed,
                    early_stopping=False,
                ),
                "hist-gradient-boosting-v1",
            ),
            (
                "RandomForestClassifier",
                RandomForestClassifier(
                    n_estimators=300,
                    min_samples_leaf=2,
                    class_weight="balanced_subsample",
                    random_state=seed,
                    n_jobs=-1,
                ),
                "random-forest-v1",
            ),
        ]
    )
    if tune:
        candidates.append(
            (
                "HistGradientBoostingClassifier (tuned lr=0.05)",
                HistGradientBoostingClassifier(
                    max_iter=350,
                    learning_rate=0.05,
                    max_leaf_nodes=31,
                    min_samples_leaf=8,
                    class_weight="balanced",
                    random_state=seed,
                    early_stopping=False,
                ),
                "hist-gradient-boosting-v1",
            )
        )
    return candidates, availability


def cross_validate_candidate(
    numeric_features,
    classifier,
    X_dev,
    y_dev,
    groups_dev,
    classes,
    seed,
    scale_features,
    categorical_features=None,
):
    """Run StratifiedGroupKFold cross-validation across the development partition."""
    splitter = StratifiedGroupKFold(n_splits=4, shuffle=True, random_state=seed)
    fold_macro_f1 = []
    fold_accuracy = []
    for tr_idx, val_idx in splitter.split(X_dev, y_dev, groups_dev):
        pipe = build_pipeline(
            numeric_features,
            clone(classifier),
            scale_features=scale_features,
            categorical_features=categorical_features,
        )
        pipe.fit(X_dev.iloc[tr_idx], y_dev.iloc[tr_idx])
        preds = pipe.predict(X_dev.iloc[val_idx])
        fold_macro_f1.append(float(f1_score(y_dev.iloc[val_idx], preds, average="macro", zero_division=0)))
        fold_accuracy.append(float(accuracy_score(y_dev.iloc[val_idx], preds)))
    return {
        "cv_folds": len(fold_macro_f1),
        "cv_macro_f1_mean": float(np.mean(fold_macro_f1)),
        "cv_macro_f1_std": float(np.std(fold_macro_f1)),
        "cv_accuracy_mean": float(np.mean(fold_accuracy)),
    }


def main():
    args = parse_args()
    for field in ("source_id", "license", "attribution", "target_meaning"):
        if not getattr(args, field).strip():
            raise SystemExit(f"--{field.replace('_', '-')} must not be empty.")
    if args.target != DEFICIENCY_TARGET:
        raise SystemExit(
            f"Refusing to train: --target must be exactly {DEFICIENCY_TARGET}."
        )

    feature_names = [name.strip() for name in args.features.split(",") if name.strip()]
    if len(feature_names) != len(set(feature_names)):
        raise SystemExit("Feature columns must not be repeated.")
    if not feature_names:
        raise SystemExit("At least one feature column is required.")
    unsupported_features = sorted(set(feature_names).difference(FEATURE_UNITS))
    if unsupported_features:
        raise SystemExit(
            f"Features are not available in the analysis form: {unsupported_features}"
        )
    if (
        (args.output / "model.joblib").exists()
        or (args.output / "metadata.json").exists()
    ):
        raise SystemExit(
            f"Refusing to overwrite existing tabular model artifacts in {args.output}."
        )

    header = pd.read_csv(args.csv, nrows=0)
    required = {args.target, args.group_column, *feature_names}
    missing_columns = sorted(required.difference(header.columns))
    if missing_columns:
        raise SystemExit(f"CSV is missing required columns: {missing_columns}")
    if args.target in feature_names or args.group_column in feature_names:
        raise SystemExit("Target and group columns cannot be model features.")

    dataset_sha256 = sha256_file(args.csv)
    label_verification = load_label_verification(
        args.label_verification_record,
        dataset_sha256,
        args.target,
        args.group_column,
        feature_names,
    )
    frame = pd.read_csv(args.csv)
    categorical_features = [name for name in feature_names if name in CATEGORICAL_FEATURES]
    numeric_features = [name for name in feature_names if name not in CATEGORICAL_FEATURES]
    usable, preprocessing_summary = analyze_and_clean_dataset(
        frame,
        feature_names,
        numeric_features,
        categorical_features,
        args.target,
        args.group_column,
    )
    labels = usable[args.target].astype(str)
    groups = usable[args.group_column].astype(str)
    classes = sorted(labels.unique().tolist())
    if len(classes) < 2:
        raise SystemExit("At least two observed target classes are required.")

    non_numeric_errors = [
        name
        for name in numeric_features
        if usable[name].notna().sum() == 0
    ]
    if non_numeric_errors:
        raise SystemExit(
            f"Numeric laboratory features contain no valid numeric measurements: {non_numeric_errors}"
        )

    cleaned_features = usable[feature_names].copy()
    train_indices, validation_indices, test_indices = split_grouped_stratified_data(
        cleaned_features,
        labels,
        groups,
        classes,
        args.seed,
    )
    development_indices = np.concatenate((train_indices, validation_indices))

    model_candidates, algorithm_availability = available_model_candidates(
        args.seed, tune=args.tune
    )
    candidate_results = []
    for candidate_order, (name, classifier, version) in enumerate(model_candidates):
        candidate = build_pipeline(
            numeric_features,
            clone(classifier),
            scale_features=args.scale_features,
            categorical_features=categorical_features,
        )
        candidate.fit(
            cleaned_features.iloc[train_indices],
            labels.iloc[train_indices],
        )
        validation_predictions = candidate.predict(cleaned_features.iloc[validation_indices])
        validation_probs = candidate.predict_proba(cleaned_features.iloc[validation_indices])
        cv_summary = cross_validate_candidate(
            numeric_features,
            classifier,
            cleaned_features.iloc[development_indices],
            labels.iloc[development_indices],
            groups.iloc[development_indices],
            classes,
            args.seed,
            args.scale_features,
            categorical_features=categorical_features,
        )
        candidate_results.append(
            {
                "name": name,
                "version": version,
                "order": candidate_order,
                "validation_metrics": classification_metrics(
                    labels.iloc[validation_indices],
                    validation_predictions,
                    classes,
                    probabilities=validation_probs,
                ),
                "cv_summary": cv_summary,
                "pipeline": candidate,
            }
        )

    selected = max(
        candidate_results,
        key=lambda result: (
            result["validation_metrics"]["macro_f1"],
            result["validation_metrics"]["balanced_accuracy"],
            result["validation_metrics"]["accuracy"],
            -result["order"],
        ),
    )

    calibrated = False
    if args.calibrate:
        val_class_counts = labels.iloc[validation_indices].value_counts()
        # Fit base model on train, calibrate probabilities on held-out validation split
        base_pipe = build_pipeline(
            numeric_features,
            clone(model_candidates[selected["order"]][1]),
            scale_features=args.scale_features,
            categorical_features=categorical_features,
        )
        base_pipe.fit(
            cleaned_features.iloc[train_indices],
            labels.iloc[train_indices],
        )
        if not val_class_counts.empty and val_class_counts.min() >= 2:
            preproc = base_pipe.named_steps["preprocessor"]
            base_clf = base_pipe.named_steps["classifier"]
            X_val_t = preproc.transform(cleaned_features.iloc[validation_indices])
            cal_splits = min(5, int(val_class_counts.min()))
            cal_clf = CalibratedClassifierCV(
                FrozenEstimator(base_clf), method="sigmoid", cv=cal_splits
            )
            cal_clf.fit(X_val_t, labels.iloc[validation_indices])
            final_pipeline = Pipeline([("preprocessor", preproc), ("classifier", cal_clf)])
            calibrated = True
        else:
            final_pipeline = base_pipe
    else:
        final_pipeline = build_pipeline(
            numeric_features,
            clone(model_candidates[selected["order"]][1]),
            scale_features=args.scale_features,
            categorical_features=categorical_features,
        )
        final_pipeline.fit(
            cleaned_features.iloc[development_indices],
            labels.iloc[development_indices],
        )

    fit_indices = train_indices if calibrated else development_indices
    train_predictions = final_pipeline.predict(cleaned_features.iloc[fit_indices])
    train_probs = final_pipeline.predict_proba(cleaned_features.iloc[fit_indices])
    train_metrics = classification_metrics(
        labels.iloc[fit_indices],
        train_predictions,
        classes,
        probabilities=train_probs,
    )

    test_predictions = final_pipeline.predict(cleaned_features.iloc[test_indices])
    test_probs = final_pipeline.predict_proba(cleaned_features.iloc[test_indices])
    test_metrics = classification_metrics(
        labels.iloc[test_indices],
        test_predictions,
        classes,
        probabilities=test_probs,
    )
    overfitting_gap = float(train_metrics["macro_f1"] - test_metrics["macro_f1"])
    overfitting_diagnostics = {
        "train_accuracy": train_metrics["accuracy"],
        "train_macro_f1": train_metrics["macro_f1"],
        "test_accuracy": test_metrics["accuracy"],
        "test_macro_f1": test_metrics["macro_f1"],
        "macro_f1_gap": overfitting_gap,
        "potential_overfitting": overfitting_gap > 0.15,
    }

    args.output.mkdir(parents=True, exist_ok=True)
    if (
        (args.output / "model.joblib").exists()
        or (args.output / "metadata.json").exists()
    ):
        raise SystemExit(
            f"Refusing to overwrite existing tabular model artifacts in {args.output}."
        )
    joblib.dump(final_pipeline, args.output / "model.joblib")
    pd.DataFrame(test_metrics["confusion_matrix"], index=classes, columns=classes).to_csv(
        args.output / "confusion_matrix.csv",
        index_label="actual/predicted",
    )
    (args.output / "classification_report.json").write_text(
        json.dumps(test_metrics["per_class"], indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
    (args.output / "preprocessing_summary.json").write_text(
        json.dumps(preprocessing_summary, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
    global_shap = explain_tabular_global(
        final_pipeline,
        {"feature_names": feature_names, "classes": classes},
        cleaned_features.iloc[test_indices],
    )
    evaluation_report = {
        "selected_model": selected["name"],
        "model_version": selected["version"],
        "algorithm_availability": algorithm_availability,
        "hyperparameter_tuning_enabled": bool(args.tune),
        "probabilities_calibrated": calibrated,
        "preprocessing_summary": preprocessing_summary,
        "overfitting_diagnostics": overfitting_diagnostics,
        "global_shap_importance": global_shap,
        "validation_candidates": [
            {
                "model_name": result["name"],
                "metrics": result["validation_metrics"],
                "cv_summary": result["cv_summary"],
            }
            for result in candidate_results
        ],
        "test_metrics": test_metrics,
    }
    (args.output / "evaluation_report.json").write_text(
        json.dumps(evaluation_report, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
    metadata = {
        "task": "classification",
        "target": args.target,
        "target_column": args.target,
        "target_meaning": args.target_meaning,
        "feature_names": feature_names,
        "numeric_features": numeric_features,
        "categorical_features": categorical_features,
        "classes": classes,
        "model_name": selected["name"],
        "model_version": selected["version"],
        "training_scope": args.source_id,
        "preprocessing": {
            "imputation": "median (numeric), most_frequent (categorical)",
            "outlier_clipping": "domain_bounds",
            "scaling": "RobustScaler" if args.scale_features else "none",
            "categorical_encoding": "OneHotEncoder(handle_unknown=ignore)" if categorical_features else "none",
            "summary": preprocessing_summary,
        },
        "dataset": {
            "file_name": args.csv.name,
            "sha256": dataset_sha256,
            "rows": len(usable),
            "group_column": args.group_column,
            "groups": int(groups.nunique()),
        },
        "source": {
            "id": args.source_id,
            "license": args.license,
            "attribution": args.attribution,
        },
        "label_verification": label_verification,
        "probabilities_calibrated": calibrated,
        "algorithm_availability": algorithm_availability,
        "overfitting_diagnostics": overfitting_diagnostics,
        "global_shap_importance": global_shap,
        "split": {
            "strategy": "stratified grouped 60/20/20 train/validation/test",
            "group_column": args.group_column,
            "seed": args.seed,
            "model_selection_train_rows": len(train_indices),
            "validation_rows": len(validation_indices),
            "test_rows": len(test_indices),
            "model_selection_train_groups": int(groups.iloc[train_indices].nunique()),
            "validation_groups": int(groups.iloc[validation_indices].nunique()),
            "test_groups": int(groups.iloc[test_indices].nunique()),
            "final_fit_rows": len(development_indices) if not calibrated else len(train_indices),
            "final_fit_groups": int(groups.iloc[development_indices].nunique()),
        },
        "model_selection": {
            "criterion": "validation macro-F1, then balanced accuracy, then accuracy",
            "validation_candidates": [
                {
                    "model_name": result["name"],
                    "metrics": result["validation_metrics"],
                    "cv_summary": result["cv_summary"],
                }
                for result in candidate_results
            ],
        },
        "metrics": test_metrics,
        "hybrid_compatible": False,
    }
    (args.output / "metadata.json").write_text(
        json.dumps(metadata, indent=2, ensure_ascii=False) + "\n",
        encoding="utf-8",
    )
    print(
        json.dumps(
            {
                "selected_model": metadata["model_name"],
                "probabilities_calibrated": calibrated,
                "validation_candidates": metadata["model_selection"]["validation_candidates"],
                "test_metrics": metadata["metrics"],
            },
            indent=2,
        )
    )


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError, KeyError) as error:
        print(f"Tabular model training failed: {error}", file=sys.stderr)
        raise SystemExit(1) from error
