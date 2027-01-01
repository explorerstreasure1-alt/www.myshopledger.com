"use client";

import { useEffect } from "react";

/**
 * Service Worker'ı TÜM sayfalarda kaydeden görünmez bileşen (kök layout'a konur).
 *
 * GÜVENLİK: public/sw.js bilerek ÖNBELLEKSİZDİR — muhasebe kayıtları, oturum
 * bilgisi ve kullanıcı verileri diske asla kopyalanmaz, her istek doğrudan ağa
 * gider. Bu bileşen yalnızca kayıt yapar; önbelleğe hiçbir şey yazılmaz.
 *
 * Neden gerekli? beforeinstallprompt olayının tetiklenebilmesi için manifest +
 * service worker'ın o sayfada hazır olması gerekir. SW daha önce yalnızca
 * /app içinde kaydediliyordu; ana sayfa (/) kayıt olmadığı için orada kurulum
 * daveti hiç üretilmiyordu. Kayıt her sayfada yapıldığından davet artık
 * ana sayfada da çalışır.
 *
 * Davet erken gelir (React mount olmadan) kaçabilir: burada yakalanıp
 * window.__pwaKurDavet altında bekletilir ve "tailor-pwa-kur-davet" olayı
 * ile canlı dinleyicilere iletilir. Böylece hangi bileşen ne zaman mount
 * olursa olsun davet kaybolmaz.
 */
export function PwaKayit() {
  useEffect(() => {
    if (typeof navigator === "undefined" || !("serviceWorker" in navigator)) return;
    // Service worker yalnızca güvenli bağlamda (HTTPS veya localhost) kayıtlı olur.
    const gvenli =
      location.protocol === "https:" ||
      ["localhost", "127.0.0.1", "[::1]"].includes(location.hostname);
    if (!gvenli) return;

    const davet = (e: Event) => {
      e.preventDefault(); // Tarayıcının kendi mini bilgi çubuğunu sustur; kendi düğmemiz tetikler.
      (window as unknown as { __pwaKurDavet?: Event }).__pwaKurDavet = e;
      try {
        window.dispatchEvent(new CustomEvent("tailor-pwa-kur-davet", { detail: e }));
      } catch {
        /* yoksay */
      }
    };
    window.addEventListener("beforeinstallprompt", davet);

    navigator.serviceWorker.register("/sw.js").catch(() => undefined);

    return () => window.removeEventListener("beforeinstallprompt", davet);
  }, []);

  return null;
}