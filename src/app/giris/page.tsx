"use client";

import { Suspense, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import Link from "next/link";
import { ShieldCheck, Eye, EyeOff, Lock } from "lucide-react";
import { useT } from "@/lib/i18n";

/** Yönetici iletişim bilgileri (talimat §9) — kilit/kurtarma ekranlarında gösterilir. */
const YONETICI = {
  ad: "Taner Gülbaş",
  email: "tanergulbass5@gmail.com",
  telefon: "+90 552 267 81 92",
};

function YoneticiKart() {
  return (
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
  const router = useRouter();
  const searchParams = useSearchParams();
  const { t } = useT();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [sifreGoster, setSifreGoster] = useState(false);
  const [beniHatirla, setBeniHatirla] = useState(false);
  const [busy, setBusy] = useState(false);
  const [resendBusy, setResendBusy] = useState(false);
  const [hata, setHata] = useState<string | null>(null);
  const [bilgi, setBilgi] = useState<string | null>(null);
  const [kilitli, setKilitli] = useState(false);
  const [dogrulamaIstiyor, setDogrulamaIstiyor] = useState(false);

  const verifiedParam = searchParams.get("verified");
  const errorParam = searchParams.get("error");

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
    setDogrulamaIstiyor(false);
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
            setHata(
              "Hesabınız güvenlik nedeniyle geçici olarak kilitlenmiştir. Hesabınızı kurtarmak için doğrulama işlemlerini tamamlayın. Sorunu çözemiyorsanız yönetici ile iletişime geçin."
            );
            break;
          case "email_not_verified":
            setDogrulamaIstiyor(true);
            setHata("E-posta adresiniz henüz doğrulanmamış. Önce mail kutunuzdaki doğrulama bağlantısına tıklayın.");
            break;
          case "rate_limited":
            setHata("Çok fazla deneme yaptınız. Lütfen biraz bekleyip tekrar deneyin.");
            break;
          case "auth_not_configured":
            setHata("Kimlik doğrulama yapılandırılmamış (DATABASE_URL eksik). Sunucu yöneticisiyle iletişime geçin.");
            break;
          case "invalid_credentials":
            setHata(
              typeof json.remaining === "number"
                ? `E-posta veya şifre hatalı. Kalan deneme hakkı: ${json.remaining}`
                : "E-posta veya şifre hatalı."
            );
            break;
          default:
            setHata("Giriş başarısız. Lütfen tekrar deneyin.");
        }
        return;
      }
      setBilgi("Giriş başarılı, yönlendiriliyorsunuz...");
      router.replace(nextPath());
      router.refresh();
    } catch (err) {
      setHata(err instanceof Error ? err.message : "Sunucu hatası.");
    } finally {
      setBusy(false);
    }
  }

  async function dogrulamaYenidenGonder() {
    if (!email.trim()) {
      setHata("Yeniden göndermek için önce e-posta adresinizi yazın.");
      return;
    }
    setResendBusy(true);
    setHata(null);
    try {
      const res = await fetch("/api/auth/resend-verification", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ email: email.trim().toLowerCase() }),
      });
      if (res.ok) {
        setBilgi("Doğrulama e-postası gönderildi (varsa). Posta kutunuzu ve spam klasörünüzü kontrol edin.");
        setDogrulamaIstiyor(false);
      } else {
        setHata("Doğrulama e-postası gönderilemedi. Lütfen biraz sonra tekrar deneyin.");
      }
    } catch {
      setHata("Doğrulama e-postası gönderilemedi. Lütfen tekrar deneyin.");
    } finally {
      setResendBusy(false);
    }
  }

  return (
    <div className="grid min-h-dvh place-items-center bg-gradient-to-b from-slate-50 to-slate-100 p-4 sm:p-6">
      <div className="w-full max-w-sm rounded-3xl border border-slate-200 bg-white p-4 shadow-xl sm:p-6">
        <p className="text-center text-xs font-bold uppercase tracking-[0.2em] text-teal-700">Shop Ledger</p>
        <h1 className="mt-2 text-center text-2xl font-extrabold">Giriş Yap</h1>
        <p className="mt-1 text-center text-xs text-slate-500">Hesabınızla giriş yapın</p>

        {verifiedParam ? (
          <p className="mt-3 rounded-xl bg-teal-50 px-3 py-2 text-xs text-teal-900 ring-1 ring-teal-200">
            E-posta adresiniz doğrulandı. Artık giriş yapabilirsiniz.
          </p>
        ) : null}
        {errorParam === "verification_failed" ? (
          <p className="mt-3 rounded-xl bg-amber-50 px-3 py-2 text-xs text-amber-900 ring-1 ring-amber-200">
            Doğrulama bağlantısı geçersiz veya süresi dolmuş. Aşağıdan yeni doğrulama e-postası isteyebilirsiniz.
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
            placeholder="E-posta adresi"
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
              placeholder="Şifre"
              className="min-h-11 w-full rounded-xl border border-slate-300 px-3 py-2 pr-10 text-base outline-none focus:border-teal-600 sm:text-sm"
            />
            <button
              type="button"
              onClick={() => setSifreGoster((v) => !v)}
              aria-label={sifreGoster ? "Şifreyi gizle" : "Şifreyi göster"}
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
            Beni hatırla (30 gün)
          </label>

          {hata ? (
            <div className={`rounded-xl px-3 py-2 text-xs ring-1 ${kilitli ? "bg-rose-50 text-rose-800 ring-rose-200" : "bg-rose-50 text-rose-700 ring-rose-200"}`}>
              <p className="flex items-start gap-1.5">
                {kilitli ? <Lock size={14} className="mt-0.5 shrink-0" /> : null}
                {hata}
              </p>
              {dogrulamaIstiyor ? (
                <button
                  type="button"
                  onClick={dogrulamaYenidenGonder}
                  disabled={resendBusy}
                  className="mt-2 min-h-9 rounded-lg bg-white px-3 py-1.5 text-xs font-semibold text-teal-700 ring-1 ring-teal-300 hover:bg-teal-50 disabled:opacity-50"
                >
                  {resendBusy ? "Gönderiliyor…" : "Doğrulama e-postasını yeniden gönder"}
                </button>
              ) : null}
            </div>
          ) : null}
          {bilgi ? <p className="rounded-xl bg-teal-50 px-3 py-2 text-xs text-teal-900 ring-1 ring-teal-200">{bilgi}</p> : null}

          <button
            type="submit"
            disabled={busy}
            className="min-h-12 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
          >
            {busy ? "…" : "Giriş Yap"}
          </button>
        </form>

        <div className="mt-3 flex items-center justify-between gap-2 text-[11px] text-slate-400">
          <Link href="/kayit" className="flex min-h-10 items-center hover:text-teal-600 underline underline-offset-4">
            Hesap yok mu? Kayıt olun
          </Link>
          <Link href="/sifre-unuttum" className="flex min-h-10 items-center hover:text-teal-600 underline underline-offset-4">
            Şifremi unuttum
          </Link>
        </div>

        {kilitli || dogrulamaIstiyor ? <YoneticiKart /> : null}

        <div className="mt-4 flex items-center justify-between gap-2 border-t border-slate-100 pt-2 text-[11px] text-slate-400">
          <Link href="/" className="flex min-h-10 items-center hover:text-slate-600">
            ← {t("guv_back")}
          </Link>
          <a href="/guven" className="flex min-h-10 items-center gap-1 font-semibold text-teal-700 hover:text-teal-900">
            <ShieldCheck size={12} />
            {t("guv_cta_nav")}
          </a>
        </div>
      </div>
    </div>
  );
}