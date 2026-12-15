import base64
import io
import threading

import numpy as np
import torch
from PIL import Image, ImageOps
from torchvision import transforms

from ml_service.image_architectures import (
    image_classifier_head,
    image_gradcam_layer,
    image_gradcam_layer_name,
)

_GRADCAM_LOCK = threading.Lock()
DEFAULT_NORMALIZATION = {
    "mean": [0.485, 0.456, 0.406],
    "std": [0.229, 0.224, 0.225],
}


def image_transform(metadata=None):
    metadata = metadata or {}
    input_size = metadata.get("input_size", [224, 224])
    normalization = metadata.get("normalization", DEFAULT_NORMALIZATION)
    return transforms.Compose(
        [
            transforms.Resize(tuple(input_size)),
            transforms.ToTensor(),
            transforms.Normalize(
                mean=normalization["mean"],
                std=normalization["std"],
            ),
        ]
    )


def decode_soil_image(content):
    try:
        with Image.open(io.BytesIO(content)) as source:
            if source.format not in {"JPEG", "PNG", "WEBP"}:
                raise ValueError("Upload a JPEG, PNG, or WebP soil image.")
            if source.width * source.height > 20_000_000:
                raise ValueError("Image dimensions must not exceed 20 megapixels.")
            image = ImageOps.exif_transpose(source).convert("RGB")
        image.thumbnail((1200, 1200))
        return image
    except ValueError:
        raise
    except Exception as error:
        raise ValueError("The uploaded image could not be decoded.") from error


def assess_image_quality(image: Image.Image) -> dict:
    """Compute interpretable visual quality indicators (sharpness, contrast, exposure) for weighting."""
    if not hasattr(image, "convert"):
        return {
            "imageQualityScore": 0.7,
            "sharpness": 0.0,
            "contrast": 0.0,
            "clippedRatio": 0.0,
            "qualityFlag": "fair",
        }
    gray = np.asarray(image.convert("L"), dtype=np.float32)
    if gray.size < 16:
        return {
            "imageQualityScore": 0.25,
            "sharpness": 0.0,
            "contrast": 0.0,
            "clippedRatio": 1.0,
            "qualityFlag": "poor",
        }
    laplacian = (
        -4.0 * gray[1:-1, 1:-1]
        + gray[:-2, 1:-1]
        + gray[2:, 1:-1]
        + gray[1:-1, :-2]
        + gray[1:-1, 2:]
    )
    sharpness_var = float(np.var(laplacian)) if laplacian.size else 0.0
    contrast_std = float(np.std(gray))
    clipped = float(np.mean((gray < 10.0) | (gray > 246.0)))
    sharpness_norm = min(1.0, sharpness_var / 140.0)
    contrast_norm = min(1.0, contrast_std / 36.0)
    exposure_norm = max(0.0, 1.0 - clipped * 1.4)
    score = round(
        max(0.05, min(0.99, 0.42 * sharpness_norm + 0.36 * contrast_norm + 0.22 * exposure_norm)),
        3,
    )
    flag = "good" if score >= 0.65 else ("fair" if score >= 0.42 else "poor")
    return {
        "imageQualityScore": score,
        "sharpness": round(sharpness_var, 2),
        "contrast": round(contrast_std, 2),
        "clippedRatio": round(clipped, 4),
        "qualityFlag": flag,
    }


def predict_image(model, image, metadata=None):
    metadata = metadata or {}
    temperature = float(metadata.get("temperature", 1.0) or 1.0)
    if temperature <= 0:
        temperature = 1.0
    tensor = image_transform(metadata)(image).unsqueeze(0)
    with torch.inference_mode():
        logits = model(tensor)
        probabilities = torch.softmax(logits / temperature, dim=1)[0].tolist()
    return probabilities


def _encode_png(pil_image):
    buffer = io.BytesIO()
    pil_image.save(buffer, format="PNG")
    return base64.b64encode(buffer.getvalue()).decode("ascii")


def _apply_jet_colormap(normalized_heatmap: np.ndarray) -> np.ndarray:
    """Convert a [0, 1] 2D array into an RGB heatmap using matplotlib's jet colormap."""
    import matplotlib

    cmap = matplotlib.colormaps["jet"]
    rgba = cmap(np.clip(normalized_heatmap, 0.0, 1.0))
    return (rgba[:, :, :3] * 255).astype(np.uint8)


def create_gradcam_artifacts(model, image, class_index, metadata=None):
    """Generate Grad-CAM colorized heatmap, overlay on original image, and target layer info."""
    activations = []
    gradients = []
    architecture = (metadata or {}).get("architecture", "resnet50")
    target_layer = image_gradcam_layer(model, architecture)
    target_layer_name = image_gradcam_layer_name(architecture)

    def capture_activations(_module, _inputs, output):
        activations.append(output)

    def capture_gradients(_module, _gradient_input, gradient_output):
        gradients.append(gradient_output[0])

    if class_index < 0 or class_index >= image_classifier_head(
        model,
        architecture,
    ).out_features:
        raise ValueError("Grad-CAM class index is outside the model class range.")

    with _GRADCAM_LOCK:
        forward_hook = target_layer.register_forward_hook(capture_activations)
        backward_hook = target_layer.register_full_backward_hook(capture_gradients)
        tensor = image_transform(metadata)(image).unsqueeze(0)

        try:
            model.zero_grad(set_to_none=True)
            logits = model(tensor)
            logits[0, class_index].backward()
            activation = activations[0][0]
            gradient = gradients[0][0]
            weights = gradient.mean(dim=(1, 2), keepdim=True)
            heatmap = torch.relu((weights * activation).sum(dim=0))
            heatmap = heatmap / heatmap.max().clamp(min=1e-8)
            heatmap = torch.nn.functional.interpolate(
                heatmap[None, None],
                size=(image.height, image.width),
                mode="bilinear",
                align_corners=False,
            )[0, 0]
            heatmap_norm = heatmap.detach().cpu().numpy()
            heatmap_rgb = _apply_jet_colormap(heatmap_norm)
            heatmap_image = Image.fromarray(heatmap_rgb, mode="RGB")

            original_rgb = image.convert("RGB")
            original_array = np.asarray(original_rgb, dtype=np.float32)
            alpha = 0.45 * np.clip(heatmap_norm, 0.15, 1.0)[:, :, None]
            overlay_array = (
                (1.0 - alpha) * original_array + alpha * heatmap_rgb.astype(np.float32)
            ).clip(0, 255).astype(np.uint8)
            overlay_image = Image.fromarray(overlay_array, mode="RGB")

            return {
                "targetLayer": target_layer_name,
                "originalPngBase64": _encode_png(original_rgb),
                "heatmapPngBase64": _encode_png(heatmap_image),
                "overlayPngBase64": _encode_png(overlay_image),
            }
        finally:
            forward_hook.remove()
            backward_hook.remove()


def create_gradcam(model, image, class_index, metadata=None):
    """Backward-compatible wrapper returning the Grad-CAM overlay PNG base64 string."""
    return create_gradcam_artifacts(model, image, class_index, metadata)["overlayPngBase64"]


def _unwrap_tree_classifier(classifier):
    """Extract the underlying tree estimator if wrapped by CalibratedClassifierCV or label encoders."""
    current = classifier
    for _ in range(5):
        if hasattr(current, "calibrated_classifiers_") and current.calibrated_classifiers_:
            current = current.calibrated_classifiers_[0].estimator
            continue
        if hasattr(current, "model_"):
            current = current.model_
            continue
        if hasattr(current, "estimator"):
            current = current.estimator
            continue
        break
    return current


def _compute_shap_matrix(shap, base_estimator, classifier, transformed, background=None):
    """Compute SHAP values using TreeExplainer when compatible, falling back otherwise."""
    if hasattr(base_estimator, "estimators_") and isinstance(
        getattr(classifier, "classes_", None), list
    ):
        # MultiOutputClassifier: explain the first positive/highest-confidence binary estimator
        first_est = base_estimator.estimators_[0]
        explainer = shap.TreeExplainer(first_est)
        return explainer, explainer.shap_values(transformed), "TreeExplainer (MultiOutput)"
    try:
        explainer = shap.TreeExplainer(base_estimator)
        return explainer, explainer.shap_values(transformed), "TreeExplainer"
    except Exception:
        bg = background if background is not None else np.zeros((1, transformed.shape[1]), dtype=float)
        explainer = shap.KernelExplainer(classifier.predict_proba, bg)
        return explainer, explainer.shap_values(transformed, nsamples=64), "KernelExplainer"


def explain_tabular_detailed(model, metadata, features):
    """Compute genuine per-sample SHAP explanations for the predicted deficiency class."""
    try:
        import shap
    except ImportError as error:
        raise RuntimeError(
            "SHAP is not installed. Install the ML service requirements."
        ) from error

    import pandas as pd

    frame = pd.DataFrame([features], columns=metadata["feature_names"])
    preprocessing = model.named_steps["preprocessor"]
    classifier = model.named_steps["classifier"]
    transformed = preprocessing.transform(frame)
    if hasattr(transformed, "toarray"):
        transformed = transformed.toarray()

    base_estimator = _unwrap_tree_classifier(classifier)
    explainer, values, method_name = _compute_shap_matrix(
        shap, base_estimator, classifier, transformed
    )
    preds = model.predict(frame)
    if metadata.get("task") == "multilabel_classification":
        classes = [str(c) for c in metadata.get("classes", [])]
        probs = np.asarray(model.predict_proba(frame), dtype=float)
        # predict_proba on MultiOutputClassifier returns list of (1, 2) or ndarray
        if isinstance(probs, list) or probs.ndim == 3:
            pos_scores = [float(p[0][1]) if np.asarray(p).shape[-1] > 1 else float(p[0][0]) for p in probs]
        else:
            pos_scores = probs[0].tolist()
        predicted_class = int(np.argmax(pos_scores)) if pos_scores else 0
        predicted_label = classes[predicted_class] if classes else str(preds[0])
    else:
        predicted_label = str(preds[0])
        classes = [str(c) for c in getattr(classifier, "classes_", metadata.get("classes", []))]
        predicted_class = classes.index(predicted_label)

    if isinstance(values, list):
        target_idx = predicted_class if predicted_class < len(values) else -1
        class_values = np.asarray(values[target_idx])[0]
    else:
        array = np.asarray(values)
        if array.ndim == 3:
            target_idx = predicted_class if predicted_class < array.shape[2] else 0
            class_values = array[0, :, target_idx]
        else:
            class_values = array[0]

    expected_value = getattr(explainer, "expected_value", 0.0)
    if isinstance(expected_value, (list, np.ndarray)):
        expected_arr = np.asarray(expected_value).reshape(-1)
        base_value = float(
            expected_arr[predicted_class] if predicted_class < len(expected_arr) else expected_arr[0]
        )
    else:
        base_value = float(expected_value)

    transformed_names = [str(name) for name in preprocessing.get_feature_names_out()]
    transformed_row = np.asarray(transformed[0], dtype=float).tolist()
    contributions = []
    for raw_name, feat_val, shap_val in zip(
        transformed_names, transformed_row, class_values, strict=True
    ):
        clean_name = raw_name.split("__", 1)[-1]
        was_imputed = clean_name not in features or features.get(clean_name) is None
        input_val = feat_val if was_imputed else features.get(clean_name)
        contrib = float(shap_val)
        contributions.append(
            {
                "feature": clean_name,
                "transformedFeature": raw_name,
                "value": float(input_val) if isinstance(input_val, (int, float)) else input_val,
                "imputed": was_imputed,
                "contribution": contrib,
                "absContribution": abs(contrib),
                "direction": "positive" if contrib > 0 else ("negative" if contrib < 0 else "neutral"),
            }
        )

    contributions.sort(key=lambda item: item["absContribution"], reverse=True)
    return {
        "available": True,
        "predictedClass": predicted_label,
        "baseValue": base_value,
        "contributions": contributions[:15],
        "topInfluential": [item["feature"] for item in contributions[:5]],
        "method": method_name,
    }


def explain_tabular_global(model, metadata, features_df, max_samples=200):
    """Compute genuine global mean(|SHAP|) feature importance over a dataset sample."""
    try:
        import shap
    except ImportError:
        return None

    sample = features_df[metadata["feature_names"]].iloc[:max_samples].copy()
    if sample.empty:
        return None

    preprocessing = model.named_steps["preprocessor"]
    classifier = model.named_steps["classifier"]
    transformed = preprocessing.transform(sample)
    if hasattr(transformed, "toarray"):
        transformed = transformed.toarray()

    base_estimator = _unwrap_tree_classifier(classifier)
    bg = np.median(transformed, axis=0, keepdims=True)
    _, values, method_name = _compute_shap_matrix(
        shap, base_estimator, classifier, transformed, background=bg
    )
    if isinstance(values, list):
        stacked = np.mean([np.abs(np.asarray(v)) for v in values], axis=0)
        mean_abs = np.mean(stacked, axis=0)
    else:
        arr = np.asarray(values)
        if arr.ndim == 3:
            mean_abs = np.mean(np.abs(arr), axis=(0, 2))
        else:
            mean_abs = np.mean(np.abs(arr), axis=0)

    transformed_names = [str(name) for name in preprocessing.get_feature_names_out()]
    ranked = [
        {
            "feature": raw_name.split("__", 1)[-1],
            "transformedFeature": raw_name,
            "meanAbsShap": float(val),
        }
        for raw_name, val in zip(transformed_names, mean_abs, strict=True)
    ]
    ranked.sort(key=lambda item: item["meanAbsShap"], reverse=True)
    for idx, item in enumerate(ranked, start=1):
        item["rank"] = idx
    return {"method": method_name, "samplesEvaluated": len(sample), "importance": ranked}


def explain_tabular(model, metadata, features):
    """Return sorted per-sample SHAP feature contributions (list of dicts)."""
    return explain_tabular_detailed(model, metadata, features)["contributions"][:10]
