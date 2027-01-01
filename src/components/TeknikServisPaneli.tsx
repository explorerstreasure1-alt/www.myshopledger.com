"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useT } from "@/lib/i18n";
import { formatMoneyLocale, parseSayi, toISODate } from "@/lib/format";
import { TS_DURUMLARI, type TeknikServisIsi, type TsDurum } from "@/lib/types";
import { I } from "./ui-icon";

/**
 * TEKNİK SERVİS ÇALIŞMA ALANI
 * ===========================
 * telefon/tablet/elektronik tamir işletmeleri için iş takip ekranı:
 * cihaz kabulü (marka/model/IMEI), arıza bildirimi + tespiti, yedek parçalar,
 * işçilik + kapora + kalan, 7 durumlu servis hattı, garanti, yazdırılabilir kabul fişi.
 *
 * Veriler YALNIZCA oturum sahibine aittir (sunucu tarafı user_id filtresi).
 */

type MusteriOpt = { id: string; ad: string; soyad: string; telefon: string };

/** Form içi parça: maliyet HAM metin olarak tutulur (GLOBAL: "500,50" gibi yerel
 *  ondalık gösterim yazarken değer kaybolmasın; gönderimde parseSayi ile sayıya çözülür). */
type FormParca = { ad: string; maliyet: string };

type FormDurum = {
  mod: "yeni" | "duzenle";
  id?: string;
  musteriId: string;
  yeniAd: string;
  yeniSoyad: string;
  yeniTelefon: string;
  cihazMarka: string;
  cihazModel: string;
  cihazRengi: string;
  seriNo: string;
  aksesuar: string;
  arizaBildirim: string;
  arizaTespit: string;
  yapilacakIslem: string;
  parcalar: FormParca[];
  iscilikUcreti: string;
  kapora: string;
  garantiGun: string;
  garantiNot: string;
  not: string;
  durum: TsDurum;
  kabulTarihi: string;
};

const BOS_FORM: FormDurum = {
  mod: "yeni",
  musteriId: "",
  yeniAd: "",
  yeniSoyad: "",
  yeniTelefon: "",
  cihazMarka: "",
  cihazModel: "",
  cihazRengi: "",
  seriNo: "",
  aksesuar: "",
  arizaBildirim: "",
  arizaTespit: "",
  yapilacakIslem: "",
  parcalar: [],
  iscilikUcreti: "",
  kapora: "",
  garantiGun: "",
  garantiNot: "",
  not: "",
  durum: "alindi",
  kabulTarihi: toISODate(),
};

export function TeknikServisPaneli() {
  const { t, intl, currency } = useT();
  const fm = (v: number) => formatMoneyLocale(v, intl, currency);

  const [isler, setIsler] = useState<TeknikServisIsi[]>([]);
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
    fetch("/api/teknik-servis", { cache: "no-store" })
      .then((r) => r.json())
      .then((j: { isler?: TeknikServisIsi[] }) => {
        if (!iptal) {
          setIsler(j.isler ?? []);
          setHata(null);
        }
      })
      .catch(() => {
        if (!iptal) setHata(t("ts_yuklenemedi"));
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
      const res = await fetch("/api/teknik-servis", { cache: "no-store" });
      const json = (await res.json()) as { isler?: TeknikServisIsi[] };
      setIsler(json.isler ?? []);
      setHata(null);
    } catch {
      setHata(t("ts_yuklenemedi"));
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

  function formAc(is?: TeknikServisIsi) {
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
        cihazMarka: is.cihazMarka,
        cihazModel: is.cihazModel,
        cihazRengi: is.cihazRengi ?? "",
        seriNo: is.seriNo,
        aksesuar: is.aksesuar ?? "",
        arizaBildirim: is.arizaBildirim,
        arizaTespit: is.arizaTespit,
        yapilacakIslem: is.yapilacakIslem,
        parcalar: is.parcalar.length ? is.parcalar.map((p) => ({ ad: p.ad, maliyet: String(p.maliyet ?? "") })) : [],
        iscilikUcreti: String(is.iscilikUcreti || ""),
        kapora: String(is.kapora || ""),
        garantiGun: is.garantiGun ? String(is.garantiGun) : "",
        garantiNot: is.garantiNot,
        not: is.not,
        durum: is.durum,
        kabulTarihi: is.kabulTarihi,
      });
      void musterileriYukle("");
    } else {
      setForm({ ...BOS_FORM, kabulTarihi: toISODate() });
      void musterileriYukle("");
    }
  }

  // GLOBAL önizleme: parseSayi "500,50" / "1.250,75" / Arap rakamlarını da çözer
  const parcalarToplam = useMemo(
    () => (form?.parcalar ?? []).reduce((s, p) => s + (parseSayi(p.maliyet) ?? 0), 0),
    [form?.parcalar]
  );
  const toplamOnizleme = useMemo(() => {
    if (!form) return 0;
    return (parseSayi(form.iscilikUcreti) ?? 0) + parcalarToplam;
  }, [form, parcalarToplam]);

  async function kaydet() {
    if (!form || kaydediyor) return;
    setKaydediyor(true);
    setHata(null);
    try {
      let musteriId = form.musteriId;
      // Yeni müşteri hızlı ekleme seçiliyse önce müşteriyi oluştur
      if (!musteriId && yeniMusteriMod) {
        const ad = form.yeniAd.trim();
        if (!ad) {
          setHata(t("ts_musteri_gerekli"));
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
        setHata(t("ts_musteri_gerekli"));
        setKaydediyor(false);
        return;
      }

      const govde = {
        musteriId,
        cihazMarka: form.cihazMarka,
        cihazModel: form.cihazModel,
        cihazRengi: form.cihazRengi,
        aksesuar: form.aksesuar,
        seriNo: form.seriNo,
        arizaBildirim: form.arizaBildirim,
        arizaTespit: form.arizaTespit,
        yapilacakIslem: form.yapilacakIslem,
        // Parça maliyetleri ham metin → sayıya parseSayi ile çözülür (GLOBAL ondalık)
        parcalar: form.parcalar.map((p) => ({ ad: p.ad, maliyet: parseSayi(p.maliyet) ?? 0 })),
        iscilikUcreti: form.iscilikUcreti === "" ? undefined : form.iscilikUcreti,
        kapora: form.kapora === "" ? undefined : form.kapora,
        garantiGun: form.garantiGun === "" ? undefined : form.garantiGun,
        garantiNot: form.garantiNot,
        not: form.not,
        durum: form.mod === "duzenle" ? form.durum : undefined,
        kabulTarihi: form.kabulTarihi,
      };

      const res = await fetch(form.mod === "duzenle" ? `/api/teknik-servis/${form.id}` : "/api/teknik-servis", {
        method: form.mod === "duzenle" ? "PATCH" : "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(govde),
      });
      if (!res.ok) {
        const j = (await res.json().catch(() => ({}))) as { error?: string };
        throw new Error(j.error || "kayit_hatasi");
      }
      setForm(null);
      await yukle();
    } catch (e) {
      setHata(t("ts_kayit_hatasi"));
      void e;
    } finally {
      setKaydediyor(false);
    }
  }

  async function durumGuncelle(id: string, durum: TsDurum) {
    try {
      const res = await fetch(`/api/teknik-servis/${id}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ durum }),
      });
      if (!res.ok) throw new Error("durum_hatasi");
      await yukle();
    } catch {
      setHata(t("ts_guncelleme_hatasi"));
    }
  }

  async function sil(id: string) {
    if (!window.confirm(t("ts_sil_emin"))) return;
    try {
      const res = await fetch(`/api/teknik-servis/${id}`, { method: "DELETE" });
      if (!res.ok) throw new Error("silme_hatasi");
      await yukle();
    } catch {
      setHata(t("ts_guncelleme_hatasi"));
    }
  }

  const filtreli = useMemo(() => {
    let liste = isler;
    if (durumFiltre !== "tum") liste = liste.filter((x) => x.durum === durumFiltre);
    const arama = q.trim().toLocaleLowerCase("tr");
    if (arama) {
      liste = liste.filter((x) =>
        `${x.musteriAd} ${x.musteriSoyad} ${x.cihazMarka} ${x.cihazModel} ${x.seriNo}`.toLocaleLowerCase("tr").includes(arama)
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
        {/* Üst çubuk */}
        <div className="mb-4 flex flex-wrap items-center gap-2">
          <Link
            href="/app"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-white px-4 py-2 text-xs font-semibold text-slate-700 shadow-sm ring-1 ring-slate-200 hover:bg-slate-50"
          >
            ← {t("ts_back")}
          </Link>
          <h1 className="ml-1 flex items-center gap-2 text-lg font-extrabold text-slate-900 sm:text-xl">
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-slate-900 text-teal-300"><I name="wrench" size={18} /></span>
            {t("ts_title")}
          </h1>
          <button
            onClick={() => formAc()}
            className="ml-auto inline-flex min-h-11 items-center gap-1.5 rounded-full bg-teal-700 px-4 py-2 text-xs font-bold text-white shadow-sm hover:bg-teal-600"
          >
            <I name="add" size={16} /> {t("ts_yeni_is")}
          </button>
        </div>

        {hata ? (
          <p className="mb-3 rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-700 ring-1 ring-rose-200">{hata}</p>
        ) : null}

        {/* Arama + durum filtreleri */}
        <div className="mb-3 flex flex-wrap items-center gap-2">
          <input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder={t("ts_ara")}
            className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm outline-none focus:border-teal-600 sm:w-64"
          />
          <div className="scroll-thin flex w-full gap-1.5 overflow-x-auto pb-1 sm:w-auto sm:flex-wrap sm:overflow-visible">
            <FiltreCip aktif={durumFiltre === "tum"} onClick={() => setDurumFiltre("tum")} etiket={`${t("ts_tumu")} (${isler.length})`} />
            {TS_DURUMLARI.map((d) => (
              <FiltreCip key={d} aktif={durumFiltre === d} onClick={() => setDurumFiltre(d)} etiket={`${t(`ts_durum_${d}`)} (${sayim.get(d) ?? 0})`} />
            ))}
          </div>
        </div>

        {yukleniyor ? (
          <p className="py-10 text-center text-sm text-slate-500">{t("ts_yukleniyor")}</p>
        ) : filtreli.length === 0 ? (
          <div className="rounded-3xl border border-dashed border-slate-300 bg-white/60 px-6 py-12 text-center">
            <p className="text-sm font-semibold text-slate-600">{t("ts_bos")}</p>
            <button
              onClick={() => formAc()}
              className="mt-3 inline-flex min-h-11 items-center gap-1.5 rounded-full bg-slate-900 px-4 py-2 text-xs font-semibold text-white hover:bg-slate-700"
            >
              <I name="add" size={16} /> {t("ts_yeni_is")}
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

      {/* Yeni / düzenleme formu */}
      {form ? (
        <div className="fixed inset-0 z-50 grid place-items-end bg-slate-900/40 p-0 sm:place-items-center sm:p-4" onClick={() => setForm(null)}>
          <div
            className="max-h-[92dvh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-white p-4 shadow-2xl sm:rounded-3xl sm:p-6"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-base font-extrabold text-slate-900">
                {form.mod === "yeni" ? t("ts_yeni_is") : t("ts_duzenle")}
              </h2>
              <button onClick={() => setForm(null)} className="grid h-10 w-10 place-items-center rounded-full text-slate-400 hover:bg-slate-100" aria-label={t("common_close")}>
                <I name="close" size={16} />
              </button>
            </div>

            <div className="grid gap-2.5">
              {/* Müşteri seçimi */}
              {!yeniMusteriMod ? (
                <>
                  <label className="text-xs font-semibold text-slate-600">
                    {t("ts_musteri")}
                    <select
                      value={form.musteriId}
                      onChange={(e) => setForm({ ...form, musteriId: e.target.value })}
                      className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 bg-white px-2 py-2 text-sm outline-none focus:border-teal-600"
                    >
                      <option value="">{t("ts_musteri_sec")}</option>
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
                      + {t("ts_yeni_musteri")}
                    </button>
                  </div>
                </>
              ) : (
                <div className="grid gap-2 rounded-2xl bg-slate-50 p-3 ring-1 ring-slate-200">
                  <p className="text-xs font-bold text-slate-700">{t("ts_yeni_musteri")}</p>
                  <div className="grid gap-2 sm:grid-cols-3">
                    <input value={form.yeniAd} onChange={(e) => setForm({ ...form, yeniAd: e.target.value })} placeholder={t("mus_name")} className="min-h-11 rounded-xl border border-slate-300 px-3 py-2 text-sm" />
                    <input value={form.yeniSoyad} onChange={(e) => setForm({ ...form, yeniSoyad: e.target.value })} placeholder={t("mus_surname")} className="min-h-11 rounded-xl border border-slate-300 px-3 py-2 text-sm" />
                    <input value={form.yeniTelefon} onChange={(e) => setForm({ ...form, yeniTelefon: e.target.value })} placeholder={t("mus_phone")} inputMode="tel" className="min-h-11 rounded-xl border border-slate-300 px-3 py-2 text-sm" />
                  </div>
                  <button type="button" onClick={() => setYeniMusteriMod(false)} className="justify-self-start text-[11px] font-semibold text-teal-700 underline">
                    {t("ts_mevcut_musteri_sec")}
                  </button>
                </div>
              )}

              <div className="grid gap-2 sm:grid-cols-2">
                <input value={form.cihazMarka} onChange={(e) => setForm({ ...form, cihazMarka: e.target.value })} placeholder={t("ts_marka")} className="min-h-11 rounded-xl border border-slate-300 px-3 py-2 text-sm" />
                <input value={form.cihazModel} onChange={(e) => setForm({ ...form, cihazModel: e.target.value })} placeholder={t("ts_model")} className="min-h-11 rounded-xl border border-slate-300 px-3 py-2 text-sm" />
              </div>
              {/* Cihaz rengi + aksesuar: etiket modülünde (100×150 servis etiketi) de görünür */}
              <div className="grid gap-2 sm:grid-cols-2">
                <input value={form.cihazRengi} onChange={(e) => setForm({ ...form, cihazRengi: e.target.value })} placeholder={t("ts_renk")} className="min-h-11 rounded-xl border border-slate-300 px-3 py-2 text-sm" />
                <input value={form.aksesuar} onChange={(e) => setForm({ ...form, aksesuar: e.target.value })} placeholder={t("ts_aksesuar")} className="min-h-11 rounded-xl border border-slate-300 px-3 py-2 text-sm" />
              </div>
              <input value={form.seriNo} onChange={(e) => setForm({ ...form, seriNo: e.target.value })} placeholder={t("ts_seri")} className="min-h-11 rounded-xl border border-slate-300 px-3 py-2 text-sm" />
              <textarea value={form.arizaBildirim} onChange={(e) => setForm({ ...form, arizaBildirim: e.target.value })} placeholder={t("ts_ariza_bildirim")} rows={2} className="rounded-xl border border-slate-300 px-3 py-2 text-sm" />
              <textarea value={form.arizaTespit} onChange={(e) => setForm({ ...form, arizaTespit: e.target.value })} placeholder={t("ts_ariza_tespit")} rows={2} className="rounded-xl border border-slate-300 px-3 py-2 text-sm" />
              <textarea value={form.yapilacakIslem} onChange={(e) => setForm({ ...form, yapilacakIslem: e.target.value })} placeholder={t("ts_yapilacak_islem")} rows={2} className="rounded-xl border border-slate-300 px-3 py-2 text-sm" />

              {/* Parçalar */}
              <div className="rounded-2xl bg-slate-50 p-3 ring-1 ring-slate-200">
                <p className="mb-2 text-xs font-bold text-slate-700">{t("ts_parcalar")}</p>
                {form.parcalar.map((p, i) => (
                  <div key={i} className="mb-1.5 flex gap-1.5">
                    <input
                      value={p.ad}
                      onChange={(e) => {
                        const parcalar = [...form.parcalar];
                        parcalar[i] = { ...parcalar[i], ad: e.target.value };
                        setForm({ ...form, parcalar });
                      }}
                      placeholder={t("ts_parca_ad")}
                      className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                    />
                    <input
                      value={p.maliyet}
                      onChange={(e) => {
                        const parcalar = [...form.parcalar];
                        parcalar[i] = { ...parcalar[i], maliyet: e.target.value };
                        setForm({ ...form, parcalar });
                      }}
                      inputMode="decimal"
                      placeholder={t("ts_maliyet")}
                      className="min-h-11 w-28 rounded-xl border border-slate-300 bg-white px-3 py-2 text-sm"
                    />
                    <button
                      type="button"
                      onClick={() => setForm({ ...form, parcalar: form.parcalar.filter((_, j) => j !== i) })}
                      className="grid h-11 w-11 shrink-0 place-items-center rounded-xl text-rose-500 hover:bg-rose-50"
                      aria-label={t("delete")}
                    >
                      <I name="delete" size={14} />
                    </button>
                  </div>
                ))}
                <button
                  type="button"
                  onClick={() => setForm({ ...form, parcalar: [...form.parcalar, { ad: "", maliyet: "" }] })}
                  className="min-h-11 rounded-xl bg-white px-3 py-2 text-xs font-semibold text-teal-700 ring-1 ring-teal-200 hover:bg-teal-50"
                >
                  + {t("ts_parca_ekle")}
                </button>
              </div>

              <div className="grid gap-2 sm:grid-cols-3">
                <label className="text-xs font-semibold text-slate-600">
                  {t("ts_iscilik")}
                  <input value={form.iscilikUcreti} onChange={(e) => setForm({ ...form, iscilikUcreti: e.target.value })} inputMode="decimal" className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
                </label>
                <label className="text-xs font-semibold text-slate-600">
                  {t("ts_kapora")}
                  <input value={form.kapora} onChange={(e) => setForm({ ...form, kapora: e.target.value })} inputMode="decimal" className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
                </label>
                <label className="text-xs font-semibold text-slate-600">
                  {t("ts_garanti_gun")}
                  <input value={form.garantiGun} onChange={(e) => setForm({ ...form, garantiGun: e.target.value })} inputMode="numeric" className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
                </label>
              </div>
              <p className="text-xs text-slate-500">
                {t("ts_toplam")}: <strong className="text-slate-800">{fm(toplamOnizleme)}</strong>
                {parcalarToplam > 0 ? <span className="ml-1 text-[11px]">({t("ts_iscilik")} + {t("ts_parcalar")}: {fm(parcalarToplam)})</span> : null}
              </p>

              <label className="text-xs font-semibold text-slate-600">
                {t("date")}
                <input type="date" value={form.kabulTarihi} onChange={(e) => setForm({ ...form, kabulTarihi: e.target.value })} className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm" />
              </label>
              {form.mod === "duzenle" ? (
                <label className="text-xs font-semibold text-slate-600">
                  {t("ts_durum")}
                  <select value={form.durum} onChange={(e) => setForm({ ...form, durum: e.target.value as TsDurum })} className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 bg-white px-2 py-2 text-sm">
                    {TS_DURUMLARI.map((d) => (
                      <option key={d} value={d}>{t(`ts_durum_${d}`)}</option>
                    ))}
                  </select>
                </label>
              ) : null}
              <input value={form.garantiNot} onChange={(e) => setForm({ ...form, garantiNot: e.target.value })} placeholder={t("ts_garanti_not")} className="min-h-11 rounded-xl border border-slate-300 px-3 py-2 text-sm" />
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
  is: TeknikServisIsi;
  fm: (v: number) => string;
  t: (k: string) => string;
  onDurum: (d: TsDurum) => void;
  onDuzenle: () => void;
  onSil: () => void;
}) {
  const sonraki = TS_DURUMLARI[Math.min(TS_DURUMLARI.indexOf(is.durum) + 1, TS_DURUMLARI.length - 1)];
  const ilerlemeVar = sonraki !== is.durum;
  return (
    <div className="rounded-2xl bg-white p-4 shadow-sm ring-1 ring-slate-200">
      <div className="flex flex-wrap items-start gap-2">
        <div className="min-w-0">
          <p className="truncate text-sm font-bold text-slate-900">
            {is.musteriAd} {is.musteriSoyad}
            {is.musteriTelefon ? <span className="ml-2 text-[11px] font-medium text-slate-400">{is.musteriTelefon}</span> : null}
          </p>
          <p className="mt-0.5 text-xs text-slate-500">
            {[is.cihazMarka, is.cihazModel].filter(Boolean).join(" ") || "—"}
            {is.seriNo ? <span className="ml-2 rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[10px] text-slate-600">#{is.seriNo}</span> : null}
          </p>
        </div>
        <span className={`ml-auto rounded-full px-2.5 py-1 text-[10px] font-bold uppercase tracking-wide ${DURUM_RENK[is.durum] ?? "bg-slate-100 text-slate-600"}`}>
          {t(`ts_durum_${is.durum}`)}
        </span>
      </div>

      {is.arizaBildirim ? <p className="mt-2 text-xs text-slate-600"><strong className="text-slate-500">{t("ts_ariza_bildirim")}:</strong> {is.arizaBildirim}</p> : null}
      {is.arizaTespit ? <p className="mt-1 text-xs text-slate-600"><strong className="text-slate-500">{t("ts_ariza_tespit")}:</strong> {is.arizaTespit}</p> : null}
      {is.yapilacakIslem ? <p className="mt-1 text-xs text-slate-600"><strong className="text-slate-500">{t("ts_yapilacak_islem")}:</strong> {is.yapilacakIslem}</p> : null}
      {is.parcalar.length ? (
        <p className="mt-1 text-xs text-slate-600">
          <strong className="text-slate-500">{t("ts_parcalar")}:</strong>{" "}
          {is.parcalar.map((p) => `${p.ad} (${fm(p.maliyet)})`).join(", ")}
        </p>
      ) : null}

      <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs">
        <span className="text-slate-500">{t("ts_toplam")}: <strong className="text-slate-800">{fm(is.toplamUcret)}</strong></span>
        <span className="text-slate-500">{t("ts_kapora")}: <strong className="text-slate-800">{fm(is.kapora)}</strong></span>
        <span className="text-slate-500">{t("ts_kalan")}: <strong className={is.kalan > 0 ? "text-rose-600" : "text-emerald-600"}>{fm(is.kalan)}</strong></span>
        {is.garantiGun > 0 ? <span className="text-slate-500">{t("ts_garanti")}: <strong className="text-slate-800">{is.garantiGun} {t("ts_gun")}</strong></span> : null}
        <span className="text-slate-400">{t("ts_kabul")}: {is.kabulTarihi}{is.teslimTarihi ? ` → ${t("ts_teslim")}: ${is.teslimTarihi}` : ""}</span>
      </div>

      <div className="mt-3 flex flex-wrap items-center gap-1.5">
        {ilerlemeVar ? (
          <button
            onClick={() => onDurum(sonraki)}
            className="min-h-11 rounded-full bg-teal-700 px-3.5 py-2 text-[11px] font-bold text-white hover:bg-teal-600 sm:min-h-0 sm:py-1.5"
          >
            → {t(`ts_durum_${sonraki}`)}
          </button>
        ) : (
          <span className="rounded-full bg-emerald-50 px-3 py-1.5 text-[11px] font-bold text-emerald-700">✓ {t("ts_tamam")}</span>
        )}
        <select
          value={is.durum}
          onChange={(e) => onDurum(e.target.value as TsDurum)}
          className="min-h-11 rounded-full border border-slate-200 bg-white px-2 py-1.5 text-[11px] font-semibold text-slate-600 sm:min-h-0"
          aria-label={t("ts_durum")}
        >
          {TS_DURUMLARI.map((d) => (
            <option key={d} value={d}>{t(`ts_durum_${d}`)}</option>
          ))}
        </select>
        <a
          href={`/fis/teknik-servis/${is.id}`}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-11 items-center gap-1 rounded-full bg-white px-3.5 py-2 text-[11px] font-semibold text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50 sm:min-h-0 sm:py-1.5"
        >
          <I name="receipt" size={14} /> {t("ts_fis")}
        </a>
        {/* Etiket köprüsü: kayıt bilgileri Etiket Stüdyosu'nda OTOMATIK gelir (100×150 servis etiketi) */}
        <a
          href={`/app/etiket?ts=${is.id}`}
          className="inline-flex min-h-11 items-center gap-1 rounded-full bg-white px-3.5 py-2 text-[11px] font-semibold text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50 sm:min-h-0 sm:py-1.5"
        >
          <I name="print" size={14} /> {t("etiket_print")}
        </a>
        <button onClick={onDuzenle} className="inline-flex min-h-11 items-center gap-1 rounded-full bg-white px-3.5 py-2 text-[11px] font-semibold text-slate-700 ring-1 ring-slate-200 hover:bg-slate-50 sm:min-h-0 sm:py-1.5">
          <I name="edit" size={14} /> {t("edit")}
        </button>
        <button onClick={onSil} className="ml-auto grid h-11 w-11 place-items-center rounded-full text-rose-500 hover:bg-rose-50 sm:h-8 sm:w-8" aria-label={t("delete")}>
          <I name="delete" size={14} />
        </button>
      </div>
    </div>
  );
}

const DURUM_RENK: Record<string, string> = {
  alindi: "bg-sky-100 text-sky-700",
  incelemede: "bg-amber-100 text-amber-700",
  parca_bekliyor: "bg-orange-100 text-orange-700",
  tamir_ediliyor: "bg-indigo-100 text-indigo-700",
  tamir_tamamlandi: "bg-violet-100 text-violet-700",
  teslime_hazir: "bg-teal-100 text-teal-700",
  teslim_edildi: "bg-emerald-100 text-emerald-700",
};
