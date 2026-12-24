/**
 * E-POSTA NORMALİZASYONU — tek pipeline
 * ======================================
 * Kayıt, giriş ve şifre kurtarma akışlarının e-postayı BİREBİR aynı şekilde
 * normalize etmesi zorunludur (tersten gelen "kayıt oldu ama girişte 401"
 * kök nedenlerinden biri: farklı formların byte karşılaştırması).
 *
 * Pipeline (her yerde aynı sıra):
 *   1. trim()        — baştaki/sondaki boşluklar
 *   2. NFC()         — Unicode birleşik form (ü = U+00FC); NFD (u + U+0308)
 *                      ile görsel olarak aynı ama byte farklıdır. Postgres
 *                      normalize ETMEZ; eşitlemezse NFD kaydı NFC sorgusu
 *                      bulamaz → user_not_found → 401.
 *   3. toLowerCase() — büyük/küçük harf farkı
 *
 * Geriye dönük uyumluluk (mevcut hesaplar KIRILMAZ):
 *   - Düzeltme öncesinde kaydedilmiş bazı satırlar NFD formunda olabilir.
 *   - getUserByEmail (src/lib/auth/db.ts) NFC eşleşemezse NFD varyantını da
 *     dener; bulursa satırı NFC'ye YÜKSELTİR (self-heal) ve kullanıcıyı döner.
 *   - Böylece eski NFD hesapları da NFC girişle çalışmaya devam eder.
 */

/** E-postayı standart forma çevirir: trim → NFC → lowercase. */
export function normalizeEmail(email: unknown): string {
  return String(email ?? "").trim().normalize("NFC").toLowerCase();
}

/**
 * Normalize edilmiş (NFC) e-postanın NFD varyantı — yalnızca eski (düzeltme
 * öncesi) NFD kayıtları bulmak için kullanılır. ASCII e-postalarda NFC==NFD
 * olduğundan çağıran taraf bu eşitliği kontrol edip gereksiz sorgu atlar.
 */
export function nfdVariantOf(normalizedEmail: string): string {
  return normalizedEmail.normalize("NFD");
}
