"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { GizliSimgeSecici } from "@/components/gizli-simge";

/** Yönetici iletişim bilgileri (talimat §9). */
const YONETICI = {
  ad: "Taner Gülbaş",
  email: "tanergulbass5@gmail.com",
  telefon: "+90 552 267 81 92",
};

const HATA_METINLERI: Record<string, string> = {
  verification_failed: "Doğrulama bilgileri eşleşmedi. E-posta, gizli simgeniz ve 6 haneli PIN'inizi kontrol edin.",
  rate_limited: "Çok fazla deneme yaptınız. Lütfen biraz bekleyip tekrar deneyin.",
  auth_not_configured: "Kimlik doğrulama yapılandırılmamış (DATABASE_URL eksik). Sunucu yöneticisiyle iletişime geçin.",
  server_error: "Sunucu hatası. Lütfen tekrar deneyin.",
};

/**
 * ŞİFRE KURTARMA (talimat §5)
 * ===========================
 * Doğrulama üçlüsü (hepsi sunucuda karşılaştırılır):
 *   1. Kayıtlı e-posta adresi
 *   2. Gizli simge seçimi (kayıtta seçilen sembol — galeriden)
 *   3. Kayıt sırasında verilen 6 haneli PIN
 * Tümü doğruysa kullanıcı DOĞRUDAN yeni şifre belirleme ekranına yönlendirilir
 * (e-posta bağlantısı beklenmez; tek kullanımlık sıfırlama token'ı alınır).
 * Yanlış e-posta/simge/PIN durumunda kurtarma yapılmaz — genel hata gösterilir.
 */
export default function SifreUnuttumPage() {
  const router = useRouter();
  const [form, setForm] = useState({ email: "", gizliIconId: "", recoveryPin: "" });
  const [busy, setBusy] = useState(false);
  const [hata, setHata] = useState<string | null>(null);
  const [denemeSayisi, setDenemeSayisi] = useState(0);

  const setField = (k: string, v: string) => setForm((p) => ({ ...p, [k]: v }));

  async function gonder(e: React.FormEvent) {
    e.preventDefault();
    const { email, gizliIconId, recoveryPin } = form;
    if (!email || !gizliIconId || !recoveryPin) {
      setHata("Tüm alanları doldurun ve gizli simgenizi seçin."); return;
    }
    if (!/^\d{6}$/.test(recoveryPin)) {
      setHata("PIN 6 haneli olmalı."); return;
    }

    setBusy(true);
    setHata(null);
    try {
      const res = await fetch("/api/auth/forgot-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: email.trim().toLowerCase(),
          gizliIconId,
          recoveryPin,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setDenemeSayisi((n) => n + 1);
        setHata(HATA_METINLERI[json.error] || "İşlem başarısız. Lütfen tekrar deneyin.");
        return;
      }
      // Doğrulama başarılı → kullanıcı yeni şifre belirleme ekranına gider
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

  // 3'ten fazla başarısız denemeden sonra yönetici iletişim kartı öne çıkar (talimat §9)
  const cokDeneme = denemeSayisi >= 3;

  return (
    <div className="grid min-h-dvh place-items-center bg-gradient-to-b from-slate-50 to-slate-100 p-4 sm:p-6">
      <div className="w-full max-w-md rounded-3xl border border-slate-200 bg-white p-4 shadow-xl sm:p-6">
        <p className="text-center text-xs font-bold uppercase tracking-[0.2em] text-teal-700">Shop Ledger</p>
        <h1 className="mt-2 text-center text-2xl font-extrabold">Şifremi Unuttum</h1>
        <p className="mt-1 text-center text-xs text-slate-500">
          E-posta adresiniz, kayıt sırasında seçtiğiniz gizli simgeniz ve 6 haneli PIN&apos;iniz ile doğrulayın
        </p>
        {hata ? <p className="mt-2 text-xs text-rose-700 text-center">{hata}</p> : null}
        <form onSubmit={gonder} className="mt-4 grid gap-2">
          <input
            autoComplete="email" required type="email"
            value={form.email} onChange={(e) => setField("email", e.target.value)}
            placeholder="E-posta adresi" className="min-h-11 w-full rounded-xl border border-slate-300 px-3 py-2 text-base outline-none focus:border-teal-600 sm:text-sm"
          />

          {/* GİZLİ SİMGE SEÇİMİ — kayıt sırasında seçilen sembol galeriden işaretlenir */}
          <div className="mt-1">
            <p className="mb-1.5 text-xs font-semibold text-slate-600">
              Gizli simgenizi seçin <span className="text-rose-600">*</span>
            </p>
            <GizliSimgeSecici
              value={form.gizliIconId}
              onChange={(id) => setField("gizliIconId", id)}
              disabled={busy}
            />
          </div>

          <input
            autoComplete="off" required type="text"
            value={form.recoveryPin} onChange={(e) => setField("recoveryPin", e.target.value.replace(/\D/g, "").slice(0, 6))}
            placeholder="6 haneli PIN'iniz" className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 px-3 py-2 text-center font-mono text-base tracking-widest outline-none focus:border-teal-600 sm:text-sm"
            maxLength={6} inputMode="numeric"
          />
          <button
            type="submit" disabled={busy || !form.gizliIconId}
            className="min-h-12 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
          >
            {busy ? "Doğrulanıyor…" : "Doğrula ve Şifre Belirle"}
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
              Tüm hesap kurtarma aşamalarını tamamlayamadınız (örn. eski &quot;Diğer&quot; simge seçimi veya PIN kaybı).
              Hesabınızın tekrar açılması için lütfen yöneticimizle iletişime geçin.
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
