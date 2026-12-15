"use client";

import { useEffect, useState } from "react";

export function useReports({ page = 1, farmName = "", fieldName = "" } = {}) {
  const [reports, setReports] = useState([]);
  const [summary, setSummary] = useState({
    totalReports: 0,
    fieldsMonitored: 0,
    needsReview: 0,
  });
  const [hasMore, setHasMore] = useState(false);
  const [loadState, setLoadState] = useState({ query: "", error: "" });
  const search = new URLSearchParams({ page: String(page) });

  if (farmName.trim()) search.set("farm", farmName.trim());
  if (fieldName.trim()) search.set("field", fieldName.trim());

  const query = search.toString();

  useEffect(() => {
    let active = true;
    const controller = new AbortController();

    fetch(`/api/reports?${query}`, {
      cache: "no-store",
      signal: controller.signal,
    })
      .then(async (response) => {
        const payload = await response.json();

        if (!response.ok) {
          throw new Error(payload.error || "Unable to load soil reports.");
        }

        return payload;
      })
      .then((payload) => {
        if (active) {
          setReports(payload.reports);
          setSummary(payload.summary);
          setHasMore(payload.hasMore);
          setLoadState({ query, error: "" });
        }
      })
      .catch((loadError) => {
        if (active && loadError.name !== "AbortError") {
          setLoadState({ query, error: loadError.message });
        }
      });

    return () => {
      active = false;
      controller.abort();
    };
  }, [query]);

  return {
    reports,
    summary,
    hasMore,
    loading: loadState.query !== query,
    error: loadState.query === query ? loadState.error : "",
  };
}