"use client";

import { useState } from "react";
import { useT } from "@/lib/i18n";
import { POLAR_DIRECT_LINKS, POLAR_PRICES } from "@/lib/polar-public";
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
      // Pro aboneliği bir HESABA işlenir: ödeme, oturumun userId+e-postasıyla eşlenir
      // (Polar webhook'u external_customer_id/e-posta ile Pro'yu YALNIZCA o hesaba verir).
      // Anonim ödeme hiçbir hesaba bağlanamaz → kullanıcı para verir, Pro'yu alamaz.
      // Bu yüzden önce oturum şart: yoksa "kayıt olun / giriş yapın" diye girişe gönder.
      let authed = false;
      try {
        const meRes = await fetch("/api/auth/me", { cache: "no-store" });
        if (meRes.ok) {
          const me = (await meRes.json()) as { authenticated?: boolean };
          authed = Boolean(me?.authenticated);
        }
      } catch {
        authed = false;
      }
      if (!authed) {
        // Giriş/kayıt sonrası hesap paneline (abonelik/Pro'ya geçiş orada) dönsün.
        window.location.href = "/giris?next=" + encodeURIComponent("/hesabim");
        return;
      }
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
    </div>
  );
}
