"use client";

import { useState } from "react";
import { useT } from "@/lib/i18n";
import { formatMoneyLocale } from "@/lib/format";
import { SERVIS_DURUMLARI, type ServisDurum, type ServisKaydi } from "@/lib/sector";
import { waGonderenOnay, waLink, waMesajKur, type WaKind } from "@/lib/wa-mesaj";
import { Modal, ServisDurumRozet } from "./sektor-ui";

export type ServisDetayKaydi = ServisKaydi & {
  gecmis: { id: string; durum: ServisDurum; tarih: string }[];
};

/**
 * Servis detay: tüm alanlar, durum geçmişi (tarih/saatli), durum değişikliği,
 * garanti, ödeme (kapora/kalan + gelire işle — çift kayıt koruması),
 * WhatsApp şablonları ve etiket kısayolu. Fotoğraf YOK.
 */
export function ServisDetay({
  servis,
  dukkanAdi,
  gonderenNo,
  waOzel,
  open,
  onClose,
  onDegisti,
  onDuzenle,
  onEtiket,
}: {
  servis: ServisDetayKaydi | null;
  dukkanAdi: string;
  gonderenNo?: string;
  waOzel?: Record<string, string>;
  open: boolean;
  onClose: () => void;
  onDegisti: () => void;
  onDuzenle: (s: ServisKaydi) => void;
  onEtiket: (s: ServisKaydi) => void;
}) {
  const { t, intl, currency } = useT();
  const fm = (v: number) => formatMoneyLocale(v, intl, currency);
  const [busy, setBusy] = useState(false);
  const [mesaj, setMesaj] = useState<string | null>(null);

  async function durumGuncelle(durum: ServisDurum) {
    if (!servis || busy) return;
    setBusy(true);
    setMesaj(null);
    try {
      const res = await fetch(`/api/servis/${servis.id}/durum`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ durum }),
      });
      if (!res.ok) throw new Error("durum");
      onDegisti();
    } catch {
      setMesaj(t("toast_saveFailed"));
    } finally {
      setBusy(false);
    }
  }

  async function gelireIsle(tip: "kapora" | "tam") {
    if (!servis || busy) return;
    setBusy(true);
    setMesaj(null);
    try {
      const res = await fetch(`/api/servis/${servis.id}/gelir`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ tip }),
      });
      if (res.status === 409) {
        setMesaj(t("sk_svs_zatenIslendi"));
        onDegisti();
        return;
      }
      if (!res.ok) throw new Error("gelir");
      setMesaj(t("sk_svs_kayitOlusturuldu"));
      onDegisti();
    } catch {
      setMesaj(t("toast_saveFailed"));
    } finally {
      setBusy(false);
    }
  }

  async function sil() {
    if (!servis || busy) return;
    if (!window.confirm(t("sk_svs_silOnay"))) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/servis/${servis.id}`, { method: "DELETE" });
      if (res.ok) {
        onClose();
        onDegisti();
      }
    } finally {
      setBusy(false);
    }
  }

  function waGonder(kind: WaKind) {
    if (!servis) return;
    const ad = [servis.musteriAd, servis.musteriSoyad].filter(Boolean).join(" ");
    const hizmet = [servis.marka, servis.model].filter(Boolean).join(" ") || servis.cihazTuru || "cihaz";
    // Mesaj kullanıcının arayüz dilinde kurulur (şablon önceliği: işletme özel > sektör varsayılanı).
    const metin = waMesajKur(kind, { ad, hizmet, dukkan: dukkanAdi, kod: servis.servisNo }, getLocaleSafe(), waOzel);
    const link = waLink(servis.musteriTelefon, metin);
    if (!link) {
      setMesaj(t("mus_phone") + "?");
      return;
    }
    if (!waGonderenOnay(gonderenNo || "", t("wa_gonderenOnay").replace("{n}", gonderenNo || ""))) return;
    window.open(link, "_blank", "noopener");
  }

  if (!servis) return null;

  const adSoyad = [servis.musteriAd, servis.musteriSoyad].filter(Boolean).join(" ");
  const cihaz = [servis.cihazTuru, servis.marka, servis.model].filter(Boolean).join(" ");

  return (
    <Modal open={open} onClose={onClose} title={`${t("sk_svs_detay")} — ${servis.servisNo}`} wide>
      <div className="grid gap-4">
        {/* Üst özet */}
        <div className="flex flex-wrap items-center gap-2">
          <ServisDurumRozet durum={servis.durum} t={t} />
          <span className="font-mono text-sm font-bold text-slate-900">{servis.servisNo}</span>
          <span className="ml-auto text-xs text-slate-400">{new Date(servis.olusturmaZamani).toLocaleString(intl)}</span>
        </div>

        {/* Müşteri + cihaz */}
        <div className="grid gap-2 sm:grid-cols-2">
          <Kutu baslik={t("sk_svs_musteri")}>
            <p className="font-semibold text-slate-900">{adSoyad || "—"}</p>
            {servis.musteriTelefon ? (
              <a href={`tel:${servis.musteriTelefon}`} className="text-sm text-teal-700 underline" dir="ltr">{servis.musteriTelefon}</a>
            ) : null}
          </Kutu>
          <Kutu baslik={t("sk_svs_cihaz")}>
            <p className="font-semibold text-slate-900">{cihaz || "—"}</p>
            <p className="text-xs text-slate-500">
              {servis.renk ? `${servis.renk} · ` : ""}
              {servis.imei ? `IMEI: ${servis.imei} · ` : ""}
              {servis.seriNo ? `SN: ${servis.seriNo}` : ""}
            </p>
          </Kutu>
        </div>

        {/* Arıza */}
        {(servis.arizaBildirim || servis.arizaAciklama || servis.incelemeSonucu || servis.yapilacakIslem || servis.yedekParcalar) ? (
          <Kutu baslik={t("sk_svs_ariza")}>
            {servis.arizaBildirim ? <Satir etiket={t("sk_f_arizaBildirim")} deger={servis.arizaBildirim} /> : null}
            {servis.arizaAciklama ? <Satir etiket={t("sk_f_arizaAciklama")} deger={servis.arizaAciklama} /> : null}
            {servis.incelemeSonucu ? <Satir etiket={t("sk_f_inceleme")} deger={servis.incelemeSonucu} /> : null}
            {servis.yapilacakIslem ? <Satir etiket={t("sk_f_islem")} deger={servis.yapilacakIslem} /> : null}
            {servis.yedekParcalar ? <Satir etiket={t("sk_f_parcalar")} deger={servis.yedekParcalar} /> : null}
          </Kutu>
        ) : null}

        {/* Fiziksel durum */}
        {(servis.ekranDurumu || servis.kasaDurumu || servis.hasarAciklama || servis.aksesuarlar) ? (
          <Kutu baslik="Fiziksel durum">
            {servis.ekranDurumu ? <Satir etiket={t("sk_f_ekran")} deger={servis.ekranDurumu} /> : null}
            {servis.kasaDurumu ? <Satir etiket={t("sk_f_kasa")} deger={servis.kasaDurumu} /> : null}
            <Satir etiket={t("sk_f_aciliyor")} deger={servis.aciliyorMu ? t("sk_f_aciliyor_evet") : t("sk_f_aciliyor_hayir")} />
            {servis.hasarAciklama ? <Satir etiket={t("sk_f_hasar")} deger={servis.hasarAciklama} /> : null}
            {servis.aksesuarlar ? <Satir etiket={t("sk_f_aksesuar")} deger={servis.aksesuarlar} /> : null}
          </Kutu>
        ) : null}

        {/* Ödeme + muhasebe */}
        <Kutu baslik={t("sk_svs_odeme")}>
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            <Ozet kutu={t("sk_f_iscilik")} deger={fm(servis.iscilikUcreti)} />
            <Ozet kutu={t("sk_f_parcaMaliyeti")} deger={fm(servis.parcaMaliyeti)} />
            <Ozet kutu={t("sk_f_toplam")} deger={fm(servis.toplamUcret)} vurgulu />
            <Ozet kutu={t("sk_f_kalan")} deger={fm(servis.kalan)} />
          </div>
          <p className="mt-2 text-xs text-slate-500">
            {t("sk_f_kapora")}: <span className="font-semibold tabular-nums">{fm(servis.kapora)}</span>
            {servis.kaporaIslendi ? " ✓" : ""} · {t("sk_f_odemeTipi")}: <span className="font-semibold">{t(`pay_${servis.odemeTipi === "Havale" ? "transfer" : servis.odemeTipi === "Kart" ? "card" : "cash"}`)}</span>
            {servis.gelirIslendi ? " · gelire işlendi ✓" : ""}
          </p>
          <p className="mt-1 text-[11px] text-slate-400">{t("sk_svs_muhasebeIpucu")}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            {servis.kapora > 0 && !servis.kaporaIslendi ? (
              <button type="button" disabled={busy} onClick={() => void gelireIsle("kapora")} className="min-h-11 rounded-xl bg-teal-700 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">
                {t("sk_svs_kaporaiisle")} ({fm(servis.kapora)})
              </button>
            ) : null}
            {!servis.gelirIslendi && servis.durum !== "iptal" ? (
              <button type="button" disabled={busy} onClick={() => void gelireIsle("tam")} className="min-h-11 rounded-xl bg-slate-900 px-3 py-2 text-xs font-semibold text-white disabled:opacity-50">
                {t("sk_svs_gelireIsle")} ({fm(servis.kaporaIslendi ? servis.kalan : servis.toplamUcret)})
              </button>
            ) : null}
          </div>
        </Kutu>

        {/* Garanti */}
        {servis.garantiAy > 0 ? (
          <Kutu baslik={t("sk_svs_garanti")}>
            <p className="text-sm">
              {t("sk_svs_garantiBaslangic")}: <span className="font-semibold">{servis.garantiBaslangic || "—"}</span> ·{" "}
              {servis.garantiAy} ay · {t("sk_svs_garantiBitis")}: <span className="font-semibold">{servis.garantiBitis || "—"}</span>
            </p>
            {servis.teslimTarihi ? <p className="mt-1 text-xs text-slate-500">Teslim: {servis.teslimTarihi}</p> : null}
          </Kutu>
        ) : null}

        {/* Durum geçmişi + değiştirme */}
        <Kutu baslik={t("sk_svs_gecmis")}>
          <ol className="mb-3 grid gap-1">
            {servis.gecmis.slice().reverse().map((g) => (
              <li key={g.id} className="flex items-center gap-2 text-xs">
                <span className="h-1.5 w-1.5 shrink-0 rounded-full bg-teal-600" />
                <ServisDurumRozet durum={g.durum} t={t} />
                <span className="ml-auto tabular-nums text-slate-400">{new Date(g.tarih).toLocaleString(intl)}</span>
              </li>
            ))}
          </ol>
          <div className="flex flex-wrap gap-1.5">
            {SERVIS_DURUMLARI.map((d) => (
              <button
                key={d}
                type="button"
                disabled={busy || d === servis.durum}
                onClick={() => void durumGuncelle(d)}
                className={`min-h-9 rounded-full px-2.5 py-1 text-[11px] font-semibold ring-1 disabled:opacity-40 ${d === servis.durum ? "bg-slate-900 text-white ring-slate-900" : "bg-white text-slate-700 ring-slate-300 hover:bg-slate-50"}`}
              >
                {t(`sk_durum_${d}`)}
              </button>
            ))}
          </div>
        </Kutu>

        {/* WhatsApp */}
        <Kutu baslik={t("sk_svs_waBaslik")}>
          <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
            {(["servis_kabul", "servis_ariza", "servis_onay", "servis_tamir", "servis_teslim"] as WaKind[]).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => waGonder(k)}
                className="flex min-h-11 items-center gap-2 rounded-xl bg-emerald-50 px-3 py-2 text-left text-xs font-semibold text-emerald-900 ring-1 ring-emerald-200 hover:bg-emerald-100"
              >
                <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-emerald-600 text-white">✆</span>
                {t(`sk_wa_${k}`)}
              </button>
            ))}
          </div>
          <p className="mt-1 text-[11px] text-slate-400">Mesaj WhatsApp&apos;ta açılır; göndermeden önce siz onaylarsınız.</p>
        </Kutu>

        {mesaj ? <p className="rounded-xl bg-teal-50 px-3 py-2 text-sm text-teal-900 ring-1 ring-teal-200">{mesaj}</p> : null}

        {/* Eylemler */}
        <div className="flex flex-wrap gap-2 border-t border-slate-100 pt-3">
          <button type="button" onClick={() => onDuzenle(servis)} className="min-h-11 rounded-xl bg-white px-4 py-2 text-sm font-semibold text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50">
            {t("sk_svs_duzenle")}
          </button>
          <button type="button" onClick={() => onEtiket(servis)} className="min-h-11 rounded-xl bg-white px-4 py-2 text-sm font-semibold text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50">
            🖨 {t("sk_svs_etiket")}
          </button>
          <button type="button" disabled={busy} onClick={() => void sil()} className="ml-auto min-h-11 rounded-xl bg-rose-50 px-4 py-2 text-sm font-semibold text-rose-700 ring-1 ring-rose-200 hover:bg-rose-100">
            {t("sk_svs_sil")}
          </button>
        </div>
      </div>
    </Modal>
  );
}

function Kutu({ baslik, children }: { baslik: string; children: React.ReactNode }) {
  return (
    <section className="rounded-2xl bg-slate-50 p-3 ring-1 ring-slate-200">
      <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-teal-700">{baslik}</h3>
      {children}
    </section>
  );
}

function Satir({ etiket, deger }: { etiket: string; deger: string }) {
  return (
    <p className="mb-1 text-sm last:mb-0">
      <span className="font-semibold text-slate-600">{etiket}:</span>{" "}
      <span className="text-slate-800">{deger}</span>
    </p>
  );
}

function Ozet({ kutu, deger, vurgulu = false }: { kutu: string; deger: string; vurgulu?: boolean }) {
  return (
    <div className={`rounded-xl px-2.5 py-1.5 ring-1 ${vurgulu ? "bg-white ring-slate-300" : "bg-white/60 ring-slate-200"}`}>
      <p className="text-[10px] uppercase tracking-wide text-slate-500">{kutu}</p>
      <p className={`text-sm font-bold tabular-nums ${vurgulu ? "text-slate-900" : "text-slate-700"}`}>{deger}</p>
    </div>
  );
}

/** IMEI/SN detayda tam gösterilir (maskesiz yalnızca kartı açan işletme sahibi görür; etikette maskelidir). */
function getLocaleSafe(): string {
  try {
    if (typeof window === "undefined") return "tr";
    const v = window.localStorage.getItem("tailor-locale");
    return v || "tr";
  } catch {
    return "tr";
  }
}
