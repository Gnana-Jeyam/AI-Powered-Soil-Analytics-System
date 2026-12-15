
"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import LanguageSwitcher from "@/components/LanguageSwitcher";
import { useLanguage } from "@/components/LanguageProvider";

export default function Header({ user }) {
  const router = useRouter();
  const { t } = useLanguage();
  const [error, setError] = useState("");

  async function handleSignOut() {
    setError("");

    try {
      const response = await fetch("/api/auth/logout", { method: "POST" });

      if (!response.ok) {
        const payload = await response.json();
        throw new Error(t(payload.error || "Unable to sign out."));
      }

      router.replace("/login");
    } catch (signOutError) {
      setError(t(signOutError.message));
    }
  }

  return (
    <header className="sticky top-0 z-30 flex w-full items-center justify-between gap-4 border-b border-[#e3ebf2]/90 bg-white/90 px-5 py-4 shadow-[0_8px_24px_-24px_rgba(16,42,67,0.5)] backdrop-blur-xl sm:px-8">
      <div className="min-w-0">
        <p className="max-w-3xl text-sm font-semibold leading-5 text-[#173b5b] sm:text-base">
          {t("AI-Powered Soil Analytics System")}
        </p>
        <p className="mt-1 max-w-3xl text-xs leading-4 text-[#718397] sm:text-sm">
          {t("Nutrient Assessment and Intelligent Crop Advisory")}
        </p>
      </div>

      <div className="flex min-w-0 flex-wrap items-center justify-end gap-2 sm:flex-nowrap sm:gap-3">
        <LanguageSwitcher />
        {error && (
          <p role="alert" className="max-w-40 text-right text-xs text-red-700">
            {error}
          </p>
        )}
        <div className="hidden text-right sm:block">
          <p className="text-xs font-semibold text-[#29465e]">
            {user?.name || t("Field workspace")}
          </p>
          <p className="mt-0.5 text-[11px] text-[#8292a2]">
            {user?.email || t("Soil intelligence")}
          </p>
        </div>
        <button
          type="button"
          onClick={handleSignOut}
          className="rounded-lg border border-[#dce7ed] px-3 py-2 text-xs font-semibold text-[#38556e] transition hover:bg-[#f4faff]"
        >
          {t("Sign out")}
        </button>
      </div>
    </header>
  );
}