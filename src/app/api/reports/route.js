import crypto from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { NextResponse } from "next/server";
import { getPool } from "@/lib/db";
import {
  inspectSoilImage,
  preprocessSoilImage,
  soilModelImageMaxDimension,
  SoilImageError,
} from "@/lib/opencvProcessing.mjs";
import {
  parseSoilParameters,
  SoilInputError,
  validateFarmField,
} from "@/lib/soilValidation.mjs";
import { analyzeSoil } from "@/lib/soilAnalysis";
import { assessSoilHealth } from "@/lib/soilHealth.mjs";
import { fetchMlJson, fetchMlMultipartImage } from "@/lib/mlProxy.mjs";
import { getCurrentUser } from "@/lib/session";

export const maxDuration = 30;

const maxUploadBytes = 5 * 1024 * 1024;
const explainabilityRoot = path.join(process.cwd(), "data", "uploads", "explainability");

function errorResponse(error, status) {
  return NextResponse.json(
    { error },
    { status, headers: { "Cache-Control": "private, no-store" } }
  );
}

function generateSampleId() {
  return `SMP-${crypto.randomBytes(5).toString("hex").toUpperCase()}`;
}

async function collectOptionalMlAndHealth(parameters, originalImageBuffer) {
  let imagePrediction = null;
  let gradcamResult = null;
  let mlDeficiency = null;
  let deficiencyReport = null;
  let hybridFusion = null;
  let soilHealth = assessSoilHealth(parameters);

  try {
    const modelProcessed = await preprocessSoilImage(originalImageBuffer, {
      maxDimension: soilModelImageMaxDimension,
    });
    const imgRes = await fetchMlMultipartImage(
      "/predict/soil-image",
      modelProcessed.image,
      15_000
    );
    if (imgRes.configured && imgRes.ok && imgRes.data?.prediction) {
      imagePrediction = imgRes.data;
      try {
        const camRes = await fetchMlMultipartImage(
          "/explain/gradcam",
          modelProcessed.image,
          15_000
        );
        if (camRes.ok && camRes.data?.gradcamPngBase64) {
          gradcamResult = camRes.data;
        }
      } catch (err) {
        console.warn("Optional Grad-CAM persistence skipped:", err.message);
      }
      try {
        const hybRes = await fetchMlJson("/predict/hybrid", {
          method: "POST",
          body: {
            features: parameters,
            image_base64: modelProcessed.image.toString("base64"),
          },
          timeoutMs: 12000,
        });
        if (hybRes.configured && hybRes.ok && hybRes.data?.fusionResults?.available) {
          hybridFusion = hybRes.data.fusionResults;
        }
      } catch (err) {
        console.warn("Optional hybrid fusion persistence skipped:", err.message);
      }
    }
  } catch (err) {
    console.warn("Optional soil-image ML inference skipped on save:", err.message);
  }

  try {
    const defRes = await fetchMlJson("/predict-deficiency", {
      method: "POST",
      body: parameters,
      timeoutMs: 8000,
    });
    if (defRes.configured && defRes.ok && defRes.data?.success) {
      deficiencyReport = defRes.data;
    }
  } catch (err) {
    console.warn("Optional ML deficiency endpoint skipped on save:", err.message);
  }

  try {
    const healthRes = await fetchMlJson("/predict/soil-health", {
      method: "POST",
      body: { features: parameters, include_ml_deficiency: true },
      timeoutMs: 8000,
    });
    if (healthRes.configured && healthRes.ok && healthRes.data) {
      soilHealth = healthRes.data;
      mlDeficiency = healthRes.data.nutrientDeficiencyDiagnosis?.mlPrediction || null;
    }
  } catch (err) {
    console.warn("Optional ML soil-health service skipped on save:", err.message);
  }

  return {
    imagePrediction,
    gradcamResult,
    mlDeficiency,
    deficiencyReport,
    hybridFusion,
    soilHealth,
  };
}

async function persistExplainabilityFiles(recordId, gradcamResult, imagePrediction, soilHealth) {
  if (!gradcamResult && !imagePrediction) return null;
  try {
    const recordDir = path.join(explainabilityRoot, recordId);
    await mkdir(recordDir, { recursive: true });
    const files = {};
    if (gradcamResult?.heatmapPngBase64) {
      const heatmapPath = path.join(recordDir, "gradcam-heatmap.png");
      await writeFile(heatmapPath, Buffer.from(gradcamResult.heatmapPngBase64, "base64"));
      files.heatmapPng = path.relative(process.cwd(), heatmapPath).split(path.sep).join("/");
    }
    if (gradcamResult?.overlayPngBase64) {
      const overlayPath = path.join(recordDir, "gradcam-overlay.png");
      await writeFile(overlayPath, Buffer.from(gradcamResult.overlayPngBase64, "base64"));
      files.overlayPng = path.relative(process.cwd(), overlayPath).split(path.sep).join("/");
    }
    const metaPath = path.join(recordDir, "metadata.json");
    await writeFile(
      metaPath,
      JSON.stringify(
        {
          recordId,
          targetLayer: gradcamResult?.targetLayer || null,
          modelVersion: imagePrediction?.modelVersion || null,
          top3: imagePrediction?.top3 || null,
          isUncertain: imagePrediction?.isUncertain ?? null,
          scoringVersion: soilHealth?.scoringVersion || null,
          files,
          savedAt: new Date().toISOString(),
        },
        null,
        2
      ),
      "utf8"
    );
    return path.relative(process.cwd(), metaPath).split(path.sep).join("/");
  } catch (err) {
    console.warn("Could not write explainability artifacts to disk:", err.message);
    return null;
  }
}

export async function GET(request) {
  try {
    const user = await getCurrentUser(request);

    if (!user) return errorResponse("Sign in required.", 401);

    const url = new URL(request.url);
    const page = Number(url.searchParams.get("page") || 1);
    const farmName = url.searchParams.get("farm")?.trim() || "";
    const fieldName = url.searchParams.get("field")?.trim() || "";
    const searchQuery = url.searchParams.get("q")?.trim() || "";
    const soilTypeFilter = url.searchParams.get("soilType")?.trim() || "";
    const statusFilter = url.searchParams.get("status")?.trim() || "";
    const dateFrom = url.searchParams.get("from")?.trim() || "";
    const dateTo = url.searchParams.get("to")?.trim() || "";

    if (
      !Number.isInteger(page) ||
      page < 1 ||
      page > 1_000_000 ||
      farmName.length > 100 ||
      fieldName.length > 100 ||
      searchQuery.length > 100 ||
      soilTypeFilter.length > 80
    ) {
      return errorResponse("Invalid report page or search filter.", 400);
    }

    const pageSize = 50;
    const conditions = ["field.owner_user_id = $1"];
    const queryValues = [user.id];

    if (farmName) {
      queryValues.push(`%${farmName.replace(/[\\%_]/g, "\\$&")}%`);
      conditions.push(`field.farm_name ILIKE $${queryValues.length}`);
    }

    if (fieldName) {
      queryValues.push(`%${fieldName.replace(/[\\%_]/g, "\\$&")}%`);
      conditions.push(`field.field_name ILIKE $${queryValues.length}`);
    }

    if (searchQuery) {
      queryValues.push(`%${searchQuery.replace(/[\\%_]/g, "\\$&")}%`);
      const p = `$${queryValues.length}`;
      conditions.push(
        `(field.farm_name ILIKE ${p} OR field.field_name ILIKE ${p} OR COALESCE(record.sample_id, '') ILIKE ${p} OR COALESCE(record.soil_type_prediction, '') ILIKE ${p} OR record.deficiency_category ILIKE ${p})`
      );
    }

    if (soilTypeFilter) {
      queryValues.push(soilTypeFilter);
      const p = `$${queryValues.length}`;
      conditions.push(
        `(COALESCE(NULLIF(record.soil_type_prediction, ''), NULLIF(record.soil_type, ''), 'Unspecified') = ${p})`
      );
    }

    if (statusFilter === "healthy") {
      conditions.push(`COALESCE(record.soil_health_score, 0) >= 75`);
    } else if (statusFilter === "needsReview") {
      conditions.push(
        `(COALESCE(record.soil_health_score, 100) < 75 OR EXISTS (
          SELECT 1 FROM soil_record_analysis_results AS ar
          WHERE ar.soil_record_id = record.id AND ar.status IN ('Low', 'High', 'Acidic', 'Alkaline')
        ))`
      );
    }

    if (dateFrom && /^\d{4}-\d{2}-\d{2}$/.test(dateFrom)) {
      queryValues.push(dateFrom);
      conditions.push(`record.created_at >= $${queryValues.length}::date`);
    }

    if (dateTo && /^\d{4}-\d{2}-\d{2}$/.test(dateTo)) {
      queryValues.push(dateTo);
      conditions.push(`record.created_at < ($${queryValues.length}::date + INTERVAL '1 day')`);
    }

    const whereClause = conditions.length
      ? `WHERE ${conditions.join(" AND ")}`
      : "";

    const pool = getPool();
    const summaryResult = await pool.query(
      `SELECT
         COUNT(record.id)::int AS "totalReports",
         COUNT(DISTINCT field.id)::int AS "fieldsMonitored",
         COUNT(record.id) FILTER (
           WHERE EXISTS (
             SELECT 1
             FROM soil_record_analysis_results AS analysis_result
             WHERE analysis_result.soil_record_id = record.id
               AND analysis_result.status IN ('Low', 'High', 'Acidic', 'Alkaline')
           )
         )::int AS "needsReview",
         ROUND(AVG(record.soil_health_score)::numeric, 1)::float AS "avgHealthScore",
         ROUND(AVG(record.degradation_risk_index)::numeric, 1)::float AS "avgRiskIndex",
         COUNT(record.id) FILTER (
           WHERE record.soil_quality_category = 'Good' OR record.soil_health_score >= 75
         )::int AS "healthyCount",
         ROUND(AVG(record.nitrogen)::numeric, 1)::float AS "avgNitrogen",
         ROUND(AVG(record.phosphorus)::numeric, 1)::float AS "avgPhosphorus",
         ROUND(AVG(record.potassium)::numeric, 1)::float AS "avgPotassium",
         ROUND(AVG(record.ph)::numeric, 2)::float AS "avgPh",
         ROUND(AVG(record.moisture)::numeric, 1)::float AS "avgMoisture",
         ROUND(AVG(record.organic_matter)::numeric, 2)::float AS "avgOrganicMatter"
       FROM soil_records AS record
       JOIN farm_fields AS field ON field.id = record.farm_field_id
       ${whereClause}`,
      queryValues
    );

    const [soilTypeDistRes, deficiencyDistRes, trendRes, healthBucketRes, monthlyRes] =
      await Promise.all([
        pool.query(
          `SELECT
             COALESCE(NULLIF(record.soil_type_prediction, ''), NULLIF(record.soil_type, ''), 'Unspecified') AS name,
             COUNT(*)::int AS count
           FROM soil_records AS record
           JOIN farm_fields AS field ON field.id = record.farm_field_id
           ${whereClause}
           GROUP BY 1
           ORDER BY count DESC`,
          queryValues
        ),
        pool.query(
          `SELECT
             COALESCE(NULLIF(record.ml_deficiency_prediction, ''), record.deficiency_category) AS name,
             COUNT(*)::int AS count
           FROM soil_records AS record
           JOIN farm_fields AS field ON field.id = record.farm_field_id
           ${whereClause}
           GROUP BY 1
           ORDER BY count DESC`,
          queryValues
        ),
        pool.query(
          `SELECT
             record.id,
             record.created_at AS date,
             field.farm_name || ' · ' || field.field_name AS label,
             record.soil_health_score AS "healthScore",
             record.degradation_risk_index AS "riskIndex",
             record.nitrogen,
             record.phosphorus,
             record.potassium,
             record.ph,
             record.organic_matter AS "organicMatter"
           FROM soil_records AS record
           JOIN farm_fields AS field ON field.id = record.farm_field_id
           ${whereClause}
           ORDER BY record.created_at DESC
           LIMIT 30`,
          queryValues
        ),
        pool.query(
          `SELECT bucket AS name, COUNT(*)::int AS count
           FROM (
             SELECT CASE
               WHEN record.soil_health_score >= 75 THEN 'Optimal (75-100)'
               WHEN record.soil_health_score >= 50 THEN 'Moderate (50-74)'
               WHEN record.soil_health_score IS NOT NULL THEN 'Critical (<50)'
               ELSE 'Not Scored'
             END AS bucket
             FROM soil_records AS record
             JOIN farm_fields AS field ON field.id = record.farm_field_id
             ${whereClause}
           ) AS buckets
           GROUP BY 1
           ORDER BY count DESC`,
          queryValues
        ),
        pool.query(
          `SELECT
             TO_CHAR(DATE_TRUNC('month', record.created_at), 'YYYY-MM') AS "monthKey",
             TO_CHAR(DATE_TRUNC('month', record.created_at), 'Mon YYYY') AS month,
             COUNT(*)::int AS samples,
             ROUND(AVG(record.soil_health_score)::numeric, 1)::float AS "avgHealth"
           FROM soil_records AS record
           JOIN farm_fields AS field ON field.id = record.farm_field_id
           ${whereClause}
           GROUP BY 1, 2
           ORDER BY 1 ASC
           LIMIT 12`,
          queryValues
        ),
      ]);

    queryValues.push(pageSize + 1, (page - 1) * pageSize);

    const result = await pool.query(
      `SELECT
         record.id,
         record.sample_id AS "sampleId",
         record.image_storage_path AS "imageStoragePath",
         record.created_at AS date,
         record.nitrogen,
         record.phosphorus,
         record.potassium,
         record.ph,
         record.moisture,
         record.temperature,
         record.organic_matter AS "organicMatter",
         record.ec,
         record.soil_type AS "soilType",
         record.deficiency_prediction_type AS "deficiencyPredictionType",
         record.deficiency_confidence AS "deficiencyConfidence",
         record.deficiency_model_name AS "deficiencyModelName",
         record.individual_nutrient_predictions AS "individualNutrientPredictions",
         record.deficiency_evaluation_status AS "deficiencyEvaluationStatus",
         record.shap_explanation AS "shapExplanation",
         record.visible_deficiency_prediction AS "visibleDeficiencyPrediction",
         record.visible_deficiency_confidence AS "visibleDeficiencyConfidence",
         record.hybrid_prediction AS "hybridPrediction",
         record.hybrid_confidence AS "hybridConfidence",
         record.deficiency_label_provenance AS "deficiencyLabelProvenance",
         record.analyzed_at AS "analyzedAt",
         record.deficiency_category AS "deficiencyCategory",
         record.deficiency_screening_method AS "deficiencyScreeningMethod",
         record.soil_type_prediction AS "soilTypePrediction",
         record.soil_type_confidence AS "soilTypeConfidence",
         record.soil_type_uncertain AS "soilTypeUncertain",
         record.texture_prediction AS "texturePrediction",
         record.ml_deficiency_prediction AS "mlDeficiencyPrediction",
         record.ml_deficiency_method AS "mlDeficiencyMethod",
         record.model_version AS "modelVersion",
         record.soil_health_score AS "soilHealthScore",
         record.soil_quality_category AS "soilQualityCategory",
         record.degradation_risk_index AS "degradationRiskIndex",
         record.degradation_risk_category AS "degradationRiskCategory",
         record.explainability_metadata_path AS "explainabilityMetadataPath",
         record.image_color_corrected AS "colorCorrected",
         record.image_background_removed AS "backgroundRemoved",
         COALESCE(
           (
             SELECT json_agg(
               json_build_object(
                 'taskName', score.task_name,
                 'label', score.class_label,
                 'score', score.score,
                 'rankOrder', score.rank_order
               )
               ORDER BY score.task_name, score.rank_order
             )
             FROM soil_record_ml_scores AS score
             WHERE score.soil_record_id = record.id
           ),
           '[]'::json
         ) AS "mlScores",
         COALESCE(
           (
             SELECT json_agg(
               json_build_object(
                 'name', analysis_result.result_name,
                 'value', analysis_result.result_value,
                 'unit', analysis_result.result_unit,
                 'status', analysis_result.status
               )
               ORDER BY analysis_result.result_order
             )
             FROM soil_record_analysis_results AS analysis_result
             WHERE analysis_result.soil_record_id = record.id
           ),
           '[]'::json
         ) AS results,
         COALESCE(
           (
             SELECT json_agg(
               recommendation.recommendation
               ORDER BY recommendation.recommendation_order
             )
             FROM soil_record_recommendations AS recommendation
             WHERE recommendation.soil_record_id = record.id
           ),
           '[]'::json
         ) AS recommendations,
         field.farm_name AS "farmName",
         field.field_name AS "fieldName",
         image.original_filename AS "imageName",
         image.segmentation_confidence AS "segmentationConfidence",
         image.segmentation_method AS "segmentationMethod",
         image.low_confidence_fallback AS "lowConfidenceFallback",
         (image.segmentation_mask IS NOT NULL) AS "hasSegmentationMask"
       FROM soil_records AS record
       JOIN farm_fields AS field ON field.id = record.farm_field_id
       JOIN soil_record_images AS image ON image.soil_record_id = record.id
       ${whereClause}
       ORDER BY record.created_at DESC
       LIMIT $${queryValues.length - 1}
       OFFSET $${queryValues.length}`,
      queryValues
    );

    return NextResponse.json({
      reports: result.rows.slice(0, pageSize).map((row) => {
        const {
          nitrogen,
          phosphorus,
          potassium,
          ph,
          moisture,
          temperature,
          organicMatter,
          ec,
          soilType,
          deficiencyPredictionType,
          deficiencyConfidence,
          deficiencyModelName,
          individualNutrientPredictions,
          deficiencyEvaluationStatus,
          shapExplanation,
          visibleDeficiencyPrediction,
          visibleDeficiencyConfidence,
          hybridPrediction,
          hybridConfidence,
          deficiencyLabelProvenance,
          analyzedAt,
          deficiencyCategory,
          deficiencyScreeningMethod,
          soilTypePrediction,
          soilTypeConfidence,
          soilTypeUncertain,
          texturePrediction,
          mlDeficiencyPrediction,
          mlDeficiencyMethod,
          modelVersion,
          soilHealthScore,
          soilQualityCategory,
          degradationRiskIndex,
          degradationRiskCategory,
          explainabilityMetadataPath,
          mlScores,
          colorCorrected,
          backgroundRemoved,
          segmentationConfidence,
          segmentationMethod,
          lowConfidenceFallback,
          hasSegmentationMask,
          results,
          recommendations,
          ...report
        } = row;

        return {
          ...report,
          parameters: {
            nitrogen,
            phosphorus,
            potassium,
            ph,
            moisture,
            temperature,
            organicMatter,
            ...(ec !== null && ec !== undefined ? { ec } : {}),
            ...(soilType ? { soilType } : {}),
          },
          mlPredictions: {
            soilType: soilTypePrediction
              ? {
                  prediction: soilTypePrediction,
                  confidence: soilTypeConfidence,
                  isUncertain: soilTypeUncertain,
                  top3: mlScores
                    .filter((item) => item.taskName === "soil_type")
                    .slice(0, 3),
                }
              : null,
            texture: texturePrediction,
            deficiency: mlDeficiencyPrediction
              ? {
                  prediction: mlDeficiencyPrediction,
                  method: mlDeficiencyMethod,
                  predictionType: deficiencyPredictionType || "machine_learning",
                  confidence: deficiencyConfidence,
                  modelName: deficiencyModelName,
                }
              : {
                  prediction: deficiencyCategory,
                  method: deficiencyScreeningMethod,
                  predictionType: deficiencyPredictionType || "rule_based",
                  confidence: null,
                  modelName: deficiencyModelName || deficiencyScreeningMethod,
                },
            evaluationStatus: deficiencyEvaluationStatus || null,
            labelProvenance: deficiencyLabelProvenance || null,
            shapExplanation: shapExplanation || null,
            visibleSymptom: visibleDeficiencyPrediction
              ? {
                  prediction: visibleDeficiencyPrediction,
                  confidence: visibleDeficiencyConfidence,
                }
              : null,
            hybrid: hybridPrediction
              ? {
                  prediction: hybridPrediction,
                  confidence: hybridConfidence,
                }
              : null,
            individualNutrientPredictions: individualNutrientPredictions || null,
            modelVersion,
            explainabilityMetadataPath,
          },
          soilHealth: {
            soilHealthScore,
            soilQualityCategory,
            degradationRiskIndex,
            degradationRiskCategory,
          },
          analysis: {
            results,
            recommendations,
            deficiencyScreening: {
              category: deficiencyCategory,
              method: deficiencyScreeningMethod,
              deficientNutrients: results
                .filter(
                  (result) =>
                    ["Nitrogen", "Phosphorus", "Potassium"].includes(
                      result.name
                    ) && result.status === "Low"
                )
                .map((result) => result.name),
            },
            analyzedAt,
            imageProcessing: {
              colorCorrected,
              backgroundRemoved,
              segmentationConfidence,
              segmentationMethod,
              lowConfidenceFallback,
              hasSegmentationMask,
            },
          },
        };
      }),
      summary: {
        ...summaryResult.rows[0],
        healthyPercentage: summaryResult.rows[0]?.totalReports
          ? Math.round(
              ((summaryResult.rows[0].healthyCount || 0) /
                summaryResult.rows[0].totalReports) *
                100
            )
          : null,
        soilTypeDistribution: soilTypeDistRes.rows,
        deficiencyDistribution: deficiencyDistRes.rows,
        healthScoreDistribution: healthBucketRes.rows,
        monthlyActivity: monthlyRes.rows,
        chronologicalTrend: [...trendRes.rows].reverse(),
      },
      page,
      hasMore: result.rows.length > pageSize,
    }, { headers: { "Cache-Control": "private, no-store" } });
  } catch (error) {
    console.error("Unable to load soil reports:", error);
    if (!process.env.DATABASE_URL) {
      return errorResponse(
        "DATABASE_URL is not configured. Run npm run db:setup and enter your local PostgreSQL administrator password, then restart the development server.",
        503
      );
    }

    if (error.code === "42703") {
      return errorResponse(
        "The soil-analysis database migration is missing. Run npm run db:migrate, then retry.",
        503
      );
    }

    return errorResponse("Could not load reports from PostgreSQL.", 503);
  }
}

export async function POST(request) {
  let client;

  try {
    const user = await getCurrentUser(request);

    if (!user) return errorResponse("Sign in required.", 401);

    if (
      !request.headers
        .get("content-type")
        ?.toLowerCase()
        .startsWith("multipart/form-data;")
    ) {
      return errorResponse("Submit the report as multipart form data.", 415);
    }

    const contentLength = Number(request.headers.get("content-length") || 0);

    if (contentLength > maxUploadBytes + 64 * 1024) {
      return errorResponse("Image size must be 5 MB or less.", 413);
    }

    let formData;

    try {
      formData = await request.formData();
    } catch {
      return errorResponse("The report form data is invalid.", 400);
    }

    const file = formData.get("image");

    if (!file || typeof file.arrayBuffer !== "function") {
      return errorResponse("A soil image is required.", 400);
    }

    if (file.size === 0 || file.size > maxUploadBytes) {
      return errorResponse("Image size must be between 1 byte and 5 MB.", 400);
    }

    const farmName = validateFarmField(formData.get("farmName"), "Farm name");
    const fieldName = validateFarmField(
      formData.get("fieldName"),
      "Field name"
    );
    const rawSampleId = formData.get("sampleId");
    const sampleId =
      typeof rawSampleId === "string" && rawSampleId.trim()
        ? rawSampleId.trim().slice(0, 64)
        : generateSampleId();
    const parameters = parseSoilParameters(formData.get("parameters"));
    const originalImage = Buffer.from(await file.arrayBuffer());
    const metadata = await inspectSoilImage(originalImage);
    const imageSha256 = crypto
      .createHash("sha256")
      .update(originalImage)
      .digest("hex");

    const processedImage = await preprocessSoilImage(originalImage, {
      includeArtifacts: true,
    });
    const analysis = analyzeSoil(parameters);
    analysis.imageProcessing = {
      colorCorrected: true,
      backgroundRemoved: processedImage.backgroundRemoved,
      segmentationConfidence: processedImage.segmentationConfidence,
      segmentationMethod: processedImage.segmentationMethod,
      lowConfidenceFallback: processedImage.lowConfidenceFallback,
      hasSegmentationMask: Boolean(processedImage.maskImage),
    };

    const {
      imagePrediction,
      gradcamResult,
      mlDeficiency,
      deficiencyReport,
      hybridFusion,
      soilHealth,
    } = await collectOptionalMlAndHealth(parameters, originalImage);

    const individualNutrients =
      deficiencyReport?.nutrient_predictions ||
      Object.fromEntries(
        analysis.deficiencyScreening.nutrients.map((n) => [
          n.name.toLowerCase(),
          {
            label: n.name,
            value: n.value,
            unit: n.unit,
            status: n.status,
            deficient: n.status === "Low",
          },
        ])
      );
    const predictionType =
      deficiencyReport?.prediction_type ||
      (mlDeficiency ? "machine_learning" : "rule_based");
    const deficiencyConfidence =
      deficiencyReport?.prediction_type === "machine_learning"
        ? deficiencyReport.confidence
        : mlDeficiency?.confidenceScore ?? null;
    const deficiencyModelName =
      deficiencyReport?.model_name ||
      mlDeficiency?.modelName ||
      analysis.deficiencyScreening.method;
    const deficiencyEvaluationStatus =
      deficiencyReport?.evaluation_status ||
      (predictionType === "machine_learning"
        ? "evaluated_on_held_out_test"
        : "dataset_unavailable_or_invalid");
    const shapExplanation = deficiencyReport?.shap_explanation || null;
    const deficiencyLabelProvenance = deficiencyReport?.label_provenance || null;
    const hybridPrediction = hybridFusion?.prediction || null;
    const hybridConfidence = hybridFusion?.confidenceScore ?? null;

    const pool = getPool();

    client = await pool.connect();
    await client.query("BEGIN");

    const fieldResult = await client.query(
      `INSERT INTO farm_fields (owner_user_id, farm_name, field_name)
       VALUES ($1, $2, $3)
       ON CONFLICT (owner_user_id, farm_name, field_name)
       DO UPDATE SET field_name = EXCLUDED.field_name
       RETURNING id`,
      [user.id, farmName, fieldName]
    );

    const recordId = crypto.randomUUID();
    const imageStoragePath = `/api/images/${recordId}?variant=processed`;
    const explainabilityMetadataPath = await persistExplainabilityFiles(
      recordId,
      gradcamResult,
      imagePrediction,
      soilHealth
    );

    const recordResult = await client.query(
      `INSERT INTO soil_records (
         id,
         sample_id,
         image_storage_path,
         farm_field_id,
         nitrogen,
         phosphorus,
         potassium,
         ph,
         moisture,
         temperature,
         organic_matter,
         ec,
         soil_type,
         analyzed_at,
         deficiency_category,
         deficiency_screening_method,
         deficiency_prediction_type,
         deficiency_confidence,
         deficiency_model_name,
         individual_nutrient_predictions,
         deficiency_evaluation_status,
         shap_explanation,
         hybrid_prediction,
         hybrid_confidence,
         deficiency_label_provenance,
         soil_type_prediction,
         soil_type_confidence,
         soil_type_uncertain,
         texture_prediction,
         ml_deficiency_prediction,
         ml_deficiency_method,
         model_version,
         soil_health_score,
         soil_quality_category,
         degradation_risk_index,
         degradation_risk_category,
         explainability_metadata_path,
         image_color_corrected,
         image_background_removed
       )
       VALUES (
         $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13,
         $14, $15, $16, $17, $18, $19, $20, $21, $22, $23, $24, $25, $26, $27, $28, $29,
         $30, $31, $32, $33, $34, $35, $36, $37, $38, $39
       )
       RETURNING id, sample_id AS "sampleId", created_at AS date, analyzed_at AS "analyzedAt"`,
      [
        recordId,
        sampleId,
        imageStoragePath,
        fieldResult.rows[0].id,
        parameters.nitrogen,
        parameters.phosphorus,
        parameters.potassium,
        parameters.ph,
        parameters.moisture,
        parameters.temperature,
        parameters.organicMatter,
        parameters.ec ?? null,
        parameters.soilType ?? null,
        analysis.analyzedAt,
        analysis.deficiencyScreening.category,
        analysis.deficiencyScreening.method,
        predictionType,
        deficiencyConfidence,
        deficiencyModelName,
        JSON.stringify(individualNutrients),
        deficiencyEvaluationStatus,
        shapExplanation ? JSON.stringify(shapExplanation) : null,
        hybridPrediction,
        hybridConfidence,
        deficiencyLabelProvenance,
        imagePrediction?.prediction || null,
        imagePrediction?.confidenceScore ?? null,
        imagePrediction?.isUncertain ?? null,
        null,
        mlDeficiency?.prediction || (predictionType === "machine_learning" ? deficiencyReport?.predicted_category : null),
        mlDeficiency?.modelVersion || (predictionType === "machine_learning" ? deficiencyReport?.model_version : null),
        imagePrediction?.modelVersion || mlDeficiency?.modelVersion || null,
        soilHealth.soilHealthScore,
        soilHealth.soilQualityCategory,
        soilHealth.degradationRiskIndex,
        soilHealth.degradationRiskCategory,
        explainabilityMetadataPath,
        analysis.imageProcessing.colorCorrected,
        analysis.imageProcessing.backgroundRemoved,
      ]
    );

    const record = recordResult.rows[0];
    await client.query(
      `INSERT INTO soil_record_analysis_results (
         soil_record_id,
         result_order,
         result_name,
         result_value,
         result_unit,
         status
       )
       SELECT $1,
              (item.ordinality - 1)::smallint,
              item.result_name,
              item.result_value,
              item.result_unit,
              item.status
       FROM unnest($2::text[], $3::double precision[], $4::text[], $5::text[])
         WITH ORDINALITY AS item(result_name, result_value, result_unit, status, ordinality)`,
      [
        record.id,
        analysis.results.map((result) => result.name),
        analysis.results.map((result) => result.value),
        analysis.results.map((result) => result.unit),
        analysis.results.map((result) => result.status),
      ]
    );
    await client.query(
      `INSERT INTO soil_record_recommendations (
         soil_record_id,
         recommendation_order,
         recommendation
       )
       SELECT $1, (item.ordinality - 1)::smallint, item.recommendation
       FROM unnest($2::text[]) WITH ORDINALITY AS item(recommendation, ordinality)`,
      [record.id, analysis.recommendations]
    );

    if (imagePrediction?.scores && typeof imagePrediction.scores === "object") {
      const sortedScores = Object.entries(imagePrediction.scores).sort(
        (left, right) => right[1] - left[1]
      );
      await client.query(
        `INSERT INTO soil_record_ml_scores (
           soil_record_id,
           task_name,
           class_label,
           score,
           rank_order
         )
         SELECT $1, 'soil_type', item.label, item.score, item.ordinality::smallint
         FROM unnest($2::text[], $3::double precision[])
           WITH ORDINALITY AS item(label, score, ordinality)`,
        [
          record.id,
          sortedScores.map(([label]) => label),
          sortedScores.map(([, score]) => score),
        ]
      );
    }

    const originalFormat = metadata.format;
    const safeFilename =
      typeof file.name === "string" && file.name.trim()
        ? file.name.replace(/[\\/\u0000-\u001f]/g, "_").slice(0, 255)
        : `soil-sample.${originalFormat}`;

    const duplicateCheck = await client.query(
      `SELECT img.soil_record_id AS "soilRecordId", sr.sample_id AS "sampleId"
       FROM soil_record_images img
       JOIN soil_records sr ON sr.id = img.soil_record_id
       JOIN farm_fields ff ON ff.id = sr.farm_field_id
       WHERE ff.owner_user_id = $1 AND img.image_sha256 = $2
       ORDER BY sr.analyzed_at DESC
       LIMIT 1`,
      [user.id, imageSha256]
    );
    const duplicateMatch = duplicateCheck.rows[0] || null;
    const duplicateImageDetected = Boolean(duplicateMatch);
    const duplicateOfRecordId = duplicateMatch?.soilRecordId || null;
    const duplicateOfSampleId = duplicateMatch?.sampleId || null;

    await client.query(
      `INSERT INTO soil_record_images
         (soil_record_id, original_filename, original_format, original_image, processed_image, segmentation_mask, segmentation_confidence, segmentation_method, low_confidence_fallback, image_sha256)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)`,
      [
        record.id,
        safeFilename,
        originalFormat,
        originalImage,
        processedImage.image,
        processedImage.maskImage || null,
        processedImage.segmentationConfidence ?? null,
        processedImage.segmentationMethod || null,
        Boolean(processedImage.lowConfidenceFallback),
        imageSha256,
      ]
    );

    await client.query("COMMIT");

    return NextResponse.json(
      {
        report: {
          ...record,
          imageStoragePath,
          imageSha256,
          duplicateImageDetected,
          duplicateOfRecordId,
          duplicateOfSampleId,
          farmName,
          fieldName,
          imageName: safeFilename,
          parameters,
          soilHealth,
          mlPredictions: {
            soilType: imagePrediction,
            deficiency:
              mlDeficiency ||
              (deficiencyReport
                ? {
                    prediction: deficiencyReport.predicted_category,
                    predictionType,
                    confidence: deficiencyConfidence,
                    modelName: deficiencyModelName,
                  }
                : null),
            hybrid: hybridPrediction
              ? { prediction: hybridPrediction, confidence: hybridConfidence }
              : null,
            shapExplanation,
            explainabilityMetadataPath,
          },
          analysis,
        },
      },
      {
        status: 201,
        headers: { "Cache-Control": "private, no-store" },
      }
    );
  } catch (error) {
    if (client) {
      try {
        await client.query("ROLLBACK");
      } catch (rollbackError) {
        console.error("Could not roll back soil report:", rollbackError);
      }
    }

    if (error instanceof SoilInputError || error instanceof SoilImageError) {
      return errorResponse(error.message, 400);
    }

    console.error("Unable to save soil report:", error);
    if (!process.env.DATABASE_URL) {
      return errorResponse(
        "DATABASE_URL is not configured. Run npm run db:setup and enter your local PostgreSQL administrator password, then restart the development server.",
        503
      );
    }

    if (error.code === "42P01") {
      return errorResponse(
        "The soil-report database schema is missing. Run npm run db:migrate, then retry.",
        503
      );
    }

    if (error.code === "42703") {
      return errorResponse(
        "The soil-analysis database migration is missing. Run npm run db:migrate, then retry.",
        503
      );
    }

    if (
      ["ECONNREFUSED", "ETIMEDOUT", "ENOTFOUND", "28P01", "3D000"].includes(
        error.code
      )
    ) {
      return errorResponse(
        "PostgreSQL connection failed. Check DATABASE_URL, the PostgreSQL service, and that npm run db:migrate has been run.",
        503
      );
    }

    return errorResponse(
      "PostgreSQL could not save this report. Check the server logs for the database error.",
      503
    );
  } finally {
    client?.release();
  }
}
