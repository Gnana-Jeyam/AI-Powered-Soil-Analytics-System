import { getCurrentUser } from "@/lib/session";
import { privateJson } from "@/lib/privateResponse.mjs";
import { parseSoilParameters, SoilInputError } from "@/lib/soilValidation.mjs";
import { getDeficiencyModelStatus } from "@/lib/deficiencyModel.mjs";
import { fetchMlJson } from "@/lib/mlProxy.mjs";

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
    return privateJson({ error: "Submit laboratory values as JSON." }, { status: 415 });
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return privateJson({ error: "The laboratory values are invalid." }, { status: 400 });
  }

  let parameters;
  try {
    parameters = parseSoilParameters(body?.parameters);
  } catch (error) {
    if (error instanceof SoilInputError) {
      return privateJson({ error: error.message }, { status: 400 });
    }
    throw error;
  }

  try {
    const caps = await fetchMlJson("/v1/capabilities", { timeoutMs: 4000 });
    if (!caps.configured) {
      return privateJson(
        { error: "The ML service is not configured." },
        { status: 503 }
      );
    }
    if (!caps.ok) {
      return privateJson(
        { error: "ML service capabilities could not be loaded." },
        { status: 503 }
      );
    }
    const modelStatus = getDeficiencyModelStatus(caps.data);
    if (!modelStatus.available) {
      return privateJson({ error: modelStatus.reason }, { status: 503 });
    }
    if (!modelStatus.supported) {
      return privateJson({ error: modelStatus.reason }, { status: 409 });
    }

    const features = Object.fromEntries(
      modelStatus.featureNames
        .filter((name) => parameters[name] !== undefined && parameters[name] !== null)
        .map((name) => [name, parameters[name]])
    );
    const shapRes = await fetchMlJson("/explain/shap", {
      method: "POST",
      body: { features },
      timeoutMs: 25_000,
    });
    if (!shapRes.ok) {
      const detail = shapRes.data?.detail;
      const message =
        typeof detail === "string"
          ? detail
          : detail?.message || "SHAP explanation failed.";
      return privateJson({ error: message }, { status: shapRes.status });
    }
    return privateJson(shapRes.data);
  } catch (error) {
    console.error("Unable to generate SHAP explanation:", error);
    return privateJson(
      { error: "Could not generate SHAP explanation. Check the ML service and try again." },
      { status: 503 }
    );
  }
}
