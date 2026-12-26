"use client";

import { useState } from "react";
import { useT } from "@/lib/i18n";
import { POLAR_DIRECT_LINKS } from "@/lib/polar-public";
import { I } from "./ui-icon";

export function ProBanner({ gun, email }: { gun: number; email: string }) {
  const { t, locale } = useT();
  const [kapali, setKapali] = useState(false);
  const [busy, setBusy] = useState(false);
  const [hata, setHata] = useState<string | null>(null);
  if (kapali) return null;

  // Dil-farkındalıklı yedek: Türkçe → TR tarife, diğer diller → global (LS DEĞİL, Polar)
  const planKey = locale.startsWith("tr") ? ("tr" as const) : ("monthly" as const);

  async function proOl() {
    setBusy(true);
    setHata(null);
    try {
      const res = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email, locale }),
      });
      const json = (await res.json()) as { ok: boolean; url?: string; error?: string };
      if (json.ok && json.url) {
        window.location.href = json.url;
        return;
      }
      window.location.href = POLAR_DIRECT_LINKS[planKey];
    } catch (e) {
      window.location.href = POLAR_DIRECT_LINKS[planKey];
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="no-print mb-3 flex flex-wrap items-center gap-2 rounded-2xl bg-gradient-to-r from-teal-700 to-emerald-600 px-3 py-1.5 text-white shadow-lg sm:px-4 sm:py-2.5">
      <I name="spark" size={16} />
      <p className="text-xs font-medium sm:text-sm">{t("trial_msg").replace("{n}", String(Math.max(gun, 0)))}</p>
      <button
        onClick={() => void proOl()}
        disabled={busy}
        className="ml-auto min-h-11 rounded-full bg-white px-4 py-2 text-xs font-bold text-teal-800 disabled:opacity-60 sm:min-h-0 sm:py-1.5"
      >
        {busy ? "…" : t("trial_btn")}
      </button>
      {hata ? <p className="w-full text-[11px] text-amber-200">{hata}</p> : null}
      <button
        onClick={() => setKapali(true)}
        className="grid h-11 w-11 place-items-center rounded-full bg-white/15 text-xs hover:bg-white/25 sm:h-8 sm:w-8"
        aria-label="×"
      >
        <I name="close" size={12} />
      </button>
    </div>
  );
}
