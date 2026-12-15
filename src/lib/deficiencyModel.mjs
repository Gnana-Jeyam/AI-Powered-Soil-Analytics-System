export const DEFICIENCY_TARGET = "Deficiency_Category";

const supportedFeatures = [
  "nitrogen",
  "phosphorus",
  "potassium",
  "ph",
  "moisture",
  "temperature",
  "organicMatter",
  "ec",
  "soilType",
];

export function getDeficiencyModelStatus(capabilities) {
  const model = capabilities?.laboratoryDeficiencyClassification;

  if (!model || model.available !== true) {
    return {
      available: false,
      supported: false,
      featureNames: [],
      reason:
        model?.reason ||
        "A trained deficiency model with verified laboratory labels is not available.",
    };
  }

  if (model.target !== DEFICIENCY_TARGET) {
    return {
      available: false,
      supported: false,
      featureNames: [],
      reason: "The configured structured model does not predict deficiency categories.",
    };
  }

  const featureNames = model.featureNames;
  if (
    !Array.isArray(featureNames) ||
    featureNames.length === 0 ||
    featureNames.some(
      (name) => typeof name !== "string" || !supportedFeatures.includes(name)
    ) ||
    new Set(featureNames).size !== featureNames.length
  ) {
    return {
      available: true,
      supported: false,
      featureNames: Array.isArray(featureNames) ? featureNames : [],
      reason: "The trained deficiency model requires inputs that are not available in this form.",
    };
  }

  return {
    available: true,
    supported: true,
    featureNames,
    reason: null,
  };
}
