
"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useLanguage } from "@/components/LanguageProvider";

const menuItems = [
  { name: "Dashboard", path: "/dashboard", icon: "⌂" },
  { name: "Soil Analysis", path: "/analysis", icon: "◈" },
  { name: "Crop & Fertilizer", path: "/advisory", icon: "♧" },
  { name: "Reports", path: "/reports", icon: "▤" },
  { name: "Settings", path: "/settings", icon: "⚙" },
];

export default function Sidebar() {
  const pathname = usePathname();
  const { t } = useLanguage();

  return (
    <aside className="w-full shrink-0 bg-[linear-gradient(180deg,#064bb5_0%,#056b91_50%,#08723d_100%)] px-4 py-4 text-white shadow-[0_16px_40px_-28px_rgba(7,28,47,0.8)] lg:sticky lg:top-0 lg:h-screen lg:w-56 lg:border-r lg:border-white/10 lg:px-4 lg:py-6">
      <div className="flex items-center gap-2.5 lg:mb-9">
        <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#44e5f5] to-[#77ef39] text-lg text-[#07384e] shadow-[0_0_24px_rgba(74,236,133,0.28)]">
          <span aria-hidden="true">✳</span>
        </div>
        <div>
          <p className="text-[13px] font-semibold tracking-[0.04em]">SOIL ANALYTICS</p>
          <p className="mt-0.5 text-[9px] tracking-[0.12em] text-[#a9bfd0]">
            {t("NUTRIENT & CROP ADVISORY")}
          </p>
        </div>
      </div>

      <p className="mb-3 mt-6 hidden px-2 text-[10px] font-semibold tracking-[0.16em] text-[#89a9bd] lg:block">
        {t("WORKSPACE")}
      </p>
      <nav aria-label={t("Main navigation")} className="mt-4 grid grid-cols-5 gap-1 lg:mt-0 lg:flex lg:flex-col lg:gap-2">
        {menuItems.map((item) => {
          const active = pathname === item.path;

          return (
            <Link
              key={item.path}
              href={item.path}
              aria-current={active ? "page" : undefined}
              className={`flex min-w-0 items-center justify-center gap-1 rounded-xl px-2 py-2.5 text-xs font-medium transition lg:justify-start lg:gap-2.5 lg:px-3 lg:py-2.5 lg:text-sm ${
                active
                  ? "bg-gradient-to-r from-[#43e1f4] to-[#83ed3d] text-[#07384e] shadow-[0_8px_24px_-12px_rgba(74,236,133,0.8)]"
                  : "text-[#d1dfeb] hover:bg-white/10 hover:text-white"
              }`}
            >
              <span className="hidden w-5 text-center text-base lg:inline-block" aria-hidden="true">
                {item.icon}
              </span>
              <span>{t(item.name)}</span>
            </Link>
          );
        })}
      </nav>
    </aside>
  );
}