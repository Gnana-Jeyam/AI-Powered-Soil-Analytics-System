import { getCurrentUser } from "@/lib/session";
import { parseSoilParameters, SoilInputError } from "@/lib/soilValidation.mjs";
import { privateJson } from "@/lib/privateResponse.mjs";
import { getAdvisory } from "@/lib/recommendations";

export async function POST(request) {
  const user = await getCurrentUser(request);
  if (!user) return privateJson({ error: "Sign in required." }, { status: 401 });
  if (!request.headers.get("content-type")?.toLowerCase().startsWith("application/json")) {
    return privateJson({ error: "Submit soil parameters as JSON." }, { status: 415 });
  }

  let body;
  try {
    body = await request.json();
  } catch {
    return privateJson({ error: "Soil parameters must be valid JSON." }, { status: 400 });
  }
  try {
    const parameters = parseSoilParameters(body?.parameters);
    return privateJson(getAdvisory(parameters));
  } catch (error) {
    if (error instanceof SoilInputError) {
      return privateJson({ error: error.message }, { status: 400 });
    }
    throw error;
  }
}
