"""Reusable soil nutrient deficiency prediction module.

Handles structured laboratory soil test measurements with honest separation
between trained gradient-boosted ML classifiers (when verified labeled training
artifacts exist) and transparent rule-based NPK preliminary screening.
"""

from __future__ import annotations

import logging
import math
from typing import Any

import numpy as np
import pandas as pd

from ml_service.explainability import explain_tabular_detailed
from ml_service.models import (
    DEFICIENCY_TARGET,
    ModelArtifactError,
    capabilities as get_capabilities,
    deficiency_model_status_detail,
    load_tabular_artifact,
)
from ml_service.soil_health import DEFAULT_SOIL_HEALTH_CONFIG, assess_soil_health

LOGGER = logging.getLogger(__name__)


MEASUREMENT_BOUNDS: dict[str, tuple[float, float]] = {
    "nitrogen": (0.0, 10_000.0),
    "phosphorus": (0.0, 10_000.0),
    "potassium": (0.0, 10_000.0),
    "ph": (0.0, 14.0),
    "ec": (0.0, 50.0),
    "organicMatter": (0.0, 100.0),
    "moisture": (0.0, 100.0),
    "temperature": (-20.0, 100.0),
}

FIELD_ALIASES: dict[str, str] = {
    "nitrogen": "nitrogen",
    "n": "nitrogen",
    "phosphorus": "phosphorus",
    "p": "phosphorus",
    "potassium": "potassium",
    "k": "potassium",
    "ph": "ph",
    "soil_ph": "ph",
    "ec": "ec",
    "electrical_conductivity": "ec",
    "organicMatter": "organicMatter",
    "organic_matter": "organicMatter",
    "moisture": "moisture",
    "temperature": "temperature",
    "soilType": "soilType",
    "soil_type": "soilType",
}


class DeficiencyInputError(ValueError):
    """Raised when laboratory input measurements fail domain validation."""


def normalize_laboratory_inputs(raw_inputs: dict[str, Any]) -> tuple[dict[str, float], str | None]:
    """Normalize snake_case/camelCase keys and validate soil laboratory measurements."""
    if not isinstance(raw_inputs, dict) or not raw_inputs:
        raise DeficiencyInputError("Laboratory soil test measurements are required.")

    canonical: dict[str, Any] = {}
    for key, value in raw_inputs.items():
        mapped = FIELD_ALIASES.get(key)
        if mapped is None:
            raise DeficiencyInputError(f"Unsupported soil parameter: {key}")
        if value is not None and value != "":
            canonical[mapped] = value

    soil_type_raw = canonical.pop("soilType", None)
    soil_type: str | None = None
    if soil_type_raw is not None:
        if not isinstance(soil_type_raw, str) or not soil_type_raw.strip():
            raise DeficiencyInputError("soil_type must be a non-empty string when provided.")
        soil_type = soil_type_raw.strip()[:64]

    for required_key in ("nitrogen", "phosphorus", "potassium", "ph"):
        if required_key not in canonical:
            raise DeficiencyInputError(f"{required_key} is required for nutrient deficiency analysis.")

    numeric: dict[str, float] = {}
    for key, raw_val in canonical.items():
        if isinstance(raw_val, bool):
            raise DeficiencyInputError(f"{key} must be a numeric measurement.")
        try:
            num = float(raw_val)
        except (TypeError, ValueError) as exc:
            raise DeficiencyInputError(f"{key} must be a numeric measurement.") from exc
        if not math.isfinite(num):
            raise DeficiencyInputError(f"{key} must be a finite number.")
        low, high = MEASUREMENT_BOUNDS[key]
        if num < low or num > high:
            raise DeficiencyInputError(f"{key} must be between {low} and {high}.")
        numeric[key] = num

    return numeric, soil_type


def _individual_nutrient_predictions(numeric: dict[str, float]) -> dict[str, dict[str, Any]]:
    nutrients_cfg = DEFAULT_SOIL_HEALTH_CONFIG["nutrients"]
    summary: dict[str, dict[str, Any]] = {}
    for key in ("nitrogen", "phosphorus", "potassium"):
        spec = nutrients_cfg[key]
        value = numeric[key]
        if value < spec["low"]:
            status = "Low"
            deficient = True
        elif value <= spec["medium"]:
            status = "Medium"
            deficient = False
        else:
            status = "High"
            deficient = False
        summary[key] = {
            "label": spec["label"],
            "value": float(value),
            "unit": spec["unit"],
            "status": status,
            "deficient": deficient,
            "screeningLowCutoff": float(spec["low"]),
            "screeningMediumCutoff": float(spec["medium"]),
        }
    return summary


def _rule_based_category(nutrient_predictions: dict[str, dict[str, Any]]) -> str:
    deficient = [
        key.capitalize()
        for key in ("nitrogen", "phosphorus", "potassium")
        if nutrient_predictions[key]["deficient"]
    ]
    if len(deficient) > 1:
        return "Multiple Nutrient Deficiency"
    if len(deficient) == 1:
        return f"{deficient[0]} Deficiency"
    return "No Major Nutrient Deficiency"


def predict_nutrient_deficiency(raw_inputs: dict[str, Any]) -> dict[str, Any]:
    """Predict soil nutrient deficiency category with transparent ML vs rule-based provenance."""
    numeric, soil_type = normalize_laboratory_inputs(raw_inputs)
    nutrient_predictions = _individual_nutrient_predictions(numeric)
    health_assessment = assess_soil_health(numeric, ml_deficiency=None)

    ml_available = False
    ml_unavailable_reason: str | None = None
    artifact = None

    try:
        artifact = load_tabular_artifact()
    except ModelArtifactError as exc:
        ml_unavailable_reason = str(exc)

    if artifact is None and ml_unavailable_reason is None:
        caps = get_capabilities()
        ml_unavailable_reason = (
            caps["laboratoryDeficiencyClassification"].get("reason")
            or "No trained gradient-boosted nutrient deficiency classifier with verified laboratory labels is configured."
        )

    model_input: dict[str, Any] = dict(numeric)
    if soil_type is not None:
        model_input["soilType"] = soil_type

    if artifact is not None:
        model, metadata = artifact
        expected_features = metadata.get("feature_names", [])
        required_npk = {"nitrogen", "phosphorus", "potassium", "ph"}
        missing_expected = sorted(set(expected_features) - set(model_input))
        missing_required = sorted(required_npk & set(missing_expected))
        if metadata.get("target") != DEFICIENCY_TARGET:
            ml_unavailable_reason = "Configured tabular model does not target Deficiency_Category."
        elif missing_required:
            ml_unavailable_reason = (
                f"Trained GBDT model requires missing inputs {missing_required}; falling back to preliminary rule-based screening."
            )
        else:
            imputed_features = [feat for feat in expected_features if feat not in model_input]
            row_values = {
                feat: model_input[feat] if feat in model_input else np.nan
                for feat in expected_features
            }
            row = pd.DataFrame([row_values], columns=expected_features)
            probability_rows = None
            try:
                probability_rows = np.asarray(model.predict_proba(row), dtype=np.float64)
            except (ValueError, TypeError, AttributeError, RuntimeError) as exc:
                LOGGER.warning(
                    "Trained GBDT classifier inference failed (%s); falling back to rule-based screening.",
                    exc,
                )
                ml_unavailable_reason = (
                    f"Trained GBDT classifier failed in this Python runtime ({exc}); falling back to preliminary rule-based screening."
                )
            classes = [str(label) for label in metadata["classes"]]
            if (
                probability_rows is not None
                and probability_rows.shape == (1, len(classes))
                and np.isfinite(probability_rows).all()
                and np.isclose(probability_rows[0].sum(), 1.0, atol=1e-4)
            ):
                probs = probability_rows[0]
                best_idx = int(np.argmax(probs))
                calibrated = metadata.get("probabilities_calibrated") is True
                ml_available = True
                shap_explanation = None
                try:
                    shap_explanation = explain_tabular_detailed(
                        model, metadata, model_input
                    )
                except (RuntimeError, AttributeError, ValueError, KeyError, TypeError) as exc:
                    shap_explanation = {
                        "available": False,
                        "method": "unavailable",
                        "reason": str(exc),
                        "contributions": [],
                    }
                label_provenance = (
                    (metadata.get("label_verification") or {}).get("label_provenance")
                    or "source_verified"
                )
                extra_limitations = []
                if imputed_features:
                    extra_limitations.append(
                        f"Optional model input(s) {', '.join(imputed_features)} were omitted and imputed using the training-split median."
                    )
                if label_provenance == "agronomic_threshold_derived":
                    extra_limitations.append(
                        "Trained on ICAR/Soil Health Card agronomic reference-threshold labels applied to Nashik lab records; clearly distinguished from laboratory crop-response deficiency trials."
                    )
                return {
                    "success": True,
                    "prediction_type": "machine_learning",
                    "ml_available": True,
                    "ml_status": "trained",
                    "evaluation_status": "evaluated_on_held_out_test",
                    "label_provenance": label_provenance,
                    "imputed_features": imputed_features,
                    "ml_unavailable_reason": None,
                    "predicted_category": classes[best_idx],
                    "confidence": float(probs[best_idx]),
                    "probabilities_calibrated": calibrated,
                    "class_probabilities": {
                        label: float(score)
                        for label, score in zip(classes, probs, strict=True)
                    },
                    "model_name": metadata.get("model_name", "gradient_boosted_classifier"),
                    "model_version": metadata.get("model_version", "unversioned"),
                    "training_scope": metadata.get("training_scope"),
                    "nutrient_predictions": nutrient_predictions,
                    "shap_explanation": shap_explanation,
                    "soil_type": soil_type,
                    "input_measurements": numeric,
                    "context_flags": health_assessment.get("nutrientDeficiencyDiagnosis", {}).get("contextFlags", []),
                    "recommendations": health_assessment.get("recommendations", []),
                    "limitations": [
                        *(
                            []
                            if calibrated
                            else ["The model score is uncalibrated and must not be interpreted as a guaranteed diagnostic probability."]
                        ),
                        *extra_limitations,
                        "Model confidence reflects classification consistency within training conditions and does not replace certified laboratory soil analysis.",
                    ],
                }
            if ml_unavailable_reason is None:
                ml_unavailable_reason = (
                    "Trained GBDT model produced invalid probabilities; falling back to preliminary rule-based screening."
                )

    status_detail = deficiency_model_status_detail()
    rule_category = _rule_based_category(nutrient_predictions)
    return {
        "success": True,
        "prediction_type": "rule_based",
        "ml_available": False,
        "ml_status": status_detail["state"],
        "evaluation_status": status_detail["state"],
        "ml_unavailable_reason": ml_unavailable_reason
        or status_detail.get("reason")
        or "No trained gradient-boosted nutrient deficiency classifier with verified laboratory labels is available.",
        "predicted_category": rule_category,
        "confidence": None,
        "probabilities_calibrated": False,
        "class_probabilities": None,
        "model_name": "preliminary-rule-screen-v1",
        "model_version": "preliminary-rule-screen-v1",
        "training_scope": "Agronomic preliminary NPK threshold screen (not a supervised ML model)",
        "nutrient_predictions": nutrient_predictions,
        "shap_explanation": {
            "available": False,
            "method": "unavailable",
            "reason": "Verified SHAP feature contributions require a trained gradient-boosted deficiency classifier on verified laboratory deficiency labels.",
            "contributions": [],
        },
        "soil_type": soil_type,
        "input_measurements": numeric,
        "context_flags": health_assessment.get("nutrientDeficiencyDiagnosis", {}).get("contextFlags", []),
        "recommendations": health_assessment.get("recommendations", []),
        "limitations": [
            "Supervised GBDT deficiency classification is unavailable because no audited public dataset contains verified multi-nutrient deficiency labels paired with sample lab measurements.",
            "Results shown here come from preliminary rule-based NPK screening cutoffs (N < 140, P < 10, K < 110 mg/kg) and do not represent learned ML probabilities.",
        ],
    }
