"use client";

import { useEffect, useState } from "react";
import LanguageSwitcher from "@/components/LanguageSwitcher";
import { useLanguage } from "@/components/LanguageProvider";

export default function SettingsPage() {
  const { t } = useLanguage();
  const [user, setUser] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    fetch("/api/auth/session", { cache: "no-store" })
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok) throw new Error(payload.error);
        setUser(payload.user);
      })
      .catch((loadError) => setError(loadError.message));
  }, []);

  return (
    <main className="mx-auto max-w-4xl space-y-6">
      <div><p className="text-xs font-bold tracking-[0.18em] text-[#078746]">{t("APPLICATION")}</p><h1 className="mt-2 text-3xl font-bold text-[#173b5b]">{t("Settings")}</h1></div>
      <section className="rounded-3xl border border-[#e0eaf2] bg-white p-6">
        <h2 className="font-semibold text-[#193c59]">{t("Language")}</h2>
        <p className="mt-2 text-sm text-[#718397]">{t("Choose the language used across the application.")}</p>
        <div className="mt-4"><LanguageSwitcher /></div>
      </section>
      <section className="rounded-3xl border border-[#e0eaf2] bg-white p-6">
        <h2 className="font-semibold text-[#193c59]">{t("Farmer profile")}</h2>
        {error ? <p role="alert" className="mt-3 text-sm text-red-700">{t(error)}</p> : user ? (
          <dl className="mt-4 grid gap-4 sm:grid-cols-2">
            <div><dt className="text-xs text-[#718397]">{t("Name")}</dt><dd className="mt-1 font-semibold text-[#29465e]">{user.name}</dd></div>
            <div><dt className="text-xs text-[#718397]">{t("Email")}</dt><dd className="mt-1 font-semibold text-[#29465e]">{user.email}</dd></div>
          </dl>
        ) : <p className="mt-3 text-sm text-[#718397]">{t("Loading profile...")}</p>}
      </section>
    </main>
  );
}