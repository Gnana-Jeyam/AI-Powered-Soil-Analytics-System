import { getCurrentUser } from "@/lib/session";
import { privateJson } from "@/lib/privateResponse.mjs";
import { parseSoilParameters, SoilInputError } from "@/lib/soilValidation.mjs";
import { assessSoilHealth } from "@/lib/soilHealth.mjs";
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
    return privateJson({ error: "Submit soil parameters as JSON." }, { status: 415 });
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
    const mlRes = await fetchMlJson("/predict/soil-health", {
      method: "POST",
      body: { features: parameters, include_ml_deficiency: true },
      timeoutMs: 8000,
    });
    if (mlRes.configured && mlRes.ok && mlRes.data) {
      return privateJson({ source: "ml-service", ...mlRes.data });
    }
  } catch (error) {
    console.warn("ML soil-health endpoint unreachable; using application rule fallback:", error.message);
  }

  return privateJson({
    source: "application-fallback",
    ...assessSoilHealth(parameters),
  });
}
