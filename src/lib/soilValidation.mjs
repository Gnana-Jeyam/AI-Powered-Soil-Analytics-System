const parameterLimits = {
  nitrogen: { min: 0, max: 10_000 },
  phosphorus: { min: 0, max: 10_000 },
  potassium: { min: 0, max: 10_000 },
  ph: { min: 0, max: 14 },
  moisture: { min: 0, max: 100 },
  temperature: { min: -20, max: 100 },
  organicMatter: { min: 0, max: 100 },
};

const optionalParameterLimits = {
  ec: { min: 0, max: 50 },
};

export class SoilInputError extends Error {}

export function validateFarmField(value, label) {
  if (typeof value !== "string") {
    throw new SoilInputError(`${label} is required.`);
  }

  const trimmed = value.trim();

  if (!trimmed || trimmed.length > 100) {
    throw new SoilInputError(`${label} must be between 1 and 100 characters.`);
  }

  return trimmed;
}

export function parseSoilParameters(value) {
  let input = value;

  if (typeof value === "string") {
    try {
      input = JSON.parse(value);
    } catch {
      throw new SoilInputError("Soil parameters must be valid JSON.");
    }
  }

  if (!input || typeof input !== "object" || Array.isArray(input)) {
    throw new SoilInputError("Soil parameters are required.");
  }

  const parsed = Object.fromEntries(
    Object.entries(parameterLimits).map(([name, limits]) => {
      const rawValue = input[name];

      if (rawValue === "" || rawValue === null || rawValue === undefined) {
        throw new SoilInputError(`${name} is required.`);
      }

      const numericValue = Number(rawValue);

      if (
        !Number.isFinite(numericValue) ||
        numericValue < limits.min ||
        numericValue > limits.max
      ) {
        throw new SoilInputError(
          `${name} must be between ${limits.min} and ${limits.max}.`
        );
      }

      return [name, numericValue];
    })
  );

  for (const [name, limits] of Object.entries(optionalParameterLimits)) {
    const rawValue = input[name];
    if (rawValue !== "" && rawValue !== null && rawValue !== undefined) {
      const numericValue = Number(rawValue);
      if (
        !Number.isFinite(numericValue) ||
        numericValue < limits.min ||
        numericValue > limits.max
      ) {
        throw new SoilInputError(
          `${name} must be between ${limits.min} and ${limits.max}.`
        );
      }
      parsed[name] = numericValue;
    }
  }

  const rawSoilType = input.soilType ?? input.soil_type;
  if (rawSoilType !== "" && rawSoilType !== null && rawSoilType !== undefined) {
    if (typeof rawSoilType !== "string" || rawSoilType.trim().length > 64) {
      throw new SoilInputError("soilType must be text with at most 64 characters.");
    }
    const trimmedSoilType = rawSoilType.trim();
    if (trimmedSoilType) {
      parsed.soilType = trimmedSoilType;
    }
  }

  return parsed;
}
