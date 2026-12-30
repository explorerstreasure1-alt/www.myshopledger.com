"use client";

import { useEffect, useState } from "react";
import type { Ayarlar, RaporOzet } from "@/lib/types";
import { formatMoneyLocale, formatDate, formatDateLong, parseSayi, sayiVeyaSifir } from "@/lib/format";
import { gonderRapor, raporCanvas, raporJpgIndir, type GonderFormati } from "@/lib/rapor-gorsel";
import { waGonderenOnay } from "@/lib/wa-mesaj";
import { GIZLI_NESNELER, SEKTORLER, sektorMu } from "@/lib/sector";
import { I } from "./ui-icon";
import { useT, catLabel } from "@/lib/i18n";

/** Gönderici numarası ülke kodları (ISO ile, dil bağımsız). */
const ULKE_KODLARI: Array<{ kod: string; etiket: string }> = [
  { kod: "90", etiket: "+90 TR" },
  { kod: "1", etiket: "+1 US" },
  { kod: "44", etiket: "+44 GB" },
  { kod: "49", etiket: "+49 DE" },
  { kod: "33", etiket: "+33 FR" },
  { kod: "34", etiket: "+34 ES" },
  { kod: "39", etiket: "+39 IT" },
  { kod: "31", etiket: "+31 NL" },
  { kod: "30", etiket: "+30 GR" },
  { kod: "359", etiket: "+359 BG" },
  { kod: "7", etiket: "+7 RU" },
  { kod: "380", etiket: "+380 UA" },
  { kod: "994", etiket: "+994 AZ" },
  { kod: "995", etiket: "+995 GE" },
  { kod: "998", etiket: "+998 UZ" },
  { kod: "98", etiket: "+98 IR" },
  { kod: "964", etiket: "+964 IQ" },
  { kod: "963", etiket: "+963 SY" },
  { kod: "962", etiket: "+962 JO" },
  { kod: "961", etiket: "+961 LB" },
  { kod: "966", etiket: "+966 SA" },
  { kod: "971", etiket: "+971 AE" },
  { kod: "20", etiket: "+20 EG" },
  { kod: "", etiket: "···" },
];

/** Kayıtlı numarayı kod + yerel parçaya ayır (eşleşmezse +90 varsayılır). */
function kodAyir(ham: string): [string, string] {
  const d = String(ham ?? "").replace(/\D/g, "");
  const sirali = [...ULKE_KODLARI].filter((u) => u.kod).sort((a, b) => b.kod.length - a.kod.length);
  for (const u of sirali) {
    if (d.startsWith(u.kod) && d.length > u.kod.length) return [u.kod, d.slice(u.kod.length)];
  }
  return ["90", d.replace(/^0+/, "")];
}

/** Kod + yazılanı tek uluslararası numarada birleştir (çift kod yazılmaz). */
function kodBirlestir(kod: string, ham: string): string {
  if (!kod) return String(ham ?? "").trim().slice(0, 30);
  let d = String(ham ?? "").replace(/\D/g, "").replace(/^0+/, "");
  if (!d) return "";
  if (d.startsWith(kod)) return `+${d}`.slice(0, 31);
  return `+${kod}${d}`.slice(0, 31);
}

type Props = {
  open: boolean;
  title: string;
  subtitle: string;
  rapor: RaporOzet | null;
  ayarlar: Ayarlar;
  baslangic: string;
  bitis: string;
  onBaslangic: (v: string) => void;
  onBitis: (v: string) => void;
  onClose: () => void;
  onRefresh: () => void;
  onExcel: () => void;
  singleDate?: boolean;
  damga?: string;
  pdfTip?: string;
};

export function ReportModal({
  open,
  title,
  subtitle,
  rapor,
  ayarlar,
  baslangic,
  bitis,
  onBaslangic,
  onBitis,
  onClose,
  onRefresh,
  onExcel,
  singleDate,
  damga,
  pdfTip,
}: Props) {
  const [hazirlaniyor, setHazirlaniyor] = useState(false);
  const [gonderSec, setGonderSec] = useState(false);
  const [gonderDurum, setGonderDurum] = useState<string | null>(null);
  const { t, intl, currency, locale } = useT();
  const fm = (v: number, sym = true) => formatMoneyLocale(v, intl, currency, sym);
  const fd = (iso: string) => formatDate(iso, intl);
  if (!open) return null;

  const damgaMetni = damga ?? (singleDate ? t("stamp_gun") : t("stamp_z"));

  function gorselHazirla(): HTMLCanvasElement | null {
    if (!rapor) return null;
    try {
      return raporCanvas(rapor, ayarlar, title, damgaMetni, { locale, currency });
    } catch {
      return null;
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto overscroll-contain bg-black/55 p-2 sm:p-3 print:static print:bg-white print:p-0">
      <div className="print-root my-2 w-full max-w-4xl rounded-2xl bg-[#fafafa] text-slate-900 shadow-2xl print:my-0 print:max-w-none print:rounded-none print:shadow-none">
        <div className="no-print flex flex-wrap items-center gap-2 border-b border-slate-200 px-4 py-3 sm:px-5">
          <div className="mr-auto min-w-0 flex-1 basis-full sm:basis-auto">
            <p className="font-hand truncate text-2xl leading-none sm:text-3xl">{title}</p>
            <p className="truncate text-xs text-slate-600">{subtitle}</p>
          </div>
          {/* Mobilde düğmeler yatay kaydırmalı tek çubuk; masaüstünde normal sarma */}
          <div className="scroll-thin -mx-4 flex w-[calc(100%+2rem)] shrink-0 items-center gap-2 overflow-x-auto px-4 pb-1 sm:mx-0 sm:w-auto sm:flex-wrap sm:overflow-visible sm:px-0 sm:pb-0">
          {singleDate ? (
            <input
              type="date"
              value={baslangic}
              onChange={(e) => {
                onBaslangic(e.target.value);
                onBitis(e.target.value);
              }}
              className="min-h-11 shrink-0 rounded-lg border border-slate-300 bg-white px-2 py-1 text-sm sm:min-h-0"
            />
          ) : (
            <>
              <input
                type="date"
                value={baslangic}
                onChange={(e) => onBaslangic(e.target.value)}
                className="min-h-11 shrink-0 rounded-lg border border-slate-300 bg-white px-2 py-1 text-sm sm:min-h-0"
              />
              <span className="shrink-0 text-sm">—</span>
              <input
                type="date"
                value={bitis}
                onChange={(e) => onBitis(e.target.value)}
                className="min-h-11 shrink-0 rounded-lg border border-slate-300 bg-white px-2 py-1 text-sm sm:min-h-0"
              />
            </>
          )}
          <button onClick={onRefresh} className="min-h-11 shrink-0 rounded-lg bg-slate-800 px-3 py-1.5 text-sm text-white sm:min-h-0">
            {t("rep_fetch")}
          </button>
          <button onClick={onExcel} className="min-h-11 shrink-0 rounded-lg bg-emerald-700 px-3 py-1.5 text-sm text-white sm:min-h-0">
            {t("rep_excel")}
          </button>
          <button
            disabled={hazirlaniyor || !rapor}
            onClick={() => {
              const c = gorselHazirla();
              if (c && rapor) raporJpgIndir(c, title, rapor);
            }}
            className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg bg-teal-700 px-3 py-1.5 text-sm text-white disabled:opacity-50 sm:min-h-0"
          >
            <I name="backup" size={14} /> {t("rep_jpg")}
          </button>
          <button
            disabled={hazirlaniyor || !rapor}
            onClick={() => {
              window.location.href = `/api/pdf?tip=${encodeURIComponent(pdfTip ?? "z")}&baslangic=${baslangic}&bitis=${bitis}&locale=${locale}&currency=${currency}`;
            }}
            className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg bg-rose-700 px-3 py-1.5 text-sm text-white disabled:opacity-50 sm:min-h-0"
          >
            <I name="report" size={14} /> {t("rep_pdf")}
          </button>
          <button
            disabled={hazirlaniyor || !rapor}
            onClick={() => {
              window.location.href = `/api/word?tip=${encodeURIComponent(pdfTip ?? "z")}&baslangic=${baslangic}&bitis=${bitis}&locale=${locale}&currency=${currency}`;
            }}
            className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg bg-violet-700 px-3 py-1.5 text-sm text-white disabled:opacity-50 sm:min-h-0"
          >
            <I name="report" size={14} /> Word
          </button>
          <button
            disabled={hazirlaniyor || !rapor}
            onClick={() => {
              setGonderDurum(null);
              setGonderSec(true);
            }}
            className="inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-lg bg-sky-700 px-3 py-1.5 text-sm text-white disabled:opacity-50 sm:min-h-0"
          >
            <I name="send" size={14} /> {t("rep_send")}
          </button>
          <button onClick={() => window.print()} className="min-h-11 shrink-0 rounded-lg bg-indigo-700 px-3 py-1.5 text-sm text-white sm:min-h-0">
            {t("rep_printBtn")}
          </button>
          <button onClick={onClose} className="min-h-11 shrink-0 rounded-lg px-3 py-1.5 text-sm text-slate-600 sm:min-h-0">
            {t("rep_close")}
          </button>
          </div>
        </div>

        {gonderSec ? (
          <div className="no-print border-b border-slate-200 bg-sky-50 px-5 py-3">
              <p className="text-sm font-semibold text-slate-800">
                {t("rep_sendAs")} <span className="font-normal text-slate-500">({ayarlar.whatsappIsletme || ayarlar.whatsappAlici || t("noDate")})</span>
              </p>
            <div className="mt-2 flex flex-wrap gap-2">
              {(["pdf", "jpg", "excel"] as GonderFormati[]).map((f) => (
                <button
                  key={f}
                  disabled={hazirlaniyor}
                  onClick={async () => {
                    if (!rapor) return;
                    const gonderen = ayarlar.whatsappIsletme || "";
                    if (!waGonderenOnay(gonderen, t("wa_gonderenOnay").replace("{n}", gonderen))) return;
                    setHazirlaniyor(true);
                    setGonderDurum(t("rep_loading"));
                    try {
                      const sonuc = await gonderRapor({
                        format: f,
                        canvas: f === "jpg" ? gorselHazirla() : null,
                        rapor,
                        isletmeAdi: ayarlar.isletmeAdi,
                        baslik: title,
                        tip: pdfTip ?? "z",
                        baslangic,
                        bitis,
                        // Alıcı alanı kalktı: rapor işletmenin kendi numarasına gider.
                        alici: ayarlar.whatsappIsletme || ayarlar.whatsappAlici,
                        locale,
                      });
                      setGonderDurum(
                        sonuc === "whatsapp-acildi"
                          ? t("toast_backupDownloading")
                          : sonuc === "indirildi"
                            ? t("toast_backupDownloading")
                            : t("toast_backupFailed"),
                      );
                    } finally {
                      setHazirlaniyor(false);
                    }
                  }}
                  className="inline-flex items-center gap-1.5 rounded-lg bg-sky-700 px-4 py-1.5 text-sm font-semibold text-white disabled:opacity-50"
                >
                  <I name={f === "excel" ? "excel" : "report"} size={14} /> {f === "pdf" ? "PDF" : f === "jpg" ? "JPG" : "Excel"}
                </button>
              ))}
              <button
                onClick={() => setGonderSec(false)}
                className="rounded-lg px-3 py-1.5 text-sm text-slate-600"
              >
                {t("rep_giveUp")}
              </button>
            </div>
            {gonderDurum ? <p className="mt-1 text-xs text-slate-600">{gonderDurum}</p> : null}
          </div>
        ) : null}

        <div className="print-sheet px-4 py-5 sm:px-6">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="flex min-w-0 items-center gap-3">
              <img src="/images/logo.svg" alt="Logo" className="h-12 w-12 shrink-0 rounded-full object-cover sm:h-16 sm:w-16" />
              <div className="min-w-0">
                <p className="font-hand truncate text-2xl leading-none sm:text-4xl">{ayarlar.isletmeAdi}</p>
                <p className="mt-1 truncate text-xs uppercase tracking-[0.2em] text-slate-500 sm:text-sm">{title}</p>
                <p className="truncate text-xs text-slate-600 sm:text-sm">
                  {rapor ? `${fd(rapor.baslangic)} — ${fd(rapor.bitis)}` : ""}
                </p>
              </div>
            </div>
            <div className="stamp shrink-0 px-3 py-1 text-xs font-bold">{damga ?? (singleDate ? "GÜN SONU" : "Z RAPORU")}</div>
          </div>

          {rapor ? (
            <>
              <div className="mt-6 grid grid-cols-1 gap-3 min-[380px]:grid-cols-2 md:grid-cols-4">
                <Stat label={t("rep_cashIncome")} value={fm(rapor.nakitGelir)} />
                <Stat label={t("rep_cashExpense")} value={fm(rapor.nakitGider)} />
                <Stat label={t("rep_cardIncome")} value={fm(rapor.kartGelir)} />
                <Stat label={t("rep_cardExpense")} value={fm(rapor.kartGider)} />
                <Stat label={t("rep_transferIncome")} value={fm(rapor.havaleGelir)} />
                <Stat label={t("rep_transferExpense")} value={fm(rapor.havaleGider)} />
                <Stat label={t("rep_cashNet")} value={fm(rapor.nakitNet)} accent />
                <Stat label={t("rep_cardNet")} value={fm(rapor.kartNet)} accent />
                <Stat label={t("rep_transferNet")} value={fm(rapor.havaleNet)} accent />
                <Stat label={t("rep_totalIncome")} value={fm(rapor.gelir)} />
                <Stat label={t("rep_totalExpense")} value={fm(rapor.gider)} />
              </div>

              <div className="mt-4 grid grid-cols-1 gap-3 min-[420px]:grid-cols-3">
                <Stat label={t("rep_grandNet")} value={fm(rapor.net)} big />
                <Stat label={t("rep_opening")} value={fm(rapor.acilisBakiyesi)} />
                <Stat label={t("rep_closing")} value={fm(rapor.kapanisBakiyesi)} big />
              </div>

              <GrafikCubuklari rapor={rapor} />

              <h3 className="mt-8 font-hand text-2xl">{t("rep_dailyBreak")}</h3>
              <div className="scroll-thin -mx-1 overflow-x-auto px-1">
              <table className="mt-2 w-full min-w-[560px] border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-300 text-left text-xs uppercase tracking-wider text-slate-500">
                    <th className="py-2">{t("nb_thDate")}</th>
                    <th>{t("pay_cash")}</th>
                    <th>{t("pay_card")}</th>
                    <th>{t("pay_transfer")}</th>
                    <th>{t("nb_thIncome")}</th>
                    <th>{t("nb_thExpense")}</th>
                    <th>{t("net")}</th>
                  </tr>
                </thead>
                <tbody>
                  {rapor.gunler.map((g) => (
                    <tr key={g.tarih} className="border-b border-slate-200">
                      <td className="py-1.5">{fd(g.tarih)}</td>
                      <td>{fm(g.nakitGelir - g.nakitGider)}</td>
                      <td>{fm(g.kartGelir - g.kartGider)}</td>
                      <td>{fm(g.havaleGelir - g.havaleGider)}</td>
                      <td>{fm(g.gelir)}</td>
                      <td>{fm(g.gider)}</td>
                      <td className="font-semibold">{fm(g.net)}</td>
                    </tr>
                  ))}
                  {rapor.gunler.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-4 text-center text-slate-500">
                        {t("rep_noRange")}
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
              </div>

              <h3 className="mt-8 font-hand text-2xl">{t("rep_categories")}</h3>
              <div className="mt-2 grid gap-2 md:grid-cols-2">
                {rapor.kategoriler.map((k) => (
                  <div key={k.kategori} className="flex items-center justify-between gap-3 rounded-lg bg-white/70 px-3 py-2 text-sm">
                    <span className="min-w-0 truncate">{catLabel(k.kategori, locale)} · {k.adet}</span>
                    <span className="shrink-0 tabular-nums">{fm(k.net)}</span>
                  </div>
                ))}
              </div>

              <h3 className="mt-8 font-hand text-2xl">{t("rep_receipts")}</h3>
              <div className="scroll-thin -mx-1 overflow-x-auto px-1">
              <table className="mt-2 w-full min-w-[560px] border-collapse text-sm">
                <thead>
                  <tr className="border-b border-slate-300 text-left text-xs uppercase tracking-wider text-slate-500">
                    <th className="py-2">{t("nb_thDate")}</th>
                    <th>{t("nb_thDesc")}</th>
                    <th>{t("nb_thCat")}</th>
                    <th>{t("nb_thPay")}</th>
                    <th>{t("nb_thIncome")}</th>
                    <th>{t("nb_thExpense")}</th>
                  </tr>
                </thead>
                <tbody>
                  {rapor.kayitlar.map((k) => (
                    <tr key={k.id} className="border-b border-slate-200">
                      <td className="py-1.5">{fd(k.tarih)}</td>
                      <td>{k.aciklama}</td>
                      <td>{catLabel(k.kategori, locale)}</td>
                      <td>{k.odemeTipi === "Nakit" ? t("pay_cash") : k.odemeTipi === "Havale" ? t("pay_transfer") : t("pay_card")}</td>
                      <td>{k.gelir ? fm(k.gelir) : "—"}</td>
                      <td>{k.gider ? fm(k.gider) : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              </div>

              <p className="mt-8 text-right text-xs text-slate-500">
                {ayarlar.isletmeAdi} · {formatDateLong(rapor.bitis, intl)}
              </p>
            </>
          ) : (
            <p className="py-10 text-center text-slate-500">{t("rep_loading")}</p>
          )}
        </div>
      </div>
    </div>
  );
}

function GrafikCubuklari({ rapor }: { rapor: RaporOzet }) {
  const { t, intl, currency, locale } = useT();
  const fm = (v: number, sym = true) => formatMoneyLocale(v, intl, currency, sym);
  const fd = (iso: string) => formatDate(iso, intl);
  const maxGun = Math.max(1, ...rapor.gunler.map((g) => Math.abs(g.net)));
  const maxKat = Math.max(1, ...rapor.kategoriler.map((k) => k.gider + k.gelir));
  const gunler = rapor.gunler.slice(-14);
  return (
    <div className="mt-4 grid gap-3 md:grid-cols-2">
      <div className="rounded-xl border border-slate-200 bg-white/80 p-3">
        <p className="text-[11px] uppercase tracking-wider text-slate-500">{t("rep_dailyChart")}{rapor.gunler.length > 14 ? " (14)" : ""}</p>
        <div className="mt-2 space-y-1">
          {gunler.map((g) => (
            <div key={g.tarih} className="flex items-center gap-2 text-[11px]">
              <span className="w-14 shrink-0 tabular-nums text-slate-600">{fd(g.tarih).slice(0, 5)}</span>
              <div className="h-3 flex-1 overflow-hidden rounded-full bg-slate-100">
                <div
                  className="yazdir-renk h-3 rounded-full"
                  style={{
                    width: `${Math.max(3, Math.round((Math.abs(g.net) / maxGun) * 100))}%`,
                    background: g.net >= 0 ? "#15803d" : "#b91c1c",
                  }}
                />
              </div>
              <span className="w-20 shrink-0 text-right tabular-nums text-slate-700">{fm(g.net, false)}</span>
            </div>
          ))}
          {gunler.length === 0 ? <p className="text-xs text-slate-400">{t("rep_noRange")}</p> : null}
        </div>
      </div>
      <div className="rounded-xl border border-slate-200 bg-white/80 p-3">
        <p className="text-[11px] uppercase tracking-wider text-slate-500">{t("rep_catDist")}</p>
        <div className="mt-2 space-y-1">
          {rapor.kategoriler.slice(0, 8).map((k) => (
            <div key={k.kategori} className="flex items-center gap-2 text-[11px]">
              <span className="w-16 shrink-0 truncate text-slate-600">{catLabel(k.kategori, locale)}</span>
              <div className="h-3 flex-1 overflow-hidden rounded-full bg-slate-100">
                <div
                  className="yazdir-renk h-3 rounded-full"
                  style={{
                    width: `${Math.max(3, Math.round(((k.gider + k.gelir) / maxKat) * 100))}%`,
                    background: "#16324f",
                  }}
                />
              </div>
              <span className="w-20 shrink-0 text-right tabular-nums text-slate-700">{fm(k.net, false)}</span>
            </div>
          ))}
          {rapor.kategoriler.length === 0 ? <p className="text-xs text-slate-400">{t("rep_noRange")}</p> : null}
        </div>
      </div>
    </div>
  );
}

function Stat({
  label,
  value,
  accent,
  big,
}: {
  label: string;
  value: string;
  accent?: boolean;
  big?: boolean;
}) {
  return (
    <div className="min-w-0 overflow-hidden rounded-xl border border-slate-200 bg-white/80 px-3 py-3">
      <p className="truncate text-[11px] uppercase tracking-wider text-slate-500">{label}</p>
      <p className={`mt-1 break-words font-semibold tabular-nums ${accent ? "text-teal-800" : "text-slate-900"} ${big ? "text-xl" : "text-base"}`}>
        {value}
      </p>
    </div>
  );
}

type SettingsProps = {
  open: boolean;
  ayarlar: Ayarlar;
  onClose: () => void;
  onSave: (patch: Partial<Ayarlar>) => Promise<void>;
  onYedekIndir: () => void;
  onYedekYukle: () => void;
  onSifirla: () => void;
  onKiraBol: (ay: number) => Promise<boolean>;
  sub?: { plan: string; gun: number; email: string };
  /** İşletme sektörü (bilgi amaçlı; modül kısayolları LedgerApp'ta gösterilir). */
  sektor?: string;
};

export function AbonelikBolumu({ sub }: { sub?: { plan: string; gun: number; email: string } }) {
  const { t } = useT();
  const [kurulu, setKurulu] = useState(false);
  const [yapiliyor, setYapiliyor] = useState(false);
  const [sonuc, setSonuc] = useState<string | null>(null);
  if (!sub) return null;
  const pro = sub.plan === "pro";
  // İlk günler satış kokmasın: ücretsiz denemenin ilk 3 gününde abonelik kartı gizli.
  if (!pro && sub.gun > 4) return null;

  async function iptalEt() {
    setYapiliyor(true);
    setSonuc(null);
    try {
      const res = await fetch("/api/billing/cancel", { method: "POST" });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !json.ok) throw new Error(json.error || "cancel failed");
      setSonuc(t("sub_cancel_ok"));
      setKurulu(false);
      setTimeout(() => window.location.reload(), 1500);
    } catch {
      setSonuc(t("sub_cancel_fail"));
    } finally {
      setYapiliyor(false);
    }
  }

  return (
    <div className="rounded-2xl bg-slate-900 p-4 text-slate-100">
      <p className="font-hand text-2xl text-teal-200">{t("sub_title")}</p>
      <p className="mt-1 text-sm">
        {pro ? (
          <span className="font-semibold text-teal-300">✓ {t("sub_pro")}</span>
        ) : (
          <span>{t("sub_free")} · {t("sub_days").replace("{n}", String(Math.max(sub.gun, 0)))}</span>
        )}
      </p>
      <p className="mt-1 text-[11px] text-slate-400">{sub.email}</p>
      <div className="mt-3">
        {pro ? (
          !kurulu ? (
            <button
              type="button"
              onClick={() => { setKurulu(true); setSonuc(null); }}
              className="w-full rounded-lg border border-rose-400/60 px-3 py-2 text-sm font-semibold text-rose-200 hover:bg-rose-500/10"
            >
              {t("sub_cancel")}
            </button>
          ) : (
            <div className="rounded-xl border border-rose-500/40 p-3">
              <p className="text-xs text-rose-200">{t("sub_cancel_emin")}</p>
              <div className="mt-2 flex gap-2">
                <button
                  type="button"
                  disabled={yapiliyor}
                  onClick={() => void iptalEt()}
                  className="flex-1 rounded-lg bg-rose-600 px-3 py-1.5 text-sm font-bold text-white disabled:opacity-50"
                >
                  {yapiliyor ? "…" : t("sub_cancel")}
                </button>
                <button
                  type="button"
                  onClick={() => setKurulu(false)}
                  className="rounded-lg bg-white/10 px-3 py-1.5 text-sm"
                >
                  {t("rep_giveUp")}
                </button>
              </div>
            </div>
          )
        ) : (
          <button
            type="button"
            onClick={() => window.open("https://app.lemonsqueezy.com/", "_blank", "noopener")}
            className="w-full rounded-lg bg-teal-600 px-3 py-2 text-sm font-semibold text-white hover:bg-teal-500"
          >
            {t("sub_go")}
          </button>
        )}
        {sonuc ? <p className="mt-2 text-xs text-amber-200">{sonuc}</p> : null}
        <p className="mt-1 text-[11px] text-slate-400">{t("sub_hint")}</p>
      </div>
    </div>
  );
}

function KiraBolBolumu({ varsayilanAy, onKiraBol }: { varsayilanAy: number; onKiraBol: (ay: number) => Promise<boolean> }) {
  const { t } = useT();
  const [ay, setAy] = useState(varsayilanAy > 0 ? varsayilanAy : 6);
  const [kurulu, setKurulu] = useState(false);
  const [yapiliyor, setYapiliyor] = useState(false);
  if (!kurulu) {
    return (
      <div className="flex flex-wrap items-end gap-2 rounded-xl bg-white/60 p-3 ring-1 ring-slate-200">
        <label className="text-xs text-slate-600">
          {t("kirabol_ay")}
          <input
            type="text"
            inputMode="numeric"
            dir="ltr"
            max={36}
            value={ay}
            onChange={(e) => setAy(Math.max(1, Math.min(36, parseSayi(e.target.value) ?? 1)))}
            className="mt-1 w-24 rounded-lg border border-slate-300 bg-white px-2 py-2 text-sm"
          />
        </label>
        <button
          type="button"
          onClick={() => setKurulu(true)}
          className="rounded-lg bg-indigo-700 px-3 py-1.5 text-sm text-white"
        >
          {t("kirabol_btn")}
        </button>
      </div>
    );
  }
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-xl bg-indigo-50 p-3 ring-1 ring-indigo-300">
      <span className="text-sm">{t("kirabol_emin")} ({ay})</span>
      <button
        type="button"
        disabled={yapiliyor}
        onClick={async () => {
          setYapiliyor(true);
          try {
            if (await onKiraBol(ay)) setKurulu(false);
          } finally {
            setYapiliyor(false);
          }
        }}
        className="rounded-lg bg-indigo-700 px-3 py-1.5 text-sm font-bold text-white disabled:opacity-50"
      >
        {yapiliyor ? "…" : t("kirabol_onay")}
      </button>
      <button type="button" onClick={() => setKurulu(false)} className="rounded-lg px-3 py-1.5 text-sm">
        {t("rep_giveUp")}
      </button>
    </div>
  );
}

type HafizaBilgi = {
  mod: string;
  kayitSayisi: number;
  mesajSayisi: number;
  yedekSayisi: number;
  sonYedek: string | null;
  veriKlasoru: string;
  groqAktif: boolean;
};

function HafizaBolumu({
  onYedekIndir,
  onYedekYukle,
  onSifirla,
}: {
  onYedekIndir: () => void;
  onYedekYukle: () => void;
  onSifirla: () => void;
}) {
  const [bilgi, setBilgi] = useState<HafizaBilgi | null>(null);
  const [sifirlaKurulu, setSifirlaKurulu] = useState(false);
  const { t } = useT();

  useEffect(() => {
    fetch("/api/hafiza")
      .then((r) => r.json())
      .then((j) => setBilgi(j as HafizaBilgi))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    if (!sifirlaKurulu) return;
    const t = setTimeout(() => setSifirlaKurulu(false), 6000);
    return () => clearTimeout(t);
  }, [sifirlaKurulu]);

  return (
    <div className="mt-5 rounded-2xl bg-slate-900 p-4 text-slate-100">
      <p className="font-hand inline-flex items-center gap-2 text-2xl text-emerald-200"><I name="db" size={20} /> {t("mem_title")}</p>
      {bilgi ? (
        <>
          <div className="mt-2 grid grid-cols-2 gap-2 text-sm md:grid-cols-4">
            <div className="rounded-xl bg-white/5 px-3 py-2">
              <p className="text-[10px] uppercase tracking-wider text-slate-400">{t("mem_mode")}</p>
              <p className="font-semibold">{bilgi.mod === "postgres" ? t("mem_dbFile") : t("mem_file")}</p>
            </div>
            <div className="rounded-xl bg-white/5 px-3 py-2">
              <p className="text-[10px] uppercase tracking-wider text-slate-400">{t("mem_records")}</p>
              <p className="font-semibold tabular-nums">{bilgi.kayitSayisi}</p>
            </div>
            <div className="rounded-xl bg-white/5 px-3 py-2">
              <p className="text-[10px] uppercase tracking-wider text-slate-400">{t("mem_chat")}</p>
              <p className="font-semibold tabular-nums">{bilgi.mesajSayisi}</p>
            </div>
            <div className="rounded-xl bg-white/5 px-3 py-2">
              <p className="text-[10px] uppercase tracking-wider text-slate-400">{t("mem_backupCount")}</p>
              <p className="font-semibold tabular-nums">{bilgi.yedekSayisi}</p>
            </div>
          </div>
          <p className="mt-2 truncate text-[11px] text-slate-400" title={bilgi.veriKlasoru}>
            {bilgi.veriKlasoru}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" onClick={onYedekIndir} className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-sm text-white">
              <I name="backup" size={14} /> {t("mem_download")}
            </button>
            <button type="button" onClick={onYedekYukle} className="inline-flex items-center gap-1.5 rounded-lg bg-white/10 px-3 py-1.5 text-sm">
              <I name="reset" size={14} /> {t("mem_restore")}
            </button>
          </div>
          <div className="mt-3 rounded-xl border border-rose-500/40 p-3">
            <p className="inline-flex items-center gap-1.5 text-xs text-rose-200"><I name="warn" size={13} /> {t("mem_danger")}</p>
            {sifirlaKurulu ? (
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setSifirlaKurulu(false);
                    onSifirla();
                  }}
                  className="rounded-lg bg-rose-600 px-3 py-1.5 text-sm font-bold text-white"
                >
                  {t("mem_yesReset")}
                </button>
                <button type="button" onClick={() => setSifirlaKurulu(false)} className="rounded-lg bg-white/10 px-3 py-1.5 text-sm">
                  {t("rep_giveUp")}
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setSifirlaKurulu(true)}
                className="inline-flex items-center gap-1.5 mt-2 rounded-lg border border-rose-400/60 px-3 py-1.5 text-sm text-rose-200"
              >
                <I name="delete" size={14} /> {t("mem_resetAll")}
              </button>
            )}
          </div>
        </>
      ) : (
        <p className="mt-2 text-sm text-slate-400">{t("mem_loading")}</p>
      )}
    </div>
  );
}

/** Sektör gösterimi + değiştirme (Ayarlar'dan; ilk seçim ekranı tekrar açılmaz). */
function SektorBolumu({ sektor }: { sektor?: string }) {
  const { t } = useT();
  const [seciliyor, setSeciliyor] = useState(false);
  const [hata, setHata] = useState<string | null>(null);
  const mevcut = sektorMu(sektor) ? sektor : null;

  async function degistir(yeni: string) {
    if (seciliyor || yeni === mevcut) return;
    setSeciliyor(true);
    setHata(null);
    try {
      const res = await fetch("/api/sector", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sektor: yeni }),
      });
      if (!res.ok) throw new Error("sector");
      // Panel modülleri sektörle belirlenir → tam yenileme en güvenlisi.
      window.location.reload();
    } catch {
      setHata(t("toast_saveFailed"));
      setSeciliyor(false);
    }
  }

  return (
    <div className="rounded-2xl bg-slate-900 p-4 text-slate-100">
      <p className="font-hand inline-flex items-center gap-2 text-2xl text-sky-200"><I name="globe" size={18} /> {t("set_sektor_baslik")}</p>
      <p className="mt-1 text-[11px] text-slate-400">{t("set_sektor_hint")}</p>
      <p className="mt-2 text-sm">
        {t("sk_sektor_mevcut")}:{" "}
        <span className="font-semibold text-teal-300">{mevcut ? t(sektorEtiketKey(mevcut)) : "—"}</span>
      </p>
      <div className="mt-2 grid grid-cols-2 gap-1.5">
        {SEKTORLER.map((s) => (
          <button
            key={s}
            type="button"
            disabled={seciliyor || s === mevcut}
            onClick={() => void degistir(s)}
            className={`min-h-10 rounded-lg px-2 py-1.5 text-xs font-semibold ring-1 disabled:opacity-50 ${
              s === mevcut ? "bg-teal-600 text-white ring-teal-500" : "bg-white/5 text-slate-200 ring-white/15 hover:bg-white/10"
            }`}
          >
            {t(sektorEtiketKey(s))}
          </button>
        ))}
      </div>
      {hata ? <p className="mt-2 text-xs text-rose-300">{hata}</p> : null}
    </div>
  );
}

function sektorEtiketKey(s: string): string {
  return s === "teknik-servis" ? "sk_sektor_teknik"
    : s === "terzi" ? "sk_sektor_terzi"
    : s === "ayakkabi" ? "sk_sektor_ayakkabi"
    : "sk_sektor_kt";
}

/** Sektöre özel WhatsApp hazır mesaj şablonları (işletme özel; boş = dil varsayılanı). */
const WA_SEKTOR_ALANLARI: Record<string, Array<{ key: string; etiket: string }>> = {
  "teknik-servis": [
    { key: "servis_kabul", etiket: "sk_wa_servis_kabul" },
    { key: "servis_ariza", etiket: "sk_wa_servis_ariza" },
    { key: "servis_onay", etiket: "sk_wa_servis_onay" },
    { key: "servis_tamir", etiket: "sk_wa_servis_tamir" },
    { key: "servis_teslim", etiket: "sk_wa_servis_teslim" },
  ],
  terzi: [
    { key: "terzi_alindi", etiket: "sk_wa_terzi_alindi" },
    { key: "terzi_prova", etiket: "sk_wa_terzi_prova" },
    { key: "terzi_teslim", etiket: "sk_wa_terzi_teslim" },
  ],
  ayakkabi: [
    { key: "ayakkabi_alindi", etiket: "sk_wa_ayk_alindi" },
    { key: "ayakkabi_hazir", etiket: "sk_wa_ayk_hazir" },
    { key: "ayakkabi_teslim", etiket: "sk_wa_ayk_teslim" },
  ],
  "kuru-temizleme": [
    { key: "kt_alindi", etiket: "sk_wa_kt_alindi" },
    { key: "kt_hazir", etiket: "sk_wa_kt_hazir" },
    { key: "kt_teslim", etiket: "sk_wa_kt_teslim" },
  ],
};

function WaSektorBolumu({ sektor }: { sektor?: string }) {
  const { t } = useT();
  const alanlar = (sektor && WA_SEKTOR_ALANLARI[sektor]) || null;
  const [sablonler, setSablonler] = useState<Record<string, string>>({});
  const [yuklendi, setYuklendi] = useState(false);
  const [kaydediyor, setKaydediyor] = useState(false);
  const [sonuc, setSonuc] = useState<string | null>(null);

  useEffect(() => {
    if (!alanlar) return;
    let iptal = false;
    void fetch("/api/sektor-ayarlar")
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { waSablonler?: Record<string, string> } | null) => {
        if (iptal) return;
        if (j?.waSablonler) setSablonler(j.waSablonler);
        setYuklendi(true);
      })
      .catch(() => { if (!iptal) setYuklendi(true); });
    return () => { iptal = true; };
  }, [sektor]);

  if (!alanlar) return null;

  async function kaydet() {
    setKaydediyor(true);
    setSonuc(null);
    try {
      const res = await fetch("/api/sektor-ayarlar", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ waSablonler: sablonler }),
      });
      if (!res.ok) throw new Error("wa");
      setSonuc(t("toast_settingsSaved"));
    } catch {
      setSonuc(t("toast_saveFailed"));
    } finally {
      setKaydediyor(false);
    }
  }

  return (
    <div className="rounded-2xl bg-emerald-950 p-4 text-emerald-50 ring-1 ring-emerald-900">
      <p className="font-hand inline-flex items-center gap-2 text-2xl text-emerald-200"><I name="phone" size={18} /> {t("set_waSektor_baslik")}</p>
      <p className="mt-1 text-[11px] text-emerald-300/80">{t("set_waSektor_hint")}</p>
      {!yuklendi ? (
        <p className="mt-2 text-sm text-emerald-200/70">…</p>
      ) : (
        <div className="mt-2 grid gap-2">
          {alanlar.map((a) => (
            <label key={a.key} className="text-xs">
              {t(a.etiket)}
              <textarea
                value={sablonler[a.key] ?? ""}
                onChange={(e) => setSablonler((prev) => ({ ...prev, [a.key]: e.target.value.slice(0, 500) }))}
                rows={2}
                dir="auto"
                className="mt-1 w-full rounded-lg border border-emerald-800 bg-emerald-900/40 px-2 py-1.5 text-sm text-emerald-50 outline-none focus:border-emerald-500"
              />
            </label>
          ))}
          <div className="flex items-center gap-2">
            <button
              type="button"
              disabled={kaydediyor}
              onClick={() => void kaydet()}
              className="min-h-10 rounded-lg bg-emerald-600 px-4 py-2 text-sm font-semibold text-white disabled:opacity-50"
            >
              {kaydediyor ? "…" : t("set_save")}
            </button>
            {sonuc ? <span className="text-xs text-emerald-200">{sonuc}</span> : null}
          </div>
        </div>
      )}
    </div>
  );
}

/** Güvenlik & şifre kurtarma: anne adı + telefon + gizli nesne + 6 haneli PIN (hash'li). */
function GuvenlikBolumu() {
  const { t } = useT();
  const [kayitli, setKayitli] = useState<boolean | null>(null);
  const [gizli, setGizli] = useState(false);
  const [anneAdi, setAnneAdi] = useState("");
  const [telefon, setTelefon] = useState("");
  const [gizliNesne, setGizliNesne] = useState("");
  const [pin, setPin] = useState("");
  const [pinTekrar, setPinTekrar] = useState("");
  const [kaydediyor, setKaydediyor] = useState(false);
  const [sonuc, setSonuc] = useState<string | null>(null);
  const [hata, setHata] = useState<string | null>(null);

  useEffect(() => {
    let iptal = false;
    void fetch("/api/kurtarma", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ action: "durum" }),
    })
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { kayitli?: boolean } | null) => {
        if (iptal) return;
        if (j && typeof j.kayitli === "boolean") setKayitli(j.kayitli);
        else setKayitli(null);
      })
      .catch(() => { if (!iptal) setKayitli(null); });
    return () => { iptal = true; };
  }, []);

  // Yerel modda (Supabase yok) kurtarma akışı yoktur → bölüm gizli kalır.
  if (kayitli === null && !gizli) return null;

  async function kaydetButon() {
    if (kaydediyor) return;
    setHata(null);
    setSonuc(null);
    if (anneAdi.trim().length < 2) { setHata(t("ayar_guv_anne")); return; }
    if (telefon.replace(/\D/g, "").length < 10) { setHata(t("ayar_guv_tel")); return; }
    if (!gizliNesne) { setHata(t("ayar_guv_nesne")); return; }
    if (!/^\d{6}$/.test(pin)) { setHata(t("ayar_guv_pin")); return; }
    if (pin !== pinTekrar) { setHata(t("giris_pinUyusmuyor")); return; }
    setKaydediyor(true);
    try {
      const res = await fetch("/api/kurtarma", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "kaydet", anneAdi, telefon, gizliNesne, pin }),
      });
      const j = (await res.json()) as { ok?: boolean; error?: string };
      if (!res.ok || !j.ok) throw new Error(j.error || "kaydet");
      setKayitli(true);
      setGizli(false);
      setAnneAdi(""); setTelefon(""); setGizliNesne(""); setPin(""); setPinTekrar("");
      setSonuc(t("ayar_guv_basili"));
    } catch {
      setHata(t("toast_saveFailed"));
    } finally {
      setKaydediyor(false);
    }
  }

  return (
    <div className="rounded-2xl bg-slate-900 p-4 text-slate-100">
      <p className="font-hand inline-flex items-center gap-2 text-2xl text-amber-200"><I name="shield" size={18} /> {t("ayar_guv_baslik")}</p>
      <p className="mt-1 text-[11px] text-slate-400">{t("ayar_guv_hint")}</p>
      {kayitli ? (
        <p className="mt-2 text-sm font-semibold text-emerald-300">✓ {t("ayar_guv_kayitli")}</p>
      ) : (
        <p className="mt-2 text-sm text-amber-200">{t("ayar_guv_kayitsiz")}</p>
      )}
      {!gizli && kayitli ? (
        <button
          type="button"
          onClick={() => setGizli(true)}
          className="mt-2 min-h-10 rounded-lg bg-white/10 px-3 py-1.5 text-sm font-semibold hover:bg-white/15"
        >
          {t("ayar_guv_kaydet")}
        </button>
      ) : null}
      {!kayitli || gizli ? (
        <div className="mt-2 grid gap-2">
          <input
            value={anneAdi}
            onChange={(e) => setAnneAdi(e.target.value)}
            placeholder={t("ayar_guv_anne")}
            maxLength={40}
            autoComplete="off"
            className="min-h-11 w-full rounded-lg border border-slate-600 bg-white/5 px-3 py-2 text-sm outline-none focus:border-teal-500"
          />
          <input
            value={telefon}
            onChange={(e) => setTelefon(e.target.value)}
            placeholder={t("ayar_guv_tel")}
            inputMode="tel"
            dir="ltr"
            maxLength={20}
            autoComplete="tel"
            className="min-h-11 w-full rounded-lg border border-slate-600 bg-white/5 px-3 py-2 text-sm outline-none focus:border-teal-500"
          />
          <select
            value={gizliNesne}
            onChange={(e) => setGizliNesne(e.target.value)}
            className="min-h-11 w-full rounded-lg border border-slate-600 bg-white/5 px-3 py-2 text-sm outline-none focus:border-teal-500"
            aria-label={t("ayar_guv_nesne")}
          >
            <option value="">{t("ayar_guv_nesne")}</option>
            {GIZLI_NESNELER.map((n) => (
              <option key={n} value={n} className="text-slate-900">{n}</option>
            ))}
          </select>
          <div className="grid grid-cols-2 gap-2">
            <input
              value={pin}
              onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
              placeholder={t("ayar_guv_pin")}
              inputMode="numeric"
              dir="ltr"
              autoComplete="off"
              className="min-h-11 w-full rounded-lg border border-slate-600 bg-white/5 px-3 py-2 text-center text-sm tracking-[0.3em] outline-none focus:border-teal-500"
            />
            <input
              value={pinTekrar}
              onChange={(e) => setPinTekrar(e.target.value.replace(/\D/g, "").slice(0, 6))}
              placeholder={t("giris_pinTekrar")}
              inputMode="numeric"
              dir="ltr"
              autoComplete="off"
              className="min-h-11 w-full rounded-lg border border-slate-600 bg-white/5 px-3 py-2 text-center text-sm tracking-[0.3em] outline-none focus:border-teal-500"
            />
          </div>
          {hata ? <p className="text-xs text-rose-300">{hata}</p> : null}
          {sonuc ? <p className="text-xs text-emerald-300">{sonuc}</p> : null}
          <button
            type="button"
            disabled={kaydediyor}
            onClick={() => void kaydetButon()}
            className="min-h-11 rounded-lg bg-amber-500 px-4 py-2 text-sm font-bold text-slate-900 disabled:opacity-50"
          >
            {kaydediyor ? "…" : t("ayar_guv_kaydet")}
          </button>
        </div>
      ) : null}
    </div>
  );
}

export function SettingsModal({ open, ayarlar, onClose, onSave, onYedekIndir, onYedekYukle, onSifirla, onKiraBol, sub, sektor }: SettingsProps) {
  const { t, currency } = useT();
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto overscroll-contain bg-black/50 p-3 pb-[calc(1rem+env(safe-area-inset-bottom,0px))] sm:p-4">
      <form
        className="scroll-thin my-auto max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-2xl bg-[#fafafa] p-4 shadow-2xl sm:p-6"
        onSubmit={async (e) => {
          e.preventDefault();
          const form = e.currentTarget;
          const data = new FormData(form);
          // FormData her zaman string döner; yine de File olasılığına karşı String() ile sabitliyoruz.
          const al = (ad: string) => String(data.get(ad) ?? "");
          const kiraTutari = sayiVeyaSifir(al("kiraTutari"));
          const kiraPeriyodu = Math.max(1, Math.round(sayiVeyaSifir(al("kiraPeriyodu")) || 6));
          await onSave({
            isletmeAdi: al("isletmeAdi"),
            kiraTutari,
            kiraPeriyodu,
            aylikKiraKarsiligi: kiraPeriyodu ? kiraTutari / kiraPeriyodu : 0,
            kiraSonrakiTarih: al("kiraSonrakiTarih") || null,
            acilisBakiyesi: sayiVeyaSifir(al("acilisBakiyesi")),
            whatsappIsletme: kodBirlestir(String(data.get("waUlkeKod") ?? ""), String(data.get("whatsappIsletme") || "")),
            waSablonAlindi: String(data.get("waSablonAlindi") || "").slice(0, 500),
            waSablonHazir: String(data.get("waSablonHazir") || "").slice(0, 500),
            googleYorumLink: String(data.get("googleYorumLink") || "").trim().slice(0, 300),
          });
          onClose();
        }}
      >
        <p className="font-hand text-3xl">{t("set_title")}</p>
        <div className="mt-4 grid gap-3">
          <label className="text-sm">
            {t("set_shop")}
            <input name="isletmeAdi" defaultValue={ayarlar.isletmeAdi} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2" />
          </label>
          <div className="grid grid-cols-1 gap-3 min-[380px]:grid-cols-2">
            <label className="text-sm">
              {t("set_rent")} ({currency})
              <input name="kiraTutari" type="text" inputMode="decimal" dir="ltr" step="0.01" defaultValue={ayarlar.kiraTutari} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2" />
            </label>
            <label className="text-sm">
              {t("set_period")}
              <input name="kiraPeriyodu" type="text" inputMode="numeric" dir="ltr" defaultValue={ayarlar.kiraPeriyodu} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2" />
            </label>
          </div>
          <p className="text-xs text-slate-600">
            {t("set_periodHint")}
          </p>
          <label className="text-sm">
            {t("set_nextRent")}
            <input name="kiraSonrakiTarih" type="date" defaultValue={ayarlar.kiraSonrakiTarih ?? ""} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2" />
          </label>
          <label className="text-sm">
            {t("set_opening")} ({currency})
            <input name="acilisBakiyesi" type="text" inputMode="decimal" dir="ltr" step="0.01" defaultValue={ayarlar.acilisBakiyesi} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2" />
          </label>
          <KiraBolBolumu varsayilanAy={ayarlar.kiraPeriyodu} onKiraBol={onKiraBol} />
          <label className="text-sm">
            {t("set_waIsletme")}
            <span className="mt-1 flex gap-2">
              {(() => {
                const [varsayilanKod, varsayilanNo] = kodAyir(ayarlar.whatsappIsletme);
                return (
                  <>
                    <select name="waUlkeKod" defaultValue={varsayilanKod} dir="ltr" className="w-28 shrink-0 rounded-lg border border-slate-300 bg-white px-2 py-2">
                      {ULKE_KODLARI.map((u) => (
                        <option key={u.etiket} value={u.kod}>{u.etiket}</option>
                      ))}
                    </select>
                    <input name="whatsappIsletme" defaultValue={varsayilanNo} placeholder="555 123 45 67" inputMode="tel" dir="ltr" className="min-w-0 flex-1 rounded-lg border border-slate-300 bg-white px-3 py-2" />
                  </>
                );
              })()}
            </span>
          </label>
          <label className="text-sm">
            {t("set_googleYorum")}
            <input name="googleYorumLink" defaultValue={ayarlar.googleYorumLink} placeholder="https://" dir="ltr" className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2" />
          </label>
          <label className="text-sm">
            {t("set_waSablonAlindi")}
            <textarea name="waSablonAlindi" defaultValue={ayarlar.waSablonAlindi} rows={2} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2" />
          </label>
          <label className="text-sm">
            {t("set_waSablonHazir")}
            <textarea name="waSablonHazir" defaultValue={ayarlar.waSablonHazir} rows={2} className="mt-1 w-full rounded-lg border border-slate-300 bg-white px-3 py-2" />
          </label>
          <p className="text-xs text-slate-600">{t("set_waSablonHint")}</p>
        </div>
        <div className="mt-5 grid gap-3">
          <SektorBolumu sektor={sektor} />
          <WaSektorBolumu sektor={sektor} />
          <GuvenlikBolumu />
        </div>
        <AbonelikBolumu sub={sub} />
        <HafizaBolumu onYedekIndir={onYedekIndir} onYedekYukle={onYedekYukle} onSifirla={onSifirla} />
        <div className="sticky bottom-0 mt-5 flex justify-end gap-2 border-t border-slate-200 bg-[#fafafa] py-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))]">
          <button type="button" onClick={onClose} className="min-h-11 rounded-lg px-4 py-2 text-sm sm:min-h-0">
            {t("set_giveUp")}
          </button>
          <button type="submit" className="min-h-11 rounded-lg bg-slate-900 px-4 py-2 text-sm text-white sm:min-h-0">
            {t("set_save")}
          </button>
        </div>
      </form>
    </div>
  );
}

type TelefonBilgi = {
  ip: string;
  port: number;
  url: string;
  qr: string | null;
};

/** Telefonda aç: aynı Wi-Fi'den karekodla bağlan. */
export function TelefonModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const { t } = useT();
  const [bilgi, setBilgi] = useState<TelefonBilgi | null>(null);
  const [kopya, setKopya] = useState(false);
  const [kurabilir, setKurabilir] = useState(false);
  const [kuruldu, setKuruldu] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setBilgi(null);
    fetch("/api/telefon")
      .then((r) => r.json())
      .then((j) => setBilgi(j as TelefonBilgi))
      .catch(() => undefined);
  }, [open ]);

  useEffect(() => {
    const yakala = (e: Event) => {
      e.preventDefault();
      (window as unknown as { __kurOlay?: { prompt: () => void; userChoice: Promise<{ outcome: string }> } }).__kurOlay = e as unknown as {
        prompt: () => void;
        userChoice: Promise<{ outcome: string }>;
      };
      setKurabilir(true);
    };
    window.addEventListener("beforeinstallprompt", yakala);
    return () => window.removeEventListener("beforeinstallprompt", yakala);
  }, []);

  async function kur() {
    const olay = (window as unknown as { __kurOlay?: { prompt: () => void; userChoice: Promise<{ outcome: string }> } }).__kurOlay;
    if (!olay) {
      setKuruldu("Install from your phone browser menu (see instructions above).");
      return;
    }
    try {
      olay.prompt();
      const secim = await olay.userChoice;
      setKuruldu(secim.outcome === "accepted" ? "Installing — Shop Ledger will appear on your home screen." : "Cancelled — you can also install from the menu.");
      if (secim.outcome === "accepted") setKurabilir(false);
    } catch {
      setKuruldu("Failed — try from the menu.");
    }
  }

  useEffect(() => {
    if (!kopya) return;
    const t = setTimeout(() => setKopya(false), 2000);
    return () => clearTimeout(t);
  }, [kopya]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto overscroll-contain bg-black/50 p-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))]">
      <div className="scroll-thin my-auto max-h-[92dvh] w-full max-w-sm overflow-y-auto rounded-2xl bg-[#fafafa] p-5 text-center shadow-2xl sm:p-6">
        <p className="font-hand text-3xl">📱 {t("phone_title")}</p>
        <p className="mt-1 text-xs text-slate-600">{t("phone_sub")}</p>
        {bilgi ? (
          <>
            {bilgi.qr ? (
              <img src={bilgi.qr} alt="QR" className="mx-auto mt-3 h-52 w-52 rounded-xl bg-white p-2 ring-1 ring-slate-300" />
            ) : null}
            <p className="mt-3 font-mono text-lg font-bold text-slate-900">{bilgi.url}</p>
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard?.writeText(bilgi.url).then(
                  () => setKopya(true),
                  () => undefined,
                );
              }}
              className="mt-2 inline-flex items-center gap-1.5 rounded-lg bg-slate-900 px-4 py-1.5 text-sm text-white"
            >
              {kopya ? (<><I name="check" size={14} /> {t("phone_copied")}</>) : t("phone_copy")}
            </button>
          </>
        ) : null}
        {kurabilir ? (
          <button
            type="button"
            onClick={() => void kur()}
            className="mt-3 inline-flex items-center gap-1.5 rounded-xl bg-emerald-600 px-5 py-2.5 text-sm font-bold text-white shadow hover:bg-emerald-500"
          >
            <I name="download" size={16} /> {t("install_app")}
          </button>
        ) : null}
        {kuruldu ? <p className="mt-2 text-xs text-slate-600">{kuruldu}</p> : null}
        <button type="button" onClick={onClose} className="mt-4 rounded-lg px-4 py-2 text-sm text-slate-600">
          {t("phone_close")}
        </button>
      </div>
    </div>
  );
}
