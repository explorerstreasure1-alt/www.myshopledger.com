"use client";

import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { useT } from "@/lib/i18n";
import { PwaInstallBanner } from "@/components/PwaInstallBanner";

export default function SifreSifirlaPage() {
  return (
    <Suspense fallback={<div className="grid min-h-dvh place-items-center bg-gradient-to-b from-slate-50 to-slate-100" />}>
      <>
        <SifreSifirlaIcerik />
        <PwaInstallBanner />
      </>
    </Suspense>
  );
}

function SifreSifirlaIcerik() {
  const searchParams = useSearchParams();
  const { t } = useT();
  // GÜVENLİK: token mount anında STATE'e alınır ve adres çubuğundan SİLİNİR
  // (history.replaceState). Böylece token tarayıcı geçmişine/omuz üstüne
  // sızmaz; sayfa yenilenirse "geçersiz" ekranı çıkar ve akış yeniden başlar
  // (30 dk ömürlü tek kullanımlık token zaten beklenenden çabuk tükenir).
  const [token, setToken] = useState<string>(() => searchParams.get("token") || "");
  const [step, setStep] = useState<"form" | "done">("form");
  const [form, setForm] = useState({ password: "", passwordConfirm: "" });
  const [busy, setBusy] = useState(false);
  const [hata, setHata] = useState<string | null>(null);

  useEffect(() => {
    if (searchParams.get("token") && window.history.replaceState) {
      window.history.replaceState(null, "", "/sifre-sifirla");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const setField = (k: string, v: string) => setForm((p) => ({ ...p, [k]: v }));

  async function gonder() {
    const { password, passwordConfirm } = form;
    if (!password || !passwordConfirm) {
      setHata(t("auth_all_fields")); return;
    }
    if (password !== passwordConfirm) { setHata(t("auth_pass_mismatch")); return; }
    if (password.length < 8) { setHata(t("auth_pass_short")); return; }

    setBusy(true);
    setHata(null);
    try {
      const res = await fetch("/api/auth/reset-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ token, password, passwordConfirm }),
      });
      const json = await res.json();
      if (!res.ok) {
        setHata(json.error || t("sifirla_fail")); return;
      }
      setStep("done");
    } catch (err) {
      setHata(err instanceof Error ? err.message : t("sifirla_err_server"));
    } finally {
      setBusy(false);
    }
  }

  if (!token) {
    return (
      <div className="grid min-h-dvh place-items-center bg-gradient-to-b from-slate-50 to-slate-100 p-4 sm:p-6">
        <div className="w-full max-w-sm rounded-3xl border border-slate-200 bg-white p-4 shadow-xl sm:p-6 text-center">
          <p className="text-center text-xs font-bold uppercase tracking-[0.2em] text-teal-700">Shop Ledger</p>
          <h1 className="mt-2 text-2xl font-extrabold">{t("sifirla_invalid_t")}</h1>
          <p className="mt-2 text-sm text-slate-600">{t("sifirla_invalid_b")}</p>
          <div className="mt-6">
            <Link href="/sifre-unuttum" className="min-h-12 w-full rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white">
              {t("sifirla_invalid_btn")}
            </Link>
          </div>
        </div>
      </div>
    );
  }

  if (step === "done") {
    return (
      <div className="grid min-h-dvh place-items-center bg-gradient-to-b from-slate-50 to-slate-100 p-4 sm:p-6">
        <div className="w-full max-w-sm rounded-3xl border border-slate-200 bg-white p-4 shadow-xl sm:p-6 text-center">
          <p className="text-center text-xs font-bold uppercase tracking-[0.2em] text-teal-700">Shop Ledger</p>
          <h1 className="mt-2 text-2xl font-extrabold">{t("sifirla_done_t")}</h1>
          <p className="mt-2 text-sm text-slate-600">{t("sifirla_done_b")}</p>
          <div className="mt-6">
            <Link href="/giris" className="min-h-12 w-full rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white">
              {t("auth_login_btn")}
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="grid min-h-dvh place-items-center bg-gradient-to-b from-slate-50 to-slate-100 p-4 sm:p-6">
      <div className="w-full max-w-sm rounded-3xl border border-slate-200 bg-white p-4 shadow-xl sm:p-6">
        <p className="text-center text-xs font-bold uppercase tracking-[0.2em] text-teal-700">Shop Ledger</p>
        <h1 className="mt-2 text-2xl font-extrabold">{t("sifirla_t")}</h1>
        <p className="mt-1 text-center text-xs text-slate-500">{t("sifirla_sub")}</p>
        {hata ? <p className="mt-2 text-xs text-rose-700 text-center">{hata}</p> : null}
        <form onSubmit={(e) => { e.preventDefault(); gonder(); }} className="mt-4 grid gap-2">
          <input
            autoComplete="new-password" required type="password"
            value={form.password} onChange={(e) => setField("password", e.target.value)}
            placeholder={t("sifirla_ph")} className="min-h-11 w-full rounded-xl border border-slate-300 px-3 py-2 text-base outline-none focus:border-teal-600 sm:text-sm"
          />
          <input
            autoComplete="new-password" required type="password"
            value={form.passwordConfirm} onChange={(e) => setField("passwordConfirm", e.target.value)}
            placeholder={t("sifirla_ph2")} className="min-h-11 w-full rounded-xl border border-slate-300 px-3 py-2 text-base outline-none focus:border-teal-600 sm:text-sm"
          />
          <button
            type="submit" disabled={busy}
            className="min-h-12 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
          >
            {busy ? t("sifirla_working") : t("sifirla_btn")}
          </button>
        </form>
      </div>
    </div>
  );
}
