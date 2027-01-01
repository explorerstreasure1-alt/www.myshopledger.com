"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { ShieldCheck, Eye, EyeOff, Lock } from "lucide-react";
import { useT } from "@/lib/i18n";
import { AnimatedLedgerBg } from "@/components/AnimatedLedgerBg";
import { GlobalBar } from "@/components/GlobalBar";
import { PwaInstallBanner } from "@/components/PwaInstallBanner";

/** Yönetici iletişim bilgileri (talimat §9) — kilit/kurtarma ekranlarında gösterilir. */
const YONETICI = {
  ad: "Taner Gülbaş",
  email: "tanergulbass5@gmail.com",
  telefon: "+90 552 267 81 92",
};

function YoneticiKart() {
  const { t } = useT();
  return (
    <div className="mt-4 rounded-2xl bg-slate-50 p-4 text-center ring-1 ring-slate-200">
      <p className="text-xs font-bold uppercase tracking-[0.15em] text-slate-500">{t("yonetici_baslik")}</p>
      <p className="mt-2 text-xs leading-relaxed text-slate-600">{t("yonetici_metin")}</p>
      <p className="mt-2 text-xs text-slate-700">
        <span className="font-semibold">{t("yonetici_label")}</span> {YONETICI.ad}
      </p>
      <div className="mt-2 flex flex-col items-center gap-1 text-xs">
        <a href={`mailto:${YONETICI.email}`} className="font-semibold text-teal-700 underline underline-offset-4 hover:text-teal-900">
          {YONETICI.email}
        </a>
        <a href={`tel:${YONETICI.telefon.replace(/\s/g, "")}`} className="font-semibold text-teal-700 underline underline-offset-4 hover:text-teal-900">
          {YONETICI.telefon}
        </a>
      </div>
    </div>
  );
}

export default function GirisPage() {
  return (
    <Suspense fallback={<div className="grid min-h-dvh place-items-center bg-gradient-to-b from-slate-50 to-slate-100" />}>
      <GirisIcerik />
    </Suspense>
  );
}

function GirisIcerik() {
  const searchParams = useSearchParams();
  const { t } = useT();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [sifreGoster, setSifreGoster] = useState(false);
  const [beniHatirla, setBeniHatirla] = useState(false);
  const [busy, setBusy] = useState(false);
  const [hata, setHata] = useState<string | null>(null);
  const [bilgi, setBilgi] = useState<string | null>(null);
  const [kilitli, setKilitli] = useState(false);
  // Hesap silme veda bandı: ?silindi=1 parametresi MOUNT SONRASI okunur —
  // statik prerender + hydration uyuşmazlığını (React #418) önler.
  const [silindiGoster, setSilindiGoster] = useState(false);
  useEffect(() => {
    setSilindiGoster(searchParams.get("silindi") === "1");
  }, [searchParams]);

  function nextPath(): string {
    try {
      const v = searchParams.get("next");
      return v && v.startsWith("/") ? v : "/app";
    } catch {
      return "/app";
    }
  }

  async function gonder(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setHata(null);
    setBilgi(null);
    setKilitli(false);
    try {
      const res = await fetch("/api/auth/login", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim(), password, rememberMe: beniHatirla }),
      });
      const json = await res.json();
      if (!res.ok) {
        switch (json.error) {
          case "account_locked":
            setKilitli(true);
            setHata(t("auth_err_locked"));
            break;
          case "rate_limited":
            setHata(t("auth_err_rate"));
            break;
          case "auth_not_configured":
            setHata(t("auth_err_not_configured"));
            break;
          case "invalid_credentials":
            setHata(
              typeof json.remaining === "number"
                ? t("auth_err_invalid_n").replace("{n}", String(json.remaining))
                : t("auth_err_invalid")
            );
            break;
          default:
            setHata(t("auth_err_general"));
        }
        return;
      }
      setBilgi(t("auth_success"));
      // TAM SAYFA YÜKLEMESİ: yeni oturum çereği ilk GET'te garantili taşınır ve
      // sunucu taze render alır. (router.replace/refresh bazen bayat RSC
      // önbelleğine takılıp "giriş yaptım ama oturum açılmadı" durumuna yol açar.)
      window.location.assign(nextPath());
    } catch (err) {
      setHata(err instanceof Error ? err.message : t("auth_err_general"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="relative min-h-dvh overflow-x-clip bg-gradient-to-b from-slate-50 to-slate-100 p-4 sm:p-6">
      {/* Hareketli defter/hesap numarası arka planı — ürün görsel kimliği */}
      <AnimatedLedgerBg />
      {/* Sol üst: çok dilli dil değiştirme alanı */}
      <div className="relative mx-auto w-full max-w-sm">
        <GlobalBar compact />
      </div>

      <div className="relative grid min-h-[calc(100dvh-7rem)] place-items-center py-4">
        <div className="w-full max-w-sm rounded-3xl border border-slate-200 bg-white p-4 shadow-xl sm:p-6">
          <p className="text-center text-xs font-bold uppercase tracking-[0.2em] text-teal-700">Shop Ledger</p>
          <h1 className="mt-2 text-center text-2xl font-extrabold">{t("auth_login_t")}</h1>
          <p className="mt-1 text-center text-xs text-slate-500">{t("auth_login_sub")}</p>

          {/* Hesap silme sonrası veda bandı (/giris?silindi=1) */}
          {silindiGoster ? (
            <p className="mt-3 rounded-xl bg-teal-50 px-3 py-2 text-center text-xs leading-relaxed text-teal-900 ring-1 ring-teal-200">
              {t("giris_silindi")}
            </p>
          ) : null}

          <form onSubmit={gonder} className="mt-4 grid gap-2">
            <input
              type="email"
              required
              autoComplete="email"
              inputMode="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={t("auth_email_ph")}
              className="min-h-11 w-full rounded-xl border border-slate-300 px-3 py-2 text-base outline-none focus:border-teal-600 sm:text-sm"
            />
            <div className="relative">
              <input
                type={sifreGoster ? "text" : "password"}
                required
                minLength={6}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={t("auth_pass_ph")}
                className="min-h-11 w-full rounded-xl border border-slate-300 px-3 py-2 pr-10 text-base outline-none focus:border-teal-600 sm:text-sm"
              />
              <button
                type="button"
                onClick={() => setSifreGoster((v) => !v)}
                aria-label={sifreGoster ? t("auth_pass_hide") : t("auth_pass_show")}
                className="absolute right-2 top-1/2 flex size-8 -translate-y-1/2 items-center justify-center rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                {sifreGoster ? <EyeOff size={16} /> : <Eye size={16} />}
              </button>
            </div>

            <label className="mt-1 inline-flex cursor-pointer items-center gap-2 text-xs text-slate-600 select-none">
              <input
                type="checkbox"
                checked={beniHatirla}
                onChange={(e) => setBeniHatirla(e.target.checked)}
                className="rounded border-slate-300 text-teal-600 focus:ring-teal-500"
              />
              {t("auth_remember")}
            </label>

            {hata ? (
              <div className={`rounded-xl px-3 py-2 text-xs ring-1 ${kilitli ? "bg-rose-50 text-rose-800 ring-rose-200" : "bg-rose-50 text-rose-700 ring-rose-200"}`}>
                <p className="flex items-start gap-1.5">
                  {kilitli ? <Lock size={14} className="mt-0.5 shrink-0" /> : null}
                  {hata}
                </p>
              </div>
            ) : null}
            {bilgi ? <p className="rounded-xl bg-teal-50 px-3 py-2 text-xs text-teal-900 ring-1 ring-teal-200">{bilgi}</p> : null}

            <button
              type="submit"
              disabled={busy}
              className="min-h-12 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
            >
              {busy ? "…" : t("auth_login_btn")}
            </button>
          </form>

          <div className="mt-3 flex items-center justify-between gap-2 text-[11px] text-slate-400">
            <Link href="/kayit" className="flex min-h-10 items-center hover:text-teal-600 underline underline-offset-4">
              {t("auth_no_account")}
            </Link>
            <Link href="/sifre-unuttum" className="flex min-h-10 items-center hover:text-teal-600 underline underline-offset-4">
              {t("auth_forgot")}
            </Link>
          </div>

          {kilitli ? <YoneticiKart /> : null}

          <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-2 text-[11px] text-slate-400">
            <Link href="/" className="flex min-h-10 items-center hover:text-slate-600">
              ← {t("auth_back_home")}
            </Link>
            <a href="/guven" className="flex min-h-10 items-center gap-1 font-semibold text-teal-700 hover:text-teal-900">
              <ShieldCheck size={12} />
              {t("guv_cta_nav")}
            </a>
          </div>
        </div>
      </div>
      <PwaInstallBanner />
    </div>
  );
}
