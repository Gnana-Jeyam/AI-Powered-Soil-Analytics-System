export function resolveMlServiceUrl(pathname) {
  const configuredUrl = process.env.ML_SERVICE_URL?.trim();
  if (!configuredUrl) return null;

  const serviceUrl = new URL(configuredUrl);
  if (!["http:", "https:"].includes(serviceUrl.protocol)) {
    throw new Error("ML_SERVICE_URL must use HTTP or HTTPS.");
  }

  serviceUrl.pathname = `${serviceUrl.pathname.replace(/\/+$/, "")}${pathname}`;
  return serviceUrl;
}

async function parseMlResponse(response) {
  const rawText = await response.text();
  if (!rawText) {
    return {
      configured: true,
      ok: response.ok,
      status: response.status,
      data: response.ok ? null : { detail: response.statusText || "ML service request failed." },
    };
  }

  try {
    return {
      configured: true,
      ok: response.ok,
      status: response.status,
      data: JSON.parse(rawText),
    };
  } catch {
    return {
      configured: true,
      ok: false,
      status: response.ok ? 502 : response.status,
      data: { detail: rawText },
    };
  }
}

export async function fetchMlJson(pathname, { method = "GET", body, timeoutMs = 25_000 } = {}) {
  const url = resolveMlServiceUrl(pathname);
  if (!url) {
    return { configured: false, ok: false, status: 503, data: null };
  }

  const response = await fetch(url, {
    method,
    headers: {
      Accept: "application/json",
      ...(body !== undefined ? { "Content-Type": "application/json" } : {}),
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
    cache: "no-store",
    signal: AbortSignal.timeout(timeoutMs),
  });
  return parseMlResponse(response);
}

export async function fetchMlMultipartImage(pathname, imageBuffer, timeoutMs = 25_000) {
  const url = resolveMlServiceUrl(pathname);
  if (!url) {
    return { configured: false, ok: false, status: 503, data: null };
  }

  const formData = new FormData();
  formData.set("image", new Blob([imageBuffer], { type: "image/jpeg" }), "soil-sample.jpg");
  const response = await fetch(url, {
    method: "POST",
    body: formData,
    cache: "no-store",
    signal: AbortSignal.timeout(timeoutMs),
  });
  return parseMlResponse(response);
}
