"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useT } from "@/lib/i18n";
import { GizliSimgeSecici } from "@/components/gizli-simge";
import { PwaInstallBanner } from "@/components/PwaInstallBanner";

/** Yönetici iletişim bilgileri (talimat §9). */
const YONETICI = {
  ad: "Taner Gülbaş",
  email: "tanergulbass5@gmail.com",
  telefon: "+90 552 267 81 92",
};

/**
 * ŞİFRE KURTARMA (talimat §5)
 * ===========================
 * Doğrulama dörtlüsü (hepsi sunucuda karşılaştırılır):
 *   1. Kayıtlı e-posta adresi
 *   2. Gizli simge seçimi (kayıtta seçilen sembol — galeriden)
 *   3. Telefon numarasının son 4 hanesi
 *   4. Kayıt sırasında verilen 6 haneli PIN
 * Tümü doğruysa kullanıcı DOĞRUDAN yeni şifre belirleme ekranına yönlendirilir
 * (e-posta bağlantısı beklenmez; tek kullanımlık sıfırlama token'ı alınır).
 * Yanlış e-posta/simge/telefon sonu/PIN durumunda kurtarma yapılmaz — genel hata gösterilir.
 */
export default function SifreUnuttumPage() {
  const router = useRouter();
  const { t } = useT();
  const [form, setForm] = useState({ email: "", gizliIconId: "", telefonSonDort: "", recoveryPin: "" });
  const [busy, setBusy] = useState(false);
  const [hata, setHata] = useState<string | null>(null);
  const [denemeSayisi, setDenemeSayisi] = useState(0);

  // Sunucu hata kodları → kullanıcı dili metinleri (PHASE 4: arayüz dilinde kalır)
  const HATA_METINLERI: Record<string, string> = {
    verification_failed: t("unuttum_err_verify"),
    rate_limited: t("auth_err_rate"),
    auth_not_configured: t("auth_err_not_configured"),
    server_error: t("unuttum_err_server"),
  };

  const setField = (k: string, v: string) => setForm((p) => ({ ...p, [k]: v }));

  async function gonder(e: React.FormEvent) {
    e.preventDefault();
    const { email, gizliIconId, telefonSonDort, recoveryPin } = form;
    if (!email || !gizliIconId || !telefonSonDort || !recoveryPin) {
      setHata(t("unuttum_all_fields")); return;
    }
    if (!/^\d{4}$/.test(telefonSonDort)) {
      setHata(t("unuttum_tel_4")); return;
    }
    if (!/^\d{6}$/.test(recoveryPin)) {
      setHata(t("unuttum_pin_6")); return;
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
          telefonSonDort,
          recoveryPin,
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setDenemeSayisi((n) => n + 1);
        setHata(HATA_METINLERI[json.error] || t("unuttum_fail"));
        return;
      }
      // Doğrulama başarılı → kullanıcı yeni şifre belirleme ekranına gider
      if (json.resetToken) {
        router.replace(`/sifre-sifirla?token=${encodeURIComponent(json.resetToken)}`);
        return;
      }
      setHata(t("unuttum_unexpected"));
    } catch (err) {
      setHata(err instanceof Error ? err.message : t("unuttum_err_server"));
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
        <h1 className="mt-2 text-center text-2xl font-extrabold">{t("unuttum_t")}</h1>
        <p className="mt-1 text-center text-xs text-slate-500">
          {t("unuttum_sub")}
        </p>
        {hata ? <p className="mt-2 text-xs text-rose-700 text-center">{hata}</p> : null}
        <form onSubmit={gonder} className="mt-4 grid gap-2">
          <input
            autoComplete="email" required type="email"
            value={form.email} onChange={(e) => setField("email", e.target.value)}
            placeholder={t("auth_email_ph")} className="min-h-11 w-full rounded-xl border border-slate-300 px-3 py-2 text-base outline-none focus:border-teal-600 sm:text-sm"
          />

          {/* GİZLİ SİMGE SEÇİMİ — kayıt sırasında seçilen sembol galeriden işaretlenir */}
          <div className="mt-1">
            <p className="mb-1.5 text-xs font-semibold text-slate-600">
              {t("auth_secret_icon")} <span className="text-rose-600">*</span>
            </p>
            <GizliSimgeSecici
              value={form.gizliIconId}
              onChange={(id) => setField("gizliIconId", id)}
              disabled={busy}
            />
          </div>

          {/* TELEFONUN SON 4 HANESİ — hesap ele geçirmeye karşı ek katman:
              e-posta + simge + PIN'e ek olarak kaydın yapıldığı numara sorulur. */}
          <input
            autoComplete="off" required type="text"
            value={form.telefonSonDort} onChange={(e) => setField("telefonSonDort", e.target.value.replace(/\D/g, "").slice(0, 4))}
            placeholder={t("unuttum_tel_ph")} className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 px-3 py-2 text-center font-mono text-base tracking-widest outline-none focus:border-teal-600 sm:text-sm"
            maxLength={4} inputMode="numeric"
          />

          <input
            autoComplete="off" required type="text"
            value={form.recoveryPin} onChange={(e) => setField("recoveryPin", e.target.value.replace(/\D/g, "").slice(0, 6))}
            placeholder={t("unuttum_pin_ph")} className="mt-1 min-h-11 w-full rounded-xl border border-slate-300 px-3 py-2 text-center font-mono text-base tracking-widest outline-none focus:border-teal-600 sm:text-sm"
            maxLength={6} inputMode="numeric"
          />
          <button
            type="submit" disabled={busy || !form.gizliIconId}
            className="min-h-12 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
          >
            {busy ? t("unuttum_working") : t("unuttum_btn")}
          </button>
        </form>

        <p className="mt-3 text-center text-[11px] text-slate-400">
          {t("unuttum_admin_q")}{" "}
          <Link href="/kurtarma" className="underline underline-offset-4 hover:text-teal-600">{t("unuttum_admin_link")}</Link>
        </p>

        {cokDeneme ? (
          <div className="mt-4 rounded-2xl bg-slate-50 p-4 text-center ring-1 ring-slate-200">
            <p className="text-xs font-bold uppercase tracking-[0.15em] text-slate-500">{t("unuttum_noaccess_t")}</p>
            <p className="mt-2 text-xs leading-relaxed text-slate-600">
              {t("unuttum_noaccess_b")}
            </p>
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
        ) : (
          <p className="mt-3 text-center text-[11px] text-slate-400">
            {t("unuttum_contact_pre")}{" "}
            <a href={`mailto:${YONETICI.email}`} className="underline underline-offset-4 hover:text-teal-600">{t("unuttum_contact_link")}</a>.
          </p>
        )}

        <p className="mt-3 text-center text-[11px] text-slate-400">
          {t("unuttum_back_pre")}{" "}
          <Link href="/giris" className="underline underline-offset-4 hover:text-teal-600">{t("unuttum_back_link")}</Link>
        </p>
      </div>
      <PwaInstallBanner />
    </div>
  );
}
