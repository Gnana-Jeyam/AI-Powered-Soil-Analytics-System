import { readFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { getPool } from "@/lib/db";
import { createStructuredSoilReportPdf } from "@/lib/createReportPdf.mjs";
import { getAdvisory } from "@/lib/recommendations";
import { reportSoilClass, reportText } from "@/lib/reportLocalization.mjs";
import { getCurrentUser } from "@/lib/session";

const uuidPattern =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const privateHeaders = {
  "Cache-Control": "private, no-store",
  "X-Content-Type-Options": "nosniff",
};

function errorResponse(message, status) {
  return NextResponse.json({ error: message }, { status, headers: privateHeaders });
}

function buildLabTable(parameters, results, reportEc, text) {
  const statusMap = new Map(
    (results || []).map((r) => [String(r.name || "").toLowerCase(), r.status])
  );
  const rows = [
    {
      parameter: text("Nitrogen (N)"),
      measured: `${parameters.nitrogen} mg/kg`,
      reference: ">= 140 mg/kg",
      status: statusMap.get("nitrogen") || (parameters.nitrogen < 140 ? "Low" : "Good"),
      interpretation:
        parameters.nitrogen < 140
          ? "Below preliminary cutoff; monitor foliage and plan nitrogen replenishment."
          : "Within adequate preliminary screening range for vegetative growth.",
    },
    {
      parameter: text("Phosphorus (P)"),
      measured: `${parameters.phosphorus} mg/kg`,
      reference: ">= 10 mg/kg",
      status: statusMap.get("phosphorus") || (parameters.phosphorus < 10 ? "Low" : "Good"),
      interpretation:
        parameters.phosphorus < 10
          ? "Low available phosphorus; root establishment may benefit from phosphate amendment."
          : "Sufficient available phosphorus under preliminary screening thresholds.",
    },
    {
      parameter: text("Potassium (K)"),
      measured: `${parameters.potassium} mg/kg`,
      reference: ">= 110 mg/kg",
      status: statusMap.get("potassium") || (parameters.potassium < 110 ? "Low" : "Good"),
      interpretation:
        parameters.potassium < 110
          ? "Low potassium reserve; may reduce drought and stress tolerance."
          : "Adequate potassium reserve for crop resilience.",
    },
    {
      parameter: text("Soil pH"),
      measured: `${parameters.ph} pH`,
      reference: "6.0 - 7.5 pH",
      status:
        statusMap.get("soil ph") ||
        (parameters.ph < 6.0 ? "Acidic" : parameters.ph > 7.5 ? "Alkaline" : "Near Neutral"),
      interpretation:
        parameters.ph < 6.0
          ? "Acidic reaction can limit phosphorus availability; check local lime requirements."
          : parameters.ph > 7.5
          ? "Alkaline reaction can lock micronutrients; organic matter helps buffer pH."
          : "Near-neutral reaction favorable for nutrient availability.",
    },
    {
      parameter: text("Organic Matter"),
      measured: `${parameters.organicMatter}%`,
      reference: ">= 1.5%",
      status:
        statusMap.get("organic matter") ||
        (parameters.organicMatter < 1.0 ? "Low" : parameters.organicMatter < 1.5 ? "Moderate" : "Good"),
      interpretation:
        parameters.organicMatter < 1.5
          ? "Incorporating compost, green manure, or crop residue will strengthen water retention."
          : "Supports healthy microbial activity and aggregate stability.",
    },
    {
      parameter: text("Moisture"),
      measured: `${parameters.moisture}%`,
      reference: "20% - 60%",
      status:
        statusMap.get("moisture") ||
        (parameters.moisture < 20 ? "Low" : parameters.moisture > 70 ? "High" : "Optimal"),
      interpretation:
        parameters.moisture < 20
          ? "Low volumetric soil moisture; supplemental irrigation should be evaluated."
          : parameters.moisture > 70
          ? "High moisture / saturation; inspect drainage and root aeration."
          : "Favorable soil moisture range at time of measurement.",
    },
    {
      parameter: text("Temperature"),
      measured: `${parameters.temperature} °C`,
      reference: "15 - 35 °C",
      status: statusMap.get("temperature") || (parameters.temperature > 38 ? "High" : "Good"),
      interpretation:
        parameters.temperature > 35
          ? "Elevated soil temperature increases moisture evaporation rate."
          : "Within normal biological root-zone temperature window.",
    },
  ];
  if (reportEc !== null && reportEc !== undefined) {
    rows.push({
      parameter: "Electrical Conductivity (EC)",
      measured: `${reportEc} dS/m`,
      reference: "< 2.0 dS/m",
      status: reportEc > 4.0 ? "High" : reportEc > 2.0 ? "Slightly Saline" : "Non-Saline",
      interpretation:
        reportEc > 2.0
          ? "Elevated soluble salts detected; monitor salt-sensitive crops and leaching."
          : "Non-saline soil solution safe for general cultivation.",
    });
  }
  return rows;
}

async function readExplainabilityArtifacts(recordId, metadataPath) {
  let meta = null;
  let overlayBuf = null;
  let heatmapBuf = null;
  try {
    const resolvedMeta = metadataPath
      ? path.resolve(process.cwd(), metadataPath)
      : path.resolve(process.cwd(), "data", "uploads", "explainability", recordId, "metadata.json");
    const rawMeta = await readFile(resolvedMeta, "utf8");
    meta = JSON.parse(rawMeta);
    const baseDir = path.dirname(resolvedMeta);
    if (meta?.files?.overlayPng) {
      overlayBuf = await readFile(path.resolve(process.cwd(), meta.files.overlayPng)).catch(() => null);
    } else {
      overlayBuf = await readFile(path.join(baseDir, "gradcam-overlay.png")).catch(() => null);
    }
    if (meta?.files?.heatmapPng) {
      heatmapBuf = await readFile(path.resolve(process.cwd(), meta.files.heatmapPng)).catch(() => null);
    } else {
      heatmapBuf = await readFile(path.join(baseDir, "gradcam-heatmap.png")).catch(() => null);
    }
  } catch {
    // Missing explainability files are handled gracefully
  }
  return { meta, overlayBuf, heatmapBuf };
}

export async function GET(request, { params }) {
  const { recordId } = await params;
  const language = new URL(request.url).searchParams.get("lang") === "ta" ? "ta" : "en";
  const text = (value) => reportText(value, language);

  if (!uuidPattern.test(recordId)) {
    return errorResponse("Invalid soil report ID.", 400);
  }
  const user = await getCurrentUser(request);
  if (!user) return errorResponse("Sign in required.", 401);

  try {
    const result = await getPool().query(
      `SELECT record.id, record.sample_id AS "sampleId", record.created_at, record.nitrogen,
              record.phosphorus, record.potassium, record.ph,
              record.moisture, record.temperature,
              record.organic_matter AS "organicMatter",
              record.ec,
              record.deficiency_category AS "deficiencyCategory",
              record.deficiency_prediction_type AS "deficiencyPredictionType",
              record.deficiency_confidence AS "deficiencyConfidence",
              record.deficiency_model_name AS "deficiencyModelName",
              record.deficiency_label_provenance AS "deficiencyLabelProvenance",
              record.individual_nutrient_predictions AS "individualNutrientPredictions",
              record.ml_deficiency_prediction AS "mlDeficiencyPrediction",
              record.analyzed_at AS "analyzedAt",
              record.hybrid_prediction AS "hybridPrediction",
              record.hybrid_confidence AS "hybridConfidence",
              record.visible_deficiency_prediction AS "visibleDeficiencyPrediction",
              record.visible_deficiency_confidence AS "visibleDeficiencyConfidence",
              record.soil_type AS "soilType",
              record.soil_type_prediction AS "soilTypePrediction",
              record.soil_type_confidence AS "soilTypeConfidence",
              record.soil_type_uncertain AS "soilTypeUncertain",
              record.texture_prediction AS "texturePrediction",
              record.ml_deficiency_method AS "mlDeficiencyMethod",
              record.model_version AS "modelVersion",
              record.soil_health_score AS "soilHealthScore",
              record.soil_quality_category AS "soilQualityCategory",
              record.degradation_risk_index AS "degradationRiskIndex",
              record.degradation_risk_category AS "degradationRiskCategory",
              record.shap_explanation AS "shapExplanation",
              record.explainability_metadata_path AS "explainabilityMetadataPath",
              field.farm_name AS "farmName", field.field_name AS "fieldName",
              image.original_image AS "originalImage",
              image.processed_image AS "processedImage",
              image.original_filename AS "imageFilename",
              image.segmentation_method AS "segmentationMethod",
              image.segmentation_confidence AS "segmentationConfidence",
              COALESCE(
                (SELECT json_agg(json_build_object(
                  'label', ml.class_label,
                  'score', ml.score
                ) ORDER BY ml.rank_order)
                 FROM soil_record_ml_scores ml
                 WHERE ml.soil_record_id = record.id AND ml.task_name = 'soil_type'),
                '[]'::json
              ) AS "soilTopClasses",
              COALESCE(
                (SELECT json_agg(json_build_object(
                  'name', res.result_name,
                  'value', res.result_value,
                  'unit', res.result_unit,
                  'status', res.status
                ) ORDER BY res.result_order)
                 FROM soil_record_analysis_results res
                 WHERE res.soil_record_id = record.id),
                '[]'::json
              ) AS results,
              COALESCE(
                (SELECT json_agg(rec.recommendation ORDER BY rec.recommendation_order)
                 FROM soil_record_recommendations rec
                 WHERE rec.soil_record_id = record.id),
                '[]'::json
              ) AS recommendations
       FROM soil_records record
       JOIN farm_fields field ON field.id = record.farm_field_id
       JOIN soil_record_images image ON image.soil_record_id = record.id
       WHERE record.id = $1 AND field.owner_user_id = $2`,
      [recordId, user.id]
    );

    const report = result.rows[0];
    if (!report) return errorResponse("Soil report not found.", 404);

    const parameters = {
      nitrogen: Number(report.nitrogen),
      phosphorus: Number(report.phosphorus),
      potassium: Number(report.potassium),
      ph: Number(report.ph),
      moisture: Number(report.moisture),
      temperature: Number(report.temperature),
      organicMatter: Number(report.organicMatter),
    };
    const advisory = getAdvisory(parameters);
    const { meta, overlayBuf, heatmapBuf } = await readExplainabilityArtifacts(
      recordId,
      report.explainabilityMetadataPath
    );

    const soilTypeDisplay = report.soilTypePrediction
      ? reportSoilClass(report.soilTypePrediction.replaceAll("_", " "), language)
      : report.soilType || "Not Classified";
    const soilTextureDisplay = report.texturePrediction
      ? report.texturePrediction.replaceAll("_", " ")
      : "Unavailable (Manual observation required)";
    const modelVersionParts = [
      report.modelVersion ? `CNN: ${report.modelVersion}` : null,
      report.mlDeficiencyMethod ? `Deficiency: ${report.mlDeficiencyMethod}` : null,
    ].filter(Boolean);
    const modelVersionSummary =
      modelVersionParts.length > 0
        ? modelVersionParts.join(" | ")
        : report.deficiencyModelName || "Rule-based screening";
    const soilTypeConfidencePct =
      typeof report.soilTypeConfidence === "number"
        ? `${(report.soilTypeConfidence * 100).toFixed(1)}%`
        : "N/A";
    const deficiencyHeadline = (
      report.mlDeficiencyPrediction ||
      report.deficiencyCategory ||
      "Assessed"
    ).replaceAll("_", " ");
    const deficiencyConfidencePct =
      typeof report.deficiencyConfidence === "number"
        ? `${(report.deficiencyConfidence * 100).toFixed(1)}%`
        : "N/A (rule-based cutoff)";

    const healthScore = report.soilHealthScore ?? advisory.healthScore;
    const qualityCategory = report.soilQualityCategory || advisory.health;

    const labTable = buildLabTable(parameters, report.results, report.ec, text);

    const irrigationSummary =
      parameters.moisture < 20
        ? `Measured moisture (${parameters.moisture}%) is below optimal field range (20%-60%). Schedule scheduled drip/furrow irrigation and apply organic mulching to minimize evaporative loss.`
        : parameters.moisture > 70
        ? `Measured moisture (${parameters.moisture}%) is elevated. Verify field surface drainage channels and withhold irrigation until root-zone moisture normalizes.`
        : `Measured moisture (${parameters.moisture}%) lies within the balanced 20%-60% range. Maintain standard seasonal irrigation scheduling based on evapotranspiration.`;

    const fertilizerLines = advisory.fertilizers.flatMap((item) => [
      `${text(item.nutrient)}: ${item.options.map(text).join("; ")}`,
      text(item.guidance),
    ]);

    const cropLines = advisory.crops.map((crop) => {
      const matched = crop.matchedChecks.map(text).join(", ") || text("None");
      return `${text(crop.name)} (${crop.score}% rule match) — Matched: ${matched}`;
    });

    const visibleSymptomSummary = report.visibleDeficiencyPrediction
      ? `${report.visibleDeficiencyPrediction.replaceAll("_", " ")} (${((report.visibleDeficiencyConfidence || 0) * 100).toFixed(1)}%)`
      : "No leaf deficiency scan recorded";

    const keyFindings = [
      `Macronutrient Profile: N=${parameters.nitrogen}, P=${parameters.phosphorus}, K=${parameters.potassium} mg/kg; ${deficiencyHeadline} identified (${report.deficiencyPredictionType === "machine_learning" ? "XGBoost ML" : "Preliminary Rule Screening"}).`,
      `Soil Reaction & Organic Carbon: pH ${parameters.ph} and Organic Matter ${parameters.organicMatter}%.`,
      `Visual Soil Classification: ${soilTypeDisplay} (Confidence: ${soilTypeConfidencePct}).`,
      `Composite Soil Health Score: ${healthScore}/100 (${qualityCategory}).`,
      ...(report.hybridPrediction
        ? [`Hybrid Fusion Diagnostic Output: ${report.hybridPrediction.replaceAll("_", " ")} (${((report.hybridConfidence || 0) * 100).toFixed(1)}%).`]
        : []),
    ];

    const priorityActions =
      Array.isArray(report.recommendations) && report.recommendations.length > 0
        ? report.recommendations.map(text)
        : ["Verify NPK amendment rates with your regional agricultural extension office before application."];

    const indMap = report.individualNutrientPredictions || {};
    const individualNutrientsList = [
      {
        label: text("Nitrogen (N)"),
        valueDisplay: `${parameters.nitrogen} mg/kg`,
        status: indMap.nitrogen?.status || (parameters.nitrogen < 140 ? "Low" : "Adequate"),
        deficient: Boolean(indMap.nitrogen?.deficient ?? parameters.nitrogen < 140),
      },
      {
        label: text("Phosphorus (P)"),
        valueDisplay: `${parameters.phosphorus} mg/kg`,
        status: indMap.phosphorus?.status || (parameters.phosphorus < 10 ? "Low" : "Adequate"),
        deficient: Boolean(indMap.phosphorus?.deficient ?? parameters.phosphorus < 10),
      },
      {
        label: text("Potassium (K)"),
        valueDisplay: `${parameters.potassium} mg/kg`,
        status: indMap.potassium?.status || (parameters.potassium < 110 ? "Low" : "Adequate"),
        deficient: Boolean(indMap.potassium?.deficient ?? parameters.potassium < 110),
      },
    ];

    const pdf = await createStructuredSoilReportPdf({
      language,
      t: text,
      reportId: report.id,
      sampleId: report.sampleId || report.id.slice(0, 12),
      userName: user.name,
      userEmail: user.email,
      farmName: report.farmName,
      fieldName: report.fieldName,
      imageFilename: report.imageFilename || null,
      analysisDateFormatted: new Date(report.analyzedAt || report.created_at).toLocaleString(
        language === "ta" ? "ta-IN" : "en-US"
      ),
      generatedAtFormatted: new Date().toLocaleString("en-US"),
      originalImageBuffer: report.originalImage,
      processedImageBuffer: report.processedImage,
      soilTypeDisplay,
      soilTypeConfidencePct,
      soilTypeUncertain: Boolean(report.soilTypeUncertain),
      soilTopClasses: Array.isArray(report.soilTopClasses) ? report.soilTopClasses : [],
      textureAvailable: Boolean(report.texturePrediction),
      soilTextureStatus: report.texturePrediction ? "Verified Model Prediction" : "Unavailable — Manual Observation Required",
      soilTextureDisplay,
      modelVersionSummary,
      segmentationMethod: report.segmentationMethod || "adaptive_opencv",
      visibleSymptomSummary,
      deficiencyHeadline,
      deficiencySourceLabel:
        report.deficiencyPredictionType === "machine_learning"
          ? `${report.deficiencyModelName || "Gradient Boosted Classifier"} (Trained ML)`
          : "Preliminary Rule-Based Screening",
      deficiencyConfidencePct,
      deficiencyProvenance: report.deficiencyLabelProvenance || null,
      individualNutrientsList,
      hybridPrediction: report.hybridPrediction || null,
      hybridConfidencePct:
        typeof report.hybridConfidence === "number"
          ? `${(report.hybridConfidence * 100).toFixed(1)}%`
          : null,
      soilHealthScore: healthScore,
      soilQualityCategory: qualityCategory,
      degradationRiskIndex: report.degradationRiskIndex,
      degradationRiskCategory: report.degradationRiskCategory || "Provisional",
      parameters,
      labTable,
      executiveSummary: `Field plot "${report.fieldName}" (${report.farmName}) recorded a Soil Health Score of ${healthScore}/100 (${qualityCategory}). Primary nutrient status indicates ${deficiencyHeadline}. Soil imaging classifies the specimen as ${soilTypeDisplay}.`,
      imageAndHybridSummary: `OpenCV preprocessing applied "${report.segmentationMethod || "adaptive_opencv"}"${typeof report.segmentationConfidence === "number" ? ` (${(report.segmentationConfidence * 100).toFixed(1)}% foreground confidence)` : ""}. ${report.hybridPrediction ? `Hybrid fusion combined outputs as: ${report.hybridPrediction.replaceAll("_", " ")}.` : "Image and tabular results are documented independently."}`,
      gradcamTargetLayer: meta?.targetLayer || null,
      gradcamOverlayBuffer: overlayBuf,
      gradcamHeatmapBuffer: heatmapBuf,
      shapContributions: report.shapExplanation?.contributions || [],
      fertilizerLines,
      irrigationSummary,
      cropLines,
      keyFindings,
      priorityActions,
    });

    return new Response(pdf, {
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename="soil-report-${recordId}.pdf"`,
        ...privateHeaders,
      },
    });
  } catch (error) {
    console.error("Unable to create structured soil report PDF:", error);
    return errorResponse("Could not generate the soil report PDF.", 503);
  }
}
