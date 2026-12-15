import sharp from "sharp";
import { NextResponse } from "next/server";
import { getCurrentUser } from "@/lib/session";
import {
  inspectSoilImage,
  preprocessSoilImage,
  soilModelImageMaxDimension,
  SoilImageError,
} from "@/lib/opencvProcessing.mjs";

export const maxDuration = 30;

const maxUploadBytes = 5 * 1024 * 1024;
const maxRequestBytes = maxUploadBytes + 64 * 1024;
const privateHeaders = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
};

function errorResponse(message, status) {
  return NextResponse.json(
    { error: message },
    { status, headers: privateHeaders }
  );
}

export async function POST(request) {
  const user = await getCurrentUser(request);
  if (!user) return errorResponse("Sign in required.", 401);

  const contentLength = Number(request.headers.get("content-length") || 0);
  if (contentLength > maxRequestBytes) {
    return errorResponse("Image size must be 5 MB or less.", 413);
  }
  if (
    !request.headers
      .get("content-type")
      ?.toLowerCase()
      .startsWith("multipart/form-data;")
  ) {
    return errorResponse("Submit the image as multipart form data.", 415);
  }

  let formData;
  try {
    formData = await request.formData();
  } catch {
    return errorResponse("The image form data is invalid.", 400);
  }

  const image = formData.get("image");
  if (!image || typeof image.arrayBuffer !== "function") {
    return errorResponse("A soil image is required.", 400);
  }
  if (image.size === 0 || image.size > maxUploadBytes) {
    return errorResponse("Image size must be between 1 byte and 5 MB.", 400);
  }

  const configuredUrl = process.env.ML_SERVICE_URL?.trim();
  if (!configuredUrl) {
    return errorResponse(
      "The image explanation service is not configured.",
      503
    );
  }

  let serviceUrl;
  try {
    serviceUrl = new URL(configuredUrl);
  } catch {
    console.error("ML_SERVICE_URL is not a valid URL.");
    return errorResponse("The image explanation service is unavailable.", 503);
  }
  if (!["http:", "https:"].includes(serviceUrl.protocol)) {
    console.error("ML_SERVICE_URL must use HTTP or HTTPS.");
    return errorResponse("The image explanation service is unavailable.", 503);
  }

  try {
    const reqUrl = new URL(request.url);
    const rawTask = formData.get("task") || reqUrl.searchParams.get("task") || "soil_type";
    const task = rawTask === "visible_deficiency" ? "visible_deficiency" : "soil_type";

    const input = Buffer.from(await image.arrayBuffer());
    await inspectSoilImage(input);
    let processedImage;
    if (task === "visible_deficiency") {
      processedImage = await sharp(input)
        .rotate()
        .resize(512, 512, { fit: "inside", withoutEnlargement: true })
        .jpeg({ quality: 90 })
        .toBuffer();
    } else {
      const processed = await preprocessSoilImage(input, {
        maxDimension: soilModelImageMaxDimension,
      });
      processedImage = processed.image;
    }

    serviceUrl.pathname = `${serviceUrl.pathname.replace(/\/+$/, "")}/explain/gradcam`;
    serviceUrl.searchParams.set("task", task);
    const explanationForm = new FormData();
    explanationForm.set(
      "image",
      new Blob([processedImage], { type: "image/jpeg" }),
      "soil-sample.jpg"
    );
    const response = await fetch(serviceUrl, {
      method: "POST",
      body: explanationForm,
      cache: "no-store",
      signal: AbortSignal.timeout(25000),
    });
    const result = await response.json();

    if (!response.ok) {
      const detail = result.detail;
      const message =
        typeof detail === "string"
          ? detail
          : detail?.message || "Image explanation failed.";
      return errorResponse(message, response.status);
    }

    const base64Regex =
      /^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/;
    const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);
    if (
      typeof result?.prediction !== "string" ||
      typeof result?.target !== "string" ||
      typeof result?.gradcamPngBase64 !== "string" ||
      result.gradcamPngBase64.length === 0 ||
      result.gradcamPngBase64.length > 8_000_000 ||
      !base64Regex.test(result.gradcamPngBase64)
    ) {
      throw new Error("ML service returned an invalid image explanation.");
    }

    for (const key of [
      "gradcamPngBase64",
      "originalPngBase64",
      "heatmapPngBase64",
      "overlayPngBase64",
    ]) {
      if (result[key] !== undefined) {
        if (
          typeof result[key] !== "string" ||
          result[key].length === 0 ||
          result[key].length > 8_000_000 ||
          !base64Regex.test(result[key]) ||
          !Buffer.from(result[key], "base64").subarray(0, 8).equals(pngSignature)
        ) {
          throw new Error(`ML service returned an invalid PNG for ${key}.`);
        }
      }
    }

    return NextResponse.json(result, { headers: privateHeaders });
  } catch (error) {
    if (error instanceof SoilImageError) {
      return errorResponse(error.message, 400);
    }
    console.error("Unable to explain soil image:", error);
    return errorResponse(
      "Could not generate an image explanation. Check the ML service and try again.",
      503
    );
  }
}
