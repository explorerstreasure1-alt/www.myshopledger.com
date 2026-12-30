"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useT } from "@/lib/i18n";
import { formatMoneyLocale, formatDate, toISODate } from "@/lib/format";
import { KIYAFET_TURLERI, type OlcuKaydi } from "@/lib/sector";
import type { Musteri } from "@/lib/types";
import { I } from "./ui-icon";
import { DateInput, Field, Modal, NumInput, SelectInput, TextArea, TextInput } from "./sektor-ui";

/**
 * Terzi ölçü defteri: müşteriye özel ölçü kayıtları.
 * Append-only tasarım — eski ölçüler yeni ölçülerle karıştırılmaz,
 * her kayıt kendi tarihiyle geçmiş olarak korunur.
 */
export function OlcuDefteri() {
  const { t, intl, currency } = useT();
  const fm = (v: number) => formatMoneyLocale(v, intl, currency);

  const [musteriler, setMusteriler] = useState<Musteri[]>([]);
  const [arama, setArama] = useState("");
  const [seciliId, setSeciliId] = useState<string | null>(null);
  const [olculer, setOlculer] = useState<OlcuKaydi[]>([]);
  const [formAcik, setFormAcik] = useState(false);
  const [kaydediliyor, setKaydediliyor] = useState(false);
  const [toast, setToast] = useState<string | null>(null);

  const tazeleMusteriler = useCallback(async () => {
    try {
      const res = await fetch("/api/musteriler");
      if (!res.ok) return;
      const j = (await res.json()) as { musteriler: Musteri[] };
      setMusteriler(j.musteriler || []);
    } catch {
      /* yoksay */
    }
  }, []);

  const tazeleOlculer = useCallback(async (musteriId: string) => {
    try {
      const res = await fetch(`/api/olcu?musteriId=${encodeURIComponent(musteriId)}`);
      if (!res.ok) return;
      const j = (await res.json()) as { olculer: OlcuKaydi[] };
      setOlculer(j.olculer || []);
    } catch {
      /* yoksay */
    }
  }, []);

  useEffect(() => {
    void tazeleMusteriler();
  }, [tazeleMusteriler]);

  useEffect(() => {
    if (seciliId) void tazeleOlculer(seciliId);
    else setOlculer([]);
  }, [seciliId, tazeleOlculer]);

  useEffect(() => {
    if (!toast) return;
    const id = setTimeout(() => setToast(null), 2800);
    return () => clearTimeout(id);
  }, [toast]);

  const filtreli = useMemo(() => {
    const q = arama.trim().toLocaleLowerCase(intl);
    if (!q) return musteriler;
    return musteriler.filter((m) => `${m.ad} ${m.soyad} ${m.telefon}`.toLocaleLowerCase(intl).includes(q));
  }, [musteriler, arama, intl]);

  const secili = musteriler.find((m) => m.id === seciliId) ?? null;

  async function kaydet(d: Record<string, unknown>) {
    if (!seciliId || kaydediliyor) return;
    setKaydediliyor(true);
    try {
      const res = await fetch("/api/olcu", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...d, musteriId: seciliId }),
      });
      if (!res.ok) throw new Error("olcu");
      setFormAcik(false);
      setToast(t("toast_rowAdded"));
      await tazeleOlculer(seciliId);
    } catch {
      setToast(t("toast_saveFailed"));
    } finally {
      setKaydediliyor(false);
    }
  }

  return (
    <div className="desk-app min-h-dvh">
      <div className="mx-auto flex min-h-dvh max-w-5xl flex-col px-3 py-3 pb-20 md:px-5 md:py-4 md:pb-6">
        {/* Üst bar */}
        <div className="mb-3 flex flex-wrap items-center gap-2 rounded-[24px] bg-white/85 px-3 py-2 ring-1 ring-slate-900/10">
          <Link href="/app" className="grid h-11 w-11 shrink-0 place-items-center rounded-full text-slate-600 hover:bg-slate-100" aria-label={t("mus_back")}>
            <I name="chevD" size={18} className="rotate-90" />
          </Link>
          <div className="min-w-0">
            <h1 className="font-hand truncate text-2xl leading-none sm:text-3xl">{t("sk_olcu_title")}</h1>
            <p className="truncate text-[11px] uppercase tracking-[0.14em] text-slate-500">{t("sk_olcu_sub")}</p>
          </div>
          {secili ? (
            <button
              type="button"
              onClick={() => setFormAcik(true)}
              className="ml-auto inline-flex min-h-11 shrink-0 items-center gap-1.5 rounded-full bg-slate-900 px-4 py-2 text-sm font-semibold text-white hover:bg-slate-700"
            >
              <I name="add" size={16} /> {t("sk_olcu_yeni")}
            </button>
          ) : null}
        </div>

        <div className="grid min-h-0 flex-1 gap-3 lg:grid-cols-[300px_minmax(0,1fr)]">
          {/* Müşteri seçimi */}
          <section className="rounded-3xl bg-white/85 p-3 ring-1 ring-slate-900/10">
            <div className="mb-2 flex items-center gap-1.5 rounded-xl bg-slate-50 px-2.5 py-1.5 ring-1 ring-slate-200">
              <I name="search" size={14} className="shrink-0 text-slate-400" />
              <input
                value={arama}
                onChange={(e) => setArama(e.target.value)}
                placeholder={t("sk_olcu_musteriSec")}
                className="min-w-0 flex-1 bg-transparent text-sm outline-none"
                aria-label={t("sk_olcu_musteriSec")}
              />
            </div>
            <ul className="scroll-thin max-h-[40dvh] space-y-1 overflow-y-auto lg:max-h-[62dvh]">
              {filtreli.length === 0 ? (
                <li className="px-2 py-6 text-center text-xs text-slate-400">{t("sk_olcu_musteriYok")}</li>
              ) : (
                filtreli.map((m) => (
                  <li key={m.id}>
                    <button
                      type="button"
                      onClick={() => setSeciliId(m.id === seciliId ? null : m.id)}
                      className={`w-full rounded-xl px-3 py-2 text-left text-sm ring-1 transition ${m.id === seciliId ? "bg-teal-50 ring-teal-400" : "bg-white ring-slate-200 hover:bg-slate-50"}`}
                    >
                      <span className="block truncate font-semibold text-slate-800">{[m.ad, m.soyad].filter(Boolean).join(" ")}</span>
                      {m.telefon ? <span className="block truncate text-xs text-slate-500" dir="ltr">{m.telefon}</span> : null}
                    </button>
                  </li>
                ))
              )}
            </ul>
          </section>

          {/* Ölçü geçmişi */}
          <section className="min-w-0">
            {!secili ? (
              <div className="grid h-full place-items-center rounded-3xl bg-white/70 p-8 text-center ring-1 ring-slate-900/10">
                <div>
                  <I name="ruler" size={40} className="mx-auto mb-3 block opacity-40" />
                  <p className="text-sm text-slate-500">{t("sk_olcu_musteriSec")}</p>
                </div>
              </div>
            ) : olculer.length === 0 ? (
              <div className="grid h-full place-items-center rounded-3xl bg-white/70 p-8 text-center ring-1 ring-slate-900/10">
                <div>
                  <I name="ruler" size={40} className="mx-auto mb-3 block opacity-40" />
                  <p className="text-sm text-slate-500">{t("sk_olcu_empty")}</p>
                  <button type="button" onClick={() => setFormAcik(true)} className="mt-3 min-h-11 rounded-xl bg-slate-900 px-4 py-2 text-sm font-semibold text-white">
                    {t("sk_olcu_yeni")}
                  </button>
                </div>
              </div>
            ) : (
              <div className="grid gap-2">
                <h2 className="px-1 text-sm font-bold text-slate-700">
                  {t("sk_olcu_gecmis")} — {secili ? [secili.ad, secili.soyad].filter(Boolean).join(" ") : ""}
                </h2>
                {olculer.map((o) => (
                  <article key={o.id} className="rounded-2xl bg-white/90 p-3 ring-1 ring-slate-900/10 sm:p-4">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs font-bold text-teal-700">{formatDate(o.tarih, intl)}</span>
                      {o.kiyafetTuru ? <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[11px] font-semibold text-slate-700">{o.kiyafetTuru}</span> : null}
                      {o.yapilacakIslem ? <span className="min-w-0 truncate text-xs text-slate-500">{o.yapilacakIslem}</span> : null}
                    </div>
                    <div className="mt-2 grid grid-cols-3 gap-1.5 sm:grid-cols-6">
                      <OlcuHucre etiket={t("sk_olcu_boy")} deger={o.boy} birim={t("sk_olcu_cm")} />
                      <OlcuHucre etiket={t("sk_olcu_bel")} deger={o.bel} birim={t("sk_olcu_cm")} />
                      <OlcuHucre etiket={t("sk_olcu_gogus")} deger={o.gogus} birim={t("sk_olcu_cm")} />
                      <OlcuHucre etiket={t("sk_olcu_omuz")} deger={o.omuz} birim={t("sk_olcu_cm")} />
                      <OlcuHucre etiket={t("sk_olcu_kol")} deger={o.kol} birim={t("sk_olcu_cm")} />
                      <OlcuHucre etiket={t("sk_olcu_paca")} deger={o.paca} birim={t("sk_olcu_cm")} />
                    </div>
                    {o.digerOlculer ? <p className="mt-2 text-xs text-slate-600"><span className="font-semibold">{t("sk_olcu_diger")}:</span> {o.digerOlculer}</p> : null}
                    <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-500">
                      {o.provaTarihi ? <span>{t("sk_olcu_prova")}: <span className="font-semibold">{formatDate(o.provaTarihi, intl)}</span></span> : null}
                      {o.teslimTarihi ? <span>{t("sk_olcu_teslim")}: <span className="font-semibold">{formatDate(o.teslimTarihi, intl)}</span></span> : null}
                      {o.iscilikUcreti > 0 ? <span>{t("sk_olcu_iscilik")}: <span className="font-semibold tabular-nums">{fm(o.iscilikUcreti)}</span></span> : null}
                      {o.malzemeMaliyeti > 0 ? <span>{t("sk_olcu_malzeme")}: <span className="font-semibold tabular-nums">{fm(o.malzemeMaliyeti)}</span></span> : null}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>

      <Modal open={formAcik} onClose={() => setFormAcik(false)} title={t("sk_olcu_yeni")} wide>
        <OlcuForm
          onKaydet={kaydet}
          onVazgeç={() => setFormAcik(false)}
          kaydediliyor={kaydediliyor}
        />
      </Modal>

      {toast ? (
        <div className="fixed bottom-[calc(1rem+env(safe-area-inset-bottom,0px))] left-1/2 z-50 max-w-[92vw] -translate-x-1/2 rounded-2xl bg-slate-900 px-4 py-3 text-center text-sm text-white shadow-lg">
          {toast}
        </div>
      ) : null}
    </div>
  );
}

function OlcuHucre({ etiket, deger, birim }: { etiket: string; deger: number | null; birim: string }) {
  return (
    <div className="rounded-lg bg-slate-50 px-2 py-1 ring-1 ring-slate-200">
      <p className="text-[9px] uppercase tracking-wide text-slate-400">{etiket}</p>
      <p className="text-sm font-bold tabular-nums text-slate-800">{deger != null ? `${deger} ${birim}` : "—"}</p>
    </div>
  );
}

function OlcuForm({
  onKaydet,
  onVazgeç,
  kaydediliyor,
}: {
  onKaydet: (d: Record<string, unknown>) => void;
  onVazgeç: () => void;
  kaydediliyor?: boolean;
}) {
  const { t } = useT();
  const n = (v: string) => (v.trim() === "" ? null : Number(v.replace(",", ".")) || 0);
  const [f, setF] = useState({
    tarih: toISODate(),
    boy: "",
    bel: "",
    gogus: "",
    omuz: "",
    kol: "",
    paca: "",
    digerOlculer: "",
    kiyafetTuru: "",
    yapilacakIslem: "",
    provaTarihi: "",
    teslimTarihi: "",
    iscilikUcreti: "",
    malzemeMaliyeti: "",
  });
  const deg = (k: keyof typeof f, v: string) => setF((p) => ({ ...p, [k]: v }));

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onKaydet({
          tarih: f.tarih,
          boy: n(f.boy),
          bel: n(f.bel),
          gogus: n(f.gogus),
          omuz: n(f.omuz),
          kol: n(f.kol),
          paca: n(f.paca),
          digerOlculer: f.digerOlculer,
          kiyafetTuru: f.kiyafetTuru,
          yapilacakIslem: f.yapilacakIslem,
          provaTarihi: f.provaTarihi || null,
          teslimTarihi: f.teslimTarihi || null,
          iscilikUcreti: Number(f.iscilikUcreti.replace(",", ".")) || 0,
          malzemeMaliyeti: Number(f.malzemeMaliyeti.replace(",", ".")) || 0,
        });
      }}
      className="grid gap-3"
    >
      <div className="grid gap-2 sm:grid-cols-2">
        <Field label={t("sk_olcu_tarih")}><DateInput value={f.tarih} onChange={(e) => deg("tarih", e.target.value)} /></Field>
        <Field label={t("sk_olcu_kiyafet")}>
          <SelectInput value={f.kiyafetTuru} onChange={(e) => deg("kiyafetTuru", e.target.value)}>
            <option value="">—</option>
            {KIYAFET_TURLERI.map((k) => <option key={k} value={k}>{k}</option>)}
          </SelectInput>
        </Field>
      </div>
      <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
        <Field label={t("sk_olcu_boy")}><NumInput value={f.boy} onChange={(e) => deg("boy", e.target.value)} /></Field>
        <Field label={t("sk_olcu_bel")}><NumInput value={f.bel} onChange={(e) => deg("bel", e.target.value)} /></Field>
        <Field label={t("sk_olcu_gogus")}><NumInput value={f.gogus} onChange={(e) => deg("gogus", e.target.value)} /></Field>
        <Field label={t("sk_olcu_omuz")}><NumInput value={f.omuz} onChange={(e) => deg("omuz", e.target.value)} /></Field>
        <Field label={t("sk_olcu_kol")}><NumInput value={f.kol} onChange={(e) => deg("kol", e.target.value)} /></Field>
        <Field label={t("sk_olcu_paca")}><NumInput value={f.paca} onChange={(e) => deg("paca", e.target.value)} /></Field>
      </div>
      <Field label={t("sk_olcu_diger")}><TextInput value={f.digerOlculer} onChange={(e) => deg("digerOlculer", e.target.value)} maxLength={300} /></Field>
      <Field label={t("sk_olcu_islem")}><TextArea value={f.yapilacakIslem} onChange={(e) => deg("yapilacakIslem", e.target.value)} maxLength={300} /></Field>
      <div className="grid gap-2 sm:grid-cols-2">
        <Field label={t("sk_olcu_prova")}><DateInput value={f.provaTarihi} onChange={(e) => deg("provaTarihi", e.target.value)} /></Field>
        <Field label={t("sk_olcu_teslim")}><DateInput value={f.teslimTarihi} onChange={(e) => deg("teslimTarihi", e.target.value)} /></Field>
        <Field label={t("sk_olcu_iscilik")}><NumInput value={f.iscilikUcreti} onChange={(e) => deg("iscilikUcreti", e.target.value)} /></Field>
        <Field label={t("sk_olcu_malzeme")}><NumInput value={f.malzemeMaliyeti} onChange={(e) => deg("malzemeMaliyeti", e.target.value)} /></Field>
      </div>
      <div className="flex gap-2">
        <button type="submit" disabled={kaydediliyor} className="min-h-12 flex-1 rounded-2xl bg-slate-900 px-4 py-3 text-sm font-semibold text-white disabled:opacity-50 sm:min-h-11">
          {kaydediliyor ? "…" : t("sk_olcu_kaydet")}
        </button>
        <button type="button" onClick={onVazgeç} className="min-h-12 rounded-2xl px-4 py-3 text-sm font-semibold text-slate-600 hover:bg-slate-100 sm:min-h-11">
          {t("sk_sektor_iptal")}
        </button>
      </div>
    </form>
  );
}
