"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useT } from "@/lib/i18n";
import { formatMoneyLocale, formatDate } from "@/lib/format";
import { SERVIS_ACIK_DURUMLAR, type ServisKaydi } from "@/lib/sector";
import { I } from "./ui-icon";
import { ServisDurumRozet, gecikmiGun, Modal } from "./sektor-ui";
import { ServisForm, type ServisFormDeger } from "./ServisForm";
import { ServisDetay, type ServisDetayKaydi } from "./ServisDetay";
import { ServisEtiket } from "./ServisEtiket";

type Filtre = "tum" | "bekleyen" | "geciken" | "tamamlanan" | "teslimbekleyen" | "teslimedildi" | "iptal";

const FILTRELER: Array<{ id: Filtre; key: string }> = [
  { id: "tum", key: "sk_svs_f_tum" },
  { id: "bekleyen", key: "sk_svs_f_bekleyen" },
  { id: "geciken", key: "sk_svs_f_geciken" },
  { id: "tamamlanan", key: "sk_svs_f_tamamlanan" },
  { id: "teslimbekleyen", key: "sk_svs_f_teslimbekleyen" },
  { id: "teslimedildi", key: "sk_svs_f_teslimedildi" },
  { id: "iptal", key: "sk_svs_f_iptal" },
];

/**
 * Teknik servis paneli: cihaz kabulü, servis takibi (bekleyen/geciken/
 * tamamlanan/teslim bekleyen), ödeme durumu, garanti, etiket ve muhasebe
 * bağlantısı. Fotoğraf özelliği YOKTUR (talimat gereği).
 */
export function ServisSayfasi() {
  const { t, intl, currency } = useT();
  const fm = (v: number) => formatMoneyLocale(v, intl, currency);

  const [servisler, setServisler] = useState<ServisKaydi[]>([]);
  const [oneriler, setOneriler] = useState<{ markalar: string[]; modeller: string[] }>({ markalar: [], modeller: [] });
  const [yukleniyor, setYukleniyor] = useState(true);
  const [migrationHatasi, setMigrationHatasi] = useState(false);
  const [filtre, setFiltre] = useState<Filtre>("tum");
  const [arama, setArama] = useState("");
  const [formAcik, setFormAcik] = useState(false);
  const [duzenlenen, setDuzenlenen] = useState<ServisKaydi | null>(null);
  const [kaydediliyor, setKaydediliyor] = useState(false);
  const [detayId, setDetayId] = useState<string | null>(null);
  const [detay, setDetay] = useState<ServisDetayKaydi | null>(null);
  const [etiketServis, setEtiketServis] = useState<ServisKaydi | null>(null);
  const [dukkanAdi, setDukkanAdi] = useState("");
  const [gonderen, setGonderen] = useState("");
  const [waOzel, setWaOzel] = useState<Record<string, string>>({});
  const [toast, setToast] = useState<string | null>(null);

  const tazele = useCallback(async () => {
    try {
      const res = await fetch("/api/servis");
      if (res.status === 503) {
        setMigrationHatasi(true);
        return;
      }
      if (!res.ok) return;
      const j = (await res.json()) as { servisler: ServisKaydi[]; oneriler: { markalar: string[]; modeller: string[] } };
      setServisler(j.servisler || []);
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

  // Detay açılınca tam kayıt + durum geçmişi çekilir.
  useEffect(() => {
    if (!detayId) {
      setDetay(null);
      return;
    }
    void fetch(`/api/servis/${detayId}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((j: { servis?: ServisDetayKaydi } | null) => setDetay(j?.servis ?? null))
      .catch(() => setDetay(null));
  }, [detayId]);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 2800);
    return () => clearTimeout(id);
  }, [toast]);

  const süzülmiş = useMemo(() => {
    let liste = servisler;
    const q = arama.trim().toLocaleLowerCase(intl);
    if (q) {
      liste = liste.filter((s) =>
        `${s.servisNo} ${s.musteriAd} ${s.musteriSoyad} ${s.musteriTelefon} ${s.marka} ${s.model} ${s.imei} ${s.cihazTuru}`.toLocaleLowerCase(intl).includes(q),
      );
    }
    const acik = (s: ServisKaydi) => SERVIS_ACIK_DURUMLAR.includes(s.durum);
    switch (filtre) {
      case "bekleyen":
        return liste.filter((s) => acik(s) && !["tamir_tamamlandi", "teslime_hazir", "teslim_edildi"].includes(s.durum) && gecikmiGun(s.tahminiTeslim) === 0);
      case "geciken":
        return liste.filter((s) => acik(s) && gecikmiGun(s.tahminiTeslim) > 0);
      case "tamamlanan":
        return liste.filter((s) => ["tamir_tamamlandi", "teslime_hazir", "teslim_edildi"].includes(s.durum));
      case "teslimbekleyen":
        return liste.filter((s) => s.durum === "teslime_hazir");
      case "teslimedildi":
        return liste.filter((s) => s.durum === "teslim_edildi");
      case "iptal":
        return liste.filter((s) => s.durum === "iptal");
      default:
        return liste;
    }
  }, [servisler, arama, filtre, intl]);

  const istatistik = useMemo(() => {
    const acik = servisler.filter((s) => SERVIS_ACIK_DURUMLAR.includes(s.durum));
    return {
      acik: acik.length,
      geciken: acik.filter((s) => gecikmiGun(s.tahminiTeslim) > 0).length,
      teslimBekleyen: servisler.filter((s) => s.durum === "teslime_hazir").length,
      kalanToplam: acik.reduce((s, k) => s + k.kalan, 0),
    };
  }, [servisler]);

  async function kaydet(d: ServisFormDeger) {
    setKaydediliyor(true);
    try {
      const duzenlenenId = duzenlenen?.id;
      const res = duzenlenenId
        ? await fetch(`/api/servis/${duzenlenenId}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(d),
          })
        : await fetch("/api/servis", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(d),
          });
      if (!res.ok) throw new Error("kayit");
      const j = (await res.json()) as { servis?: ServisKaydi };
      setFormAcik(false);
      setDuzenlenen(null);
      setToast(duzenlenenId ? t("toast_updated") : `${t("sk_svs_no")}: ${j.servis?.servisNo ?? ""}`);
      await tazele();
      if (j.servis?.id) setDetayId(j.servis.id);
    } catch {
      setToast(t("toast_saveFailed"));
    } finally {
      setKaydediliyor(false);
    }
  }

  return (
    <div className="desk-app min-h-dvh">
      <div className="mx-auto flex min-h-dvh max-w-6xl flex-col px-3 py-3 pb-20 md:px-5 md:py-4 md:pb-6">
        {/* Üst bar */}
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-[24px] bg-white/85 px-3 py-2 ring-1 ring-slate-900/10">
          <Link href="/app" className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-slate-600 hover:bg-slate-100" aria-label={t("mus_back")}>
            <I name="chevD" size={18} className="rotate-90" />
          </Link>
          <div className="min-w-0">
            <h1 className="font-hand truncate text-2xl leading-none sm:text-3xl">{t("sk_svs_title")}</h1>
            <p className="truncate text-[11px] uppercase tracking-[0.14em] text-slate-500">{t("sk_svs_sub")}</p>
          </div>
          <button
            type="button"
            onClick={() => {
              setDuzenlenen(null);
              setFormAcik(true);
            }}
            className="ml-auto inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-700"
          >
            <I name="add" size={16} />
            <span className="hidden sm:inline">{t("sk_svs_new")}</span>
            <span className="sm:hidden">+</span>
          </button>
        </div>

        {migrationHatasi ? (
          <div className="mb-3 rounded-2xl bg-amber-50 px-4 py-3 text-sm text-amber-900 ring-1 ring-amber-300">
            {t("toast_partialSave")}: servis_kayitlari — Supabase SQL migration (001_sektor_modulleri.sql) henüz çalıştırılmadı.
          </div>
        ) : null}

        {/* İstatistikler */}
        <div className="mb-3 grid grid-cols-2 gap-2 md:grid-cols-4">
          <Istatistik etiket={t("sk_svs_f_bekleyen")} deger={String(istatistik.acik)} />
          <Istatistik etiket={t("sk_svs_f_geciken")} deger={String(istatistik.geciken)} vurgulu={istatistik.geciken > 0} />
          <Istatistik etiket={t("sk_svs_f_teslimbekleyen")} deger={String(istatistik.teslimBekleyen)} />
          <Istatistik etiket={t("sk_svs_kalan")} deger={fm(istatistik.kalanToplam)} />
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
              placeholder={t("sk_svs_search")}
              className="min-w-0 flex-1 bg-transparent text-sm outline-none"
              aria-label={t("sk_svs_search")}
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
          ) : süzülmiş.length === 0 ? (
            <div className="rounded-3xl bg-white/70 px-6 py-12 text-center ring-1 ring-slate-900/10">
              <I name="wrench" size={40} className="mx-auto mb-3 block opacity-40" />
              <p className="text-sm text-slate-500">{t("sk_svs_empty")}</p>
            </div>
          ) : (
            <ul className="grid gap-2">
              {süzülmiş.map((s) => {
                const gecikme = gecikmiGun(s.tahminiTeslim);
                return (
                  <li key={s.id}>
                    <button
                      type="button"
                      onClick={() => setDetayId(s.id)}
                      className="w-full rounded-2xl bg-white/90 px-3 py-3 text-left ring-1 ring-slate-900/10 transition hover:ring-teal-400 active:scale-[0.995] sm:px-4"
                    >
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-mono text-sm font-bold text-slate-900">{s.servisNo}</span>
                        <ServisDurumRozet durum={s.durum} t={t} />
                        {gecikme > 0 ? (
                          <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[11px] font-bold text-rose-700 ring-1 ring-rose-300">
                            {t("sk_svs_gecikme").replace("{n}", String(gecikme))}
                          </span>
                        ) : null}
                        <span className="ml-auto text-xs tabular-nums text-slate-400">{formatDate(s.olusturmaZamani.slice(0, 10), intl)}</span>
                      </div>
                      <div className="mt-1.5 grid gap-1 text-sm sm:grid-cols-2">
                        <p className="min-w-0 truncate">
                          <span className="font-semibold text-slate-800">{[s.musteriAd, s.musteriSoyad].filter(Boolean).join(" ") || "—"}</span>
                          {s.musteriTelefon ? <span className="ml-1.5 text-xs text-slate-500" dir="ltr">{s.musteriTelefon}</span> : null}
                        </p>
                        <p className="min-w-0 truncate text-slate-600">
                          {[s.cihazTuru, s.marka, s.model].filter(Boolean).join(" ") || "—"}
                        </p>
                      </div>
                      {(s.arizaBildirim || s.arizaAciklama) ? (
                        <p className="mt-1 truncate text-xs text-slate-500">{s.arizaBildirim || s.arizaAciklama}</p>
                      ) : null}
                      <div className="mt-1.5 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-500">
                        {s.tahminiTeslim ? (
                          <span>
                            {t("sk_svs_tahmini")}: <span className="font-semibold tabular-nums">{formatDate(s.tahminiTeslim, intl)}</span>
                          </span>
                        ) : null}
                        {s.kalan > 0 && s.durum !== "iptal" ? (
                          <span>
                            {t("sk_svs_kalan")}: <span className="font-bold tabular-nums text-rose-700">{fm(s.kalan)}</span>
                          </span>
                        ) : null}
                        {s.gelirIslendi ? <span className="text-emerald-700">✓ {t("sk_svs_gelireIsle")}</span> : null}
                      </div>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>

      {/* Yeni kabul / düzenleme formu */}
      <Modal open={formAcik} onClose={() => { setFormAcik(false); setDuzenlenen(null); }} title={duzenlenen ? t("sk_svs_duzenle") : t("sk_svs_new")} wide>
        <ServisForm
          duzenlenen={duzenlenen}
          oneriler={oneriler}
          onKaydet={kaydet}
          onVazgeç={() => { setFormAcik(false); setDuzenlenen(null); }}
          kaydediliyor={kaydediliyor}
        />
      </Modal>

      {/* Detay */}
      <ServisDetay
        servis={detay}
        dukkanAdi={dukkanAdi}
        gonderenNo={gonderen}
        waOzel={waOzel}
        open={!!detayId}
        onClose={() => setDetayId(null)}
        onDegisti={() => {
          void tazele();
          if (detayId) {
            void fetch(`/api/servis/${detayId}`)
              .then((r) => (r.ok ? r.json() : null))
              .then((j: { servis?: ServisDetayKaydi } | null) => setDetay(j?.servis ?? null))
              .catch(() => undefined);
          }
        }}
        onDuzenle={(s) => {
          setDetayId(null);
          setDuzenlenen(s);
          setFormAcik(true);
        }}
        onEtiket={(s) => {
          setDetayId(null);
          setEtiketServis(s);
        }}
      />

      {/* Etiket */}
      <ServisEtiket servis={etiketServis} dukkanAdi={dukkanAdi} open={!!etiketServis} onClose={() => setEtiketServis(null)} />

      {toast ? (
        <div className="fixed bottom-[calc(1rem+env(safe-area-inset-bottom,0px))] left-1/2 z-50 max-w-[92vw] -translate-x-1/2 rounded-2xl bg-slate-900 px-4 py-3 text-center text-sm text-white shadow-lg">
          {toast}
        </div>
      ) : null}
    </div>
  );
}

function Istatistik({ etiket, deger, vurgulu = false }: { etiket: string; deger: string; vurgulu?: boolean }) {
  return (
    <div className={`rounded-2xl px-3 py-2 ring-1 ${vurgulu ? "bg-rose-50 ring-rose-300" : "bg-white/85 ring-slate-900/10"}`}>
      <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">{etiket}</p>
      <p className={`text-lg font-bold tabular-nums ${vurgulu ? "text-rose-700" : "text-slate-900"}`}>{deger}</p>
    </div>
  );
}
