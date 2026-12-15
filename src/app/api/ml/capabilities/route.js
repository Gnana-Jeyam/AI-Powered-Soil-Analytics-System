import { getCurrentUser } from "@/lib/session";
import { privateJson } from "@/lib/privateResponse.mjs";

const unavailableCapabilities = {
  imageClassification: { available: false, target: null, classes: [] },
  soilTextureClassification: {
    available: false,
    reason: "No verified agricultural soil-texture image dataset or trained model is configured.",
  },
  visibleDeficiencyClassification: {
    available: false,
    reason: "No verified plant-symptom image dataset or trained model is configured.",
  },
  tabularClassification: { available: false, target: null, classes: [] },
  laboratoryDeficiencyClassification: {
    available: false,
    target: null,
    classes: [],
    featureNames: [],
    reason: "A trained deficiency model with verified laboratory labels is not available.",
  },
  ruleBasedNpkScreening: {
    available: true,
    method: "preliminary-rule-screen-v1",
    implementation: "rule-based",
    providedBy: "application",
  },
  soilHealthAssessment: {
    available: true,
    version: "soil-health-rules-v2",
    degradationRiskMethod: "provisional-rule-based-v1",
    implementation: "rule-based",
  },
  hybridPrediction: { available: false, reason: "ML service is not configured." },
  imageExplanation: { available: false },
  tabularExplanation: { available: false },
};

function unavailableResponse(status, reason) {
  return privateJson(
    {
      status,
      reason,
      capabilities: unavailableCapabilities,
    },
    { status: status === "unavailable" ? 503 : 200 }
  );
}

export async function GET(request) {
  const user = await getCurrentUser(request);
  if (!user) {
    return privateJson({ error: "Sign in required." }, { status: 401 });
  }

  const configuredUrl = process.env.ML_SERVICE_URL?.trim();
  if (!configuredUrl) {
    return unavailableResponse("not_configured", "service_not_configured");
  }

  let serviceUrl;
  try {
    serviceUrl = new URL(configuredUrl);
  } catch {
    console.error("ML_SERVICE_URL is not a valid URL.");
    return unavailableResponse("unavailable", "service_configuration_invalid");
  }

  if (!["http:", "https:"].includes(serviceUrl.protocol)) {
    console.error("ML_SERVICE_URL must use HTTP or HTTPS.");
    return unavailableResponse("unavailable", "service_configuration_invalid");
  }

  try {
    serviceUrl.pathname = `${serviceUrl.pathname.replace(/\/+$/, "")}/v1/capabilities`;
    const response = await fetch(serviceUrl, {
      headers: { Accept: "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(2500),
    });

    if (!response.ok) {
      throw new Error(`ML service returned HTTP ${response.status}.`);
    }

    const capabilities = await response.json();
    if (
      !capabilities ||
      typeof capabilities.imageClassification?.available !== "boolean" ||
      typeof capabilities.tabularClassification?.available !== "boolean" ||
      typeof capabilities.laboratoryDeficiencyClassification?.available !==
        "boolean" ||
      typeof capabilities.ruleBasedNpkScreening?.available !== "boolean" ||
      typeof capabilities.hybridPrediction?.available !== "boolean"
    ) {
      throw new Error("ML service returned an invalid capabilities response.");
    }

    return privateJson({ status: "connected", capabilities });
  } catch (error) {
    console.error("Unable to read ML service capabilities:", error);
    return unavailableResponse("unavailable", "service_unreachable");
  }
}
