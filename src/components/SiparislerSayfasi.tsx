"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useT } from "@/lib/i18n";
import { formatMoneyLocale, formatDate } from "@/lib/format";
import {
  KT_PARCA_DURUMLARI,
  KT_SIPARIS_DURUMLARI,
  type KtParca,
  type KtParcaDurum,
  type KtSiparis,
  type KtSiparisDurum,
} from "@/lib/sector";
import { waGonderenOnay, waLink, waMesajKur, type WaKind } from "@/lib/wa-mesaj";
import { I } from "./ui-icon";
import {
  DateInput,
  Field,
  KtDurumRozet,
  Modal,
  NumInput,
  TextArea,
  TextInput,
} from "./sektor-ui";

type Filtre = "tum" | KtSiparisDurum;

const FILTRELER: Array<{ id: Filtre; key: string }> = [
  { id: "tum", key: "sk_svs_f_tum" },
  { id: "alindi", key: "sk_kt_sd_alindi" },
  { id: "hazirlaniyor", key: "sk_kt_sd_hazirlaniyor" },
  { id: "hazir", key: "sk_kt_sd_hazir" },
  { id: "teslim", key: "sk_kt_sd_teslim" },
  { id: "iptal", key: "sk_kt_sd_iptal" },
];

type ParcaForm = {
  kiyafetTuru: string;
  marka: string;
  model: string;
  renk: string;
  kumas: string;
  lekeBilgisi: string;
  hasarBilgisi: string;
  temizlikIslemi: string;
  parcaFiyati: number;
};

const bosParca = (): ParcaForm => ({
  kiyafetTuru: "",
  marka: "",
  model: "",
  renk: "",
  kumas: "",
  lekeBilgisi: "",
  hasarBilgisi: "",
  temizlikIslemi: "",
  parcaFiyati: 0,
});

type SiparisForm = {
  ad: string;
  soyad: string;
  telefon: string;
  teslimTarihi: string;
  not: string;
  parcalar: ParcaForm[];
};

/**
 * Kuru temizleme toplu sipariş paneli: TEK müşteri + TEK sipariş + çok kıyafet.
 * Her parçanın durumu ayrı takip edilir; sipariş toplamı parçalardan otomatik
 * hesaplanır. Fotoğraf özelliği YOKTUR (talimat gereği).
 */
export function SiparislerSayfasi() {
  const { t, intl, currency } = useT();
  const router = useRouter();
  const fm = (v: number) => formatMoneyLocale(v, intl, currency);

  const [siparisler, setSiparisler] = useState<KtSiparis[]>([]);
  const [yukleniyor, setYukleniyor] = useState(true);
  const [migrationHatasi, setMigrationHatasi] = useState(false);
  const [filtre, setFiltre] = useState<Filtre>("tum");
  const [arama, setArama] = useState("");
  const [formAcik, setFormAcik] = useState(false);
  const [form, setForm] = useState<SiparisForm>({ ad: "", soyad: "", telefon: "", teslimTarihi: "", not: "", parcalar: [bosParca()] });
  const [kaydediliyor, setKaydediliyor] = useState(false);
  const [hata, setHata] = useState<string | null>(null);
  const [detayId, setDetayId] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [dukkanAdi, setDukkanAdi] = useState("");
  const [gonderen, setGonderen] = useState("");
  const [waOzel, setWaOzel] = useState<Record<string, string>>({});

  const tazele = useCallback(async () => {
    try {
      const res = await fetch("/api/kt-siparis");
      if (res.status === 503) {
        setMigrationHatasi(true);
        return;
      }
      if (!res.ok) return;
      const j = (await res.json()) as { siparisler: KtSiparis[] };
      setSiparisler(j.siparisler || []);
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

  const detay = detayId ? siparisler.find((x) => x.id === detayId) ?? null : null;

  const suzulmus = useMemo(() => {
    let liste = siparisler;
    const q = arama.trim().toLocaleLowerCase(intl);
    if (q) {
      liste = liste.filter((s) =>
        `${s.siparisNo} ${s.musteriAd} ${s.musteriTelefon} ${s.parcalar.map((p) => `${p.kiyafetTuru} ${p.marka} ${p.model}`).join(" ")}`.toLocaleLowerCase(intl).includes(q),
      );
    }
    if (filtre !== "tum") liste = liste.filter((s) => s.durum === filtre);
    return liste;
  }, [siparisler, arama, filtre, intl]);

  const istatistik = useMemo(() => {
    const acik = siparisler.filter((s) => s.durum !== "teslim" && s.durum !== "iptal");
    return {
      acik: acik.length,
      hazir: siparisler.filter((s) => s.durum === "hazir").length,
      parca: siparisler.reduce((n, s) => n + s.parcalar.length, 0),
      acikTutar: acik.reduce((n, s) => n + s.toplamTutar, 0),
    };
  }, [siparisler]);

  function yeniAc() {
    setForm({ ad: "", soyad: "", telefon: "", teslimTarihi: "", not: "", parcalar: [bosParca()] });
    setHata(null);
    setFormAcik(true);
  }

  const deg = <K extends keyof SiparisForm>(anahtar: K, deger: SiparisForm[K]) =>
    setForm((prev) => ({ ...prev, [anahtar]: deger }));

  function parcaDegis( indeks: number, anahtar: keyof ParcaForm, deger: string | number) {
    setForm((prev) => {
      const parcalar = [...prev.parcalar];
      parcalar[indeks] = { ...parcalar[indeks], [anahtar]: deger };
      return { ...prev, parcalar };
    });
  }

  function parcaEkle() {
    setForm((prev) => (prev.parcalar.length >= 60 ? prev : { ...prev, parcalar: [...prev.parcalar, bosParca()] }));
  }

  function parcaSil(indeks: number) {
    setForm((prev) => ({ ...prev, parcalar: prev.parcalar.filter((_, i) => i !== indeks) }));
  }

  const formToplam = useMemo(
    () => form.parcalar.reduce((s, p) => s + (Number(p.parcaFiyati) || 0), 0),
    [form.parcalar],
  );

  async function kaydet(e: React.FormEvent) {
    e.preventDefault();
    if (!form.ad.trim() && !form.telefon.trim()) {
      setHata(t("sk_kt_musteri"));
      return;
    }
    const doluParcalar = form.parcalar.filter((p) => p.kiyafetTuru.trim() || p.marka.trim() || p.parcaFiyati > 0);
    if (!doluParcalar.length) {
      setHata(t("sk_kt_enAzBir"));
      return;
    }
    setKaydediliyor(true);
    setHata(null);
    try {
      const res = await fetch("/api/kt-siparis", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ad: form.ad,
          soyad: form.soyad,
          telefon: form.telefon,
          teslimTarihi: form.teslimTarihi || null,
          not: form.not,
          parcalar: doluParcalar,
        }),
      });
      if (!res.ok) throw new Error("kayit");
      const j = (await res.json()) as { siparis?: KtSiparis };
      setFormAcik(false);
      setToast(`${t("et_no")}: ${j.siparis?.siparisNo ?? ""}`);
      await tazele();
      if (j.siparis?.id) setDetayId(j.siparis.id);
    } catch {
      setHata(t("toast_saveFailed"));
    } finally {
      setKaydediliyor(false);
    }
  }

  async function parcaDurumGuncelle(parca: KtParca, durum: KtParcaDurum) {
    if (!detay || busy) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/kt-siparis/${detay.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ parcaDurum: { parcaId: parca.id, durum } }),
      });
      if (!res.ok) throw new Error("durum");
      await tazele();
    } catch {
      setToast(t("toast_updateFailed"));
    } finally {
      setBusy(false);
    }
  }

  async function siparisDurumGuncelle(durum: KtSiparisDurum) {
    if (!detay || busy) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/kt-siparis/${detay.id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ durum }),
      });
      if (!res.ok) throw new Error("durum");
      await tazele();
    } catch {
      setToast(t("toast_updateFailed"));
    } finally {
      setBusy(false);
    }
  }

  async function sil() {
    if (!detay || busy) return;
    if (!window.confirm(t("sk_kt_silOnay"))) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/kt-siparis/${detay.id}`, { method: "DELETE" });
      if (res.ok) {
        setDetayId(null);
        setToast(t("toast_deleted"));
        await tazele();
      } else {
        setToast(t("toast_deleteFailed"));
      }
    } catch {
      setToast(t("toast_deleteFailed"));
    } finally {
      setBusy(false);
    }
  }

  function waGonder(kind: WaKind, s: KtSiparis) {
    const ad = s.musteriAd;
    const hizmet = s.parcalar.length === 1
      ? s.parcalar[0].kiyafetTuru || "kıyafet"
      : t("sk_kt_parcaSayisi").replace("{n}", String(s.parcalar.length));
    const metin = waMesajKur(kind, { ad, hizmet, dukkan: dukkanAdi, kod: s.siparisNo, tarih: s.teslimTarihi ?? "" }, getLocaleSafe(), waOzel);
    const link = waLink(s.musteriTelefon, metin);
    if (!link) {
      setToast(t("mus_phone") + "?");
      return;
    }
    if (!waGonderenOnay(gonderen || "", t("wa_gonderenOnay").replace("{n}", gonderen || ""))) return;
    window.open(link, "_blank", "noopener");
  }

  return (
    <div className="desk-app min-h-dvh">
      <div className="mx-auto flex min-h-dvh max-w-6xl flex-col px-3 py-3 pb-20 md:px-5 md:py-4 md:pb-6">
        {/* Üst bar */}
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-[24px] bg-white/85 px-3 py-2 ring-1 ring-slate-900/10">
          <button type="button" onClick={() => router.push("/app")} className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-slate-600 hover:bg-slate-100" aria-label={t("mus_back")}>
            <I name="chevD" size={18} className="rotate-90" />
          </button>
          <div className="min-w-0">
            <h1 className="font-hand truncate text-2xl leading-none sm:text-3xl">{t("sk_kt_title")}</h1>
            <p className="truncate text-[11px] uppercase tracking-[0.14em] text-slate-500">{t("sk_kt_sub")}</p>
          </div>
          <button
            type="button"
            onClick={yeniAc}
            className="ml-auto inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-700"
          >
            <I name="add" size={16} />
            <span className="hidden sm:inline">{t("sk_kt_yeni")}</span>
            <span className="sm:hidden">+</span>
          </button>
        </div>

        {migrationHatasi ? (
          <div className="mb-3 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-300">
            {t("toast_partialSave")}: kt_siparisler — Supabase SQL migration (001_sektor_modulleri.sql) henüz çalıştırılmadı.
          </div>
        ) : null}

        {/* İstatistikler */}
        <div className="mb-3 grid grid-cols-2 gap-2 md:grid-cols-4">
          <Istatistik etiket={t("sk_kt_acikSiparis")} deger={String(istatistik.acik)} />
          <Istatistik etiket={t("sk_kt_sd_hazir")} deger={String(istatistik.hazir)} />
          <Istatistik etiket={t("sk_kt_kiyafet")} deger={String(istatistik.parca)} />
          <Istatistik etiket={t("sk_kt_toplam")} deger={fm(istatistik.acikTutar)} />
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
              placeholder={t("sk_kt_search")}
              className="min-w-0 flex-1 bg-transparent text-sm outline-none"
              aria-label={t("sk_kt_search")}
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
              <I name="shirt" size={40} className="mx-auto mb-3 block opacity-40" />
              <p className="text-sm text-slate-500">{t("sk_kt_empty")}</p>
            </div>
          ) : (
            <ul className="grid gap-2">
              {suzulmus.map((s) => (
                <li key={s.id}>
                  <button
                    type="button"
                    onClick={() => setDetayId(s.id)}
                    className="w-full rounded-2xl bg-white/90 px-3 py-3 text-left ring-1 ring-slate-900/10 transition hover:ring-teal-400 active:scale-[0.995] sm:px-4"
                  >
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-sm font-bold text-slate-900">{s.siparisNo}</span>
                      <KtDurumRozet durum={s.durum} tur="siparis" t={t} />
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                        {t("sk_kt_parcaSayisi").replace("{n}", String(s.parcalar.length))}
                      </span>
                      <span className="ml-auto text-xs tabular-nums text-slate-400">{formatDate(s.olusturmaZamani.slice(0, 10), intl)}</span>
                    </div>
                    <div className="mt-1.5 grid gap-1 text-sm sm:grid-cols-2">
                      <p className="min-w-0 truncate">
                        <span className="font-semibold text-slate-800">{s.musteriAd || "—"}</span>
                        {s.musteriTelefon ? <span className="ms-1.5 text-xs text-slate-500" dir="ltr">{s.musteriTelefon}</span> : null}
                      </p>
                      <p className="min-w-0 truncate text-slate-600">
                        {s.parcalar.slice(0, 4).map((p) => p.kiyafetTuru || p.marka).filter(Boolean).join(", ") || "—"}
                        {s.parcalar.length > 4 ? "…" : ""}
                      </p>
                    </div>
                    <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                      <span>
                        {t("sk_kt_toplam")}: <span className="font-bold tabular-nums text-slate-700">{fm(s.toplamTutar)}</span>
                      </span>
                      {s.teslimTarihi ? (
                        <span>
                          {t("sk_ayk_teslim")}: <span className="font-semibold tabular-nums">{formatDate(s.teslimTarihi, intl)}</span>
                        </span>
                      ) : null}
                    </div>
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Yeni toplu sipariş formu */}
      <Modal open={formAcik} onClose={() => setFormAcik(false)} title={t("sk_kt_yeni")} wide>
        <form onSubmit={kaydet} className="grid gap-4">
          <fieldset className="rounded-2xl bg-slate-50 p-3 ring-1 ring-slate-200">
            <legend className="px-1 text-xs font-bold uppercase tracking-wide text-teal-700">{t("sk_kt_musteri")}</legend>
            <p className="mb-2 text-[11px] text-slate-500">{t("sk_kt_musteriHint")}</p>
            <div className="grid gap-2 sm:grid-cols-3">
              <Field label={`${t("sk_f_ad")} *`}><TextInput value={form.ad} onChange={(e) => deg("ad", e.target.value)} maxLength={60} autoComplete="name" /></Field>
              <Field label={t("sk_f_soyad")}><TextInput value={form.soyad} onChange={(e) => deg("soyad", e.target.value)} maxLength={60} autoComplete="family-name" /></Field>
              <Field label={t("sk_f_telefon")}><TextInput value={form.telefon} onChange={(e) => deg("telefon", e.target.value)} inputMode="tel" maxLength={30} autoComplete="tel" /></Field>
            </div>
          </fieldset>

          <fieldset className="rounded-2xl bg-slate-50 p-3 ring-1 ring-slate-200">
            <legend className="px-1 text-xs font-bold uppercase tracking-wide text-teal-700">{t("sk_kt_parcalar")}</legend>
            <div className="grid gap-3">
              {form.parcalar.map((p, i) => (
                <div key={i} className="rounded-2xl bg-white p-3 ring-1 ring-slate-200">
                  <div className="mb-2 flex items-center gap-2">
                    <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-teal-700 text-xs font-bold text-white">{i + 1}</span>
                    <p className="min-w-0 flex-1 truncate text-xs font-semibold text-slate-600">{p.kiyafetTuru || p.marka || t("sk_kt_kiyafet")}</p>
                    {form.parcalar.length > 1 ? (
                      <button type="button" onClick={() => parcaSil(i)} className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-slate-400 hover:bg-rose-50 hover:text-rose-600" aria-label={t("delete")}>
                        <I name="delete" size={15} />
                      </button>
                    ) : null}
                  </div>
                  <div className="grid gap-2 sm:grid-cols-2">
                    <Field label={t("sk_kt_kiyafet")}><TextInput value={p.kiyafetTuru} onChange={(e) => parcaDegis(i, "kiyafetTuru", e.target.value)} maxLength={60} /></Field>
                    <Field label={t("sk_kt_marka")}><TextInput value={p.marka} onChange={(e) => parcaDegis(i, "marka", e.target.value)} maxLength={60} /></Field>
                    <Field label={t("sk_kt_model")}><TextInput value={p.model} onChange={(e) => parcaDegis(i, "model", e.target.value)} maxLength={80} /></Field>
                    <Field label={t("sk_kt_renk")}><TextInput value={p.renk} onChange={(e) => parcaDegis(i, "renk", e.target.value)} maxLength={40} /></Field>
                    <Field label={t("sk_kt_kumas")}><TextInput value={p.kumas} onChange={(e) => parcaDegis(i, "kumas", e.target.value)} maxLength={60} /></Field>
                    <Field label={t("sk_kt_islem")}><TextInput value={p.temizlikIslemi} onChange={(e) => parcaDegis(i, "temizlikIslemi", e.target.value)} maxLength={120} /></Field>
                    <Field label={t("sk_kt_leke")}><TextInput value={p.lekeBilgisi} onChange={(e) => parcaDegis(i, "lekeBilgisi", e.target.value)} maxLength={300} /></Field>
                    <Field label={t("sk_kt_hasar")}><TextInput value={p.hasarBilgisi} onChange={(e) => parcaDegis(i, "hasarBilgisi", e.target.value)} maxLength={300} /></Field>
                    <Field label={t("sk_kt_fiyat")}><NumInput value={p.parcaFiyati || ""} onChange={(e) => parcaDegis(i, "parcaFiyati", Number(e.target.value.replace(",", ".")) || 0)} /></Field>
                  </div>
                </div>
              ))}
              <button
                type="button"
                onClick={parcaEkle}
                disabled={form.parcalar.length >= 60}
                className="min-h-11 rounded-2xl border-2 border-dashed border-slate-300 px-4 py-2 text-sm font-semibold text-slate-600 hover:border-teal-500 hover:text-teal-700 disabled:opacity-40"
              >
                + {t("sk_kt_parcaEkle")}
              </button>
            </div>
            <div className="mt-3 flex items-center justify-between rounded-2xl bg-white px-4 py-3 ring-1 ring-slate-200">
              <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">{t("sk_kt_toplam")}</span>
              <span className="text-xl font-bold tabular-nums text-slate-900">{fm(formToplam)}</span>
            </div>
          </fieldset>

          <fieldset className="rounded-2xl bg-slate-50 p-3 ring-1 ring-slate-200">
            <legend className="px-1 text-xs font-bold uppercase tracking-wide text-teal-700">{t("sk_ayk_teslim")}</legend>
            <div className="grid gap-2 sm:grid-cols-2">
              <Field label={t("sk_ayk_teslim")}><DateInput value={form.teslimTarihi} onChange={(e) => deg("teslimTarihi", e.target.value)} /></Field>
              <Field label={t("sk_f_not")}><TextArea value={form.not} onChange={(e) => deg("not", e.target.value)} maxLength={500} /></Field>
            </div>
          </fieldset>

          {hata ? <p className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-800 ring-1 ring-rose-200">{hata}</p> : null}

          <div className="flex gap-2">
            <button type="submit" disabled={kaydediliyor} className="min-h-12 flex-1 rounded-2xl bg-slate-900 px-4 py-3 text-sm font-semibold text-white disabled:opacity-50 sm:min-h-11">
              {kaydediliyor ? "…" : t("sk_kt_kaydet")}
            </button>
            <button type="button" onClick={() => setFormAcik(false)} className="min-h-12 rounded-2xl px-4 py-3 text-sm font-semibold text-slate-600 hover:bg-slate-100 sm:min-h-11">
              {t("cancel")}
            </button>
          </div>
        </form>
      </Modal>

      {/* Sipariş detayı */}
      <Modal open={!!detay} onClose={() => setDetayId(null)} title={detay ? `${t("sk_kt_detay")} — ${detay.siparisNo}` : ""} wide>
        {detay ? (
          <div className="grid gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <KtDurumRozet durum={detay.durum} tur="siparis" t={t} />
              <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-600">
                {t("sk_kt_parcaSayisi").replace("{n}", String(detay.parcalar.length))}
              </span>
              <span className="ml-auto text-xs tabular-nums text-slate-400">{new Date(detay.olusturmaZamani).toLocaleString(intl)}</span>
            </div>
            <p className="text-sm">
              <span className="font-semibold text-slate-800">{detay.musteriAd || "—"}</span>
              {detay.musteriTelefon ? <span className="ms-1.5 text-xs text-slate-500" dir="ltr">{detay.musteriTelefon}</span> : null}
            </p>

            {/* Parçalar — her biri ayrı durum takibi */}
            <div className="rounded-2xl bg-slate-50 p-3 ring-1 ring-slate-200">
              <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-teal-700">{t("sk_kt_parcalar")}</h3>
              <ul className="grid gap-2">
                {detay.parcalar.map((p, i) => (
                  <li key={p.id} className="rounded-xl bg-white px-3 py-2 ring-1 ring-slate-200">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-slate-900 text-[11px] font-bold text-white">{i + 1}</span>
                      <span className="min-w-0 flex-1 truncate text-sm font-semibold text-slate-800">
                        {[p.kiyafetTuru, p.marka, p.model].filter(Boolean).join(" · ") || "—"}
                      </span>
                      <KtDurumRozet durum={p.durum} tur="parca" t={t} />
                      <span className="text-sm font-bold tabular-nums text-slate-700">{fm(p.parcaFiyati)}</span>
                    </div>
                    {(p.renk || p.kumas || p.lekeBilgisi || p.hasarBilgisi || p.temizlikIslemi) ? (
                      <p className="mt-1 truncate text-[11px] text-slate-500">
                        {[p.renk, p.kumas, p.temizlikIslemi, p.lekeBilgisi ? `Leke: ${p.lekeBilgisi}` : "", p.hasarBilgisi ? `Hasar: ${p.hasarBilgisi}` : ""].filter(Boolean).join(" · ")}
                      </p>
                    ) : null}
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {KT_PARCA_DURUMLARI.map((d) => (
                        <button
                          key={d}
                          type="button"
                          disabled={busy || d === p.durum}
                          onClick={() => void parcaDurumGuncelle(p, d)}
                          className={`min-h-8 rounded-full px-2 py-0.5 text-[10px] font-semibold ring-1 disabled:opacity-40 ${d === p.durum ? "bg-slate-900 text-white ring-slate-900" : "bg-white text-slate-600 ring-slate-300 hover:bg-slate-50"}`}
                        >
                          {t(`sk_kt_pd_${d}`)}
                        </button>
                      ))}
                    </div>
                  </li>
                ))}
              </ul>
              <div className="mt-2 flex items-center justify-between rounded-xl bg-white px-3 py-2 ring-1 ring-slate-200">
                <span className="text-xs font-semibold uppercase tracking-wide text-slate-500">{t("sk_kt_toplam")}</span>
                <span className="text-lg font-bold tabular-nums text-slate-900">{fm(detay.toplamTutar)}</span>
              </div>
            </div>

            {detay.not ? <p className="text-sm text-slate-600"><span className="text-slate-500">{t("sk_f_not")}:</span> {detay.not}</p> : null}
            {detay.teslimTarihi ? (
              <p className="text-sm"><span className="text-slate-500">{t("sk_ayk_teslim")}:</span> <span className="font-semibold tabular-nums">{formatDate(detay.teslimTarihi, intl)}</span></p>
            ) : null}

            {/* Sipariş genel durumu */}
            <div className="rounded-2xl bg-slate-50 p-3 ring-1 ring-slate-200">
              <h3 className="mb-2 text-xs font-bold uppercase tracking-wide text-teal-700">{t("sk_kt_durum")}</h3>
              <div className="flex flex-wrap gap-1.5">
                {KT_SIPARIS_DURUMLARI.map((d) => (
                  <button
                    key={d}
                    type="button"
                    disabled={busy || d === detay.durum}
                    onClick={() => void siparisDurumGuncelle(d)}
                    className={`min-h-10 rounded-full px-3 py-1.5 text-xs font-semibold ring-1 disabled:opacity-40 ${d === detay.durum ? "bg-slate-900 text-white ring-slate-900" : "bg-white text-slate-700 ring-slate-300 hover:bg-slate-50"}`}
                  >
                    {t(`sk_kt_sd_${d}`)}
                  </button>
                ))}
              </div>
            </div>

            {/* WhatsApp */}
            <div className="rounded-2xl bg-emerald-50 p-3 ring-1 ring-emerald-200">
              <p className="mb-2 text-xs font-bold uppercase tracking-wide text-emerald-800">{t("sk_kt_waBaslik")}</p>
              <div className="grid gap-1.5 sm:grid-cols-3">
                {(["kt_alindi", "kt_hazir", "kt_teslim"] as WaKind[]).map((k) => (
                  <button
                    key={k}
                    type="button"
                    onClick={() => waGonder(k, detay)}
                    className="flex min-h-11 items-center gap-2 rounded-xl bg-white px-3 py-2 text-left text-xs font-semibold text-emerald-900 ring-1 ring-emerald-200 hover:bg-emerald-100"
                  >
                    <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-emerald-600 text-white">✆</span>
                    {t(`sk_wa_${k}`)}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex gap-2 border-t border-slate-100 pt-3">
              <button type="button" disabled={busy} onClick={() => void sil()} className="min-h-11 rounded-xl bg-rose-50 px-4 py-2 text-sm font-semibold text-rose-700 ring-1 ring-rose-200 hover:bg-rose-100 disabled:opacity-50">
                {t("sk_kt_sil")}
              </button>
              <button type="button" onClick={() => setDetayId(null)} className="ml-auto min-h-11 rounded-xl px-4 py-2 text-sm font-semibold text-slate-600 hover:bg-slate-100">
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

function getLocaleSafe(): string {
  try {
    if (typeof window === "undefined") return "tr";
    const v = window.localStorage.getItem("tailor-locale");
    return v || "tr";
  } catch {
    return "tr";
  }
}