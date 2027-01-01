"use client";

import { useCallback, useEffect, useMemo, useState, memo } from "react";
import type { Ayarlar, Kayit, KayitGirdi, Kategori } from "@/lib/types";
import { KATEGORILER } from "@/lib/types";
import { useT, catLabel } from "@/lib/i18n";
import { I, type IconName } from "./ui-icon";
import { formatMoneyLocale, formatMoneySignedLocale, formatDate, toISODate, parseSayi } from "@/lib/format";

type Props = {
  kayitlar: Kayit[];
  ayarlar: Ayarlar;
  year: number;
  month: number;
  focusDate?: string | null;
  onJumpDate?: (iso: string) => void;
  onAdd: (input: KayitGirdi) => Promise<void>;
  onUpdate: (id: string, patch: Partial<KayitGirdi>) => Promise<void>;
  onDelete: (id: string) => Promise<void>;
};

export function NotebookPanel({ kayitlar, year, month, focusDate, onJumpDate, onAdd, onUpdate, onDelete }: Props) {
  const { t, intl, currency, locale } = useT();
  const fm = (v: number, sym = true): string => formatMoneyLocale(v, intl, currency, sym);
  const fms = (v: number): string => formatMoneySignedLocale(v, intl, currency);
  const fd = useCallback((iso: string): string => formatDate(iso, intl), [intl]);
  const today = toISODate();
  const prefix = `${year}-${String(month).padStart(2, "0")}`;
  const rows = useMemo(
    () => kayitlar.filter((k) => k.tarih.startsWith(prefix)).sort((a, b) => a.tarih.localeCompare(b.tarih)),
    [kayitlar, prefix],
  );

  const [draft, setDraft] = useState<KayitGirdi>({
    tarih: today.startsWith(prefix) ? today : `${prefix}-01`,
    aciklama: "",
    kategori: "Service",
    gelir: 0,
    gider: 0,
    odemeTipi: "Nakit",
  });
  const [pending, setPending] = useState(false);
  const [editing, setEditing] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState<KayitGirdi | null>(null);
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [tariheGit, setTariheGit] = useState("");
  const [arama, setArama] = useState("");

  // Ay değişince yeni satır tarihini o aya çek (geçmişe yazım)
  useEffect(() => {
    setDraft((d) => {
      if (d.tarih.startsWith(prefix)) return d;
      return { ...d, tarih: `${prefix}-01` };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefix]);

  // Takvimden "Bu güne yaz" gelirse yeni satırı o tarihe kur
  useEffect(() => {
    if (focusDate) {
      setDraft((d) => ({ ...d, tarih: focusDate }));
    }
  }, [focusDate]);

  // Defter içi arama (açıklama / kategori / ödeme tipi)
  const süzülmüş = useMemo(() => {
    const q = arama.trim().toLocaleLowerCase(intl);
    if (!q) return rows;
    return rows.filter((k) =>
      `${k.aciklama} ${k.kategori} ${k.odemeTipi} ${fd(k.tarih)}`.toLocaleLowerCase(intl).includes(q),
    );
  }, [rows, arama, intl, fd]);

  const gunluk = useMemo(() => {
    const map = new Map<string, Kayit[]>();
    for (const r of süzülmüş) {
      const list = map.get(r.tarih) ?? [];
      list.push(r);
      map.set(r.tarih, list);
    }
    return [...map.entries()];
  }, [süzülmüş]);

  async function addRow() {
    if (!draft.aciklama.trim() || (!draft.gelir && !draft.gider)) return;
    setPending(true);
    try {
      await onAdd(draft);
      setDraft((d) => ({ ...d, aciklama: "", gelir: 0, gider: 0 }));
    } finally {
      setPending(false);
    }
  }

  return (
    <div className="notebook relative overflow-hidden rounded-[28px]">
      <div className="pointer-events-none absolute bottom-8 left-5 top-8 flex w-5 flex-col justify-between">
        {Array.from({ length: 14 }).map((_, i) => (
          <span key={i} className="spiral-delik" />
        ))}
      </div>

      <div className="relative pl-10 pr-3 pt-5 pb-4 sm:pl-12 sm:pr-4">
        <div className="mb-3 flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <p className="font-hand text-4xl leading-none text-[var(--ink)]">{t("ledger")}</p>
            <p className="mt-1 text-xs uppercase tracking-[0.18em] text-slate-500">{t("income")} · {t("expense")} · {t("cash")} · {t("card")}</p>
          </div>
          <div className="flex min-w-0 items-center gap-1.5">
            <input
              type="date"
              value={tariheGit}
              min="2015-01-01"
              max="2035-12-31"
              onChange={(e) => setTariheGit(e.target.value)}
              className="w-28 min-w-0 rounded-lg border border-slate-900/20 bg-white/60 px-2 py-1 text-xs"
              title={t("calendar")}
            />
            <button
              onClick={() => {
                if (!tariheGit) return;
                if (onJumpDate) {
                  onJumpDate(tariheGit);
                } else {
                  setDraft((d) => ({ ...d, tarih: tariheGit }));
                }
                setTariheGit("");
              }}
              className="rounded-lg bg-[var(--ink)] px-2 py-1 text-xs text-white"
              title={t("new_entry")}
            >
              {t("nb_go")}
            </button>
          </div>
        </div>

        <div className="mt-2 flex min-w-0 items-center gap-1.5">
          <span className="text-slate-500"><I name="search" size={16} /></span>
          <input
            value={arama}
            onChange={(e) => setArama(e.target.value)}
            placeholder={t("search")}
            className="ink-input min-w-0 flex-1 rounded-lg bg-white/50 px-2 py-1 text-sm"
          />
          {arama ? (
            <button
              onClick={() => setArama("")}
              className="grid shrink-0 place-items-center rounded-lg px-2 py-1 text-xs text-slate-500 hover:bg-white/40"
              title={t("close")}
            >
              <I name="close" size={14} />
            </button>
          ) : null}
        </div>
        {arama.trim() ? (
          <p className="mt-1 px-1 text-[11px] text-slate-500">
            {süzülmüş.length} {t("nb_found")}{rows.length !== süzülmüş.length ? ` (${rows.length} ${t("nb_ofRows")})` : ""}
          </p>
        ) : null}

        {/* NET sütunu kök düzeltme:
            · Kapsayıcı overflow-x-auto + min-w tabanı → sütunlar dar ekranda EZİLMEZ,
              yerine yatay kaydırma devreye girer.
            · NET hücresi = tutar metni (tabular-nums whitespace-nowrap text-right) +
              kalem/çöp ikonları (inline-flex items-center gap-1.5 shrink-0) AYNI hücrede
              yan yana; absolute / negatif margin / right-* YOK → ikon tutarın üstüne binmez. */}
        <div className="overflow-x-auto scroll-thin">
          <div className="xl:min-w-[680px]">
            <div className="hidden gap-1 px-1 text-[10px] font-semibold uppercase tracking-wider text-slate-500 xl:grid xl:grid-cols-[136px_minmax(120px,1fr)_108px_108px_108px_96px_232px]">
              <span>{t("date")}</span>
              <span>{t("description")}</span>
              <span>{t("category")}</span>
              <span className="text-right">{t("income")}</span>
              <span className="text-right">{t("expense")}</span>
              <span>{t("payment")}</span>
              <span className="text-right">{t("net")}</span>
            </div>

            <div className="mt-1 max-h-[58dvh] space-y-3 overflow-y-auto scroll-thin pr-1">
          {gunluk.map(([tarih, list]) => {
            const gelir = list.reduce((s, k) => s + k.gelir, 0);
            const gider = list.reduce((s, k) => s + k.gider, 0);
            return (
              <section key={tarih}>
                <div className="flex items-center justify-between gap-2 px-1">
                  <p className="shrink-0 font-hand text-xl text-blue-900">{fd(tarih)}</p>
                  {/* Günlük özet: uzun tutarlarda taşma/binme olmasın — sarar, sağa hizalı */}
                  <p className="min-w-0 break-words text-right text-[11px] tabular-nums text-slate-600">
                    +{fm(gelir, false)} / −{fm(gider, false)} · net {fm(gelir - gider)}
                  </p>
                </div>
                {list.map((k) =>
                  editing === k.id && editDraft ? (
                    <RowEditor
                      key={k.id}
                      value={editDraft}
                      onChange={setEditDraft}
                      onSave={async () => {
                        await onUpdate(k.id, editDraft);
                        setEditing(null);
                        setEditDraft(null);
                      }}
                      onCancel={() => {
                        setEditing(null);
                        setEditDraft(null);
                      }}
                    />
                  ) : (
                    <article
                      key={k.id}
                      className="notebook-row grid grid-cols-1 items-center gap-x-2 gap-y-1 border-b border-transparent px-1 py-2.5 sm:py-1 text-sm min-[480px]:grid-cols-2 xl:grid-cols-[136px_minmax(120px,1fr)_108px_108px_108px_96px_232px]"
                    >
                      <span className="flex flex-wrap items-center justify-between gap-x-2 font-book text-[13px] text-slate-600 min-[480px]:col-span-2 min-[480px]:block xl:col-span-1 xl:block">
                        <span className="shrink-0">{fd(k.tarih)}</span>
                        {/* Mobilde para satırı: uzun tutarlarda çakışma olmasın —
                            sarar (flex-wrap), sağa hizalanır, tarih asla ezilmez. */}
                        <span className="flex min-w-0 flex-wrap items-center justify-end gap-2 tabular-nums text-end min-[480px]:hidden">
                          {k.gelir ? <span className="font-semibold text-emerald-800">+{fm(k.gelir, false)}</span> : null}
                          {k.gider ? <span className="font-semibold text-rose-800">−{fm(k.gider, false)}</span> : null}
                        </span>
                      </span>
                      <span className="font-book break-words text-[15px] text-[var(--ink)] min-[480px]:col-span-2 xl:col-span-1 min-w-0">{k.aciklama}</span>
                      <span className="flex flex-wrap items-center gap-1.5">
                        <span className="w-fit max-w-full truncate rounded-full bg-white/50 px-2 py-0.5 text-[11px]">{catLabel(k.kategori, locale)}</span>
                        <span
                          className={`chip inline-flex max-w-full items-center gap-1 truncate whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] min-[480px]:hidden ${k.odemeTipi === "Nakit" ? "active-nakit" : k.odemeTipi === "Havale" ? "active-havale" : "active-kart"}`}
                          title={k.odemeTipi === "Nakit" ? t("pay_cash") : k.odemeTipi === "Havale" ? t("pay_transfer") : t("pay_card")}
                        >
                          <I
                            name={k.odemeTipi === "Nakit" ? "cash" : k.odemeTipi === "Havale" ? "transfer" : "card"}
                            size={14}
                            className={k.odemeTipi === "Nakit" ? "text-blue-700" : k.odemeTipi === "Havale" ? "text-green-700" : "text-slate-600"}
                          />
                        </span>
                      </span>
                      <span className="hidden min-w-0 overflow-hidden text-ellipsis whitespace-nowrap text-right tabular-nums text-emerald-800 min-[480px]:block" title={k.gelir ? fm(k.gelir, false) : undefined}>{k.gelir ? fm(k.gelir, false) : ""}</span>
                      <span className="hidden min-w-0 overflow-hidden text-ellipsis whitespace-nowrap text-right tabular-nums text-rose-800 min-[480px]:block" title={k.gider ? fm(k.gider, false) : undefined}>{k.gider ? fm(k.gider, false) : ""}</span>
                      <span className="hidden min-w-0 min-[480px]:block">
                        <span
                          className={`chip inline-flex max-w-full items-center gap-1 truncate whitespace-nowrap rounded-full px-2 py-0.5 text-[11px] ${k.odemeTipi === "Nakit" ? "active-nakit" : k.odemeTipi === "Havale" ? "active-havale" : "active-kart"}`}
                          title={k.odemeTipi === "Nakit" ? t("pay_cash") : k.odemeTipi === "Havale" ? t("pay_transfer") : t("pay_card")}
                        >
                          <I
                            name={k.odemeTipi === "Nakit" ? "cash" : k.odemeTipi === "Havale" ? "transfer" : "card"}
                            size={14}
                            className={k.odemeTipi === "Nakit" ? "text-blue-700" : k.odemeTipi === "Havale" ? "text-green-700" : "text-slate-600"}
                          />
                        </span>
                      </span>
                      {/* NET + İŞLEMLER — TEK hücre, iki BAĞIMSIZ alan (kök düzeltme):
                          sol: tutar metni (flex-1, tabular-nums, sağa hizalı, taşarsa ellipsis+title);
                          sağ: kalem + çöp ikonları (inline-flex items-center gap-1.5 shrink-0).
                          İkonlar asla tutarın üzerine binmez; absolute/negatif margin/right-* YOK.
                          İki ikon da 44px dokunma hedefi (dokunma + min-w-11). */}
                      <span className="flex min-w-0 items-center justify-end gap-1.5 min-[480px]:col-span-2 xl:col-span-1">
                        <span
                          className="hidden min-w-0 flex-1 overflow-hidden text-ellipsis whitespace-nowrap text-right tabular-nums text-[var(--ink-soft)] min-[480px]:block"
                          title={fms(k.kasaEtkisi)}
                        >
                          {fms(k.kasaEtkisi)}
                        </span>
                        <span className="inline-flex shrink-0 items-center gap-1.5">
                          <button
                            className="dokunma grid min-w-11 place-items-center rounded-lg text-xs hover:bg-white/40"
                            onClick={() => {
                              setEditing(k.id);
                              setEditDraft({
                                tarih: k.tarih,
                                aciklama: k.aciklama,
                                kategori: k.kategori,
                                gelir: k.gelir,
                                gider: k.gider,
                                odemeTipi: k.odemeTipi,
                              });
                            }}
                            title={t("edit")}
                            aria-label={`${t("edit")} — ${k.aciklama}`}
                          >
                            <I name="edit" size={16} />
                          </button>
                          <button
                            className="dokunma grid min-w-11 place-items-center rounded-lg text-xs hover:bg-white/40"
                            onClick={() => setConfirmId(k.id)}
                            title={t("delete")}
                            aria-label={`${t("delete")} — ${k.aciklama}`}
                          >
                            <I name="delete" size={16} />
                          </button>
                        </span>
                      </span>
                    </article>
                  ),
                )}
              </section>
            );
          })}
          {rows.length === 0 ? (
            <div className="font-hand py-10 text-center text-2xl text-slate-500">
              <I name="receipt" size={44} className="mx-auto mb-2 block opacity-60" />
              <p>{t("nb_empty")}</p>
            </div>
          ) : süzülmüş.length === 0 ? (
            <p className="font-hand py-10 text-center text-2xl text-slate-500">{t("nb_noSearch")}</p>
          ) : null}
            </div>

            {/* Yeni satır editörü de AYNI yatay kaydırma kapsayıcısında:
                başlık/satır/editör sütunları birlikte kayar, hizaları bozulmaz. */}
            <div className="mt-3 rounded-2xl bg-white/35 p-2 ring-1 ring-slate-900/10">
              <p className="px-1 pb-1 text-[10px] uppercase tracking-wider text-slate-500">
                {t("nb_newRow")} ({fd(today)})
              </p>
              <RowEditor
                value={draft}
                onChange={setDraft}
                onSave={addRow}
                saving={pending}
                saveLabel={pending ? "…" : t("add")}
              />
            </div>
          </div>
        </div>
      </div>

      {confirmId ? (
        <div className="absolute inset-0 z-10 grid place-items-center overflow-y-auto overscroll-contain bg-[#f5f5f4]/80 p-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))]">
          <div className="my-auto w-full max-w-sm rounded-2xl bg-white p-5 shadow-xl">
            <p className="font-hand text-2xl">{t("confirm_delete")}</p>
            <div className="mt-4 flex justify-end gap-2">
              <button onClick={() => setConfirmId(null)} className="min-h-11 rounded-lg px-3 py-1.5 text-sm sm:min-h-0">
                {t("cancel")}
              </button>
              <button
                onClick={async () => {
                  await onDelete(confirmId);
                  setConfirmId(null);
                }}
                className="min-h-11 rounded-lg bg-rose-700 px-3 py-1.5 text-sm text-white sm:min-h-0"
              >
                {t("yes_delete")}
              </button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

/**
 * Çok dilli tutar girişi.
 * type="number" yerine text + inputMode: Arap rakamları (٤٥٠) ve Fars rakamları (۴۵۰)
 * type="number" tarafından sessizce reddedilir, üstelik Number() onları NaN yapar.
 * Alan metni kendi alfabesiyle tutar, değer parseSayi ile çözülür.
 */
const MoneyInput = memo(function MoneyInput({
  value,
  onChange,
  placeholder,
  className,
}: {
  value: number;
  onChange: (n: number) => void;
  placeholder?: string;
  className?: string;
}) {
  const [text, setText] = useState(() => (value ? String(value) : ""));

  useEffect(() => {
    // Dışarıdan değer değiştiyse (kayıt eklendi, ay temizlendi) alanı tazele.
    // Yazarken ezmemek için `text` bilinçli olarak bağımlılık dışı.
    const yazilan = parseSayi(text) ?? 0;
    if (yazilan !== (value || 0)) setText(value ? String(value) : "");
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value]);

  return (
    <input
      type="text"
      inputMode="decimal"
      autoComplete="off"
      value={text}
      onChange={(e) => {
        setText(e.target.value);
        onChange(parseSayi(e.target.value) ?? 0);
      }}
      placeholder={placeholder}
      className={className}
      dir="ltr"
    />
  );
});

/**
 * Satır editörü — DEFTER'DE ve "geriye dönük ekle" modalında (GeriEkleFab) ORTAK kullanılır.
 * Tek editör şablonu: alanlar, çok dilli MoneyInput ve ödeme chip'leri her yerde aynı.
 */
export const RowEditor = memo(function RowEditor({
  value,
  onChange,
  onSave,
  onCancel,
  saving,
  saveLabel,
}: {
  value: KayitGirdi;
  onChange: (v: KayitGirdi) => void;
  onSave: () => void | Promise<void>;
  onCancel?: () => void;
  saving?: boolean;
  saveLabel?: string;
}) {
  const { t, intl, currency, locale } = useT();
  const saveText = saveLabel ?? t("nb_save");
  const fmsLocal = (v: number) => formatMoneySignedLocale(v, intl, currency);
  return (
    <div className="grid grid-cols-1 items-center gap-x-2 gap-y-1 min-[480px]:grid-cols-2 xl:grid-cols-[136px_minmax(120px,1fr)_108px_108px_108px_96px_minmax(232px,auto)]">
      <input
        type="date"
        value={value.tarih}
        min="2015-01-01"
        max="2035-12-31"
        onChange={(e) => onChange({ ...value, tarih: e.target.value })}
        className="ink-input col-span-1 min-w-0 rounded px-1 py-2 sm:py-1 text-sm tabular-nums min-[480px]:col-span-2 xl:col-span-1"
        title={t("date")}
      />
      <input
        value={value.aciklama}
        onChange={(e) => onChange({ ...value, aciklama: e.target.value })}
        placeholder={t("description")}
        className="ink-input min-w-0 rounded px-1 py-2 sm:py-1 font-book text-[15px] min-[480px]:col-span-2 xl:col-span-1"
        onKeyDown={(e) => {
          if (e.key === "Enter") void onSave();
        }}
      />
      <select
        value={value.kategori}
        onChange={(e) => onChange({ ...value, kategori: e.target.value as Kategori })}
        className="ink-input min-w-0 rounded px-1 py-2 sm:py-1 text-sm"
      >
        {KATEGORILER.map((k) => (
          <option key={k} value={k}>{catLabel(k, locale)}</option>
        ))}
      </select>
      <MoneyInput
        value={value.gelir || 0}
        onChange={(n) => onChange({ ...value, gelir: n, gider: n ? 0 : value.gider })}
        placeholder={t("nb_incomePh")}
        className="ink-input min-w-0 rounded px-1 py-2 text-end tabular-nums sm:py-1"
      />
      <MoneyInput
        value={value.gider || 0}
        onChange={(n) => onChange({ ...value, gider: n, gelir: n ? 0 : value.gelir })}
        placeholder={t("nb_expensePh")}
        className="ink-input min-w-0 rounded px-1 py-2 text-end tabular-nums sm:py-1"
      />
      <div className="flex min-w-0 flex-wrap gap-1">
        <PayChip
          active={value.odemeTipi === "Nakit"}
          icon="cash"
          title={t("pay_cash")}
          onClick={() => onChange({ ...value, odemeTipi: "Nakit" })}
        />
        <PayChip
          active={value.odemeTipi === "Kart"}
          icon="card"
          title={t("pay_card")}
          onClick={() => onChange({ ...value, odemeTipi: "Kart" })}
        />
        <PayChip
          active={value.odemeTipi === "Havale"}
          icon="transfer"
          title={t("pay_transfer")}
          onClick={() => onChange({ ...value, odemeTipi: "Havale" })}
        />
      </div>
      {/* NET önizleme + Kaydet/Vazgeç — tek hücrede yan yana (görsel satırla aynı şablon):
          tutar solda (ellipsis'li), düğmeler sağda shrink-0 — asla üst üste binmez.
          Düğmeler mobilde 44px dokunma hedefli. */}
      <span className="flex min-w-0 items-center justify-end gap-1.5 min-[480px]:col-span-2 xl:col-span-1">
        <span className="hidden min-w-0 flex-1 overflow-hidden text-ellipsis whitespace-nowrap text-right text-xs tabular-nums text-slate-500 xl:block">
          {fmsLocal((value.gelir || 0) - (value.gider || 0))}
        </span>
        <span className="inline-flex shrink-0 items-center gap-1.5">
          <button
            disabled={saving}
            onClick={() => void onSave()}
            className="min-h-11 shrink-0 rounded-lg bg-[var(--ink)] px-3 py-2 text-xs text-white sm:min-h-0 sm:px-2 sm:py-1 sm:text-[11px]"
          >
            {saveText}
          </button>
          {onCancel ? (
            <button onClick={onCancel} className="min-h-11 shrink-0 rounded-lg px-3 py-2 text-xs sm:min-h-0 sm:px-2 sm:py-1 sm:text-[11px]">
              {t("nb_cancel")}
            </button>
          ) : null}
        </span>
      </span>
    </div>
  );
});

const PayChip = memo(function PayChip({
  active,
  icon,
  title,
  onClick,
}: {
  active: boolean;
  icon: "cash" | "card" | "transfer";
  title: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      title={title}
      aria-label={title}
      onClick={onClick}
      className={`chip inline-flex min-h-11 max-w-full shrink-0 items-center justify-center gap-1 truncate whitespace-nowrap rounded-full px-3.5 text-xs sm:min-h-0 sm:px-1.5 sm:py-0.5 ${active ? (icon === "cash" ? "active-nakit" : icon === "transfer" ? "active-havale" : "active-kart") : ""}`}
    >
      <I
        name={icon}
        size={14}
        className={icon === "cash" ? "text-blue-700" : icon === "transfer" ? "text-green-700" : "text-slate-600"}
      />
    </button>
  );
});

export function TotalsStrip({
  kayitlar,
  ayarlar,
  year,
  month,
}: {
  kayitlar: Kayit[];
  ayarlar: Ayarlar;
  year: number;
  month: number;
}) {
  const prefix = `${year}-${String(month).padStart(2, "0")}`;
  const rows = kayitlar.filter((k) => k.tarih.startsWith(prefix));
  const gelir = rows.reduce((s, k) => s + k.gelir, 0);
  const gider = rows.reduce((s, k) => s + k.gider, 0);
  const nakit = rows.filter((k) => k.odemeTipi === "Nakit").reduce((s, k) => s + k.gelir - k.gider, 0);
  const kart = rows.filter((k) => k.odemeTipi === "Kart").reduce((s, k) => s + k.gelir - k.gider, 0);
  const havale = rows.filter((k) => k.odemeTipi === "Havale").reduce((s, k) => s + k.gelir - k.gider, 0);
  const kasa =
    ayarlar.acilisBakiyesi +
    kayitlar.filter((k) => k.odemeTipi === "Nakit").reduce((s, k) => s + k.kasaEtkisi, 0);
  const { t, intl, currency } = useT();
  const fm = (v: number) => formatMoneyLocale(v, intl, currency);

  /* Kart yerleşimi: mobil 2 sütun (dengeli, eşit genişlik) → tablet (md, 768-1023)
     3 sütun × 2 satır → masaüstü (lg, 1024-1279) 3 sütun → xl (1280+) 6'lı sıra.
     Tüm kartlar eşit yükseklikte (grid stretch + min-h), içeriğe göre genişler. */
  return (
    <div className="totals-strip-grid grid grid-cols-2 gap-2 md:grid-cols-3 lg:grid-cols-3 xl:grid-cols-6">
      <TotalCard icon="cash" label={t("total_cash")} value={fm(nakit)} />
      <TotalCard icon="card" label={t("total_card")} value={fm(kart)} />
      <TotalCard icon="transfer" label={t("total_transfer")} value={fm(havale)} />
      <TotalCard icon="bank" label={t("total_grand")} value={fm(gelir - gider)} />
      <TotalCard icon="trend" label={t("total_monthlyNet")} value={fm(gelir - gider)} hint={`${t("income")} ${fm(gelir)}`} />
      <TotalCard icon="shield" label={t("total_safe")} value={fm(kasa)} hint={`${t("rep_opening")} ${fm(ayarlar.acilisBakiyesi)}`} />
    </div>
  );
}

const TotalCard = memo(function TotalCard({ icon, label, value, hint }: { icon: IconName; label: string; value: string; hint?: string }) {
  /* Kart standardı: eşit genişlik/yükseklik (grid stretch), başlık truncate (kesilmez,
     ellipsis'lenir), tutar 14px mobil / 16px md+ (masaüstü değişmez) + tabular-nums
     (rakamlar hizalı), break-words ile asla taşmaz. İkonlar standart 13px.
     min-h-[84px] ile mobilde eşit yükseklik garanti; flex-col ile içerik dikey ortalanır. */
  return (
    <div className="rounded-2xl bg-[var(--paper)]/90 px-3 py-2.5 shadow-sm ring-1 ring-slate-950/10 min-w-0 overflow-hidden min-h-[84px] flex flex-col justify-between">
      <p className="flex items-center gap-1.5 text-[10px] uppercase tracking-wider text-slate-500">
        <I name={icon} size={13} className="shrink-0" />
        <span className="min-w-0 truncate">{label}</span>
      </p>
      <p className="text-sm font-semibold tabular-nums leading-snug text-[var(--ink)] break-words md:text-base">{value}</p>
      {hint ? <p className="text-[10px] text-slate-500 truncate">{hint}</p> : null}
    </div>
  );
});


