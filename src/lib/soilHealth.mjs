export const DEFAULT_SOIL_HEALTH_CONFIG = {
  version: "soil-health-rules-v2",
  degradationRiskMethod: "provisional-rule-based-v1",
  nutrients: {
    nitrogen: { label: "Nitrogen (N)", unit: "mg/kg", low: 140, medium: 280, maxScore: 20, riskWeight: 20 },
    phosphorus: { label: "Phosphorus (P)", unit: "mg/kg", low: 10, medium: 25, maxScore: 20, riskWeight: 15 },
    potassium: { label: "Potassium (K)", unit: "mg/kg", low: 110, medium: 280, maxScore: 20, riskWeight: 15 },
  },
  ph: { label: "Soil pH", unit: "pH", optimalMin: 6.0, optimalMax: 7.5, acceptableMin: 5.5, acceptableMax: 8.0, maxScore: 15, riskWeight: 20 },
  organicMatter: { label: "Organic Matter", unit: "%", low: 1.0, optimal: 2.0, maxScore: 15, riskWeight: 20 },
  moisture: { label: "Moisture", unit: "%", low: 20, optimalMax: 40, severeHigh: 65, maxScore: 10, riskWeight: 10 },
  temperature: { label: "Temperature", unit: "°C", optimalMin: 15, optimalMax: 32 },
  ec: { label: "Electrical Conductivity (EC)", unit: "dS/m", normalMax: 2.0, moderateSaline: 4.0 },
};

function finiteNum(value) {
  if (value === "" || value === null || value === undefined || typeof value === "boolean") {
    return null;
  }
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

export function assessSoilHealth(measurements = {}, mlDeficiency = null, config = DEFAULT_SOIL_HEALTH_CONFIG) {
  const factorBreakdown = [];
  const recommendations = [];
  const missingIndicators = [];
  const deficientNutrients = [];
  let earnedPoints = 0;
  let availablePoints = 0;
  let riskNumerator = 0;
  let riskDenominator = 0;
  let measuredNutrientCount = 0;

  for (const [key, spec] of Object.entries(config.nutrients)) {
    const val = finiteNum(measurements[key]);
    if (val === null) {
      missingIndicators.push(spec.label);
      factorBreakdown.push({
        parameter: key,
        label: spec.label,
        measuredValue: null,
        unit: spec.unit,
        status: "Not Measured",
        score: null,
        maxScore: spec.maxScore,
        riskContribution: null,
        sourceType: "missing",
        reason: `${spec.label} measurement was not provided; not assumed normal.`,
      });
      continue;
    }

    measuredNutrientCount += 1;
    availablePoints += spec.maxScore;
    riskDenominator += spec.riskWeight;
    let status;
    let pts;
    let riskPct;
    let reason;

    if (val < spec.low) {
      status = "Low";
      const ratio = Math.max(0, Math.min(1, val / spec.low));
      pts = spec.maxScore * (0.25 + 0.5 * ratio);
      riskPct = 0.65 + 0.35 * (1 - ratio);
      deficientNutrients.push(spec.label.split(" (")[0]);
      reason = `Measured ${spec.label} (${val.toFixed(1)} ${spec.unit}) is below the provisional screening cutoff of ${spec.low} ${spec.unit}.`;
      recommendations.push(`${spec.label} is below the preliminary cutoff (${spec.low} ${spec.unit}). Confirm with a calibrated laboratory test before applying nutrient amendments.`);
    } else if (val <= spec.medium) {
      status = "Medium";
      pts = spec.maxScore * 0.9;
      riskPct = 0.2;
      reason = `Measured ${spec.label} (${val.toFixed(1)} ${spec.unit}) is within the moderate range (${spec.low}-${spec.medium} ${spec.unit}).`;
    } else {
      status = "High";
      pts = spec.maxScore;
      riskPct = 0.05;
      reason = `Measured ${spec.label} (${val.toFixed(1)} ${spec.unit}) exceeds ${spec.medium} ${spec.unit}.`;
    }

    earnedPoints += pts;
    const riskContrib = spec.riskWeight * riskPct;
    riskNumerator += riskContrib;
    factorBreakdown.push({
      parameter: key,
      label: spec.label,
      measuredValue: val,
      unit: spec.unit,
      status,
      score: Number(pts.toFixed(2)),
      maxScore: spec.maxScore,
      riskContribution: Number(riskContrib.toFixed(2)),
      sourceType: "measured",
      reason,
    });
  }

  const phSpec = config.ph;
  const phVal = finiteNum(measurements.ph);
  if (phVal === null) {
    missingIndicators.push(phSpec.label);
    factorBreakdown.push({
      parameter: "ph",
      label: phSpec.label,
      measuredValue: null,
      unit: phSpec.unit,
      status: "Not Measured",
      score: null,
      maxScore: phSpec.maxScore,
      riskContribution: null,
      sourceType: "missing",
      reason: "Soil pH measurement was not provided; not assumed normal.",
    });
  } else {
    availablePoints += phSpec.maxScore;
    riskDenominator += phSpec.riskWeight;
    let phStatus;
    let phPts;
    let phRisk;
    let phReason;
    if (phVal >= phSpec.optimalMin && phVal <= phSpec.optimalMax) {
      phStatus = "Near Neutral";
      phPts = phSpec.maxScore;
      phRisk = 0.05;
      phReason = `Soil pH (${phVal.toFixed(2)}) is in the optimal 6.0-7.5 availability window.`;
    } else if (phVal >= phSpec.acceptableMin && phVal <= phSpec.acceptableMax) {
      phStatus = phVal < phSpec.optimalMin ? "Slightly Acidic" : "Slightly Alkaline";
      phPts = phSpec.maxScore * 0.7;
      phRisk = 0.3;
      phReason = `Soil pH (${phVal.toFixed(2)}) is slightly outside 6.0-7.5; monitor nutrient availability.`;
    } else if (phVal < phSpec.acceptableMin) {
      phStatus = "Acidic";
      phPts = phSpec.maxScore * Math.max(0, (phVal / phSpec.acceptableMin) * 0.4);
      phRisk = Math.min(1, 0.65 + (phSpec.acceptableMin - phVal) * 0.15);
      phReason = `Acidic pH (${phVal.toFixed(2)} < 5.5) can restrict P, Ca, and Mg availability.`;
      recommendations.push("Soil is acidic (< 5.5). Conduct a buffer-pH / lime requirement test before applying agricultural lime.");
    } else {
      phStatus = "Alkaline";
      phPts = phSpec.maxScore * Math.max(0, ((14 - phVal) / (14 - phSpec.acceptableMax)) * 0.4);
      phRisk = Math.min(1, 0.65 + (phVal - phSpec.acceptableMax) * 0.12);
      phReason = `Alkaline pH (${phVal.toFixed(2)} > 8.0) can reduce Fe, Zn, and P availability.`;
      recommendations.push("Soil is alkaline (> 8.0). Check micronutrient availability, sodicity, and irrigation water quality.");
    }
    earnedPoints += phPts;
    const phRiskContrib = phSpec.riskWeight * phRisk;
    riskNumerator += phRiskContrib;
    factorBreakdown.push({
      parameter: "ph",
      label: phSpec.label,
      measuredValue: phVal,
      unit: phSpec.unit,
      status: phStatus,
      score: Number(phPts.toFixed(2)),
      maxScore: phSpec.maxScore,
      riskContribution: Number(phRiskContrib.toFixed(2)),
      sourceType: "measured",
      reason: phReason,
    });
  }

  const omSpec = config.organicMatter;
  const omVal = finiteNum(measurements.organicMatter);
  if (omVal === null) {
    missingIndicators.push(omSpec.label);
    factorBreakdown.push({
      parameter: "organicMatter",
      label: omSpec.label,
      measuredValue: null,
      unit: omSpec.unit,
      status: "Not Measured",
      score: null,
      maxScore: omSpec.maxScore,
      riskContribution: null,
      sourceType: "missing",
      reason: "Organic matter measurement was not provided; not assumed normal.",
    });
  } else {
    availablePoints += omSpec.maxScore;
    riskDenominator += omSpec.riskWeight;
    let omStatus;
    let omPts;
    let omRisk;
    let omReason;
    if (omVal < omSpec.low) {
      omStatus = "Low";
      const ratio = Math.max(0, omVal / omSpec.low);
      omPts = omSpec.maxScore * (0.2 + 0.4 * ratio);
      omRisk = 0.75 + 0.25 * (1 - ratio);
      omReason = `Low organic matter (${omVal.toFixed(2)}% < 1.0%) increases structural degradation and nutrient-leaching risk.`;
      recommendations.push("Organic matter is low (< 1.0%). Incorporate compost, farmyard manure, crop residue, or cover crops.");
    } else if (omVal < omSpec.optimal) {
      omStatus = "Moderate";
      omPts = omSpec.maxScore * 0.8;
      omRisk = 0.3;
      omReason = `Organic matter (${omVal.toFixed(2)}%) is moderate (1.0-2.0%); continued organic residue management is beneficial.`;
    } else {
      omStatus = "Optimal";
      omPts = omSpec.maxScore;
      omRisk = 0.05;
      omReason = `Organic matter (${omVal.toFixed(2)}% >= 2.0%) supports soil structure, cation exchange, and water retention.`;
    }
    earnedPoints += omPts;
    const omRiskContrib = omSpec.riskWeight * omRisk;
    riskNumerator += omRiskContrib;
    factorBreakdown.push({
      parameter: "organicMatter",
      label: omSpec.label,
      measuredValue: omVal,
      unit: omSpec.unit,
      status: omStatus,
      score: Number(omPts.toFixed(2)),
      maxScore: omSpec.maxScore,
      riskContribution: Number(omRiskContrib.toFixed(2)),
      sourceType: "measured",
      reason: omReason,
    });
  }

  const mSpec = config.moisture;
  const mVal = finiteNum(measurements.moisture);
  if (mVal === null) {
    missingIndicators.push(mSpec.label);
    factorBreakdown.push({
      parameter: "moisture",
      label: mSpec.label,
      measuredValue: null,
      unit: mSpec.unit,
      status: "Not Measured",
      score: null,
      maxScore: mSpec.maxScore,
      riskContribution: null,
      sourceType: "missing",
      reason: "Soil moisture measurement was not provided; not assumed normal.",
    });
  } else {
    availablePoints += mSpec.maxScore;
    riskDenominator += mSpec.riskWeight;
    let mStatus;
    let mPts;
    let mRisk;
    let mReason;
    if (mVal < mSpec.low) {
      mStatus = "Low";
      mPts = mSpec.maxScore * Math.max(0.2, (mVal / mSpec.low) * 0.6);
      mRisk = 0.65;
      mReason = `Low moisture (${mVal.toFixed(1)}% < 20%) limits nutrient uptake and increases drought stress.`;
      recommendations.push("Soil moisture is below 20%. Evaluate irrigation scheduling and mulching to reduce moisture loss.");
    } else if (mVal <= mSpec.optimalMax) {
      mStatus = "Optimal";
      mPts = mSpec.maxScore;
      mRisk = 0.05;
      mReason = `Soil moisture (${mVal.toFixed(1)}%) is within the 20-40% operational band.`;
    } else if (mVal <= mSpec.severeHigh) {
      mStatus = "High";
      mPts = mSpec.maxScore * 0.65;
      mRisk = 0.4;
      mReason = `Elevated moisture (${mVal.toFixed(1)}% > 40%) can reduce root aeration and promote leaching.`;
      recommendations.push("Moisture is above 40%. Inspect field drainage and infiltration before irrigation.");
    } else {
      mStatus = "Waterlogged Risk";
      mPts = mSpec.maxScore * 0.35;
      mRisk = 0.8;
      mReason = `Very high moisture (${mVal.toFixed(1)}% > 65%) indicates saturation/waterlogging and denitrification risk.`;
      recommendations.push("Very high moisture (> 65%). Check subsurface drainage and avoid heavy machinery compaction.");
    }
    earnedPoints += mPts;
    const mRiskContrib = mSpec.riskWeight * mRisk;
    riskNumerator += mRiskContrib;
    factorBreakdown.push({
      parameter: "moisture",
      label: mSpec.label,
      measuredValue: mVal,
      unit: mSpec.unit,
      status: mStatus,
      score: Number(mPts.toFixed(2)),
      maxScore: mSpec.maxScore,
      riskContribution: Number(mRiskContrib.toFixed(2)),
      sourceType: "measured",
      reason: mReason,
    });
  }

  const ecVal = finiteNum(measurements.ec);
  if (ecVal !== null) {
    const ecWeight = 15;
    availablePoints += ecWeight;
    riskDenominator += ecWeight;
    let ecStatus;
    let ecPts;
    let ecRisk;
    let ecReason;
    if (ecVal <= config.ec.normalMax) {
      ecStatus = "Non-Saline";
      ecPts = ecWeight;
      ecRisk = 0.05;
      ecReason = `Electrical conductivity (${ecVal.toFixed(2)} dS/m <= 2.0) is within non-saline bounds.`;
    } else if (ecVal <= config.ec.moderateSaline) {
      ecStatus = "Slightly Saline";
      ecPts = ecWeight * 0.55;
      ecRisk = 0.55;
      ecReason = `Electrical conductivity (${ecVal.toFixed(2)} dS/m) indicates slight salinity.`;
      recommendations.push("Measured EC indicates slight salinity (2-4 dS/m). Verify leaching fraction and salt-tolerant crop selection.");
    } else {
      ecStatus = "Saline";
      ecPts = ecWeight * 0.15;
      ecRisk = 0.9;
      ecReason = `High electrical conductivity (${ecVal.toFixed(2)} dS/m > 4.0) indicates salinity stress.`;
      recommendations.push("Measured EC exceeds 4.0 dS/m (saline). Test soil salinity/ESP and improve drainage and leaching management.");
    }
    earnedPoints += ecPts;
    const ecRiskContrib = ecWeight * ecRisk;
    riskNumerator += ecRiskContrib;
    factorBreakdown.push({
      parameter: "ec",
      label: config.ec.label,
      measuredValue: ecVal,
      unit: config.ec.unit,
      status: ecStatus,
      score: Number(ecPts.toFixed(2)),
      maxScore: ecWeight,
      riskContribution: Number(ecRiskContrib.toFixed(2)),
      sourceType: "measured",
      reason: ecReason,
    });
  }

  const tVal = finiteNum(measurements.temperature);
  if (tVal !== null) {
    let tStatus = "Moderate";
    let tReason = `Soil temperature (${tVal.toFixed(1)} °C) is within the typical active root-zone range.`;
    if (tVal < config.temperature.optimalMin) {
      tStatus = "Cool";
      tReason = `Soil temperature (${tVal.toFixed(1)} °C) is cool; microbial mineralization and root uptake may be slower.`;
    } else if (tVal > config.temperature.optimalMax) {
      tStatus = "High";
      tReason = `Elevated soil temperature (${tVal.toFixed(1)} °C > 32 °C) increases evapotranspiration and organic-matter oxidation.`;
      recommendations.push("Soil temperature is elevated. Use surface mulching or residue cover to buffer root-zone heat.");
    }
    factorBreakdown.push({
      parameter: "temperature",
      label: config.temperature.label,
      measuredValue: tVal,
      unit: config.temperature.unit,
      status: tStatus,
      score: null,
      maxScore: null,
      riskContribution: null,
      sourceType: "measured",
      reason: tReason,
    });
  }

  if (availablePoints <= 0) {
    throw new Error("At least one valid numeric soil measurement is required.");
  }

  const completeness = availablePoints / (ecVal === null ? 100 : 115);
  const soilHealthScore = Number(Math.max(0, Math.min(100, (earnedPoints / availablePoints) * 100)).toFixed(1));
  const degradationRiskIndex = Number(Math.max(0, Math.min(100, (riskNumerator / Math.max(riskDenominator, 1)) * 100)).toFixed(1));

  if (missingIndicators.length > 0) {
    recommendations.push(`Incomplete measurements (${missingIndicators.join(", ")}). Score and risk index reflect measured parameters only; missing values are not treated as normal.`);
  }
  if (recommendations.length === 0) {
    recommendations.push("Measured indicators are within provisional operational thresholds. Confirm crop-specific nutrient rates with a local soil laboratory.");
  }

  const soilQualityCategory = soilHealthScore >= 75 ? "Good" : soilHealthScore >= 50 ? "Needs attention" : "At risk";
  const degradationRiskCategory =
    degradationRiskIndex >= 70
      ? "Critical Risk"
      : degradationRiskIndex >= 45
        ? "High Risk"
        : degradationRiskIndex >= 20
          ? "Moderate Risk"
          : "Low Risk";

  let ruleCategory = "Incomplete NPK Measurements";
  if (deficientNutrients.length > 1) ruleCategory = "Multiple Nutrient Deficiencies";
  else if (deficientNutrients.length === 1) ruleCategory = `${deficientNutrients[0]} Deficiency`;
  else if (measuredNutrientCount === 3) ruleCategory = "No Detected Deficiency";

  return {
    soilHealthScore,
    soilQualityCategory,
    degradationRiskIndex,
    degradationRiskCategory,
    degradationRiskMethod: config.degradationRiskMethod,
    degradationRiskModelType: "provisional-rule-based",
    scoringVersion: config.version,
    completenessRatio: Number(Math.min(1, completeness).toFixed(3)),
    missingIndicators,
    predictionConfidence: {
      completenessRatio: Number(Math.min(1, completeness).toFixed(3)),
      mlConfidence: mlDeficiency?.confidenceScore ?? null,
      confidenceLevel: completeness >= 0.95 ? "high" : completeness >= 0.7 ? "moderate" : "limited",
      basis:
        completeness >= 0.95 && mlDeficiency
          ? "All primary indicators measured; deficiency ML confidence reflects held-out calibration."
          : "Reflects fraction of soil health indicators actually measured.",
    },
    nutrientDeficiencyDiagnosis: {
      ruleBasedCategory: ruleCategory,
      ruleBasedMethod: "preliminary-rule-screen-v1",
      deficientNutrients,
      mlPrediction: mlDeficiency,
      mlModelUsed: Boolean(mlDeficiency?.prediction),
    },
    factorBreakdown,
    recommendations,
    disclaimers: [
      "Soil Health Score and Degradation Risk Index are transparent provisional rule-based indicators, not a trained degradation-risk ML model or certified agronomic lab diagnosis.",
      "Missing soil measurements are explicitly excluded rather than assumed normal.",
    ],
  };
}
