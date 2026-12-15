import base64
import binascii
import json
import logging
import math
from contextlib import asynccontextmanager
from datetime import datetime, timezone
from typing import Any

import numpy as np
import pandas as pd
from fastapi import Body, FastAPI, File, Form, HTTPException, Query, UploadFile
from fastapi.concurrency import run_in_threadpool
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, ConfigDict, Field

from ml_service.deficiency_predictor import (
    DeficiencyInputError,
    predict_nutrient_deficiency,
)
from ml_service.explainability import (
    assess_image_quality,
    create_gradcam_artifacts,
    decode_soil_image,
    explain_tabular_detailed,
    predict_image,
)
from ml_service.models import (
    ModelArtifactError,
    capabilities as get_capabilities,
    deficiency_model_status_detail,
    load_hybrid_artifact,
    load_image_artifact,
    load_tabular_artifact,
    load_visible_deficiency_artifact,
    model_metrics_report,
    models_status_report,
)
from ml_service.soil_health import assess_soil_health


MAX_IMAGE_BYTES = 5 * 1024 * 1024
DEFAULT_UNCERTAINTY_THRESHOLD = 0.45
TABULAR_FEATURE_BOUNDS = {
    "nitrogen": (0, 10_000),
    "phosphorus": (0, 10_000),
    "potassium": (0, 10_000),
    "ph": (0, 14),
    "moisture": (0, 100),
    "temperature": (-20, 100),
    "organicMatter": (0, 100),
    "ec": (0, 50),
}
LOGGER = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(_app):
    try:
        get_capabilities()
    except (OSError, KeyError, TypeError, ValueError, RuntimeError):
        LOGGER.exception("One or more configured ML artifacts could not be loaded.")
    yield


app = FastAPI(
    title="Soil Analysis ML Service",
    version="2.0.0",
    description=(
        "FastAPI ML serving for CNN soil-type & visible-deficiency classification, Grad-CAM explainability, "
        "gradient-boosted nutrient deficiency classification, SHAP explanations, "
        "multimodal hybrid fusion, and transparent soil health / degradation risk scoring."
    ),
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:3000",
        "http://127.0.0.1:3000",
        "http://localhost:3001",
        "http://127.0.0.1:3001",
    ],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


class TabularPredictionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    features: dict[str, Any] = Field(min_length=1)


class HybridPredictionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    features: dict[str, Any] | None = None
    image_base64: str | None = Field(default=None, max_length=7_000_000)


class SoilHealthRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    features: dict[str, Any] = Field(min_length=1)
    include_ml_deficiency: bool = True


class DeficiencyPredictionRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    nitrogen: float
    phosphorus: float
    potassium: float
    ph: float
    ec: float | None = None
    organic_matter: float | None = None
    organicMatter: float | None = None
    moisture: float | None = None
    temperature: float | None = None
    soil_type: str | None = None
    soilType: str | None = None


def unavailable(model_name):
    raise HTTPException(
        status_code=503,
        detail={
            "code": "model_not_available",
            "message": f"The {model_name} model is not trained and configured.",
        },
    )


def unavailable_image_task(task, message):
    raise HTTPException(
        status_code=503,
        detail={
            "code": "model_not_available",
            "task": task,
            "message": message,
        },
    )


def validate_soil_measurements(features, allowed_names=None, require_exact=False):
    if require_exact and allowed_names is not None and set(features) != set(allowed_names):
        raise HTTPException(
            status_code=422,
            detail={
                "code": "invalid_features",
                "expected": list(allowed_names),
                "received": sorted(features),
            },
        )
    for name, value in features.items():
        if value is None:
            continue
        if name in ("soilType", "soil_type"):
            if not isinstance(value, str) or len(value.strip()) > 64:
                raise HTTPException(
                    status_code=422,
                    detail={"code": "invalid_feature_value", "feature": name},
                )
            continue
        if name not in TABULAR_FEATURE_BOUNDS:
            raise HTTPException(
                status_code=422,
                detail={"code": "invalid_feature_value", "feature": name},
            )
        if isinstance(value, bool) or not isinstance(value, (int, float)):
            raise HTTPException(
                status_code=422,
                detail={"code": "invalid_feature_value", "feature": name},
            )
        if not math.isfinite(value):
            raise HTTPException(
                status_code=422,
                detail={"code": "invalid_feature_value", "feature": name},
            )
        minimum, maximum = TABULAR_FEATURE_BOUNDS[name]
        if value < minimum or value > maximum:
            raise HTTPException(
                status_code=422,
                detail={
                    "code": "invalid_feature_value",
                    "feature": name,
                    "minimum": minimum,
                    "maximum": maximum,
                },
            )


def validate_tabular_features(features, metadata, allow_missing_optional=False):
    expected = metadata.get("feature_names", [])
    unknown = sorted(set(features) - set(expected))
    if unknown or (not allow_missing_optional and set(features) != set(expected)):
        raise HTTPException(
            status_code=422,
            detail={
                "code": "invalid_features",
                "expected": expected,
                "received": sorted(features),
            },
        )
    numeric_features = metadata.get("numeric_features", [])
    for name, value in features.items():
        if name in numeric_features and (
            isinstance(value, bool) or not isinstance(value, (int, float))
        ):
            raise HTTPException(
                status_code=422,
                detail={"code": "invalid_feature_value", "feature": name},
            )
        if name not in numeric_features and not isinstance(value, str):
            raise HTTPException(
                status_code=422,
                detail={"code": "invalid_feature_value", "feature": name},
            )
        if name in numeric_features and not math.isfinite(value):
            raise HTTPException(
                status_code=422,
                detail={"code": "invalid_feature_value", "feature": name},
            )
        if name in numeric_features:
            minimum, maximum = TABULAR_FEATURE_BOUNDS[name]
            if value < minimum or value > maximum:
                raise HTTPException(
                    status_code=422,
                    detail={
                        "code": "invalid_feature_value",
                        "feature": name,
                        "minimum": minimum,
                        "maximum": maximum,
                    },
                )


def _format_image_prediction(probabilities, metadata, capabilities_snapshot=None):
    classes = metadata["classes"]
    ranked = sorted(
        zip(classes, probabilities, strict=True),
        key=lambda item: float(item[1]),
        reverse=True,
    )
    top3 = [
        {"label": label, "confidence": float(score)}
        for label, score in ranked[:3]
    ]
    best_label, best_score = ranked[0][0], float(ranked[0][1])
    threshold = float(metadata.get("uncertainty_threshold", DEFAULT_UNCERTAINTY_THRESHOLD))
    is_uncertain = best_score < threshold
    calibrated = metadata.get("probabilities_calibrated") is True
    caps = capabilities_snapshot or {}
    limitations = [
        "Experimental dataset-based visual classification; not a laboratory soil test.",
    ]
    if not calibrated:
        limitations.append(
            "The model score is uncalibrated and must not be interpreted as a real-world probability."
        )
    if is_uncertain:
        limitations.append(
            f"Top confidence ({best_score:.2%}) is below the uncertainty threshold ({threshold:.0%}); treat prediction as uncertain/unknown."
        )
    return {
        "target": metadata["target"],
        "prediction": best_label,
        "displayPrediction": "Uncertain / Unknown Soil Type" if is_uncertain else best_label,
        "isUncertain": is_uncertain,
        "uncertaintyThreshold": threshold,
        "top3": top3,
        "modelName": metadata.get("architecture"),
        "confidenceScore": best_score,
        "scores": {
            label: float(score)
            for label, score in zip(classes, probabilities, strict=True)
        },
        "scoresCalibrated": calibrated,
        "modelVersion": metadata.get("model_version", "unversioned"),
        "trainingScope": metadata.get("training_scope"),
        "soilTexture": {
            "available": caps.get("soilTextureClassification", {}).get("available", False),
            "prediction": None,
            "reason": caps.get("soilTextureClassification", {}).get(
                "reason",
                "No verified agricultural soil-texture image dataset or trained model is configured.",
            ),
        },
        "visibleDeficiencySymptoms": {
            "available": caps.get("visibleDeficiencyClassification", {}).get("available", False),
            "prediction": None,
            "reason": caps.get("visibleDeficiencyClassification", {}).get(
                "reason",
                "No verified plant-symptom image dataset or trained model is configured.",
            ),
        },
        "limitations": limitations,
    }


def tabular_result(artifact, features, allow_missing_optional=False):
    model, metadata = artifact
    if metadata.get("target") != "Deficiency_Category":
        unavailable("laboratory deficiency classification")
    validate_tabular_features(features, metadata, allow_missing_optional=allow_missing_optional)
    row = pd.DataFrame([features], columns=metadata["feature_names"])
    probability_rows = np.asarray(model.predict_proba(row), dtype=np.float64)
    classes = [str(value) for value in metadata["classes"]]
    if (
        probability_rows.shape != (1, len(classes))
        or not np.isfinite(probability_rows).all()
        or (probability_rows < 0).any()
        or (probability_rows > 1).any()
        or not np.isclose(probability_rows[0].sum(), 1, atol=1e-5)
    ):
        raise HTTPException(
            status_code=503,
            detail={
                "code": "invalid_model_output",
                "message": "The deficiency classifier returned invalid scores.",
            },
        )
    probabilities = probability_rows[0]
    class_index = int(np.argmax(probabilities))
    calibrated = metadata.get("probabilities_calibrated") is True
    limitations = (
        []
        if calibrated
        else ["The model score is uncalibrated and must not be interpreted as a real-world probability."]
    )
    return {
        "target": metadata["target"],
        "prediction": classes[class_index],
        "modelName": metadata.get("model_name", "tabular_classifier"),
        "confidenceScore": float(probabilities[class_index]),
        "scores": {
            label: float(score)
            for label, score in zip(classes, probabilities, strict=True)
        },
        "scoresCalibrated": calibrated,
        "modelVersion": metadata.get("model_version", "unversioned"),
        "trainingScope": metadata.get("training_scope"),
        "limitations": limitations,
    }


async def _read_and_decode_image(image: UploadFile):
    if image.size is not None and image.size > MAX_IMAGE_BYTES:
        raise HTTPException(status_code=413, detail="Image must be 5 MB or less.")
    content = await image.read(MAX_IMAGE_BYTES + 1)
    if len(content) > MAX_IMAGE_BYTES:
        raise HTTPException(status_code=413, detail="Image must be 5 MB or less.")
    if not content:
        raise HTTPException(status_code=422, detail="Image file is empty.")
    try:
        return await run_in_threadpool(decode_soil_image, content)
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error


def _decode_base64_image(image_base64: str):
    try:
        image_bytes = base64.b64decode(image_base64, validate=True)
    except (binascii.Error, ValueError) as error:
        raise HTTPException(
            status_code=422,
            detail={"code": "invalid_image", "message": "Image data is invalid."},
        ) from error
    if len(image_bytes) > MAX_IMAGE_BYTES:
        raise HTTPException(status_code=413, detail="Image must be 5 MB or less.")
    if not image_bytes:
        raise HTTPException(status_code=422, detail="Image file is empty.")
    try:
        return decode_soil_image(image_bytes)
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error


@app.get("/health")
def health():
    status = get_capabilities()
    loaded_models = {
        "soilTypeImageClassifier": status["imageClassification"].get("modelVersion")
        if status["imageClassification"]["available"]
        else None,
        "nutrientDeficiencyClassifier": status["laboratoryDeficiencyClassification"].get(
            "modelVersion"
        )
        if status["laboratoryDeficiencyClassification"]["available"]
        else None,
        "hybridFusion": status["hybridPrediction"].get("strategy")
        if status["hybridPrediction"]["available"]
        else None,
    }
    return {
        "status": "ok",
        "anyModelAvailable": any(
            status[key]["available"]
            for key in ("imageClassification", "tabularClassification")
        ),
        "loadedModels": loaded_models,
        "capabilities": {
            "imageClassification": status["imageClassification"],
            "soilTextureClassification": status["soilTextureClassification"],
            "visibleDeficiencyClassification": status["visibleDeficiencyClassification"],
            "laboratoryDeficiencyClassification": status[
                "laboratoryDeficiencyClassification"
            ],
            "ruleBasedNpkScreening": status["ruleBasedNpkScreening"],
            "soilHealthAssessment": status["soilHealthAssessment"],
            "hybridPrediction": status["hybridPrediction"],
            "imageExplanation": status["imageExplanation"],
            "tabularExplanation": status["tabularExplanation"],
        },
    }


@app.get("/v1/capabilities")
def capabilities():
    return get_capabilities()


@app.get("/models/status")
def models_status():
    return models_status_report()


@app.get("/model-status")
def model_status():
    return {
        "deficiencyModel": deficiency_model_status_detail(),
        **models_status_report(),
    }


@app.get("/model-metrics")
def model_metrics():
    return model_metrics_report()


@app.get("/model-info")
def model_info():
    """Return unified ML model inventory, versions, capability status, and offline test metrics."""
    return {
        "deficiencyModel": deficiency_model_status_detail(),
        **models_status_report(),
        "capabilities": get_capabilities(),
        "metrics": model_metrics_report(),
    }


@app.post("/v1/predict/tabular")
@app.post("/predict/nutrient-deficiency")
def predict_tabular(request: TabularPredictionRequest):
    try:
        artifact = load_tabular_artifact()
    except ModelArtifactError as error:
        LOGGER.exception("Laboratory deficiency model inference is unavailable.")
        raise HTTPException(
            status_code=503,
            detail={
                "code": "model_artifact_invalid",
                "message": str(error),
            },
        ) from error
    if artifact is None:
        unavailable("laboratory deficiency classification")
    return tabular_result(artifact, request.features)


@app.post("/predict-deficiency")
def predict_deficiency_endpoint(request: DeficiencyPredictionRequest):
    try:
        return predict_nutrient_deficiency(request.model_dump(exclude_none=True))
    except DeficiencyInputError as error:
        raise HTTPException(
            status_code=422,
            detail={"code": "invalid_laboratory_input", "message": str(error)},
        ) from error


@app.post("/v1/predict/image")
@app.post("/predict/soil-image")
@app.post("/predict-soil")
@app.post("/predict-soil-type")
async def predict_soil_image(
    image: UploadFile = File(...),
    include_visible_symptoms: bool = Query(default=True),
):
    artifact = load_image_artifact()
    if artifact is None:
        unavailable("image classification")
    decoded = await _read_and_decode_image(image)
    model, metadata = artifact
    probabilities = await run_in_threadpool(predict_image, model, decoded, metadata)
    caps = get_capabilities()
    result = _format_image_prediction(probabilities, metadata, caps)
    if include_visible_symptoms:
        vis_artifact = load_visible_deficiency_artifact()
        if vis_artifact is not None:
            vis_model, vis_meta = vis_artifact
            vis_probs = await run_in_threadpool(predict_image, vis_model, decoded, vis_meta)
            vis_fmt = _format_image_prediction(vis_probs, vis_meta, caps)
            result["visibleDeficiencySymptoms"] = {
                "available": True,
                "prediction": vis_fmt["displayPrediction"],
                "rawPrediction": vis_fmt["prediction"],
                "confidenceScore": vis_fmt["confidenceScore"],
                "isUncertain": vis_fmt["isUncertain"],
                "top3": vis_fmt["top3"],
                "scores": vis_fmt["scores"],
                "scoresCalibrated": vis_fmt["scoresCalibrated"],
                "modelName": vis_fmt["modelName"],
                "modelVersion": vis_fmt["modelVersion"],
                "caveat": "Experimental plant leaf foliar symptom model; visible symptoms do not measure soil laboratory NPK concentrations.",
            }
    return result


@app.post("/v1/predict/texture")
@app.post("/predict-texture")
def predict_soil_texture(image: UploadFile = File(...)):
    unavailable_image_task(
        "soil_texture",
        "No verified agricultural soil-texture image dataset or trained model is configured.",
    )


@app.post("/v1/predict/visible-deficiency")
@app.post("/predict/visible-deficiency")
async def predict_visible_deficiency(image: UploadFile = File(...)):
    artifact = load_visible_deficiency_artifact()
    if artifact is None:
        unavailable_image_task(
            "visible_deficiency",
            "No verified plant-symptom image dataset or trained model is configured.",
        )
    decoded = await _read_and_decode_image(image)
    model, metadata = artifact
    probabilities = await run_in_threadpool(predict_image, model, decoded, metadata)
    caps = get_capabilities()
    formatted = _format_image_prediction(probabilities, metadata, caps)
    formatted["caveat"] = (
        "Experimental plant leaf foliar symptom classification; visible symptoms do not directly quantify soil NPK concentration."
    )
    return formatted


@app.post("/v1/predict/hybrid")
def predict_hybrid_strict(request: HybridPredictionRequest):
    available = get_capabilities()["hybridPrediction"]["available"]
    if not available:
        unavailable("validated hybrid")
    if not request.features or not request.image_base64:
        raise HTTPException(
            status_code=422,
            detail={"code": "missing_inputs", "message": "Both features and image_base64 are required."},
        )

    tabular_artifact = load_tabular_artifact()
    image_artifact = load_image_artifact()
    tabular = tabular_result(tabular_artifact, request.features)
    decoded = _decode_base64_image(request.image_base64)
    image_model, image_metadata = image_artifact
    image_scores = predict_image(image_model, decoded, image_metadata)

    hybrid_artifact = load_hybrid_artifact()
    if hybrid_artifact is not None:
        meta_model, hybrid_metadata = hybrid_artifact
        fusion_input = np.hstack([np.asarray(image_scores), np.asarray(list(tabular["scores"].values()))]).reshape(1, -1)
        probs = meta_model.predict_proba(fusion_input)[0]
        classes = [str(c) for c in meta_model.classes_]
        combined_scores = {label: float(score) for label, score in zip(classes, probs, strict=True)}
        return {
            "target": hybrid_metadata["target"],
            "prediction": max(combined_scores, key=combined_scores.get),
            "scores": combined_scores,
            "scoresCalibrated": bool(hybrid_metadata.get("probabilities_calibrated")),
            "fusion": {"strategy": hybrid_metadata.get("strategy")},
            "modelVersions": {
                "image": image_metadata.get("model_version", "unversioned"),
                "tabular": tabular_artifact[1].get("model_version", "unversioned"),
                "hybrid": hybrid_metadata.get("model_version", "unversioned"),
            },
        }

    classes = image_metadata["classes"]
    fusion = tabular_artifact[1]["fusion"]
    tabular_scores = tabular["scores"]
    combined_scores = {
        label: (
            fusion["tabular_weight"] * tabular_scores[label]
            + fusion["image_weight"] * float(score)
        )
        for label, score in zip(classes, image_scores, strict=True)
    }
    return {
        "target": image_metadata["target"],
        "prediction": max(combined_scores, key=combined_scores.get),
        "scores": combined_scores,
        "scoresCalibrated": True,
        "fusion": fusion,
        "modelVersions": {
            "image": image_metadata.get("model_version", "unversioned"),
            "tabular": tabular_artifact[1].get("model_version", "unversioned"),
        },
    }


@app.post("/predict/hybrid")
@app.post("/predict-hybrid")
async def predict_hybrid_unified(request: HybridPredictionRequest):
    """Unified multimodal endpoint handling optional image, structured inputs, and diagnostic fusion."""
    if not request.features and not request.image_base64:
        raise HTTPException(
            status_code=422,
            detail={
                "code": "missing_inputs",
                "message": "Provide at least soil measurements (features) or an image (image_base64).",
            },
        )

    caps = get_capabilities()
    image_results = None
    visible_symptom_results = None
    structured_results = None
    soil_health = None
    fusion_results = {
        "available": False,
        "prediction": None,
        "confidenceScore": None,
        "scores": None,
        "reason": caps["hybridPrediction"].get("reason"),
    }

    if request.image_base64:
        decoded = await run_in_threadpool(_decode_base64_image, request.image_base64)
        img_quality = await run_in_threadpool(assess_image_quality, decoded)
        image_artifact = load_image_artifact()
        if image_artifact is None:
            image_results = {
                "available": False,
                "quality": img_quality,
                "reason": "No trained soil image classifier is configured.",
            }
        else:
            image_model, image_metadata = image_artifact
            probs = await run_in_threadpool(predict_image, image_model, decoded, image_metadata)
            image_results = {
                "available": True,
                "quality": img_quality,
                **_format_image_prediction(probs, image_metadata, caps),
            }
        vis_artifact = load_visible_deficiency_artifact()
        if vis_artifact is not None:
            vis_model, vis_meta = vis_artifact
            vis_probs = await run_in_threadpool(predict_image, vis_model, decoded, vis_meta)
            vis_fmt = _format_image_prediction(vis_probs, vis_meta, caps)
            visible_symptom_results = {
                "available": True,
                "prediction": vis_fmt["displayPrediction"],
                "rawPrediction": vis_fmt["prediction"],
                "confidenceScore": vis_fmt["confidenceScore"],
                "isUncertain": vis_fmt["isUncertain"],
                "top3": vis_fmt["top3"],
                "modelVersion": vis_fmt["modelVersion"],
            }

    if request.features:
        validate_soil_measurements(request.features)
        ml_deficiency = None
        tabular_available = False
        tabular_reason = caps["laboratoryDeficiencyClassification"].get("reason")
        shap_explanation = None
        try:
            tabular_artifact = load_tabular_artifact()
        except ModelArtifactError as error:
            tabular_artifact = None
            tabular_reason = str(error)

        if tabular_artifact is not None:
            model_obj, tab_meta = tabular_artifact
            expected_feats = tab_meta.get("feature_names", [])
            required_core = {"nitrogen", "phosphorus", "potassium", "ph"} & set(expected_feats)
            unknown_keys = sorted(set(request.features) - set(expected_feats) - set(TABULAR_FEATURE_BOUNDS) - {"soilType", "soil_type"})
            missing_core = sorted(required_core - set(request.features))
            if not unknown_keys and not missing_core:
                subset = {k: request.features[k] for k in expected_feats if k in request.features}
                try:
                    ml_deficiency = tabular_result(
                        tabular_artifact, subset, allow_missing_optional=True
                    )
                    ml_deficiency["imputedFeatures"] = [k for k in expected_feats if k not in request.features]
                    tabular_available = True
                    tabular_reason = None
                    try:
                        shap_explanation = explain_tabular_detailed(
                            model_obj,
                            tab_meta,
                            {k: request.features[k] for k in expected_feats if k in request.features},
                        )
                    except (RuntimeError, AttributeError, ValueError, KeyError, TypeError):
                        shap_explanation = None
                except HTTPException as exc:
                    tabular_reason = f"Input schema mismatch: {exc.detail}"
            else:
                tabular_reason = f"Trained GBDT classifier requires core inputs: {missing_core or unknown_keys}"

        soil_health = assess_soil_health(request.features, ml_deficiency=ml_deficiency)
        structured_results = {
            "mlAvailable": tabular_available,
            "mlReason": tabular_reason,
            "mlPrediction": ml_deficiency,
            "shapExplanation": shap_explanation,
            "ruleBasedScreening": soil_health["nutrientDeficiencyDiagnosis"],
        }

    if (
        caps["hybridPrediction"]["available"]
        and request.features
        and request.image_base64
        and image_results
        and image_results.get("available")
        and structured_results
        and structured_results.get("mlAvailable")
    ):
        strict_res = await run_in_threadpool(predict_hybrid_strict, request)
        fusion_results = {
            "available": True,
            "pairedSampleModelTrained": True,
            "prediction": strict_res["prediction"],
            "confidenceScore": max(strict_res["scores"].values()),
            "scores": strict_res["scores"],
            "scoresCalibrated": strict_res["scoresCalibrated"],
            "strategy": strict_res["fusion"].get("strategy"),
            "modelVersions": strict_res["modelVersions"],
        }
    elif (
        image_results
        and image_results.get("available")
        and structured_results
        and structured_results.get("mlAvailable")
    ):
        img_conf = float(image_results.get("confidenceScore") or 0.0)
        img_quality_score = float((image_results.get("quality") or {}).get("imageQualityScore") or 0.7)
        img_quality_flag = (image_results.get("quality") or {}).get("qualityFlag") or "fair"
        img_uncertain = bool(image_results.get("isUncertain"))

        tab_pred = structured_results["mlPrediction"]
        tab_conf = float(tab_pred.get("confidenceScore") or 0.0)
        completeness_ratio = float(soil_health.get("completenessRatio") or 1.0)
        imputed_feats = tab_pred.get("imputedFeatures") or []

        raw_img_rel = img_quality_score * (0.45 if img_uncertain else 1.0) * (0.55 if img_quality_flag == "poor" else 1.0)
        raw_tab_rel = max(0.35, completeness_ratio * (0.85 if imputed_feats else 1.0)) * 1.35
        total_rel = max(1e-6, raw_img_rel + raw_tab_rel)
        w_img = round(raw_img_rel / total_rel, 4)
        w_tab = round(1.0 - w_img, 4)
        combined_conf = round(w_img * img_conf + w_tab * tab_conf, 4)

        quality_notes = []
        if img_quality_flag == "poor" or img_uncertain:
            quality_notes.append(
                f"Image contribution automatically reduced (weight {w_img:.0%}) due to "
                f"{'low visual quality' if img_quality_flag == 'poor' else 'classification uncertainty'}."
            )
        if imputed_feats or completeness_ratio < 0.95:
            quality_notes.append(
                f"Structured completeness {completeness_ratio:.0%} factored into modality weighting."
            )

        soil_type_label = image_results.get("displayPrediction") or image_results.get("prediction")
        def_label = tab_pred.get("prediction", "").replace("_", " ")
        fusion_results = {
            "available": True,
            "pairedSampleModelTrained": False,
            "prediction": f"{soil_type_label} · {def_label}",
            "confidenceScore": combined_conf,
            "scores": tab_pred.get("scores"),
            "scoresCalibrated": bool(tab_pred.get("scoresCalibrated")),
            "strategy": "reliability_weighted_late_fusion",
            "modalityWeights": {"image": w_img, "structured": w_tab},
            "imageQuality": image_results.get("quality"),
            "qualityNotes": quality_notes,
            "modelVersions": {
                "image": image_results.get("modelVersion"),
                "tabular": tab_pred.get("modelVersion"),
                **(
                    {"visibleDeficiency": visible_symptom_results.get("modelVersion")}
                    if visible_symptom_results
                    else {}
                ),
            },
            "summary": (
                f"Visual soil classifier indicates {soil_type_label} ({img_conf:.1%}, weight {w_img:.0%}); "
                f"structured GBDT laboratory model predicts {def_label} ({tab_conf:.1%}, weight {w_tab:.0%})."
            ),
            "note": (
                "Reliability-weighted diagnostic late fusion using image quality and structured lab completeness; "
                "no paired image+lab yield-trial dataset exists for supervised cross-modal weight fitting."
            ),
        }
    elif image_results and image_results.get("available"):
        img_conf = float(image_results.get("confidenceScore") or 0.0)
        soil_type_label = image_results.get("displayPrediction") or image_results.get("prediction")
        fusion_results = {
            "available": True,
            "pairedSampleModelTrained": False,
            "prediction": soil_type_label,
            "confidenceScore": img_conf,
            "scores": image_results.get("scores"),
            "scoresCalibrated": bool(image_results.get("scoresCalibrated")),
            "strategy": "image_only_fallback",
            "modalityWeights": {"image": 1.0, "structured": 0.0},
            "imageQuality": image_results.get("quality"),
            "qualityNotes": ["Structured laboratory measurements unavailable; running image-only diagnosis."],
            "modelVersions": {"image": image_results.get("modelVersion")},
            "summary": f"Image-only prediction: {soil_type_label} ({img_conf:.1%}).",
            "note": "Structured lab inputs missing; soil deficiency prediction requires laboratory parameters.",
        }
    elif structured_results and structured_results.get("mlAvailable"):
        tab_pred = structured_results["mlPrediction"]
        tab_conf = float(tab_pred.get("confidenceScore") or 0.0)
        def_label = tab_pred.get("prediction", "").replace("_", " ")
        fusion_results = {
            "available": True,
            "pairedSampleModelTrained": False,
            "prediction": def_label,
            "confidenceScore": tab_conf,
            "scores": tab_pred.get("scores"),
            "scoresCalibrated": bool(tab_pred.get("scoresCalibrated")),
            "strategy": "structured_only_fallback",
            "modalityWeights": {"image": 0.0, "structured": 1.0},
            "qualityNotes": ["Soil image unavailable; running structured laboratory GBDT diagnosis."],
            "modelVersions": {"tabular": tab_pred.get("modelVersion")},
            "summary": f"Structured lab prediction: {def_label} ({tab_conf:.1%}).",
            "note": "Image input omitted; soil type classification requires an uploaded soil photo.",
        }

    return {
        "imageResults": image_results,
        "visibleSymptomResults": visible_symptom_results,
        "structuredResults": structured_results,
        "soilHealth": soil_health,
        "fusionResults": fusion_results,
        "confidence": {
            "imageConfidence": image_results.get("confidenceScore") if image_results else None,
            "imageUncertain": image_results.get("isUncertain") if image_results else None,
            "visibleSymptomConfidence": (
                visible_symptom_results.get("confidenceScore")
                if visible_symptom_results
                else None
            ),
            "structuredConfidence": (
                structured_results["mlPrediction"].get("confidenceScore")
                if structured_results and structured_results.get("mlPrediction")
                else None
            ),
            "fusionConfidence": fusion_results.get("confidenceScore"),
        },
        "modelAvailability": {
            "soilTypeImage": caps["imageClassification"]["available"],
            "soilTexture": caps["soilTextureClassification"]["available"],
            "visibleDeficiency": caps["visibleDeficiencyClassification"]["available"],
            "nutrientDeficiencyML": caps["laboratoryDeficiencyClassification"]["available"],
            "hybridFusion": bool(fusion_results.get("available")),
            "gradcam": caps["imageExplanation"]["available"],
            "shap": caps["tabularExplanation"]["available"],
            "soilHealthRules": True,
        },
    }


@app.post("/v1/explain/tabular")
@app.post("/explain/shap")
@app.post("/explain-shap")
def explain_tabular_prediction(payload: dict[str, Any] = Body(...)):
    if not isinstance(payload, dict) or not payload:
        raise HTTPException(status_code=422, detail={"code": "invalid_features", "message": "Request body must be a non-empty JSON object."})
    if "features" in payload:
        raw_features = payload["features"]
        if len(payload) > 1 or not isinstance(raw_features, dict) or not raw_features:
            raise HTTPException(status_code=422, detail={"code": "invalid_features", "message": "features must be a non-empty object."})
    elif "parameters" in payload and isinstance(payload["parameters"], dict) and len(payload) == 1:
        raw_features = payload["parameters"]
    else:
        raw_features = payload

    try:
        artifact = load_tabular_artifact()
    except ModelArtifactError as error:
        LOGGER.exception("Laboratory deficiency model explanation is unavailable.")
        raise HTTPException(
            status_code=503,
            detail={
                "code": "model_artifact_invalid",
                "message": str(error),
            },
        ) from error
    if artifact is None:
        unavailable("laboratory deficiency classification")
    model, metadata = artifact
    expected = metadata.get("feature_names", [])
    features = dict(raw_features)
    if "organic_matter" in features and "organicMatter" not in features and "organicMatter" in expected:
        features["organicMatter"] = features.pop("organic_matter")
    unknown = sorted(set(features) - set(expected))
    required_core = {"nitrogen", "phosphorus", "potassium", "ph"} & set(expected)
    missing_core = sorted(required_core - set(features))
    if unknown or missing_core:
        raise HTTPException(
            status_code=422,
            detail={
                "code": "invalid_features",
                "expected": expected,
                "received": sorted(features),
            },
        )
    validate_tabular_features(
        features,
        {
            **metadata,
            "feature_names": [f for f in expected if f in features],
        },
    )
    try:
        detailed = explain_tabular_detailed(model, metadata, features)
        return {
            "target": metadata["target"],
            "predictedClass": detailed["predictedClass"],
            "baseValue": detailed["baseValue"],
            "method": detailed["method"],
            "modelName": metadata.get("model_name"),
            "modelVersion": metadata.get("model_version", "unversioned"),
            "contributions": detailed["contributions"],
            "explanations": detailed["contributions"][:10],
        }
    except RuntimeError as error:
        raise HTTPException(
            status_code=503,
            detail={"code": "explainer_not_available", "message": str(error)},
        ) from error


@app.post("/v1/explain/image")
@app.post("/explain/gradcam")
@app.post("/explain-gradcam")
async def explain_image_prediction(
    image: UploadFile = File(...),
    task: str = Query(default="soil_type"),
):
    if task == "visible_deficiency":
        artifact = load_visible_deficiency_artifact()
        task_label = "visible deficiency classification"
    else:
        artifact = load_image_artifact()
        task_label = "image classification"
    if artifact is None:
        unavailable(task_label)
    decoded = await _read_and_decode_image(image)
    model, metadata = artifact
    probabilities = await run_in_threadpool(predict_image, model, decoded, metadata)
    formatted = _format_image_prediction(probabilities, metadata)
    class_index = int(np.argmax(probabilities))
    try:
        artifacts = await run_in_threadpool(
            create_gradcam_artifacts, model, decoded, class_index, metadata
        )
    except ValueError as error:
        raise HTTPException(status_code=422, detail=str(error)) from error
    return {
        "target": metadata["target"],
        "prediction": formatted["prediction"],
        "displayPrediction": formatted["displayPrediction"],
        "isUncertain": formatted["isUncertain"],
        "confidenceScore": formatted["confidenceScore"],
        "top3": formatted["top3"],
        "modelName": metadata.get("architecture"),
        "modelVersion": metadata.get("model_version", "unversioned"),
        "targetLayer": artifacts["targetLayer"],
        "originalPngBase64": artifacts["originalPngBase64"],
        "heatmapPngBase64": artifacts["heatmapPngBase64"],
        "overlayPngBase64": artifacts["overlayPngBase64"],
        "gradcamPngBase64": artifacts["overlayPngBase64"],
    }


@app.post("/analyze-soil")
async def analyze_soil_complete(
    image: UploadFile | None = File(default=None),
    parameters: str | None = Form(default=None),
    nitrogen: float | None = Form(default=None),
    phosphorus: float | None = Form(default=None),
    potassium: float | None = Form(default=None),
    ph: float | None = Form(default=None),
    organic_matter: float | None = Form(default=None),
    moisture: float | None = Form(default=None),
    temperature: float | None = Form(default=None),
    ec: float | None = Form(default=None),
    soil_type: str | None = Form(default=None),
    include_gradcam: bool = Form(default=True),
):
    """Complete Week 1-4 analysis pipeline endpoint combining image CNNs, GBDT deficiency, Grad-CAM, SHAP, and soil health."""
    lab_features: dict[str, Any] = {}
    if parameters:
        try:
            parsed = json.loads(parameters)
            if isinstance(parsed, dict):
                lab_features.update(parsed)
        except json.JSONDecodeError as error:
            raise HTTPException(status_code=422, detail="parameters must be valid JSON.") from error

    for key, val in (
        ("nitrogen", nitrogen),
        ("phosphorus", phosphorus),
        ("potassium", potassium),
        ("ph", ph),
        ("organicMatter", organic_matter),
        ("moisture", moisture),
        ("temperature", temperature),
        ("ec", ec),
        ("soilType", soil_type),
    ):
        if val is not None:
            lab_features[key] = val

    if not image and not lab_features:
        raise HTTPException(
            status_code=422,
            detail={"code": "missing_inputs", "message": "Provide a soil image or soil laboratory measurements."},
        )

    image_b64 = None
    gradcam_res = None
    if image is not None:
        raw_bytes = await image.read(MAX_IMAGE_BYTES + 1)
        if len(raw_bytes) > MAX_IMAGE_BYTES:
            raise HTTPException(status_code=413, detail="Image must be 5 MB or less.")
        if not raw_bytes:
            raise HTTPException(status_code=422, detail="Image file is empty.")
        image_b64 = base64.b64encode(raw_bytes).decode("ascii")
        if include_gradcam:
            img_art = load_image_artifact()
            if img_art is not None:
                decoded = await run_in_threadpool(decode_soil_image, raw_bytes)
                img_model, img_meta = img_art
                probs = await run_in_threadpool(predict_image, img_model, decoded, img_meta)
                gradcam_res = await run_in_threadpool(
                    create_gradcam_artifacts, img_model, decoded, int(np.argmax(probs)), img_meta
                )

    deficiency_report = None
    if lab_features:
        try:
            deficiency_report = predict_nutrient_deficiency(lab_features)
        except DeficiencyInputError as error:
            raise HTTPException(
                status_code=422,
                detail={"code": "invalid_laboratory_input", "message": str(error)},
            ) from error

    clean_hybrid_features = {k: v for k, v in lab_features.items() if k in TABULAR_FEATURE_BOUNDS}
    hybrid_payload = await predict_hybrid_unified(
        HybridPredictionRequest(
            features=clean_hybrid_features or None,
            image_base64=image_b64,
        )
    )

    nutrients = (deficiency_report or {}).get("nutrient_predictions") or {}
    soil_health = hybrid_payload.get("soilHealth") or {}
    caps = get_capabilities()
    visible_res = (
        hybrid_payload.get("visibleSymptomResults")
        or (hybrid_payload.get("imageResults") or {}).get("visibleDeficiencySymptoms")
    )
    model_versions = {
        "soilType": (hybrid_payload.get("imageResults") or {}).get("modelVersion"),
        "visibleDeficiency": (visible_res or {}).get("modelVersion"),
        "tabularDeficiency": (deficiency_report or {}).get("model_version"),
        "fusion": (hybrid_payload.get("fusionResults") or {}).get("modelVersion"),
    }
    return {
        "analyzed_at": datetime.now(timezone.utc).isoformat(),
        "soil_type": hybrid_payload.get("imageResults"),
        "soil_texture": {
            "available": caps["soilTextureClassification"]["available"],
            "prediction": None,
            "reason": caps["soilTextureClassification"].get("reason"),
        },
        "visible_deficiency_symptoms": visible_res,
        "nitrogen_deficiency_status": nutrients.get("nitrogen"),
        "phosphorus_deficiency_status": nutrients.get("phosphorus"),
        "potassium_deficiency_status": nutrients.get("potassium"),
        "overall_deficiency_category": (deficiency_report or {}).get("predicted_category"),
        "prediction_confidence": {
            **(hybrid_payload.get("confidence") or {}),
            "deficiencyConfidence": (deficiency_report or {}).get("confidence"),
        },
        "soil_health_score": soil_health.get("soilHealthScore"),
        "soil_degradation_risk_index": soil_health.get("degradationRiskIndex"),
        "soil_health_details": soil_health,
        "fusion_results": hybrid_payload.get("fusionResults"),
        "gradcam_visualization": gradcam_res,
        "shap_feature_contributions": (deficiency_report or {}).get("shap_explanation"),
        "model_version": model_versions,
        "model_and_prediction_status": {
            "predictionType": (deficiency_report or {}).get("prediction_type"),
            "labelProvenance": (deficiency_report or {}).get("label_provenance"),
            "evaluationStatus": (deficiency_report or {}).get("evaluation_status"),
            "modelAvailability": hybrid_payload.get("modelAvailability"),
        },
        "recommendations": (
            soil_health.get("recommendations")
            or (deficiency_report or {}).get("recommendations")
            or []
        ),
    }


@app.post("/predict/soil-health")
def predict_soil_health(request: SoilHealthRequest):
    validate_soil_measurements(request.features)
    ml_deficiency = None
    if request.include_ml_deficiency:
        try:
            tabular_artifact = load_tabular_artifact()
            if tabular_artifact is not None:
                _, metadata = tabular_artifact
                if set(metadata.get("feature_names", [])).issubset(request.features):
                    subset = {
                        k: request.features[k] for k in metadata["feature_names"]
                    }
                    ml_deficiency = tabular_result(tabular_artifact, subset)
        except (ModelArtifactError, HTTPException):
            ml_deficiency = None
    return assess_soil_health(request.features, ml_deficiency=ml_deficiency)
