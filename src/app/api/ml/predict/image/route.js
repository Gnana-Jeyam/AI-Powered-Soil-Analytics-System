import { getCurrentUser } from "@/lib/session";
import { privateJson } from "@/lib/privateResponse.mjs";
import {
  inspectSoilImage,
  preprocessSoilImage,
  soilModelImageMaxDimension,
  SoilImageError,
} from "@/lib/opencvProcessing.mjs";

export const maxDuration = 30;

const maxUploadBytes = 5 * 1024 * 1024;
const maxRequestBytes = maxUploadBytes + 64 * 1024;

function unavailable(message, status = 503) {
  return privateJson({ error: message }, { status });
}

export async function POST(request) {
  const user = await getCurrentUser(request);
  if (!user) {
    return privateJson({ error: "Sign in required." }, { status: 401 });
  }

  const contentLength = Number(request.headers.get("content-length") || 0);
  if (contentLength > maxRequestBytes) {
    return privateJson(
      { error: "Image size must be 5 MB or less." },
      { status: 413 }
    );
  }

  if (
    !request.headers
      .get("content-type")
      ?.toLowerCase()
      .startsWith("multipart/form-data;")
  ) {
    return privateJson(
      { error: "Submit the image as multipart form data." },
      { status: 415 }
    );
  }

  let formData;
  try {
    formData = await request.formData();
  } catch {
    return privateJson(
      { error: "The image form data is invalid." },
      { status: 400 }
    );
  }

  const image = formData.get("image");
  if (!image || typeof image.arrayBuffer !== "function") {
    return privateJson(
      { error: "A soil image is required." },
      { status: 400 }
    );
  }
  if (image.size === 0 || image.size > maxUploadBytes) {
    return privateJson(
      { error: "Image size must be between 1 byte and 5 MB." },
      { status: 400 }
    );
  }

  const configuredUrl = process.env.ML_SERVICE_URL?.trim();
  if (!configuredUrl) {
    return unavailable("The image classification service is not configured.");
  }

  let serviceUrl;
  try {
    serviceUrl = new URL(configuredUrl);
  } catch {
    console.error("ML_SERVICE_URL is not a valid URL.");
    return unavailable("The image classification service is unavailable.");
  }
  if (!["http:", "https:"].includes(serviceUrl.protocol)) {
    console.error("ML_SERVICE_URL must use HTTP or HTTPS.");
    return unavailable("The image classification service is unavailable.");
  }

  let processedImage;
  let backgroundRemoved;
  let preprocessingMeta;
  try {
    const input = Buffer.from(await image.arrayBuffer());
    await inspectSoilImage(input);
    const processed = await preprocessSoilImage(input, {
      maxDimension: soilModelImageMaxDimension,
    });
    processedImage = processed.image;
    backgroundRemoved = processed.backgroundRemoved;
    preprocessingMeta = {
      backgroundRemoved: processed.backgroundRemoved,
      segmentationConfidence: processed.segmentationConfidence,
      segmentationMethod: processed.segmentationMethod,
      lowConfidenceFallback: processed.lowConfidenceFallback,
      quality: processed.quality,
    };
  } catch (error) {
    if (error instanceof SoilImageError) {
      return privateJson({ error: error.message }, { status: 400 });
    }

    console.error("Unable to preprocess image for classification:", error);
    return unavailable(
      "Unable to preprocess the image for classification.",
      500
    );
  }

  try {
    serviceUrl.pathname = `${serviceUrl.pathname.replace(/\/+$/, "")}/predict/soil-image`;
    const predictionForm = new FormData();
    predictionForm.set(
      "image",
      new Blob([processedImage], { type: "image/jpeg" }),
      "soil-sample.jpg"
    );
    const response = await fetch(serviceUrl, {
      method: "POST",
      body: predictionForm,
      cache: "no-store",
      signal: AbortSignal.timeout(25000),
    });
    const result = await response.json();

    if (!response.ok) {
      const detail = result.detail;
      const message =
        typeof detail === "string"
          ? detail
          : detail?.message || "Soil image classification failed.";
      return privateJson(
        { error: message, code: detail?.code },
        { status: response.status }
      );
    }

    const scores = result?.scores;
    const scoreValues =
      scores && typeof scores === "object" && !Array.isArray(scores)
        ? Object.values(scores)
        : [];
    const confidenceScore = scores?.[result?.prediction];
    if (
      typeof result?.prediction !== "string" ||
      !scores ||
      typeof scores !== "object" ||
      Array.isArray(scores) ||
      !Object.hasOwn(scores, result.prediction) ||
      !scoreValues.every(
        (score) =>
          typeof score === "number" &&
          Number.isFinite(score) &&
          score >= 0 &&
          score <= 1
      ) ||
      Math.abs(scoreValues.reduce((total, score) => total + score, 0) - 1) >
        0.001 ||
      typeof result.modelName !== "string" ||
      typeof result.modelVersion !== "string" ||
      typeof result.confidenceScore !== "number" ||
      !Number.isFinite(result.confidenceScore) ||
      result.confidenceScore < 0 ||
      result.confidenceScore > 1 ||
      Math.abs(result.confidenceScore - confidenceScore) > 1e-6 ||
      typeof result.scoresCalibrated !== "boolean"
    ) {
      throw new Error("ML service returned an invalid image prediction.");
    }

    return privateJson(
      { ...result, preprocessing: preprocessingMeta || { backgroundRemoved } },
      {
        headers: { "Cache-Control": "no-store" },
      }
    );
  } catch (error) {
    console.error("Unable to classify soil image:", error);
    return unavailable("Unable to classify the image. Check the ML service and try again.");
  }
}
