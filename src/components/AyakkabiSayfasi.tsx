"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useT } from "@/lib/i18n";
import { formatMoneyLocale, formatDate } from "@/lib/format";
import {
  AYAKKABI_DURUMLARI,
  AYAKKABI_ISLEMLERI,
  AYAKKABI_TURLERI,
  type AyakkabiDurum,
  type AyakkabiIsi,
} from "@/lib/sector";
import { waGonderenOnay, waLink, waMesajKur, type WaKind } from "@/lib/wa-mesaj";
import { I } from "./ui-icon";
import {
  AyakkabiDurumRozet,
  DateInput,
  Field,
  Modal,
  NumInput,
  SelectInput,
  TextArea,
  TextInput,
} from "./sektor-ui";

type Filtre = "tum" | AyakkabiDurum;

/** WA şablon tipi → i18n etiket anahtarı (sözlükte sk_wa_ayk_* biçiminde). */
const WA_AYK: Array<{ k: WaKind; etiket: string }> = [
  { k: "ayakkabi_alindi", etiket: "sk_wa_ayk_alindi" },
  { k: "ayakkabi_hazir", etiket: "sk_wa_ayk_hazir" },
  { k: "ayakkabi_teslim", etiket: "sk_wa_ayk_teslim" },
];

const FILTRELER: Array<{ id: Filtre; key: string }> = [
  { id: "tum", key: "sk_svs_f_tum" },
  { id: "alindi", key: "sk_ayk_d_alindi" },
  { id: "hazirlaniyor", key: "sk_ayk_d_hazirlaniyor" },
  { id: "tamamlandi", key: "sk_ayk_d_tamamlandi" },
  { id: "teslim", key: "sk_ayk_d_teslim" },
  { id: "iptal", key: "sk_ayk_d_iptal" },
];

type IsFormDeger = {
  ad: string;
  soyad: string;
  telefon: string;
  marka: string;
  model: string;
  tur: string;
  islemler: string[];
  malzeme: string;
  malzemeMaliyeti: number;
  iscilikUcreti: number;
  teslimTarihi: string;
  durum: AyakkabiDurum;
  not: string;
};

const bosForm: IsFormDeger = {
  ad: "",
  soyad: "",
  telefon: "",
  marka: "",
  model: "",
  tur: "",
  islemler: [],
  malzeme: "",
  malzemeMaliyeti: 0,
  iscilikUcreti: 0,
  teslimTarihi: "",
  durum: "alindi",
  not: "",
};

function isFormDoldur(is: AyakkabiIsi): IsFormDeger {
  return {
    ad: is.musteriAd,
    soyad: "",
    telefon: is.musteriTelefon,
    marka: is.marka,
    model: is.model,
    tur: is.tur,
    islemler: [...is.islemler],
    malzeme: is.malzeme,
    malzemeMaliyeti: is.malzemeMaliyeti,
    iscilikUcreti: is.iscilikUcreti,
    teslimTarihi: is.teslimTarihi ?? "",
    durum: is.durum,
    not: is.not,
  };
}

/**
 * Ayakkabı tamircisi paneli: iş kabulü (marka/model önerileriyle), işlem
 * çoklu seçimi, maliyet/işçilik takibi, durum güncelleme, arama ve filtre.
 * Fotoğraf özelliği YOKTUR (talimat gereği tüm kayıtlar metin/seçim ile).
 */
export function AyakkabiSayfasi() {
  const { t, intl, currency } = useT();
  const router = useRouter();
  const fm = (v: number) => formatMoneyLocale(v, intl, currency);

  const [isler, setIsler] = useState<AyakkabiIsi[]>([]);
  const [oneriler, setOneriler] = useState<{ markalar: string[]; modeller: string[] }>({ markalar: [], modeller: [] });
  const [yukleniyor, setYukleniyor] = useState(true);
  const [migrationHatasi, setMigrationHatasi] = useState(false);
  const [filtre, setFiltre] = useState<Filtre>("tum");
  const [arama, setArama] = useState("");
  const [formAcik, setFormAcik] = useState(false);
  const [duzenlenen, setDuzenlenen] = useState<AyakkabiIsi | null>(null);
  const [form, setForm] = useState<IsFormDeger>({ ...bosForm });
  const [kaydediliyor, setKaydediliyor] = useState(false);
  const [hata, setHata] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [dukkanAdi, setDukkanAdi] = useState("");
  const [gonderen, setGonderen] = useState("");
  const [waOzel, setWaOzel] = useState<Record<string, string>>({});
  const [detayId, setDetayId] = useState<string | null>(null);

  const tazele = useCallback(async () => {
    try {
      const res = await fetch("/api/ayakkabi");
      if (res.status === 503) {
        setMigrationHatasi(true);
        return;
      }
      if (!res.ok) return;
      const j = (await res.json()) as { isler: AyakkabiIsi[]; oneriler: { markalar: string[]; modeller: string[] } };
      setIsler(j.isler || []);
      if (j.oneriler) setOneriler(j.oneriler);
      setMigrationHatasi(false);
    } catch {
      /* bağlantı hatası: mevcut liste kalır */
    } finally {
      setYukleniyor(false);
    }
  }, []);

  useEffect(() => {
    void tazele();
    void fetch("/api/ayarlar")
      .then((r) => r.json())
      .then((j: { ayarlar?: { isletmeAdi?: string; whatsappIsletme?: string } }) => {
        setDukkanAdi(j.ayarlar?.isletmeAdi || "");
        setGonderen(j.ayarlar?.whatsappIsletme || "");
      })
      .catch(() => undefined);
    void fetch("/api/sektor-ayarlar")
      .then((r) => r.json())
      .then((j: { waSablonler?: Record<string, string> }) => setWaOzel(j.waSablonler || {}))
      .catch(() => undefined);
  }, [tazele]);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 2800);
    return () => clearTimeout(id);
  }, [toast]);

  const suzulmus = useMemo(() => {
    let liste = isler;
    const q = arama.trim().toLocaleLowerCase(intl);
    if (q) {
      liste = liste.filter((x) =>
        `${x.isNo} ${x.musteriAd} ${x.musteriTelefon} ${x.marka} ${x.model} ${x.tur} ${x.islemler.join(" ")}`.toLocaleLowerCase(intl).includes(q),
      );
    }
    if (filtre !== "tum") liste = liste.filter((x) => x.durum === filtre);
    return liste;
  }, [isler, arama, filtre, intl]);

  const istatistik = useMemo(() => {
    const acik = isler.filter((x) => x.durum === "alindi" || x.durum === "hazirlaniyor");
    return {
      acik: acik.length,
      hazir: isler.filter((x) => x.durum === "tamamlandi").length,
      teslim: isler.filter((x) => x.durum === "teslim").length,
      acikTutar: acik.reduce((s, x) => s + x.malzemeMaliyeti + x.iscilikUcreti, 0),
    };
  }, [isler]);

  function yeniAc() {
    setDuzenlenen(null);
    setForm({ ...bosForm });
    setHata(null);
    setFormAcik(true);
  }

  function duzenle(is: AyakkabiIsi) {
    setDuzenlenen(is);
    setForm(isFormDoldur(is));
    setHata(null);
    setFormAcik(true);
    setDetayId(null);
  }

  const deg = <K extends keyof IsFormDeger>(anahtar: K, deger: IsFormDeger[K]) =>
    setForm((prev) => ({ ...prev, [anahtar]: deger }));

  function islemDegis(islem: string, secili: boolean) {
    setForm((prev) => ({
      ...prev,
      islemler: secili ? [...prev.islemler, islem] : prev.islemler.filter((x) => x !== islem),
    }));
  }

  async function kaydet(e: React.FormEvent) {
    e.preventDefault();
    if (!form.ad.trim() && !form.telefon.trim()) {
      setHata(t("sk_ayk_musteri"));
      return;
    }
    setKaydediliyor(true);
    setHata(null);
    try {
      const body = {
        ad: form.ad,
        soyad: form.soyad,
        telefon: form.telefon,
        marka: form.marka,
        model: form.model,
        tur: form.tur,
        islemler: form.islemler,
        malzeme: form.malzeme,
        malzemeMaliyeti: form.malzemeMaliyeti,
        iscilikUcreti: form.iscilikUcreti,
        teslimTarihi: form.teslimTarihi || null,
        not: form.not,
        ...(duzenlenen ? { durum: form.durum } : {}),
      };
      const res = duzenlenen
        ? await fetch(`/api/ayakkabi/${duzenlenen.id}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          })
        : await fetch("/api/ayakkabi", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(body),
          });
      if (!res.ok) throw new Error("kayit");
      const j = (await res.json()) as { is?: AyakkabiIsi };
      setFormAcik(false);
      setDuzenlenen(null);
      setToast(duzenlenen ? t("toast_updated") : `${t("sk_ayk_isNo")}: ${j.is?.isNo ?? ""}`);
      await tazele();
      if (j.is?.id) setDetayId(j.is.id);
    } catch {
      setHata(t("toast_saveFailed"));
    } finally {
      setKaydediliyor(false);
    }
  }

  async function sil() {
    if (!duzenlenen) return;
    if (!window.confirm(t("sk_ayk_silOnay"))) return;
    try {
      const res = await fetch(`/api/ayakkabi/${duzenlenen.id}`, { method: "DELETE" });
      if (res.ok) {
        setFormAcik(false);
        setDetayId(null);
        setToast(t("toast_deleted"));
        await tazele();
      } else {
        setToast(t("toast_deleteFailed"));
      }
    } catch {
      setToast(t("toast_deleteFailed"));
    }
  }

  function waGonder(kind: WaKind, is: AyakkabiIsi) {
    const ad = is.musteriAd;
    const hizmet = [is.marka, is.model, is.tur].filter(Boolean).join(" ") || "ayakkabı";
    const metin = waMesajKur(kind, { ad, hizmet, dukkan: dukkanAdi, kod: is.isNo, tarih: is.teslimTarihi ?? "" }, getLocaleSafe(), waOzel);
    const link = waLink(is.musteriTelefon, metin);
    if (!link) {
      setToast(t("mus_phone") + "?");
      return;
    }
    if (!waGonderenOnay(gonderen || "", t("wa_gonderenOnay").replace("{n}", gonderen || ""))) return;
    window.open(link, "_blank", "noopener");
  }

  const detay = detayId ? isler.find((x) => x.id === detayId) ?? null : null;

  return (
    <div className="desk-app min-h-dvh">
      <div className="mx-auto flex min-h-dvh max-w-6xl flex-col px-3 py-3 pb-20 md:px-5 md:py-4 md:pb-6">
        {/* Üst bar */}
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-[24px] bg-white/85 px-3 py-2 ring-1 ring-slate-900/10">
          <button type="button" onClick={() => router.push("/app")} className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-slate-600 hover:bg-slate-100" aria-label={t("mus_back")}>
            <I name="chevD" size={18} className="rotate-90" />
          </button>
          <div className="min-w-0">
            <h1 className="font-hand truncate text-2xl leading-none sm:text-3xl">{t("sk_ayk_title")}</h1>
            <p className="truncate text-[11px] uppercase tracking-[0.14em] text-slate-500">{t("sk_ayk_sub")}</p>
          </div>
          <button
            type="button"
            onClick={yeniAc}
            className="ml-auto inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-700"
          >
            <I name="add" size={16} />
            <span className="hidden sm:inline">{t("sk_ayk_yeni")}</span>
            <span className="sm:hidden">+</span>
          </button>
        </div>

        {migrationHatasi ? (
          <div className="mb-3 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-300">
            {t("toast_partialSave")}: ayakkabi_isleri — Supabase SQL migration (001_sektor_modulleri.sql) henüz çalıştırılmadı.
          </div>
        ) : null}

        {/* İstatistikler */}
        <div className="mb-3 grid grid-cols-2 gap-2 md:grid-cols-4">
          <Istatistik etiket={t("sk_ayk_acikIs")} deger={String(istatistik.acik)} />
          <Istatistik etiket={t("sk_ayk_d_tamamlandi")} deger={String(istatistik.hazir)} />
          <Istatistik etiket={t("sk_ayk_d_teslim")} deger={String(istatistik.teslim)} />
          <Istatistik etiket={t("sk_svs_toplam")} deger={fm(istatistik.acikTutar)} />
        </div>

        {/* Filtreler + arama */}
        <div className="mb-3 grid gap-2">
          <div className="scroll-thin -mx-1 flex gap-1.5 overflow-x-auto px-1 pb-1">
            {FILTRELER.map((f) => (
              <button
                key={f.id}
                type="button"
                onClick={() => setFiltre(f.id)}
                className={`min-h-10 shrink-0 rounded-full px-3.5 py-1.5 text-xs font-semibold ring-1 ${filtre === f.id ? "bg-slate-900 text-white ring-slate-900" : "bg-white text-slate-700 ring-slate-300 hover:bg-slate-50"}`}
              >
                {t(f.key)}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-1.5 rounded-2xl bg-white/85 px-3 py-2 ring-1 ring-slate-900/10">
            <I name="search" size={15} className="shrink-0 text-slate-400" />
            <input
              value={arama}
              onChange={(e) => setArama(e.target.value)}
              placeholder={t("sk_ayk_search")}
              className="min-w-0 flex-1 bg-transparent text-sm outline-none"
              aria-label={t("sk_ayk_search")}
            />
            {arama ? (
              <button type="button" onClick={() => setArama("")} className="shrink-0 rounded-lg px-2 py-1 text-xs text-slate-400 hover:bg-slate-100" aria-label={t("close")}>
                ✕
              </button>
            ) : null}
          </div>
        </div>

        {/* Liste */}
        <div className="min-h-0 flex-1">
          {yukleniyor ? (
            <p className="py-10 text-center text-sm text-slate-400">…</p>
          ) : suzulmus.length === 0 ? (
            <div className="rounded-3xl bg-white/70 px-6 py-12 text-center ring-1 ring-slate-900/10">
              <I name="footprints" size={40} className="mx-auto mb-3 block opacity-40" />
              <p className="text-sm text-slate-500">{t("sk_ayk_empty")}</p>
            </div>
          ) : (
            <ul className="grid gap-2">
              {suzulmus.map((is) => (
                <li key={is.id}>
                  <button
                    type="button"
                    onClick={() => setDetayId(is.id)}
                    className="w-full rounded-2xl bg-white/90 px-3 py-3 text-left ring-1 ring-slate-900/10 transition hover:ring-teal-400 active:scale-[0.995] sm:px-4"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-bold text-slate-900">{is.isNo}</span>
                      <AyakkabiDurumRozet durum={is.durum} t={t} />
                      <span className="ml-auto text-xs tabular-nums text-slate-400">{formatDate(is.olusturmaZamani.slice(0, 10), intl)}</span>
                    </div>
                    <div className="mt-1.5 grid gap-1 text-sm sm:grid-cols-2">
                      <p className="min-w-0 truncate">
                        <span className="font-semibold text-slate-800">{is.musteriAd || "—"}</span>
                        {is.musteriTelefon ? <span className="ms-1.5 text-xs text-slate-500" dir="ltr">{is.musteriTelefon}</span> : null}
                      </p>
                      <p className="min-w-0 truncate text-slate-600">
                        {[is.marka, is.model, is.tur].filter(Boolean).join(" ") || "—"}
                      </p>
                    </div>
                    {is.islemler.length ? (
                      <div className="mt-1.5 flex flex-wrap gap-1">
                        {is.islemler.map((x) => (
                          <span key={x} className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">{x}</span>
                        ))}
                      </div>
                    ) : null}
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                      {is.teslimTarihi ? (
                        <span>
                          {t("sk_ayk_teslim")}: <span className="font-semibold tabular-nums">{formatDate(is.teslimTarihi, intl)}</span>
                        </span>
                      ) : null}
                      <span>
                        {t("sk_svs_toplam")}: <span className="font-bold tabular-nums text-slate-700">{fm(is.malzemeMaliyeti + is.iscilikUcreti)}</span>
                      </span>
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Yeni iş / düzenleme formu */}
      <Modal open={formAcik} onClose={() => { setFormAcik(false); setDuzenlenen(null); }} title={duzenlenen ? `${t("edit")} — ${duzenlenen.isNo}` : t("sk_ayk_yeni")} wide>
        <form onSubmit={kaydet} className="grid gap-4">
          <fieldset className="rounded-2xl bg-slate-50 p-3 ring-1 ring-slate-200">
            <legend className="px-1 text-xs font-bold uppercase tracking-wide text-teal-700">{t("sk_ayk_musteri")}</legend>
            <div className="grid gap-2 sm:grid-cols-3">
              <Field label={`${t("sk_f_ad")} *`}><TextInput value={form.ad} onChange={(e) => deg("ad", e.target.value)} maxLength={60} autoComplete="name" disabled={!!duzenlenen} /></Field>
              <Field label={t("sk_f_soyad")} className={duzenlenen ? "hidden sm:block" : ""}><TextInput value={form.soyad} onChange={(e) => deg("soyad", e.target.value)} maxLength={60} autoComplete="family-name" disabled={!!duzenlenen} /></Field>
              <Field label={t("sk_f_telefon")}><TextInput value={form.telefon} onChange={(e) => deg("telefon", e.target.value)} inputMode="tel" maxLength={30} autoComplete="tel" disabled={!!duzenlenen} /></Field>
            </div>
            {duzenlenen ? <p className="mt-1 text-[11px] text-slate-400">{t("sk_ayk_isNo")}: <span className="font-mono">{duzenlenen.isNo}</span></p> : null}
          </fieldset>

          <fieldset className="rounded-2xl bg-slate-50 p-3 ring-1 ring-slate-200">
            <legend className="px-1 text-xs font-bold uppercase tracking-wide text-teal-700">{t("sk_ayk_title")}</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              <Field label={t("sk_ayk_marka")}>
                <TextInput value={form.marka} onChange={(e) => deg("marka", e.target.value)} maxLength={60} list="ayk-marka-oneri" />
                <datalist id="ayk-marka-oneri">
                  {(oneriler.markalar || []).map((m) => <option key={m} value={m} />)}
                </datalist>
              </Field>
              <Field label={t("sk_ayk_model")}>
                <TextInput value={form.model} onChange={(e) => deg("model", e.target.value)} maxLength={80} list="ayk-model-oneri" />
                <datalist id="ayk-model-oneri">
                  {(oneriler.modeller || []).map((m) => <option key={m} value={m} />)}
                </datalist>
              </Field>
              <Field label={t("sk_ayk_tur")}>
                <TextInput value={form.tur} onChange={(e) => deg("tur", e.target.value)} maxLength={40} list="ayk-tur-oneri" placeholder="Bot, Çizme, Spor..." />
                <datalist id="ayk-tur-oneri">
                  {AYAKKABI_TURLERI.map((x) => <option key={x} value={x} />)}
                </datalist>
              </Field>
              <Field label={t("sk_ayk_teslim")}><DateInput value={form.teslimTarihi} onChange={(e) => deg("teslimTarihi", e.target.value)} /></Field>
            </div>
          </fieldset>

          <fieldset className="rounded-2xl bg-slate-50 p-3 ring-1 ring-slate-200">
            <legend className="px-1 text-xs font-bold uppercase tracking-wide text-teal-700">{t("sk_ayk_islem")}</legend>
            <div className="flex flex-wrap gap-1.5">
              {AYAKKABI_ISLEMLERI.map((x) => {
                const secili = form.islemler.includes(x);
                return (
                  <button
                    key={x}
                    type="button"
                    onClick={() => islemDegis(x, !secili)}
                    className={`min-h-10 rounded-full px-3.5 py-1.5 text-xs font-semibold ring-1 ${secili ? "bg-teal-700 text-white ring-teal-700" : "bg-white text-slate-700 ring-slate-300 hover:bg-slate-50"}`}
                  >
                    {x}
                  </button>
                );
              })}
            </div>
            <div className="mt-2 grid gap-2 sm:grid-cols-2">
              <Field label={t("sk_ayk_malzeme")} className="sm:col-span-2"><TextInput value={form.malzeme} onChange={(e) => deg("malzeme", e.target.value)} maxLength={300} /></Field>
              <Field label={t("sk_ayk_malzemeMaliyeti")}><NumInput value={form.malzemeMaliyeti || ""} onChange={(e) => deg("malzemeMaliyeti", Number(e.target.value.replace(",", ".")) || 0)} /></Field>
              <Field label={t("sk_ayk_iscilik")}><NumInput value={form.iscilikUcreti || ""} onChange={(e) => deg("iscilikUcreti", Number(e.target.value.replace(",", ".")) || 0)} /></Field>
            </div>
          </fieldset>

          <fieldset className="rounded-2xl bg-slate-50 p-3 ring-1 ring-slate-200">
            <legend className="px-1 text-xs font-bold uppercase tracking-wide text-teal-700">{t("sk_ayk_durum")}</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              <Field label={t("sk_ayk_durum")}>
                <SelectInput value={form.durum} onChange={(e) => deg("durum", e.target.value as AyakkabiDurum)}>
                  {AYAKKABI_DURUMLARI.map((d) => <option key={d} value={d}>{t(`sk_ayk_d_${d}`)}</option>)}
                </SelectInput>
              </Field>
              <Field label={t("sk_f_not")} className="sm:col-span-1"><TextArea value={form.not} onChange={(e) => deg("not", e.target.value)} maxLength={500} /></Field>
            </div>
          </fieldset>

          {hata ? <p className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-800 ring-1 ring-rose-200">{hata}</p> : null}

          <div className="flex gap-2">
            <button type="submit" disabled={kaydediliyor} className="min-h-12 flex-1 rounded-2xl bg-slate-900 px-4 py-3 text-sm font-semibold text-white disabled:opacity-50 sm:min-h-11">
              {kaydediliyor ? "…" : t("save")}
            </button>
            {duzenlenen ? (
              <button type="button" onClick={() => void sil()} className="min-h-12 rounded-2xl bg-rose-50 px-4 py-3 text-sm font-semibold text-rose-700 ring-1 ring-rose-200 hover:bg-rose-100 sm:min-h-11">
                {t("delete")}
              </button>
            ) : null}
            <button type="button" onClick={() => { setFormAcik(false); setDuzenlenen(null); }} className="min-h-12 rounded-2xl px-4 py-3 text-sm font-semibold text-slate-600 hover:bg-slate-100 sm:min-h-11">
              {t("cancel")}
            </button>
          </div>
        </form>
      </Modal>

      {/* Detay + WhatsApp */}
      <Modal open={!!detay} onClose={() => setDetayId(null)} title={detay ? `${t("sk_ayk_isNo")} — ${detay.isNo}` : ""}>
        {detay ? (
          <div className="grid gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <AyakkabiDurumRozet durum={detay.durum} t={t} />
              <span className="ml-auto text-xs tabular-nums text-slate-400">{new Date(detay.olusturmaZamani).toLocaleString(intl)}</span>
            </div>
            <p className="text-sm">
              <span className="font-semibold text-slate-800">{detay.musteriAd || "—"}</span>
              {detay.musteriTelefon ? <span className="ms-1.5 text-xs text-slate-500" dir="ltr">{detay.musteriTelefon}</span> : null}
            </p>
            <p className="text-sm text-slate-600">{[detay.marka, detay.model, detay.tur].filter(Boolean).join(" ") || "—"}</p>
            {detay.islemler.length ? (
              <div className="flex flex-wrap gap-1">
                {detay.islemler.map((x) => (
                  <span key={x} className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-medium text-slate-600">{x}</span>
                ))}
              </div>
            ) : null}
            <div className="grid grid-cols-2 gap-2 text-sm">
              <p><span className="text-slate-500">{t("sk_ayk_malzemeMaliyeti")}:</span> <span className="font-semibold tabular-nums">{fm(detay.malzemeMaliyeti)}</span></p>
              <p><span className="text-slate-500">{t("sk_ayk_iscilik")}:</span> <span className="font-semibold tabular-nums">{fm(detay.iscilikUcreti)}</span></p>
              <p><span className="text-slate-500">{t("sk_svs_toplam")}:</span> <span className="font-bold tabular-nums">{fm(detay.malzemeMaliyeti + detay.iscilikUcreti)}</span></p>
              {detay.teslimTarihi ? <p><span className="text-slate-500">{t("sk_ayk_teslim")}:</span> <span className="font-semibold tabular-nums">{formatDate(detay.teslimTarihi, intl)}</span></p> : null}
            </div>
            {detay.malzeme ? <p className="text-sm text-slate-600"><span className="text-slate-500">{t("sk_ayk_malzeme")}:</span> {detay.malzeme}</p> : null}
            {detay.not ? <p className="text-sm text-slate-600"><span className="text-slate-500">{t("sk_f_not")}:</span> {detay.not}</p> : null}

            <div className="rounded-2xl bg-emerald-50 p-3 ring-1 ring-emerald-200">
              <p className="mb-2 text-xs font-bold uppercase tracking-wide text-emerald-800">{t("sk_kt_waBaslik")}</p>
              <div className="grid gap-1.5">
                {WA_AYK.map(({ k, etiket }) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => waGonder(k, detay)}
                    className="flex min-h-11 items-center gap-2 rounded-xl bg-white px-3 py-2 text-left text-xs font-semibold text-emerald-900 ring-1 ring-emerald-200 hover:bg-emerald-100"
                  >
                    <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-emerald-600 text-white">✆</span>
                    {t(etiket)}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex gap-2 border-t border-slate-100 pt-3">
              <button type="button" onClick={() => duzenle(detay)} className="min-h-11 flex-1 rounded-xl bg-white px-4 py-2 text-sm font-semibold text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50">
                {t("edit")}
              </button>
              <button type="button" onClick={() => setDetayId(null)} className="min-h-11 rounded-xl px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100">
                {t("close")}
              </button>
            </div>
          </div>
        ) : null}
      </Modal>

      {toast ? (
        <div className="fixed bottom-[calc(1rem+env(safe-area-inset-bottom,0px))] left-1/2 z-50 max-w-[92vw] -translate-x-1/2 rounded-2xl bg-slate-900 px-4 py-3 text-center text-sm text-white shadow-lg">
          {toast}
        </div>
      ) : null}
    </div>
  );
}

function Istatistik({ etiket, deger }: { etiket: string; deger: string }) {
  return (
    <div className="rounded-2xl bg-white/85 px-3 py-2 ring-1 ring-slate-900/10">
      <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">{etiket}</p>
      <p className="text-lg font-bold tabular-nums text-slate-900">{deger}</p>
    </div>
  );
}

/** IMEI/SN detayda tam gösterilir; WA mesajı arayüz dilinde kurulur. */
function getLocaleSafe(): string {
  try {
    if (typeof window === "undefined") return "tr";
    const v = window.localStorage.getItem("tailor-locale");
    return v || "tr";
  } catch {
    return "tr";
  }
}