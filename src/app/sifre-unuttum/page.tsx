"use client";

import { useState } from "react";
import Link from "next/link";

const GIZLI_NESNE_SECENEKLERI = ["Saat", "Yüzük", "Anahtar", "Kalem", "Kitap", "Bileklik", "Diğer"];

/** Yönetici iletişim bilgileri (talimat §9). */
const YONETICI = {
  ad: "Taner Gülbaş",
  email: "tanergulbass5@gmail.com",
  telefon: "+90 552 267 81 92",
};

const HATA_METINLERI: Record<string, string> = {
  verification_failed: "Doğrulama bilgileri eşleşmedi. Lütfen girdiğiniz bilgiler kontrol edin.",
  rate_limited: "Çok fazla deneme yaptınız. Lütfen biraz bekleyip tekrar deneyin.",
  email_not_configured: "E-posta sunucusu yapılandırılmamış. Şu an sıfırlama e-postası gönderilemiyor; lütfen yöneticiyle iletişime geçin.",
  email_send_failed: "E-posta gönderilemedi. Lütfen biraz sonra tekrar deneyin veya yöneticiyle iletişime geçin.",
  auth_not_configured: "Kimlik doğrulama yapılandırılmamış (DATABASE_URL eksik). Sunucu yöneticisiyle iletişime geçin.",
  server_error: "Sunucu hatası. Lütfen tekrar deneyin.",
};

export default function SifreUnuttumPage() {
  const [step, setStep] = useState<"form" | "done">("form");
  const [form, setForm] = useState({
    email: "", anneAdi: "", telefonSonDort: "", gizliNesne: "Diğer", recoveryPin: "",
  });
  const [busy, setBusy] = useState(false);
  const [hata, setHata] = useState<string | null>(null);
  const [denemeSayisi, setDenemeSayisi] = useState(0);
  const [bilgi, setBilgi] = useState<string | null>(null);
  const [devResetUrl, setDevResetUrl] = useState<string | null>(null);

  const setField = (k: string, v: string) => setForm((p) => ({ ...p, [k]: v }));

  async function gonder() {
    const { email, anneAdi, telefonSonDort, gizliNesne, recoveryPin } = form;
    if (!email || !anneAdi || !telefonSonDort || !gizliNesne || !recoveryPin) {
      setHata("Tüm alanları doldurun."); return;
    }
    if (!/^\d{6}$/.test(recoveryPin)) {
      setHata("Kurtarma PIN'i 6 haneli olmalı."); return;
    }

    setBusy(true);
    setHata(null);
    setBilgi(null);
    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
          anneAdi: anneAdi.trim(),
          telefonSonDort,
          gizliNesne,
          recoveryPin,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setDenemeSayisi((n) => n + 1);
        setHata(HATA_METINLERI[json.error] || "İşlem başarısız. Lütfen tekrar deneyin.");
        return;
      }
      if (json.devMode) {
        setDevResetUrl(json.devResetUrl || null);
      }
      setBilgi(json.message || "İşlem başarılı.");
      setStep("done");
    } catch (err) {
      setHata(err instanceof Error ? err.message : "Sunucu hatası.");
    } finally {
      setBusy(false);
    }
  }

  // 3'ten fazla başarısız denemeden sonra yönetici iletişim kartı öne çıkar (talimat §9)
  const cokDeneme = denemeSayisi >= 3;

  if (step === "done") {
    return (
      <div className="grid min-h-dvh place-items-center bg-gradient-to-b from-slate-50 to-slate-100 p-4 sm:p-6">
        <div className="w-full max-w-sm rounded-3xl border border-slate-200 bg-white p-4 shadow-xl sm:p-6 text-center">
          <p className="text-center text-xs font-bold uppercase tracking-[0.2em] text-teal-700">Shop Ledger</p>
          <h1 className="mt-2 text-2xl font-extrabold">Başarılı</h1>
          <p className="mt-2 text-sm text-slate-600">{bilgi}</p>
          {devResetUrl ? (
            <div className="mt-4 rounded-2xl bg-amber-50 p-4 text-left ring-1 ring-amber-200">
              <p className="text-xs font-bold text-amber-800">Geliştirici modu — gerçek e-posta gönderilmedi</p>
              <a href={devResetUrl} className="mt-2 block break-all rounded-xl bg-white px-3 py-2 text-xs text-teal-700 underline ring-1 ring-amber-200">
                {devResetUrl}
              </a>
            </div>
          ) : null}
          <div className="mt-6">
            <Link href="/giris" className="min-h-12 w-full rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white">
              Giriş Sayfasına Geç
            </Link>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="grid min-h-dvh place-items-center bg-gradient-to-b from-slate-50 to-slate-100 p-4 sm:p-6">
      <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-4 shadow-xl sm:p-6">
        <p className="text-center text-xs font-bold uppercase tracking-[0.2em] text-teal-700">Shop Ledger</p>
        <h1 className="mt-2 text-center text-2xl font-extrabold">Şifre Kurtarma</h1>
        <p className="mt-1 text-center text-xs text-slate-500">
          Hesabınıza erişimi geri kazanın — tüm bilgiler sunucuda doğrulanır
        </p>
        {hata ? <p className="mt-2 text-xs text-rose-700 text-center">{hata}</p> : null}
        <form onSubmit={(e) => { e.preventDefault(); gonder(); }} className="mt-4 grid gap-2">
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
            autoComplete="off" required
            value={form.telefonSonDort} onChange={(e) => setField("telefonSonDort", e.target.value)}
            placeholder="Telefonun son 4 hanesi" className="min-h-11 w-full rounded-xl border border-slate-300 px-3 py-2 text-base outline-none focus:border-teal-600 sm:text-sm"
            maxLength={4} inputMode="numeric"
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
            autoComplete="off" required type="text"
            value={form.recoveryPin} onChange={(e) => setField("recoveryPin", e.target.value)}
            placeholder="6 haneli kurtarma PIN'iniz" className="min-h-11 w-full rounded-xl border border-slate-300 px-3 py-2 text-base outline-none focus:border-teal-600 sm:text-sm"
            maxLength={6} inputMode="numeric"
          />
          <button
            type="submit" disabled={busy}
            className="min-h-12 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
          >
            {busy ? "Doğrulanıyor…" : "Sıfırlama Bağlantısı Gönder"}
          </button>
        </form>

        <p className="mt-3 text-center text-[11px] text-slate-400">
          Yönetimden kod aldınız mı?{" "}
          <Link href="/kurtarma" className="underline underline-offset-4 hover:text-teal-600">Kurtarma kodu ile şifre belirleyin</Link>
        </p>

        {cokDeneme ? (
          <div className="mt-4 rounded-2xl bg-slate-50 p-4 text-center ring-1 ring-slate-200">
            <p className="text-xs font-bold uppercase tracking-[0.15em] text-slate-500">Hesabınıza erişemiyor musunuz?</p>
            <p className="mt-2 text-xs leading-relaxed text-slate-600">
              Tüm hesap kurtarma ve doğrulama aşamalarını tamamlayamadınız. Hesabınızın tekrar açılması için lütfen yöneticimizle iletişime geçin.
            </p>
            <p className="mt-2 text-xs text-slate-700">
              <span className="font-semibold">Yönetici:</span> {YONETICI.ad}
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
        ) : (
          <p className="mt-3 text-center text-[11px] text-slate-400">
            Kurtarma işlemleri başarısız olursa{" "}
            <a href={`mailto:${YONETICI.email}`} className="underline underline-offset-4 hover:text-teal-600">yöneticiyle iletişime geçebilirsiniz</a>.
          </p>
        )}

        <p className="mt-3 text-center text-[11px] text-slate-400">
          Giriş sayfasına dönmek için{" "}
          <Link href="/giris" className="underline underline-offset-4 hover:text-teal-600">buraya tıklayın</Link>
        </p>
      </div>
    </div>
  );
}