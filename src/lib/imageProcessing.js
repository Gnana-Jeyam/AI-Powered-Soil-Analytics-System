export async function preprocessSoilImage(file, { includeComparison = false } = {}) {
  if (!file) {
    throw new Error("Please select a soil image.");
  }

  const formData = new FormData();
  formData.set("image", file);

  const endpoint = includeComparison
    ? "/api/images/preprocess?format=bundle"
    : "/api/images/preprocess";

  const response = await fetch(endpoint, {
    method: "POST",
    body: formData,
  });

  if (!response.ok) {
    const result = await response.json();
    throw new Error(result.error || "Image processing failed.");
  }

  if (includeComparison) {
    return response.json();
  }

  return {
    image: await response.blob(),
    backgroundRemoved:
      response.headers.get("X-Soil-Background-Removal") === "completed",
    segmentationConfidence: Number(
      response.headers.get("X-Soil-Segmentation-Confidence") || 0
    ),
    lowConfidenceFallback:
      response.headers.get("X-Soil-Low-Confidence-Fallback") === "true",
    segmentationMethod:
      response.headers.get("X-Soil-Segmentation-Method") || "",
  };
}
