"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";

const HATA_METINLERI: Record<string, string> = {
  verification_failed: "Kurtarma kodu veya e-posta geçersiz. Kodu ve e-posta adresini kontrol edip tekrar deneyin.",
  rate_limited: "Çok fazla deneme yaptınız. Lütfen biraz bekleyip tekrar deneyin.",
  email_and_code_required: "E-posta adresinizi ve kurtarma kodunuzu girin.",
  auth_not_configured: "Kimlik doğrulama yapılandırılmamış (DATABASE_URL eksik). Sunucu yöneticisiyle iletişime geçin.",
  server_error: "Sunucu hatası. Lütfen tekrar deneyin.",
};

/**
 * Yönetici kurtarma kodu ile şifre belirleme — adım 1 (talimat §8.D).
 * Kullanıcı, yöneticinden aldığı tek kullanımlık kurtarma kodunu + e-postasını girer.
 * Doğrulama başarılıysa kısa ömürlü sıfırlama token'ı alınır ve
 * /sifre-sifirla?token=... ekranına yönlenir (yeni şifre kaydedilince kod tüketilir).
 */
export default function KurtarmaPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [hata, setHata] = useState<string | null>(null);

  async function gonder(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setHata(null);
    try {
      const res = await fetch("/api/auth/admin-recovery-verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim().toLowerCase(), code: code.trim() }),
      });
      const json = await res.json();
      if (!res.ok) {
        setHata(HATA_METINLERI[json.error] || "Doğrulama başarısız. Lütfen tekrar deneyin.");
        return;
      }
      if (json.resetToken) {
        router.replace(`/sifre-sifirla?token=${encodeURIComponent(json.resetToken)}`);
        return;
      }
      setHata("Beklenmeyen yanıt. Lütfen yöneticinizle iletişime geçin.");
    } catch (err) {
      setHata(err instanceof Error ? err.message : "Sunucu hatası.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid min-h-dvh place-items-center bg-gradient-to-b from-slate-50 to-slate-100 p-4 sm:p-6">
      <div className="w-full max-w-sm rounded-3xl border border-slate-200 bg-white p-4 shadow-xl sm:p-6">
        <p className="text-center text-xs font-bold uppercase tracking-[0.2em] text-teal-700">Shop Ledger</p>
        <h1 className="mt-2 text-center text-2xl font-extrabold">Hesap Kurtarma</h1>
        <p className="mt-1 text-center text-xs text-slate-500">
          Yöneticinizden aldığınız tek kullanımlık kurtarma kodu ile şifrenizi belirleyin
        </p>
        {hata ? <p className="mt-2 text-xs text-rose-700 text-center">{hata}</p> : null}
        <form onSubmit={gonder} className="mt-4 grid gap-2">
          <input
            autoComplete="email" required type="email"
            value={email} onChange={(e) => setEmail(e.target.value)}
            placeholder="E-posta adresi" className="min-h-11 w-full rounded-xl border border-slate-300 px-3 py-2 text-base outline-none focus:border-teal-600 sm:text-sm"
          />
          <input
            autoComplete="off" required
            value={code} onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="Kurtarma kodu (örn. K7M3-XR8P-Q2VN)"
            className="min-h-11 w-full rounded-xl border border-slate-300 px-3 py-2 text-center font-mono text-base tracking-widest outline-none focus:border-teal-600 sm:text-sm"
          />
          <button
            type="submit" disabled={busy}
            className="min-h-12 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
          >
            {busy ? "Doğrulanıyor…" : "Kodu Doğrula"}
          </button>
        </form>
        <p className="mt-3 text-center text-[11px] text-slate-400">
          Kodunuz yok mu?{" "}
          <Link href="/sifre-unuttum" className="underline underline-offset-4 hover:text-teal-600">Kurtarma PIN&apos;i ile deneyin</Link>
        </p>
        <p className="mt-1 text-center text-[11px] text-slate-400">
          <Link href="/giris" className="underline underline-offset-4 hover:text-teal-600">← Giriş sayfasına dön</Link>
        </p>
      </div>
    </div>
  );
}