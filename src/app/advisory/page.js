"use client";

import { useState } from "react";
import { useLanguage } from "@/components/LanguageProvider";
import { parseSoilParameters, SoilInputError } from "@/lib/soilValidation.mjs";

const fields = [
  ["nitrogen", "Nitrogen (N)", "mg/kg", 0, 10000],
  ["phosphorus", "Phosphorus (P)", "mg/kg", 0, 10000],
  ["potassium", "Potassium (K)", "mg/kg", 0, 10000],
  ["ph", "Soil pH", "pH", 0, 14],
  ["moisture", "Moisture", "%", 0, 100],
  ["temperature", "Temperature", "°C", -20, 100],
  ["organicMatter", "Organic Matter", "%", 0, 100],
];

export default function AdvisoryPage() {
  const { t } = useLanguage();
  const [values, setValues] = useState({
    nitrogen: "", phosphorus: "", potassium: "", ph: "",
    moisture: "", temperature: "", organicMatter: "",
  });
  const [advisory, setAdvisory] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");
    try {
      const parameters = parseSoilParameters(values);
      setLoading(true);
      const response = await fetch("/api/advisory", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ parameters }),
      });
      const payload = await response.json();
      if (!response.ok) throw new Error(payload.error || "Unable to generate advisory.");
      setAdvisory(payload);
    } catch (submitError) {
      setAdvisory(null);
      setError(submitError instanceof SoilInputError ? submitError.message : submitError.message);
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="mx-auto max-w-6xl space-y-6">
      <div>
        <p className="text-xs font-bold tracking-[0.18em] text-[#078746]">{t("INTELLIGENT ADVISORY")}</p>
        <h1 className="mt-2 text-3xl font-bold text-[#173b5b]">{t("Crop & Fertilizer")}</h1>
        <p className="mt-2 text-sm text-[#718397]">{t("Use laboratory values for crop suitability and nutrient guidance.")}</p>
        <p className="mt-2 text-xs leading-5 text-[#8192a1]">{t("Crop rules and soil-health cutoffs are preliminary heuristics, not locally validated agronomic advice or a probability. Confirm decisions with an agricultural extension professional.")}</p>
      </div>
      <form onSubmit={handleSubmit} className="rounded-3xl border border-[#e0eaf2] bg-white p-6 shadow-sm">
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {fields.map(([name, label, unit, min, max]) => (
            <label key={name} className="text-sm font-semibold text-[#38556e]">
              {t(label)}
              <div className="mt-2 flex overflow-hidden rounded-xl border border-[#d8e4ed]">
                <input type="number" required min={min} max={max} step="0.1" value={values[name]}
                  onChange={(event) => setValues((current) => ({ ...current, [name]: event.target.value }))}
                  className="w-full px-3 py-2.5 text-[#193449] outline-none" />
                <span className="border-l border-[#e2eaf0] px-3 py-2.5 text-xs text-[#718397]">{unit}</span>
              </div>
            </label>
          ))}
        </div>
        <button disabled={loading} className="mt-5 rounded-xl bg-gradient-to-r from-[#075fd9] to-[#087d3b] px-5 py-3 font-semibold text-white disabled:opacity-50">
          {loading ? t("Generating advisory...") : t("Generate advisory")}
        </button>
        {error && <p role="alert" className="mt-4 text-sm text-red-700">{t(error)}</p>}
      </form>
      {advisory && (
        <div className="grid gap-6 lg:grid-cols-2">
          <section className="rounded-3xl border border-[#e0eaf2] bg-white p-6">
            <h2 className="text-xl font-semibold text-[#193c59]">{t("Soil health")}</h2>
            <p className="mt-3 text-4xl font-bold text-[#087d3b]">{advisory.healthScore}/100</p>
            <p className="mt-1 font-semibold text-[#38556e]">{t(advisory.health)}</p>
            <p className="mt-3 text-xs leading-5 text-[#718397]">{t(advisory.scoreMethod)}</p>
          </section>
          <section className="rounded-3xl border border-[#e0eaf2] bg-white p-6">
            <h2 className="text-xl font-semibold text-[#193c59]">{t("Recommended crops")}</h2>
            <div className="mt-4 space-y-3">
              {advisory.crops.map((crop) => (
                <article key={crop.name} className="rounded-xl border border-[#e1edf2] p-4">
                  <div className="flex justify-between gap-3"><p className="font-semibold text-[#29465e]">{t(crop.name)}</p><p className="text-sm font-bold text-[#087d3b]">{crop.score}% {t("rule match")}</p></div>
                  <p className="mt-2 text-sm text-[#718397]">
                    {t("Matched checks")}:{" "}
                    {crop.matchedChecks.length
                      ? crop.matchedChecks.map((check) => t(check)).join(", ")
                      : t("None")}
                  </p>
                  <p className="mt-1 text-sm text-[#718397]">
                    {t("Checks to review")}:{" "}
                    {crop.unmatchedChecks.length
                      ? crop.unmatchedChecks.map((check) => t(check)).join(", ")
                      : t("None")}
                  </p>
                </article>
              ))}
            </div>
            <p className="mt-3 text-xs leading-5 text-[#8192a1]">{t(advisory.cropScoreMethod)}</p>
          </section>
          <section className="rounded-3xl border border-[#e0eaf2] bg-white p-6 lg:col-span-2">
            <h2 className="text-xl font-semibold text-[#193c59]">{t("Fertilizer and soil improvement")}</h2>
            <div className="mt-4 grid gap-4 md:grid-cols-2">
              {advisory.fertilizers.map((item) => (
                <article key={item.nutrient} className="rounded-xl border border-[#e1edf2] p-4">
                  <p className="font-semibold text-[#29465e]">{t(item.nutrient)}</p>
                  <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-[#718397]">{item.options.map((option) => <li key={option}>{t(option)}</li>)}</ul>
                  <p className="mt-3 text-xs leading-5 text-[#718397]">{t(item.guidance)}</p>
                </article>
              ))}
            </div>
            <p className="mt-4 text-xs leading-5 text-[#8192a1]">{t("Dosage depends on crop, soil-test method and local agricultural guidance. Confirm exact fertilizer rates with a local soil laboratory or agricultural extension officer.")}</p>
          </section>
        </div>
      )}
    </main>
  );
}