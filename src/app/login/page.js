"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import LanguageSwitcher from "@/components/LanguageSwitcher";
import { useLanguage } from "@/components/LanguageProvider";

const inputClass =
  "mt-2 w-full rounded-xl border border-[#dce7ed] bg-white px-4 py-3 text-sm text-[#173b5b] outline-none transition placeholder:text-[#9aabb8] focus:border-[#0a9b79] focus:ring-4 focus:ring-[#0a9b79]/10";

export default function LoginPage() {
  const router = useRouter();
  const { t } = useLanguage();
  const [registering, setRegistering] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [error, setError] = useState("");
  const [submitting, setSubmitting] = useState(false);

  async function handleSubmit(event) {
    event.preventDefault();
    setError("");

    if (registering && password !== confirmPassword) {
      setError(t("Passwords do not match."));
      return;
    }

    setSubmitting(true);

    try {
      const response = await fetch(
        registering ? "/api/auth/register" : "/api/auth/login",
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name, email, password }),
        }
      );
      const payload = await response.json();

      if (!response.ok) throw new Error(t(payload.error || "Unable to continue."));
      router.replace("/dashboard");
    } catch (submitError) {
      setError(t(submitError.message));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="flex min-h-screen items-center justify-center px-4 py-10 sm:px-6">
      <div className="grid w-full max-w-5xl overflow-hidden rounded-[2rem] border border-white/80 bg-white shadow-[0_30px_90px_-40px_rgba(16,42,67,0.42)] lg:grid-cols-[1.05fr_0.95fr]">
        <section className="relative isolate flex min-h-64 flex-col justify-between overflow-hidden bg-[linear-gradient(145deg,#0755d5_0%,#057aa9_54%,#08783b_100%)] p-8 text-white sm:p-12 lg:min-h-[640px]">
          <div className="pointer-events-none absolute -right-20 -top-20 -z-10 h-80 w-80 rounded-full border border-white/15" />
          <div className="pointer-events-none absolute -bottom-24 -left-20 -z-10 h-80 w-80 rounded-full border border-[#8bf044]/40" />
          <Link href="/" className="flex w-fit items-center gap-3">
            <span className="flex h-11 w-11 items-center justify-center rounded-2xl bg-gradient-to-br from-[#53e5f4] to-[#8bf044] text-xl text-[#07384e]">
              ✳
            </span>
            <span className="text-sm font-bold tracking-[0.12em]">
              SOIL ANALYTICS
            </span>
          </Link>
          <div className="mt-12 max-w-md">
            <p className="text-xs font-semibold tracking-[0.2em] text-[#baffd1]">
              {t("BETTER INSIGHT, HEALTHIER FIELDS")}
            </p>
            <h1 className="mt-4 text-4xl font-semibold leading-tight tracking-[-0.04em] sm:text-5xl">
              {t("Your soil story starts here.")}
            </h1>
            <p className="mt-5 max-w-sm text-sm leading-6 text-white/80">
              {t("Sign in to assess nutrients, follow field health, and keep your soil reports in one place.")}
            </p>
          </div>
          <p className="mt-12 text-xs text-white/65">
            {t("AI-Powered Soil Analytics System")}
          </p>
        </section>

        <section className="flex items-center px-6 py-10 sm:px-12 lg:px-14">
          <div className="mx-auto w-full max-w-sm">
            <div className="mb-8 flex justify-end">
              <LanguageSwitcher />
            </div>
            <p className="text-xs font-bold tracking-[0.16em] text-[#078746]">
              {t(registering ? "CREATE YOUR ACCOUNT" : "WELCOME BACK")}
            </p>
            <h2 className="mt-2 text-3xl font-semibold tracking-tight text-[#173b5b]">
              {t(registering ? "Join Soil Analytics" : "Sign in")}
            </h2>
            <p className="mt-2 text-sm text-[#718397]">
              {registering
                ? t("Create an account to start managing your field reports.")
                : t("Enter your details to continue to your workspace.")}
            </p>

            <form onSubmit={handleSubmit} className="mt-8 space-y-5">
              {registering && (
                <label className="block text-sm font-semibold text-[#38556e]">
                  {t("Full name")}
                  <input
                    className={inputClass}
                    type="text"
                    name="name"
                    autoComplete="name"
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    minLength={2}
                    maxLength={80}
                    required
                  />
                </label>
              )}
              <label className="block text-sm font-semibold text-[#38556e]">
                {t("Email address")}
                <input
                  className={inputClass}
                  type="email"
                  name="email"
                  autoComplete="email"
                  value={email}
                  onChange={(event) => setEmail(event.target.value)}
                  maxLength={254}
                  required
                />
              </label>
              <label className="block text-sm font-semibold text-[#38556e]">
                {t("Password")}
                <input
                  className={inputClass}
                  type="password"
                  name="password"
                  autoComplete={registering ? "new-password" : "current-password"}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  minLength={registering ? 8 : undefined}
                  maxLength={128}
                  required
                />
                {registering && (
                  <span className="mt-1.5 block text-xs font-normal text-[#8292a2]">
                    {t("Use at least 8 characters.")}
                  </span>
                )}
              </label>
              {registering && (
                <label className="block text-sm font-semibold text-[#38556e]">
                  {t("Confirm password")}
                  <input
                    className={inputClass}
                    type="password"
                    name="confirmPassword"
                    autoComplete="new-password"
                    value={confirmPassword}
                    onChange={(event) => setConfirmPassword(event.target.value)}
                    maxLength={128}
                    required
                  />
                </label>
              )}

              {error && (
                <p
                  role="alert"
                  className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700"
                >
                  {error}
                </p>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#075fd9] to-[#087d3b] px-5 py-3.5 text-sm font-semibold text-white shadow-[0_10px_24px_-12px_rgba(0,93,177,0.75)] transition hover:brightness-110 disabled:cursor-wait disabled:opacity-70"
              >
                {submitting
                  ? t("Please wait…")
                  : registering
                    ? t("Create account")
                    : t("Sign in")}
                {!submitting && <span aria-hidden="true">→</span>}
              </button>
            </form>

            <p className="mt-7 text-center text-sm text-[#718397]">
              {t(registering ? "Already have an account?" : "New to Soil Analytics?")}{" "}
              <button
                type="button"
                onClick={() => {
                  setRegistering((value) => !value);
                  setError("");
                }}
                className="font-semibold text-[#087d52] hover:text-[#075d3e]"
              >
                {t(registering ? "Sign in" : "Create account")}
              </button>
            </p>
          </div>
        </section>
      </div>
    </main>
  );
}