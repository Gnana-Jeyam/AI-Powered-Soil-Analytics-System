import crypto from "node:crypto";
import { getCurrentUser } from "@/lib/session";
import { privateJson } from "@/lib/privateResponse.mjs";
import {
  inspectSoilImage,
  preprocessSoilImage,
  SoilImageError,
} from "@/lib/opencvProcessing.mjs";

export const maxDuration = 30;

const maxUploadBytes = 5 * 1024 * 1024;
const maxRequestBytes = maxUploadBytes + 64 * 1024;

export async function POST(request) {
  try {
    const user = await getCurrentUser(request);

    if (!user) {
      return privateJson({ error: "Sign in required." }, { status: 401 });
    }

    const contentLength = Number(request.headers.get("content-length") || 0);

    if (contentLength > maxRequestBytes) {
      return privateJson(
        { error: "Image size must be 5 MB or less." },
        { status: 413 }
      );
    }

    if (
      !request.headers
        .get("content-type")
        ?.toLowerCase()
        .startsWith("multipart/form-data;")
    ) {
      return privateJson(
        { error: "Submit the image as multipart form data." },
        { status: 415 }
      );
    }

    let formData;

    try {
      formData = await request.formData();
    } catch {
      return privateJson(
        { error: "The image form data is invalid." },
        { status: 400 }
      );
    }
    const file = formData.get("image");

    if (!file || typeof file.arrayBuffer !== "function") {
      return privateJson(
        { error: "A soil image is required." },
        { status: 400 }
      );
    }

    if (file.size === 0 || file.size > maxUploadBytes) {
      return privateJson(
        { error: "Image size must be between 1 byte and 5 MB." },
        { status: 400 }
      );
    }

    const url = new URL(request.url);
    const wantsBundle = url.searchParams.get("format") === "bundle";

    const input = Buffer.from(await file.arrayBuffer());
    await inspectSoilImage(input);
    const imageSha256 = crypto.createHash("sha256").update(input).digest("hex");

    const processed = await preprocessSoilImage(input, {
      includeArtifacts: wantsBundle,
    });

    if (wantsBundle) {
      return privateJson({
        imageSha256,
        originalDataUrl: `data:image/jpeg;base64,${processed.originalImage.toString("base64")}`,
        maskDataUrl: `data:image/png;base64,${processed.maskImage.toString("base64")}`,
        backgroundRemovedDataUrl: `data:image/jpeg;base64,${processed.backgroundRemovedImage.toString("base64")}`,
        processedDataUrl: `data:image/jpeg;base64,${processed.image.toString("base64")}`,
        backgroundRemoved: processed.backgroundRemoved,
        lowConfidenceFallback: processed.lowConfidenceFallback,
        segmentationConfidence: processed.segmentationConfidence,
        segmentationMethod: processed.segmentationMethod,
        fallbackReason: processed.fallbackReason,
        quality: processed.quality,
        metrics: processed.metrics,
      });
    }

    return new Response(processed.image, {
      headers: {
        "Content-Type": "image/jpeg",
        "Cache-Control": "private, no-store",
        "X-Content-Type-Options": "nosniff",
        "X-Image-Sha256": imageSha256,
        "X-Soil-Background-Removal": processed.backgroundRemoved
          ? "completed"
          : "fallback",
        "X-Soil-Segmentation-Confidence": String(
          processed.segmentationConfidence ?? 0
        ),
        "X-Soil-Low-Confidence-Fallback": String(
          Boolean(processed.lowConfidenceFallback)
        ),
        "X-Soil-Segmentation-Method": String(
          processed.segmentationMethod || "unknown"
        ),
      },
    });
  } catch (error) {
    if (error instanceof SoilImageError) {
      return privateJson({ error: error.message }, { status: 400 });
    }

    console.error("Unable to preprocess soil image:", error);
    return privateJson(
      { error: "Image preprocessing failed. Please try a different photo." },
      { status: 500 }
    );
  }
}
