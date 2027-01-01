"use client";

import { useState } from "react";
import Link from "next/link";
import { useT } from "@/lib/i18n";
import { AnimatedLedgerBg } from "@/components/AnimatedLedgerBg";
import { GlobalBar } from "@/components/GlobalBar";
import { PwaInstallBanner } from "@/components/PwaInstallBanner";
import { GizliSimgeSecici } from "@/components/gizli-simge";
import { ULKELER } from "@/lib/ulkeler";
import { normalizeTelefonE164 } from "@/lib/telefon";

/**
 * KAYIT SAYFASI (talimat §1-§4)
 * =============================
 * - E-posta doğrulama adımı YOKTUR: hesap anında oluşturulur, kullanıcı PIN'i
 *   kaydettikten sonra doğrudan giriş yapabilir.
 * - Gizli simge seçimi ZORUNLUDUR: yalnızca çizim/ikon galerisi (metin/emoji yok).
 * - Başarılı kayıt sonrası 6 haneli PIN YALNIZCA BİR KEZ gösterilir.
 * - Hesap varlığı sızmaz: e-posta zaten kayıtlıysa aynı akış, PIN'siz yanıtla
 *   genel bir bilgilendirme gösterilir.
 * - Görsel kimlik: hareketli defter arka planı + sol üst dil değiştirme alanı
 *   (giriş ekranıyla aynı), kart tasarımı korunur.
 */
export default function KayitPage() {
  const { t } = useT();
  const [step, setStep] = useState<"form" | "pin" | "existing">("form");
  const [form, setForm] = useState({
    ad: "", soyad: "", telefon: "", telefonUlke: "TR", email: "", password: "", passwordConfirm: "",
    gizliIconId: "",
  });
  const [busy, setBusy] = useState(false);
  const [hata, setHata] = useState<string | null>(null);
  const [recoveryPin, setRecoveryPin] = useState("");
  const [pinCopied, setPinCopied] = useState(false);
  const [pinAcknowledged, setPinAcknowledged] = useState(false);

  const HATA_METINLERI: Record<string, string> = {
    all_fields_required: t("auth_all_fields"),
    passwords_do_not_match: t("auth_pass_mismatch"),
    password_too_short: t("auth_pass_short"),
    password_too_long: t("auth_pass_long"),
    invalid_secret_icon: t("auth_bad_icon"),
    invalid_email: t("auth_bad_email"),
    invalid_phone: t("auth_bad_phone"),
    rate_limited: t("auth_err_rate"),
    auth_not_configured: t("auth_err_not_configured"),
    server_error: t("auth_server_error"),
  };

  const setField = (k: string, v: string) =>
    setForm((p) => ({ ...p, [k]: v }));

  async function kayitOl() {
    const {
      ad, soyad, telefon, email, password, passwordConfirm, gizliIconId,
    } = form;

    if (!ad || !soyad || !telefon || !email || !password || !passwordConfirm) {
      setHata(t("auth_all_fields")); return;
    }
    if (!gizliIconId) { setHata(t("auth_icon_required")); return; }
    if (password !== passwordConfirm) { setHata(t("auth_pass_mismatch")); return; }
    if (password.length < 8) { setHata(t("auth_pass_short")); return; }
    // İstemci ön kontrol (asıl doğrulama SUNUCUDA — E.164): "+..." ile başlıyorsa
    // uluslararası, değilse seçili ülkenin yerel biçimi çözülür.
    if (!normalizeTelefonE164(telefon, form.telefonUlke)) { setHata(t("auth_bad_phone")); return; }

    setBusy(true);
    setHata(null);
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ad: ad.trim(), soyad: soyad.trim(), telefon: telefon.trim(), telefonUlke: form.telefonUlke,
          email: email.trim().toLowerCase(),
          password, passwordConfirm, gizliIconId,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setHata(HATA_METINLERI[json.error] || t("auth_reg_failed"));
        return;
      }
      if (json.recoveryPin) {
        // Yeni kullanıcı: 6 haneli PIN yalnızca bir kez gösterilir
        setRecoveryPin(json.recoveryPin);
        setStep("pin");
      } else {
        // E-posta zaten kayıtlıysa aynı akış (hesap varlığı ifşa edilmez)
        setStep("existing");
      }
    } catch (err) {
      setHata(err instanceof Error ? err.message : t("auth_server_error"));
    } finally {
      setBusy(false);
    }
  }

  function copyPin() {
    navigator.clipboard.writeText(recoveryPin);
    setPinCopied(true);
    setTimeout(() => setPinCopied(false), 2000);
  }

  return (
    <div className="relative min-h-dvh overflow-x-clip bg-gradient-to-b from-slate-50 to-slate-100 p-4 sm:p-6">
      <AnimatedLedgerBg />
      <div className="relative mx-auto w-full max-w-md">
        <GlobalBar compact />
      </div>

      <div className="relative grid min-h-[calc(100dvh-7rem)] place-items-center py-4">
        {step === "form" && (
          <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-4 shadow-xl sm:p-6">
            <p className="text-center text-xs font-bold uppercase tracking-[0.2em] text-teal-700">Shop Ledger</p>
            <h1 className="mt-2 text-center text-2xl font-extrabold">{t("auth_reg_t")}</h1>
            <p className="mt-1 text-center text-xs text-slate-500">{t("auth_reg_sub")}</p>
            {hata ? <p className="mt-2 text-xs text-rose-700 text-center">{hata}</p> : null}
            <form onSubmit={(e) => { e.preventDefault(); kayitOl(); }} className="mt-4 grid gap-2">
              <input
                autoComplete="given-name" required
                value={form.ad} onChange={(e) => setField("ad", e.target.value)}
                placeholder={t("auth_name_ph")} className="min-h-11 w-full rounded-xl border border-slate-300 px-3 py-2 text-base outline-none focus:border-teal-600 sm:text-sm"
              />
              <input
                autoComplete="family-name" required
                value={form.soyad} onChange={(e) => setField("soyad", e.target.value)}
                placeholder={t("auth_surname_ph")} className="min-h-11 w-full rounded-xl border border-slate-300 px-3 py-2 text-base outline-none focus:border-teal-600 sm:text-sm"
              />
              {/* ULUSLARARASI TELEFON (PHASE 5): ülke/alankodu seçici + numara.
                  "+..." ile başlıyorsa ülke seçimi yok sayılır (uluslararası çözüm);
                  yerel format seçili ülkeye göre doğrulanır. Sunucu E.164'e çevirir. */}
              <div className="grid grid-cols-[minmax(104px,128px)_1fr] gap-2">
                <select
                  value={form.telefonUlke}
                  onChange={(e) => setField("telefonUlke", e.target.value)}
                  aria-label={t("auth_ulke")}
                  title={t("auth_ulke")}
                  className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-2 py-2 text-base outline-none focus:border-teal-600 sm:text-sm [&>option]:text-slate-900"
                >
                  {ULKELER.map((u) => (
                    <option key={u.kod} value={u.kod}>
                      {u.dial} {u.ad}
                    </option>
                  ))}
                </select>
                <input
                  autoComplete="tel" required
                  inputMode="tel" dir="ltr"
                  value={form.telefon} onChange={(e) => setField("telefon", e.target.value)}
                  placeholder={t("auth_phone_ph")} className="min-h-11 w-full min-w-0 rounded-xl border border-slate-300 px-3 py-2 text-base outline-none focus:border-teal-600 sm:text-sm"
                />
              </div>
              <input
                autoComplete="email" required type="email"
                value={form.email} onChange={(e) => setField("email", e.target.value)}
                placeholder={t("auth_email_ph")} className="min-h-11 w-full rounded-xl border border-slate-300 px-3 py-2 text-base outline-none focus:border-teal-600 sm:text-sm"
              />
              <input
                autoComplete="new-password" required type="password" minLength={8}
                value={form.password} onChange={(e) => setField("password", e.target.value)}
                placeholder={t("auth_pass8_ph")} className="min-h-11 w-full rounded-xl border border-slate-300 px-3 py-2 text-base outline-none focus:border-teal-600 sm:text-sm"
              />
              <input
                autoComplete="new-password" required type="password" minLength={8}
                value={form.passwordConfirm} onChange={(e) => setField("passwordConfirm", e.target.value)}
                placeholder={t("auth_pass8_again_ph")} className="min-h-11 w-full rounded-xl border border-slate-300 px-3 py-2 text-base outline-none focus:border-teal-600 sm:text-sm"
              />

              {/* GİZLİ SİMGE SEÇİMİ — yalnızca çizim/ikon galerisi (metin/emoji yok) */}
              <div className="mt-1">
                <p className="mb-1.5 text-xs font-semibold text-slate-600">
                  {t("auth_secret_icon")} <span className="text-rose-600">*</span>
                </p>
                <p className="mb-2 text-[11px] leading-relaxed text-slate-400">
                  {t("auth_secret_icon_help")}
                </p>
                <GizliSimgeSecici
                  value={form.gizliIconId}
                  onChange={(id) => setField("gizliIconId", id)}
                  disabled={busy}
                />
                {!form.gizliIconId ? (
                  <p className="mt-1 text-[11px] text-amber-700">{t("auth_icon_required")}</p>
                ) : null}
              </div>

              <button
                type="submit" disabled={busy || !form.gizliIconId}
                className="mt-2 min-h-12 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
              >
                {busy ? t("auth_reg_working") : t("auth_reg_btn")}
              </button>
            </form>
            <p className="mt-3 text-center text-[11px] text-slate-400">
              {t("auth_have_account")}{" "}
              <Link href="/giris" className="underline underline-offset-4 hover:text-teal-600">{t("auth_login_link")}</Link>
            </p>
          </div>
        )}

        {step === "pin" && (
          <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-4 shadow-xl sm:p-6 text-center">
            <p className="text-center text-xs font-bold uppercase tracking-[0.2em] text-teal-700">Shop Ledger</p>
            <h1 className="mt-2 text-2xl font-extrabold">{t("auth_pin_t")}</h1>
            <p className="mt-2 text-sm text-slate-600 leading-relaxed">
              {t("auth_pin_sub")}
            </p>

            {/* PIN büyük ve okunaklı gösterilir — yalnızca bu ekranda, bir kez */}
            <div className="mt-6 flex items-center justify-center gap-2">
              <span className="rounded-xl border border-slate-200 bg-slate-100 px-4 py-2 font-mono text-3xl font-bold tracking-widest text-slate-900">
                {recoveryPin}
              </span>
              <button onClick={copyPin} className="min-h-11 rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-600 hover:bg-slate-50">
                {pinCopied ? t("auth_pin_copied") : t("auth_pin_copy")}
              </button>
            </div>
            <p className="mt-2 text-[11px] text-amber-700">
              {t("auth_pin_warning")}
            </p>

            <label className="mt-4 inline-flex cursor-pointer items-center gap-2 text-sm text-slate-600 select-none">
              <input
                type="checkbox"
                checked={pinAcknowledged}
                onChange={(e) => setPinAcknowledged(e.target.checked)}
                className="rounded border-slate-300 text-teal-600 focus:ring-teal-500"
              />
              {t("auth_pin_confirm")}
            </label>

            <Link
              href="/giris"
              aria-disabled={!pinAcknowledged}
              onClick={(e) => { if (!pinAcknowledged) e.preventDefault(); }}
              className={`mt-5 block min-h-12 w-full rounded-xl px-4 py-2.5 text-sm font-semibold ${
                pinAcknowledged
                  ? "bg-slate-900 text-white hover:bg-slate-800"
                  : "cursor-not-allowed bg-slate-100 text-slate-400"
              }`}
            >
              {t("auth_pin_go")}
            </Link>
          </div>
        )}

        {step === "existing" && (
          <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-4 shadow-xl sm:p-6 text-center">
            <p className="text-center text-xs font-bold uppercase tracking-[0.2em] text-teal-700">Shop Ledger</p>
            <h1 className="mt-2 text-2xl font-extrabold">{t("auth_existing_t")}</h1>
            <div className="mt-3 rounded-2xl bg-amber-50 p-4 text-left ring-1 ring-amber-200">
              <p className="text-sm font-semibold text-amber-900">{t("auth_existing_sub")}</p>
              <ul className="mt-2 list-disc space-y-1.5 pl-4 text-xs leading-relaxed text-amber-800">
                <li>{t("auth_existing_l1")}</li>
                <li>{t("auth_existing_l2")}</li>
                <li>{t("auth_existing_l3")}</li>
              </ul>
            </div>
            <div className="mt-5 grid gap-2">
              <Link href="/giris" className="min-h-12 w-full rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white">
                {t("auth_existing_login")}
              </Link>
              <Link href="/sifre-unuttum" className="min-h-12 w-full rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">
                {t("auth_existing_forgot")}
              </Link>
              <Link href="/kurtarma" className="min-h-12 w-full rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">
                {t("auth_existing_recovery")}
              </Link>
            </div>
          </div>
        )}
      </div>
      <PwaInstallBanner />
    </div>
  );
}
