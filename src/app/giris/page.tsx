"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ShieldCheck } from "lucide-react";
import { createClient, supabaseConfigured } from "@/lib/supabase/client";
import { useT } from "@/lib/i18n";
import { GIZLI_NESNELER, KURTARMA_JETON_DK } from "@/lib/sector";

type Mod = "register" | "login" | "kurtar";

export default function GirisPage() {
  const router = useRouter();
  const { t } = useT();
  const [mode, setMode] = useState<Mod>("register");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [sifreTekrar, setSifreTekrar] = useState("");
  // Kurtarma bilgileri (kayıt + kurtarma akışı)
  const [anneAdi, setAnneAdi] = useState("");
  const [telefon, setTelefon] = useState("");
  const [gizliNesne, setGizliNesne] = useState("");
  const [pin, setPin] = useState("");
  const [pinTekrar, setPinTekrar] = useState("");
  const [busy, setBusy] = useState(false);
  const [hata, setHata] = useState<string | null>(null);
  const [bilgi, setBilgi] = useState<string | null>(null);
  // Kurtarma: doğrulama sonrası tek kullanımlık jeton
  const [jeton, setJeton] = useState<string | null>(null);
  const [kurtarTamam, setKurtarTamam] = useState(false);

  function nextPath(): string {
    try {
      const v = new URLSearchParams(window.location.search).get("next");
      return v && v.startsWith("/") ? v : "/app";
    } catch {
      return "/app";
    }
  }

  if (!supabaseConfigured()) {
    return (
      <div className="grid min-h-screen place-items-center bg-slate-100 p-6">
        <p className="max-w-sm text-center text-sm text-slate-600">
          {t("giris_nokeys")} <a className="underline" href="/app">{t("giris_nokeys_link")}</a>
        </p>
      </div>
    );
  }

  async function googleGiris() {
    setBusy(true);
    setHata(null);
    setBilgi(null);
    try {
      const supa = createClient();
      const { error } = await supa.auth.signInWithOAuth({
        provider: "google",
        options: { redirectTo: `${window.location.origin}/auth/callback?next=/app` },
      });
      if (error) throw error;
    } catch (err) {
      setHata(err instanceof Error ? err.message : t("giris_google_fail"));
      setBusy(false);
    }
  }

  /** Kayıt sonrası kurtarma bilgilerini kaydet (oturum hemen açıldıysa). */
  async function kurtarmaKaydet(): Promise<void> {
    try {
      await fetch("/api/kurtarma", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "kaydet", anneAdi, telefon, gizliNesne, pin }),
      });
      /* Best-effort: 503 (yerel mod/migration) durumunda kullanıcı
         bunu daha sonra Ayarlar > Güvenlik bölümünden kaydedebilir. */
    } catch {
      /* yoksay */
    }
  }

  async function gonder(e: React.FormEvent) {
    e.preventDefault();
    setHata(null);
    setBilgi(null);

    if (mode === "register") {
      if (password !== sifreTekrar) {
        setHata(t("giris_sifreUyusmuyor"));
        return;
      }
      if (pin !== pinTekrar) {
        setHata(t("giris_pinUyusmuyor"));
        return;
      }
      if (!/^\d{6}$/.test(pin)) {
        setHata(t("giris_pin"));
        return;
      }
      if (!anneAdi.trim() || anneAdi.trim().length < 2) {
        setHata(t("giris_anneAdi"));
        return;
      }
      if (telefon.replace(/\D/g, "").length < 10) {
        setHata(t("giris_telefon"));
        return;
      }
      if (!gizliNesne) {
        setHata(t("giris_gizliNesne"));
        return;
      }
      setBusy(true);
      try {
        const supa = createClient();
        const { data, error } = await supa.auth.signUp({ email: email.trim(), password });
        if (error) throw error;
        // E-posta onayı açıksa oturum hemen açılmaz — kullanıcıyı bilgilendir
        if (!data.session) {
          setBilgi(t("giris_verify"));
          setMode("login");
          return;
        }
        // Oturum açıldı: kurtarma bilgilerini hemen kaydet (hash'li, güvenli).
        await kurtarmaKaydet();
        router.replace(nextPath());
        router.refresh();
      } catch (err) {
        setHata(err instanceof Error ? err.message : t("giris_fail"));
        setBusy(false);
      }
      return;
    }

    if (mode === "login") {
      setBusy(true);
      try {
        const supa = createClient();
        const { error } = await supa.auth.signInWithPassword({ email: email.trim(), password });
        if (error) throw error;
        router.replace(nextPath());
        router.refresh();
      } catch (err) {
        setHata(err instanceof Error ? err.message : t("giris_fail"));
        setBusy(false);
      }
      return;
    }

    // mode === "kurtar"
    setBusy(true);
    try {
      const res = await fetch("/api/kurtarma", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "dogrula", email: email.trim(), anneAdi, telefon, gizliNesne, pin }),
      });
      const j = (await res.json()) as { ok?: boolean; jeton?: string; mesaj?: string };
      if (!res.ok || !j.ok || !j.jeton) {
        setHata(j.mesaj || t("giris_fail"));
        setBusy(false);
        return;
      }
      setJeton(j.jeton);
      setBilgi(t("kurtar_jetonSuresi").replace("{n}", String(KURTARMA_JETON_DK)));
    } catch {
      setHata(t("giris_fail"));
    } finally {
      setBusy(false);
    }
  }

  async function sifirla(e: React.FormEvent) {
    e.preventDefault();
    if (!jeton) return;
    if (password.length < 6) {
      setHata(t("giris_pass"));
      return;
    }
    if (password !== sifreTekrar) {
      setHata(t("giris_sifreUyusmuyor"));
      return;
    }
    setBusy(true);
    setHata(null);
    try {
      const res = await fetch("/api/kurtarma", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "sifirla", jeton, sifre: password }),
      });
      const j = (await res.json()) as { ok?: boolean };
      if (!res.ok || !j.ok) throw new Error("sifirla");
      setKurtarTamam(true);
      setBilgi(null);
    } catch {
      setHata(t("giris_fail"));
    } finally {
      setBusy(false);
    }
  }

  const inputSinifi =
    "min-h-11 w-full rounded-xl border border-slate-300 px-3 py-2 text-base outline-none focus:border-teal-600 sm:text-sm";

  return (
    <div className="grid min-h-dvh place-items-center bg-gradient-to-b from-slate-50 to-slate-100 p-4 sm:p-6">
      <div className="w-full max-w-sm rounded-3xl border border-slate-200 bg-white p-4 shadow-xl sm:p-6">
        <p className="text-center text-xs font-bold uppercase tracking-[0.2em] text-teal-700">Shop Ledger</p>
        <h1 className="mt-2 text-center text-2xl font-extrabold">
          {mode === "register" ? t("giris_reg_t") : mode === "login" ? t("giris_login_t") : t("kurtar_title")}
        </h1>
        <p className="mt-1 text-center text-xs text-slate-500">
          {mode === "register"
            ? t("giris_reg_sub")
            : mode === "login"
              ? t("giris_login_sub")
              : kurtarTamam
                ? t("kurtar_basarili")
                : t("kurtar_sub")}
        </p>

        {mode !== "kurtar" ? (
          <div className="mt-4 grid grid-cols-2 gap-1 rounded-full bg-slate-100 p-1 text-sm">
            {(["register", "login"] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => { setMode(m); setHata(null); setBilgi(null); }}
                className={`min-h-11 rounded-full py-1.5 ${mode === m ? "bg-slate-900 text-white" : "text-slate-600"}`}
              >
                {m === "register" ? t("giris_tab_reg") : t("giris_tab_login")}
              </button>
            ))}
          </div>
        ) : null}

        {kurtarTamam ? (
          <div className="mt-4 grid gap-2">
            <p className="rounded-xl bg-emerald-50 px-3 py-2 text-center text-sm text-emerald-900 ring-1 ring-emerald-200">
              ✓ {t("kurtar_basarili")}
            </p>
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setKurtarTamam(false);
                setJeton(null);
                setPassword("");
                setSifreTekrar("");
              }}
              className="min-h-12 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white"
            >
              {t("kurtar_giris")}
            </button>
          </div>
        ) : jeton && mode === "kurtar" ? (
          /* Doğrulama başarılı: yeni şifre belirleme */
          <form onSubmit={sifirla} className="mt-4 grid gap-2">
            <input
              type="password"
              required
              minLength={6}
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={t("kurtar_yeniSifre")}
              className={inputSinifi}
            />
            <input
              type="password"
              required
              minLength={6}
              autoComplete="new-password"
              value={sifreTekrar}
              onChange={(e) => setSifreTekrar(e.target.value)}
              placeholder={t("giris_sifreTekrar")}
              className={inputSinifi}
            />
            {hata ? <p className="text-xs text-rose-700">{hata}</p> : null}
            {bilgi ? <p className="rounded-xl bg-teal-50 px-3 py-2 text-xs text-teal-900 ring-1 ring-teal-200">{bilgi}</p> : null}
            <button
              type="submit"
              disabled={busy}
              className="min-h-12 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
            >
              {busy ? "…" : t("kurtar_yenile")}
            </button>
          </form>
        ) : (
          <form onSubmit={gonder} className="mt-4 grid gap-2">
            <input
              type="email"
              required
              autoComplete="email"
              inputMode="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder={mode === "kurtar" ? t("kurtar_email") : t("giris_email")}
              className={inputSinifi}
            />

            {mode === "register" ? (
              <>
                <input
                  type="password"
                  required
                  minLength={6}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={t("giris_pass")}
                  className={inputSinifi}
                />
                <input
                  type="password"
                  required
                  minLength={6}
                  autoComplete="new-password"
                  value={sifreTekrar}
                  onChange={(e) => setSifreTekrar(e.target.value)}
                  placeholder={t("giris_sifreTekrar")}
                  className={inputSinifi}
                />
              </>
            ) : null}

            {mode === "login" ? (
              <input
                type="password"
                required
                minLength={6}
                autoComplete="current-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={t("giris_pass")}
                className={inputSinifi}
              />
            ) : null}

            {/* Kurtarma bilgileri: kayıt formunda zorunlu; kurtarma akışında doğrulama için */}
            {mode !== "login" ? (
              <div className="grid gap-2 rounded-2xl bg-slate-50 p-3 ring-1 ring-slate-200">
                <p className="text-[11px] font-bold uppercase tracking-wide text-teal-700">
                  {mode === "register" ? t("kurtar_title") : t("kurtar_dogrula")}
                </p>
                <input
                  value={anneAdi}
                  onChange={(e) => setAnneAdi(e.target.value)}
                  placeholder={mode === "register" ? `${t("giris_anneAdi")} *` : t("kurtar_anne")}
                  maxLength={40}
                  autoComplete="off"
                  required
                  className={inputSinifi}
                />
                <input
                  value={telefon}
                  onChange={(e) => setTelefon(e.target.value)}
                  placeholder={mode === "register" ? `${t("giris_telefon")} *` : t("kurtar_tel")}
                  inputMode="tel"
                  dir="ltr"
                  maxLength={20}
                  autoComplete="tel"
                  required
                  className={inputSinifi}
                />
                <select
                  value={gizliNesne}
                  onChange={(e) => setGizliNesne(e.target.value)}
                  required
                  className={inputSinifi}
                  aria-label={t("giris_gizliNesne")}
                >
                  <option value="">{t("giris_gizliNesne")}</option>
                  {GIZLI_NESNELER.map((n) => (
                    <option key={n} value={n}>{n}</option>
                  ))}
                </select>
                <div className="grid grid-cols-2 gap-2">
                  <input
                    value={pin}
                    onChange={(e) => setPin(e.target.value.replace(/\D/g, "").slice(0, 6))}
                    placeholder={mode === "register" ? `${t("giris_pin")} *` : t("kurtar_pin")}
                    inputMode="numeric"
                    dir="ltr"
                    autoComplete="off"
                    required
                    className={`${inputSinifi} text-center tracking-[0.3em]`}
                  />
                  {mode === "register" ? (
                    <input
                      value={pinTekrar}
                      onChange={(e) => setPinTekrar(e.target.value.replace(/\D/g, "").slice(0, 6))}
                      placeholder={t("giris_pinTekrar")}
                      inputMode="numeric"
                      dir="ltr"
                      autoComplete="off"
                      required
                      className={`${inputSinifi} text-center tracking-[0.3em]`}
                    />
                  ) : (
                    <div />
                  )}
                </div>
                {mode === "register" ? (
                  <p className="text-[10px] leading-relaxed text-slate-500">{t("giris_kurtarmaNot")}</p>
                ) : null}
              </div>
            ) : null}

            {hata ? <p className="text-xs text-rose-700">{hata}</p> : null}
            {bilgi ? <p className="rounded-xl bg-teal-50 px-3 py-2 text-xs text-teal-900 ring-1 ring-teal-200">{bilgi}</p> : null}

            <button
              type="submit"
              disabled={busy}
              className="min-h-12 rounded-xl bg-slate-900 px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
            >
              {busy
                ? "…"
                : mode === "register"
                  ? t("giris_go_reg")
                  : mode === "login"
                    ? t("giris_go_login")
                    : t("kurtar_dogrula")}
            </button>

            {mode === "login" ? (
              <button
                type="button"
                onClick={() => { setMode("kurtar"); setHata(null); setBilgi(null); }}
                className="min-h-10 text-center text-xs font-semibold text-teal-700 hover:underline"
              >
                {t("kurtar_sifremiUnuttum")}
              </button>
            ) : null}
            {mode === "kurtar" ? (
              <button
                type="button"
                onClick={() => { setMode("login"); setHata(null); setBilgi(null); }}
                className="min-h-10 text-center text-xs font-semibold text-slate-500 hover:underline"
              >
                ← {t("giris_login_t")}
              </button>
            ) : null}
          </form>
        )}

        {mode !== "kurtar" ? (
          <>
            <div className="mt-2 flex items-center gap-2 text-[11px] text-slate-400">
              <span className="h-px flex-1 bg-slate-200" />
              {t("giris_or")}
              <span className="h-px flex-1 bg-slate-200" />
            </div>
            <button
              type="button"
              onClick={() => void googleGiris()}
              disabled={busy}
              className="mt-2 min-h-12 w-full rounded-xl border border-slate-300 bg-white px-4 py-2.5 text-sm font-semibold text-slate-700 hover:border-slate-500 disabled:opacity-50"
            >
              G {t("giris_google")}
            </button>
          </>
        ) : null}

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