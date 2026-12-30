"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { I, type IconName } from "./ui-icon";
import { useT } from "@/lib/i18n";
import type { Sektor } from "@/lib/sector";

const KART: Array<{ sektor: Sektor; ikon: IconName; baslikKey: string; aciklamaKey: string; renk: string }> = [
  { sektor: "teknik-servis", ikon: "wrench", baslikKey: "sk_sektor_teknik", aciklamaKey: "sk_sektor_teknik_d", renk: "from-sky-500/15 to-sky-600/5 ring-sky-300/60 text-sky-700" },
  { sektor: "terzi", ikon: "scissors", baslikKey: "sk_sektor_terzi", aciklamaKey: "sk_sektor_terzi_d", renk: "from-rose-500/15 to-rose-600/5 ring-rose-300/60 text-rose-700" },
  { sektor: "ayakkabi", ikon: "footprints", baslikKey: "sk_sektor_ayakkabi", aciklamaKey: "sk_sektor_ayakkabi_d", renk: "from-amber-500/15 to-amber-600/5 ring-amber-300/60 text-amber-700" },
  { sektor: "kuru-temizleme", ikon: "shirt", baslikKey: "sk_sektor_kt", aciklamaKey: "sk_sektor_kt_d", renk: "from-teal-500/15 to-teal-600/5 ring-teal-300/60 text-teal-700" },
];

/**
 * İlk giriş sektör seçimi: dört kart, mobil uyumlu.
 * Seçim hesaba kaydedilir (POST /api/sector) ve bir daha sorulmaz.
 * Mevcut kayıtlar etkilenmez — sadece panele hangi modüllerin açılacağı kararır.
 */
export function SektorSecimEkrani() {
  const { t } = useT();
  const router = useRouter();
  const [secili, setSecili] = useState<Sektor | null>(null);
  const [gonderiliyor, setGonderiliyor] = useState(false);
  const [hata, setHata] = useState<string | null>(null);

  async function kaydet() {
    if (!secili || gonderiliyor) return;
    setGonderiliyor(true);
    setHata(null);
    try {
      const res = await fetch("/api/sector", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sektor: secili }),
      });
      if (!res.ok) throw new Error("sector");
      router.refresh();
    } catch {
      setHata(t("toast_saveFailed"));
      setGonderiliyor(false);
    }
  }

  return (
    <div className="desk-app min-h-dvh">
      <div className="mx-auto flex min-h-dvh max-w-3xl flex-col justify-center px-4 py-8 sm:px-6">
        <div className="mb-6 text-center">
          <p className="text-xs font-bold uppercase tracking-[0.22em] text-teal-700">Shop Ledger</p>
          <h1 className="font-hand mt-2 text-4xl leading-tight sm:text-5xl">{t("sk_sektor_t")}</h1>
          <p className="mx-auto mt-2 max-w-md text-sm text-slate-600">{t("sk_sektor_sub")}</p>
        </div>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          {KART.map((k) => {
            const aktif = secili === k.sektor;
            return (
              <button
                key={k.sektor}
                type="button"
                onClick={() => setSecili(k.sektor)}
                aria-pressed={aktif}
                className={`group relative rounded-3xl bg-gradient-to-br p-5 text-left ring-2 transition active:scale-[0.98] sm:p-6 ${k.renk} ${aktif ? "ring-[3px] ring-offset-2 ring-offset-[#f4f4f2]" : "ring-white/60 hover:ring-white"}`}
              >
                <span className={`grid h-12 w-12 place-items-center rounded-2xl bg-white/80 shadow-sm ring-1 ring-slate-900/10 ${aktif ? "scale-110" : ""} transition`}>
                  <I name={k.ikon} size={24} />
                </span>
                <span className="mt-3 block text-lg font-bold text-slate-900">{t(k.baslikKey)}</span>
                <span className="mt-1 block text-xs leading-relaxed text-slate-600">{t(k.aciklamaKey)}</span>
                {aktif ? (
                  <span className="absolute right-4 top-4 grid h-7 w-7 place-items-center rounded-full bg-slate-900 text-white shadow">
                    <I name="check" size={15} />
                  </span>
                ) : null}
              </button>
            );
          })}
        </div>

        {hata ? <p className="mt-4 rounded-2xl bg-rose-50 px-4 py-2 text-center text-sm text-rose-800 ring-1 ring-rose-200">{hata}</p> : null}

        <div className="mt-6 flex justify-center">
          <button
            type="button"
            disabled={!secili || gonderiliyor}
            onClick={() => void kaydet()}
            className="min-h-12 rounded-2xl bg-slate-900 px-8 py-3 text-sm font-semibold text-white shadow-lg disabled:opacity-40 sm:min-h-0"
          >
            {gonderiliyor ? "…" : t("sk_sektor_devam")}
          </button>
        </div>

      </div>
    </div>
  );
}
