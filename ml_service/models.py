import json
import logging
import os
import pickle
import re
from functools import lru_cache
from pathlib import Path

import joblib
import torch

from ml_service.image_architectures import (
    SUPPORTED_IMAGE_ARCHITECTURES,
    build_image_model,
)


LOGGER = logging.getLogger(__name__)
MODEL_ARTIFACT_LOAD_ERRORS = (
    AttributeError,
    EOFError,
    ImportError,
    KeyError,
    OSError,
    pickle.UnpicklingError,
    TypeError,
    ValueError,
)


class ModelArtifactError(RuntimeError):
    pass


ROOT = Path(__file__).resolve().parents[1]
DEFICIENCY_TARGET = "Deficiency_Category"
DEFICIENCY_CATEGORICAL_FEATURES = {"soilType"}
DEFICIENCY_FEATURE_UNITS = {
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


def has_source_review_record(metadata, feature_names):
    verification = metadata.get("label_verification")
    dataset = metadata.get("dataset")
    split = metadata.get("split")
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
        or not isinstance(dataset, dict)
        or not isinstance(split, dict)
        or not isinstance(feature_names, list)
        or not feature_names
        or any(
            not isinstance(feature, str) or feature not in DEFICIENCY_FEATURE_UNITS
            for feature in feature_names
        )
        or verification.get("target_column") != DEFICIENCY_TARGET
        or not isinstance(dataset.get("sha256"), str)
        or re.fullmatch(r"[a-f0-9]{64}", dataset["sha256"]) is None
        or verification.get("dataset_sha256") != dataset.get("sha256")
        or verification.get("group_column") != split.get("group_column")
        or not isinstance(split.get("group_column"), str)
        or not split["group_column"]
        or any(
            not isinstance(verification.get(field), str)
            or not verification[field].strip()
            for field in required_fields
        )
    ):
        return False

    feature_units = verification.get("feature_units")
    return isinstance(feature_units, dict) and all(
        feature_units.get(feature) == DEFICIENCY_FEATURE_UNITS[feature]
        for feature in feature_names
    )


def model_directory():
    configured = os.environ.get("SOIL_MODEL_DIR")
    return Path(configured).resolve() if configured else ROOT / "data" / "ml" / "models"


def _read_metadata(model_type):
    path = model_directory() / model_type / "metadata.json"
    if not path.is_file():
        return None
    with path.open(encoding="utf-8") as metadata_file:
        return json.load(metadata_file)


@lru_cache(maxsize=1)
def load_tabular_artifact():
    try:
        metadata = _read_metadata("tabular")
    except MODEL_ARTIFACT_LOAD_ERRORS as error:
        raise ModelArtifactError(
            "The laboratory deficiency model metadata could not be loaded."
        ) from error
    if metadata is not None and not isinstance(metadata, dict):
        raise ModelArtifactError(
            "The laboratory deficiency model metadata must be a JSON object."
        )
    model_path = model_directory() / "tabular" / "model.joblib"
    if metadata is None or not model_path.is_file():
        return None
    feature_names = metadata.get("feature_names")
    classes = metadata.get("classes")
    numeric_features = metadata.get("numeric_features")
    categorical_features = metadata.get("categorical_features") or []
    if (
        metadata.get("target") != DEFICIENCY_TARGET
        or metadata.get("target_column") != DEFICIENCY_TARGET
    ):
        return None
    if (
        metadata.get("task") != "classification"
        or not isinstance(feature_names, list)
        or not feature_names
        or any(not isinstance(value, str) or not value for value in feature_names)
        or len(feature_names) != len(set(feature_names))
        or any(value not in DEFICIENCY_FEATURE_UNITS for value in feature_names)
        or not isinstance(numeric_features, list)
        or any(not isinstance(value, str) for value in numeric_features)
        or not isinstance(categorical_features, list)
        or any(value not in DEFICIENCY_CATEGORICAL_FEATURES for value in categorical_features)
        or set(numeric_features) & set(categorical_features)
        or (set(numeric_features) | set(categorical_features)) != set(feature_names)
        or not isinstance(classes, list)
        or len(classes) < 2
        or any(not isinstance(value, str) or not value for value in classes)
        or len(classes) != len(set(classes))
        or not has_source_review_record(metadata, feature_names)
    ):
        return None

    try:
        model = joblib.load(model_path)
    except MODEL_ARTIFACT_LOAD_ERRORS as error:
        raise ModelArtifactError(
            "The laboratory deficiency model artifact could not be loaded."
        ) from error
    named_steps = getattr(model, "named_steps", None)
    classifier = (
        named_steps.get("classifier")
        if isinstance(named_steps, dict)
        else None
    )
    if (
        classifier is None
        or not callable(getattr(model, "predict_proba", None))
        or not hasattr(classifier, "classes_")
        or [str(value) for value in classifier.classes_] != classes
    ):
        raise ModelArtifactError(
            "The laboratory deficiency model artifact does not match its metadata."
        )
    return model, metadata


def _load_image_task_artifact(model_subdir: str, expected_target: str):
    metadata = _read_metadata(model_subdir)
    model_path = model_directory() / model_subdir / "model.pth"
    if metadata is None or not model_path.is_file():
        return None
    class_names = metadata.get("classes")
    architecture = metadata.get("architecture")
    input_size = metadata.get("input_size", [224, 224])
    normalization = metadata.get(
        "normalization",
        {
            "mean": [0.485, 0.456, 0.406],
            "std": [0.229, 0.224, 0.225],
        },
    )
    if (
        architecture not in SUPPORTED_IMAGE_ARCHITECTURES
        or metadata.get("target") != expected_target
        or not isinstance(class_names, list)
        or len(class_names) < 2
        or len(class_names) != len(set(class_names))
        or any(not isinstance(value, str) or not value for value in class_names)
        or not isinstance(input_size, list)
        or len(input_size) != 2
        or any(
            isinstance(value, bool) or not isinstance(value, int) or value < 32
            or value > 1024
            for value in input_size
        )
        or not isinstance(normalization, dict)
        or not isinstance(normalization.get("mean"), list)
        or not isinstance(normalization.get("std"), list)
        or len(normalization["mean"]) != 3
        or len(normalization["std"]) != 3
        or any(
            isinstance(value, bool)
            or not isinstance(value, (int, float))
            or not torch.isfinite(torch.tensor(float(value))).item()
            for value in normalization["mean"] + normalization["std"]
        )
        or any(value <= 0 for value in normalization["std"])
    ):
        raise ValueError("Image model metadata is invalid.")

    expected_mapping = {name: index for index, name in enumerate(class_names)}
    if metadata.get("class_to_idx", expected_mapping) != expected_mapping:
        raise ValueError("Image model class mapping does not match its metadata.")

    model = build_image_model(architecture, len(class_names))
    state_dict = torch.load(model_path, map_location="cpu", weights_only=True)
    model.load_state_dict(state_dict)
    model.eval()
    return model, metadata


@lru_cache(maxsize=1)
def load_image_artifact():
    return _load_image_task_artifact("image", "soil_type")


@lru_cache(maxsize=1)
def load_visible_deficiency_artifact():
    try:
        return _load_image_task_artifact("visible_deficiency", "visible_deficiency")
    except (OSError, ValueError, RuntimeError):
        LOGGER.exception("Configured visible deficiency model is invalid.")
        return None


@lru_cache(maxsize=1)
def load_hybrid_artifact():
    try:
        metadata = _read_metadata("hybrid")
    except MODEL_ARTIFACT_LOAD_ERRORS:
        return None
    model_path = model_directory() / "hybrid" / "model.joblib"
    if not isinstance(metadata, dict) or not model_path.is_file():
        return None
    try:
        model = joblib.load(model_path)
    except MODEL_ARTIFACT_LOAD_ERRORS:
        LOGGER.exception("Hybrid fusion artifact could not be loaded.")
        return None
    return model, metadata


def clear_model_caches():
    load_tabular_artifact.cache_clear()
    load_image_artifact.cache_clear()
    load_visible_deficiency_artifact.cache_clear()
    load_hybrid_artifact.cache_clear()


def capabilities():
    tabular_error = False
    try:
        tabular = load_tabular_artifact()
    except ModelArtifactError:
        LOGGER.exception("Configured laboratory deficiency model is invalid.")
        tabular = None
        tabular_error = True
    try:
        image = load_image_artifact()
    except (OSError, ValueError, RuntimeError):
        LOGGER.exception("Configured image model is invalid.")
        image = None
    visible_deficiency = load_visible_deficiency_artifact()
    hybrid = load_hybrid_artifact()
    configured_tabular_metadata = (
        None if tabular_error else _read_metadata("tabular")
    )
    loaded_tabular_metadata = tabular[1] if tabular else None
    tabular_metadata = (
        loaded_tabular_metadata
        if (
            loaded_tabular_metadata
            and loaded_tabular_metadata.get("target") == DEFICIENCY_TARGET
            and has_source_review_record(
                loaded_tabular_metadata,
                loaded_tabular_metadata.get("feature_names", []),
            )
        )
        else None
    )
    image_metadata = image[1] if image else None
    visible_metadata = visible_deficiency[1] if visible_deficiency else None
    hybrid_metadata = hybrid[1] if hybrid else None
    tabular_available = tabular_metadata is not None
    if tabular_available:
        tabular_reason = None
    elif tabular_error:
        tabular_reason = (
            "The configured laboratory deficiency model artifact could not be loaded."
        )
    elif configured_tabular_metadata is None:
        tabular_reason = "No trained laboratory deficiency classifier is configured."
    elif configured_tabular_metadata.get("target") != DEFICIENCY_TARGET:
        tabular_reason = (
            "The configured structured model does not predict deficiency categories."
        )
    else:
        tabular_reason = (
            "The configured model lacks a source-matched label review record or valid artifact."
        )

    tabular_fusion = tabular_metadata.get("fusion") if tabular_metadata else None
    image_fusion = image_metadata.get("fusion") if image_metadata else None
    legacy_hybrid_ready = bool(
        tabular_metadata
        and image_metadata
        and tabular_metadata.get("target") == image_metadata.get("target")
        and tabular_metadata.get("classes") == image_metadata.get("classes")
        and tabular_metadata.get("probabilities_calibrated") is True
        and image_metadata.get("probabilities_calibrated") is True
        and isinstance(tabular_fusion, dict)
        and tabular_fusion == image_fusion
        and tabular_fusion.get("strategy") == "weighted_probability_average"
        and tabular_fusion.get("validation_calibrated") is True
        and isinstance(tabular_fusion.get("tabular_weight"), (int, float))
        and isinstance(tabular_fusion.get("image_weight"), (int, float))
        and abs(
            tabular_fusion["tabular_weight"] + tabular_fusion["image_weight"] - 1
        )
        < 1e-6
        and 0 <= tabular_fusion["tabular_weight"] <= 1
        and 0 <= tabular_fusion["image_weight"] <= 1
    )
    stacked_hybrid_ready = bool(
        hybrid_metadata and tabular_available and image is not None
    )
    hybrid_ready = legacy_hybrid_ready or stacked_hybrid_ready

    tabular_capability = {
        "available": tabular_available,
        "target": (
            tabular_metadata.get("target")
            if tabular_metadata
            else (
                configured_tabular_metadata.get("target")
                if configured_tabular_metadata
                else None
            )
        ),
        "classes": tabular_metadata.get("classes") if tabular_metadata else [],
        "featureNames": (
            tabular_metadata.get("feature_names", []) if tabular_metadata else []
        ),
        "modelName": tabular_metadata.get("model_name") if tabular_metadata else None,
        "modelVersion": (
            tabular_metadata.get("model_version") if tabular_metadata else None
        ),
        "labelProvenance": (
            (tabular_metadata.get("label_verification") or {}).get("label_provenance")
            if tabular_metadata
            else None
        ),
        "reason": tabular_reason,
    }

    return {
        "imageClassification": {
            "available": image is not None,
            "target": image_metadata.get("target") if image_metadata else None,
            "classes": image_metadata.get("classes") if image_metadata else [],
            "modelName": image_metadata.get("architecture") if image_metadata else None,
            "modelVersion": (
                image_metadata.get("model_version") if image_metadata else None
            ),
            "uncertaintyThreshold": (
                float(image_metadata.get("uncertainty_threshold", 0.45))
                if image_metadata
                else None
            ),
            "scoresCalibrated": (
                bool(image_metadata.get("probabilities_calibrated"))
                if image_metadata
                else False
            ),
        },
        "soilTextureClassification": {
            "available": False,
            "reason": "No verified agricultural soil-texture image dataset with open training redistribution terms is configured.",
        },
        "visibleDeficiencyClassification": {
            "available": visible_deficiency is not None,
            "target": visible_metadata.get("target") if visible_metadata else None,
            "classes": visible_metadata.get("classes") if visible_metadata else [],
            "modelName": visible_metadata.get("architecture") if visible_metadata else None,
            "modelVersion": visible_metadata.get("model_version") if visible_metadata else None,
            "scoresCalibrated": bool(visible_metadata.get("probabilities_calibrated")) if visible_metadata else False,
            "scopeNote": "Detects visible plant foliar deficiency symptoms (does not directly measure soil laboratory NPK).",
            "reason": None
            if visible_deficiency is not None
            else "No verified plant-symptom image dataset or trained model is configured.",
        },
        "tabularClassification": tabular_capability,
        "laboratoryDeficiencyClassification": tabular_capability,
        "ruleBasedNpkScreening": {
            "available": True,
            "method": "preliminary-rule-screen-v1",
            "implementation": "rule-based",
            "providedBy": "application",
        },
        "soilHealthAssessment": {
            "available": True,
            "version": "soil-health-rules-v2",
            "degradationRiskMethod": "provisional-rule-based-v1",
            "implementation": "rule-based",
        },
        "hybridPrediction": {
            "available": hybrid_ready,
            "strategy": (
                hybrid_metadata.get("strategy")
                if stacked_hybrid_ready
                else ("weighted_probability_average" if legacy_hybrid_ready else None)
            ),
            "reason": None
            if hybrid_ready
            else "No paired image + laboratory deficiency dataset with shared sample IDs is configured for fusion training.",
        },
        "imageExplanation": {"available": image is not None, "method": "Grad-CAM"},
        "tabularExplanation": {
            "available": tabular is not None,
            "method": "SHAP TreeExplainer",
            "reason": None
            if tabular is not None
            else "SHAP requires a trained laboratory deficiency classifier.",
        },
    }


def _read_deficiency_dataset_audit():
    audit_path = ROOT / "data" / "ml" / "reports" / "deficiency-dataset-audit.json"
    if not audit_path.is_file():
        return None
    try:
        return json.loads(audit_path.read_text(encoding="utf-8"))
    except (OSError, ValueError):
        return None


def _verified_deficiency_dataset_present():
    raw_dir = ROOT / "data" / "ml" / "raw"
    if not raw_dir.is_dir():
        return False
    for path in raw_dir.glob("*deficiency*.csv"):
        ver_path = path.with_name(f"{path.stem}-label-verification.json")
        if ver_path.is_file():
            return True
    return False


def deficiency_model_status_detail():
    """Classify nutrient deficiency ML pipeline readiness into four explicit states."""
    tabular_dir = model_directory() / "tabular"
    has_files = (tabular_dir / "metadata.json").is_file() or (tabular_dir / "model.joblib").is_file()
    audit = _read_deficiency_dataset_audit()
    dataset_available = _verified_deficiency_dataset_present()

    try:
        loaded = load_tabular_artifact()
    except ModelArtifactError as exc:
        return {
            "state": "model_loading_failure",
            "available": False,
            "datasetAvailable": dataset_available,
            "reason": str(exc),
            "datasetAudit": audit,
        }

    if loaded is not None:
        _, meta = loaded
        return {
            "state": "model_trained_and_available",
            "available": True,
            "datasetAvailable": True,
            "modelName": meta.get("model_name"),
            "modelVersion": meta.get("model_version"),
            "classes": meta.get("classes", []),
            "featureNames": meta.get("feature_names", []),
            "reason": None,
            "datasetAudit": audit,
        }

    if has_files:
        return {
            "state": "model_loading_failure",
            "available": False,
            "datasetAvailable": dataset_available,
            "reason": "Tabular model files exist but failed metadata, target, or source-verification checks.",
            "datasetAudit": audit,
        }

    if dataset_available:
        return {
            "state": "dataset_available_model_not_trained",
            "available": False,
            "datasetAvailable": True,
            "reason": "A verified deficiency-labeled dataset is available on disk, but the gradient-boosted model has not been trained yet.",
            "datasetAudit": audit,
        }

    return {
        "state": "dataset_unavailable_or_invalid",
        "available": False,
        "datasetAvailable": False,
        "reason": (
            audit.get("decision")
            if isinstance(audit, dict) and audit.get("decision")
            else "No verified sample-level labeled soil nutrient deficiency dataset is available; rule-based screening remains active without synthetic ML labels."
        ),
        "datasetAudit": audit,
    }


def model_metrics_report():
    """Return saved test metrics, evaluation reports, and global SHAP importance."""
    status_detail = deficiency_model_status_detail()
    try:
        image = load_image_artifact()
    except (OSError, ValueError, RuntimeError):
        image = None
    try:
        tabular = load_tabular_artifact()
    except ModelArtifactError:
        tabular = None
    visible = load_visible_deficiency_artifact()

    image_meta = image[1] if image else None
    tabular_meta = tabular[1] if tabular else None
    visible_meta = visible[1] if visible else None

    eval_path = model_directory() / "tabular" / "evaluation_report.json"
    eval_report = None
    if eval_path.is_file():
        try:
            eval_report = json.loads(eval_path.read_text(encoding="utf-8"))
        except (OSError, ValueError):
            eval_report = None

    return {
        "soilTypeImageClassifier": {
            "available": image_meta is not None,
            "architecture": image_meta.get("architecture") if image_meta else None,
            "modelVersion": image_meta.get("model_version") if image_meta else None,
            "classes": image_meta.get("classes", []) if image_meta else [],
            "metrics": image_meta.get("metrics") if image_meta else None,
        },
        "visibleDeficiencyClassifier": {
            "available": visible_meta is not None,
            "architecture": visible_meta.get("architecture") if visible_meta else None,
            "modelVersion": visible_meta.get("model_version") if visible_meta else None,
            "classes": visible_meta.get("classes", []) if visible_meta else [],
            "metrics": visible_meta.get("metrics") if visible_meta else None,
        },
        "nutrientDeficiencyClassifier": {
            "available": tabular_meta is not None,
            "state": status_detail["state"],
            "reason": status_detail["reason"],
            "modelName": tabular_meta.get("model_name") if tabular_meta else None,
            "modelVersion": tabular_meta.get("model_version") if tabular_meta else None,
            "classes": tabular_meta.get("classes", []) if tabular_meta else [],
            "featureNames": tabular_meta.get("feature_names", []) if tabular_meta else [],
            "split": tabular_meta.get("split") if tabular_meta else None,
            "metrics": tabular_meta.get("metrics") if tabular_meta else None,
            "overfittingDiagnostics": (
                (eval_report or {}).get("overfitting_diagnostics")
                or (tabular_meta or {}).get("overfitting_diagnostics")
            ),
            "globalShapImportance": (
                (eval_report or {}).get("global_shap_importance")
                or (tabular_meta or {}).get("global_shap_importance")
            ),
            "validationCandidates": (eval_report or {}).get("validation_candidates"),
        },
    }


def models_status_report():
    """Return detailed model training status, availability, datasets, and evaluation metrics."""
    caps = capabilities()
    deficiency_detail = deficiency_model_status_detail()
    try:
        image = load_image_artifact()
    except (OSError, ValueError, RuntimeError):
        image = None
    try:
        tabular = load_tabular_artifact()
    except ModelArtifactError:
        tabular = None
    visible = load_visible_deficiency_artifact()
    hybrid = load_hybrid_artifact()

    image_meta = image[1] if image else None
    tabular_meta = tabular[1] if tabular else None
    visible_meta = visible[1] if visible else None
    hybrid_meta = hybrid[1] if hybrid else None

    return {
        "deficiencyModelState": deficiency_detail["state"],
        "models": {
            "soilTypeImageClassifier": {
                "available": caps["imageClassification"]["available"],
                "status": "trained" if image_meta else "unavailable",
                "architecture": image_meta.get("architecture") if image_meta else None,
                "modelVersion": image_meta.get("model_version") if image_meta else None,
                "classes": image_meta.get("classes", []) if image_meta else [],
                "scoresCalibrated": bool(image_meta.get("probabilities_calibrated")) if image_meta else False,
                "uncertaintyThreshold": image_meta.get("uncertainty_threshold", 0.45) if image_meta else None,
                "dataset": {
                    "sources": image_meta.get("dataset_sources", []) if image_meta else [],
                    "originalClassCounts": image_meta.get("original_class_counts") if image_meta else None,
                    "classCounts": image_meta.get("class_counts") if image_meta else None,
                    "split": image_meta.get("split") if image_meta else None,
                },
                "metrics": image_meta.get("metrics") if image_meta else None,
            },
            "soilTextureClassifier": {
                "available": False,
                "status": "unavailable",
                "reason": caps["soilTextureClassification"]["reason"],
            },
            "visibleDeficiencyClassifier": {
                "available": caps["visibleDeficiencyClassification"]["available"],
                "status": "trained" if visible_meta else "unavailable",
                "architecture": visible_meta.get("architecture") if visible_meta else None,
                "modelVersion": visible_meta.get("model_version") if visible_meta else None,
                "classes": visible_meta.get("classes", []) if visible_meta else [],
                "scoresCalibrated": bool(visible_meta.get("probabilities_calibrated")) if visible_meta else False,
                "metrics": visible_meta.get("metrics") if visible_meta else None,
                "reason": caps["visibleDeficiencyClassification"]["reason"],
            },
            "nutrientDeficiencyTabularClassifier": {
                "available": caps["laboratoryDeficiencyClassification"]["available"],
                "status": "trained" if tabular_meta else "unavailable",
                "state": deficiency_detail["state"],
                "datasetAvailable": deficiency_detail["datasetAvailable"],
                "modelName": tabular_meta.get("model_name") if tabular_meta else None,
                "modelVersion": tabular_meta.get("model_version") if tabular_meta else None,
                "featureNames": tabular_meta.get("feature_names", []) if tabular_meta else [],
                "classes": tabular_meta.get("classes", []) if tabular_meta else [],
                "scoresCalibrated": bool(tabular_meta.get("probabilities_calibrated")) if tabular_meta else False,
                "dataset": tabular_meta.get("dataset") if tabular_meta else None,
                "metrics": tabular_meta.get("metrics") if tabular_meta else None,
                "reason": deficiency_detail["reason"] or caps["laboratoryDeficiencyClassification"].get("reason"),
            },
            "hybridMultimodalFusion": {
                "available": caps["hybridPrediction"]["available"],
                "status": "trained" if hybrid_meta else "unavailable",
                "modelVersion": hybrid_meta.get("model_version") if hybrid_meta else None,
                "comparison": hybrid_meta.get("comparison") if hybrid_meta else None,
                "reason": caps["hybridPrediction"].get("reason"),
            },
            "soilHealthAndDegradation": {
                "available": True,
                "status": "active-rule-based",
                "version": caps["soilHealthAssessment"]["version"],
                "degradationRiskMethod": caps["soilHealthAssessment"]["degradationRiskMethod"],
            },
        },
        "capabilities": caps,
    }
