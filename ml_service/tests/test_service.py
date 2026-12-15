import json
import os
import tempfile
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient

from ml_service.app import app
from ml_service.models import (
    ModelArtifactError,
    clear_model_caches,
    load_tabular_artifact,
)


def valid_tabular_metadata(feature_names):
    units = {
        "nitrogen": "mg/kg",
        "phosphorus": "mg/kg",
        "potassium": "mg/kg",
        "ph": "pH",
        "moisture": "%",
        "temperature": "°C",
        "organicMatter": "%",
        "ec": "dS/m",
    }
    return {
        "task": "classification",
        "feature_names": feature_names,
        "numeric_features": feature_names,
        "target": "Deficiency_Category",
        "target_column": "Deficiency_Category",
        "classes": ["nitrogen-deficiency", "no-deficiency"],
        "dataset": {"sha256": "a" * 64},
        "split": {"group_column": "Sample_ID"},
        "label_verification": {
            "target_column": "Deficiency_Category",
            "dataset_sha256": "a" * 64,
            "group_column": "Sample_ID",
            "source_reference": "Source documentation",
            "label_definition": "Source-provided laboratory diagnoses",
            "diagnosis_method": "Laboratory reference",
            "lab_method": "Documented soil test",
            "sampling_depth": "0-15 cm",
            "reviewer": "Test reviewer",
            "reviewed_at": "2026-07-07",
            "feature_units": {name: units[name] for name in feature_names},
        },
    }


class ModelServiceTests(unittest.TestCase):
    def setUp(self):
        clear_model_caches()
        self.model_directory = tempfile.TemporaryDirectory()
        self.environment = patch.dict(
            os.environ, {"SOIL_MODEL_DIR": self.model_directory.name}
        )
        self.environment.start()
        self.client = TestClient(app)

    def tearDown(self):
        clear_model_caches()
        self.environment.stop()
        self.model_directory.cleanup()

    def test_capabilities_report_models_unavailable_without_artifacts(self):
        response = self.client.get("/v1/capabilities")

        self.assertEqual(response.status_code, 200)
        capabilities = response.json()
        self.assertFalse(capabilities["imageClassification"]["available"])
        self.assertFalse(capabilities["tabularClassification"]["available"])
        self.assertEqual(
            capabilities["tabularClassification"]["featureNames"],
            [],
        )
        self.assertFalse(capabilities["hybridPrediction"]["available"])
        self.assertFalse(capabilities["imageExplanation"]["available"])
        self.assertFalse(capabilities["tabularExplanation"]["available"])
        self.assertFalse(capabilities["soilTextureClassification"]["available"])
        self.assertFalse(
            capabilities["visibleDeficiencyClassification"]["available"]
        )
        self.assertFalse(
            capabilities["laboratoryDeficiencyClassification"]["available"]
        )
        self.assertTrue(capabilities["ruleBasedNpkScreening"]["available"])
        self.assertEqual(
            capabilities["ruleBasedNpkScreening"]["implementation"],
            "rule-based",
        )

    def test_capabilities_expose_the_trained_tabular_feature_schema(self):
        metadata = valid_tabular_metadata(["nitrogen", "ph"])
        with (
            patch("ml_service.models.load_tabular_artifact", return_value=(object(), metadata)),
            patch("ml_service.models.load_image_artifact", return_value=None),
        ):
            response = self.client.get("/v1/capabilities")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(
            response.json()["tabularClassification"]["featureNames"],
            ["nitrogen", "ph"],
        )
        self.assertTrue(
            response.json()["laboratoryDeficiencyClassification"]["available"]
        )

    def test_predictions_fail_explicitly_when_model_is_unavailable(self):
        response = self.client.post(
            "/v1/predict/tabular",
            json={"features": {"pH": 6.2}},
        )

        self.assertEqual(response.status_code, 503)
        self.assertEqual(
            response.json()["detail"]["code"],
            "model_not_available",
        )

    def test_health_distinguishes_ml_models_from_rule_based_screening(self):
        response = self.client.get("/health")

        self.assertEqual(response.status_code, 200)
        health = response.json()
        self.assertEqual(health["status"], "ok")
        self.assertFalse(health["anyModelAvailable"])
        self.assertFalse(
            health["capabilities"]["laboratoryDeficiencyClassification"][
                "available"
            ]
        )
        self.assertTrue(health["capabilities"]["ruleBasedNpkScreening"]["available"])

    def test_invalid_tabular_artifact_is_reported_without_hiding_service_health(self):
        artifact_directory = os.path.join(
            self.model_directory.name,
            "tabular",
        )
        os.makedirs(artifact_directory)
        with open(
            os.path.join(artifact_directory, "metadata.json"),
            "w",
            encoding="utf-8",
        ) as metadata_file:
            json.dump(valid_tabular_metadata(["nitrogen"]), metadata_file)
        with open(
            os.path.join(artifact_directory, "model.joblib"),
            "wb",
        ) as model_file:
            model_file.write(b"not-a-joblib-model")

        with patch("ml_service.models.load_image_artifact", return_value=None):
            capabilities_response = self.client.get("/v1/capabilities")
            health_response = self.client.get("/health")
        with patch(
            "ml_service.app.load_tabular_artifact",
            side_effect=ModelArtifactError(
                "The laboratory deficiency model artifact could not be loaded."
            ),
        ):
            prediction_response = self.client.post(
                "/v1/predict/tabular",
                json={"features": {"nitrogen": 12}},
            )

        self.assertEqual(capabilities_response.status_code, 200)
        capability = capabilities_response.json()[
            "laboratoryDeficiencyClassification"
        ]
        self.assertFalse(capability["available"])
        self.assertIn("artifact could not be loaded", capability["reason"])
        self.assertEqual(health_response.status_code, 200)
        self.assertEqual(prediction_response.status_code, 503)
        self.assertEqual(
            prediction_response.json()["detail"]["code"],
            "model_artifact_invalid",
        )

    def test_image_hybrid_and_explanation_fail_without_compatible_models(self):
        image_response = self.client.post(
            "/v1/predict/image",
            files={"image": ("sample.jpg", b"image", "image/jpeg")},
        )
        hybrid_response = self.client.post(
            "/v1/predict/hybrid",
            json={"features": {"pH": 6.2}, "image_base64": "aW1hZ2U="},
        )
        explanation_response = self.client.post(
            "/v1/explain/tabular",
            json={"features": {"pH": 6.2}},
        )

        self.assertEqual(image_response.status_code, 503)
        self.assertEqual(hybrid_response.status_code, 503)
        self.assertEqual(explanation_response.status_code, 503)
        self.assertEqual(
            hybrid_response.json()["detail"]["code"],
            "model_not_available",
        )
        for endpoint in (
            "/v1/predict/texture",
            "/v1/predict/visible-deficiency",
        ):
            response = self.client.post(
                endpoint,
                files={"image": ("sample.jpg", b"sample", "image/jpeg")},
            )
            self.assertEqual(response.status_code, 503)
            self.assertEqual(
                response.json()["detail"]["code"],
                "model_not_available",
            )

    def test_image_prediction_returns_the_predicted_soil_type_and_scores(self):
        model = object()
        metadata = {
            "architecture": "resnet50",
            "target": "soil_type",
            "classes": ["Alluvial_Soil", "Black_Soil"],
            "model_version": "soil-types-v1",
            "training_scope": "soil classification dataset",
            "probabilities_calibrated": False,
        }
        with (
            patch(
                "ml_service.app.load_image_artifact",
                return_value=(model, metadata),
            ),
            patch("ml_service.app.decode_soil_image", return_value="decoded"),
            patch(
                "ml_service.app.predict_image",
                return_value=[0.8, 0.2],
            ),
        ):
            response = self.client.post(
                "/v1/predict/image",
                files={"image": ("sample.jpg", b"sample", "image/jpeg")},
            )

        self.assertEqual(response.status_code, 200)
        result = response.json()
        self.assertEqual(result["target"], "soil_type")
        self.assertEqual(result["prediction"], "Alluvial_Soil")
        self.assertEqual(result["modelName"], "resnet50")
        self.assertEqual(result["confidenceScore"], 0.8)
        self.assertFalse(result["scoresCalibrated"])
        self.assertEqual(result["scores"]["Alluvial_Soil"], 0.8)

    def test_tabular_prediction_rejects_features_outside_model_schema(self):
        fake_model = unittest.mock.Mock()
        metadata = {
            **valid_tabular_metadata(["ph"]),
            "numeric_features": ["ph"],
            "probabilities_calibrated": False,
        }
        with patch("ml_service.app.load_tabular_artifact", return_value=(fake_model, metadata)):
            response = self.client.post(
                "/v1/predict/tabular",
                json={"features": {"ph": 6.2, "made_up_feature": 1}},
            )

        self.assertEqual(response.status_code, 422)
        self.assertEqual(response.json()["detail"]["code"], "invalid_features")
        fake_model.predict_proba.assert_not_called()

    def test_tabular_prediction_rejects_values_with_wrong_feature_type(self):
        fake_model = unittest.mock.Mock()
        metadata = {
            **valid_tabular_metadata(["ph"]),
            "numeric_features": ["ph"],
            "probabilities_calibrated": False,
        }
        with patch("ml_service.app.load_tabular_artifact", return_value=(fake_model, metadata)):
            response = self.client.post(
                "/v1/predict/tabular",
                json={"features": {"ph": "6.2"}},
            )

        self.assertEqual(response.status_code, 422)
        self.assertEqual(
            response.json()["detail"]["code"],
            "invalid_feature_value",
        )
        fake_model.predict_proba.assert_not_called()

    def test_tabular_prediction_rejects_measurements_outside_form_limits(self):
        fake_model = unittest.mock.Mock()
        metadata = {
            **valid_tabular_metadata(["ph"]),
            "numeric_features": ["ph"],
            "probabilities_calibrated": False,
        }
        with patch("ml_service.app.load_tabular_artifact", return_value=(fake_model, metadata)):
            response = self.client.post(
                "/v1/predict/tabular",
                json={"features": {"ph": 14.1}},
            )

        self.assertEqual(response.status_code, 422)
        self.assertEqual(
            response.json()["detail"],
            {
                "code": "invalid_feature_value",
                "feature": "ph",
                "minimum": 0,
                "maximum": 14,
            },
        )
        fake_model.predict_proba.assert_not_called()

    def test_tabular_prediction_discloses_uncalibrated_scores(self):
        fake_model = unittest.mock.Mock()
        fake_model.predict_proba.return_value = [[0.7, 0.3]]
        metadata = {
            **valid_tabular_metadata(["ph"]),
            "model_version": "test-v1",
            "training_scope": "test dataset",
            "probabilities_calibrated": False,
        }
        with patch("ml_service.app.load_tabular_artifact", return_value=(fake_model, metadata)):
            response = self.client.post(
                "/v1/predict/tabular",
                json={"features": {"ph": 6.2}},
            )

        self.assertEqual(response.status_code, 200)
        result = response.json()
        self.assertEqual(result["prediction"], "nitrogen-deficiency")
        self.assertEqual(result["scores"]["nitrogen-deficiency"], 0.7)
        self.assertFalse(result["scoresCalibrated"])

    def test_soil_image_endpoint_returns_top3_and_flags_uncertainty(self):
        model = object()
        metadata = {
            "architecture": "efficientnet_b0",
            "target": "soil_type",
            "classes": ["alluvial_soil", "arid_soil", "black_soil", "red_soil"],
            "model_version": "efficientnet_b0-v2",
            "training_scope": "seven-class soil image dataset",
            "probabilities_calibrated": True,
            "uncertainty_threshold": 0.45,
        }
        with (
            patch("ml_service.app.load_image_artifact", return_value=(model, metadata)),
            patch("ml_service.app.decode_soil_image", return_value="decoded"),
            patch("ml_service.app.predict_image", return_value=[0.30, 0.28, 0.22, 0.20]),
        ):
            response = self.client.post(
                "/predict/soil-image",
                files={"image": ("sample.jpg", b"sample", "image/jpeg")},
            )

        self.assertEqual(response.status_code, 200)
        payload = response.json()
        self.assertTrue(payload["isUncertain"])
        self.assertEqual(payload["displayPrediction"], "Uncertain / Unknown Soil Type")
        self.assertEqual(len(payload["top3"]), 3)
        self.assertEqual(payload["top3"][0]["label"], "alluvial_soil")
        self.assertFalse(payload["soilTexture"]["available"])
        self.assertFalse(payload["visibleDeficiencySymptoms"]["available"])

    def test_soil_health_and_models_status_and_unified_hybrid_endpoints(self):
        health_res = self.client.post(
            "/predict/soil-health",
            json={
                "features": {
                    "nitrogen": 90,
                    "phosphorus": 15,
                    "potassium": 150,
                    "ph": 6.4,
                    "moisture": 28,
                    "temperature": 24,
                    "organicMatter": 1.8,
                }
            },
        )
        self.assertEqual(health_res.status_code, 200)
        health_data = health_res.json()
        self.assertIn("soilHealthScore", health_data)
        self.assertIn("degradationRiskIndex", health_data)
        self.assertEqual(
            health_data["nutrientDeficiencyDiagnosis"]["ruleBasedCategory"],
            "Nitrogen Deficiency",
        )

        status_res = self.client.get("/models/status")
        self.assertEqual(status_res.status_code, 200)
        self.assertIn("soilTypeImageClassifier", status_res.json()["models"])

        hybrid_res = self.client.post(
            "/predict/hybrid",
            json={"features": {"nitrogen": 90, "phosphorus": 15, "potassium": 150}},
        )
        self.assertEqual(hybrid_res.status_code, 200)
        hybrid_data = hybrid_res.json()
        self.assertFalse(hybrid_data["fusionResults"]["available"])
        self.assertIsNotNone(hybrid_data["soilHealth"])
        self.assertFalse(hybrid_data["structuredResults"]["mlAvailable"])

    def test_predict_deficiency_endpoint_rule_based_fallback_ml_and_validation(self):
        # 1. Without a trained GBDT model artifact: honest rule-based fallback + explicit ml_available=False
        res = self.client.post(
            "/predict-deficiency",
            json={
                "nitrogen": 95.0,
                "phosphorus": 6.0,
                "potassium": 180.0,
                "ph": 6.5,
                "ec": 0.42,
                "organic_matter": 1.6,
                "moisture": 26.0,
                "temperature": 25.0,
                "soil_type": "Black Soil",
            },
        )
        self.assertEqual(res.status_code, 200)
        data = res.json()
        self.assertTrue(data["success"])
        self.assertEqual(data["prediction_type"], "rule_based")
        self.assertFalse(data["ml_available"])
        self.assertEqual(data["ml_status"], "dataset_available_model_not_trained")
        self.assertEqual(data["predicted_category"], "Multiple Nutrient Deficiency")
        self.assertIsNone(data["confidence"])
        self.assertTrue(data["nutrient_predictions"]["nitrogen"]["deficient"])
        self.assertTrue(data["nutrient_predictions"]["phosphorus"]["deficient"])
        self.assertFalse(data["nutrient_predictions"]["potassium"]["deficient"])
        self.assertEqual(data["soil_type"], "Black Soil")
        self.assertTrue(data["ml_unavailable_reason"])

        # 2. Validation rejects invalid physical measurements
        bad_res = self.client.post(
            "/predict-deficiency",
            json={"nitrogen": -10, "phosphorus": 15, "potassium": 150, "ph": 22},
        )
        self.assertEqual(bad_res.status_code, 422)

        # 3. With a verified trained ML artifact loaded: returns prediction_type="machine_learning"
        class FakeGBDT:
            def predict_proba(self, _row):
                return [[0.88, 0.12]]

        fake_meta = {
            **valid_tabular_metadata(["nitrogen", "phosphorus", "potassium", "ph"]),
            "model_name": "XGBClassifier",
            "model_version": "xgboost-v1",
            "probabilities_calibrated": True,
        }
        with patch("ml_service.deficiency_predictor.load_tabular_artifact", return_value=(FakeGBDT(), fake_meta)):
            ml_res = self.client.post(
                "/predict-deficiency",
                json={"nitrogen": 95, "phosphorus": 20, "potassium": 160, "ph": 6.4},
            )
        self.assertEqual(ml_res.status_code, 200)
        ml_data = ml_res.json()
        self.assertEqual(ml_data["prediction_type"], "machine_learning")
        self.assertTrue(ml_data["ml_available"])
        self.assertEqual(ml_data["predicted_category"], "nitrogen-deficiency")
        self.assertAlmostEqual(ml_data["confidence"], 0.88)
        self.assertTrue(ml_data["probabilities_calibrated"])
        self.assertFalse(ml_data["shap_explanation"]["available"])

    def test_model_status_and_model_metrics_and_real_shap_pipeline(self):
        status_res = self.client.get("/model-status")
        self.assertEqual(status_res.status_code, 200)
        status_payload = status_res.json()
        self.assertEqual(status_payload["deficiencyModel"]["state"], "dataset_available_model_not_trained")

        with patch("ml_service.models._verified_deficiency_dataset_present", return_value=False):
            unavail_res = self.client.get("/model-status")
            self.assertEqual(unavail_res.json()["deficiencyModel"]["state"], "dataset_unavailable_or_invalid")

        metrics_res = self.client.get("/model-metrics")
        self.assertEqual(metrics_res.status_code, 200)
        self.assertEqual(
            metrics_res.json()["nutrientDeficiencyClassifier"]["state"],
            "dataset_available_model_not_trained",
        )

        # Verify genuine TreeExplainer SHAP inside /predict-deficiency using a real sklearn Pipeline
        import pandas as pd
        from sklearn.compose import ColumnTransformer
        from sklearn.ensemble import HistGradientBoostingClassifier
        from sklearn.impute import SimpleImputer
        from sklearn.pipeline import Pipeline

        X = pd.DataFrame(
            [
                {"nitrogen": 40.0, "phosphorus": 18.0, "potassium": 150.0, "ph": 6.3},
                {"nitrogen": 55.0, "phosphorus": 22.0, "potassium": 170.0, "ph": 6.4},
                {"nitrogen": 220.0, "phosphorus": 20.0, "potassium": 160.0, "ph": 6.5},
                {"nitrogen": 260.0, "phosphorus": 24.0, "potassium": 180.0, "ph": 6.6},
            ] * 4
        )
        y = ["nitrogen-deficiency", "nitrogen-deficiency", "no-deficiency", "no-deficiency"] * 4
        pipe = Pipeline(
            [
                ("preprocessor", ColumnTransformer([("numeric", SimpleImputer(strategy="median"), ["nitrogen", "phosphorus", "potassium", "ph"])])),
                ("classifier", HistGradientBoostingClassifier(max_iter=15, min_samples_leaf=2, random_state=42)),
            ]
        )
        pipe.fit(X, y)
        meta = {
            **valid_tabular_metadata(["nitrogen", "phosphorus", "potassium", "ph"]),
            "model_name": "HistGradientBoostingClassifier",
            "model_version": "hist-gradient-boosting-v1",
            "probabilities_calibrated": False,
        }
        with patch("ml_service.deficiency_predictor.load_tabular_artifact", return_value=(pipe, meta)):
            res = self.client.post(
                "/predict-deficiency",
                json={"nitrogen": 45.0, "phosphorus": 20.0, "potassium": 160.0, "ph": 6.4},
            )
        self.assertEqual(res.status_code, 200)
        body = res.json()
        self.assertTrue(body["ml_available"])
        self.assertEqual(body["prediction_type"], "machine_learning")
        self.assertTrue(body["shap_explanation"]["available"])
        self.assertGreater(len(body["shap_explanation"]["contributions"]), 0)
        self.assertIn("direction", body["shap_explanation"]["contributions"][0])

    def test_predict_soil_predict_hybrid_analyze_soil_and_cors(self):
        fake_img_model = object()
        fake_img_meta = {
            "architecture": "efficientnet_b0",
            "target": "soil_type",
            "classes": ["alluvial_soil", "black_soil", "red_soil"],
            "model_version": "soil-v2",
            "probabilities_calibrated": True,
        }
        with (
            patch("ml_service.app.load_image_artifact", return_value=(fake_img_model, fake_img_meta)),
            patch("ml_service.app.load_visible_deficiency_artifact", return_value=None),
            patch("ml_service.app.decode_soil_image", return_value="decoded"),
            patch("ml_service.app.predict_image", return_value=[0.1, 0.8, 0.1]),
        ):
            r_soil = self.client.post(
                "/predict-soil",
                files={"image": ("sample.jpg", b"sample", "image/jpeg")},
                headers={"Origin": "http://localhost:3000"},
            )
            self.assertEqual(r_soil.status_code, 200)
            self.assertEqual(r_soil.headers.get("access-control-allow-origin"), "http://localhost:3000")
            self.assertEqual(r_soil.json()["prediction"], "black_soil")

            r_analyze = self.client.post(
                "/analyze-soil",
                files={"image": ("sample.jpg", b"sample", "image/jpeg")},
                data={"nitrogen": "90", "phosphorus": "15", "potassium": "150", "ph": "6.4", "include_gradcam": "false"},
            )
            self.assertEqual(r_analyze.status_code, 200)
            payload = r_analyze.json()
            self.assertEqual(payload["overall_deficiency_category"], "Nitrogen Deficiency")
            self.assertIsNotNone(payload["soil_health_score"])
            self.assertIsNotNone(payload["soil_degradation_risk_index"])
            self.assertEqual(payload["soil_type"]["prediction"], "black_soil")

            r_hybrid = self.client.post(
                "/predict-hybrid",
                json={"features": {"nitrogen": 90, "phosphorus": 15, "potassium": 150}, "image_base64": "aW1hZ2U="},
            )
            self.assertEqual(r_hybrid.status_code, 200)
            self.assertEqual(r_hybrid.json()["imageResults"]["prediction"], "black_soil")

    def test_optional_ec_imputation_in_deficiency_and_shap_and_image_quality_hybrid_weights(self):
        from PIL import Image
        import pandas as pd
        from sklearn.compose import ColumnTransformer
        from sklearn.ensemble import HistGradientBoostingClassifier
        from sklearn.impute import SimpleImputer
        from sklearn.pipeline import Pipeline

        X = pd.DataFrame(
            [
                {"nitrogen": 40.0, "phosphorus": 18.0, "potassium": 150.0, "ph": 6.3, "ec": 0.5},
                {"nitrogen": 55.0, "phosphorus": 22.0, "potassium": 170.0, "ph": 6.4, "ec": 0.6},
                {"nitrogen": 220.0, "phosphorus": 20.0, "potassium": 160.0, "ph": 6.5, "ec": 0.7},
                {"nitrogen": 260.0, "phosphorus": 24.0, "potassium": 180.0, "ph": 6.6, "ec": 0.8},
            ]
            * 4
        )
        y = ["Nitrogen_Deficiency", "Nitrogen_Deficiency", "No_Detected_Deficiency", "No_Detected_Deficiency"] * 4
        pipe = Pipeline(
            [
                (
                    "preprocessor",
                    ColumnTransformer(
                        [("numeric", SimpleImputer(strategy="median"), ["nitrogen", "phosphorus", "potassium", "ph", "ec"])]
                    ),
                ),
                ("classifier", HistGradientBoostingClassifier(max_iter=15, min_samples_leaf=2, random_state=42)),
            ]
        )
        pipe.fit(X, y)
        meta = {
            **valid_tabular_metadata(["nitrogen", "phosphorus", "potassium", "ph", "ec"]),
            "numeric_features": ["nitrogen", "phosphorus", "potassium", "ph", "ec"],
            "model_name": "HistGradientBoostingClassifier",
            "model_version": "hgb-test-v1",
            "probabilities_calibrated": False,
        }
        flat_img = Image.new("RGB", (64, 64), (10, 10, 10))
        img_meta = {
            "architecture": "efficientnet_b0",
            "target": "soil_type",
            "classes": ["alluvial_soil", "black_soil"],
            "model_version": "soil-v3",
            "probabilities_calibrated": True,
        }
        with (
            patch("ml_service.deficiency_predictor.load_tabular_artifact", return_value=(pipe, meta)),
            patch("ml_service.app.load_tabular_artifact", return_value=(pipe, meta)),
            patch("ml_service.app.load_image_artifact", return_value=(object(), img_meta)),
            patch("ml_service.app.load_visible_deficiency_artifact", return_value=None),
            patch("ml_service.app.decode_soil_image", return_value=flat_img),
            patch("ml_service.app.predict_image", return_value=[0.6, 0.4]),
        ):
            r_def = self.client.post(
                "/predict-deficiency",
                json={"nitrogen": 45.0, "phosphorus": 20.0, "potassium": 160.0, "ph": 6.4},
            )
            self.assertEqual(r_def.status_code, 200)
            self.assertTrue(r_def.json()["ml_available"])
            self.assertEqual(r_def.json()["imputed_features"], ["ec"])

            r_shap_wrapped = self.client.post(
                "/explain/shap",
                json={"features": {"nitrogen": 45.0, "phosphorus": 20.0, "potassium": 160.0, "ph": 6.4}},
            )
            self.assertEqual(r_shap_wrapped.status_code, 200)
            self.assertTrue(any(c["feature"] == "ec" and c["imputed"] for c in r_shap_wrapped.json()["contributions"]))

            r_shap_flat = self.client.post(
                "/explain-shap",
                json={"nitrogen": 45.0, "phosphorus": 20.0, "potassium": 160.0, "ph": 6.4},
            )
            self.assertEqual(r_shap_flat.status_code, 200)
            self.assertEqual(r_shap_flat.json()["predictedClass"], r_shap_wrapped.json()["predictedClass"])

            r_soil_alias = self.client.post(
                "/predict-soil-type",
                files={"image": ("sample.jpg", b"sample", "image/jpeg")},
            )
            self.assertEqual(r_soil_alias.status_code, 200)
            self.assertEqual(r_soil_alias.json()["prediction"], "alluvial_soil")

            r_texture = self.client.post(
                "/predict-texture",
                files={"image": ("sample.jpg", b"sample", "image/jpeg")},
            )
            self.assertEqual(r_texture.status_code, 503)
            self.assertEqual(r_texture.json()["detail"]["task"], "soil_texture")

            r_info = self.client.get("/model-info")
            self.assertEqual(r_info.status_code, 200)
            self.assertIn("models", r_info.json())
            self.assertIn("metrics", r_info.json())

            with patch(
                "ml_service.app.create_gradcam_artifacts",
                return_value={
                    "originalPngBase64": "ZmFrZQ==",
                    "heatmapPngBase64": "ZmFrZQ==",
                    "overlayPngBase64": "ZmFrZQ==",
                    "targetLayer": "features[-1]",
                },
            ):
                r_gradcam_alias = self.client.post(
                    "/explain-gradcam",
                    files={"image": ("sample.jpg", b"sample", "image/jpeg")},
                )
            self.assertEqual(r_gradcam_alias.status_code, 200)
            self.assertEqual(r_gradcam_alias.json()["targetLayer"], "features[-1]")

            r_analyze = self.client.post(
                "/analyze-soil",
                data={"nitrogen": "45", "phosphorus": "20", "potassium": "160", "ph": "6.4"},
            )
            self.assertEqual(r_analyze.status_code, 200)
            analyze_json = r_analyze.json()
            self.assertIn("analyzed_at", analyze_json)
            self.assertIn("model_version", analyze_json)

            r_hybrid = self.client.post(
                "/predict/hybrid",
                json={"features": {"nitrogen": 45.0, "phosphorus": 20.0, "potassium": 160.0, "ph": 6.4}, "image_base64": "aW1hZ2U="},
            )
            self.assertEqual(r_hybrid.status_code, 200)
            fusion = r_hybrid.json()["fusionResults"]
            self.assertEqual(fusion["strategy"], "reliability_weighted_late_fusion")
            self.assertLess(fusion["modalityWeights"]["image"], 0.25)
            self.assertGreater(fusion["modalityWeights"]["structured"], 0.75)


if __name__ == "__main__":
    unittest.main()
