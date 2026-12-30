"use client";

import { useEffect } from "react";
import { LOCALES, setLocale } from "@/lib/i18n";
import { ulkeDili } from "@/lib/ulkeler";

/**
 * AKILLI DIL TESPİTİ — İSTEMCİ BAŞLANGICI (talimat PHASE 2/3)
 * =============================================================
 * Dil öncelik zinciri (PHASE 3):
 *   1) Kullanıcının AÇIK seçimi / kayıtlı tercihi ("tailor-locale") → dokunulmaz
 *   2) Tarayıcı/cihaz dili (destekleniyorsa) → getLocale() zaten uygular, dokunmayız
 *   3) IP ülke tespiti (/api/dil-detekti → Vercel header'ı) → desteklenen dil
 *      varsa UYGULA + KAYDET (bir cihazda bir kez; sonra tekrar istek atılmaz)
 *   4) English fallback
 *
 * Güvenlik/performans ilkeleri:
 *  - Erişim için ASLA zorunlu değil: her hata sessizce yutulur (uygulama açılır).
 *  - Kayıtlı tercih varsa HİÇBİR zaman otomatik değişmez ("her girişte dili
 *    değiştirme" yasağı); tespit sonucu kalıcılaştırılır.
 *  - Tek istek, önbellekli endpoint; çok dilli ülkelerde (CH/BE/CA...) tarayıcı
 *    dili ikinci sinyal olarak zaten 2. adımda kazandı.
 *  - Render edilmesi null (görünmez); yalnızca mount'ta çalışır.
 */
export function DilTespiti() {
  useEffect(() => {
    let iptal = false;
    void (async () => {
      try {
        if (typeof window === "undefined") return;
        // 1) Kayıtlı tercih var mı? (açık seçim dahil) → otomatik tespiti ASLA yapma
        if (window.localStorage.getItem("tailor-locale")) return;
        // 2) Tarayıcı/cihaz dili desteklenen dillerde mi? (getLocale bunu her okumada
        //    uyguluyor; biz sadece "tarayıcı sinyali yok mu" diye bakıyoruz)
        const desteklenen = new Set<string>(LOCALES.map((l) => l.code));
        const nav = String(window.navigator?.language || "").toLowerCase();
        const tarayiciKod = nav.split("-")[0].split("_")[0];
        if (desteklenen.has(tarayiciKod)) return; // tarayıcı dili yeterli (zaten uygulanıyor)
        // 3) IP ülke sinyali (tek istek; endpoint önbellekli)
        const r = await fetch("/api/dil-detekti", { cache: "no-store" });
        if (!r.ok || iptal) return;
        const j = (await r.json()) as { country?: string | null };
        if (iptal || !j.country) return; // ülke çözülemedi (VPN/yok) → 4) en (zaten varsayılan)
        const dil = ulkeDili(j.country);
        // 4) Desteklenen dil ya da English fallback — KALICILASTIR (bir daha sorma)
        setLocale(dil ?? "en");
      } catch {
        /* sessiz: dil tespiti erişimi ASLA engellemez */
      }
    })();
    return () => {
      iptal = true;
    };
  }, []);
  return null;
}