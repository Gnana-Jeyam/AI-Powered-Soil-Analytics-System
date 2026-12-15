import sharp from "sharp";
import { getCurrentUser } from "@/lib/session";
import { privateJson } from "@/lib/privateResponse.mjs";
import { inspectSoilImage, SoilImageError } from "@/lib/opencvProcessing.mjs";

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
      { error: "Submit the plant or leaf image as multipart form data." },
      { status: 415 }
    );
  }

  let formData;
  try {
    formData = await request.formData();
  } catch {
    return privateJson({ error: "The image form data is invalid." }, { status: 400 });
  }

  const image = formData.get("image");
  if (!image || typeof image.arrayBuffer !== "function") {
    return privateJson({ error: "A plant or leaf image is required." }, { status: 400 });
  }
  if (image.size === 0 || image.size > maxUploadBytes) {
    return privateJson(
      { error: "Image size must be between 1 byte and 5 MB." },
      { status: 400 }
    );
  }

  const configuredUrl = process.env.ML_SERVICE_URL?.trim();
  if (!configuredUrl) {
    return privateJson(
      { error: "The visible symptom classification service is not configured." },
      { status: 503 }
    );
  }

  try {
    const input = Buffer.from(await image.arrayBuffer());
    await inspectSoilImage(input);
    const normalizedJpeg = await sharp(input)
      .rotate()
      .resize(512, 512, { fit: "inside", withoutEnlargement: true })
      .jpeg({ quality: 90 })
      .toBuffer();

    const serviceUrl = new URL(configuredUrl);
    serviceUrl.pathname = `${serviceUrl.pathname.replace(/\/+$/, "")}/predict/visible-deficiency`;
    const form = new FormData();
    form.set("image", new Blob([normalizedJpeg], { type: "image/jpeg" }), "leaf-sample.jpg");

    const response = await fetch(serviceUrl, {
      method: "POST",
      body: form,
      cache: "no-store",
      signal: AbortSignal.timeout(25_000),
    });
    const result = await response.json();
    if (!response.ok) {
      const detail = result.detail;
      const message =
        typeof detail === "string"
          ? detail
          : detail?.message || "Visible symptom classification failed.";
      return privateJson({ error: message }, { status: response.status });
    }
    return privateJson(result);
  } catch (error) {
    if (error instanceof SoilImageError) {
      return privateJson({ error: error.message }, { status: 400 });
    }
    console.error("Unable to classify visible deficiency symptom:", error);
    return privateJson(
      { error: "Unable to classify visible plant symptoms. Check the ML service and try again." },
      { status: 503 }
    );
  }
}
