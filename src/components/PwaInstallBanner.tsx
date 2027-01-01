"use client";

import { useEffect, useState } from "react";
import { I } from "./ui-icon";
import { useT } from "@/lib/i18n";
import { usePwaKur } from "./PwaInstallBtn";

/**
 * Android cihazlarda (ve PWA kurulu DEĞİLSE) sayfa altında sabit bir
 * "Uygulamayı İndir" banner'ı gösterir.
 * - beforeinstallprompt (davet) varsa native prompt açar
 * - davet yoksa /app'e yönlendirir (kullanıcı tarayıcı menüsünden kurabilir)
 * - Kullanıcı kapatırsa localStorage ile hatırlanır (7 gün)
 */
export function PwaInstallBanner() {
  const { t } = useT();
  const { davet, kurulu, kur } = usePwaKur();
  const [goster, setGoster] = useState(false);
  const [mounted, setMounted] = useState(false);

  // Sadece client-side'de çalış, Android tespiti ve localStorage kontrolü yap
  useEffect(() => {
    setMounted(true);
    if (typeof window === "undefined") return;

    // Zaten kuruluysa gösterme
    if (kurulu) return;

    // Android tespiti
    const isAndroid = /android/i.test(navigator.userAgent);
    if (!isAndroid) return;

    // Kullanıcı daha önce kapattı mı? (7 gün hatırla)
    const kapandi = localStorage.getItem("pwa-banner-kapandi");
    if (kapandi) {
      const tarih = new Date(kapandi).getTime();
      const simdi = Date.now();
      if (simdi - tarih < 7 * 24 * 60 * 60 * 1000) return; // 7 gün geçmediyse gösterme
    }

    // 2 saniye gecikme ile göster (sayfa yüklendikten sonra)
    const timeout = setTimeout(() => setGoster(true), 2000);
    return () => clearTimeout(timeout);
  }, [kurulu]);

  if (!mounted || !goster || kurulu) return null;

  async function kurVeGit() {
    if (davet) {
      const s = await kur();
      if (s === "ok") {
        window.location.href = "/app";
        return;
      }
    }
    // Davet yoksa veya kullanıcı reddettiyse yine de /app'e git
    window.location.href = "/app";
  }

  function kapat() {
    setGoster(false);
    localStorage.setItem("pwa-banner-kapandi", new Date().toISOString());
  }

  return (
    <div
      className="fixed bottom-0 left-0 right-0 z-50 px-4 pb-4 sm:pb-6 safe-b
                 animate-slide-up"
      role="dialog"
      aria-label={t("install_app")}
    >
      <div className="mx-auto max-w-xl rounded-2xl bg-white shadow-2xl ring-1 ring-slate-200 overflow-hidden">
        <div className="flex items-center justify-between gap-3 p-4 bg-emerald-600 text-white">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-full bg-white/20">
              <I name="download" size={20} />
            </div>
            <div>
              <p className="font-semibold text-base">{t("pwa_baslik")}</p>
              <p className="text-xs opacity-90">{t("pwa_tek")}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={kapat}
            aria-label={t("common_close")}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-white/20 text-sm hover:bg-white/30"
          >
            <I name="close" size={16} />
          </button>
        </div>
        <div className="p-4 flex items-center gap-3">
          <button
            type="button"
            onClick={kurVeGit}
            className="flex-1 flex items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-3 text-sm font-semibold text-white shadow hover:bg-emerald-500 active:scale-[0.98]"
          >
            <I name="download" size={16} /> {t("install_app")}
          </button>
          <a
            href="/app"
            className="flex h-11 items-center justify-center gap-2 shrink-0 rounded-xl border border-slate-300 bg-white px-4 text-sm font-semibold text-slate-700 hover:bg-slate-50"
          >
            {t("land_open")}
          </a>
        </div>
      </div>
    </div>
  );
}