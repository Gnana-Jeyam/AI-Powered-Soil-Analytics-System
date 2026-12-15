import base64
import contextlib
import hashlib
import io
import io
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

import joblib
import numpy as np
import pandas as pd
import torch
from PIL import Image

from ml_service.explainability import (
    create_gradcam,
    create_gradcam_artifacts,
    explain_tabular,
    explain_tabular_detailed,
    image_transform,
    predict_image,
)
from ml_service.dataset_validation import validate_structured_dataset
from ml_service.soil_health import assess_soil_health
from ml_service.train_hybrid import train_hybrid_fusion
from ml_service.compare_image_models import select_model
from ml_service.image_architectures import (
    SUPPORTED_IMAGE_ARCHITECTURES,
    build_image_model,
    image_classifier_head,
)
from ml_service.train_image import (
    inverse_frequency_class_weights,
    validate_dataset_manifest,
)
from ml_service.train_tabular import main
from ml_service.models import load_tabular_artifact


class ImageTrainingTests(unittest.TestCase):
    def test_model_selection_uses_validation_not_test_metrics(self):
        selected = select_model(
            [
                {
                    "name": "validation-winner",
                    "validation": {
                        "macro_f1": 0.8,
                        "balanced_accuracy": 0.8,
                        "per_image_inference_ms": 4,
                    },
                    "test": {"macro_f1": 0.1},
                    "model_size_bytes": 100,
                },
                {
                    "name": "test-winner",
                    "validation": {
                        "macro_f1": 0.6,
                        "balanced_accuracy": 0.6,
                        "per_image_inference_ms": 1,
                    },
                    "test": {"macro_f1": 0.99},
                    "model_size_bytes": 50,
                },
            ]
        )

        self.assertEqual(selected["name"], "validation-winner")

    def test_requested_architectures_create_seven_class_heads(self):
        for architecture in SUPPORTED_IMAGE_ARCHITECTURES:
            with self.subTest(architecture=architecture):
                model = build_image_model(architecture, 7)
                self.assertEqual(
                    image_classifier_head(model, architecture).out_features,
                    7,
                )
                del model

    def test_image_transform_uses_model_metadata(self):
        tensor = image_transform(
            {
                "input_size": [64, 48],
                "normalization": {
                    "mean": [0.4, 0.5, 0.6],
                    "std": [0.2, 0.3, 0.4],
                },
            }
        )(Image.new("RGB", (96, 80), color=(100, 120, 140)))

        self.assertEqual(tuple(tensor.shape), (3, 64, 48))

    def test_gradcam_generates_heatmap_for_each_supported_architecture(self):
        torch.manual_seed(7)
        image = Image.new("RGB", (96, 96), color=(120, 90, 60))
        metadata = {
            "architecture": "",
            "input_size": [64, 64],
            "normalization": {
                "mean": [0.485, 0.456, 0.406],
                "std": [0.229, 0.224, 0.225],
            },
        }
        for architecture in SUPPORTED_IMAGE_ARCHITECTURES:
            with self.subTest(architecture=architecture):
                model = build_image_model(architecture, 2).eval()
                metadata["architecture"] = architecture
                probabilities = predict_image(model, image, metadata)
                heatmap = create_gradcam(
                    model,
                    image,
                    int(np.argmax(probabilities)),
                    metadata,
                )
                artifacts = create_gradcam_artifacts(
                    model,
                    image,
                    int(np.argmax(probabilities)),
                    metadata,
                )
                decoded = Image.open(io.BytesIO(base64.b64decode(heatmap)))
                self.assertEqual(decoded.format, "PNG")
                self.assertEqual(decoded.size, image.size)
                for key in ("originalPngBase64", "heatmapPngBase64", "overlayPngBase64"):
                    decoded_part = Image.open(io.BytesIO(base64.b64decode(artifacts[key])))
                    self.assertEqual(decoded_part.format, "PNG")
                    self.assertEqual(decoded_part.size, image.size)
                self.assertTrue(artifacts["targetLayer"])
                del model

    def test_image_training_weights_underrepresented_classes_more_heavily(self):
        weights = inverse_frequency_class_weights([2, 8])

        self.assertAlmostEqual(weights[0].item(), 2.5)
        self.assertAlmostEqual(weights[1].item(), 0.625)
        self.assertGreater(weights[0].item(), weights[1].item())
        with self.assertRaises(ValueError):
            inverse_frequency_class_weights([2, 0])

    def test_manifest_groups_originals_and_training_augmentations_by_hash(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            rows = [
                ("a" * 64, "1" * 64, "train", "train/soil/a.jpg", "none"),
                (
                    "a" * 64,
                    "1" * 64,
                    "train",
                    "train/soil/a-flip.jpg",
                    "horizontal-flip",
                ),
                ("b" * 64, "2" * 64, "validation", "validation/soil/b.jpg", "none"),
                ("c" * 64, "3" * 64, "test", "test/soil/c.jpg", "none"),
            ]
            manifest = pd.DataFrame(
                [
                    {
                        "sha256": digest,
                        "source_group": source_group,
                        "label": "soil",
                        "split": split,
                        "relative_path": relative_path,
                        "augmentation": augmentation,
                        "source_id": "test-source",
                        "source_name": "Test source",
                        "source_url": "https://example.invalid/data",
                        "license": "test",
                        "attribution": "test fixture",
                        "permits_training": "true",
                    }
                    for digest, source_group, split, relative_path, augmentation in rows
                ]
            )
            sample_paths = {}
            for _, _, split, relative_path, _ in rows:
                path = root / relative_path
                path.parent.mkdir(parents=True, exist_ok=True)
                path.touch()
                sample_paths.setdefault(split, []).append(str(path))

            validate_dataset_manifest(manifest, root, sample_paths)

            leaked = manifest.copy()
            leaked.loc[leaked["split"] == "test", "sha256"] = "a" * 64
            with self.assertRaisesRegex(ValueError, "multiple data splits"):
                validate_dataset_manifest(leaked, root, sample_paths)

            perceptual_leak = manifest.copy()
            perceptual_leak.loc[
                perceptual_leak["split"] == "test", "source_group"
            ] = "1" * 64
            with self.assertRaisesRegex(
                ValueError, "perceptual source group occurs in multiple data splits"
            ):
                validate_dataset_manifest(perceptual_leak, root, sample_paths)

            validation_augmentation = manifest.copy()
            validation_augmentation_index = validation_augmentation.index[
                validation_augmentation["augmentation"] == "horizontal-flip",
            ][0]
            validation_augmentation.loc[
                validation_augmentation_index,
                ["sha256", "source_group", "split", "relative_path"],
            ] = [
                "d" * 64,
                "d" * 64,
                "validation",
                "validation/soil/a-flip.jpg",
            ]
            invalid_sample_paths = {
                split: [
                    path
                    for path in paths
                    if Path(path).name != "a-flip.jpg"
                ]
                for split, paths in sample_paths.items()
            }
            invalid_sample_paths["validation"].append(
                str(root / "validation/soil/a-flip.jpg")
            )
            with self.assertRaisesRegex(ValueError, "confined to the training"):
                validate_dataset_manifest(
                    validation_augmentation,
                    root,
                    invalid_sample_paths,
                )


class TabularTrainingTests(unittest.TestCase):
    def test_grouped_model_comparison_artifact_and_shap_explanation(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            rows = []
            for label, sand in (
                ("observed-low", 20.0),
                ("observed-normal", 70.0),
            ):
                for profile in range(20):
                    rows.append(
                        {
                            "profile_id": f"{label}-{profile}",
                            "nitrogen": sand + profile / 100,
                            "ph": 6.2,
                            "Deficiency_Category": label,
                        }
                    )

            csv_path = root / "observed.csv"
            pd.DataFrame(rows).to_csv(csv_path, index=False)
            verification_path = root / "label-verification.json"
            verification_path.write_text(
                    json.dumps(
                        {
                            "target_column": "Deficiency_Category",
                            "dataset_sha256": hashlib.sha256(
                                csv_path.read_bytes()
                            ).hexdigest(),
                            "group_column": "profile_id",
                            "source_reference": "Synthetic unit-test fixture only",
                            "label_definition": "Synthetic labels for pipeline testing",
                            "diagnosis_method": "Not a soil diagnosis",
                            "lab_method": "Not applicable",
                            "sampling_depth": "Not applicable",
                            "reviewer": "Automated unit test",
                            "reviewed_at": "2026-07-07",
                            "feature_units": {
                                "nitrogen": "mg/kg",
                                "ph": "pH",
                            },
                        }
                    ),
                    encoding="utf-8",
            )
            output_path = root / "data" / "ml" / "models" / "tabular"
            arguments = [
                "train_tabular.py",
                "--csv",
                str(csv_path),
                "--target",
                    "Deficiency_Category",
                "--group-column",
                "profile_id",
                "--features",
                    "nitrogen,ph",
                "--output",
                str(output_path),
                "--source-id",
                "unit-test-source",
                "--license",
                "test-only",
                "--attribution",
                "Synthetic unit-test fixtures",
                "--target-meaning",
                "Synthetic fixture labels; not soil deficiency labels",
                "--label-verification-record",
                str(verification_path),
            ]

            with patch.object(sys, "argv", arguments):
                with contextlib.redirect_stdout(io.StringIO()):
                    main()

            metadata = json.loads(
                (output_path / "metadata.json").read_text(encoding="utf-8")
            )
            model = joblib.load(output_path / "model.joblib")
            explanation = explain_tabular(
                model,
                metadata,
                {"nitrogen": 25.0, "ph": 6.2},
            )
            detailed = explain_tabular_detailed(
                model,
                metadata,
                {"nitrogen": 25.0, "ph": 6.2},
            )

            self.assertIn(
                metadata["model_version"],
                {
                    "xgboost-v1",
                    "lightgbm-v1",
                    "hist-gradient-boosting-v1",
                    "random-forest-v1",
                },
            )
            self.assertEqual(
                metadata["split"]["strategy"],
                "stratified grouped 60/20/20 train/validation/test",
            )
            self.assertGreaterEqual(
                len(metadata["model_selection"]["validation_candidates"]),
                2,
            )
            self.assertEqual(
                metadata["split"]["model_selection_train_groups"]
                + metadata["split"]["validation_groups"]
                + metadata["split"]["test_groups"],
                metadata["dataset"]["groups"],
            )
            self.assertEqual(metadata["target"], "Deficiency_Category")
            self.assertEqual(
                metadata["label_verification"]["dataset_sha256"],
                metadata["dataset"]["sha256"],
            )
            self.assertFalse(metadata["probabilities_calibrated"])
            self.assertEqual(metadata["metrics"]["macro_f1"], 1.0)
            self.assertTrue(explanation)
            self.assertTrue(
                all(
                    {"feature", "value", "contribution", "direction"} <= set(item)
                    for item in explanation
                )
            )
            self.assertIn("baseValue", detailed)
            self.assertIn("predictedClass", detailed)

            model_root = output_path.parents[0]
            with patch.dict(os.environ, {"SOIL_MODEL_DIR": str(model_root)}):
                load_tabular_artifact.cache_clear()
                loaded_model, loaded_metadata = load_tabular_artifact()
                self.assertEqual(
                    loaded_metadata["target"],
                    "Deficiency_Category",
                )
                self.assertTrue(hasattr(loaded_model, "predict_proba"))

                metadata.pop("label_verification")
                (output_path / "metadata.json").write_text(
                    json.dumps(metadata),
                    encoding="utf-8",
                )
                load_tabular_artifact.cache_clear()
                self.assertIsNone(load_tabular_artifact())
                load_tabular_artifact.cache_clear()

    def test_tabular_trainer_requires_exact_target_and_never_overwrites(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            output_path = root / "artifact"
            arguments = [
                "train_tabular.py",
                "--csv",
                str(root / "unused.csv"),
                "--target",
                "crop",
                "--group-column",
                "Sample_ID",
                "--features",
                "nitrogen",
                "--output",
                str(output_path),
                "--source-id",
                "test",
                "--license",
                "test",
                "--attribution",
                "test",
                "--target-meaning",
                "test",
                "--label-verification-record",
                str(root / "unused.json"),
            ]
            with (
                patch.object(sys, "argv", arguments),
                self.assertRaisesRegex(SystemExit, "must be exactly"),
            ):
                main()

            output_path.mkdir()
            model_path = output_path / "model.joblib"
            model_path.write_bytes(b"existing-checkpoint")
            arguments[arguments.index("crop")] = "Deficiency_Category"
            with (
                patch.object(sys, "argv", arguments),
                self.assertRaisesRegex(SystemExit, "Refusing to overwrite"),
            ):
                main()
            self.assertEqual(model_path.read_bytes(), b"existing-checkpoint")


class SoilHealthAndValidationTests(unittest.TestCase):
    def test_soil_health_never_treats_missing_values_as_normal(self):
        result = assess_soil_health({"nitrogen": 200, "ph": 6.5})
        self.assertIn("Phosphorus (P)", result["missingIndicators"])
        self.assertLess(result["completenessRatio"], 1.0)
        self.assertEqual(result["degradationRiskModelType"], "provisional-rule-based")
        self.assertTrue(any(item["sourceType"] == "missing" for item in result["factorBreakdown"]))

    def test_structured_validation_flags_outliers_duplicates_and_missing_target(self):
        with tempfile.TemporaryDirectory() as temporary:
            csv_path = Path(temporary) / "bad.csv"
            pd.DataFrame(
                [
                    {"ph": 6.5, "N": 100, "label": "rice"},
                    {"ph": 6.5, "N": 100, "label": "rice"},
                    {"ph": 598.0, "N": 100, "label": "wheat"},
                ]
            ).to_csv(csv_path, index=False)
            audit = validate_structured_dataset(csv_path)
            self.assertFalse(audit["valid_for_supervised_training"])
            self.assertEqual(audit["duplicate_rows"], 1)
            self.assertIn("ph", audit["outliers"])
            self.assertFalse(audit["has_target"])

    def test_hybrid_fusion_trainer_compares_modalities_without_leakage(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            img_dir = root / "images"
            img_dir.mkdir()
            rows = []
            for label_idx, label in enumerate(("nitrogen-deficiency", "no-deficiency")):
                for i in range(15):
                    img_path = img_dir / f"{label}-{i}.png"
                    Image.new("RGB", (32, 32), color=(40 + 80 * label_idx, 80, 60)).save(img_path)
                    rows.append(
                        {
                            "Sample_ID": f"S-{label_idx}-{i}",
                            "image_path": str(img_path),
                            "nitrogen": 50.0 + 150.0 * label_idx + i * 0.1,
                            "ph": 6.2,
                            "Deficiency_Category": label,
                        }
                    )
            csv_path = root / "paired.csv"
            pd.DataFrame(rows).to_csv(csv_path, index=False)

            fake_img_model = build_image_model("efficientnet_b0", 2).eval()
            fake_img_meta = {
                "architecture": "efficientnet_b0",
                "target": "Deficiency_Category",
                "classes": ["nitrogen-deficiency", "no-deficiency"],
                "input_size": [32, 32],
                "model_version": "img-test-v1",
                "probabilities_calibrated": True,
            }

            class FakeTabModel:
                def predict_proba(self, frame):
                    probs = []
                    for n in frame["nitrogen"]:
                        p1 = 0.85 if n > 120 else 0.15
                        probs.append([1.0 - p1, p1])
                    return np.asarray(probs)

            fake_tab_meta = {
                "target": "Deficiency_Category",
                "classes": ["nitrogen-deficiency", "no-deficiency"],
                "feature_names": ["nitrogen", "ph"],
                "model_version": "tab-test-v1",
                "probabilities_calibrated": True,
            }

            out_dir = root / "hybrid"
            with (
                patch("ml_service.train_hybrid.load_image_artifact", return_value=(fake_img_model, fake_img_meta)),
                patch("ml_service.train_hybrid.load_tabular_artifact", return_value=(FakeTabModel(), fake_tab_meta)),
            ):
                result = train_hybrid_fusion(
                    csv_path,
                    "Deficiency_Category",
                    "Sample_ID",
                    "image_path",
                    out_dir,
                    seed=42,
                )

            self.assertTrue((out_dir / "model.joblib").is_file())
            self.assertTrue((out_dir / "metadata.json").is_file())
            self.assertIn("image_only", result["comparison"])
            self.assertIn("structured_only", result["comparison"])
            self.assertIn("fusion", result["comparison"])

    def test_tabular_pipeline_handles_duplicates_outliers_scaling_categorical_and_tuning(self):
        with tempfile.TemporaryDirectory() as temporary:
            root = Path(temporary)
            rows = []
            for idx in range(36):
                low_n = idx % 2 == 0
                rows.append(
                    {
                        "sample_group": f"grp-{idx}",
                        "nitrogen": 55.0 + idx if low_n else 260.0 + idx,
                        "phosphorus": 18.0,
                        "potassium": 180.0,
                        "ph": 6.4,
                        "ec": 0.45,
                        "soilType": "Black Soil" if low_n else "Alluvial Soil",
                        "Deficiency_Category": "Nitrogen_Deficiency" if low_n else "No_Major_Deficiency",
                    }
                )
            # Inject duplicate & out-of-domain outlier rows
            rows.append(dict(rows[0]))
            outlier_row = dict(rows[1])
            outlier_row["sample_group"] = "grp-outlier"
            outlier_row["ph"] = 99.0
            rows.append(outlier_row)

            csv_path = root / "lab_with_soiltype.csv"
            pd.DataFrame(rows).to_csv(csv_path, index=False)
            verification_path = root / "label-verification.json"
            verification_path.write_text(
                json.dumps(
                    {
                        "target_column": "Deficiency_Category",
                        "dataset_sha256": hashlib.sha256(csv_path.read_bytes()).hexdigest(),
                        "group_column": "sample_group",
                        "source_reference": "Synthetic pipeline verification fixture",
                        "label_definition": "Test fixture only",
                        "diagnosis_method": "Unit test fixture",
                        "lab_method": "N/A",
                        "sampling_depth": "0-15 cm",
                        "reviewer": "Automated test",
                        "reviewed_at": "2026-12-08",
                        "feature_units": {
                            "nitrogen": "mg/kg",
                            "phosphorus": "mg/kg",
                            "potassium": "mg/kg",
                            "ph": "pH",
                            "ec": "dS/m",
                            "soilType": "category",
                        },
                    }
                ),
                encoding="utf-8",
            )
            output_path = root / "tabular_tuned"
            arguments = [
                "train_tabular.py",
                "--csv",
                str(csv_path),
                "--target",
                "Deficiency_Category",
                "--group-column",
                "sample_group",
                "--features",
                "nitrogen,phosphorus,potassium,ph,ec,soilType",
                "--output",
                str(output_path),
                "--source-id",
                "unit-test-tuned",
                "--license",
                "test-only",
                "--attribution",
                "Synthetic fixture",
                "--target-meaning",
                "Unit test categorical + tuning verification",
                "--label-verification-record",
                str(verification_path),
                "--scale-features",
                "--calibrate",
                "--tune",
            ]
            with patch.object(sys, "argv", arguments):
                with contextlib.redirect_stdout(io.StringIO()):
                    main()

            self.assertTrue((output_path / "preprocessing_summary.json").is_file())
            self.assertTrue((output_path / "evaluation_report.json").is_file())
            self.assertTrue((output_path / "classification_report.json").is_file())
            self.assertTrue((output_path / "confusion_matrix.csv").is_file())

            prep = json.loads((output_path / "preprocessing_summary.json").read_text(encoding="utf-8"))
            self.assertEqual(prep["duplicates_removed"], 1)
            self.assertEqual(prep["out_of_bounds_summary"]["ph"]["out_of_domain_clipped"], 1)

            eval_rep = json.loads((output_path / "evaluation_report.json").read_text(encoding="utf-8"))
            self.assertTrue(eval_rep["hyperparameter_tuning_enabled"])
            self.assertIn("overfitting_diagnostics", eval_rep)
            self.assertIn("roc_auc_ovr_macro", eval_rep["test_metrics"])
            self.assertIsNotNone(eval_rep.get("global_shap_importance"))
            self.assertGreater(len(eval_rep["global_shap_importance"]["importance"]), 0)

            meta = json.loads((output_path / "metadata.json").read_text(encoding="utf-8"))
            self.assertEqual(meta["categorical_features"], ["soilType"])
            self.assertTrue(meta["probabilities_calibrated"])
            self.assertIsNotNone(meta.get("global_shap_importance"))


if __name__ == "__main__":
    unittest.main()
