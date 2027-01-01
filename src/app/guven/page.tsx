"use client";

import Link from "next/link";
import { GlobalBar } from "@/components/GlobalBar";
import { AnimatedLedgerBg } from "@/components/AnimatedLedgerBg";
import { I, type IconName } from "@/components/ui-icon";
import { useT } from "@/lib/i18n";
import { PwaInstallBanner } from "@/components/PwaInstallBanner";

/** Bu sayfadaki metinlerin tamamı 7 dilde de mevcut (bkz. i18n-dict.ts). */

const UYGULAMA: Array<{ icon: IconName; t: string; b: string }> = [
  { icon: "book", t: "guv_app1t", b: "guv_app1b" },
  { icon: "report", t: "guv_app2t", b: "guv_app2b" },
  { icon: "users", t: "guv_app3t", b: "guv_app3b" },
  { icon: "backup", t: "guv_app4t", b: "guv_app4b" },
];

const KORUMA: Array<{ icon: IconName; t: string; b: string }> = [
  { icon: "db", t: "guv_d1t", b: "guv_d1b" },
  { icon: "key", t: "guv_d2t", b: "guv_d2b" },
  { icon: "lock", t: "guv_d3t", b: "guv_d3b" },
  { icon: "shield", t: "guv_d4t", b: "guv_d4b" },
  { icon: "eyeOff", t: "guv_d5t", b: "guv_d5b" },
  { icon: "backup", t: "guv_d6t", b: "guv_d6b" },
  { icon: "ai", t: "guv_d7t", b: "guv_d7b" },
];

const TELEFON = "+90 552 267 81 92";
const MAIL_1 = "tanergulbass1@gmail.com";
const MAIL_2 = "aryaterzim@gmail.com";
const SON_GUNCELLEME = "19.10.2026";

export default function GuvenPage() {
  const { t } = useT();

  return (
    <div className="relative min-h-dvh bg-gradient-to-b from-slate-50 to-slate-100 text-slate-900">
      <div className="relative overflow-x-clip">
      <AnimatedLedgerBg />
      <div className="relative mx-auto max-w-4xl px-4 pt-8 pb-28 sm:px-5 sm:pb-8">
        <div className="flex items-center justify-between gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-full bg-white px-4 py-2 text-sm font-semibold text-slate-700 shadow-sm ring-1 ring-slate-200 hover:text-slate-900"
          >
            <I name="chevD" size={14} className="rotate-90 rtl:-rotate-90" />
            {t("guv_back")}
          </Link>
          <GlobalBar compact />
        </div>

        <header className="mt-10 text-center">
          <p className="flex items-center justify-center gap-2 text-xs font-bold uppercase tracking-[0.2em] text-teal-700">
            <I name="shield" size={15} />
            {t("guv_eyebrow")}
          </p>
          <h1 className="mt-3 text-3xl font-extrabold leading-tight md:text-5xl">{t("guv_h1")}</h1>
          <p className="mt-3 text-xs text-slate-400">
            {t("guv_updated")}: {SON_GUNCELLEME}
          </p>
        </header>

        {/* 1) Uygulama ne yapar */}
        <section className="mt-12">
          <h2 className="text-center text-2xl font-bold">{t("guv_app_t")}</h2>
          <p className="mx-auto mt-1 max-w-2xl text-center text-sm text-slate-500">{t("guv_app_sub")}</p>
          <div className="mt-6 grid gap-3 md:grid-cols-2">
            {UYGULAMA.map((u) => (
              <div key={u.t} className="rounded-3xl border border-slate-200 bg-white p-5">
                <p className="text-teal-700">
                  <I name={u.icon} size={26} />
                </p>
                <p className="mt-2 font-bold">{t(u.t)}</p>
                <p className="mt-1 text-sm leading-relaxed text-slate-600">{t(u.b)}</p>
              </div>
            ))}
          </div>
        </section>

        {/* 2) Veriler nasıl korunuyor */}
        <section className="mt-12">
          <div className="rounded-3xl border border-slate-200 bg-white p-6 md:p-8">
            <h2 className="text-center text-2xl font-bold">{t("guv_data_t")}</h2>
            <p className="mx-auto mt-1 max-w-2xl text-center text-sm text-slate-500">{t("guv_data_sub")}</p>
            <ul className="mt-6 grid gap-3 md:grid-cols-2">
              {KORUMA.map((d) => (
                <li key={d.t} className="flex gap-3 rounded-2xl bg-slate-50 p-4">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl bg-teal-50 text-teal-700 ring-1 ring-teal-200">
                    <I name={d.icon} size={18} />
                  </span>
                  <span className="min-w-0">
                    <span className="block font-bold">{t(d.t)}</span>
                    <span className="mt-1 block text-sm leading-relaxed text-slate-600">{t(d.b)}</span>
                  </span>
                </li>
              ))}
            </ul>
          </div>
        </section>

        {/* 3) Haklar */}
        <section className="mt-3 rounded-3xl border border-teal-200 bg-teal-50/60 p-6">
          <p className="flex items-center gap-2 font-bold text-teal-900">
            <I name="check" size={18} />
            {t("guv_right_t")}
          </p>
          <p className="mt-2 text-sm leading-relaxed text-teal-900/85">{t("guv_right_b")}</p>
        </section>

        {/* 4) İletişim */}
        <section className="mt-12 rounded-3xl border border-slate-200 bg-white p-6 md:p-8">
          <h2 className="text-center text-2xl font-bold">{t("guv_contact_t")}</h2>
          <p className="mx-auto mt-1 max-w-2xl text-center text-sm text-slate-500">{t("guv_contact_sub")}</p>

          <div className="mt-6 grid gap-3 sm:grid-cols-2">
            <a
              href={`https://wa.me/905522678192`}
              target="_blank"
              rel="noreferrer"
              className="flex items-center gap-3 rounded-2xl bg-slate-50 p-4 ring-1 ring-slate-200 transition hover:ring-teal-500"
            >
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-teal-600 text-white">
                <I name="phone" size={18} />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-bold">{t("guv_wa_t")}</span>
                <span className="block text-sm text-slate-600" dir="ltr">
                  {TELEFON}
                </span>
                <span className="mt-0.5 block text-xs font-semibold text-teal-700">{t("guv_wa_btn")} →</span>
              </span>
            </a>

            <a
              href={`mailto:${MAIL_1}`}
              className="flex items-center gap-3 rounded-2xl bg-slate-50 p-4 ring-1 ring-slate-200 transition hover:ring-teal-500"
            >
              <span className="grid h-10 w-10 shrink-0 place-items-center rounded-xl bg-slate-800 text-white">
                <I name="mail" size={18} />
              </span>
              <span className="min-w-0">
                <span className="block text-sm font-bold">{t("guv_mail_t")}</span>
                <span className="block truncate text-sm text-slate-600" dir="ltr">
                  {MAIL_1}
                </span>
                <span className="mt-0.5 block truncate text-sm text-slate-600" dir="ltr">
                  {MAIL_2}
                </span>
              </span>
            </a>
          </div>

          <div className="mt-6 flex flex-wrap justify-center gap-3">
            <a
              href="/giris"
              className="rounded-full bg-slate-900 px-6 py-3 text-sm font-semibold text-white hover:bg-slate-700"
            >
              {t("guv_cta_app")}
            </a>
            <a
              href={`mailto:${MAIL_1}?subject=${encodeURIComponent(t("guv_mail_btn"))}`}
              className="rounded-full border border-slate-300 bg-white px-6 py-3 text-sm font-semibold hover:border-slate-900"
            >
              {t("guv_mail_btn")}
            </a>
          </div>
        </section>

        <footer className="mt-12 border-t border-slate-200 py-6 text-center text-xs text-slate-500">
          Shop Ledger · {t("guide_motto")} ·{" "}
          <Link className="underline" href="/">
            {t("guv_back")}
          </Link>
        </footer>
      </div>
      </div>

      {/* Mobilde her an erişilebilir iletişim çubuğu (sadece küçük ekran) */}
      <div className="fixed inset-x-0 bottom-0 z-40 grid grid-cols-2 gap-2 border-t border-slate-200 bg-white/95 p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))] backdrop-blur-md sm:hidden">
        <a
          href={`https://wa.me/905522678192`}
          target="_blank"
          rel="noreferrer"
          className="flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-teal-600 px-3 text-sm font-bold text-white active:scale-[0.98]"
        >
          <I name="phone" size={17} />
          WhatsApp
        </a>
        <a
          href={`mailto:${MAIL_1}`}
          className="flex min-h-12 items-center justify-center gap-2 rounded-2xl bg-slate-900 px-3 text-sm font-bold text-white active:scale-[0.98]"
        >
          <I name="mail" size={17} />
          {t("guv_mail_t")}
        </a>
      </div>
      <PwaInstallBanner />
    </div>
  );
}