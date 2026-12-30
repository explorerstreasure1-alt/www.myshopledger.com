import type { Kategori } from "./types";

export function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export function toISODate(d: Date = new Date()): string {
  return `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
}

export function parseISODate(iso: string): Date {
  const [y, m, d] = iso.split("-").map(Number);
  // FIX #10: Reject incomplete/malformed dates instead of defaulting missing parts to 1.
  if (!iso.match(/^\d{4}-\d{2}-\d{2}$/) || Number.isNaN(y) || Number.isNaN(m) || Number.isNaN(d)) {
    return new Date(NaN);
  }
  return new Date(y, (m || 1) - 1, d || 1);
}

export function addDays(iso: string, days: number): string {
  const d = parseISODate(iso);
  d.setDate(d.getDate() + days);
  return toISODate(d);
}

export function addMonths(iso: string, months: number): string {
  const d = parseISODate(iso);
  d.setMonth(d.getMonth() + months);
  return toISODate(d);
}

export function formatDate(iso: string, intl = "tr-TR"): string {
  if (!iso) return "";
  try {
    const d = parseISODate(iso);
    if (intl.startsWith("tr")) {
      const [y, m, dd] = iso.split("-");
      if (!y || !m || !dd) return iso;
      return `${dd}.${m}.${y}`;
    }
    return d.toLocaleDateString(intl, { year: "numeric", month: "2-digit", day: "2-digit" });
  } catch {
    return iso;
  }
}

export function formatTRDate(iso: string): string {
  return formatDate(iso, "tr-TR");
}

export function formatDateLong(iso: string, intl = "tr-TR"): string {
  const d = parseISODate(iso);
  return d.toLocaleDateString(intl, {
    weekday: "long",
    year: "numeric",
    month: "long",
    day: "numeric",
  });
}

export function formatTRDateLong(iso: string): string {
  return formatDateLong(iso, "tr-TR");
}

export function monthLabel(year: number, month: number, intl = "tr-TR"): string {
  const d = new Date(year, month - 1, 1);
  return d.toLocaleDateString(intl, { month: "long", year: "numeric" });
}

export function monthPrefix(year: number, month: number): string {
  return `${year}-${pad2(month)}`;
}

export function formatMoneyLocale(value: number, intl = "tr-TR", currency = "TRY", withSymbol = true): string {
  const v = Number.isFinite(value) ? value : 0;
  if (!withSymbol) {
    return new Intl.NumberFormat(intl, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(v);
  }
  try {
    return new Intl.NumberFormat(intl, {
      style: "currency",
      currency,
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(v);
  } catch {
    const formatted = new Intl.NumberFormat(intl, {
      minimumFractionDigits: 2,
      maximumFractionDigits: 2,
    }).format(v);
    return `${formatted} ${currency}`;
  }
}

export function formatMoney(value: number, withSymbol = true): string {
  const formatted = new Intl.NumberFormat("tr-TR", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(Number.isFinite(value) ? value : 0);
  return withSymbol ? `${formatted} ₺` : formatted;
}

export function formatMoneySignedLocale(value: number, intl = "tr-TR", currency = "TRY"): string {
  const abs = formatMoneyLocale(Math.abs(value), intl, currency);
  if (value > 0) return `+${abs}`;
  if (value < 0) return `−${abs}`;
  return abs;
}

export function formatMoneySigned(value: number): string {
  const abs = formatMoney(Math.abs(value));
  if (value > 0) return `+${abs}`;
  if (value < 0) return `−${abs}`;
  return abs;
}

export function parseTurkishNumber(raw: string): number | null {
  return parseSayi(raw);
}

export function trLower(s: string): string {
  return s.replace(/İ/g, "i").replace(/I/g, "ı").toLowerCase();
}

/** Terzi dükkânında sık geçen sözcüklerin doğru yazımı (sesli yazım hataları için). */
const ACIKLAMA_SOZLUK: Array<[RegExp, string]> = [
  [/\bfermar\b/gi, "fermuar"],
  [/\bpaca\b/gi, "paça"],
  [/\babi\b/gi, "abiye"],
  [/\bhapiye\b/gi, "abiye"],
  [/\babıye\b/gi, "abiye"],
  [/\byikama\b/gi, "yıkama"],
  [/\bütü\b/gi, "ütü"],
  [/\bkurutemizleme\b/gi, "kuru temizleme"],
  [/\bkisaltma\b/gi, "kısaltma"],
  [/\btadılat\b/gi, "tadilat"],
  [/\bdikis\b/gi, "dikiş"],
  [/\bdikimi\b/gi, "dikimi"],
  [/\bkumas\b/gi, "kumaş"],
  [/\bcicek\b/gi, "çiçek"],
  [/\bgomlek\b/gi, "gömlek"],
  [/\bpantolon\b/gi, "pantolon"],
  [/\betek\b/gi, "etek"],
  [/\bceket\b/gi, "ceket"],
  [/\bperde\b/gi, "perde"],
  [/\bgelinlik\b/gi, "gelinlik"],
  [/\bdamatlık\b/gi, "damatlık"],
];

/**
 * Açıklamayı Excel'e yakışır hale getirir: boşlukları toparlar, bilinen
 * yazım yanlışlarını düzeltir, ilk harfi büyütür. Anlam EKLEMEZ.
 */
export function duzeltAciklama(raw: string): string {
  let s = String(raw || "").replace(/\s+/g, " ").trim();
  if (!s) return s;
  for (const [kalip, dogru] of ACIKLAMA_SOZLUK) {
    kalip.lastIndex = 0;
    s = s.replace(kalip, dogru);
  }
  // Cümle düzeni: ilk harf büyük, gerisi küçük (kısaltma/tutar zaten ayıklandı).
  const kucuk = s.replace(/İ/g, "i").replace(/I/g, "ı").toLowerCase();
  return kucuk.charAt(0).toLocaleUpperCase("tr-TR") + kucuk.slice(1);
}

export function num(value: string | number | null | undefined): number {
  if (value == null) return 0;
  if (typeof value === "number") return Number.isFinite(value) ? value : 0;
  const n = parseSayi(value);
  return n == null ? 0 : n;
}

/* ============================================================
   YABANCI ALFABE / RAKAM DESTEĞİ
   Rus (Кириллица) ve Arap kullanıcılar rakamı kendi alfabesiyle
   yazar. JS'in Number() fonksiyonu "٤٥٠" veya "۱۲۳" değerini NaN
   yapar, type="number" alanları da bu karakterleri reddeder.
   Aşağıdaki yardımcılar her alfabeyi ASCII'ye indirger.
   ============================================================ */

/** Arapça-Hindistan rakamları: ٠١٢٣٤٥٦٧٨٩ (U+0660–0669) */
const ARAP_DIGIT = /[٠-٩]/g;
/** Farsça/Urduca genişletilmiş rakamlar: ۰۱۲۳۴۵۶۷۸۹ (U+06F0–06F9) */
const FA_DIGIT = /[۰-۹]/g;
/** Devanagari rakamları: ०१२३४५६७८९ (U+0966–096F) */
const DEV_DIGIT = /[०-९]/g;

/** Arap/Fars ayraçları: ٫ ondalık, ٬ binlik, ۔ ۔ */
const ARAP_SEP = /[٫٬،٬۔]/g;

/** Her alfabeyi Latin rakamlara indirger. Sadece rakam/ayraç dokunur, harf korunur. */
export function toLatinDigits(raw: string): string {
  return String(raw ?? "")
    .replace(ARAP_DIGIT, (c) => String(c.charCodeAt(0) - 0x0660))
    .replace(FA_DIGIT, (c) => String(c.charCodeAt(0) - 0x06f0))
    .replace(DEV_DIGIT, (c) => String(c.charCodeAt(0) - 0x0966));
}

/**
 * Her alfabeden tutarı sayıya çevirir.
 * "٤٥٠٫٥٠" (ar), "۱۲۳" (fa), "1.250,75" (tr/de), "1,250.75" (en) → 450.5 / 123 / 1250.75
 * Ayrıştırılamazsa null döner.
 */
export function parseSayi(raw: string | number | null | undefined): number | null {
  if (raw == null) return null;
  if (typeof raw === "number") return Number.isFinite(raw) ? raw : null;

  let s = toLatinDigits(String(raw))
    .replace(ARAP_SEP, (c) => (c === "٫" ? "." : c === "۔" || c === "٬" || c === "،" ? "," : ""))
    .replace(/\s+/g, "")
    // Para birimi ekleri/semboller temizlenir: ₺ $ € £ ر.س. ﷼ ₽ ₼ ₾ ve alfabe harfleri.
    // Böylece "٥٠٠ ر.س" → "500", "abc" → "" (rakam kalmadığı için null).
    .replace(/[^\d.,-]/g, "")
    .trim();
  if (!/\d/.test(s)) return null;

  const noktaVar = s.includes(".");
  const virgulVar = s.includes(",");

  if (noktaVar && virgulVar) {
    // Sonda gelen ayraç ondalıktır
    if (s.lastIndexOf(",") > s.lastIndexOf(".")) s = s.replace(/\./g, "").replace(",", ".");
    else s = s.replace(/,/g, "");
  } else if (virgulVar) {
    // "1,250" binlik mi ondalık mı? 3 hane = binlik, aksi = ondalık
    if (/^-?\d{1,3}(,\d{3})+$/.test(s)) s = s.replace(/,/g, "");
    else s = s.replace(",", ".");
  } else if (noktaVar && /^-?\d{1,3}(\.\d{3})+$/.test(s)) {
    s = s.replace(/\./g, "");
  }

  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

/** parseSayi + negatif kabul, geçersizde 0. Form gönderiminde güvenli sayı. */
export function sayiVeyaSifir(raw: string | number | null | undefined): number {
  return parseSayi(raw) ?? 0;
}

export function round2(n: number): number {
  // FIX #25: Use toFixed(2) instead of Math.round(n * 100) / 100 to avoid floating-point
  // issues (e.g., 2.005 * 100 === 200.4999... → Math.round gives 200 → 2.00 instead of 2.01).
  return Number(Number.isFinite(n) ? n.toFixed(2) : 0);
}

export const KATEGORI_RENK: Record<Kategori, string> = {
  Rent: "#9a3412",
  Utilities: "#b45309",
  Water: "#1d4ed8",
  Heating: "#7c3aed",
  Home: "#be185d",
  Workshop: "#0f766e",
  Service: "#15803d",
  Groceries: "#c2410c",
  Other: "#334155",
};

export const AYLAR = [
  "ocak",
  "şubat",
  "mart",
  "nisan",
  "mayıs",
  "haziran",
  "temmuz",
  "ağustos",
  "eylül",
  "ekim",
  "kasım",
  "aralık",
];

export function getMonthNames(intl = "tr-TR"): string[] {
  try {
    const fmt = new Intl.DateTimeFormat(intl, { month: "long" });
    return Array.from({ length: 12 }, (_, i) => fmt.format(new Date(2024, i, 1)).toLocaleLowerCase(intl));
  } catch {
    return AYLAR;
  }
}

export function getWeekdayNames(intl = "tr-TR", short = true): string[] {
  try {
    const base = new Date(2024, 0, 1);
    const fmt = new Intl.DateTimeFormat(intl, { weekday: short ? "short" : "long" });
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(base);
      d.setDate(base.getDate() + i);
      return fmt.format(d);
    });
  } catch {
    return ["Pzt", "Sal", "Çar", "Per", "Cum", "Cmt", "Paz"];
  }
}
