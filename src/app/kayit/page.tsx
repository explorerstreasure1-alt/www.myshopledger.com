"use client";

import { useState } from "react";
import Link from "next/link";
import { GizliSimgeSecici } from "@/components/gizli-simge";

const HATA_METINLERI: Record<string, string> = {
  all_fields_required: "Tüm alanları doldurun ve bir gizli simge seçin.",
  passwords_do_not_match: "Şifreler eşleşmiyor.",
  password_too_short: "Şifre en az 8 karakter olmalı.",
  password_too_long: "Şifre çok uzun.",
  invalid_secret_icon: "Geçersiz gizli simge seçimi. Galeriden bir sembol seçin.",
  invalid_email: "Geçersiz e-posta adresi.",
  rate_limited: "Çok fazla kayıt denemesi yaptınız. Lütfen biraz bekleyip tekrar deneyin.",
  auth_not_configured: "Kimlik doğrulama yapılandırılmamış (DATABASE_URL eksik). Sunucu yöneticisiyle iletişime geçin.",
  server_error: "Kayıt tamamlanamadı. Lütfen tekrar deneyin.",
};

/**
 * KAYIT SAYFASI (talimat §1-§4)
 * =============================
 * - E-posta doğrulama adımı YOKTUR: hesap anında oluşturulur, kullanıcı PIN'i
 *   kaydettikten sonra doğrudan giriş yapabilir.
 * - Gizli simge seçimi ZORUNLUDUR: yalnızca çizim/ikon galerisi (metin/emoji yok).
 *   Seçim yapılmadan kayıt tamamlanamaz; seçilen sembelin sabit icon_id'si gönderilir.
 * - Başarılı kayıt sonrası 6 haneli PIN YALNIZCA BİR KEZ gösterilir: büyük ve
 *   okunaklı, kopyalama butonlu, "kaydettim" onay kutucuklu bilgilendirme ekranı.
 * - Hesap varlığı sızmaz: e-posta zaten kayıtlıysa aynı akış, PIN'siz yanıtla
 *   genel bir bilgilendirme gösterilir.
 */
export default function KayitPage() {
  const [step, setStep] = useState<"form" | "pin" | "existing">("form");
  const [form, setForm] = useState({
    ad: "", soyad: "", telefon: "", email: "", password: "", passwordConfirm: "",
    gizliIconId: "",
  });
  const [busy, setBusy] = useState(false);
  const [hata, setHata] = useState<string | null>(null);
  const [recoveryPin, setRecoveryPin] = useState("");
  const [pinCopied, setPinCopied] = useState(false);
  const [pinAcknowledged, setPinAcknowledged] = useState(false);

  const setField = (k: string, v: string) =>
    setForm((p) => ({ ...p, [k]: v }));

  async function kayitOl() {
    const {
      ad, soyad, telefon, email, password, passwordConfirm, gizliIconId,
    } = form;

    if (!ad || !soyad || !telefon || !email || !password || !passwordConfirm) {
      setHata("Tüm alanları doldurun."); return;
    }
    if (!gizliIconId) { setHata("Galeriden bir gizli simge seçin."); return; }
    if (password !== passwordConfirm) { setHata("Şifreler eşleşmiyor."); return; }
    if (password.length < 8) { setHata("Şifre en az 8 karakter olmalı."); return; }

    setBusy(true);
    setHata(null);
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ad: ad.trim(), soyad: soyad.trim(), telefon: telefon.trim(), email: email.trim().toLowerCase(),
          password, passwordConfirm, gizliIconId,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setHata(HATA_METINLERI[json.error] || "Kayıt başarısız. Lütfen tekrar deneyin.");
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
      setHata(err instanceof Error ? err.message : "Sunucu hatası.");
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
    <div className="grid min-h-dvh place-items-center bg-gradient-to-b from-slate-50 to-slate-100 p-4 sm:p-6">
      {step === "form" && (
        <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-4 shadow-xl sm:p-6">
          <p className="text-center text-xs font-bold uppercase tracking-[0.2em] text-teal-700">Shop Ledger</p>
          <h1 className="mt-2 text-center text-2xl font-extrabold">Hesap Oluştur</h1>
          <p className="mt-1 text-center text-xs text-slate-500">Yeni hesabınız için bilgileri doldurun</p>
          {hata ? <p className="mt-2 text-xs text-rose-700 text-center">{hata}</p> : null}
          <form onSubmit={(e) => { e.preventDefault(); kayitOl(); }} className="mt-4 grid gap-2">
            <input
              autoComplete="given-name" required
              value={form.ad} onChange={(e) => setField("ad", e.target.value)}
              placeholder="İsim" className="min-h-11 w-full rounded-xl border border-slate-300 px-3 py-2 text-base outline-none focus:border-teal-600 sm:text-sm"
            />
            <input
              autoComplete="family-name" required
              value={form.soyad} onChange={(e) => setField("soyad", e.target.value)}
              placeholder="Soyisim" className="min-h-11 w-full rounded-xl border border-slate-300 px-3 py-2 text-base outline-none focus:border-teal-600 sm:text-sm"
            />
            <input
              autoComplete="tel" required
              value={form.telefon} onChange={(e) => setField("telefon", e.target.value)}
              placeholder="Telefon numarası" className="min-h-11 w-full rounded-xl border border-slate-300 px-3 py-2 text-base outline-none focus:border-teal-600 sm:text-sm"
            />
            <input
              autoComplete="email" required type="email"
              value={form.email} onChange={(e) => setField("email", e.target.value)}
              placeholder="E-posta adresi" className="min-h-11 w-full rounded-xl border border-slate-300 px-3 py-2 text-base outline-none focus:border-teal-600 sm:text-sm"
            />
            <input
              autoComplete="new-password" required type="password" minLength={8}
              value={form.password} onChange={(e) => setField("password", e.target.value)}
              placeholder="Şifre (en az 8 karakter)" className="min-h-11 w-full rounded-xl border border-slate-300 px-3 py-2 text-base outline-none focus:border-teal-600 sm:text-sm"
            />
            <input
              autoComplete="new-password" required type="password" minLength={8}
              value={form.passwordConfirm} onChange={(e) => setField("passwordConfirm", e.target.value)}
              placeholder="Şifre tekrar" className="min-h-11 w-full rounded-xl border border-slate-300 px-3 py-2 text-base outline-none focus:border-teal-600 sm:text-sm"
            />

            {/* GİZLİ SİMGE SEÇİMİ — yalnızca çizim/ikon galerisi (metin/emoji yok) */}
            <div className="mt-1">
              <p className="mb-1.5 text-xs font-semibold text-slate-600">
                Gizli simgenizi seçin <span className="text-rose-600">*</span>
              </p>
              <p className="mb-2 text-[11px] leading-relaxed text-slate-400">
                Bu sembol yalnızca sizde kalır: hesabınızı kurtarırken ve şifrenizi değiştirirken
                sorulacak olan gizli sembolünüzdür.
              </p>
              <GizliSimgeSecici
                value={form.gizliIconId}
                onChange={(id) => setField("gizliIconId", id)}
                disabled={busy}
              />
              {!form.gizliIconId ? (
                <p className="mt-1 text-[11px] text-amber-700">Devam etmek için bir sembol seçin.</p>
              ) : null}
            </div>

            <button
              type="submit" disabled={busy || !form.gizliIconId}
              className="mt-2 min-h-12 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
            >
              {busy ? "Oluşturuluyor…" : "Hesabı Oluştur"}
            </button>
          </form>
          <p className="mt-3 text-center text-[11px] text-slate-400">
            Zaten hesabınız var mı?{" "}
            <Link href="/giris" className="underline underline-offset-4 hover:text-teal-600">Giriş yapın</Link>
          </p>
        </div>
      )}

      {step === "pin" && (
        <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-4 shadow-xl sm:p-6 text-center">
          <p className="text-center text-xs font-bold uppercase tracking-[0.2em] text-teal-700">Shop Ledger</p>
          <h1 className="mt-2 text-2xl font-extrabold">Hesabınız Hazır — 6 Haneli PIN&apos;iniz</h1>
          <p className="mt-2 text-sm text-slate-600 leading-relaxed">
            Bu PIN, hesabınızı <span className="font-semibold">kurtarmak</span> ve{" "}
            <span className="font-semibold">şifrenizi değiştirmek</span> için kullanılır
            (gizli simgenizle birlikte sorulur). Lütfen güvenli bir yere kaydedin ve kimseyle paylaşmayın.
          </p>

          {/* PIN büyük ve okunaklı gösterilir — yalnızca bu ekranda, bir kez */}
          <div className="mt-6 flex items-center justify-center gap-2">
            <span className="rounded-xl border border-slate-200 bg-slate-100 px-4 py-2 font-mono text-3xl font-bold tracking-widest text-slate-900">
              {recoveryPin}
            </span>
            <button onClick={copyPin} className="min-h-11 rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-600 hover:bg-slate-50">
              {pinCopied ? "Kopyalandı ✓" : "Kopyala"}
            </button>
          </div>
          <p className="mt-2 text-[11px] text-amber-700">
            Bu PIN yalnızca şu an gösterilir. Daha önce hiç gösterilmemişti ve bir daha açık şekilde görüntülenemez.
          </p>

          <label className="mt-4 inline-flex cursor-pointer items-center gap-2 text-sm text-slate-600 select-none">
            <input
              type="checkbox"
              checked={pinAcknowledged}
              onChange={(e) => setPinAcknowledged(e.target.checked)}
              className="rounded border-slate-300 text-teal-600 focus:ring-teal-500"
            />
            PIN&apos;i güvenli bir yere kaydettiğimi onaylıyorum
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
            Anladım, giriş sayfasına geç
          </Link>
        </div>
      )}

      {step === "existing" && (
        <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-4 shadow-xl sm:p-6 text-center">
          <p className="text-center text-xs font-bold uppercase tracking-[0.2em] text-teal-700">Shop Ledger</p>
          <h1 className="mt-2 text-2xl font-extrabold">Yeni Hesap Oluşturulmadı</h1>
          <div className="mt-3 rounded-2xl bg-amber-50 p-4 text-left ring-1 ring-amber-200">
            <p className="text-sm font-semibold text-amber-900">Bu e-posta ile daha önce kayıt olunmuş olabilir.</p>
            <ul className="mt-2 list-disc space-y-1.5 pl-4 text-xs leading-relaxed text-amber-800">
              <li>
                <span className="font-semibold">Az önce girdiğiniz YENİ şifreyle giriş yapamazsınız</span> —
                giriş, mevcut hesabınızın kendi şifresiyle doğrulanır (yeni şifre o hesaba yazılmaz).
              </li>
              <li>
                Mevcut hesabınızın şifresini hatırlıyorsanız <span className="font-semibold">eski şifrenizle</span> giriş yapın.
              </li>
              <li>
                Şifrenizi bilmiyorsanız <span className="font-semibold">Şifremi Unuttum</span> akışını kullanın:
                e-posta + gizli simgeniz + kayıt sırasında aldığınız 6 haneli PIN.
              </li>
            </ul>
          </div>
          <div className="mt-5 grid gap-2">
            <Link href="/giris" className="min-h-12 w-full rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white">
              Giriş Sayfasına Geç
            </Link>
            <Link href="/sifre-unuttum" className="min-h-12 w-full rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">
              Şifremi Unuttum (e-posta + simge + PIN)
            </Link>
            <Link href="/kurtarma" className="min-h-12 w-full rounded-xl border border-slate-300 px-4 py-2.5 text-sm font-semibold text-slate-700 hover:bg-slate-50">
              Yönetici kurtarma kodum var
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
