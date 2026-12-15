"use client";

import Link from "next/link";
import { useReports } from "@/hooks/useReports";
import { useLanguage } from "@/components/LanguageProvider";

const metrics = [
  {
    title: "Soil samples assessed",
    key: "totalReports",
    detail: "Across all your saved field records",
    icon: "◉",
    tone: "bg-[#e2f5ff] text-[#0869bb]",
  },
  {
    title: "Fields monitored",
    key: "fieldsMonitored",
    detail: "Unique farm fields with saved analyses",
    icon: "⌖",
    tone: "bg-[#e3f5f4] text-[#087d88]",
  },
  {
    title: "Samples to review",
    key: "needsReview",
    detail: "At least one indicator is outside demo ranges",
    icon: "!",
    tone: "bg-[#fff4dd] text-[#986500]",
  },
];

export default function DashboardPage() {
  const { reports, summary, loading, error } = useReports();
  const { language, t } = useLanguage();

  return (
    <div className="mx-auto max-w-7xl space-y-8">
      <section className="relative isolate overflow-hidden rounded-[2rem] bg-[linear-gradient(112deg,#0755d5_0%,#057aa9_54%,#08783b_100%)] px-7 py-9 text-white shadow-[0_24px_70px_-38px_rgba(0,93,177,0.58)] sm:px-10 sm:py-12">
        <div className="pointer-events-none absolute -right-14 -top-32 -z-10 h-80 w-80 rounded-full border border-white/10 sm:right-14 sm:top-[-8rem] sm:h-[30rem] sm:w-[30rem]" />
        <div className="pointer-events-none absolute right-8 top-8 -z-10 h-44 w-44 rounded-full border border-[#6df145]/45 sm:right-32 sm:top-14 sm:h-64 sm:w-64" />
        <div className="pointer-events-none absolute right-12 top-2 -z-10 h-52 w-52 rounded-full bg-[#4df13e]/30 blur-3xl sm:right-32 sm:top-6 sm:h-72 sm:w-72" />
        <div className="pointer-events-none absolute bottom-0 left-1/4 -z-10 h-48 w-48 rounded-full bg-[#00d9eb]/25 blur-3xl sm:h-72 sm:w-72" />

        <div className="max-w-2xl">
          <div className="mb-5 inline-flex items-center gap-2 rounded-full border border-white/20 bg-white/10 px-3 py-1.5 text-xs font-semibold tracking-[0.16em] text-[#baffd1]">
            <span className="h-1.5 w-1.5 rounded-full bg-[#70f64c]" />
            {t("YOUR FIELD, IN FOCUS")}
          </div>
          <h1 className="max-w-xl text-3xl font-semibold leading-tight tracking-[-0.04em] sm:text-5xl">
            {t("Grow with a clearer picture of your soil.")}
          </h1>
          <p className="mt-4 max-w-lg text-sm leading-6 text-[#d3dfd8] sm:text-base">
            {t("Track nutrient assessments, understand field health, and keep your crop advisory close at hand.")}
          </p>
          <Link
            href="/analysis"
            className="mt-7 inline-flex items-center gap-3 rounded-xl bg-gradient-to-r from-[#53e5f4] to-[#8bf044] px-5 py-3.5 text-sm font-semibold text-[#07384e] shadow-[0_8px_24px_-12px_rgba(94,247,119,0.75)] transition hover:brightness-105 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#65f36a]"
          >
            {t("Start a soil analysis")}
            <span aria-hidden="true">→</span>
          </Link>
        </div>

        <div className="absolute bottom-9 right-10 hidden h-36 w-36 items-center justify-center rounded-full border border-white/15 bg-white/[0.04] lg:flex">
          <div className="flex h-24 w-24 items-center justify-center rounded-full border border-[#76ef4c]/65 text-5xl text-[#76ef4c]">
            <span aria-hidden="true">✳</span>
          </div>
        </div>
      </section>

      <section aria-label={t("Soil analysis overview")} className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {metrics.map((metric) => (
          <article
            key={metric.key}
            className="rounded-2xl border border-[#e0eaf2] bg-white p-5 shadow-[0_12px_30px_-24px_rgba(16,42,67,0.36)] transition duration-200 hover:-translate-y-0.5 hover:shadow-[0_18px_36px_-26px_rgba(16,42,67,0.42)] sm:p-6"
          >
            <div className="flex items-start justify-between">
              <div>
                <p className="text-sm font-medium text-[#687d90]">
                  {t(metric.title)}
                </p>
                <p className="mt-4 text-4xl font-semibold tracking-tight text-[#173b5b]">
                  {loading ? "—" : summary[metric.key]}
                </p>
              </div>
              <span
                className={`flex h-11 w-11 items-center justify-center rounded-xl text-xl ${metric.tone}`}
                aria-hidden="true"
              >
                {metric.icon}
              </span>
            </div>
            <p className="mt-3 text-xs text-[#8797a6]">{t(metric.detail)}</p>
          </article>
        ))}
      </section>

      <section className="overflow-hidden rounded-2xl border border-[#e0eaf2] bg-white shadow-[0_12px_30px_-24px_rgba(16,42,67,0.36)]">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#edf2f7] px-6 py-5 sm:px-7">
          <div>
            <p className="text-xs font-semibold tracking-[0.14em] text-[#6e8ba0]">
              {t("FIELD RECORDS")}
            </p>
            <h2 className="mt-1 text-lg font-semibold text-[#193c59]">
              {t("Recent soil analysis")}
            </h2>
          </div>
          <Link
            href="/reports"
            className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-semibold text-[#16704a] transition hover:bg-[#edf8f1]"
          >
            {t("View all reports")} <span aria-hidden="true">→</span>
          </Link>
        </div>

        <div className="px-6 py-2 sm:px-7">
          {error ? (
            <p role="alert" className="py-8 text-center text-sm text-red-700">
              {t(error)}
            </p>
          ) : loading ? (
            <p role="status" className="py-8 text-center text-sm text-[#718397]">
              {t("Loading saved field reports...")}
            </p>
          ) : reports.length === 0 ? (
            <div className="py-10 text-center">
              <div               className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-[#e0f6ff] to-[#e6f9dc] text-2xl text-[#07834b]">
                <span aria-hidden="true">✳</span>
              </div>
              <p className="mt-4 font-semibold text-[#193c59]">
                {t("Your field records start here")}
              </p>
              <p className="mt-1 text-sm text-[#718397]">
                {t("Add your first soil sample to begin tracking field health.")}
              </p>
              <Link
                href="/analysis"
                className="mt-5 inline-flex items-center gap-2 rounded-xl bg-gradient-to-r from-[#075fd9] to-[#087d3b] px-5 py-3 text-sm font-semibold text-white shadow-sm transition hover:brightness-110"
              >
                {t("Create your first analysis")} <span aria-hidden="true">→</span>
              </Link>
            </div>
          ) : (
            <div>
              {reports.slice(0, 5).map((report, index) => (
                <article
                  key={report.id}
                  className={`flex flex-wrap items-center justify-between gap-4 py-5 ${
                    index < Math.min(reports.length, 5) - 1
                      ? "border-b border-[#edf2f7]"
                      : ""
                  }`}
                >
                  <div className="flex min-w-0 items-center gap-4">
                    <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-[#e4f6ff] to-[#e4f9e3] text-lg text-[#087a8e]">
                      <span aria-hidden="true">⌖</span>
                    </span>
                    <div className="min-w-0">
                      <p className="truncate font-semibold text-[#29465e]">
                        {report.farmName} / {report.fieldName}
                      </p>
                      <p className="mt-1 text-sm text-[#8797a6]">
                        {new Date(report.date).toLocaleString(
                          { hi: "hi-IN", kn: "kn-IN", ta: "ta-IN" }[language] ||
                            "en-US"
                        )}
                        {report.soilHealth?.soilHealthScore !== null &&
                        report.soilHealth?.soilHealthScore !== undefined
                          ? ` · ${t("Health")}: ${report.soilHealth.soilHealthScore}/100`
                          : ""}
                        {report.mlPredictions?.soilType?.prediction
                          ? ` · ${t(report.mlPredictions.soilType.prediction.replaceAll("_", " "))}`
                          : ""}
                      </p>
                    </div>
                  </div>
                  <span className="inline-flex items-center gap-2 rounded-full bg-[#e8f9e9] px-3 py-1.5 text-xs font-semibold text-[#087d3b]">
                    <span className="h-1.5 w-1.5 rounded-full bg-[#28bd4a]" />
                    {t("Completed")}
                  </span>
                </article>
              ))}
            </div>
          )}
        </div>
      </section>

      <p className="text-xs leading-5 text-[#8192a1]">
        {t("Soil-health flags are a preliminary demo classification. Recommendations are based on entered laboratory values, not image-based AI predictions or certified agronomic advice.")}
      </p>
    </div>
  );
}