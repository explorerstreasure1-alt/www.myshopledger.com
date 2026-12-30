"use client";

import { useMemo, useState } from "react";
import { useT } from "@/lib/i18n";
import { CIHAZ_TURLERI, round2, type ServisGirdi, type ServisKaydi, type ServisOdemeTipi } from "@/lib/sector";
import { Field, NumInput, SelectInput, TextArea, TextInput, DateInput } from "./sektor-ui";

export type ServisFormDeger = ServisGirdi & { ad: string; soyad: string; telefon: string };

const bosForm = {
  ad: "",
  soyad: "",
  telefon: "",
  cihazTuru: "Telefon",
  marka: "",
  model: "",
  imei: "",
  seriNo: "",
  renk: "",
  arizaBildirim: "",
  arizaAciklama: "",
  incelemeSonucu: "",
  yapilacakIslem: "",
  yedekParcalar: "",
  iscilikUcreti: 0,
  parcaMaliyeti: 0,
  tahminiTeslim: "",
  kapora: 0,
  ekranDurumu: "",
  kasaDurumu: "",
  aciliyorMu: true,
  hasarAciklama: "",
  aksesuarlar: "",
  odemeTipi: "Nakit" as ServisOdemeTipi,
  garantiAy: 0,
};

/**
 * Cihaz kabulü / servis düzenleme formu.
 * Fotoğraf alanı YOKTUR (talimat gereği tüm kayıtlar metin/seçim ile).
 * Toplam = işçilik + parça; kalan = toplam - kapora (canlı hesaplanır).
 */
export function ServisForm({
  duzenlenen,
  oneriler,
  onKaydet,
  onVazgeç,
  kaydediliyor,
}: {
  duzenlenen?: ServisKaydi | null;
  oneriler?: { markalar: string[]; modeller: string[] };
  onKaydet: (deger: ServisFormDeger) => void | Promise<void>;
  onVazgeç: () => void;
  kaydediliyor?: boolean;
}) {
  const { t } = useT();
  const [f, setF] = useState(() => {
    if (!duzenlenen) return { ...bosForm };
    return {
      ...bosForm,
      ad: duzenlenen.musteriAd,
      soyad: duzenlenen.musteriSoyad,
      telefon: duzenlenen.musteriTelefon,
      cihazTuru: duzenlenen.cihazTuru || "Telefon",
      marka: duzenlenen.marka,
      model: duzenlenen.model,
      imei: duzenlenen.imei,
      seriNo: duzenlenen.seriNo,
      renk: duzenlenen.renk,
      arizaBildirim: duzenlenen.arizaBildirim,
      arizaAciklama: duzenlenen.arizaAciklama,
      incelemeSonucu: duzenlenen.incelemeSonucu,
      yapilacakIslem: duzenlenen.yapilacakIslem,
      yedekParcalar: duzenlenen.yedekParcalar,
      iscilikUcreti: duzenlenen.iscilikUcreti,
      parcaMaliyeti: duzenlenen.parcaMaliyeti,
      tahminiTeslim: duzenlenen.tahminiTeslim ?? "",
      kapora: duzenlenen.kapora,
      ekranDurumu: duzenlenen.ekranDurumu,
      kasaDurumu: duzenlenen.kasaDurumu,
      aciliyorMu: duzenlenen.aciliyorMu,
      hasarAciklama: duzenlenen.hasarAciklama,
      aksesuarlar: duzenlenen.aksesuarlar,
      odemeTipi: duzenlenen.odemeTipi,
      garantiAy: duzenlenen.garantiAy,
    };
  });
  const [hata, setHata] = useState<string | null>(null);

  const deg = <K extends keyof typeof bosForm>(anahtar: K, deger: (typeof bosForm)[K]) =>
    setF((prev) => ({ ...prev, [anahtar]: deger }));

  const toplam = useMemo(() => round2((Number(f.iscilikUcreti) || 0) + (Number(f.parcaMaliyeti) || 0)), [f.iscilikUcreti, f.parcaMaliyeti]);
  const kalan = useMemo(() => Math.max(0, round2(toplam - (Number(f.kapora) || 0))), [toplam, f.kapora]);

  function gonder(e: React.FormEvent) {
    e.preventDefault();
    if (!f.ad.trim() && !f.soyad.trim() && !f.telefon.trim()) {
      setHata(t("sk_f_ad"));
      return;
    }
    setHata(null);
    void onKaydet({
      ...f,
      musteriId: duzenlenen?.musteriId ?? null,
      musteriAd: f.ad,
      musteriSoyad: f.soyad,
      musteriTelefon: f.telefon,
      tahminiTeslim: f.tahminiTeslim || null,
    });
  }

  return (
    <form onSubmit={gonder} className="grid gap-4">
      {/* Müşteri */}
      <fieldset className="rounded-2xl bg-slate-50 p-3 ring-1 ring-slate-200">
        <legend className="px-1 text-xs font-bold uppercase tracking-wide text-teal-700">{t("sk_svs_musteri")}</legend>
        <div className="grid gap-2 sm:grid-cols-3">
          <Field label={t("sk_f_ad") + " *"}><TextInput value={f.ad} onChange={(e) => deg("ad", e.target.value)} maxLength={60} autoComplete="name" /></Field>
          <Field label={t("sk_f_soyad")}><TextInput value={f.soyad} onChange={(e) => deg("soyad", e.target.value)} maxLength={60} autoComplete="family-name" /></Field>
          <Field label={t("sk_f_telefon")}><TextInput value={f.telefon} onChange={(e) => deg("telefon", e.target.value)} inputMode="tel" maxLength={30} autoComplete="tel" /></Field>
        </div>
      </fieldset>

      {/* Cihaz */}
      <fieldset className="rounded-2xl bg-slate-50 p-3 ring-1 ring-slate-200">
        <legend className="px-1 text-xs font-bold uppercase tracking-wide text-teal-700">{t("sk_svs_cihaz")}</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          <Field label={t("sk_f_cihazTuru")}>
            <SelectInput value={f.cihazTuru} onChange={(e) => deg("cihazTuru", e.target.value)}>
              {CIHAZ_TURLERI.map((c) => <option key={c} value={c}>{c}</option>)}
            </SelectInput>
          </Field>
          <Field label={t("sk_f_renk")}><TextInput value={f.renk} onChange={(e) => deg("renk", e.target.value)} maxLength={40} /></Field>
          <Field label={t("sk_f_marka")}>
            <TextInput value={f.marka} onChange={(e) => deg("marka", e.target.value)} maxLength={60} list="servis-marka-oneri" />
            <datalist id="servis-marka-oneri">
              {(oneriler?.markalar ?? []).map((m) => <option key={m} value={m} />)}
            </datalist>
          </Field>
          <Field label={t("sk_f_model")}>
            <TextInput value={f.model} onChange={(e) => deg("model", e.target.value)} maxLength={80} list="servis-model-oneri" />
            <datalist id="servis-model-oneri">
              {(oneriler?.modeller ?? []).map((m) => <option key={m} value={m} />)}
            </datalist>
          </Field>
          <Field label={t("sk_f_imei")}><TextInput value={f.imei} onChange={(e) => deg("imei", e.target.value)} inputMode="numeric" maxLength={40} dir="ltr" /></Field>
          <Field label={t("sk_f_seri")}><TextInput value={f.seriNo} onChange={(e) => deg("seriNo", e.target.value)} maxLength={60} dir="ltr" /></Field>
        </div>
      </fieldset>

      {/* Arıza ve işlem */}
      <fieldset className="rounded-2xl bg-slate-50 p-3 ring-1 ring-slate-200">
        <legend className="px-1 text-xs font-bold uppercase tracking-wide text-teal-700">{t("sk_svs_ariza")}</legend>
        <div className="grid gap-2">
          <Field label={t("sk_f_arizaBildirim")}><TextArea value={f.arizaBildirim} onChange={(e) => deg("arizaBildirim", e.target.value)} maxLength={500} /></Field>
          <div className="grid gap-2 sm:grid-cols-2">
            <Field label={t("sk_f_arizaAciklama")}><TextArea value={f.arizaAciklama} onChange={(e) => deg("arizaAciklama", e.target.value)} maxLength={1000} /></Field>
            <Field label={t("sk_f_inceleme")}><TextArea value={f.incelemeSonucu} onChange={(e) => deg("incelemeSonucu", e.target.value)} maxLength={1000} /></Field>
          </div>
          <div className="grid gap-2 sm:grid-cols-2">
            <Field label={t("sk_f_islem")}><TextArea value={f.yapilacakIslem} onChange={(e) => deg("yapilacakIslem", e.target.value)} maxLength={500} /></Field>
            <Field label={t("sk_f_parcalar")}><TextArea value={f.yedekParcalar} onChange={(e) => deg("yedekParcalar", e.target.value)} maxLength={500} /></Field>
          </div>
        </div>
      </fieldset>

      {/* Fiziksel durum */}
      <fieldset className="rounded-2xl bg-slate-50 p-3 ring-1 ring-slate-200">
        <legend className="px-1 text-xs font-bold uppercase tracking-wide text-teal-700">{t("sk_f_ekran")}</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          <Field label={t("sk_f_ekran")}><TextInput value={f.ekranDurumu} onChange={(e) => deg("ekranDurumu", e.target.value)} maxLength={200} placeholder="Örn: çatlat, çizik yok" /></Field>
          <Field label={t("sk_f_kasa")}><TextInput value={f.kasaDurumu} onChange={(e) => deg("kasaDurumu", e.target.value)} maxLength={200} placeholder="Örn: hafif ezik" /></Field>
          <Field label={t("sk_f_aciliyor")}>
            <SelectInput value={f.aciliyorMu ? "evet" : "hayir"} onChange={(e) => deg("aciliyorMu", e.target.value === "evet")}>
              <option value="evet">{t("sk_f_aciliyor_evet")}</option>
              <option value="hayir">{t("sk_f_aciliyor_hayir")}</option>
            </SelectInput>
          </Field>
          <Field label={t("sk_f_aksesuar")}><TextInput value={f.aksesuarlar} onChange={(e) => deg("aksesuarlar", e.target.value)} maxLength={300} placeholder="Örn: şarj kablosu" /></Field>
          <Field label={t("sk_f_hasar")} className="sm:col-span-2"><TextArea value={f.hasarAciklama} onChange={(e) => deg("hasarAciklama", e.target.value)} maxLength={500} /></Field>
        </div>
      </fieldset>

      {/* Ödeme */}
      <fieldset className="rounded-2xl bg-slate-50 p-3 ring-1 ring-slate-200">
        <legend className="px-1 text-xs font-bold uppercase tracking-wide text-teal-700">{t("sk_svs_odeme")}</legend>
        <div className="grid gap-2 sm:grid-cols-2">
          <Field label={t("sk_f_iscilik")}><NumInput value={f.iscilikUcreti || ""} onChange={(e) => deg("iscilikUcreti", Number(e.target.value.replace(",", ".")) || 0)} /></Field>
          <Field label={t("sk_f_parcaMaliyeti")}><NumInput value={f.parcaMaliyeti || ""} onChange={(e) => deg("parcaMaliyeti", Number(e.target.value.replace(",", ".")) || 0)} /></Field>
          <div className="rounded-xl bg-white px-3 py-2 ring-1 ring-slate-200">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{t("sk_f_toplam")}</p>
            <p className="text-lg font-bold tabular-nums text-slate-900">{toplam.toFixed(2)}</p>
          </div>
          <Field label={t("sk_f_tahmini")}><DateInput value={f.tahminiTeslim} onChange={(e) => deg("tahminiTeslim", e.target.value)} /></Field>
          <Field label={t("sk_f_kapora")}><NumInput value={f.kapora || ""} onChange={(e) => deg("kapora", Number(e.target.value.replace(",", ".")) || 0)} /></Field>
          <div className="rounded-xl bg-white px-3 py-2 ring-1 ring-slate-200">
            <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{t("sk_f_kalan")}</p>
            <p className="text-lg font-bold tabular-nums text-slate-900">{kalan.toFixed(2)}</p>
          </div>
          <Field label={t("sk_f_odemeTipi")}>
            <SelectInput value={f.odemeTipi} onChange={(e) => deg("odemeTipi", e.target.value as ServisOdemeTipi)}>
              <option value="Nakit">{t("pay_cash")}</option>
              <option value="Kart">{t("pay_card")}</option>
              <option value="Havale">{t("pay_transfer")}</option>
            </SelectInput>
          </Field>
          <Field label={t("sk_f_garantiAy")}>
            <SelectInput value={String(f.garantiAy)} onChange={(e) => deg("garantiAy", Number(e.target.value))}>
              <option value="0">{t("sk_f_garanti_yok")}</option>
              <option value="1">1 ay</option>
              <option value="3">3 ay</option>
              <option value="6">6 ay</option>
              <option value="12">12 ay</option>
              <option value="24">24 ay</option>
            </SelectInput>
          </Field>
        </div>
      </fieldset>

      {hata ? <p className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-800 ring-1 ring-rose-200">{hata}</p> : null}

      <div className="flex gap-2">
        <button
          type="submit"
          disabled={kaydediliyor}
          className="min-h-12 flex-1 rounded-2xl bg-slate-900 px-4 py-3 text-sm font-semibold text-white disabled:opacity-50 sm:min-h-11"
        >
          {kaydediliyor ? "…" : t("sk_svs_kaydet")}
        </button>
        <button
          type="button"
          onClick={onVazgeç}
          className="min-h-12 rounded-2xl px-4 py-3 text-sm font-semibold text-slate-600 hover:bg-slate-100 sm:min-h-11"
        >
          {t("sk_sektor_iptal")}
        </button>
      </div>
    </form>
  );
}
