import { getCurrentUser } from "@/lib/session";
import { privateJson } from "@/lib/privateResponse.mjs";
import { parseSoilParameters, SoilInputError } from "@/lib/soilValidation.mjs";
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
    parameters = parseSoilParameters(body?.parameters ?? body);
  } catch (error) {
    if (error instanceof SoilInputError) {
      return privateJson({ error: error.message }, { status: 400 });
    }
    throw error;
  }

  try {
    const mlRes = await fetchMlJson("/predict-deficiency", {
      method: "POST",
      body: parameters,
      timeoutMs: 25_000,
    });

    if (!mlRes.configured) {
      return privateJson(
        { error: "The nutrient deficiency ML service is not configured." },
        { status: 503 }
      );
    }

    if (!mlRes.ok) {
      const detail = mlRes.data?.detail;
      const message =
        typeof detail === "string"
          ? detail
          : detail?.message || "Nutrient deficiency prediction failed.";
      return privateJson({ error: message }, { status: mlRes.status || 503 });
    }

    return privateJson(mlRes.data);
  } catch (error) {
    console.error("Unable to reach ML deficiency prediction service:", error);
    return privateJson(
      {
        error:
          "Unable to reach the nutrient deficiency prediction service. Start the FastAPI ML service or use preliminary rule-based screening.",
      },
      { status: 503 }
    );
  }
}
