import { globalDicts } from "./i18n-dict";

/**
 * SUNUCU TARAFI DIL ÇÖZÜMLEME (talimat PHASE 4)
 * ===============================================
 * İstemci dili localStorage'da taşınır; SUNUCUDA render edilen hata/kilit
 * kartları onu göremez. Çözüm: Accept-Language başlığı → desteklenen dil →
 * globalDicts üzerinden çeviri. Böylece "Veritabanı gerekli", "Fiş
 * yüklenemedi" gibi sistem metinleri de yabancı arayüzde Türkçe SIZMAZ.
 *
 * Not: i18n.ts "use client" olduğundan `t` oradan sunucuda kullanılamaz;
 * saf sözlük modülü i18n-dict.ts doğrudan kullanılır (aynı çeviriler).
 */

export type SunucuDil = keyof typeof globalDicts;

const DESTEK: Record<string, SunucuDil> = {
  tr: "tr",
  en: "en",
  de: "de",
  fr: "fr",
  es: "es",
  ar: "ar",
  ru: "ru",
};

/** Accept-Language başlığından desteklenen ilk dili çözer; hiçbiri yoksa English. */
export function sunucuDili(headers: Headers): SunucuDil {
  const al = String(headers.get("accept-language") || "").toLowerCase();
  for (const par of al.split(",")) {
    const kod = par.split(";")[0].trim().slice(0, 2);
    const dil = DESTEK[kod];
    if (dil) return dil;
  }
  return "en";
}

/** Sunucu tarafı çeviri: eksik anahtarda English'e, o da yoksa anahtarın kendisine düşer. */
export function sunucuT(dil: SunucuDil, key: string): string {
  return globalDicts[dil]?.[key] ?? globalDicts.en?.[key] ?? key;
}