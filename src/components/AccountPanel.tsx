"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useT } from "@/lib/i18n";
import { ULKELER } from "@/lib/ulkeler";
import { normalizeTelefonE164 } from "@/lib/telefon";
import { I, type IconName } from "./ui-icon";

/**
 * HESABIM — kullanıcı hesap kartı:
 *  - Profil bilgileri (ad, e-posta, telefon, üyelik)
 *  - Abonelik (Polar): plan durumu, "Aboneliği yönet / iptal et" (portal), "Pro'ya geç" (checkout)
 *  - İşletme faaliyet alanı (sektör değiştirme — veriler KORUNUR, talimat §6)
 *  - Oturumu kapat
 */

type MeUser = {
  id: string;
  ad: string;
  soyad: string;
  telefon: string;
  email: string;
  role: string;
  plan: string;
  trialEndsAt?: string | null;
  createdAt: string;
};

const SEKTORLER: Array<{ kod: string; ikon: IconName; adKey: string }> = [
  { kod: "terzi", ikon: "scissors", adKey: "secim_terzi" },
  { kod: "kuru_temizleme", ikon: "shirt", adKey: "secim_kuru" },
  { kod: "teknik_servis", ikon: "wrench", adKey: "secim_teknik" },
  { kod: "ayakkabi", ikon: "footprints", adKey: "secim_ayakkabi" },
];

export function AccountPanel({ initialSector }: { initialSector: string | null }) {
  const { t, locale } = useT();
  const [user, setUser] = useState<MeUser | null>(null);
  const [sector, setSector] = useState<string | null>(initialSector);
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [hata, setHata] = useState<string | null>(null);

  // Şifre değiştirme (oturumdayken — mevcut şifre doğrulamalı)
  const [pwForm, setPwForm] = useState({ current: "", next: "", next2: "" });
  const [pwBusy, setPwBusy] = useState(false);
  const [pwMsg, setPwMsg] = useState<string | null>(null);
  const [pwErr, setPwErr] = useState<string | null>(null);

  // Telefon değiştirme (PHASE 12 §5) — mevcut şifre doğrulamalı, yeni numara
  // E.164'e çözülür ve başka bir hesaba bağlıysa REDDEDİLİR (genel mesaj).
  const [telForm, setTelForm] = useState({ telefon: "", ulke: "TR", sifre: "" });
  const [telBusy, setTelBusy] = useState(false);
  const [telMsg, setTelMsg] = useState<string | null>(null);
  const [telErr, setTelErr] = useState<string | null>(null);

  // Hesap silme (GDPR/KVKK silme hakkı) — mevcut şifre doğrulamalı, geri alınamaz
  const [dangerOpen, setDangerOpen] = useState(false);
  const [dangerPw, setDangerPw] = useState("");
  const [dangerBusy, setDangerBusy] = useState(false);
  const [dangerErr, setDangerErr] = useState<string | null>(null);

  useEffect(() => {
    fetch("/api/auth/me", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (j?.user) setUser(j.user as MeUser);
      })
      .catch(() => undefined);
  }, []);

  async function sektorSec(kod: string) {
    if (busy || kod === sector) return;
    setBusy(kod);
    setHata(null);
    setMsg(null);
    try {
      const res = await fetch("/api/sector", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ sector: kod }),
      });
      const json = (await res.json()) as { ok?: boolean };
      if (!res.ok || !json.ok) throw new Error("sector_fail");
      setSector(kod);
      setMsg(t("hesabim_sector_ok"));
    } catch {
      setHata(t("hesabim_hata"));
    } finally {
      setBusy(null);
    }
  }

  async function abonelikYonet() {
    setBusy("portal");
    setHata(null);
    setMsg(null);
    try {
      const res = await fetch("/api/billing/cancel", { method: "POST" });
      const json = (await res.json()) as { ok?: boolean; url?: string; error?: string };
      if (!res.ok || !json.ok || !json.url) {
        if (json.error === "no_subscription") {
          setMsg(t("hesabim_no_subscription"));
        } else {
          throw new Error(json.error || "portal_fail");
        }
        return;
      }
      window.open(json.url, "_blank", "noopener");
    } catch {
      setHata(t("hesabim_hata"));
    } finally {
      setBusy(null);
    }
  }

  async function sifreDegistir() {
    if (pwBusy) return;
    setPwErr(null);
    setPwMsg(null);
    if (pwForm.next !== pwForm.next2) {
      setPwErr(t("hesabim_pw_mismatch"));
      return;
    }
    if (pwForm.next.length < 8) {
      setPwErr(t("hesabim_pw_short"));
      return;
    }
    setPwBusy(true);
    try {
      const res = await fetch("/api/auth/change-password", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ currentPassword: pwForm.current, newPassword: pwForm.next }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (res.ok && json.ok) {
        setPwMsg(t("hesabim_pw_ok"));
        setPwForm({ current: "", next: "", next2: "" });
        return;
      }
      switch (json.error) {
        case "invalid_credentials":
          setPwErr(t("hesabim_pw_wrong"));
          break;
        case "same_password":
          setPwErr(t("hesabim_pw_same"));
          break;
        case "password_too_short":
          setPwErr(t("hesabim_pw_short"));
          break;
        case "rate_limited":
          setPwErr(t("auth_err_rate"));
          break;
        default:
          setPwErr(t("hesabim_hata"));
      }
    } catch {
      setPwErr(t("hesabim_hata"));
    } finally {
      setPwBusy(false);
    }
  }

  async function telefonDegistir() {
    if (telBusy) return;
    setTelErr(null);
    setTelMsg(null);
    // İstemci ön kontrol (asıl doğrulama sunucuda): E.164'e çözülmeli
    if (!normalizeTelefonE164(telForm.telefon, telForm.ulke)) {
      setTelErr(t("auth_bad_phone"));
      return;
    }
    if (!telForm.sifre) {
      setTelErr(t("hesabim_pw_current"));
      return;
    }
    setTelBusy(true);
    try {
      const res = await fetch("/api/auth/change-phone", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ telefon: telForm.telefon.trim(), telefonUlke: telForm.ulke, password: telForm.sifre }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string; telefon?: string };
      if (res.ok && json.ok) {
        setTelMsg(t("hesabim_tel_ok"));
        setTelForm({ telefon: "", ulke: telForm.ulke, sifre: "" });
        if (json.telefon && user) setUser({ ...user, telefon: json.telefon });
        return;
      }
      switch (json.error) {
        case "invalid_credentials":
          setTelErr(t("hesabim_pw_wrong"));
          break;
        case "phone_unavailable":
          setTelErr(t("hesabim_tel_kayitli"));
          break;
        case "invalid_phone":
          setTelErr(t("auth_bad_phone"));
          break;
        case "rate_limited":
          setTelErr(t("auth_err_rate"));
          break;
        default:
          setTelErr(t("hesabim_hata"));
      }
    } catch {
      setTelErr(t("hesabim_hata"));
    } finally {
      setTelBusy(false);
    }
  }

  async function hesabiSil() {
    if (dangerBusy || !dangerPw) return;
    setDangerBusy(true);
    setDangerErr(null);
    try {
      const res = await fetch("/api/auth/delete-account", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password: dangerPw }),
      });
      const json = (await res.json()) as { ok?: boolean; error?: string };
      if (res.ok && json.ok) {
        window.location.href = "/giris?silindi=1";
        return;
      }
      if (json.error === "invalid_credentials") setDangerErr(t("hesabim_danger_wrong"));
      else setDangerErr(t("hesabim_hata"));
    } catch {
      setDangerErr(t("hesabim_hata"));
    } finally {
      setDangerBusy(false);
    }
  }

  async function proyaGec() {
    setBusy("pro");
    setHata(null);
    try {
      const res = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ locale }),
      });
      const json = (await res.json()) as { ok?: boolean; url?: string };
      if (!res.ok || !json.ok || !json.url) throw new Error("checkout_fail");
      window.location.href = json.url;
    } catch {
      setHata(t("hesabim_hata"));
      setBusy(null);
    }
  }

  const pro = user?.plan === "pro";
  // Kalan ücretsiz deneme günü (pro değilse ve tarih varsa göster).
  const gunKalan = user?.trialEndsAt
    ? Math.ceil((new Date(user.trialEndsAt).getTime() - Date.now()) / 86_400_000)
    : null;

  return (
    <div className="relative min-h-dvh bg-gradient-to-b from-slate-50 to-slate-100 pb-16">
      <div className="mx-auto max-w-2xl px-4 py-6 sm:px-6">
        <div className="mb-4 flex items-center justify-between gap-2">
          <Link
            href="/app"
            className="inline-flex min-h-11 items-center gap-1.5 rounded-full bg-white px-4 py-2 text-xs font-semibold text-slate-700 shadow-sm ring-1 ring-slate-200 hover:bg-slate-50"
          >
            ← {t("hesabim_back")}
          </Link>
          <p className="text-xs font-bold uppercase tracking-[0.2em] text-teal-700">Shop Ledger</p>
        </div>

        <h1 className="text-2xl font-extrabold text-slate-900">{t("hesabim_title")}</h1>

        {msg ? <p className="mt-3 rounded-xl bg-teal-50 px-3 py-2 text-xs text-teal-800 ring-1 ring-teal-200">{msg}</p> : null}
        {hata ? <p className="mt-3 rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-700 ring-1 ring-rose-200">{hata}</p> : null}

        {/* Profil */}
        <section className="mt-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-bold text-slate-900">{t("hesabim_profile")}</h2>
          {user ? (
            <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-2">
              <div>
                <dt className="text-[11px] uppercase tracking-wider text-slate-400">{t("hesabim_name")}</dt>
                <dd className="font-semibold text-slate-800">{user.ad} {user.soyad}</dd>
              </div>
              <div>
                <dt className="text-[11px] uppercase tracking-wider text-slate-400">{t("hesabim_email")}</dt>
                <dd className="font-semibold text-slate-800">{user.email}</dd>
              </div>
              {user.telefon ? (
                <div>
                  <dt className="text-[11px] uppercase tracking-wider text-slate-400">{t("hesabim_phone")}</dt>
                  <dd className="font-semibold text-slate-800">{user.telefon}</dd>
                </div>
              ) : null}
              <div>
                <dt className="text-[11px] uppercase tracking-wider text-slate-400">{t("hesabim_member")}</dt>
                <dd className="font-semibold text-slate-800">
                  {user.createdAt ? new Date(user.createdAt).toLocaleDateString() : "—"}
                </dd>
              </div>
            </dl>
          ) : (
            <p className="mt-2 text-sm text-slate-500">{t("hesabim_loading")}</p>
          )}
          <a
            href="/cikis"
            className="mt-4 inline-flex min-h-11 items-center gap-1.5 rounded-full bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-700"
          >
            {t("menu_cikis")}
          </a>
        </section>

        {/* Abonelik */}
        <section id="abonelik" className="mt-4 scroll-mt-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-bold text-slate-900">{t("sub_title")}</h2>
          <p className="mt-1 text-sm text-slate-600">
            {pro ? (
              <span className="font-semibold text-teal-700">✓ {t("sub_pro")}</span>
            ) : (
              <span>
                {gunKalan !== null && gunKalan >= 0
                  ? t("sub_days").replace("{n}", String(gunKalan))
                  : t("free_plan")}
              </span>
            )}
          </p>
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              onClick={() => void abonelikYonet()}
              disabled={busy === "portal"}
              className="min-h-11 rounded-full bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-700 disabled:opacity-50"
            >
              {busy === "portal" ? "…" : t("sub_manage")}
            </button>
            {!pro ? (
              <button
                onClick={() => void proyaGec()}
                disabled={busy === "pro"}
                className="min-h-11 rounded-full bg-teal-600 px-4 py-2 text-xs font-bold text-white hover:bg-teal-500 disabled:opacity-50"
              >
                {busy === "pro" ? "…" : t("go_pro")}
              </button>
            ) : null}
          </div>
          <p className="mt-2 text-[11px] text-slate-400">{t("sub_hint")}</p>
        </section>

        {/* Şifre değiştir */}
        <section className="mt-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-bold text-slate-900">{t("hesabim_pw_title")}</h2>
          <p className="mt-1 text-[11px] text-slate-400">{t("hesabim_pw_hint")}</p>
          <div className="mt-3 grid gap-2 sm:max-w-sm">
            <input
              type="password"
              autoComplete="current-password"
              value={pwForm.current}
              onChange={(e) => setPwForm((p) => ({ ...p, current: e.target.value }))}
              placeholder={t("hesabim_pw_current")}
              className="min-h-11 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-teal-600"
            />
            <input
              type="password"
              autoComplete="new-password"
              value={pwForm.next}
              onChange={(e) => setPwForm((p) => ({ ...p, next: e.target.value }))}
              placeholder={t("hesabim_pw_new")}
              className="min-h-11 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-teal-600"
            />
            <input
              type="password"
              autoComplete="new-password"
              value={pwForm.next2}
              onChange={(e) => setPwForm((p) => ({ ...p, next2: e.target.value }))}
              placeholder={t("hesabim_pw_new2")}
              className="min-h-11 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-teal-600"
            />
            {pwErr ? <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-700 ring-1 ring-rose-200">{pwErr}</p> : null}
            {pwMsg ? <p className="rounded-xl bg-teal-50 px-3 py-2 text-xs text-teal-800 ring-1 ring-teal-200">{pwMsg}</p> : null}
            <button
              onClick={() => void sifreDegistir()}
              disabled={pwBusy || !pwForm.current || !pwForm.next || !pwForm.next2}
              className="min-h-11 rounded-full bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-700 disabled:opacity-50"
            >
              {pwBusy ? "…" : t("hesabim_pw_btn")}
            </button>
          </div>
        </section>

        {/* Telefon değiştir (PHASE 12 §5): şifre doğrulamalı + benzersizlik kontrollü.
            Abonelik/hesap geçmişi korunur; yalnızca telefon alanı güncellenir. */}
        <section className="mt-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-bold text-slate-900">{t("hesabim_tel_title")}</h2>
          <p className="mt-1 text-[11px] text-slate-400">{t("hesabim_tel_hint")}</p>
          <div className="mt-3 grid gap-2 sm:max-w-sm">
            <div className="grid grid-cols-[minmax(104px,128px)_1fr] gap-2">
              <select
                value={telForm.ulke}
                onChange={(e) => setTelForm((p) => ({ ...p, ulke: e.target.value }))}
                aria-label={t("auth_ulke")}
                title={t("auth_ulke")}
                className="min-h-11 w-full rounded-xl border border-slate-300 bg-white px-2 py-2 text-sm outline-none focus:border-teal-600 [&>option]:text-slate-900"
              >
                {ULKELER.map((u) => (
                  <option key={u.kod} value={u.kod}>
                    {u.dial} {u.ad}
                  </option>
                ))}
              </select>
              <input
                autoComplete="tel"
                inputMode="tel"
                dir="ltr"
                value={telForm.telefon}
                onChange={(e) => setTelForm((p) => ({ ...p, telefon: e.target.value }))}
                placeholder={t("hesabim_tel_yeni")}
                className="min-h-11 w-full min-w-0 rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-teal-600"
              />
            </div>
            <input
              type="password"
              autoComplete="current-password"
              value={telForm.sifre}
              onChange={(e) => setTelForm((p) => ({ ...p, sifre: e.target.value }))}
              placeholder={t("hesabim_pw_current")}
              className="min-h-11 w-full rounded-xl border border-slate-300 px-3 py-2 text-sm outline-none focus:border-teal-600"
            />
            {telErr ? <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs text-rose-700 ring-1 ring-rose-200">{telErr}</p> : null}
            {telMsg ? <p className="rounded-xl bg-teal-50 px-3 py-2 text-xs text-teal-800 ring-1 ring-teal-200">{telMsg}</p> : null}
            <button
              onClick={() => void telefonDegistir()}
              disabled={telBusy || !telForm.telefon || !telForm.sifre}
              className="min-h-11 rounded-full bg-slate-900 px-4 py-2 text-xs font-bold text-white hover:bg-slate-700 disabled:opacity-50"
            >
              {telBusy ? "…" : t("hesabim_tel_btn")}
            </button>
          </div>
        </section>

        {/* Sektör */}
        <section className="mt-4 rounded-3xl border border-slate-200 bg-white p-5 shadow-sm">
          <h2 className="text-sm font-bold text-slate-900">{t("hesabim_sector")}</h2>
          <p className="mt-1 text-xs leading-relaxed text-slate-500">{t("hesabim_sector_hint")}</p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            {SEKTORLER.map((s) => {
              const aktif = sector === s.kod;
              return (
                <button
                  key={s.kod}
                  onClick={() => void sektorSec(s.kod)}
                  disabled={Boolean(busy)}
                  className={`flex min-h-[92px] flex-col items-center justify-center gap-1.5 rounded-2xl border px-2 py-3 text-center transition disabled:opacity-60 ${
                    aktif ? "border-teal-600 bg-teal-50 ring-2 ring-teal-600" : "border-slate-200 bg-white hover:border-teal-400"
                  }`}
                >
                  <span className={`grid h-9 w-9 place-items-center rounded-xl ${aktif ? "bg-teal-600 text-white" : "bg-slate-100 text-slate-600"}`}>
                    <I name={s.ikon} size={17} />
                  </span>
                  <span className="text-xs font-bold text-slate-800">{t(s.adKey)}</span>
                  {aktif ? <span className="text-[10px] font-semibold text-teal-700">✓</span> : null}
                </button>
              );
            })}
          </div>
        </section>

        {/* Tehlike bölgesi: hesabı kalıcı sil (GDPR/KVKK silme hakkı) */}
        <section className="mt-4 rounded-3xl border border-rose-200 bg-rose-50/60 p-5 shadow-sm">
          <h2 className="text-sm font-bold text-rose-800">{t("hesabim_danger_title")}</h2>
          <p className="mt-1 text-xs leading-relaxed text-rose-700/80">{t("hesabim_danger_text")}</p>
          {!dangerOpen ? (
            <button
              onClick={() => { setDangerOpen(true); setDangerErr(null); setDangerPw(""); }}
              className="mt-3 inline-flex min-h-11 items-center gap-1.5 rounded-full border border-rose-300 bg-white px-4 py-2 text-xs font-bold text-rose-700 hover:bg-rose-100"
            >
              {t("hesabim_danger_btn")}
            </button>
          ) : (
            <div className="mt-3 grid gap-2 sm:max-w-sm">
              <p className="rounded-xl bg-white px-3 py-2 text-xs font-semibold text-rose-800 ring-1 ring-rose-200">
                {t("hesabim_danger_confirm")}
              </p>
              <input
                type="password"
                autoComplete="current-password"
                value={dangerPw}
                onChange={(e) => setDangerPw(e.target.value)}
                placeholder={t("hesabim_pw_current")}
                className="min-h-11 w-full rounded-xl border border-rose-300 bg-white px-3 py-2 text-sm outline-none focus:border-rose-500"
              />
              {dangerErr ? <p className="rounded-xl bg-rose-100 px-3 py-2 text-xs text-rose-800 ring-1 ring-rose-300">{dangerErr}</p> : null}
              <div className="flex gap-2">
                <button
                  onClick={() => void hesabiSil()}
                  disabled={dangerBusy || !dangerPw}
                  className="min-h-11 flex-1 rounded-full bg-rose-600 px-4 py-2 text-xs font-bold text-white hover:bg-rose-500 disabled:opacity-50"
                >
                  {dangerBusy ? "…" : t("hesabim_danger_final")}
                </button>
                <button
                  onClick={() => setDangerOpen(false)}
                  className="min-h-11 rounded-full bg-white px-4 py-2 text-xs font-semibold text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50"
                >
                  {t("cancel")}
                </button>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
