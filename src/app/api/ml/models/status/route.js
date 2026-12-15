import { getCurrentUser } from "@/lib/session";
import { privateJson } from "@/lib/privateResponse.mjs";
import { fetchMlJson } from "@/lib/mlProxy.mjs";

export async function GET(request) {
  const user = await getCurrentUser(request);
  if (!user) {
    return privateJson({ error: "Sign in required." }, { status: 401 });
  }

  try {
    const result = await fetchMlJson("/model-status", { timeoutMs: 3000 });
    if (!result.configured) {
      return privateJson(
        { status: "not_configured", models: null },
        { status: 200 }
      );
    }
    if (!result.ok) {
      return privateJson(
        { status: "unavailable", error: "ML service returned an error." },
        { status: 503 }
      );
    }
    let metrics = null;
    try {
      const metricsRes = await fetchMlJson("/model-metrics", { timeoutMs: 3000 });
      if (metricsRes.ok) metrics = metricsRes.data;
    } catch {
      metrics = null;
    }
    return privateJson({ status: "connected", ...result.data, metrics });
  } catch (error) {
    console.error("Unable to fetch ML model status:", error);
    return privateJson(
      { status: "unavailable", error: "ML service is unreachable." },
      { status: 503 }
    );
  }
}
