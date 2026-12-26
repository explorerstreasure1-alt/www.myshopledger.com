"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useT } from "@/lib/i18n";
import { I, type IconName } from "./ui-icon";

/**
 * SEKTÖR SEÇİM EKRANI (ilk giriş akışı)
 * =====================================
 * Yeni kullanıcı ilk kez /app'e girmeye çalıştığında karşılanır:
 * "İşletmenizin faaliyet alanını seçin" — 4 seçenek, 2x2 sade düzen.
 * Seçim /api/sector üzerinden kullanıcının hesabına KALICI yazılır; bir daha
 * sorulmaz. Hesap ayarlarından (/hesabim) sonra değiştirilebilir; değişim
 * mevcut verileri SILMAZ (bkz. user-data.ts + talimat §6).
 */

const SEKTORLER: Array<{ kod: string; ikon: IconName; adKey: string; aciklamaKey: string }> = [
  { kod: "terzi", ikon: "scissors", adKey: "secim_terzi", aciklamaKey: "secim_terzi_d" },
  { kod: "kuru_temizleme", ikon: "shirt", adKey: "secim_kuru", aciklamaKey: "secim_kuru_d" },
  { kod: "teknik_servis", ikon: "wrench", adKey: "secim_teknik", aciklamaKey: "secim_teknik_d" },
  { kod: "ayakkabi", ikon: "footprints", adKey: "secim_ayakkabi", aciklamaKey: "secim_ayakkabi_d" },
];

export function SectorPicker() {
  const { t } = useT();
  const router = useRouter();
  const [secili, setSecili] = useState<string | null>(null);
  const [gonderiliyor, setGonderiliyor] = useState(false);
  const [hata, setHata] = useState<string | null>(null);

  async function sec(kod: string) {
    if (gonderiliyor) return;
    setSecili(kod);
    setHata(null);
    setGonderiliyor(true);
    try {
      const res = await fetch("/api/sector", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sector: kod }),
      });
      const json = (await res.json()) as { ok?: boolean };
      if (!res.ok || !json.ok) throw new Error("sector_kaydedilemedi");
      router.replace("/app");
      router.refresh();
    } catch {
      setGonderiliyor(false);
      setHata(t("secim_hata"));
    }
  }

  return (
    <div className="px-4 py-6 sm:px-6">
      <div className="relative mx-auto flex min-h-[calc(100dvh-9rem)] w-full max-w-2xl flex-col">
        <div className="flex flex-1 flex-col justify-center py-8">
          <h1 className="text-center text-2xl font-extrabold leading-tight text-slate-900 sm:text-3xl">
            {t("secim_title")}
          </h1>
          <p className="mx-auto mt-2 max-w-md text-center text-sm text-slate-500">{t("secim_sub")}</p>

          <div className="mt-8 grid grid-cols-1 gap-3 sm:grid-cols-2" role="radiogroup" aria-label={t("secim_title")}>
            {SEKTORLER.map((s) => {
              const aktif = secili === s.kod;
              return (
                <button
                  key={s.kod}
                  type="button"
                  role="radio"
                  aria-checked={aktif}
                  disabled={gonderiliyor}
                  onClick={() => void sec(s.kod)}
                  className={`group relative flex min-h-[150px] flex-col items-center justify-center gap-2 rounded-3xl border bg-white px-4 py-6 text-center shadow-sm transition sm:min-h-[170px] ${
                    aktif
                      ? "border-teal-600 ring-2 ring-teal-600"
                      : "border-slate-200 hover:border-teal-400 hover:shadow-md"
                  } disabled:opacity-70`}
                >
                  {aktif ? (
                    <span className="absolute right-3 top-3 grid h-6 w-6 place-items-center rounded-full bg-teal-600 text-white">
                      <I name="check" size={13} />
                    </span>
                  ) : null}
                  <span
                    className={`grid h-14 w-14 place-items-center rounded-2xl transition ${
                      aktif ? "bg-teal-600 text-white" : "bg-slate-100 text-slate-700 group-hover:bg-teal-50 group-hover:text-teal-700"
                    }`}
                  >
                    <I name={s.ikon} size={28} />
                  </span>
                  <span className="text-base font-bold text-slate-900">{t(s.adKey)}</span>
                  <span className="text-xs leading-relaxed text-slate-500">{t(s.aciklamaKey)}</span>
                </button>
              );
            })}
          </div>

          {hata ? (
            <p className="mx-auto mt-4 max-w-md rounded-xl bg-rose-50 px-3 py-2 text-center text-xs text-rose-700 ring-1 ring-rose-200">
              {hata}
            </p>
          ) : null}
          {gonderiliyor ? (
            <p className="mt-4 text-center text-xs text-slate-500">{t("secim_kaydediliyor")}</p>
          ) : null}
        </div>

        <footer className="pb-2 text-center text-[11px] text-slate-400">{t("secim_footer")}</footer>
      </div>
    </div>
  );
}
