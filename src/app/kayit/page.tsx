"use client";

import { useState } from "react";
import Link from "next/link";

const GIZLI_NESNE_SECENEKLERI = ["Saat", "Yüzük", "Anahtar", "Kalem", "Kitap", "Bileklik", "Diğer"];

const HATA_METINLERI: Record<string, string> = {
  all_fields_required: "Tüm alanları doldurun.",
  passwords_do_not_match: "Şifreler eşleşmiyor.",
  password_too_short: "Şifre en az 8 karakter olmalı.",
  password_too_long: "Şifre çok uzun.",
  invalid_secret_object: "Geçersiz gizli nesne seçimi.",
  mother_name_too_short: "Anne adı en az 2 harf olmalı.",
  invalid_phone_last_four: "Telefonun son 4 hanesi rakam olmalı.",
  invalid_email: "Geçersiz e-posta adresi.",
  rate_limited: "Çok fazla kayıt denemesi yaptınız. Lütfen biraz bekleyip tekrar deneyin.",
  auth_not_configured: "Kimlik doğrulama yapılandırılmamış (DATABASE_URL eksik). Sunucu yöneticisiyle iletişime geçin.",
  server_error: "Sunucu hatası. Lütfen tekrar deneyin.",
};

export default function KayitPage() {
  const [step, setStep] = useState<"form" | "pin" | "pending" | "done">("form");
  const [form, setForm] = useState({
    ad: "", soyad: "", telefon: "", email: "", password: "", passwordConfirm: "",
    gizliNesne: "Diğer", anneAdi: "", telefonSonDort: "",
  });
  const [busy, setBusy] = useState(false);
  const [hata, setHata] = useState<string | null>(null);
  const [recoveryPin, setRecoveryPin] = useState("");
  const [pinCopied, setPinCopied] = useState(false);
  const [pinAcknowledged, setPinAcknowledged] = useState(false);
  const [devVerificationUrl, setDevVerificationUrl] = useState<string | null>(null);
  const [emailFailed, setEmailFailed] = useState(false);

  const setField = (k: string, v: string) =>
    setForm((p) => ({ ...p, [k]: v }));

  async function kayitOl() {
    const {
      ad, soyad, telefon, email, password, passwordConfirm,
      gizliNesne, anneAdi, telefonSonDort,
    } = form;

    if (!ad || !soyad || !telefon || !email || !password || !passwordConfirm || !gizliNesne || !anneAdi || !telefonSonDort) {
      setHata("Tüm alanları doldurun."); return;
    }
    if (password !== passwordConfirm) { setHata("Şifreler eşleşmiyor."); return; }
    if (password.length < 8) { setHata("Şifre en az 8 karakter olmalı."); return; }
    if (!GIZLI_NESNE_SECENEKLERI.includes(gizliNesne)) { setHata("Geçersiz gizli nesne."); return; }
    if (anneAdi.trim().length < 2) { setHata("Anne adı en az 2 harf olmalı."); return; }
    if (!/^\d{4}$/.test(telefonSonDort)) { setHata("Telefonun son 4 hanesi rakam olmalı."); return; }

    setBusy(true);
    setHata(null);
    try {
      const res = await fetch("/api/auth/register", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          ad: ad.trim(), soyad: soyad.trim(), telefon: telefon.trim(), email: email.trim().toLowerCase(),
          password, passwordConfirm, gizliNesne, anneAdi: anneAdi.trim(), telefonSonDort,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setHata(HATA_METINLERI[json.error] || "Kayıt başarısız. Lütfen tekrar deneyin.");
        return;
      }
      // Geliştirici modu: SMTP yoksa doğrulama bağlantısı burada gösterilir
      setDevVerificationUrl(json.devVerificationUrl || null);
      setEmailFailed(json.emailMode === "failed");
      if (json.recoveryPin) {
        // Yeni kullanıcı: 6 haneli kurtarma PIN'i yalnızca bir kez gösterilir
        setRecoveryPin(json.recoveryPin);
        setStep("pin");
      } else {
        // E-posta zaten kayıtlıysa aynı akış (varlık ifşa edilmez)
        setStep("pending");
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
              autoComplete="off" required
              value={form.anneAdi} onChange={(e) => setField("anneAdi", e.target.value)}
              placeholder="Anne adının son 2 harfi" className="min-h-11 w-full rounded-xl border border-slate-300 px-3 py-2 text-base outline-none focus:border-teal-600 sm:text-sm"
              maxLength={2}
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
            <select
              required
              value={form.gizliNesne} onChange={(e) => setField("gizliNesne", e.target.value)}
              className="min-h-11 w-full rounded-xl border border-slate-300 px-3 py-2 text-base outline-none focus:border-teal-600 sm:text-sm bg-white"
            >
              {GIZLI_NESNE_SECENEKLERI.map((o) => (
                <option key={o} value={o}>{o}</option>
              ))}
            </select>
            <input
              autoComplete="off" required
              value={form.telefonSonDort} onChange={(e) => setField("telefonSonDort", e.target.value)}
              placeholder="Telefonun son 4 hanesi" className="min-h-11 w-full rounded-xl border border-slate-300 px-3 py-2 text-base outline-none focus:border-teal-600 sm:text-sm"
              maxLength={4} inputMode="numeric"
            />
            <button
              type="submit" disabled={busy}
              className="min-h-12 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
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
          <h1 className="mt-2 text-2xl font-extrabold">Hesap Kurtarma Kodunuz</h1>
          <p className="mt-2 text-sm text-slate-600">
            Bu kod hesabınıza tekrar erişebilmeniz için oluşturulmuştur. Lütfen kodunuzu güvenli bir yerde saklayın. Kodunuzu kimseyle paylaşmayın.
          </p>
          <div className="mt-6 flex items-center justify-center gap-2">
            <span className="text-3xl font-mono font-bold text-slate-900 tracking-widest bg-slate-100 px-4 py-2 rounded-xl border border-slate-200">{recoveryPin}</span>
            <button onClick={copyPin} className="min-h-11 rounded-xl border border-slate-300 px-3 py-2 text-sm text-slate-600 hover:bg-slate-50">
              {pinCopied ? "Kopyalandı ✓" : "Kopyala"}
            </button>
          </div>
          <p className="mt-2 text-[11px] text-amber-700">Bu kod yalnızca şu an gösterilir. Başka bir sayfa açamazsınız.</p>
          <label className="mt-4 inline-flex items-center gap-2 cursor-pointer text-sm text-slate-600 select-none">
            <input
              type="checkbox"
              checked={pinAcknowledged}
              onChange={(e) => setPinAcknowledged(e.target.checked)}
              className="rounded border-slate-300 text-teal-600 focus:ring-teal-500"
            />
            Kodu güvenli bir yerde sakladım
          </label>
          <button
            disabled={!pinAcknowledged}
            onClick={() => setStep("pending")}
            className={`mt-5 min-h-12 w-full rounded-xl px-4 py-2.5 text-sm font-semibold disabled:opacity-50 disabled:cursor-not-allowed ${
              pinAcknowledged ? "bg-slate-900 text-white" : "bg-slate-100 text-slate-400"
            }`}
          >
            Anladım, devam et
          </button>
        </div>
      )}

      {step === "pending" && (
        <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-4 shadow-xl sm:p-6 text-center">
          <p className="text-center text-xs font-bold uppercase tracking-[0.2em] text-teal-700">Shop Ledger</p>
          <h1 className="mt-2 text-2xl font-extrabold">E-postanızı Doğrulayın</h1>
          <p className="mt-2 text-sm text-slate-600">
            Hesabınızı etkinleştirmek için gönderdiğimiz doğrulama bağlantısına tıklayın. Doğrulama tamamlanmadan giriş yapamazsınız.
          </p>
          {emailFailed ? (
            <p className="mt-3 rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-700 ring-1 ring-rose-200">
              Doğrulama e-postası gönderilemedi. Sunucu yöneticisiyle iletişime geçin.
            </p>
          ) : null}

          {devVerificationUrl ? (
            <div className="mt-4 rounded-2xl bg-amber-50 p-4 text-left ring-1 ring-amber-200">
              <p className="text-xs font-bold text-amber-800">Geliştirici modu — gerçek e-posta gönderilmedi</p>
              <p className="mt-1 text-[11px] text-amber-700">SMTP yapılandırılmadığı için doğrulama bağlantısı burada gösteriliyor:</p>
              <a href={devVerificationUrl} className="mt-2 block break-all rounded-xl bg-white px-3 py-2 text-xs text-teal-700 underline ring-1 ring-amber-200">
                {devVerificationUrl}
              </a>
            </div>
          ) : null}

          <div className="mt-6 grid gap-2">
            <Link href="/giris" className="min-h-12 w-full rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white">
              Giriş Sayfasına Geç
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}