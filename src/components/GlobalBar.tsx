"use client";

import { useEffect, useState } from "react";
import { LOCALES, CURRENCIES, getLocale, setLocale, setTheme, getCurrency, setCurrency, useT, type LocaleCode } from "@/lib/i18n";
import { I } from "./ui-icon";

/** Dil + para birimi seçici. Tema tekdir: fildişi defter (değiştirilemez). */
export function GlobalBar({ compact = false, userEmail }: { compact?: boolean; userEmail?: string }) {
  const [locale, setLoc] = useState<LocaleCode>("en");
  const [currency, setCur] = useState<string>("USD");
  const [menu, setMenu] = useState(false);
  const { t } = useT();
  // Oturum e-postası: prop verilmezse /api/auth/me'den KENDİSİ çeker.
  // Böylece /app, /app/musteriler ve /app/etiket ekranlarında e-posta + Çıkış
  // her zaman görünür (yerel/masaüstü modunda auth yoksa çerez 401/503 döner → rozet gizli).
  const [selfEmail, setSelfEmail] = useState<string | undefined>(undefined);

  useEffect(() => {
    const l = getLocale();
    setLoc(l);
    setCur(getCurrency(l));
    setLocale(l);
    // Tek tema: kâğıt defter kilitlidir.
    setTheme("notebook");
    document.documentElement.dataset.theme = "notebook";
  }, []);

  useEffect(() => {
    if (userEmail || compact) return; // prop doluysa veya compact moddaysa gereksiz istek atma
    let iptal = false;
    fetch("/api/auth/me")
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (!iptal && j?.authenticated && typeof j?.user?.email === "string") setSelfEmail(j.user.email);
      })
      .catch(() => undefined);
    return () => { iptal = true; };
  }, [userEmail, compact]);

  const email = userEmail || selfEmail;

  return (
    <div className={compact
      ? "no-print flex flex-wrap items-center gap-2 px-1 py-1.5"
      : "no-print flex flex-wrap items-center gap-2 rounded-[16px] bg-black/25 px-3 py-1.5 text-amber-50 backdrop-blur-md"}>
      <label className="flex items-center gap-1 text-xs">
        <I name="globe" size={14} className={compact ? "text-teal-700" : undefined} />
        <select
          value={locale}
          onChange={(e) => {
            const v = e.target.value as LocaleCode;
            setLoc(v);
            setLocale(v);
          }}
          className={compact
            ? "rounded-full bg-white/80 px-2 py-1 text-xs font-semibold text-teal-800 outline-none ring-1 ring-slate-300 hover:ring-teal-500 [&>option]:text-slate-900"
            : "rounded-full bg-white/10 px-2 py-1 text-xs outline-none [&>option]:text-slate-900"}
          title="Language / Dil / Язык"
        >
          {LOCALES.map((l) => (
            <option key={l.code} value={l.code}>
              {l.label}
            </option>
          ))}
        </select>
      </label>
      {!compact ? (
      <label className="flex items-center gap-1 text-xs">
        <span>💱</span>
        <select
          value={currency}
          onChange={(e) => {
            setCur(e.target.value);
            setCurrency(e.target.value);
          }}
          className="rounded-full bg-white/10 px-2 py-1 text-xs outline-none [&>option]:text-slate-900"
          title="Currency / Para birimi"
        >
          {CURRENCIES.map((c) => (
            <option key={c.code} value={c.code}>
              {c.label}
            </option>
          ))}
        </select>
      </label>
      ) : null}
      {!compact ? (
      <span className="hidden text-[11px] text-amber-100/60 sm:inline">7 languages · RTL ready · Notebook</span>
      ) : null}
      {!compact && email ? (
        <span className="relative ml-auto">
          <button
            type="button"
            onClick={() => setMenu((v) => !v)}
            className="flex items-center gap-1.5 rounded-full bg-white/10 py-1 pl-1 pr-2 text-xs font-semibold outline-none hover:bg-white/20"
          >
            <span className="grid h-6 w-6 place-items-center rounded-full bg-slate-800 text-[11px] font-bold text-white">
              {email.slice(0, 1).toLocaleUpperCase()}
            </span>
            <span className="max-w-[140px] truncate">{email.split("@")[0]}</span>
            <I name="chevD" size={12} />
          </button>
          {menu ? (
            <span className="absolute right-0 top-full z-50 mt-1 block min-w-[200px] rounded-xl bg-white p-1 shadow-xl ring-1 ring-slate-900/10">
              <span className="block max-w-[240px] truncate px-3 py-1.5 text-xs font-semibold text-slate-700">{email}</span>
              <a href="/hesabim" className="block rounded-lg px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100" onClick={() => setMenu(false)}>
                {t("menu_hesabim")}
              </a>
              <a href="/hesabim#abonelik" className="block rounded-lg px-3 py-2 text-xs font-semibold text-slate-800 hover:bg-slate-100" onClick={() => setMenu(false)}>
                {t("menu_abonelik")}
              </a>
              <a href="/cikis" className="block rounded-lg px-3 py-2 text-xs font-bold text-rose-600 hover:bg-rose-50">
                {t("menu_cikis")}
              </a>
            </span>
          ) : null}
        </span>
      ) : null}
    </div>
  );
}
