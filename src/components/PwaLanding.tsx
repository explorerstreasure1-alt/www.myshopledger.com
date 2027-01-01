"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useT } from "@/lib/i18n";
import { I } from "./ui-icon";

/**
 * Ana sayfa PWA kurulum sistemi (Android / iPhone / uygulama içi tarayıcı / masaüstü).
 *
 * - Yüklüyse (standalone) buton Kendini gizler (display-mode + iOS standalone + appinstalled).
 * - Android/masaüstü Chrome: beforeinstallprompt daveti → GERÇEK tarayıcı kurulum penceresi.
 * - iPhone Safari: görsel "Paylaş → Ana Ekrana Ekle" rehberi.
 * - iPhone'da Safari dışı tarayıcı / WhatsApp-Instagram-Facebook içi tarayıcı:
 *   Safari/Chrome'a geçiş yönlendirmesi + bağlantı kopyalama.
 * - Kullanıcı reddederse buton görünür kalır; rehber tekrar denemeye olanak verir.
 *
 * GÜVENLİK: Bu bileşen muhasebe/oturum verisine hiç dokunmaz; service worker
 * önbelleksizdir (public/sw.js), buradan hiçbir veri diske yazılmaz.
 */

type PromptOlay = { prompt: () => void; userChoice: Promise<{ outcome: string }> };

/* ---------------------------- Cihaz algılaması ---------------------------- */

/** Uygulama içi tarayıcı mı? (WhatsApp / Instagram / Facebook / Line / TikTok ...) */
export function uygulamainmi(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent;
  return /WhatsApp|FBAN|FBAV|FBSV|FB_IAB|Instagram|Line\/|Twitter|Pinterest|Snapchat|TikTok|musical_ly|BytedanceWebview|microMessenger|GSA\//i.test(ua);
}

/** iOS mu? (iPhone/iPod + iPadOS; iPadOS 13+ masaüstü UA'sı dokunmatik noktayla yakalanır) */
export function iosMuGenis(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent;
  if (/iPhone|iPod/i.test(ua)) return true;
  return /Macintosh/i.test(ua) && typeof navigator.maxTouchPoints === "number" && navigator.maxTouchPoints > 1;
}

/** Gerçek Safari mi? (iOS'ta Chrome/Firefox/Edge "Safari değil" sayılır) */
export function safariMi(): boolean {
  if (typeof navigator === "undefined") return false;
  const ua = navigator.userAgent;
  if (iosMuGenis()) return !/CriOS|FxiOS|EdgiOS|OPiOS|WhatsApp|FBAN|FBAV|Instagram/i.test(ua);
  // Masaüstü: Safari dışı tarayıcılarda kurulum tarayıcı menüsünden yapılır.
  return !/Chrome|Chromium|CriOS|FxiOS|Edg|OPR|Firefox/i.test(ua);
}

/** Android mi? */
export function androidMi(): boolean {
  if (typeof navigator === "undefined") return false;
  return /Android/i.test(navigator.userAgent);
}

/* ------------------------------- Kurulum kancası ------------------------------- */

/**
 * Tarayıcının kurulum davetini (beforeinstallprompt) yakalar; kuruluysa
 * `kurulu` true döner ve buton kendini gizler. PwaKayit erken yakaladığı
 * daveti window.__pwaKurDavet altında bekletir — mount sırasında o da alınır.
 */
export function usePwaAna() {
  const [olay, setOlay] = useState<PromptOlay | null>(null);
  const [kurulu, setKurulu] = useState(false);

  useEffect(() => {
    const w = window as unknown as {
      standalone?: boolean;
      __pwaKurDavet?: PromptOlay;
    };

    // Zaten kurulu mu? (standalone mod / iOS ana ekrandan açılış)
    // NOT: setState bilerek effect içinde — sunucu "kurulu=false" ile render eder;
    // hydration sırasında farklı değer okunursa React #418 uyuşma hatası oluşur.
    // (Mevcut PwaInstallBtn.tsx / usePwaKur da aynı deseni kullanır.)
    const mq = window.matchMedia("(display-mode: standalone)");
    // eslint-disable-next-line react-hooks/set-state-in-effect
    if (mq.matches || w.standalone === true) setKurulu(true);
    const degisim = (e: MediaQueryListEvent) => {
      if (e.matches) setKurulu(true);
    };
    mq.addEventListener("change", degisim);

    // Kurulum tamamlandı olayı: butonu anında gizle.
    const kurulduOl = () => setKurulu(true);
    window.addEventListener("appinstalled", kurulduOl);

    // Erken yakalanmış daveti devral (PwaKayit tarafından bekletilmiş olabilir).
    const bekleyen = w.__pwaKurDavet;
    if (bekleyen && typeof bekleyen.prompt === "function") {
      setOlay(bekleyen);
      delete w.__pwaKurDavet;
    }

    // Canlı davetler: hem doğrudan olay hem PwaKayit'ın ilettiği özel olay.
    const yakala = (e: Event) => {
      e.preventDefault();
      setOlay(e as unknown as PromptOlay);
    };
    window.addEventListener("beforeinstallprompt", yakala);
    const gecDavet = (e: Event) => {
      const d = (e as CustomEvent).detail as PromptOlay | undefined;
      if (d && typeof d.prompt === "function") setOlay(d);
    };
    window.addEventListener("tailor-pwa-kur-davet", gecDavet as EventListener);

    return () => {
      mq.removeEventListener("change", degisim);
      window.removeEventListener("appinstalled", kurulduOl);
      window.removeEventListener("beforeinstallprompt", yakala);
      window.removeEventListener("tailor-pwa-kur-davet", gecDavet as EventListener);
    };
  }, []);

  /** GERÇEK tarayıcı kurulum penceresini açar. "iptal" → kullanıcı reddetti (buton görünür kalır, tekrar denenebilir). */
  async function kur(): Promise<"ok" | "iptal" | "yok"> {
    if (!olay) return "yok";
    try {
      void olay.prompt();
      const secim = await olay.userChoice;
      if (secim.outcome === "accepted") {
        setOlay(null);
        return "ok";
      }
      return "iptal";
    } catch {
      return "yok";
    }
  }

  return { olay, kurulu, kur };
}

/** Bağlantıyı kopyala (clipboard API yoksa — ör. uygulama içi tarayıcı — textarea yedeği). */
async function baglantiKopyala(url: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(url);
    return true;
  } catch {
    try {
      const ta = document.createElement("textarea");
      ta.value = url;
      ta.setAttribute("readonly", "");
      ta.style.position = "fixed";
      ta.style.top = "-1000px";
      document.body.appendChild(ta);
      ta.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(ta);
      return ok;
    } catch {
      return false;
    }
  }
}

/* ------------------------------- Rehber pencereleri ------------------------------- */

type RehberTur = "ios" | "iosUyari" | "inapp" | "menu";

function PaylasSvg({ className }: { className?: string }) {
  // iOS "Paylaş" simgesi: kareden yukarı çıkan ok.
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.8} strokeLinecap="round" strokeLinejoin="round" className={className} aria-hidden>
      <path d="M12 15V3" />
      <path d="m8 7 4-4 4 4" />
      <path d="M4 12v7a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-7" />
    </svg>
  );
}

function AdimSatiri({ no, icon, metin }: { no: number; icon: ReactNode; metin: string }) {
  return (
    <li className="flex items-center gap-3 rounded-xl bg-white px-3 py-2.5 text-start ring-1 ring-slate-200">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-slate-900 text-white">{icon}</span>
      <span className="text-xs leading-snug text-slate-700">
        <b className="text-slate-900">{no}.</b> {metin}
      </span>
    </li>
  );
}

/** Cihaza göre kurulum rehberi penceresi. */
function KurulumRehber({ tur, sonuc, onClose }: { tur: RehberTur; sonuc?: string | null; onClose: () => void }) {
  const { t } = useT();
  const [kopya, setKopya] = useState(false);
  // Pencere yalnızca istemcide tıklamayla açılır (SSR'de render edilmez) → tembel başlangıç güvenli.
  const [url] = useState(() => {
    if (typeof window === "undefined") return "";
    try {
      return window.location.origin + "/app";
    } catch {
      return "";
    }
  });

  useEffect(() => {
    if (!kopya) return;
    const h = setTimeout(() => setKopya(false), 2000);
    return () => clearTimeout(h);
  }, [kopya]);

  // ESC ile kapat
  useEffect(() => {
    const fn = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    window.addEventListener("keydown", fn);
    return () => window.removeEventListener("keydown", fn);
  }, [onClose]);

  const kopyala = async () => {
    const ok = await baglantiKopyala(url);
    if (ok) setKopya(true);
  };

  const baslik = tur === "inapp" || tur === "iosUyari" ? t("pwa_inapp_t") : t("pwa_baslik");

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto overscroll-contain bg-black/50 p-4 pb-[calc(1rem+env(safe-area-inset-bottom,0px))]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="scroll-thin my-auto max-h-[92dvh] w-full max-w-sm overflow-y-auto rounded-2xl bg-[#fafafa] p-6 text-center shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <img src="/images/logo-192.png" alt="Shop Ledger" className="mx-auto h-16 w-16 rounded-2xl shadow" />
        <p className="font-hand mt-2 text-2xl text-slate-900">{baslik}</p>

        {tur === "ios" ? (
          <>
            <p className="mt-1 text-xs text-slate-600">{t("pwa_tek")}</p>
            <ol className="mt-4 space-y-2">
              <AdimSatiri no={1} icon={<PaylasSvg className="h-5 w-5" />} metin={t("pwa_ios_adim1")} />
              <AdimSatiri no={2} icon={<I name="add" size={18} />} metin={t("pwa_ios_adim2")} />
              <AdimSatiri no={3} icon={<I name="check" size={18} />} metin={t("pwa_ios_adim3")} />
            </ol>
          </>
        ) : null}

        {tur === "iosUyari" || tur === "inapp" ? (
          <>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              {tur === "iosUyari" ? t("pwa_ios_safari_degil") : t("pwa_inapp_b")}
            </p>
            {tur === "inapp" ? <p className="mt-2 text-xs text-slate-500">{t("pwa_inapp_adim")}</p> : null}
            {url ? (
              <p className="mt-3 truncate rounded-xl bg-white px-3 py-2 font-mono text-xs text-slate-700 ring-1 ring-slate-200" dir="ltr">
                {url}
              </p>
            ) : null}
            <button
              type="button"
              onClick={() => void kopyala()}
              className="mt-3 inline-flex w-full items-center justify-center gap-1.5 rounded-xl bg-slate-900 px-5 py-3 text-sm font-bold text-white shadow hover:bg-slate-700"
            >
              <I name={kopya ? "check" : "copy"} size={16} />
              {kopya ? t("pwa_inapp_kopyalandi") : t("pwa_inapp_kopyala")}
            </button>
          </>
        ) : null}

        {tur === "menu" ? (
          <>
            <p className="mt-1 text-xs leading-relaxed text-slate-600">
              {androidMi() ? t("pwa_android_menu") : t("pwa_pc")}
            </p>
            <p className="mt-2 text-xs text-slate-500">{t("pwa_menu")}</p>
          </>
        ) : null}

        {sonuc ? <p className="mt-2 text-xs text-slate-600">{sonuc}</p> : null}

        <button type="button" onClick={onClose} className="mt-3 rounded-lg px-4 py-2 text-sm text-slate-600 hover:text-slate-900">
          {t("common_close")}
        </button>
      </div>
    </div>
  );
}

/* ------------------------------- Ana sayfa düğmesi ------------------------------- */

/**
 * Ana sayfadaki "Uygulamayı Yükle" düğmesi.
 * - Kurulu cihazda render edilmez (buton kaybolur).
 * - Davet varsa tek dokunuşla gerçek kurulum penceresi açılır.
 * - Davet/cihaz durumuna göre iOS rehberi, Safari önerisi veya menü rehberi gösterilir.
 */
export function PwaAnaKur() {
  const { t } = useT();
  const { olay, kurulu, kur } = usePwaAna();
  const [rehber, setRehber] = useState<RehberTur | null>(null);
  const [sonuc, setSonuc] = useState<string | null>(null);

  if (kurulu) return null;

  async function tikla() {
    // Uygulama içi tarayıcı (WhatsApp/IG/FB...): native kurulum çalışmaz → yönlendir + kopyala.
    if (uygulamainmi()) {
      setRehber("inapp");
      return;
    }
    if (olay) {
      // GERÇEK Android/masaüstü kurulum penceresi.
      const s = await kur();
      if (s === "ok") {
        // Kurulum tamam → uygulamaya git (uygulama içi akış; oturum yoksa girişe döner).
        window.location.href = "/app";
        return;
      }
      // Reddedildi: buton görünür kalır, menü rehberiyle tekrar denenebilir.
      setSonuc(t("pwa_iptal"));
      setRehber("menu");
      return;
    }
    if (iosMuGenis()) {
      // iOS'ta native davet olmaz: Safari ise görsel rehber, değilse Safari'ye geçiş önerisi.
      setRehber(safariMi() ? "ios" : "iosUyari");
      return;
    }
    // Masaüstü / davet henüz gelmedi: tarayıcı menüsü rehberi.
    setRehber("menu");
  }

  return (
    <>
      {/* data-pwa-kurulum: standalone (kurulu) modda CSS ile ilk boyamada gizlenir → flaşör olmaz. */}
      <span data-pwa-kurulum className="inline-flex flex-col items-center">
        <button
          type="button"
          onClick={() => void tikla()}
          title={t("pwa_ana_kur")}
          className="inline-flex min-h-12 items-center gap-2 rounded-full bg-emerald-600 px-6 py-3 text-sm font-bold text-white shadow-lg shadow-emerald-600/25 ring-1 ring-emerald-400/60 transition hover:bg-emerald-500 active:scale-[0.98]"
        >
          <I name="download" size={17} />
          {t("pwa_ana_kur")}
        </button>
        <span className="mt-1.5 max-w-56 text-center text-[11px] font-medium leading-tight text-slate-500">{t("pwa_ana_kur_alt")}</span>
      </span>

      {rehber ? (
        <KurulumRehber
          tur={rehber}
          sonuc={sonuc}
          onClose={() => {
            setRehber(null);
            setSonuc(null);
          }}
        />
      ) : null}
    </>
  );
}