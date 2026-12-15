"use client";

import Image from "next/image";
import { useEffect, useState } from "react";
import { useReports } from "@/hooks/useReports";
import { useLanguage } from "@/components/LanguageProvider";

const parameterLabels = {
  nitrogen: "Nitrogen (N)",
  phosphorus: "Phosphorus (P)",
  potassium: "Potassium (K)",
  ph: "Soil pH",
  moisture: "Moisture",
  temperature: "Temperature",
  organicMatter: "Organic Matter",
  ec: "Electrical Conductivity (EC)",
  soilType: "Soil Type",
};

export default function ReportsPage() {
  const { language, t } = useLanguage();
  const [page, setPage] = useState(1);
  const [farmFilter, setFarmFilter] = useState("");
  const [fieldFilter, setFieldFilter] = useState("");
  const [filters, setFilters] = useState({ farmName: "", fieldName: "" });
  const [trend, setTrend] = useState(null);
  const { reports, hasMore, loading, error } = useReports({
    page,
    ...filters,
  });

  function handleFilter(event) {
    event.preventDefault();
    setPage(1);
    setFilters({ farmName: farmFilter, fieldName: fieldFilter });
  }

  useEffect(() => {
    if (!filters.farmName || !filters.fieldName) {
      return undefined;
    }
    const controller = new AbortController();
    fetch(`/api/trends?farm=${encodeURIComponent(filters.farmName)}&field=${encodeURIComponent(filters.fieldName)}`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error);
        setTrend(payload);
      })
      .catch((loadError) => {
        if (loadError.name !== "AbortError") setTrend(null);
      });
    return () => controller.abort();
  }, [filters]);

  return (
    <main className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
        <p className="mb-2 text-xs font-bold tracking-[0.18em] text-[#078746]">
          {t("FIELD HISTORY")}
        </p>
        <h1 className="mb-2 text-3xl font-bold tracking-tight text-[#173b5b] sm:text-4xl">
          {t("Soil Analysis Reports")}
        </h1>
        <p className="text-sm text-[#718397] sm:text-base">
          {t("View historical soil measurements for each farm field.")}
        </p>
        </div>
        <span className="inline-flex items-center gap-2 rounded-full border border-[#d6eee0] bg-white px-3.5 py-2 text-xs font-semibold text-[#41617b] shadow-sm">
          <span className="h-2 w-2 rounded-full bg-[#27c548]" />
          {t("Saved field records")}
        </span>
        <button type="button" onClick={() => window.print()} className="inline-flex items-center rounded-xl border border-[#d8e4ed] bg-white px-4 py-2.5 text-sm font-semibold text-[#38556e] shadow-sm">
          {t("Download or print PDF")}
        </button>
      </div>

      <form
        onSubmit={handleFilter}
        className="grid grid-cols-1 gap-4 rounded-3xl border border-[#e0eaf2] bg-white p-5 shadow-[0_12px_30px_-24px_rgba(16,42,67,0.36)] sm:grid-cols-[1fr_1fr_auto] sm:p-6"
      >
        <label className="text-sm font-semibold text-[#38556e]">
          {t("Farm")}
          <input
            value={farmFilter}
            maxLength={100}
            onChange={(event) => setFarmFilter(event.target.value)}
            placeholder={t("Search farm name")}
            className="mt-2 w-full rounded-xl border border-[#d8e4ed] bg-[#fbfdff] px-3.5 py-2.5 font-normal text-[#193449] outline-none transition placeholder:text-[#a0adba] focus:border-[#00aeca] focus:ring-4 focus:ring-[#00aeca]/15"
          />
        </label>
        <label className="text-sm font-semibold text-[#38556e]">
          {t("Field")}
          <input
            value={fieldFilter}
            maxLength={100}
            onChange={(event) => setFieldFilter(event.target.value)}
            placeholder={t("Search field name")}
            className="mt-2 w-full rounded-xl border border-[#d8e4ed] bg-[#fbfdff] px-3.5 py-2.5 font-normal text-[#193449] outline-none transition placeholder:text-[#a0adba] focus:border-[#00aeca] focus:ring-4 focus:ring-[#00aeca]/15"
          />
        </label>
        <button
          type="submit"
          className="self-end rounded-xl bg-gradient-to-r from-[#075fd9] to-[#087d3b] px-5 py-2.5 font-semibold text-white shadow-sm transition hover:brightness-110"
        >
          {t("Filter reports")}
        </button>
      </form>

      {trend && (
        <section className="rounded-3xl border border-[#e0eaf2] bg-white p-5 sm:p-6">
          <h2 className="text-lg font-semibold text-[#193c59]">{t("Field soil trends")}</h2>
          {trend.insufficientHistory ? (
            <p className="mt-3 text-sm text-[#718397]">{t("At least two analyses are needed to show soil degradation trends.")}</p>
          ) : (
            <div className="mt-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {[
                ["nitrogen", "Nitrogen (N)", "mg/kg"],
                ["phosphorus", "Phosphorus (P)", "mg/kg"],
                ["potassium", "Potassium (K)", "mg/kg"],
                ["ph", "Soil pH", "pH"],
                ["moisture", "Moisture", "%"],
                ["organicMatter", "Organic Matter", "%"],
              ].map(([key, label, unit]) => {
                const values = trend.records.map((record) => Number(record[key]));
                const change = values.at(-1) - values[0];
                return (
                  <article key={key} className="rounded-xl border border-[#e1edf2] p-4">
                    <p className="text-xs text-[#718397]">{t(label)}</p>
                    <p className="mt-2 text-lg font-bold text-[#29465e]">{values[0]} → {values.at(-1)} {unit}</p>
                    <p className="mt-1 text-xs text-[#718397]">{change >= 0 ? "+" : ""}{change.toFixed(1)} {t("change")}</p>
                  </article>
                );
              })}
            </div>
          )}
        </section>
      )}

      {error ? (
        <p role="alert" className="rounded-2xl border border-red-100 bg-red-50 p-6 text-red-700">
          {t(error)}
        </p>
      ) : loading ? (
        <div role="status" className="rounded-2xl border border-[#e0eaf2] bg-white p-8 text-center text-[#718397] shadow-sm">
          <p>{t("Loading saved field reports...")}</p>
        </div>
      ) : reports.length === 0 ? (
        <div className="rounded-2xl border border-[#e0eaf2] bg-white p-8 text-center shadow-sm">
          <p className="text-[#718397]">
            {t("No reports available. Complete a soil analysis first.")}
          </p>
        </div>
      ) : (
        <div className="space-y-6">
          {reports.map((report) => (
            <article
              key={report.id}
              className="overflow-hidden rounded-3xl border border-[#e0eaf2] bg-white p-5 shadow-[0_16px_40px_-32px_rgba(16,42,67,0.42)] sm:p-7"
            >
              <div className="mb-5 flex flex-wrap justify-between gap-3">
                <div>
                  <h2 className="text-lg font-bold text-[#193c59]">
                    {report.farmName} / {report.fieldName}
                  </h2>
                  {report.sampleId && (
                    <p className="mt-0.5 text-xs font-semibold text-[#546f84]">
                      {t("Sample ID")}: {report.sampleId}
                    </p>
                  )}
                  <p className="mt-1 text-sm text-[#718397]">
                  {new Date(report.date).toLocaleString(
                    { hi: "hi-IN", kn: "kn-IN", ta: "ta-IN" }[language] ||
                      "en-US"
                  )}
                  </p>
                  <p className="mt-1 text-sm text-[#718397]">
                    {t("Image:")} {report.imageName}
                  </p>
                </div>
                <span className="inline-flex items-center gap-2 rounded-full bg-[#e8f9e9] px-3 py-1.5 text-xs font-semibold text-[#087d3b]">
                  <span className="h-1.5 w-1.5 rounded-full bg-[#28bd4a]" />
                  {t("Analysis Completed")}
                </span>
                <a
                  href={`/api/reports/${report.id}/pdf?lang=${language}`}
                  className="inline-flex items-center rounded-xl border border-[#d8e4ed] px-4 py-2 text-sm font-semibold text-[#38556e] hover:bg-[#f4f8fb]"
                >
                  {t("Download PDF report")}
                </a>
              </div>

              {report.analysis?.imageProcessing?.hasSegmentationMask ? (
                <div className="mb-6 grid gap-3 sm:grid-cols-3">
                  <div className="rounded-2xl border border-[#dce8f0] bg-[#f8fbfd] p-2.5">
                    <p className="mb-1.5 text-xs font-semibold text-[#38556e]">{t("Original Image")}</p>
                    <Image
                      src={`/api/images/${report.id}?variant=original`}
                      alt={`${t("Original soil sample from")} ${report.fieldName}`}
                      width={360}
                      height={270}
                      unoptimized
                      className="h-44 w-full rounded-xl border border-[#e5edf3] object-cover"
                    />
                  </div>
                  <div className="rounded-2xl border border-[#dce8f0] bg-[#f8fbfd] p-2.5">
                    <p className="mb-1.5 text-xs font-semibold text-[#38556e]">
                      {t("Segmentation Mask")}
                      {typeof report.analysis.imageProcessing.segmentationConfidence === "number"
                        ? ` (${(report.analysis.imageProcessing.segmentationConfidence * 100).toFixed(0)}%)`
                        : ""}
                    </p>
                    <Image
                      src={`/api/images/${report.id}?variant=mask`}
                      alt={`${t("Soil segmentation mask from")} ${report.fieldName}`}
                      width={360}
                      height={270}
                      unoptimized
                      className="h-44 w-full rounded-xl border border-[#e5edf3] object-cover"
                    />
                  </div>
                  <div className="rounded-2xl border border-[#dce8f0] bg-[#f8fbfd] p-2.5">
                    <p className="mb-1.5 text-xs font-semibold text-[#38556e]">{t("Final Processed")}</p>
                    <Image
                      src={`/api/images/${report.id}?variant=processed`}
                      alt={`${t("Processed soil sample from")} ${report.fieldName}`}
                      width={360}
                      height={270}
                      unoptimized
                      className="h-44 w-full rounded-xl border border-[#e5edf3] object-cover"
                    />
                  </div>
                </div>
              ) : (
                <Image
                  src={`/api/images/${report.id}?variant=processed`}
                  alt={`${t("Processed soil sample from")} ${report.fieldName}`}
                  width={640}
                  height={480}
                  unoptimized
                  className="mb-6 h-64 w-full max-w-md rounded-2xl border border-[#dce8f0] object-cover shadow-sm"
                />
              )}

              {(report.soilHealth?.soilHealthScore !== null &&
                report.soilHealth?.soilHealthScore !== undefined) ||
              report.mlPredictions?.soilType ? (
                <div className="mb-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  {report.mlPredictions?.soilType && (
                    <div className="rounded-2xl border border-[#dce8f0] bg-[#f8fbfd] p-4">
                      <p className="text-xs font-semibold uppercase tracking-wide text-[#546f84]">
                        {t("Soil Type Prediction")}
                      </p>
                      <p className="mt-1.5 text-lg font-bold text-[#087d3b]">
                        {t(report.mlPredictions.soilType.prediction.replaceAll("_", " "))}
                      </p>
                      <p className="mt-1 text-xs text-[#718397]">
                        {t("Confidence")}:{" "}
                        {((report.mlPredictions.soilType.confidence || 0) * 100).toFixed(1)}%
                        {report.mlPredictions.soilType.isUncertain ? ` · ${t("Uncertain")}` : ""}
                      </p>
                    </div>
                  )}
                  {report.soilHealth?.soilHealthScore !== null &&
                    report.soilHealth?.soilHealthScore !== undefined && (
                      <div className="rounded-2xl border border-[#ccebd8] bg-[#f7fcf8] p-4">
                        <p className="text-xs font-semibold uppercase tracking-wide text-[#546f84]">
                          {t("Soil Health Score")}
                        </p>
                        <p className="mt-1.5 text-lg font-bold text-[#087d3b]">
                          {report.soilHealth.soilHealthScore}/100 ({t(report.soilHealth.soilQualityCategory || "Good")})
                        </p>
                      </div>
                    )}
                  {report.soilHealth?.degradationRiskIndex !== null &&
                    report.soilHealth?.degradationRiskIndex !== undefined && (
                      <div className="rounded-2xl border border-[#dce8f0] bg-[#f8fbfd] p-4">
                        <p className="text-xs font-semibold uppercase tracking-wide text-[#546f84]">
                          {t("Degradation Risk Index")}
                        </p>
                        <p className="mt-1.5 text-lg font-bold text-[#193c59]">
                          {report.soilHealth.degradationRiskIndex}/100 ({t(report.soilHealth.degradationRiskCategory || "Provisional")})
                        </p>
                      </div>
                    )}
                </div>
              ) : null}

              <h3 className="mb-3 font-semibold text-[#193c59]">{t("Soil Parameters")}</h3>
              <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                {Object.entries(report.parameters || {}).map(
                  ([key, value]) => (
                    <div key={key} className="rounded-2xl border border-[#e5edf3] bg-[#f8fbfd] p-4">
                      <p className="text-sm capitalize text-[#718397]">
                        {t(parameterLabels[key] || key.replace(/([A-Z])/g, " $1"))}
                      </p>
                      <p className="mt-2 text-xl font-bold text-[#193c59]">{value}</p>
                    </div>
                  )
                )}
              </div>

              {report.analysis && (
                <>
                  {report.analysis.imageProcessing?.backgroundRemoved ===
                    false && (
                    <p role="status" className="mb-4 rounded-xl border border-amber-200 bg-amber-50 p-3 text-sm text-amber-800">
                      {t("The saved image was color-corrected, but the soil background could not be separated.")}
                    </p>
                  )}
                  {report.analysis.deficiencyScreening?.category && (
                    <div className="mb-6 rounded-2xl border border-[#ccebd8] bg-[#f7fcf8] p-4 sm:p-5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h3 className="font-semibold text-[#193c59]">
                          {t("NPK Deficiency Classification / Screening")}
                        </h3>
                        <span
                          className={`rounded-full px-3 py-1 text-xs font-semibold ${
                            report.mlPredictions?.deficiency?.predictionType === "machine_learning"
                              ? "bg-[#e8f9e9] text-[#087d3b]"
                              : "bg-amber-100 text-amber-800"
                          }`}
                        >
                          {report.mlPredictions?.deficiency?.predictionType === "machine_learning"
                            ? t("Trained ML Model")
                            : t("Rule-Based Screening")}
                        </span>
                      </div>
                      <p className="mt-1 text-xl font-bold text-[#087d3b]">
                        {t(report.mlPredictions?.deficiency?.prediction || report.analysis.deficiencyScreening.category)}
                      </p>
                      <p className="mt-2 text-sm text-[#718397]">
                        {t("Nutrients flagged")}:{" "}
                        {report.analysis.deficiencyScreening.deficientNutrients
                          .map((nutrient) => t(nutrient))
                          .join(", ") || t("None")}
                      </p>
                      {report.mlPredictions?.deficiency?.modelName && (
                        <p className="mt-1 text-xs text-[#546f84]">
                          {t("Model")}: {report.mlPredictions.deficiency.modelName}
                          {typeof report.mlPredictions.deficiency.confidence === "number"
                            ? ` · ${t("Confidence")}: ${(report.mlPredictions.deficiency.confidence * 100).toFixed(1)}%`
                            : ""}
                          {report.mlPredictions?.evaluationStatus
                            ? ` · ${t("Status")}: ${report.mlPredictions.evaluationStatus}`
                            : ""}
                          {report.mlPredictions?.labelProvenance
                            ? ` · ${t("Labels")}: ${report.mlPredictions.labelProvenance}`
                            : ""}
                        </p>
                      )}
                      {report.mlPredictions?.hybrid?.prediction && (
                        <p className="mt-1 text-xs font-medium text-[#193c59]">
                          {t("Hybrid Diagnostic Fusion")}: {t(report.mlPredictions.hybrid.prediction)}
                          {typeof report.mlPredictions.hybrid.confidence === "number"
                            ? ` (${(report.mlPredictions.hybrid.confidence * 100).toFixed(1)}%)`
                            : ""}
                        </p>
                      )}
                      {report.mlPredictions?.shapExplanation?.available &&
                        Array.isArray(report.mlPredictions.shapExplanation.contributions) && (
                          <p className="mt-1 text-xs text-[#546f84]">
                            {t("Top SHAP drivers")}:{" "}
                            {report.mlPredictions.shapExplanation.contributions
                              .slice(0, 3)
                              .map((c) => `${c.feature} (${c.contribution >= 0 ? "+" : ""}${Number(c.contribution).toFixed(3)})`)
                              .join(", ")}
                          </p>
                        )}
                      <p className="mt-2 text-xs leading-5 text-[#718397]">
                        {t("Preliminary mg/kg screening only; verify using the local crop-specific laboratory method before making fertilizer decisions.")}
                      </p>
                    </div>
                  )}
                  <h3 className="mb-3 font-semibold text-[#193c59]">{t("Analysis Results")}</h3>
                  <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {report.analysis.results.map((result) => (
                      <div
                        key={result.name}
                        className="rounded-2xl border border-[#dce8f0] bg-white p-4 shadow-[0_8px_20px_-18px_rgba(16,42,67,0.5)]"
                      >
                        <p className="text-sm text-[#718397]">
                          {t(result.name)}
                        </p>
                        <p className="mt-1 text-lg font-bold text-[#193c59]">
                          {result.value} {result.unit}
                        </p>
                        <p className="mt-2 text-sm">
                          {t("Status:")}{" "}
                          <span className="font-semibold text-[#087d3b]">
                            {t(result.status)}
                          </span>
                        </p>
                      </div>
                    ))}
                  </div>

                  <h3 className="mb-3 font-semibold text-[#193c59]">{t("Recommendations")}</h3>
                  <div className="rounded-2xl border border-[#ccefd3] bg-gradient-to-r from-[#effbff] to-[#f1ffed] p-4">
                    <ul className="list-disc space-y-2 pl-5 text-[#355b4a]">
                      {report.analysis.recommendations.map(
                        (recommendation) => (
                          <li key={recommendation}>{t(recommendation)}</li>
                        )
                      )}
                    </ul>
                  </div>
                </>
              )}
            </article>
          ))}
        </div>
      )}

      {!error && !loading && reports.length > 0 && (
        <nav
          aria-label={t("Report pages")}
          className="flex items-center justify-between rounded-2xl border border-[#e0eaf2] bg-white px-4 py-3 shadow-sm"
        >
          <button
            type="button"
            disabled={page === 1}
            onClick={() => setPage((current) => current - 1)}
            className="rounded-xl border border-[#d8e4ed] px-4 py-2 text-sm font-semibold text-[#38556e] transition hover:bg-[#f4f8fb] disabled:cursor-not-allowed disabled:opacity-40"
          >
            {t("Previous")}
          </button>
          <span className="text-sm font-medium text-[#718397]">{t("Page")} {page}</span>
          <button
            type="button"
            disabled={!hasMore}
            onClick={() => setPage((current) => current + 1)}
            className="rounded-xl border border-[#d8e4ed] px-4 py-2 text-sm font-semibold text-[#38556e] transition hover:bg-[#f4f8fb] disabled:cursor-not-allowed disabled:opacity-40"
          >
            {t("Next")}
          </button>
        </nav>
      )}

      <p className="mt-6 text-xs leading-5 text-[#8192a1]">
        {t("Recommendations are preliminary rule-based screening from entered laboratory values, not image-based AI predictions or certified laboratory advice.")}
      </p>
    </main>
  );
}