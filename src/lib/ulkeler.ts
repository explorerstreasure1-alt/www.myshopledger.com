/**
 * MERKEZİ ÜLKE TABLOSU (talimat: "Keep country-to-language mapping centralized")
 * ==============================================================================
 * İki görev, TEK kaynak:
 *  1) Kayıt ekranındaki ülke/alankodu seçici (uluslararası telefon girişi — PHASE 5)
 *  2) IP ülke → uygulama dili eşlemesi (akıllı dil tespiti — PHASE 2/3)
 *
 * Kural: `dil` YALNIZCA uygulamanın GERÇEKTEN desteklediği dillerden biridir
 * (en, tr, ru, de, fr, es, ar). Desteklenmeyen dilin ana dili olan ülkelerde
 * `dil: null` → zincir English'e düşer (uydurma çeviri YOK).
 * Çok dilli ülkelerde (CH, BE, CA...) IP tek başına karar vermez: tarayıcı dili
 * ikinci sinyal olarak ZATEN önce değerlendirilir (bkz. DilTespiti + i18n getLocale).
 */

export type UygulamaDili = "en" | "tr" | "ru" | "de" | "fr" | "es" | "ar" | "it" | "pt" | "pl" | "nl" | "ro";

export type Ulke = {
  /** ISO 3166-1 alpha-2 */
  kod: string;
  /** Uluslararası alankodu (E.164 öneki) */
  dial: string;
  /** Seçici/ekranda gösterilen ad (nötr Latin yazımı — tüm dillerde okunaklı) */
  ad: string;
  /** Ülkenin uygulama dilimizdeki karşılığı; null = desteklenmiyor → en */
  dil: UygulamaDili | null;
};

export const ULKELER: Ulke[] = [
  { kod: "TR", dial: "+90", ad: "Türkiye", dil: "tr" },
  { kod: "DE", dial: "+49", ad: "Germany", dil: "de" },
  { kod: "AT", dial: "+43", ad: "Austria", dil: "de" },
  { kod: "CH", dial: "+41", ad: "Switzerland", dil: "de" },
  { kod: "GB", dial: "+44", ad: "United Kingdom", dil: "en" },
  { kod: "IE", dial: "+353", ad: "Ireland", dil: "en" },
  { kod: "US", dial: "+1", ad: "United States", dil: "en" },
  { kod: "CA", dial: "+1", ad: "Canada", dil: "fr" },
  { kod: "AU", dial: "+61", ad: "Australia", dil: "en" },
  { kod: "NZ", dial: "+64", ad: "New Zealand", dil: "en" },
  { kod: "FR", dial: "+33", ad: "France", dil: "fr" },
  { kod: "BE", dial: "+32", ad: "Belgium", dil: "nl" },
  { kod: "RU", dial: "+7", ad: "Russia", dil: "ru" },
  { kod: "BY", dial: "+375", ad: "Belarus", dil: "ru" },
  { kod: "KZ", dial: "+7", ad: "Kazakhstan", dil: "ru" },
  { kod: "ES", dial: "+34", ad: "Spain", dil: "es" },
  { kod: "MX", dial: "+52", ad: "Mexico", dil: "es" },
  { kod: "AR", dial: "+54", ad: "Argentina", dil: "es" },
  { kod: "CO", dial: "+57", ad: "Colombia", dil: "es" },
  { kod: "IT", dial: "+39", ad: "Italy", dil: "it" },
  { kod: "NL", dial: "+31", ad: "Netherlands", dil: "nl" },
  { kod: "PL", dial: "+48", ad: "Poland", dil: "pl" },
  { kod: "CZ", dial: "+420", ad: "Czechia", dil: null },
  { kod: "BG", dial: "+359", ad: "Bulgaria", dil: null },
  { kod: "RO", dial: "+40", ad: "Romania", dil: "ro" },
  { kod: "GR", dial: "+30", ad: "Greece", dil: null },
  { kod: "UA", dial: "+380", ad: "Ukraine", dil: null },
  { kod: "AZ", dial: "+994", ad: "Azerbaijan", dil: null },
  { kod: "GE", dial: "+995", ad: "Georgia", dil: null },
  { kod: "UZ", dial: "+999", ad: "Uzbekistan", dil: null },
  { kod: "SA", dial: "+966", ad: "Saudi Arabia", dil: "ar" },
  { kod: "AE", dial: "+971", ad: "United Arab Emirates", dil: "ar" },
  { kod: "EG", dial: "+20", ad: "Egypt", dil: "ar" },
  { kod: "JO", dial: "+962", ad: "Jordan", dil: "ar" },
  { kod: "LB", dial: "+961", ad: "Lebanon", dil: "ar" },
  { kod: "IQ", dial: "+964", ad: "Iraq", dil: "ar" },
  { kod: "MA", dial: "+212", ad: "Morocco", dil: "ar" },
  { kod: "DZ", dial: "+213", ad: "Algeria", dil: "ar" },
  { kod: "TN", dial: "+216", ad: "Tunisia", dil: "ar" },
  { kod: "IR", dial: "+98", ad: "Iran", dil: null },
  { kod: "NG", dial: "+234", ad: "Nigeria", dil: "en" },
  { kod: "IN", dial: "+91", ad: "India", dil: "en" },
  { kod: "PK", dial: "+92", ad: "Pakistan", dil: "en" },
  { kod: "PT", dial: "+351", ad: "Portugal", dil: "pt" },
  { kod: "BR", dial: "+55", ad: "Brazil", dil: "pt" },
  { kod: "AO", dial: "+244", ad: "Angola", dil: "pt" },
  { kod: "MZ", dial: "+258", ad: "Mozambique", dil: "pt" },
];

/** Ülke kodundan uygulama dili (desteklenmiyorsa null → çağıran en'e düşer). */
export function ulkeDili(kod: unknown): UygulamaDili | null {
  const k = String(kod ?? "").trim().toUpperCase();
  return ULKELER.find((u) => u.kod === k)?.dil ?? null;
}

/** Kayıt seçicisi için: listede yoksa null (kullanıcı "+..." ile uluslararası yazabilir). */
export function ulkeKodBul(kod: unknown): Ulke | null {
  const k = String(kod ?? "").trim().toUpperCase();
  return ULKELER.find((u) => u.kod === k) ?? null;
}