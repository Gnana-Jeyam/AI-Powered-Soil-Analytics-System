
const SCREENING_THRESHOLDS = {
  nitrogen: { low: 140, medium: 280 },
  phosphorus: { low: 10, medium: 25 },
  potassium: { low: 110, medium: 280 },
  moisture: { low: 20, medium: 40 },
  organicMatter: { low: 1, medium: 3 },
};

const SCREENING_METHOD = "preliminary-rule-screen-v1";
const NPK_PARAMETERS = [
  { key: "nitrogen", name: "Nitrogen" },
  { key: "phosphorus", name: "Phosphorus" },
  { key: "potassium", name: "Potassium" },
];

function getNutrientStatus(value, limits) {
  if (value < limits.low) return "Low";
  if (value <= limits.medium) return "Medium";
  return "High";
}

export function screenNutrientDeficiency(parameters) {
  const numeric = {};
  for (const key of [
    "nitrogen",
    "phosphorus",
    "potassium",
    "ph",
    "moisture",
    "organicMatter",
  ]) {
    const value = parameters[key];
    numeric[key] = Number(value);
    if (value === "" || value === null || value === undefined || !Number.isFinite(numeric[key])) {
      throw new TypeError(`A finite ${key} measurement is required.`);
    }
  }

  const nutrients = NPK_PARAMETERS.map(({ key, name }) => ({
    name,
    value: numeric[key],
    unit: "mg/kg",
    status: getNutrientStatus(numeric[key], SCREENING_THRESHOLDS[key]),
  }));
  const deficientNutrients = nutrients
    .filter((nutrient) => nutrient.status === "Low")
    .map((nutrient) => nutrient.name);

  let category = "No NPK Deficiency Detected";
  if (deficientNutrients.length > 1) {
    category = "Multiple Nutrient Deficiencies";
  } else if (deficientNutrients.length === 1) {
    category = `${deficientNutrients[0]} Deficiency`;
  }

  const contextFlags = [];
  if (numeric.ph < 5.5) contextFlags.push("Acidic pH can affect nutrient availability.");
  if (numeric.ph > 7.5) contextFlags.push("Alkaline pH can affect nutrient availability.");
  if (numeric.moisture < 20) contextFlags.push("Low moisture can limit nutrient uptake.");
  if (numeric.moisture > 40) contextFlags.push("High moisture may require a drainage check.");
  if (numeric.organicMatter < 1) {
    contextFlags.push("Low organic matter may affect nutrient retention.");
  }

  return {
    category,
    method: SCREENING_METHOD,
    nutrients,
    deficientNutrients,
    contextFlags,
  };
}

export function analyzeSoil(parameters) {
  const p = Object.fromEntries(
    Object.entries(parameters).map(([key, value]) => [
      key,
      Number(value),
    ])
  );
  const deficiencyScreening = screenNutrientDeficiency(p);

  const results = [
    {
      name: "Nitrogen",
      value: p.nitrogen,
      unit: "mg/kg",
      status: deficiencyScreening.nutrients[0].status,
    },
    {
      name: "Phosphorus",
      value: p.phosphorus,
      unit: "mg/kg",
      status: deficiencyScreening.nutrients[1].status,
    },
    {
      name: "Potassium",
      value: p.potassium,
      unit: "mg/kg",
      status: deficiencyScreening.nutrients[2].status,
    },
    {
      name: "Soil pH",
      value: p.ph,
      unit: "pH",
      status:
        p.ph < 5.5
          ? "Acidic"
          : p.ph <= 7.5
          ? "Near Neutral"
          : "Alkaline",
    },
    {
      name: "Moisture",
      value: p.moisture,
      unit: "%",
      status: getNutrientStatus(p.moisture, SCREENING_THRESHOLDS.moisture),
    },
    {
      name: "Temperature",
      value: p.temperature,
      unit: "°C",
      status:
        p.temperature < 10
          ? "Low"
          : p.temperature <= 35
          ? "Moderate"
          : "High",
    },
    {
      name: "Organic Matter",
      value: p.organicMatter,
      unit: "%",
      status: getNutrientStatus(
        p.organicMatter,
        SCREENING_THRESHOLDS.organicMatter
      ),
    },
  ];

  const recommendations = [];

  if (results[0].status === "Low") {
    recommendations.push(
      "Nitrogen is below the preliminary screening cutoff. Confirm with a calibrated soil test."
    );
  }

  if (results[1].status === "Low") {
    recommendations.push(
      "Phosphorus is below the preliminary screening cutoff. Check availability and crop requirements with a soil laboratory."
    );
  }

  if (results[2].status === "Low") {
    recommendations.push(
      "Potassium is below the preliminary screening cutoff. Confirm requirements for the selected crop with a soil laboratory."
    );
  }

  if (p.ph < 5.5) {
    recommendations.push(
      "Soil is acidic. Consider a lime requirement test before applying lime."
    );
  } else if (p.ph > 7.5) {
    recommendations.push(
      "Soil is alkaline. Check nutrient availability and soil conditions before treatment."
    );
  }

  if (p.moisture < 20) {
    recommendations.push(
      "Moisture is low according to the preliminary screening cutoff. Check irrigation requirements."
    );
  }

  if (p.moisture > 40) {
    recommendations.push(
      "Moisture is above the preliminary screening cutoff. Check drainage and actual soil moisture conditions."
    );
  }

  if (p.organicMatter < 1) {
    recommendations.push(
      "Organic matter is low according to the preliminary screening cutoff. Consider suitable organic matter management."
    );
  }

  if (p.temperature > 35) {
    recommendations.push(
      "Soil temperature is high. Monitor moisture and crop root-zone conditions."
    );
  }

  if (recommendations.length === 0) {
    recommendations.push(
      "The preliminary NPK screen did not flag a low nutrient. Confirm with crop-specific soil recommendations."
    );
  }

  return {
    results,
    recommendations,
    deficiencyScreening,
    analyzedAt: new Date().toISOString(),
  };
}
