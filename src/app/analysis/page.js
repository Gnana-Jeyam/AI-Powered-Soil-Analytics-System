
"use client";

import Image from "next/image";
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { preprocessSoilImage } from "@/lib/imageProcessing";
import { parseSoilParameters, validateFarmField } from "@/lib/soilValidation";
import { screenNutrientDeficiency } from "@/lib/soilAnalysis";
import { getAdvisory } from "@/lib/recommendations";
import { getDeficiencyModelStatus } from "@/lib/deficiencyModel.mjs";
import { useLanguage } from "@/components/LanguageProvider";
import {
  HybridPredictionPanel,
  ImagePreprocessingComparisonPanel,
  ShapExplanationPanel,
  SoilHealthDashboardPanel,
  SoilImageResultPanel,
} from "@/components/SoilMlPanels";

export default function AnalysisPage() {
  const router = useRouter();
  const { t } = useLanguage();
  const cameraVideoRef = useRef(null);
  const previewUrlRef = useRef("");
  const processedUrlRef = useRef("");
  const explanationRequestRef = useRef(null);
  const classificationRequestRef = useRef(null);
  const imageSelectionRef = useRef(0);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [image, setImage] = useState(null);
  const [preview, setPreview] = useState("");
  const [processedPreview, setProcessedPreview] = useState("");
  const [preprocessingComparison, setPreprocessingComparison] = useState(null);
  const [processing, setProcessing] = useState(false);
  const [processingError, setProcessingError] = useState("");
  const [processingWarning, setProcessingWarning] = useState("");
  const [uploadError, setUploadError] = useState("");
  const [saveError, setSaveError] = useState("");
  const [cameraError, setCameraError] = useState("");
  const [cameraStream, setCameraStream] = useState(null);
  const [mlServiceStatus, setMlServiceStatus] = useState("checking");
  const [imageClassifierAvailable, setImageClassifierAvailable] =
    useState(false);
  const [soilTextureAvailable, setSoilTextureAvailable] = useState(false);
  const [visibleDeficiencyAvailable, setVisibleDeficiencyAvailable] =
    useState(false);
  const [tabularClassifierAvailable, setTabularClassifierAvailable] =
    useState(false);
  const [tabularFeatureNames, setTabularFeatureNames] = useState([]);
  const [classifying, setClassifying] = useState(false);
  const [classification, setClassification] = useState(null);
  const [classificationError, setClassificationError] = useState("");
  const [explaining, setExplaining] = useState(false);
  const [gradcam, setGradcam] = useState(null);
  const [gradcamError, setGradcamError] = useState("");
  const [tabularClassifying, setTabularClassifying] = useState(false);
  const [tabularClassification, setTabularClassification] = useState(null);
  const [tabularClassificationError, setTabularClassificationError] =
    useState("");
  const [tabularModelAvailabilityReason, setTabularModelAvailabilityReason] =
    useState("");
  const [deficiencyModelState, setDeficiencyModelState] = useState("checking");
  const [globalShapImportance, setGlobalShapImportance] = useState([]);
  const [deficiencyScreening, setDeficiencyScreening] = useState(null);
  const [deficiencyScreeningError, setDeficiencyScreeningError] = useState("");
  const [shapLoading, setShapLoading] = useState(false);
  const [shapData, setShapData] = useState(null);
  const [shapError, setShapError] = useState("");
  const [hybridLoading, setHybridLoading] = useState(false);
  const [hybridResult, setHybridResult] = useState(null);
  const [hybridError, setHybridError] = useState("");
  const [visibleSymptom, setVisibleSymptom] = useState(null);
  const [visibleLoading, setVisibleLoading] = useState(false);
  const [visibleError, setVisibleError] = useState("");
  const [visibleGradcam, setVisibleGradcam] = useState(null);
  const [visibleExplaining, setVisibleExplaining] = useState(false);
  const [healthLoading, setHealthLoading] = useState(false);
  const [healthData, setHealthData] = useState(null);
  const [healthError, setHealthError] = useState("");
  const [sampleId, setSampleId] = useState("");
  const [farmName, setFarmName] = useState("");
  const [fieldName, setFieldName] = useState("");

  const [values, setValues] = useState({
    nitrogen: "",
    phosphorus: "",
    potassium: "",
    ph: "",
    moisture: "",
    temperature: "",
    organicMatter: "",
    ec: "",
    soilType: "",
  });

  useEffect(() => {
    if (!cameraStream || !cameraVideoRef.current) return undefined;

    const video = cameraVideoRef.current;
    video.srcObject = cameraStream;
    video.play().catch((error) => {
      console.error("Camera preview error:", error);
      setCameraError("Unable to start the camera preview.");
    });

    return () => {
      cameraStream.getTracks().forEach((track) => track.stop());
      video.srcObject = null;
    };
  }, [cameraStream]);

  useEffect(() => {
    let active = true;

    fetch("/api/ml/capabilities")
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok && response.status !== 503) {
          throw new Error(payload.error || "Unable to check ML service status.");
        }
        return payload;
      })
      .then((payload) => {
        if (active) {
          setMlServiceStatus(payload.status);
          setImageClassifierAvailable(
            payload.capabilities?.imageClassification?.available === true
          );
          setSoilTextureAvailable(
            payload.capabilities?.soilTextureClassification?.available === true
          );
          setVisibleDeficiencyAvailable(
            payload.capabilities?.visibleDeficiencyClassification?.available ===
              true
          );
          const tabularModelStatus = getDeficiencyModelStatus(
            payload.capabilities
          );
          setTabularClassifierAvailable(tabularModelStatus.available);
          setTabularFeatureNames(tabularModelStatus.featureNames);
          setTabularModelAvailabilityReason(tabularModelStatus.reason || "");
        }
      })
      .catch((error) => {
        console.error("ML service status error:", error);
        if (active) setMlServiceStatus("unavailable");
      });

    fetch("/api/ml/models/status")
      .then(async (res) => (res.ok ? res.json() : null))
      .then((statusPayload) => {
        if (!active || !statusPayload) return;
        const state =
          statusPayload.deficiencyModel?.state ||
          statusPayload.deficiencyModelState ||
          "dataset_unavailable_or_invalid";
        setDeficiencyModelState(state);
        if (statusPayload.deficiencyModel?.reason) {
          setTabularModelAvailabilityReason(statusPayload.deficiencyModel.reason);
        }
        const imp =
          statusPayload.metrics?.nutrientDeficiencyClassifier?.globalShapImportance
            ?.importance;
        if (Array.isArray(imp)) {
          setGlobalShapImportance(imp);
        }
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, []);

  useEffect(
    () => () => {
      imageSelectionRef.current += 1;
      const request = explanationRequestRef.current;
      explanationRequestRef.current = null;
      request?.abort();
      const classificationRequest = classificationRequestRef.current;
      classificationRequestRef.current = null;
      classificationRequest?.abort();
      if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
      if (processedUrlRef.current) {
        URL.revokeObjectURL(processedUrlRef.current);
      }
    },
    []
  );

  // IMAGE UPLOAD

  function cancelGradcamRequest() {
    const request = explanationRequestRef.current;
    explanationRequestRef.current = null;
    request?.abort();
    setExplaining(false);
  }

  function cancelClassificationRequest() {
    const request = classificationRequestRef.current;
    classificationRequestRef.current = null;
    request?.abort();
    setClassifying(false);
  }

  async function handleImageSelection(file) {
    if (!file) return;

    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setUploadError("Please choose a JPEG, PNG, or WebP soil image.");
      return;
    }

    if (file.size === 0 || file.size > 5 * 1024 * 1024) {
      setUploadError("Image size must be between 1 byte and 5 MB.");
      return;
    }

    const selectionId = ++imageSelectionRef.current;
    cancelClassificationRequest();
    cancelGradcamRequest();
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    if (processedUrlRef.current) URL.revokeObjectURL(processedUrlRef.current);
    previewUrlRef.current = "";
    processedUrlRef.current = "";
    setImage(null);
    setPreview("");
    setProcessedPreview("");
    setPreprocessingComparison(null);
    setProcessing(false);
    setClassification(null);
    setClassificationError("");
    setGradcam(null);
    setGradcamError("");
    try {
      setUploading(true);
      setUploadError("");
      setCameraError("");
      setProcessingError("");
      setProcessingWarning("");
      setClassification(null);
      setClassificationError("");
      setGradcam(null);
      setGradcamError("");

      const bitmap = await createImageBitmap(file);
      let thumbnail;

      try {
        const maxSize = 640;
        const scale = Math.min(
          1,
          maxSize / Math.max(bitmap.width, bitmap.height)
        );
        const canvas = document.createElement("canvas");
        canvas.width = Math.round(bitmap.width * scale);
        canvas.height = Math.round(bitmap.height * scale);

        const context = canvas.getContext("2d", { alpha: false });

        if (!context) throw new Error("Unable to prepare image preview.");

        context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
        thumbnail = await new Promise((resolve) => {
          canvas.toBlob(resolve, "image/jpeg", 0.75);
        });
      } finally {
        bitmap.close();
      }

      if (selectionId !== imageSelectionRef.current) return;
      if (!thumbnail) throw new Error("Unable to create image preview.");

      if (previewUrlRef.current) {
        URL.revokeObjectURL(previewUrlRef.current);
      }
      if (processedUrlRef.current) {
        URL.revokeObjectURL(processedUrlRef.current);
        processedUrlRef.current = "";
      }

      previewUrlRef.current = URL.createObjectURL(thumbnail);
      setImage(file);
      setPreview(previewUrlRef.current);
      setProcessedPreview("");
      setProcessingError("");
      setProcessingWarning("");
      setClassification(null);
      setClassificationError("");
      setGradcam(null);
      setGradcamError("");
      setVisibleSymptom(null);
      setVisibleError("");
      setVisibleGradcam(null);
      setCameraStream(null);
    } catch (error) {
      if (selectionId !== imageSelectionRef.current) return;
      console.error("Image upload error:", error);
      setUploadError(error.message || "Unable to load this image.");
    } finally {
      if (selectionId === imageSelectionRef.current) setUploading(false);
    }
  }

  function handleImageUpload(event) {
    const file = event.target.files?.[0];
    event.target.value = "";
    void handleImageSelection(file);
  }

  async function handleStartCamera() {
    setCameraError("");

    if (!navigator.mediaDevices?.getUserMedia) {
      setCameraError(
        "Camera access requires HTTPS or localhost. Use the photo picker instead."
      );
      return;
    }

    try {
      setCameraStream(
        await navigator.mediaDevices.getUserMedia({
          audio: false,
          video: {
            facingMode: { ideal: "environment" },
            width: { ideal: 1280 },
            height: { ideal: 960 },
          },
        })
      );
    } catch (error) {
      console.error("Camera access error:", error);
      setCameraError(
        error.name === "NotAllowedError"
          ? "Camera permission was denied. Allow camera access or use the photo picker."
          : "Unable to access the camera. Use the photo picker instead."
      );
    }
  }

  async function handleCaptureCamera() {
    const video = cameraVideoRef.current;

    if (!video?.videoWidth || !video.videoHeight) {
      setCameraError("Wait for the camera preview before taking a photo.");
      return;
    }

    const canvas = document.createElement("canvas");
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const context = canvas.getContext("2d");

    if (!context) {
      setCameraError("Unable to prepare the camera image.");
      return;
    }

    context.drawImage(video, 0, 0);

    const blob = await new Promise((resolve) => {
      canvas.toBlob(resolve, "image/jpeg", 0.9);
    });

    if (!blob) {
      setCameraError("Unable to capture the photo. Please try again.");
      return;
    }

    await handleImageSelection(
      new File([blob], `soil-sample-${Date.now()}.jpg`, {
        type: "image/jpeg",
      })
    );
  }

  function handleRemoveImage() {
    imageSelectionRef.current += 1;
    cancelClassificationRequest();
    cancelGradcamRequest();
    setProcessing(false);
    setUploading(false);
    if (previewUrlRef.current) URL.revokeObjectURL(previewUrlRef.current);
    if (processedUrlRef.current) {
      URL.revokeObjectURL(processedUrlRef.current);
      processedUrlRef.current = "";
    }

    setImage(null);
    setPreview("");
    setProcessedPreview("");
    setPreprocessingComparison(null);
    setProcessingError("");
    setProcessingWarning("");
    setClassification(null);
    setClassificationError("");
    setGradcam(null);
    setGradcamError("");
    setVisibleSymptom(null);
    setVisibleError("");
    setVisibleGradcam(null);
  }

  // PROCESS IMAGE

  async function handleProcessImage() {
    if (!image) return;

    const selectionId = imageSelectionRef.current;
    const selectedImage = image;
    try {
      setProcessing(true);
      setProcessingError("");
      setProcessingWarning("");
      setPreprocessingComparison(null);

      const bundle = await preprocessSoilImage(selectedImage, {
        includeComparison: true,
      });
      if (selectionId !== imageSelectionRef.current) return;

      if (processedUrlRef.current) {
        URL.revokeObjectURL(processedUrlRef.current);
        processedUrlRef.current = "";
      }

      setProcessedPreview(bundle.processedDataUrl || "");
      setPreprocessingComparison(bundle);
      if (bundle.lowConfidenceFallback && bundle.fallbackReason) {
        setProcessingWarning(bundle.fallbackReason);
      }
    } catch (error) {
      if (selectionId !== imageSelectionRef.current) return;
      console.error("Image processing error:", error);
      setProcessingError(error.message || "Image processing failed.");
    } finally {
      if (selectionId === imageSelectionRef.current) setProcessing(false);
    }
  }

  async function handleIdentifySoil() {
    if (!image) return;

    cancelGradcamRequest();
    const selectionId = imageSelectionRef.current;
    const request = new AbortController();
    classificationRequestRef.current = request;
    try {
      setClassifying(true);
      setClassification(null);
      setClassificationError("");
      setGradcam(null);
      setGradcamError("");
      const formData = new FormData();
      formData.set("image", image);
      const response = await fetch("/api/ml/predict/image", {
        method: "POST",
        body: formData,
        cache: "no-store",
        signal: request.signal,
      });
      const payload = await response.json();

      if (!response.ok) {
        throw new Error(payload.error || "Soil image classification failed.");
      }

      if (
        selectionId !== imageSelectionRef.current ||
        classificationRequestRef.current !== request
      ) {
        return;
      }
      setClassification(payload);
      setProcessingWarning(
        payload.preprocessing?.lowConfidenceFallback
          ? "Low segmentation contrast detected; the classifier analyzed the color-corrected full image to preserve soil pixels."
          : ""
      );
    } catch (error) {
      if (
        error.name === "AbortError" ||
        selectionId !== imageSelectionRef.current ||
        classificationRequestRef.current !== request
      ) {
        return;
      }
      console.error("Soil image classification error:", error);
      setClassificationError(
        error.message || "Soil image classification failed."
      );
    } finally {
      if (classificationRequestRef.current === request) {
        classificationRequestRef.current = null;
        setClassifying(false);
      }
    }
  }

  async function handleExplainSoilImage() {
    if (!image) return;

    const selectionId = imageSelectionRef.current;
    const request = new AbortController();
    explanationRequestRef.current = request;
    try {
      setExplaining(true);
      setGradcam(null);
      setGradcamError("");
      const formData = new FormData();
      formData.set("image", image);
      const response = await fetch("/api/ml/explain/image", {
        method: "POST",
        body: formData,
        cache: "no-store",
        signal: request.signal,
      });
      const payload = await response.json();
      if (!response.ok) {
        throw new Error(
          payload.error || "Could not generate an image explanation."
        );
      }
      if (
        explanationRequestRef.current !== request ||
        imageSelectionRef.current !== selectionId
      ) {
        return;
      }
      setGradcam(payload);
    } catch (error) {
      if (
        error.name !== "AbortError" &&
        explanationRequestRef.current === request &&
        imageSelectionRef.current === selectionId
      ) {
        console.error("Soil image explanation error:", error);
        setGradcamError(
          error.message || "Could not generate an image explanation."
        );
      }
    } finally {
      if (explanationRequestRef.current === request) {
        explanationRequestRef.current = null;
        setExplaining(false);
      }
    }
  }

  async function handlePredictVisibleSymptom() {
    if (!image) return;
    try {
      setVisibleLoading(true);
      setVisibleSymptom(null);
      setVisibleError("");
      setVisibleGradcam(null);
      const formData = new FormData();
      formData.set("image", image);
      const res = await fetch("/api/ml/predict/visible-deficiency", {
        method: "POST",
        body: formData,
        cache: "no-store",
      });
      const payload = await res.json();
      if (!res.ok) {
        throw new Error(payload.error || "Visible symptom classification failed.");
      }
      setVisibleSymptom(payload);
    } catch (error) {
      setVisibleError(error.message || "Visible symptom classification failed.");
    } finally {
      setVisibleLoading(false);
    }
  }

  async function handleExplainVisibleGradcam() {
    if (!image) return;
    try {
      setVisibleExplaining(true);
      setVisibleError("");
      const formData = new FormData();
      formData.set("image", image);
      formData.set("task", "visible_deficiency");
      const res = await fetch("/api/ml/explain/image?task=visible_deficiency", {
        method: "POST",
        body: formData,
        cache: "no-store",
      });
      const payload = await res.json();
      if (!res.ok) {
        throw new Error(payload.error || "Visible symptom Grad-CAM failed.");
      }
      setVisibleGradcam(payload);
    } catch (error) {
      setVisibleError(error.message || "Visible symptom Grad-CAM failed.");
    } finally {
      setVisibleExplaining(false);
    }
  }

  // LAB PARAMETER INPUT

  function handleChange(event) {
    const { name, value } = event.target;

    setValues((previous) => ({
      ...previous,
      [name]: value,
    }));
    setTabularClassification(null);
    setTabularClassificationError("");
    setDeficiencyScreening(null);
    setDeficiencyScreeningError("");
    setShapData(null);
    setShapError("");
    setHealthData(null);
    setHealthError("");
    setHybridResult(null);
    setHybridError("");
  }

  async function handleExplainShap() {
    try {
      const parameters = parseSoilParameters(values);
      setShapLoading(true);
      setShapData(null);
      setShapError("");
      const response = await fetch("/api/ml/explain/tabular", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ parameters }),
      });
      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload.error || "SHAP explanation failed.");
      }
      setShapData(payload);
    } catch (error) {
      setShapError(error.message || "SHAP explanation failed.");
    } finally {
      setShapLoading(false);
    }
  }

  async function handleAssessSoilHealth() {
    try {
      const parameters = parseSoilParameters(values);
      setHealthLoading(true);
      setHealthError("");
      const response = await fetch("/api/ml/predict/soil-health", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ parameters }),
      });
      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload.error || "Soil health assessment failed.");
      }
      setHealthData(payload);
    } catch (error) {
      setHealthData(null);
      setHealthError(error.message || "Soil health assessment failed.");
    } finally {
      setHealthLoading(false);
    }
  }

  async function handleRunHybridAnalysis() {
    try {
      setHybridLoading(true);
      setHybridError("");
      const formData = new FormData();
      if (image) {
        formData.set("image", image);
      }
      const hasAnyLabInput = Object.values(values).some((v) => v !== "");
      if (hasAnyLabInput) {
        const parameters = parseSoilParameters(values);
        formData.set("parameters", JSON.stringify(parameters));
      }
      if (!image && !hasAnyLabInput) {
        throw new Error("Upload a soil image or enter laboratory parameters first.");
      }
      const response = await fetch("/api/ml/predict/hybrid", {
        method: "POST",
        body: formData,
        cache: "no-store",
      });
      const payload = await response.json();
      if (!response.ok) {
        throw new Error(payload.error || "Hybrid multimodal analysis failed.");
      }
      setHybridResult(payload);
      if (payload.soilHealth) {
        setHealthData(payload.soilHealth);
      }
    } catch (error) {
      setHybridResult(null);
      setHybridError(error.message || "Hybrid multimodal analysis failed.");
    } finally {
      setHybridLoading(false);
    }
  }

  function handleScreenNutrientDeficiency() {
    try {
      const parameters = parseSoilParameters(values);
      const advisory = getAdvisory(parameters);
      setDeficiencyScreening({
        ...screenNutrientDeficiency(parameters),
        fertilizerRecommendations: advisory.fertilizers,
      });
      setDeficiencyScreeningError("");
    } catch (error) {
      setDeficiencyScreening(null);
      setDeficiencyScreeningError(
        error.message || "Unable to screen nutrient deficiency."
      );
    }
  }

  async function handleClassifyNutrientDeficiency() {
    try {
      const parameters = parseSoilParameters(values);
      setTabularClassifying(true);
      setTabularClassification(null);
      setTabularClassificationError("");

      const response = await fetch("/api/ml/predict/deficiency", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ parameters }),
      });
      const payload = await response.json();

      if (!response.ok) {
        throw new Error(
          payload.error || "Nutrient deficiency classification failed."
        );
      }

      setTabularClassification(payload);
      if (payload.shap_explanation?.available) {
        setShapData(payload.shap_explanation);
      }
    } catch (error) {
      setTabularClassificationError(
        error.message || "Nutrient deficiency classification failed."
      );
    } finally {
      setTabularClassifying(false);
    }
  }

  // SAVE AND ANALYZE

  async function handleSubmit(event) {
    event.preventDefault();

    if (!image) {
      setSaveError("Please upload or capture a soil image.");
      return;
    }

    setSaveError("");

    try {
      validateFarmField(farmName, "Farm name");
      validateFarmField(fieldName, "Field name");
      const parameters = parseSoilParameters(values);
      const formData = new FormData();
      formData.set("farmName", farmName);
      formData.set("fieldName", fieldName);
      if (sampleId.trim()) {
        formData.set("sampleId", sampleId.trim());
      }
      formData.set("parameters", JSON.stringify(parameters));
      formData.set("image", image);

      setSaving(true);
      const response = await fetch("/api/reports", {
        method: "POST",
        body: formData,
      });
      const payload = await response.json();

      if (!response.ok) {
        throw new Error(payload.error || "Unable to save the soil report.");
      }

      router.push("/reports");
    } catch (error) {
      setSaveError(error.message || "Unable to save the soil report.");
    } finally {
      setSaving(false);
    }
  }

  // SOIL PARAMETERS

  const parameters = [
    { label: "Nitrogen (N)", name: "nitrogen", unit: "mg/kg", min: 0, max: 10000, step: 0.1, required: true },
    { label: "Phosphorus (P)", name: "phosphorus", unit: "mg/kg", min: 0, max: 10000, step: 0.1, required: true },
    { label: "Potassium (K)", name: "potassium", unit: "mg/kg", min: 0, max: 10000, step: 0.1, required: true },
    { label: "Soil pH", name: "ph", unit: "pH", min: 0, max: 14, step: 0.1, required: true },
    { label: "Moisture", name: "moisture", unit: "%", min: 0, max: 100, step: 0.1, required: true },
    { label: "Temperature", name: "temperature", unit: "°C", min: -20, max: 100, step: 0.1, required: true },
    { label: "Organic Matter", name: "organicMatter", unit: "%", min: 0, max: 100, step: 0.1, required: true },
    { label: "Electrical Conductivity (Optional)", name: "ec", unit: "dS/m", min: 0, max: 50, step: 0.01, required: false },
  ];
  const tabularFeaturesSupported =
    tabularFeatureNames.length > 0 &&
    tabularFeatureNames.every((name) =>
      parameters.some((parameter) => parameter.name === name)
    );
  const mlStatusMessage =
    mlServiceStatus === "checking"
      ? "Checking ML service availability..."
      : mlServiceStatus !== "connected"
      ? "ML service is offline. Rule-based NPK screening remains available; trained ML predictions require starting the service."
      : imageClassifierAvailable && tabularClassifierAvailable
      ? "Trained image and deficiency classifiers are configured. Saved reports also include preliminary rule-based NPK screening."
      : imageClassifierAvailable
      ? "Soil image classifier is configured; no trained deficiency classifier is available. Rule-based NPK screening remains available."
      : tabularClassifierAvailable
      ? "Deficiency classifier is configured; no trained image classifier is available. Rule-based NPK screening remains available."
      : "ML service is online, but no trained classifiers are configured. Rule-based NPK screening remains available.";

  // PAGE UI

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="mb-2 text-xs font-bold tracking-[0.18em] text-[#078746]">
            {t("FIELD WORKSPACE")}
          </p>
          <h1 className="text-3xl font-bold tracking-tight text-[#173b5b] sm:text-4xl">
            {t("Soil Analysis")}
          </h1>
          <p className="mt-2 max-w-2xl text-sm leading-6 text-[#718397] sm:text-base">
            {t("Upload a soil image and enter laboratory results to create a structured field report.")}
          </p>
        </div>
        <span className="inline-flex items-center gap-2 rounded-full border border-[#d6eee0] bg-white px-3.5 py-2 text-xs font-semibold text-[#41617b] shadow-sm">
          <span className="h-2 w-2 rounded-full bg-[#27c548]" />
          {t("7 soil indicators")}
        </span>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">

        <p
          role="status"
          className="rounded-2xl border border-[#d6eee0] bg-[#f0fbf4] p-4 text-sm leading-6 text-[#275d41]"
        >
          {t(mlStatusMessage)}
        </p>

        {/* IMAGE UPLOAD */}

        <section className="rounded-3xl border border-[#e0eaf2] bg-white p-5 shadow-[0_16px_40px_-32px_rgba(16,42,67,0.42)] sm:p-8">

          <h2 className="mb-5 text-xl font-semibold text-[#193c59]">
            {t("1. Soil Image Upload")}
          </h2>

          <div className="flex flex-wrap gap-3">
            <label className="inline-flex cursor-pointer items-center rounded-xl border border-[#8ed9e7] bg-gradient-to-r from-[#f0fcff] to-[#f2fff0] px-5 py-3 font-semibold text-[#126184] transition hover:border-[#32bdd0] hover:from-[#e8faff] hover:to-[#ecffe9]">
              {t("Choose or take a photo")}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                capture="environment"
                onChange={handleImageUpload}
                className="sr-only"
              />
            </label>
            {!cameraStream ? (
              <button
                type="button"
                onClick={handleStartCamera}
                className="rounded-xl bg-gradient-to-r from-[#075fd9] to-[#087d3b] px-5 py-3 font-semibold text-white shadow-sm transition hover:brightness-110"
              >
                {t("Open camera")}
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={handleCaptureCamera}
                  className="rounded-xl bg-gradient-to-r from-[#075fd9] to-[#087d3b] px-5 py-3 font-semibold text-white shadow-sm transition hover:brightness-110"
                >
                  {t("Take photo")}
                </button>
                <button
                  type="button"
                  onClick={() => setCameraStream(null)}
                  className="rounded-xl border border-[#d8e4ed] px-5 py-3 font-semibold text-[#45627a] transition hover:bg-[#f4f8fb]"
                >
                  {t("Close camera")}
                </button>
              </>
            )}
          </div>

          <p className="mt-3 text-sm text-[#7b8b9b]">
            {t("JPEG, PNG, or WebP · maximum 5 MB. Camera access requires permission and HTTPS, except on localhost.")}
          </p>

          {cameraStream && (
            <video
              ref={cameraVideoRef}
              autoPlay
              playsInline
              muted
              aria-label={t("Live soil sample camera preview")}
              className="mt-5 w-full max-w-md rounded-2xl border border-[#dce8f0] bg-[#102a43] shadow-lg"
            />
          )}

          {(cameraError || uploadError) && (
            <p role="alert" className="mt-3 text-red-600">
              {t(cameraError || uploadError)}
            </p>
          )}

          {uploading && (
            <p role="status" className="mt-3 font-medium text-[#087d3b]">
              {t("Preparing image preview...")}
            </p>
          )}

          {/* IMAGE PREVIEW */}

          {preview && (
            <div className="mt-5">

              <p className="mb-3 font-semibold text-[#29465e]">
                {t("Uploaded Soil Image")}
              </p>

              <Image
                src={preview}
                alt={t("Uploaded soil sample")}
                width={640}
                height={480}
                unoptimized
                className="h-64 w-full max-w-md rounded-2xl border border-[#dce8f0] object-cover shadow-sm"
              />

              <p className="mt-2 text-sm font-medium text-[#087d3b]">
                {image?.name}
              </p>

              <button
                type="button"
                onClick={handleRemoveImage}
                className="mt-3 text-sm font-medium text-red-600 hover:underline"
              >
                {t("Remove image")}
              </button>

              {/* PROCESS IMAGE BUTTON */}

              <button
                type="button"
                onClick={handleProcessImage}
                disabled={processing || uploading}
                className="mt-4 ml-3 rounded-xl bg-gradient-to-r from-[#075fd9] to-[#087d3b] px-6 py-3 font-semibold text-white shadow-sm transition hover:brightness-110 disabled:cursor-not-allowed disabled:from-gray-400 disabled:to-gray-500"
              >
                {processing
                  ? t("Processing Image...")
                  : t("Process Soil Image")}
              </button>

              <div className="mt-5 rounded-2xl border border-[#dce8f0] bg-[#f7fbfd] p-4 sm:p-5">
                <h3 className="font-semibold text-[#193c59]">
                  {t("Identify soil type")}
                </h3>
                <p className="mt-1 text-sm leading-6 text-[#718397]">
                  {mlServiceStatus === "checking"
                    ? t("Checking soil image classifier...")
                    : mlServiceStatus === "connected" &&
                      imageClassifierAvailable
                    ? t("Classify this image using the trained seven-type soil dataset.")
                    : mlServiceStatus === "connected"
                    ? t("The trained soil image model is not available. Prepare the soil dataset and train the image model first.")
                    : t("The image classification service is unavailable. Start the ML service and try again.")}
                </p>
                <button
                  type="button"
                  onClick={handleIdentifySoil}
                  disabled={
                    classifying || uploading || !imageClassifierAvailable
                  }
                  className="mt-3 rounded-xl bg-gradient-to-r from-[#075fd9] to-[#087d3b] px-5 py-3 font-semibold text-white shadow-sm transition hover:brightness-110 disabled:cursor-not-allowed disabled:from-gray-400 disabled:to-gray-500"
                >
                  {classifying
                    ? t("Identifying soil...")
                    : t("Predict soil type")}
                </button>
                {classificationError && (
                  <p role="alert" className="mt-3 text-sm text-red-600">
                    {t(classificationError)}
                  </p>
                )}
                <SoilImageResultPanel
                  classification={classification}
                  gradcam={gradcam}
                  explaining={explaining}
                  gradcamError={gradcamError}
                  onExplain={handleExplainSoilImage}
                  soilTextureAvailable={soilTextureAvailable}
                  visibleDeficiencyAvailable={visibleDeficiencyAvailable}
                  visibleSymptom={visibleSymptom}
                  visibleLoading={visibleLoading}
                  visibleError={visibleError}
                  onPredictVisibleSymptom={handlePredictVisibleSymptom}
                  visibleGradcam={visibleGradcam}
                  visibleExplaining={visibleExplaining}
                  onExplainVisibleGradcam={handleExplainVisibleGradcam}
                  t={t}
                />
              </div>

              {/* PROCESSING ERROR */}

              {processingError && (
                <p className="text-red-600 mt-3">
                  {t(processingError)}
                </p>
              )}
              {processingWarning && (
                <p role="status" className="mt-3 text-amber-700">
                  {t(processingWarning)}
                </p>
              )}

              {/* PROCESSED IMAGE & SEGMENTATION VISUAL COMPARISON */}

              <ImagePreprocessingComparisonPanel
                comparison={preprocessingComparison}
                fallbackPreview={processedPreview}
                t={t}
              />

            </div>
          )}

        </section>

        {/* LAB PARAMETERS */}

        <section className="rounded-3xl border border-[#e0eaf2] bg-white p-5 shadow-[0_16px_40px_-32px_rgba(16,42,67,0.42)] sm:p-8">

          <h2 className="mb-2 text-xl font-semibold text-[#193c59]">
            {t("2. Laboratory Test Parameters")}
          </h2>

          <p className="mb-6 text-sm text-[#7b8b9b]">
            {t("Enter the values obtained from your soil laboratory test.")}
          </p>

          <div className="mb-6 grid grid-cols-1 gap-5 md:grid-cols-3">
            <div>
              <label
                htmlFor="farmName"
                className="mb-2 block text-sm font-semibold text-[#38556e]"
              >
                {t("Farm name")}
              </label>
              <input
                id="farmName"
                name="farmName"
                required
                maxLength={100}
                value={farmName}
                onChange={(event) => setFarmName(event.target.value)}
                className="w-full rounded-xl border border-[#d8e4ed] bg-[#fbfdff] px-4 py-3 text-[#193449] outline-none transition placeholder:text-[#a0adba] focus:border-[#00aeca] focus:ring-4 focus:ring-[#00aeca]/15"
              />
            </div>
            <div>
              <label
                htmlFor="fieldName"
                className="mb-2 block text-sm font-semibold text-[#38556e]"
              >
                {t("Field name or ID")}
              </label>
              <input
                id="fieldName"
                name="fieldName"
                required
                maxLength={100}
                value={fieldName}
                onChange={(event) => setFieldName(event.target.value)}
                className="w-full rounded-xl border border-[#d8e4ed] bg-[#fbfdff] px-4 py-3 text-[#193449] outline-none transition placeholder:text-[#a0adba] focus:border-[#00aeca] focus:ring-4 focus:ring-[#00aeca]/15"
              />
            </div>
            <div>
              <label
                htmlFor="sampleId"
                className="mb-2 block text-sm font-semibold text-[#38556e]"
              >
                {t("Sample ID (Optional)")}
              </label>
              <input
                id="sampleId"
                name="sampleId"
                maxLength={64}
                placeholder={t("Auto-generated if blank")}
                value={sampleId}
                onChange={(event) => setSampleId(event.target.value)}
                className="w-full rounded-xl border border-[#d8e4ed] bg-[#fbfdff] px-4 py-3 text-[#193449] outline-none transition placeholder:text-[#a0adba] focus:border-[#00aeca] focus:ring-4 focus:ring-[#00aeca]/15"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 gap-5 md:grid-cols-2">

            {parameters.map((parameter) => (
              <div key={parameter.name}>

                <label
                  htmlFor={parameter.name}
                  className="mb-2 block text-sm font-semibold text-[#38556e]"
                >
                  {t(parameter.label)}
                </label>

                <div className="flex items-center overflow-hidden rounded-xl border border-[#d8e4ed] bg-[#fbfdff] transition focus-within:border-[#00aeca] focus-within:ring-4 focus-within:ring-[#00aeca]/15">

                  <input
                    type="number"
                    id={parameter.name}
                    name={parameter.name}
                    value={values[parameter.name]}
                    onChange={handleChange}
                    min={parameter.min}
                    max={parameter.max}
                    step={parameter.step}
                    required={parameter.required}
                    disabled={tabularClassifying}
                    placeholder={`${t("Enter")} ${t(parameter.label)}`}
                    className="w-full px-4 py-3 text-[#193449] outline-none placeholder:text-[#a0adba]"
                  />

                  <span className="border-l border-[#e2eaf0] bg-[#f2f7fb] px-4 py-3 text-sm font-medium text-[#718397]">
                    {parameter.unit}
                  </span>

                </div>

              </div>
            ))}

            <div>
              <label
                htmlFor="soilType"
                className="mb-2 block text-sm font-semibold text-[#38556e]"
              >
                {t("Soil Type (Optional)")}
              </label>
              <select
                id="soilType"
                name="soilType"
                value={values.soilType}
                onChange={handleChange}
                disabled={tabularClassifying}
                className="w-full rounded-xl border border-[#d8e4ed] bg-[#fbfdff] px-4 py-3 text-[#193449] outline-none transition focus:border-[#00aeca] focus-within:ring-4 focus:ring-[#00aeca]/15"
              >
                <option value="">{t("Not specified")}</option>
                {[
                  "Alluvial Soil",
                  "Arid Soil",
                  "Black Soil",
                  "Clay",
                  "Laterite Soil",
                  "Loamy",
                  "Mountain Soil",
                  "Red Soil",
                  "Sandy",
                  "Silt",
                  "Yellow Soil",
                ].map((option) => (
                  <option key={option} value={option}>
                    {t(option)}
                  </option>
                ))}
              </select>
            </div>

          </div>

          <div className="mt-6 rounded-2xl border border-[#dce8f0] bg-[#f7fbfd] p-4 sm:p-5">
            <h3 className="font-semibold text-[#193c59]">
              {t("Rule-based deficiency screen")}
            </h3>
            <p className="mt-1 text-sm leading-6 text-[#718397]">
              {t("Screens N below 140, P below 10, and K below 110 mg/kg. These are provisional cutoffs, not crop- or lab-method-calibrated. pH and moisture are context only.")}
            </p>
            <button
              type="button"
              onClick={handleScreenNutrientDeficiency}
              disabled={tabularClassifying || saving}
              className="mt-3 rounded-xl border border-[#0b7a4b] bg-white px-5 py-3 font-semibold text-[#087d3b] transition hover:bg-[#effbf4] disabled:cursor-not-allowed disabled:opacity-50"
            >
              {t("Check NPK deficiency")}
            </button>
            {deficiencyScreeningError && (
              <p role="alert" className="mt-3 text-sm text-red-600">
                {t(deficiencyScreeningError)}
              </p>
            )}
            {deficiencyScreening && (
              <div
                role="status"
                className="mt-4 rounded-xl border border-[#ccebd8] bg-white p-4"
              >
                <p className="text-sm font-medium text-[#718397]">
                  {t("Screening result")}
                </p>
                <p className="mt-1 text-2xl font-bold text-[#087d3b]">
                  {t(deficiencyScreening.category)}
                </p>
                <div className="mt-3 grid gap-2 sm:grid-cols-3">
                  {deficiencyScreening.nutrients.map((nutrient) => (
                    <div
                      key={nutrient.name}
                      className="rounded-lg border border-[#e5edf3] bg-[#fbfdff] px-3 py-2"
                    >
                      <p className="text-xs text-[#718397]">{t(nutrient.name)}</p>
                      <p className="text-sm font-bold text-[#193c59]">
                        {nutrient.value} {nutrient.unit} ·{" "}
                        <span className={nutrient.status === "Low" ? "text-red-700" : "text-[#087d3b]"}>
                          {t(nutrient.status)}
                        </span>
                      </p>
                    </div>
                  ))}
                </div>
                <p className="mt-3 text-sm font-semibold text-[#38556e]">
                  {t("Nutrients flagged")}
                </p>
                <p className="mt-1 text-sm text-[#718397]">
                  {deficiencyScreening.deficientNutrients.length
                    ? deficiencyScreening.deficientNutrients
                        .map((nutrient) => t(nutrient))
                        .join(", ")
                    : t("None")}
                </p>
                {deficiencyScreening.contextFlags.length > 0 && (
                  <>
                    <p className="mt-3 text-sm font-semibold text-[#38556e]">
                      {t("Context flags (not nutrient deficiencies)")}
                    </p>
                    <ul className="mt-1 list-disc space-y-1 pl-5 text-sm text-[#718397]">
                      {deficiencyScreening.contextFlags.map((flag) => (
                        <li key={flag}>{t(flag)}</li>
                      ))}
                    </ul>
                  </>
                )}
                <div className="mt-4 border-t border-[#e7eff4] pt-4">
                  <p className="text-sm font-semibold text-[#38556e]">
                    {t("Fertilizer and soil improvement")}
                  </p>
                  <ul className="mt-2 space-y-3 text-sm text-[#718397]">
                    {deficiencyScreening.fertilizerRecommendations.map(
                      (recommendation) => (
                        <li key={recommendation.nutrient}>
                          <span className="font-semibold text-[#38556e]">
                            {t(recommendation.nutrient)}
                          </span>
                          <ul className="mt-1 list-disc space-y-1 pl-5">
                            {recommendation.options.map((option) => (
                              <li key={option}>{t(option)}</li>
                            ))}
                          </ul>
                          <p className="mt-1">{t(recommendation.guidance)}</p>
                        </li>
                      )
                    )}
                  </ul>
                  <p className="mt-3 text-xs leading-5 text-[#718397]">
                    {t("Dosage depends on crop, soil-test method and local agricultural guidance. Confirm exact fertilizer rates with a local soil laboratory or agricultural extension officer.")}
                  </p>
                </div>
              </div>
            )}
          </div>

          <div className="mt-6 rounded-2xl border border-[#dce8f0] bg-[#f7fbfd] p-4 sm:p-5">
            <h3 className="font-semibold text-[#193c59]">
              {t("Gradient-Boosted ML Deficiency Classifier")}
            </h3>
            <p className="mt-1 text-sm leading-6 text-[#718397]">
              {!tabularClassifierAvailable
                ? t(
                    mlServiceStatus === "connected"
                      ? tabularModelAvailabilityReason ||
                          "No trained supervised deficiency model with verified laboratory labels is available. Running prediction will return preliminary rule-based NPK screening with explicit provenance."
                      : "ML service is offline. Rule-based NPK screening remains available; ML deficiency service requires starting the FastAPI service."
                  )
                : !tabularFeaturesSupported
                ? t("The trained deficiency model requires inputs that are not available in this form.")
                : t("Classify the entered laboratory values with the trained gradient-boosted deficiency model.")}
            </p>
            <button
              type="button"
              onClick={handleClassifyNutrientDeficiency}
              disabled={
                tabularClassifying ||
                uploading ||
                mlServiceStatus !== "connected"
              }
              className="mt-3 rounded-xl bg-gradient-to-r from-[#075fd9] to-[#087d3b] px-5 py-3 font-semibold text-white shadow-sm transition hover:brightness-110 disabled:cursor-not-allowed disabled:from-gray-400 disabled:to-gray-500"
            >
              {tabularClassifying
                ? t("Classifying nutrient status...")
                : t("Predict nutrient deficiency")}
            </button>
            {tabularClassificationError && (
              <p role="alert" className="mt-3 text-sm text-red-600">
                {t(tabularClassificationError)}
              </p>
            )}
            {tabularClassification && (
              <div
                role="status"
                className={`mt-4 rounded-xl border bg-white p-4 ${
                  tabularClassification.prediction_type === "machine_learning"
                    ? "border-[#ccebd8]"
                    : "border-amber-200"
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="text-sm font-medium text-[#718397]">
                    {t("Predicted deficiency category")}
                  </p>
                  <span
                    className={`rounded-full px-3 py-1 text-xs font-semibold ${
                      tabularClassification.prediction_type === "machine_learning"
                        ? "bg-[#e8f9e9] text-[#087d3b]"
                        : "bg-amber-100 text-amber-800"
                    }`}
                  >
                    {tabularClassification.prediction_type === "machine_learning"
                      ? tabularClassification.label_provenance === "agronomic_threshold_derived"
                        ? t("Trained GBDT Model (ICAR Threshold Labels)")
                        : t("Trained ML Model")
                      : t("Rule-Based Screening (ML Unavailable)")}
                  </span>
                </div>
                <p
                  className={`mt-1 text-2xl font-bold ${
                    tabularClassification.prediction_type === "machine_learning"
                      ? "text-[#087d3b]"
                      : "text-[#193c59]"
                  }`}
                >
                  {t(
                    (
                      tabularClassification.predicted_category ||
                      tabularClassification.prediction ||
                      ""
                    ).replaceAll("_", " ")
                  )}
                </p>
                {!tabularClassification.ml_available &&
                  tabularClassification.ml_unavailable_reason && (
                    <p className="mt-2 rounded-lg border border-amber-200 bg-amber-50 p-2.5 text-xs leading-5 text-amber-900">
                      <strong>{t("Supervised ML unavailable")}:</strong>{" "}
                      {t(tabularClassification.ml_unavailable_reason)}
                    </p>
                  )}
                <p className="mt-2 text-sm text-[#718397]">
                  {t("Confidence")}:{" "}
                  {typeof tabularClassification.confidence === "number"
                    ? `${(tabularClassification.confidence * 100).toFixed(1)}% (${
                        tabularClassification.probabilities_calibrated
                          ? t("Calibrated")
                          : t("Uncalibrated")
                      })`
                    : t("N/A (rule-based cutoff screen)")}
                </p>
                {tabularClassification.nutrient_predictions && (
                  <div className="mt-3 grid gap-2 sm:grid-cols-3">
                    {Object.entries(tabularClassification.nutrient_predictions).map(
                      ([key, item]) => (
                        <div
                          key={key}
                          className="rounded-lg border border-[#e5edf3] bg-[#fbfdff] px-3 py-2"
                        >
                          <p className="text-xs text-[#718397]">{t(item.label || key)}</p>
                          <p className="text-sm font-bold text-[#193c59]">
                            {item.value} {item.unit} ·{" "}
                            <span
                              className={
                                item.status === "Low" ? "text-red-700" : "text-[#087d3b]"
                              }
                            >
                              {t(item.status)}
                            </span>
                          </p>
                        </div>
                      )
                    )}
                  </div>
                )}
                <p className="mt-3 text-xs text-[#718397]">
                  {t("Model")}: {tabularClassification.model_name || tabularClassification.modelName || t("Unknown")}
                  {(tabularClassification.model_version || tabularClassification.modelVersion)
                    ? ` · ${t("Model version")}: ${tabularClassification.model_version || tabularClassification.modelVersion}`
                    : ""}
                </p>
                {(tabularClassification.training_scope || tabularClassification.trainingScope) && (
                  <p className="mt-1 text-xs text-[#718397]">
                    {t("Scope")}: {tabularClassification.training_scope || tabularClassification.trainingScope}
                    {tabularClassification.evaluation_status
                      ? ` · ${t("Evaluation status")}: ${tabularClassification.evaluation_status}`
                      : ""}
                  </p>
                )}
                {Array.isArray(tabularClassification.limitations) &&
                  tabularClassification.limitations.length > 0 && (
                    <ul className="mt-2 list-disc space-y-1 pl-4 text-xs text-[#718397]">
                      {tabularClassification.limitations.map((lim) => (
                        <li key={lim}>{t(lim)}</li>
                      ))}
                    </ul>
                  )}
              </div>
            )}
            <ShapExplanationPanel
              shapData={shapData || tabularClassification?.shap_explanation}
              shapLoading={shapLoading}
              shapError={shapError}
              available={tabularClassifierAvailable && tabularFeaturesSupported}
              unavailableReason={
                tabularClassification?.shap_explanation?.reason ||
                tabularModelAvailabilityReason
              }
              globalImportance={globalShapImportance}
              onExplainShap={handleExplainShap}
              t={t}
            />
            {deficiencyModelState && deficiencyModelState !== "checking" && (
              <p className="mt-2 text-xs text-[#718397]">
                {t("Model status")}: <code className="font-mono">{deficiencyModelState}</code>
              </p>
            )}
          </div>

        </section>

        <HybridPredictionPanel
          hybridResult={hybridResult}
          hybridLoading={hybridLoading}
          hybridError={hybridError}
          onRunHybrid={handleRunHybridAnalysis}
          canRun={Boolean(image || Object.values(values).some((v) => v !== ""))}
          t={t}
        />

        <SoilHealthDashboardPanel
          healthData={healthData}
          healthLoading={healthLoading}
          healthError={healthError}
          onAssessHealth={handleAssessSoilHealth}
          t={t}
        />

        {/* SUBMIT */}

        <div className="flex flex-col gap-3 sm:items-end">

          <button
            type="submit"
            disabled={saving || uploading || processing}
            className="rounded-xl bg-gradient-to-r from-[#075fd9] to-[#087d3b] px-7 py-3.5 font-semibold text-white shadow-[0_12px_24px_-14px_rgba(0,123,128,0.75)] transition hover:-translate-y-0.5 hover:brightness-110 disabled:cursor-not-allowed disabled:from-gray-400 disabled:to-gray-500 disabled:shadow-none"
          >
            {saving ? t("Processing and saving...") : t("Save Soil Analysis")}
          </button>
          {saveError && (
            <p role="alert" className="text-sm font-medium text-red-600 sm:text-right">
              {t(saveError)}
            </p>
          )}

        </div>

      </form>

    </div>
  );
}
