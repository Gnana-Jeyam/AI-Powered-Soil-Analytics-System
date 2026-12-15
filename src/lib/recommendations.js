export function getAdvisory(parameters) {
  const nitrogen = Number(parameters.nitrogen);
  const phosphorus = Number(parameters.phosphorus);
  const potassium = Number(parameters.potassium);
  const ph = Number(parameters.ph);
  const moisture = Number(parameters.moisture);
  const organicMatter = Number(parameters.organicMatter);
  const temperature = Number(parameters.temperature);

  const cropRules = [
    {
      name: "Rice",
      checks: [
        ["pH 6 to 7.5", ph >= 6 && ph <= 7.5],
        ["Moisture >= 20%", moisture >= 20],
        ["Temperature >= 18 °C", temperature >= 18],
        ["Nitrogen >= 120 mg/kg", nitrogen >= 120],
      ],
    },
    {
      name: "Maize",
      checks: [
        ["pH 6.2 to 7.5", ph >= 6.2 && ph <= 7.5],
        ["Moisture >= 20%", moisture >= 20],
        ["Temperature >= 18 °C", temperature >= 18],
        ["Nitrogen >= 100 mg/kg", nitrogen >= 100],
      ],
    },
    {
      name: "Cotton",
      checks: [
        ["pH 5.5 to 7.5", ph >= 5.5 && ph <= 7.5],
        ["Moisture >= 15%", moisture >= 15],
        ["Temperature >= 18 °C", temperature >= 18],
        ["Potassium >= 100 mg/kg", potassium >= 100],
      ],
    },
    {
      name: "Groundnut",
      checks: [
        ["pH 5.5 to 8", ph >= 5.5 && ph <= 8],
        ["Moisture >= 15%", moisture >= 15],
        ["Temperature >= 18 °C", temperature >= 18],
        ["Phosphorus >= 8 mg/kg", phosphorus >= 8],
      ],
    },
    {
      name: "Chickpea",
      checks: [
        ["pH 6 to 7.5", ph >= 6 && ph <= 7.5],
        ["Moisture >= 10%", moisture >= 10],
        ["Temperature >= 12 °C", temperature >= 12],
        ["Nitrogen >= 100 mg/kg", nitrogen >= 100],
      ],
    },
    {
      name: "Wheat",
      checks: [
        ["pH 6 to 8", ph >= 6 && ph <= 8],
        ["Moisture >= 15%", moisture >= 15],
        ["Temperature >= 12 °C", temperature >= 12],
        ["Nitrogen >= 100 mg/kg", nitrogen >= 100],
      ],
    },
  ];
  const crops = cropRules.map(({ name, checks }) => {
    const matchedChecks = checks.filter(([, matched]) => matched).map(([label]) => label);
    const unmatchedChecks = checks.filter(([, matched]) => !matched).map(([label]) => label);
    const matchedCriteria = matchedChecks.length;
    return {
      name,
      score: Math.round((matchedCriteria / checks.length) * 100),
      matchedCriteria,
      totalCriteria: checks.length,
      matchedChecks,
      unmatchedChecks,
      reason: `${matchedCriteria} of ${checks.length} preliminary soil-condition checks matched. This score is not a probability or a locally validated crop recommendation.`,
    };
  });
  crops.sort((a, b) => b.score - a.score);
  const matchedCrops = crops.filter((crop) => crop.matchedCriteria > 0).slice(0, 3);

  const fertilizers = [];
  if (nitrogen < 140) {
    fertilizers.push({
      nutrient: "Nitrogen",
      options: [
        "Crop-appropriate nitrogen fertilizer, confirmed with local guidance",
        "Well-composted manure or green manure",
      ],
      guidance: "Select crop-appropriate material and application timing with a local soil laboratory or agricultural extension office.",
    });
  }
  if (phosphorus < 10) {
    fertilizers.push({
      nutrient: "Phosphorus",
      options: [
        "Crop-appropriate phosphorus fertilizer, confirmed with local guidance",
        "Compost enriched with bone meal or rock phosphate",
      ],
      guidance: "Dosage depends on crop, soil-test method and water availability; use local recommendations.",
    });
  }
  if (potassium < 110) {
    fertilizers.push({
      nutrient: "Potassium",
      options: [
        "Crop-appropriate potassium fertilizer, confirmed with local guidance",
        "Wood ash only if local soil guidance permits",
        "Compost or farmyard manure",
      ],
      guidance: "Avoid routine wood-ash use in alkaline or saline soils.",
    });
  }
  if (organicMatter < 1) {
    fertilizers.push({
      nutrient: "Organic matter",
      options: ["Farmyard manure", "Compost", "Cover crops or green manure"],
      guidance: "Improves soil structure and nutrient retention gradually; application plans should follow local guidance.",
    });
  }
  if (ph < 5.5) {
    fertilizers.push({
      nutrient: "Acidic pH",
      options: ["Agricultural lime only after a lime-requirement test"],
      guidance: "Do not apply liming material without a crop- and soil-specific recommendation.",
    });
  } else if (ph > 7.5) {
    fertilizers.push({
      nutrient: "Alkaline pH",
      options: ["Organic matter addition", "Crop and amendment plan from local soil specialist"],
      guidance: "Confirm nutrient availability and salinity before treatment.",
    });
  }
  if (fertilizers.length === 0) {
    fertilizers.push({
      nutrient: "General maintenance",
      options: ["Balanced fertilizer only at crop-specific rates", "Compost or farmyard manure"],
      guidance: "No strong deficiency is indicated by the preliminary rules. Retest and follow the selected crop's local recommendation.",
    });
  }

  const healthParts = [
    Math.min(20, (nitrogen / 140) * 20),
    Math.min(20, (phosphorus / 10) * 20),
    Math.min(20, (potassium / 110) * 20),
    ph >= 5.5 && ph <= 7.5 ? 20 : 0,
    organicMatter >= 1 ? 20 : organicMatter * 20,
  ];
  const score = Math.round(Math.max(0, Math.min(100, healthParts.reduce((sum, value) => sum + value, 0))));
  const health = score >= 75 ? "Good" : score >= 50 ? "Needs attention" : "At risk";

  return {
    healthScore: score,
    health,
    scoreMethod: "Preliminary rule-based v1: up to 20 points each for N >= 140 mg/kg, P >= 10 mg/kg, K >= 110 mg/kg, pH 5.5-7.5, and organic matter >= 1%. Nutrient points scale linearly below their screening cutoffs; pH outside the interval receives 0 points. The cutoffs are illustrative and not locally calibrated.",
    cropScoreMethod: "Crop rule-match score = checks met / four checks (pH, moisture, temperature, and a crop-related nutrient) x 100. Heuristic ranges are not regionally validated and the score is not a probability. Soil type and local climate are not included because validated field-specific mappings are unavailable.",
    crops: matchedCrops.length ? matchedCrops : [{
      name: "No rule match",
      score: 0,
      matchedCriteria: 0,
      totalCriteria: 4,
      matchedChecks: [],
      unmatchedChecks: [],
      reason: "No available crop heuristic matched the entered soil conditions; consult a local agricultural extension professional.",
    }],
    fertilizers,
  };
}
