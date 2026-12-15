import { getCurrentUser } from "@/lib/session";
import { privateJson } from "@/lib/privateResponse.mjs";
import {
  inspectSoilImage,
  preprocessSoilImage,
  soilModelImageMaxDimension,
  SoilImageError,
} from "@/lib/opencvProcessing.mjs";
import { parseSoilParameters, SoilInputError } from "@/lib/soilValidation.mjs";
import { fetchMlJson } from "@/lib/mlProxy.mjs";

export const maxDuration = 30;
const maxUploadBytes = 5 * 1024 * 1024;

export async function POST(request) {
  const user = await getCurrentUser(request);
  if (!user) {
    return privateJson({ error: "Sign in required." }, { status: 401 });
  }

  if (
    !request.headers
      .get("content-type")
      ?.toLowerCase()
      .startsWith("multipart/form-data;")
  ) {
    return privateJson(
      { error: "Submit hybrid inputs as multipart form data." },
      { status: 415 }
    );
  }

  let formData;
  try {
    formData = await request.formData();
  } catch {
    return privateJson({ error: "The hybrid form data is invalid." }, { status: 400 });
  }

  const file = formData.get("image");
  const rawParams = formData.get("parameters");

  let imageBase64 = null;
  let backgroundRemoved = null;
  if (file && typeof file.arrayBuffer === "function" && file.size > 0) {
    if (file.size > maxUploadBytes) {
      return privateJson({ error: "Image size must be 5 MB or less." }, { status: 413 });
    }
    try {
      const input = Buffer.from(await file.arrayBuffer());
      await inspectSoilImage(input);
      const processed = await preprocessSoilImage(input, {
        maxDimension: soilModelImageMaxDimension,
      });
      imageBase64 = processed.image.toString("base64");
      backgroundRemoved = processed.backgroundRemoved;
    } catch (error) {
      if (error instanceof SoilImageError) {
        return privateJson({ error: error.message }, { status: 400 });
      }
      console.error("Hybrid image preprocessing error:", error);
      return privateJson({ error: "Unable to preprocess the uploaded image." }, { status: 500 });
    }
  }

  let features = null;
  if (rawParams !== null && rawParams !== "") {
    try {
      features = parseSoilParameters(rawParams);
    } catch (error) {
      if (error instanceof SoilInputError) {
        return privateJson({ error: error.message }, { status: 400 });
      }
      throw error;
    }
  }

  if (!imageBase64 && !features) {
    return privateJson(
      { error: "Provide at least a soil image or soil laboratory measurements." },
      { status: 400 }
    );
  }

  try {
    const mlRes = await fetchMlJson("/predict/hybrid", {
      method: "POST",
      body: {
        ...(features ? { features } : {}),
        ...(imageBase64 ? { image_base64: imageBase64 } : {}),
      },
      timeoutMs: 25_000,
    });
    if (!mlRes.configured) {
      return privateJson({ error: "The ML service is not configured." }, { status: 503 });
    }
    if (!mlRes.ok) {
      const detail = mlRes.data?.detail;
      const message =
        typeof detail === "string" ? detail : detail?.message || "Hybrid prediction failed.";
      return privateJson({ error: message }, { status: mlRes.status });
    }
    return privateJson({
      ...mlRes.data,
      preprocessing: backgroundRemoved !== null ? { backgroundRemoved } : null,
    });
  } catch (error) {
    console.error("Hybrid prediction error:", error);
    return privateJson(
      { error: "Unable to run hybrid prediction. Check the ML service and try again." },
      { status: 503 }
    );
  }
}
