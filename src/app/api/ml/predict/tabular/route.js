import { getCurrentUser } from "@/lib/session";
import { privateJson } from "@/lib/privateResponse.mjs";
import {
  parseSoilParameters,
  SoilInputError,
} from "@/lib/soilValidation.mjs";
import {
  DEFICIENCY_TARGET,
  getDeficiencyModelStatus,
} from "@/lib/deficiencyModel.mjs";

function unavailable(message, status = 503) {
  return privateJson({ error: message }, { status });
}

function getServiceUrl(pathname) {
  const configuredUrl = process.env.ML_SERVICE_URL?.trim();
  if (!configuredUrl) return null;

  const serviceUrl = new URL(configuredUrl);
  if (!["http:", "https:"].includes(serviceUrl.protocol)) {
    throw new Error("ML_SERVICE_URL must use HTTP or HTTPS.");
  }

  serviceUrl.pathname = `${serviceUrl.pathname.replace(/\/+$/, "")}${pathname}`;
  return serviceUrl;
}

function isValidPrediction(result) {
  const confidenceScore = result?.confidenceScore;
  const predictedScore = result?.scores?.[result?.prediction];

  return (
    result?.target === DEFICIENCY_TARGET &&
    typeof result?.prediction === "string" &&
    result.scores &&
    typeof result.scores === "object" &&
    !Array.isArray(result.scores) &&
    Object.hasOwn(result.scores, result.prediction) &&
    typeof confidenceScore === "number" &&
    Number.isFinite(confidenceScore) &&
    typeof predictedScore === "number" &&
    Math.abs(confidenceScore - predictedScore) <= 1e-6 &&
    typeof result.scoresCalibrated === "boolean" &&
    Object.values(result.scores).every(
      (score) =>
        typeof score === "number" &&
        Number.isFinite(score) &&
        score >= 0 &&
        score <= 1
    )
  );
}

export async function POST(request) {
  const user = await getCurrentUser(request);
  if (!user) {
    return privateJson({ error: "Sign in required." }, { status: 401 });
  }

  if (
    !request.headers
      .get("content-type")
      ?.toLowerCase()
      .startsWith("application/json")
  ) {
    return unavailable("Submit laboratory values as JSON.", 415);
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return unavailable("The laboratory values are invalid.", 400);
  }

  let parameters;
  try {
    parameters = parseSoilParameters(body?.parameters);
  } catch (error) {
    if (error instanceof SoilInputError) {
      return unavailable(error.message, 400);
    }
    throw error;
  }

  let capabilitiesUrl;
  try {
    capabilitiesUrl = getServiceUrl("/v1/capabilities");
  } catch (error) {
    console.error("ML_SERVICE_URL is invalid:", error);
    return unavailable("The nutrient classification service is unavailable.");
  }
  if (!capabilitiesUrl) {
    return unavailable("The nutrient classification service is not configured.");
  }

  try {
    const capabilitiesResponse = await fetch(capabilitiesUrl, {
      headers: { Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(5000),
    });
    if (!capabilitiesResponse.ok) {
      throw new Error(
        `ML service returned HTTP ${capabilitiesResponse.status} for capabilities.`
      );
    }

    const capabilities = await capabilitiesResponse.json();
    const modelStatus = getDeficiencyModelStatus(capabilities);
    if (!modelStatus.available) {
      return unavailable(modelStatus.reason);
    }
    if (!modelStatus.supported) {
      return unavailable(modelStatus.reason, 409);
    }

    const features = Object.fromEntries(
      modelStatus.featureNames.map((name) => [name, parameters[name]])
    );
    const predictionUrl = getServiceUrl("/v1/predict/tabular");
    const predictionResponse = await fetch(predictionUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({ features }),
      cache: "no-store",
      signal: AbortSignal.timeout(25000),
    });
    const result = await predictionResponse.json();

    if (!predictionResponse.ok) {
      const detail = result.detail;
      const message =
        typeof detail === "string"
          ? detail
          : detail?.message || "Nutrient deficiency classification failed.";
      return unavailable(message, predictionResponse.status);
    }
    if (!isValidPrediction(result)) {
      throw new Error("ML service returned an invalid tabular prediction.");
    }

    return privateJson(result);
  } catch (error) {
    console.error("Unable to classify laboratory soil values:", error);
    return unavailable(
      "Unable to classify nutrient deficiency. Check the ML service and try again."
    );
  }
}
