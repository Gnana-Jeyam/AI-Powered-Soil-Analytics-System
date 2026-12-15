"use client";

import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import Header from "@/components/Header";
import Sidebar from "@/components/Sidebar";
import { useLanguage } from "@/components/LanguageProvider";

export default function AppFrame({ children }) {
  const pathname = usePathname();
  const router = useRouter();
  const { t } = useLanguage();
  const [user, setUser] = useState(null);
  const [status, setStatus] = useState("loading");

  useEffect(() => {
    if (pathname === "/login") return;

    let active = true;

    fetch("/api/auth/session", { cache: "no-store" })
      .then(async (response) => {
        const payload = await response.json();

        if (!response.ok) throw new Error(payload.error);
        return payload.user;
      })
      .then((authenticatedUser) => {
        if (active) {
          setUser(authenticatedUser);
          setStatus("authenticated");
        }
      })
      .catch(() => {
        if (active) router.replace("/login");
      });

    return () => {
      active = false;
    };
  }, [pathname, router]);

  if (pathname === "/login") return children;

  return (
    <>
      <div
        aria-hidden={status !== "authenticated"}
        className={status === "authenticated" ? "" : "hidden"}
        inert={status !== "authenticated"}
      >
        <div className="flex min-h-screen flex-col lg:flex-row">
          <Sidebar />
          <div className="min-w-0 flex-1">
            <Header user={user} />
            <main className="p-4 sm:p-6 lg:p-8">{children}</main>
          </div>
        </div>
      </div>
      {status !== "authenticated" && (
        <div
          role="status"
          className="fixed inset-0 z-50 flex min-h-screen items-center justify-center bg-[#f4faff] text-sm text-[#718397]"
        >
          {t("Checking your account…")}
        </div>
      )}
    </>
  );
}