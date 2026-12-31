"use client";

import { useState } from "react";
import { useT } from "@/lib/i18n";
import { POLAR_DIRECT_LINKS, POLAR_PRICES, POLAR_PLAN_LABELS } from "@/lib/polar-public";
import { I } from "./ui-icon";

export function Pricing() {
  const { t, locale } = useT();
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  // Dil-farkındalıklı tarife: Türkçe → Türkiye Özel ($3/ay), diğer diller → Global ($5/ay)
  const planKey = locale.startsWith("tr") ? ("tr" as const) : ("monthly" as const);
  const fiyat = POLAR_PRICES[planKey];

  async function goPro() {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ locale }),
      });
      const json = (await res.json()) as { ok: boolean; url?: string };
      if (json.ok && json.url) {
        window.location.href = json.url;
        return;
      }
      // API hata verirse dilden bağımsız güvenli yedek: Polar açık linki (LS DEĞİL)
      window.location.href = POLAR_DIRECT_LINKS[planKey];
    } catch {
      window.location.href = POLAR_DIRECT_LINKS[planKey];
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <div className="rounded-3xl border border-slate-200 bg-white p-6 shadow-sm">
        <p className="text-sm font-semibold uppercase tracking-wider text-slate-500">{t("free_plan")}</p>
        <p className="mt-2 text-4xl font-bold">$0</p>
        <ul className="mt-4 space-y-2 text-sm text-slate-600">
          <li className="flex items-center gap-2"><I name="check" size={14} /> {t("price_s1")}</li>
          <li className="flex items-center gap-2"><I name="check" size={14} /> {t("price_s2")}</li>
          <li className="flex items-center gap-2"><I name="check" size={14} /> {t("price_s3")}</li>
        </ul>
        <a
          href="/app"
          className="mt-6 inline-block rounded-full bg-slate-900 px-5 py-2.5 text-sm font-semibold text-white hover:bg-slate-700"
        >
          {t("start_free")}
        </a>
      </div>
      <div className="rounded-3xl border-2 border-slate-900 bg-slate-900 p-6 text-white shadow-xl">
        <p className="text-sm font-semibold uppercase tracking-wider text-teal-300">{t("pro_plan")} · ${fiyat}{t("per_month")}</p>
        <p className="mt-2 text-4xl font-bold">
          ${fiyat}<span className="text-base font-normal text-slate-300">{t("per_month")}</span>
        </p>
        <ul className="mt-4 space-y-2 text-sm text-slate-200">
          <li className="flex items-center gap-2"><I name="check" size={14} /> {t("price_p1")}</li>
          <li className="flex items-center gap-2"><I name="check" size={14} /> {t("price_p2")}</li>
          <li className="flex items-center gap-2"><I name="check" size={14} /> {t("price_p3")}</li>
        </ul>
        <button
          onClick={() => void goPro()}
          disabled={busy}
          className="mt-6 rounded-full bg-teal-300 px-5 py-2.5 text-sm font-bold text-slate-900 hover:bg-teal-200 disabled:opacity-60"
        >
          {busy ? "…" : t("go_pro")}
        </button>
        {msg ? <p className="mt-3 text-xs text-amber-200">{msg}</p> : null}
      </div>

      {/* ALTERNATİF POLAR PLANLARI — regional/özel tarifeler (doğrudan güvenli ödeme linkleri) */}
      <div className="md:col-span-2 flex flex-wrap items-center justify-center gap-x-6 gap-y-2 rounded-2xl border border-slate-200 bg-white/60 px-4 py-3 text-xs text-slate-500">
        <span className="font-semibold uppercase tracking-wider text-slate-400">{t("price_diger")}</span>
        <a
          href={POLAR_DIRECT_LINKS.monthly}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3.5 py-1.5 font-semibold text-slate-700 hover:border-teal-300 hover:text-teal-700"
        >
          {POLAR_PLAN_LABELS.monthly.en} — ${POLAR_PRICES.monthly}{t("per_month")}
        </a>
        <a
          href={POLAR_DIRECT_LINKS.naija}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-9 items-center gap-1.5 rounded-full border border-slate-200 bg-white px-3.5 py-1.5 font-semibold text-slate-700 hover:border-teal-300 hover:text-teal-700"
        >
          {POLAR_PLAN_LABELS.naija.en} — ${POLAR_PRICES.naija} {POLAR_PLAN_LABELS.naija.oneTime ? t("price_onetime") : t("per_month")}
        </a>
      </div>
    </div>
  );
}
