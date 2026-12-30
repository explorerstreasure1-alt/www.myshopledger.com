"use client";

import { useEffect, useState } from "react";
import { useT } from "@/lib/i18n";
import { POLAR_DIRECT_LINKS, POLAR_PRICES, POLAR_PLAN_LABELS } from "@/lib/polar-public";
import { I } from "./ui-icon";

export function KilitEkrani({ trialLeft, email, businessName }: { trialLeft: number; email: string; businessName: string }) {
  const { t, locale } = useT();
  const [busy, setBusy] = useState(false);
  const [hata, setHata] = useState<string | null>(null);

  // Ödeme sonrası otomatik açılma: kullanıcı Polar'dan döndüğünde webhook henüz
  // plan='pro' yazmamış olabilir. ~3 dk boyunca 5 sn'de bir hesap durumunu yokla;
  // pro aktif olursa sayfayı tazele (kilit kendiliğinden düşer).
  useEffect(() => {
    let deneme = 0;
    const id = window.setInterval(() => {
      deneme += 1;
      if (deneme > 36) {
        window.clearInterval(id);
        return;
      }
      void fetch("/api/auth/me", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((j: { user?: { plan?: string } } | null) => {
          if (j?.user?.plan === "pro") window.location.reload();
        })
        .catch(() => undefined);
    }, 5000);
    return () => window.clearInterval(id);
  }, []);

  // Dil-farkındalıklı tarife: Türkçe → Türkiye Özel ($3/ay), diğer diller → Global ($5/ay)
  const planKey = locale.startsWith("tr") ? ("tr" as const) : ("monthly" as const);
  const fiyat = POLAR_PRICES[planKey];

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
      // Yedek: dilden bağımsız güvenli Polar linki (LS DEĞİL)
      window.location.href = POLAR_DIRECT_LINKS[planKey];
    } catch (e) {
      window.location.href = POLAR_DIRECT_LINKS[planKey];
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid min-h-dvh place-items-center bg-[#f4f4f2] p-4 sm:p-6">
      <div className="w-full max-w-md rounded-3xl bg-white p-5 text-center shadow-2xl sm:p-8">
        <p className="text-xs font-bold uppercase tracking-[0.2em] text-teal-700">Shop Ledger · Pro</p>
        <h1 className="mt-2 text-3xl font-extrabold">{t("kilit_title")}</h1>
        <p className="mt-2 text-sm text-slate-600">
          {t("kilit_sub").replace("{b}", businessName)}
          {trialLeft < 0 ? ` (${Math.abs(trialLeft)})` : ""}
        </p>
        <div className="mt-4 rounded-2xl bg-slate-50 p-4 ring-1 ring-slate-200">
          <p className="text-4xl font-extrabold">${fiyat}<span className="text-base font-normal text-slate-500">{t("kilit_per")}</span></p>
          <p className="mt-1 text-xs text-slate-500">{t("kilit_feat")}</p>
        </div>
        {hata ? <p className="mt-2 text-xs text-rose-700">{hata}</p> : null}
        <button
          onClick={proOl}
          disabled={busy}
          className="mt-4 w-full rounded-xl bg-teal-700 px-4 py-3 text-sm font-bold text-white disabled:opacity-50"
        >
          {busy ? "…" : t("kilit_btn")}
        </button>
        {/* Alternatif tarifeler (global + Naija özel) — ana buton varsayılan tarife ile devam eder */}
        <div className="mt-3 flex flex-wrap items-center justify-center gap-x-4 gap-y-1 text-[11px] text-slate-400">
          <a href={POLAR_DIRECT_LINKS.monthly} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-9 items-center hover:text-teal-600 underline underline-offset-4">
            {POLAR_PLAN_LABELS.monthly.en} · ${POLAR_PRICES.monthly}/ay
          </a>
          <a href={POLAR_DIRECT_LINKS.naija} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-9 items-center hover:text-teal-600 underline underline-offset-4">
            {POLAR_PLAN_LABELS.naija.en} · ${POLAR_PRICES.naija} ({POLAR_PLAN_LABELS.naija.oneTime ? "tek seferlik" : "/ay"})
          </a>
        </div>
        <a href="/cikis" className="mx-auto mt-3 inline-flex min-h-11 items-center gap-1 text-xs text-slate-500 underline sm:min-h-0">
          <I name="close" size={12} /> {t("kilit_alt")}
        </a>
      </div>
    </div>
  );
}
