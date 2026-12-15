"use client";

import { useLanguage } from "@/components/LanguageProvider";

export default function LanguageSwitcher() {
  const { language, setLanguage } = useLanguage();

  return (
    <div
      aria-label="Language"
      className="inline-flex shrink-0 rounded-lg border border-[#dce7ed] bg-white p-0.5 text-xs font-semibold"
    >
      <button
        type="button"
        aria-label="English"
        aria-pressed={language === "en"}
        onClick={() => setLanguage("en")}
        className={`rounded-md px-2.5 py-1.5 transition ${
          language === "en"
            ? "bg-[#eaf5fb] text-[#173b5b]"
            : "text-[#718397] hover:text-[#173b5b]"
        }`}
      >
        <span className="hidden sm:inline">English</span>
        <span className="sm:hidden">EN</span>
      </button>
      <button
        type="button"
        aria-label="हिन्दी"
        aria-pressed={language === "hi"}
        onClick={() => setLanguage("hi")}
        className={`rounded-md px-2.5 py-1.5 transition ${
          language === "hi"
            ? "bg-[#eaf5fb] text-[#173b5b]"
            : "text-[#718397] hover:text-[#173b5b]"
        }`}
      >
        <span className="hidden sm:inline">हिन्दी</span>
        <span className="sm:hidden">हि</span>
      </button>
      <button
        type="button"
        aria-label="ಕನ್ನಡ"
        aria-pressed={language === "kn"}
        onClick={() => setLanguage("kn")}
        className={`rounded-md px-2.5 py-1.5 transition ${
          language === "kn"
            ? "bg-[#eaf5fb] text-[#173b5b]"
            : "text-[#718397] hover:text-[#173b5b]"
        }`}
      >
        <span className="hidden sm:inline">ಕನ್ನಡ</span>
        <span className="sm:hidden">ಕ</span>
      </button>
      <button
        type="button"
        aria-label="தமிழ்"
        aria-pressed={language === "ta"}
        onClick={() => setLanguage("ta")}
        className={`rounded-md px-2.5 py-1.5 transition ${
          language === "ta"
            ? "bg-[#eaf5fb] text-[#173b5b]"
            : "text-[#718397] hover:text-[#173b5b]"
        }`}
      >
        <span className="hidden sm:inline">தமிழ்</span>
        <span className="sm:hidden">த</span>
      </button>
    </div>
  );
}
