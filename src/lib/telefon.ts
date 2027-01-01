import { parsePhoneNumberFromString } from "libphonenumber-js";

/**
 * TELEFON — E.164 NORMALİZASYONU (talimat PHASE 12 §1 + PHASE 5)
 * ==============================================================
 * Kural: TEK numara = TEK hesap. Eşsizlik, numaraların standart
 * E.164形式ine ("/+[1-9][0-9]{7,14}") indirgenmesiyle DENETLENİR —
 * "0552 123 45 67", "(552) 123 45 67" ve "+905521234567" AYNI anahtara
 * düşer; biçim tutarsızlığından kaynaklı çift hesap imkânsızlaşır.
 *
 * libphonenumber-js KULLANILIR (projenin mevcut bağımlılığı — yeni paket
 * yok; wa-mesaj.ts de aynı kütüphaneyle wa.me numaralarını doğruluyor).
 *
 * Ayrıştırma sırası:
 *  1. "+..." ile başlıyorsa → ULKE VARSAYILANI OLMADAN uluslararası çözümle.
 *  2. Değilse → verilen ülke koduyla (kayıttaki ülke seçimi; varsayılan TR —
 *     mevcut kullanıcı tabanı) yerel biçim çözümle.
 *  3. İkisi de başarısızsa boş string döner (çağıran 400 verir).
 * Geçersiz/eksik numara ASLA yazılmaz: boş e164, benzersiz indeksin DIŞINDADIR.
 */

/** Ham numarayı E.164'e indirger; çözülemez/geçersizse "" döner. */
export function normalizeTelefonE164(raw: unknown, ulke?: string): string {
  const s = String(raw ?? "").trim();
  if (!s) return "";
  try {
    const p = s.startsWith("+")
      ? parsePhoneNumberFromString(s)
      : parsePhoneNumberFromString(s, (ulke || "TR") as Parameters<typeof parsePhoneNumberFromString>[1]);
    if (p?.isValid()) return p.number;
    // Yerel çözüm başarısızsa uluslararası denge (ör. "+98..." yazmayı unutmuş kullanıcı)
    const p2 = parsePhoneNumberFromString(s);
    if (p2?.isValid()) return p2.number;
    return "";
  } catch {
    return "";
  }
}

/** E.164 biçimi doğrula (indeks/yazım öncesi son kontrol). */
export function telefonE164GecerliMi(e164: string): boolean {
  return /^\+[1-9]\d{7,14}$/.test(String(e164 || ""));
}