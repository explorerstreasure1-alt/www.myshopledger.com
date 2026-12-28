"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useT } from "@/lib/i18n";
import { formatMoneyLocale, parseSayi, toISODate } from "@/lib/format";
import { AY_DURUMLARI, type AyakkabiIsi, type AyDurum } from "@/lib/types";
import { I } from "./ui-icon";

/**
 * AYAKKABI TAMİRİ ÇALIŞMA ALANI
 * =============================
 * ayakkabı kabulü (tür/marka), tamir işlemi (taban değişimi, dikiş, yapıştırma,
 * boyama, bakım), işçilik + malzeme ücretleri, ödeme/kalan takibi, durum hattı
 * ve yazdırılabilir iş kabul fişi.
 *
 * Veriler YALNIZCA oturum sahibine aittir (sunucu tarafı user_id filtresi).
 */

type MusteriOpt = { id: string; ad: string; soyad: string; telefon: string };

type FormDurum = {
  mod: "yeni" | "duzenle";
  id?: string;
  musteriId: string;
  yeniAd: string;
  yeniSoyad: string;
  yeniTelefon: string;
  ayakkabiTur: string;
  marka: string;
  islem: string;
  /** "other" seçildiğinde serbest metin. */
  islemSerbest: string;
  aciklama: string;
  iscilikUcreti: string;
  malzemeUcreti: string;
  odenen: string;
  durum: AyDurum;
  not: string;
  kabulTarihi: string;
};

const BOS_FORM: FormDurum = {
  mod: "yeni",
  musteriId: "",
  yeniAd: "",
  yeniSoyad: "",
  yeniTelefon: "",
  ayakkabiTur: "",
  marka: "",
  islem: "",
  islemSerbest: "",
  aciklama: "",
  iscilikUcreti: "",
  malzemeUcreti: "",
  odenen: "",
  durum: "kabul",
  not: "",
  kabulTarihi: toISODate(),
};

/** Sık kullanılan tamir işlemleri (serbest metin de yazılabilir). DB'ye ANAHTAR yazılır. */
const ISLEMLER = ["taban_degisimi", "dikis", "yapistirma", "boyama", "bakim", "other"] as const;

function isBilinenIslem(v: string): boolean {
  return (ISLEMLER as readonly string[]).includes(v) && v !== "other";
}

export function AyakkabiPaneli() {
  const { t, intl, currency } = useT();
  const fm = (v: number) => formatMoneyLocale(v, intl, currency);

  const [isler, setIsler] = useState<AyakkabiIsi[]>([]);
  // İlk yükleme zaten beklenmede başlar; effect içinde senkron setState çağrılmaz (lint kuralı)
  const [yukleniyor, setYukleniyor] = useState(true);
  const [hata, setHata] = useState<string | null>(null);
  const [durumFiltre, setDurumFiltre] = useState<string>("tum");
  const [q, setQ] = useState("");
  const [form, setForm] = useState<FormDurum | null>(null);
  const [kaydediyor, setKaydediyor] = useState(false);
  const [musteriler, setMusteriler] = useState<MusteriOpt[]>([]);
  const [musteriArama, setMusteriArama] = useState("");
  const [yeniMusteriMod, setYeniMusteriMod] = useState(false);

  // İlk yükleme: effect içinde senkron setState yok (.then deseni — lint kuralı uyumlu)
  useEffect(() => {
    let iptal = false;
    fetch("/api/ayakkabi", { cache: "no-store" })
      .then((r) => r.json())
      .then((j: { isler?: AyakkabiIsi[] }) => {
        if (!iptal) {
          setIsler(j.isler ?? []);
          setHata(null);
        }
      })
      .catch(() => {
        if (!iptal) setHata(t("ay_yuklenemedi"));
      })
      .finally(() => {
        if (!iptal) setYukleniyor(false);
      });
    return () => {
      iptal = true;
    };
  }, [t]);

  // Mutasyon sonrası yeniden yükleme (event handler'dan çağrılır)
  const yukle = useCallback(async () => {
    try {
      const res = await fetch("/api/ayakkabi", { cache: "no-store" });
      const json = (await res.json()) as { isler?: AyakkabiIsi[] };
      setIsler(json.isler ?? []);
      setHata(null);
    } catch {
      setHata(t("ay_yuklenemedi"));
    }
  }, [t]);

  const musterileriYukle = useCallback(async (arama: string) => {
    try {
      const url = arama ? `/api/musteriler?q=${encodeURIComponent(arama)}` : "/api/musteriler";
      const res = await fetch(url, { cache: "no-store" });
      const json = (await res.json()) as { musteriler?: MusteriOpt[] };
      setMusteriler(json.musteriler ?? []);
    } catch {
      setMusteriler([]);
    }
  }, []);

  function formAc(is?: AyakkabiIsi) {
    setYeniMusteriMod(false);
    setMusteriArama("");
    if (is) {
      setForm({
        mod: "duzenle",
        id: is.id,
        musteriId: is.musteriId,
        yeniAd: "",
        yeniSoyad: "",
        yeniTelefon: "",
        ayakkabiTur: is.ayakkabiTur,
        marka: is.marka,
        islem: isBilinenIslem(is.islem) ? is.islem : is.islem ? "other" : "",
        islemSerbest: isBilinenIslem(is.islem) ? "" : is.islem,
        aciklama: is.aciklama,
        iscilikUcreti: String(is.iscilikUcreti || ""),
        malzemeUcreti: String(is.malzemeUcreti || ""),
        odenen: String(is.odenen || ""),
        durum: is.durum,
        not: is.not,
        kabulTarihi: is.kabulTarihi,
      });
    } else {
      setForm({ ...BOS_FORM, kabulTarihi: toISODate() });
    }
    void musterileriYukle("");
  }

  // GLOBAL önizleme: parseSayi "500,50" / "1.250,75" / Arap rakamlarını da çözer
  const toplamOnizleme = useMemo(() => {
    if (!form) return 0;
    return (parseSayi(form.iscilikUcreti) ?? 0) + (parseSayi(form.malzemeUcreti) ?? 0);
  }, [form]);
  const kalanOnizleme = useMemo(() => {
    if (!form) return 0;
    return Math.max(0, toplamOnizleme - (parseSayi(form.odenen) ?? 0));
  }, [form, toplamOnizleme]);

  async function kaydet() {
    if (!form || kaydediyor) return;
    setKaydediyor(true);
    setHata(null);
    try {
      let musteriId = form.musteriId;
      if (!musteriId && yeniMusteriMod) {
        const ad = form.yeniAd.trim();
        if (!ad) {
          setHata(t("ay_musteri_gerekli"));
          setKaydediyor(false);
          return;
        }
        const mres = await fetch("/api/musteriler", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ad, soyad: form.yeniSoyad.trim(), telefon: form.yeniTelefon.trim() }),
        });
        const mjson = (await mres.json()) as { musteri?: { id: string } };
        if (!mres.ok || !mjson.musteri) throw new Error("musteri_kaydi_basarisiz");
        musteriId = mjson.musteri.id;
      }
      if (!musteriId) {
        setHata(t("ay_musteri_gerekli"));
        setKaydediyor(false);
        return;
      }

      const govde = {
        musteriId,
        ayakkabiTur: form.ayakkabiTur,
        marka: form.marka,
        islem: form.islem === "other" ? form.islemSerbest.trim() : form.islem,
        aciklama: form.aciklama,
        // Ücret alanları ham metin → sunucuda parseSayi ile çözülür (GLOBAL ondalık)
        iscilikUcreti: form.iscilikUcreti === "" ? undefined : form.iscilikUcreti,
        malzemeUcreti: form.malzemeUcreti === "" ? undefined : form.malzemeUcreti,
        odenen: form.odenen === "" ? undefined : form.odenen,
        durum: form.mod === "duzenle" ? form.durum : undefined,
        not: form.not,
        kabulTarihi: form.kabulTarihi,
      };

      const res = await fetch(form.mod === "duzenle" ? `/api/ayakkabi/${form.id}` : "/api/ayakkabi", {
        method: form.mod === "duzenle" ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(govde),
      });
      if (!res.ok) throw new Error("kayit_hatasi");
      setForm(null);
      await yukle();
    } catch {
      setHata(t("ay_kayit_hatasi"));
    } finally {
      setKaydediyor(false);
    }
  }

  async function durumGuncelle(id: string, durum: AyDurum) {
    try {
      const res = await fetch(`/api/ayakkabi/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ durum }),
      });
      if (!res.ok) throw new Error("durum_hatasi");
      await yukle();
    } catch {
      setHata(t("ay_guncelleme_hatasi"));
    }
  }

  async function sil(id: string) {
    if (!window.confirm(t("ay_sil_emin"))) return;
    try {
      const res = await fetch(`/api/ayakkabi/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("silme_hatasi");
      await yukle();
    } catch {
      setHata(t("ay_guncelleme_hatasi"));
    }
  }

  const filtreli = useMemo(() => {
    let liste = isler;
    if (durumFiltre !== "tum") liste = liste.filter((x) => x.durum === durumFiltre);
    const arama = q.trim().toLocaleLowerCase("tr");
    if (arama) {
      liste = liste.filter((x) =>
        `${x.musteriAd} ${x.musteriSoyad} ${x.ayakkabiTur} ${x.marka} ${x.islem}`.toLocaleLowerCase("tr").includes(arama)
      );
    }
    return liste;
  }, [isler, durumFiltre, q]);

  const sayim = useMemo(() => {
    const m = new Map<string, number>();
    for (const x of isler) m.set(x.durum, (m.get(x.durum) ?? 0) + 1);
    return m;
  }, [isler]);

  return (
    <div className="min-h-dvh bg-gradient-to-b from-slate-50 to-slate-100 pb-16">
      <div className="mx-auto max-w-5xl px-3 py-4 sm:px-5">
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <Link
            href="/app"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-white px-4 py-2 text-xs font-semibold text-slate-700 shadow-sm ring-1 ring-slate-200 hover:bg-slate-50"
          >
            ← {t("ay_back")}
          </Link>
          <h1 className="ml-1 flex items-center gap-2 text-lg font-extrabold text-slate-900 sm:text-xl">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-slate-900 text-teal-300"><I name="footprints" size={18} /></span>
            {t("ay_title")}
          </h1>
          <button
            onClick={() => formAc()}
            className="ml-auto inline-flex min-h-11 items-center gap-1.5 rounded-full bg-teal-700 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-teal-600"
          >
            <I name="add" size={14} /> {t("ay_yeni_is")}
          </button>
        </div>

        {hata ? (
          <p className="mb-3 rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-700 ring-1 ring-rose-200">{hata}</p>
        ) : null}

        <div className="mb-3 flex flex-wrap items-center gap-2">
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t("ay_ara")}
            className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-teal-600 sm:w-64"
          />
          <div className="scroll-thin flex w-full gap-1.5 overflow-x-auto pb-1 sm:w-auto sm:flex-wrap sm:overflow-visible">
            <FiltreCip aktif={durumFiltre === "tum"} onClick={() => setDurumFiltre("tum")} etiket={`${t("ay_tumu")} (${isler.length})`} />
            {AY_DURUMLARI.map((d) => (
              <FiltreCip key={d} aktif={durumFiltre === d} onClick={() => setDurumFiltre(d)} etiket={`${t(`ay_durum_${d}`)} (${sayim.get(d) ?? 0})`} />
            ))}
          </div>
        </div>

        {yukleniyor ? (
          <p className="py-10 text-center text-sm text-slate-500">{t("ay_yukleniyor")}</p>
        ) : filtreli.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-slate-300 bg-white/60 px-6 py-12 text-center">
            <p className="text-sm font-semibold text-slate-600">{t("ay_bos")}</p>
            <button
              onClick={() => formAc()}
              className="mt-3 inline-flex min-h-11 items-center gap-1.5 rounded-full bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-700"
            >
              <I name="add" size={14} /> {t("ay_yeni_is")}
            </button>
          </div>
        ) : (
          <div className="grid gap-3">
            {filtreli.map((is) => (
              <IsKarti
                key={is.id}
                is={is}
                fm={fm}
                t={t}
                onDurum={(d) => void durumGuncelle(is.id, d)}
                onDuzenle={() => formAc(is)}
                onSil={() => void sil(is.id)}
              />
            ))}
          </div>
        )}
      </div>

      {form ? (
        <div className="fixed inset-0 z-50 grid place-items-end bg-slate-900/40 p-0 sm:place-items-center sm:p-4" onClick={() => setForm(null)}>
          <div
            className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white p-4 shadow-2xl sm:rounded-3xl sm:p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-base font-extrabold text-slate-900">
                {form.mod === "yeni" ? t("ay_yeni_is") : t("ay_duzenle")}
              </h2>
              <button onClick={() => setForm(null)} className="grid h-10 w-10 place-items-center rounded-full text-slate-400 hover:bg-slate-100" aria-label={t("common_close")}>
                <I name="close" size={16} />
              </button>
            </div>

            <div className="grid gap-2.5">
              {!yeniMusteriMod ? (
                <>
                  <label className="text-xs font-semibold text-slate-600">
                    {t("ay_musteri")}
                    <select
                      value={form.musteriId}
                      onChange={(e) => setForm({ ...form, musteriId: e.target.value })}
                      className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 bg-white px-2 py-2 text-sm outline-none focus:border-teal-600"
                    >
                      <option value="">{t("ay_musteri_sec")}</option>
                      {musteriler.map((m) => (
                        <option key={m.id} value={m.id}>
                          {m.ad} {m.soyad} {m.telefon ? `· ${m.telefon}` : ""}
                        </option>
                      ))}
                    </select>
                  </label>
                  <div className="flex gap-2">
                    <input
                      value={musteriArama}
                      onChange={(e) => {
                        setMusteriArama(e.target.value);
                        void musterileriYukle(e.target.value);
                      }}
                      placeholder={t("mus_search")}
                      className="min-h-11 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-teal-600"
                    />
                    <button
                      type="button"
                      onClick={() => {
                        setYeniMusteriMod(true);
                        setForm({ ...form, musteriId: "" });
                      }}
                      className="min-h-11 shrink-0 rounded-xl bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-200"
                    >
                      + {t("ay_yeni_musteri")}
                    </button>
                  </div>
                </>
              ) : (
                <div className="grid gap-2 rounded-2xl bg-slate-50 p-3 ring-1 ring-slate-200">
                  <p className="text-xs font-bold text-slate-700">{t("ay_yeni_musteri")}</p>
                  <div className="grid gap-2 sm:grid-cols-3">
                    <input value={form.yeniAd} onChange={(e) => setForm({ ...form, yeniAd: e.target.value })} placeholder={t("mus_name")} className="min-h-11 rounded-xl border border-slate-300 px-3 py-2 text-sm" />
                    <input value={form.yeniSoyad} onChange={(e) => setForm({ ...form, yeniSoyad: e.target.value })} placeholder={t("mus_surname")} className="min-h-11 rounded-xl border border-slate-300 px-3 py-2 text-sm" />
                    <input value={form.yeniTelefon} onChange={(e) => setForm({ ...form, yeniTelefon: e.target.value })} placeholder={t("mus_phone")} inputMode="tel" className="min-h-11 rounded-xl border border-slate-300 px-3 py-2 text-sm" />
                  </div>
                  <button type="button" onClick={() => setYeniMusteriMod(false)} className="justify-self-start text-[11px] font-semibold text-teal-700 underline">
                    {t("ay_mevcut_musteri_sec")}
                  </button>
                </div>
              )}

              <div className="grid gap-2 sm:grid-cols-2">
                <input value={form.ayakkabiTur} onChange={(e) => setForm({ ...form, ayakkabiTur: e.target.value })} placeholder={t("ay_tur")} className="min-h-11 rounded-xl border border-slate-300 px-3 py-2 text-sm" />
                <input value={form.marka} onChange={(e) => setForm({ ...form, marka: e.target.value })} placeholder={t("ay_marka")} className="min-h-11 rounded-xl border border-slate-300 px-3 py-2 text-sm" />
              </div>
              <div className="grid gap-2">
                <select
                  value={isBilinenIslem(form.islem) ? form.islem : form.islem ? "other" : ""}
                  onChange={(e) => setForm({ ...form, islem: e.target.value })}
                  className="min-h-11 rounded-xl border border-slate-300 bg-white px-2 py-2 text-sm"
                >
                  <option value="">{t("ay_islem_sec")}</option>
                  {ISLEMLER.map((k) => (
                    <option key={k} value={k}>{t(`ay_islem_${k}`)}</option>
                  ))}
                </select>
                {form.islem === "other" ? (
                  <input
                    value={form.islemSerbest}
                    onChange={(e) => setForm({ ...form, islemSerbest: e.target.value })}
                    placeholder={t("ay_islem_serbest")}
                    className="min-h-11 rounded-xl border border-slate-300 px-3 py-2 text-sm"
                  />
                ) : null}
              </div>
              <textarea value={form.aciklama} onChange={(e) => setForm({ ...form, aciklama: e.target.value })} placeholder={t("ay_aciklama")} rows={2} className="rounded-xl border border-slate-300 px-3 py-2 text-sm" />

              <div className="grid gap-2 sm:grid-cols-3">
                <label className="text-xs font-semibold text-slate-600">
                  {t("ay_iscilik")}
                  <input value={form.iscilikUcreti} onChange={(e) => setForm({ ...form, iscilikUcreti: e.target.value })} inputMode="decimal" className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
                </label>
                <label className="text-xs font-semibold text-slate-600">
                  {t("ay_malzeme")}
                  <input value={form.malzemeUcreti} onChange={(e) => setForm({ ...form, malzemeUcreti: e.target.value })} inputMode="decimal" className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
                </label>
                <label className="text-xs font-semibold text-slate-600">
                  {t("ay_odenen")}
                  <input value={form.odenen} onChange={(e) => setForm({ ...form, odenen: e.target.value })} inputMode="decimal" className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
                </label>
              </div>
              <p className="text-xs text-slate-500">
                {t("ay_toplam")}: <strong className="text-slate-800">{fm(toplamOnizleme)}</strong> · {t("ay_kalan")}:{" "}
                <strong className={kalanOnizleme > 0 ? "text-rose-600" : "text-emerald-600"}>{fm(kalanOnizleme)}</strong>
              </p>

              <label className="text-xs font-semibold text-slate-600">
                {t("date")}
                <input type="date" value={form.kabulTarihi} onChange={(e) => setForm({ ...form, kabulTarihi: e.target.value })} className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
              </label>
              {form.mod === "duzenle" ? (
                <label className="text-xs font-semibold text-slate-600">
                  {t("ay_durum")}
                  <select value={form.durum} onChange={(e) => setForm({ ...form, durum: e.target.value as AyDurum })} className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 bg-white px-2 py-2 text-sm">
                    {AY_DURUMLARI.map((d) => (
                      <option key={d} value={d}>{t(`ay_durum_${d}`)}</option>
                    ))}
                  </select>
                </label>
              ) : null}
              <textarea value={form.not} onChange={(e) => setForm({ ...form, not: e.target.value })} placeholder={t("mus_note")} rows={2} className="rounded-xl border border-slate-300 px-3 py-2 text-sm" />

              <div className="mt-1 flex gap-2">
                <button
                  onClick={() => void kaydet()}
                  disabled={kaydediyor}
                  className="min-h-12 flex-1 rounded-xl bg-teal-700 px-4 py-2.5 text-sm font-bold text-white hover:bg-teal-600 disabled:opacity-50"
                >
                  {kaydediyor ? "…" : t("save")}
                </button>
                <button onClick={() => setForm(null)} className="min-h-12 rounded-xl bg-slate-100 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-200">
                  {t("cancel")}
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function FiltreCip({ aktif, onClick, etiket }: { aktif: boolean; onClick: () => void; etiket: string }) {
  return (
    <button
      onClick={onClick}
      className={`shrink-0 rounded-full px-3 py-1.5 text-[11px] font-semibold ring-1 transition ${
        aktif ? "bg-slate-900 text-white ring-slate-900" : "bg-white text-slate-600 ring-slate-200 hover:ring-teal-400"
      }`}
    >
      {etiket}
    </button>
  );
}

function IsKarti({
  is,
  fm,
  t,
  onDurum,
  onDuzenle,
  onSil,
}: {
  is: AyakkabiIsi;
  fm: (v: number) => string;
  t: (k: string) => string;
  onDurum: (d: AyDurum) => void;
  onDuzenle: () => void;
  onSil: () => void;
}) {
  const sonraki = AY_DURUMLARI[Math.min(AY_DURUMLARI.indexOf(is.durum) + 1, AY_DURUMLARI.length - 1)];
  const ilerlemeVar = sonraki !== is.durum;
  // islem alanı ya bilinen anahtardır (çevrilir) ya da serbest metindir (olduğu gibi)
  const islemMetni = isBilinenIslem(is.islem) ? t(`ay_islem_${is.islem}`) : is.islem;
  return (
    <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
      <div className="flex flex-wrap items-start gap-2">
        <div className="min-w-0">
          <p className="truncate text-sm font-bold text-slate-900">
            {is.musteriAd} {is.musteriSoyad}
            {is.musteriTelefon ? <span className="ml-2 text-[11px] font-medium text-slate-400">{is.musteriTelefon}</span> : null}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            {[is.ayakkabiTur, is.marka].filter(Boolean).join(" ") || "—"}
            {is.islem ? <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-semibold text-slate-600">{islemMetni}</span> : null}
          </p>
        </div>
        <span className={`ml-auto rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide ${DURUM_RENK[is.durum] ?? "bg-slate-100 text-slate-600"}`}>
          {t(`ay_durum_${is.durum}`)}
        </span>
      </div>

      {is.aciklama ? <p className="mt-2 text-xs text-slate-600">{is.aciklama}</p> : null}

      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs">
        <span className="text-slate-500">{t("ay_toplam")}: <strong className="text-slate-800">{fm(is.toplamUcret)}</strong></span>
        <span className="text-slate-500">{t("ay_odenen")}: <strong className="text-slate-800">{fm(is.odenen)}</strong></span>
        <span className="text-slate-500">{t("ay_kalan")}: <strong className={is.kalan > 0 ? "text-rose-600" : "text-emerald-600"}>{fm(is.kalan)}</strong></span>
        <span className="text-slate-400">{t("ay_kabul")}: {is.kabulTarihi}{is.teslimTarihi ? ` → ${t("ay_teslim")}: ${is.teslimTarihi}` : ""}</span>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        {ilerlemeVar ? (
          <button
            onClick={() => onDurum(sonraki)}
            className="min-h-11 rounded-full bg-teal-700 px-3.5 py-2 text-[11px] font-bold text-white hover:bg-teal-600 sm:min-h-0 sm:py-1.5"
          >
            → {t(`ay_durum_${sonraki}`)}
          </button>
        ) : (
          <span className="rounded-full bg-emerald-50 px-3 py-1.5 text-[11px] font-bold text-emerald-700">✓ {t("ay_tamam")}</span>
        )}
        <select
          value={is.durum}
          onChange={(e) => onDurum(e.target.value as AyDurum)}
          className="min-h-11 rounded-full border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-semibold text-slate-600 sm:min-h-0"
          aria-label={t("ay_durum")}
        >
          {AY_DURUMLARI.map((d) => (
            <option key={d} value={d}>{t(`ay_durum_${d}`)}</option>
          ))}
        </select>
        <a
          href={`/fis/ayakkabi/${is.id}`}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-11 items-center gap-1 rounded-full bg-white px-3.5 py-2 text-[11px] font-semibold text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50 sm:min-h-0 sm:py-1.5"
        >
          <I name="receipt" size={12} /> {t("ay_fis")}
        </a>
        <button onClick={onDuzenle} className="inline-flex min-h-11 items-center gap-1 rounded-full bg-white px-3.5 py-2 text-[11px] font-semibold text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50 sm:min-h-0 sm:py-1.5">
          <I name="edit" size={12} /> {t("edit")}
        </button>
        <button onClick={onSil} className="ml-auto grid h-11 w-11 place-items-center rounded-full text-rose-500 hover:bg-rose-50 sm:h-8 sm:w-8" aria-label={t("delete")}>
          <I name="delete" size={14} />
        </button>
      </div>
    </div>
  );
}

const DURUM_RENK: Record<string, string> = {
  kabul: "bg-sky-100 text-sky-700",
  islemde: "bg-amber-100 text-amber-700",
  tamamlandi: "bg-violet-100 text-violet-700",
  teslime_hazir: "bg-teal-100 text-teal-700",
  teslim_edildi: "bg-emerald-100 text-emerald-700",
};
