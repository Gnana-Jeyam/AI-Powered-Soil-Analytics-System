"use client";

import Image from "next/image";

function formatLabel(value) {
  return String(value || "").replaceAll("_", " ");
}

function statusBadgeClass(status) {
  if (["Good", "Optimal", "Near Neutral", "High", "Non-Saline", "Low Risk"].includes(status)) {
    return "bg-[#e8f9e9] text-[#087d3b]";
  }
  if (["Medium", "Moderate", "Slightly Acidic", "Slightly Alkaline", "Slightly Saline", "Moderate Risk", "Needs attention"].includes(status)) {
    return "bg-[#fff4dd] text-[#986500]";
  }
  if (["Not Measured"].includes(status)) {
    return "bg-[#edf2f7] text-[#546f84]";
  }
  return "bg-red-50 text-red-700";
}

function SecondaryImageTasks({
  soilTextureAvailable,
  visibleDeficiencyAvailable,
  visibleSymptom,
  visibleLoading,
  visibleError,
  onPredictVisibleSymptom,
  visibleGradcam,
  visibleExplaining,
  onExplainVisibleGradcam,
  t,
}) {
  return (
    <div className="mt-4 grid gap-3 sm:grid-cols-2">
      <div className="rounded-xl border border-[#dce8f0] bg-white p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="font-semibold text-[#193c59]">{t("Soil texture classification")}</p>
          <span
            className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${
              soilTextureAvailable ? "bg-[#e8f9e9] text-[#087d3b]" : "bg-[#edf2f7] text-[#546f84]"
            }`}
          >
            {soilTextureAvailable ? t("Ready") : t("Manual Input")}
          </span>
        </div>
        <p className="mt-1.5 text-sm leading-6 text-[#718397]">
          {soilTextureAvailable
            ? t("A validated soil texture model is configured.")
            : t(
                "Image-only USDA texture prediction (Sandy, Clay, Silt, Loam) requires lab or ribbon-test ground truth. You can select your observed texture in Step 2 below."
              )}
        </p>
      </div>
      <div className="rounded-xl border border-[#dce8f0] bg-white p-4">
        <p className="font-semibold text-[#193c59]">{t("Visible plant deficiency symptoms")}</p>
        <p className="mt-1 text-sm leading-6 text-[#718397]">
          {visibleDeficiencyAvailable
            ? t("Trained plant foliar symptom CNN (Healthy, N, P, K leaf symptoms). Upload a leaf photo to screen visible symptoms; visible symptoms do not measure soil NPK.")
            : t("Unavailable: no verified plant-symptom image dataset or trained model is configured. Visible symptoms alone would not prove a nutrient deficiency.")}
        </p>
        {visibleDeficiencyAvailable && onPredictVisibleSymptom && (
          <div className="mt-3 space-y-3">
            <button
              type="button"
              onClick={onPredictVisibleSymptom}
              disabled={visibleLoading}
              className="rounded-xl border border-[#0b7a4b] bg-white px-4 py-2 text-xs font-semibold text-[#087d3b] hover:bg-[#effbf4] disabled:opacity-50"
            >
              {visibleLoading ? t("Screening visible symptoms...") : t("Analyze Visible Leaf Symptoms")}
            </button>
            {visibleError && (
              <p role="alert" className="text-xs text-red-600">{t(visibleError)}</p>
            )}
            {visibleSymptom && (
              <div className="rounded-lg border border-[#ccebd8] bg-[#f7fcf8] p-3 text-xs">
                <p className="font-bold text-[#087d3b]">
                  {t(formatLabel(visibleSymptom.displayPrediction || visibleSymptom.prediction))} (
                  {((visibleSymptom.confidenceScore || 0) * 100).toFixed(1)}%{" "}
                  {visibleSymptom.scoresCalibrated ? t("Calibrated") : t("Uncalibrated")})
                </p>
                {visibleSymptom.caveat && (
                  <p className="mt-1 text-[#546f84]">{t(visibleSymptom.caveat)}</p>
                )}
                {onExplainVisibleGradcam && (
                  <button
                    type="button"
                    onClick={onExplainVisibleGradcam}
                    disabled={visibleExplaining}
                    className="mt-2 rounded-lg border border-[#d8e4ed] bg-white px-3 py-1.5 font-semibold text-[#38556e] hover:bg-[#f4f8fb] disabled:opacity-50"
                  >
                    {visibleExplaining ? t("Generating Grad-CAM...") : t("Grad-CAM on Leaf Symptom")}
                  </button>
                )}
                {visibleGradcam?.overlayPngBase64 && (
                  <div className="mt-2">
                    <Image
                      src={`data:image/png;base64,${visibleGradcam.overlayPngBase64}`}
                      alt={t("Visible plant symptom Grad-CAM overlay")}
                      width={280}
                      height={210}
                      unoptimized
                      className="h-36 w-full max-w-xs rounded-lg border border-[#dce8f0] object-cover"
                    />
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  );
}

export function ImagePreprocessingComparisonPanel({
  comparison,
  fallbackPreview,
  t,
}) {
  if (!comparison && !fallbackPreview) {
    return null;
  }

  if (!comparison) {
    return (
      <div className="mt-6">
        <h3 className="mb-3 font-semibold text-[#193c59]">{t("Processed Soil Image")}</h3>
        <Image
          src={fallbackPreview}
          alt={t("OpenCV processed soil image")}
          width={640}
          height={480}
          unoptimized
          className="w-full max-w-md rounded-2xl border border-[#dce8f0] shadow-sm"
        />
        <p className="mt-2 text-sm font-medium text-[#087d3b]">
          {t("Image preprocessing completed successfully.")}
        </p>
      </div>
    );
  }

  const confPct = ((comparison.segmentationConfidence ?? 0) * 100).toFixed(1);
  const views = [
    { key: "original", label: "1. Original Image", src: comparison.originalDataUrl },
    { key: "mask", label: "2. Segmentation Mask", src: comparison.maskDataUrl },
    { key: "bgRemoved", label: "3. Soil Region Isolated", src: comparison.backgroundRemovedDataUrl },
    { key: "processed", label: "4. Final Processed", src: comparison.processedDataUrl },
  ].filter((item) => Boolean(item.src));

  return (
    <div className="mt-6 rounded-2xl border border-[#dce8f0] bg-[#f8fbfd] p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h3 className="font-semibold text-[#193c59]">
            {t("Adaptive Image Preprocessing & Segmentation")}
          </h3>
          <p className="mt-1 text-xs text-[#718397]">
            {t("Method")}: {comparison.segmentationMethod} · {t("Foreground ratio")}:{" "}
            {(((comparison.metrics?.foregroundRatio ?? 1) * 100)).toFixed(1)}%
            {comparison.quality?.resolution ? ` · ${comparison.quality.resolution}` : ""}
            {typeof comparison.quality?.blurScore === "number"
              ? ` · ${t("Sharpness")}: ${comparison.quality.blurScore}`
              : ""}
            {comparison.quality?.exposureStatus
              ? ` · ${t("Exposure")}: ${comparison.quality.exposureStatus}`
              : ""}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={`rounded-full px-3 py-1 text-xs font-semibold ${
              comparison.lowConfidenceFallback
                ? "bg-[#fff4dd] text-[#986500]"
                : "bg-[#e8f9e9] text-[#087d3b]"
            }`}
          >
            {t("Segmentation confidence")}: {confPct}%
          </span>
          <span className="rounded-full bg-[#edf2f7] px-3 py-1 text-xs font-semibold text-[#38556e]">
            {comparison.backgroundRemoved ? t("Background Removed") : t("Full Soil Preserved")}
          </span>
        </div>
      </div>

      {Array.isArray(comparison.quality?.warnings) &&
        comparison.quality.warnings.length > 0 && (
          <ul className="mt-3 list-disc space-y-1 rounded-xl border border-amber-200 bg-amber-50/70 px-7 py-2.5 text-xs text-amber-800">
            {comparison.quality.warnings.map((warning) => (
              <li key={warning}>{t(warning)}</li>
            ))}
          </ul>
        )}

      <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {views.map((view) => (
          <div key={view.key} className="rounded-xl border border-[#dce8f0] bg-white p-2.5">
            <p className="mb-1.5 text-xs font-semibold text-[#38556e]">{t(view.label)}</p>
            <Image
              src={view.src}
              alt={t(view.label)}
              width={320}
              height={240}
              unoptimized
              className="h-40 w-full rounded-lg border border-[#e5edf3] object-cover"
            />
          </div>
        ))}
      </div>

      {comparison.fallbackReason && (
        <p className="mt-3 text-xs leading-5 text-[#546f84]">
          {t(comparison.fallbackReason)}
        </p>
      )}
    </div>
  );
}

export function SoilImageResultPanel({
  classification,
  gradcam,
  explaining,
  gradcamError,
  onExplain,
  soilTextureAvailable,
  visibleDeficiencyAvailable,
  visibleSymptom,
  visibleLoading,
  visibleError,
  onPredictVisibleSymptom,
  visibleGradcam,
  visibleExplaining,
  onExplainVisibleGradcam,
  t,
}) {
  const secondaryTasks = (
    <SecondaryImageTasks
      soilTextureAvailable={soilTextureAvailable}
      visibleDeficiencyAvailable={visibleDeficiencyAvailable}
      visibleSymptom={visibleSymptom}
      visibleLoading={visibleLoading}
      visibleError={visibleError}
      onPredictVisibleSymptom={onPredictVisibleSymptom}
      visibleGradcam={visibleGradcam}
      visibleExplaining={visibleExplaining}
      onExplainVisibleGradcam={onExplainVisibleGradcam}
      t={t}
    />
  );

  if (!classification) {
    return secondaryTasks;
  }

  const top3 =
    Array.isArray(classification.top3) && classification.top3.length > 0
      ? classification.top3
      : Object.entries(classification.scores || {})
          .sort((a, b) => b[1] - a[1])
          .slice(0, 3)
          .map(([label, confidence]) => ({ label, confidence }));

  const confidencePct = (
    (classification.confidenceScore ??
      classification.scores?.[classification.prediction] ??
      0) * 100
  ).toFixed(1);

  return (
    <div className="mt-4 space-y-4">
      <div
        role="status"
        className={`rounded-xl border p-4 ${
          classification.isUncertain
            ? "border-amber-200 bg-amber-50/70"
            : "border-[#ccebd8] bg-white"
        }`}
      >
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <p className="text-sm font-medium text-[#718397]">{t("Predicted soil type")}</p>
            <p
              className={`mt-1 text-2xl font-bold ${
                classification.isUncertain ? "text-[#986500]" : "text-[#087d3b]"
              }`}
            >
              {t(formatLabel(classification.displayPrediction || classification.prediction))}
            </p>
            {classification.isUncertain && (
              <p className="mt-1 text-xs font-medium text-[#986500]">
                {t("Low confidence below uncertainty threshold")} (
                {Math.round((classification.uncertaintyThreshold ?? 0.45) * 100)}%).{" "}
                {t("Closest dataset candidate")}: {t(formatLabel(classification.prediction))} ({confidencePct}%).
              </p>
            )}
          </div>
          <span
            className={`rounded-full px-3 py-1 text-xs font-semibold ${
              classification.isUncertain
                ? "bg-amber-100 text-amber-800"
                : "bg-[#e8f9e9] text-[#087d3b]"
            }`}
          >
            {confidencePct}% {classification.scoresCalibrated ? t("Calibrated") : t("Uncalibrated")}
          </span>
        </div>

        <p className="mt-2 text-xs text-[#718397]">
          {t("Model")}: {classification.modelName || t("Unknown")}
          {classification.modelVersion ? ` · ${t("Model version")}: ${classification.modelVersion}` : ""}
        </p>

        {top3.length > 0 && (
          <div className="mt-4">
            <p className="text-sm font-semibold text-[#38556e]">{t("Top-3 soil predictions")}</p>
            <div className="mt-2 space-y-2.5">
              {top3.map((item, idx) => {
                const pct = Math.max(0, Math.min(100, item.confidence * 100));
                return (
                  <div key={item.label} className="space-y-1">
                    <div className="flex items-center justify-between text-sm text-[#38556e]">
                      <span className="font-medium">
                        {idx + 1}. {t(formatLabel(item.label))}
                      </span>
                      <span className="font-semibold">{pct.toFixed(1)}%</span>
                    </div>
                    <div className="h-2 w-full overflow-hidden rounded-full bg-[#e6eff5]">
                      <div
                        className={`h-full rounded-full ${
                          idx === 0 ? "bg-gradient-to-r from-[#075fd9] to-[#087d3b]" : "bg-[#8ab5cf]"
                        }`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        )}

        <p className="mt-3 text-xs leading-5 text-[#718397]">
          {t("This is an experimental dataset-based prediction, not a laboratory soil test or certified agronomic advice.")}
        </p>

        <button
          type="button"
          onClick={onExplain}
          disabled={explaining}
          className="mt-3 rounded-xl border border-[#d8e4ed] bg-white px-4 py-2 text-sm font-semibold text-[#38556e] hover:bg-[#f4f8fb] disabled:opacity-50"
        >
          {explaining
            ? t("Generating Grad-CAM explanation...")
            : t("Explain this prediction with Grad-CAM")}
        </button>

        {gradcamError && (
          <p role="alert" className="mt-3 text-sm text-red-600">
            {t(gradcamError)}
          </p>
        )}

        {gradcam && (
          <div className="mt-4 space-y-3 border-t border-[#e5edf3] pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-sm font-semibold text-[#193c59]">
                {t("Grad-CAM Visual Explainability")}
              </p>
              {gradcam.targetLayer && (
                <span className="rounded-full bg-[#eef5fa] px-2.5 py-1 text-xs font-medium text-[#41617b]">
                  {t("Conv layer")}: {gradcam.targetLayer}
                </span>
              )}
            </div>
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {gradcam.originalPngBase64 && (
                <div>
                  <p className="mb-1.5 text-xs font-semibold text-[#546f84]">{t("Model Input Image")}</p>
                  <Image
                    src={`data:image/png;base64,${gradcam.originalPngBase64}`}
                    alt={t("Preprocessed model input image")}
                    width={400}
                    height={300}
                    unoptimized
                    className="h-52 w-full rounded-xl border border-[#dce8f0] object-cover"
                  />
                </div>
              )}
              {gradcam.heatmapPngBase64 && (
                <div>
                  <p className="mb-1.5 text-xs font-semibold text-[#546f84]">{t("Grad-CAM Heatmap")}</p>
                  <Image
                    src={`data:image/png;base64,${gradcam.heatmapPngBase64}`}
                    alt={t("Grad-CAM spatial activation heatmap")}
                    width={400}
                    height={300}
                    unoptimized
                    className="h-52 w-full rounded-xl border border-[#dce8f0] object-cover"
                  />
                </div>
              )}
              <div>
                <p className="mb-1.5 text-xs font-semibold text-[#546f84]">{t("Heatmap Overlay")}</p>
                <Image
                  src={`data:image/png;base64,${gradcam.overlayPngBase64 || gradcam.gradcamPngBase64}`}
                  alt={t("Grad-CAM heatmap overlay on soil image")}
                  width={400}
                  height={300}
                  unoptimized
                  className="h-52 w-full rounded-xl border border-[#dce8f0] object-cover"
                />
              </div>
            </div>
            <p className="text-xs leading-5 text-[#718397]">
              {t("Grad-CAM highlights image regions that influenced the predicted soil class. It does not measure nutrients or explain laboratory values.")}
            </p>
          </div>
        )}
      </div>

      {secondaryTasks}
    </div>
  );
}

export function ShapExplanationPanel({
  shapData,
  shapLoading,
  shapError,
  available,
  unavailableReason,
  globalImportance,
  onExplainShap,
  t,
}) {
  const effectiveShap = shapData?.available === false ? null : shapData;
  const contributions = effectiveShap?.contributions || [];
  const maxAbs = Math.max(1e-6, ...contributions.map((item) => Math.abs(item.contribution || 0)));

  return (
    <div className="mt-4 rounded-2xl border border-[#dce8f0] bg-white p-4 sm:p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h4 className="font-semibold text-[#193c59]">{t("SHAP Feature Contributions")}</h4>
          <p className="mt-1 text-xs leading-5 text-[#718397]">
            {available
              ? t("Per-sample TreeExplainer contributions showing how each soil measurement pushes the prediction higher or lower.")
              : t(
                  unavailableReason ||
                    "A verified SHAP explanation cannot be generated because no gradient-boosted classifier has been trained on verified deficiency labels."
                )}
          </p>
        </div>
        <button
          type="button"
          onClick={onExplainShap}
          disabled={!available || shapLoading}
          className="rounded-xl border border-[#d8e4ed] bg-white px-4 py-2 text-sm font-semibold text-[#38556e] hover:bg-[#f4f8fb] disabled:cursor-not-allowed disabled:opacity-50"
        >
          {shapLoading ? t("Computing SHAP values...") : t("Explain with SHAP")}
        </button>
      </div>

      {shapError && (
        <p role="alert" className="mt-3 text-sm text-red-600">
          {t(shapError)}
        </p>
      )}

      {effectiveShap && contributions.length > 0 && (
        <div className="mt-4 space-y-3 border-t border-[#e7eff4] pt-4">
          <div className="flex flex-wrap gap-4 text-xs text-[#546f84]">
            <span>
              <strong>{t("Predicted class")}:</strong> {effectiveShap.predictedClass}
            </span>
            {typeof effectiveShap.baseValue === "number" && (
              <span>
                <strong>{t("SHAP base value")}:</strong> {effectiveShap.baseValue.toFixed(4)}
              </span>
            )}
            <span>
              <strong>{t("Explainer")}:</strong> {effectiveShap.method || "TreeExplainer"}
            </span>
          </div>
          <div className="space-y-2.5">
            {contributions.map((item) => {
              const positive = item.contribution >= 0;
              const widthPct = Math.min(100, (Math.abs(item.contribution) / maxAbs) * 100);
              return (
                <div key={item.feature} className="grid grid-cols-[1fr_2fr_auto] items-center gap-3 text-xs">
                  <div className="truncate font-medium text-[#29465e]">
                    {item.feature} ({item.value}) · {t(item.direction || (positive ? "positive" : "negative"))}
                  </div>
                  <div className="h-2.5 w-full overflow-hidden rounded-full bg-[#eef4f8]">
                    <div
                      className={`h-full rounded-full ${positive ? "bg-[#087d3b]" : "bg-[#d9534f]"}`}
                      style={{ width: `${widthPct}%` }}
                    />
                  </div>
                  <span className={`font-mono font-semibold ${positive ? "text-[#087d3b]" : "text-red-700"}`}>
                    {positive ? "+" : ""}
                    {item.contribution.toFixed(4)}
                  </span>
                </div>
              );
            })}
          </div>
          {Array.isArray(globalImportance) && globalImportance.length > 0 && (
            <div className="border-t border-[#eef4f8] pt-3">
              <p className="text-xs font-semibold text-[#546f84]">
                {t("Global SHAP Feature Importance (held-out test set)")}
              </p>
              <div className="mt-2 flex flex-wrap gap-2">
                {globalImportance.slice(0, 6).map((item) => (
                  <span
                    key={item.feature}
                    className="rounded-lg border border-[#e5edf3] bg-[#f8fbfd] px-2.5 py-1 text-xs text-[#29465e]"
                  >
                    #{item.rank} {item.feature}: {Number(item.meanAbsShap).toFixed(4)}
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export function HybridPredictionPanel({
  hybridResult,
  hybridLoading,
  hybridError,
  onRunHybrid,
  canRun,
  t,
}) {
  return (
    <section className="rounded-3xl border border-[#e0eaf2] bg-white p-5 shadow-[0_16px_40px_-32px_rgba(16,42,67,0.42)] sm:p-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-[#193c59]">{t("3. Hybrid Multimodal & Availability Overview")}</h2>
          <p className="mt-1 text-sm text-[#718397]">
            {t("Combines soil image inference, structured laboratory analysis, and late-fusion status when paired training data is available.")}
          </p>
        </div>
        <button
          type="button"
          onClick={onRunHybrid}
          disabled={hybridLoading || !canRun}
          className="rounded-xl bg-gradient-to-r from-[#075fd9] to-[#087d3b] px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:brightness-110 disabled:cursor-not-allowed disabled:from-gray-400 disabled:to-gray-500"
        >
          {hybridLoading ? t("Running multimodal analysis...") : t("Run Hybrid Multimodal Analysis")}
        </button>
      </div>

      {hybridError && (
        <p role="alert" className="mt-3 text-sm text-red-600">
          {t(hybridError)}
        </p>
      )}

      {hybridResult && (
        <div className="mt-5 space-y-5">
          <div className="grid gap-4 md:grid-cols-3">
            <article className="rounded-2xl border border-[#dce8f0] bg-[#f8fbfd] p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-[#546f84]">
                {t("Image Modality")}
              </p>
              {hybridResult.imageResults?.available ? (
                <>
                  <p className="mt-2 text-lg font-bold text-[#087d3b]">
                    {t(formatLabel(hybridResult.imageResults.displayPrediction || hybridResult.imageResults.prediction))}
                  </p>
                  <p className="mt-1 text-xs text-[#718397]">
                    {t("Confidence")}: {((hybridResult.imageResults.confidenceScore || 0) * 100).toFixed(1)}%
                  </p>
                </>
              ) : (
                <p className="mt-2 text-sm text-[#718397]">
                  {hybridResult.imageResults?.reason || t("No soil image submitted or image model unavailable.")}
                </p>
              )}
            </article>

            <article className="rounded-2xl border border-[#dce8f0] bg-[#f8fbfd] p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-[#546f84]">
                {t("Structured Modality")}
              </p>
              {hybridResult.structuredResults?.mlAvailable ? (
                <>
                  <p className="mt-2 text-lg font-bold text-[#087d3b]">
                    {hybridResult.structuredResults.mlPrediction?.prediction}
                  </p>
                  <p className="mt-1 text-xs text-[#718397]">
                    {t("ML Confidence")}: {((hybridResult.structuredResults.mlPrediction?.confidenceScore || 0) * 100).toFixed(1)}%
                  </p>
                </>
              ) : (
                <>
                  <p className="mt-2 text-base font-bold text-[#193c59]">
                    {t(hybridResult.structuredResults?.ruleBasedScreening?.ruleBasedCategory || "Rule-based screening only")}
                  </p>
                  <p className="mt-1 text-xs text-[#718397]">
                    {hybridResult.structuredResults?.mlReason || t("Trained deficiency classifier unavailable.")}
                  </p>
                </>
              )}
            </article>

            <article className="rounded-2xl border border-[#dce8f0] bg-[#f8fbfd] p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-[#546f84]">
                {t("Late-Fusion Output")}
              </p>
              {hybridResult.fusionResults?.available ? (
                <>
                  <p className="mt-2 text-lg font-bold text-[#087d3b]">
                    {hybridResult.fusionResults.prediction}
                  </p>
                  <p className="mt-1 text-xs text-[#718397]">
                    {t("Fusion confidence")}: {((hybridResult.fusionResults.confidenceScore || 0) * 100).toFixed(1)}%
                  </p>
                  {hybridResult.fusionResults.summary && (
                    <p className="mt-1.5 text-xs leading-5 text-[#29465e]">
                      {hybridResult.fusionResults.summary}
                    </p>
                  )}
                  {hybridResult.fusionResults.modalityWeights && (
                    <p className="mt-1 text-[11px] font-medium text-[#38556e]">
                      {t("Modality weights")}: {t("Image")}{" "}
                      {(hybridResult.fusionResults.modalityWeights.image * 100).toFixed(0)}% ·{" "}
                      {t("Structured")}{" "}
                      {(hybridResult.fusionResults.modalityWeights.structured * 100).toFixed(0)}%
                    </p>
                  )}
                  {Array.isArray(hybridResult.fusionResults.qualityNotes) &&
                    hybridResult.fusionResults.qualityNotes.length > 0 && (
                      <ul className="mt-1.5 list-disc space-y-0.5 pl-4 text-[11px] text-[#986500]">
                        {hybridResult.fusionResults.qualityNotes.map((note) => (
                          <li key={note}>{note}</li>
                        ))}
                      </ul>
                    )}
                  {hybridResult.fusionResults.note && (
                    <p className="mt-1 text-[11px] leading-4 text-[#718397]">
                      {hybridResult.fusionResults.note}
                    </p>
                  )}
                </>
              ) : (
                <>
                  <p className="mt-2 text-sm font-semibold text-[#986500]">{t("Fusion Model Unavailable")}</p>
                  <p className="mt-1 text-xs leading-5 text-[#718397]">
                    {hybridResult.fusionResults?.reason ||
                      t("No paired image + lab dataset with shared sample IDs is configured.")}
                  </p>
                </>
              )}
            </article>
          </div>

          {hybridResult.modelAvailability && (
            <div className="flex flex-wrap gap-2">
              {Object.entries(hybridResult.modelAvailability).map(([key, isAvail]) => (
                <span
                  key={key}
                  className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
                    isAvail ? "bg-[#e8f9e9] text-[#087d3b]" : "bg-[#edf2f7] text-[#546f84]"
                  }`}
                >
                  <span className={`h-1.5 w-1.5 rounded-full ${isAvail ? "bg-[#27c548]" : "bg-[#94a3b8]"}`} />
                  {key}: {isAvail ? t("Ready") : t("Unavailable")}
                </span>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}

export function SoilHealthDashboardPanel({ healthData, healthLoading, healthError, onAssessHealth, t }) {
  return (
    <section className="rounded-3xl border border-[#e0eaf2] bg-white p-5 shadow-[0_16px_40px_-32px_rgba(16,42,67,0.42)] sm:p-8">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h2 className="text-xl font-semibold text-[#193c59]">{t("4. Soil Health & Degradation Risk Dashboard")}</h2>
          <p className="mt-1 text-sm text-[#718397]">
            {t("Transparent scoring across measured soil indicators. Missing measurements are never treated as normal.")}
          </p>
        </div>
        <button
          type="button"
          onClick={onAssessHealth}
          disabled={healthLoading}
          className="rounded-xl border border-[#0b7a4b] bg-white px-5 py-3 text-sm font-semibold text-[#087d3b] transition hover:bg-[#effbf4] disabled:opacity-50"
        >
          {healthLoading ? t("Calculating soil health...") : t("Calculate Soil Health & Risk")}
        </button>
      </div>

      {healthError && (
        <p role="alert" className="mt-3 text-sm text-red-600">
          {t(healthError)}
        </p>
      )}

      {healthData && (
        <div className="mt-5 space-y-5">
          <div className="grid gap-4 md:grid-cols-3">
            <div className="rounded-2xl border border-[#ccebd8] bg-[#f7fcf8] p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-[#546f84]">
                {t("Soil Health Score")}
              </p>
              <p className="mt-2 text-3xl font-bold text-[#087d3b]">
                {healthData.soilHealthScore} <span className="text-base font-normal text-[#718397]">/ 100</span>
              </p>
              <span className={`mt-2 inline-block rounded-full px-2.5 py-1 text-xs font-semibold ${statusBadgeClass(healthData.soilQualityCategory)}`}>
                {t(healthData.soilQualityCategory)}
              </span>
              {healthData.predictionConfidence && (
                <p className="mt-1.5 text-[11px] text-[#546f84]">
                  {t("Assessment confidence")}: {(healthData.predictionConfidence.completenessRatio * 100).toFixed(0)}% ({t(healthData.predictionConfidence.confidenceLevel)})
                </p>
              )}
            </div>

            <div className="rounded-2xl border border-[#dce8f0] bg-[#f8fbfd] p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-[#546f84]">
                {t("Degradation Risk Index")}
              </p>
              <p className="mt-2 text-3xl font-bold text-[#193c59]">
                {healthData.degradationRiskIndex} <span className="text-base font-normal text-[#718397]">/ 100</span>
              </p>
              <span className={`mt-2 inline-block rounded-full px-2.5 py-1 text-xs font-semibold ${statusBadgeClass(healthData.degradationRiskCategory)}`}>
                {t(healthData.degradationRiskCategory)}
              </span>
              <p className="mt-1.5 text-[11px] text-[#718397]">
                {healthData.degradationRiskMethod} ({t("provisional rule-based")})
              </p>
            </div>

            <div className="rounded-2xl border border-[#dce8f0] bg-[#f8fbfd] p-4">
              <p className="text-xs font-semibold uppercase tracking-wide text-[#546f84]">
                {t("Nutrient Deficiency Diagnosis")}
              </p>
              <p className="mt-2 text-lg font-bold text-[#193c59]">
                {t(healthData.nutrientDeficiencyDiagnosis?.ruleBasedCategory || "Not assessed")}
              </p>
              <p className="mt-1 text-xs text-[#718397]">
                {healthData.nutrientDeficiencyDiagnosis?.mlModelUsed
                  ? `${t("ML Diagnosis")}: ${healthData.nutrientDeficiencyDiagnosis.mlPrediction?.prediction}`
                  : t("Source: Rule-based provisional cutoffs (trained ML model unavailable)")}
              </p>
            </div>
          </div>

          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {(healthData.factorBreakdown || []).map((item) => (
              <div key={item.parameter} className="rounded-xl border border-[#e5edf3] bg-[#fbfdff] p-3.5">
                <div className="flex items-center justify-between gap-2">
                  <p className="text-xs font-semibold text-[#38556e]">{t(item.label)}</p>
                  <span className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${statusBadgeClass(item.status)}`}>
                    {t(item.status)}
                  </span>
                </div>
                <p className="mt-1.5 text-lg font-bold text-[#193c59]">
                  {item.measuredValue !== null ? `${item.measuredValue} ${item.unit}` : t("Not Measured")}
                </p>
                <p className="mt-1 text-xs leading-4 text-[#718397]">{item.reason}</p>
              </div>
            ))}
          </div>

          <div className="rounded-2xl border border-[#ccefd3] bg-gradient-to-r from-[#effbff] to-[#f1ffed] p-4">
            <p className="mb-2 text-sm font-semibold text-[#193c59]">{t("Actionable Recommendations")}</p>
            <ul className="list-disc space-y-1.5 pl-5 text-sm text-[#355b4a]">
              {(healthData.recommendations || []).map((rec) => (
                <li key={rec}>{t(rec)}</li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </section>
  );
}