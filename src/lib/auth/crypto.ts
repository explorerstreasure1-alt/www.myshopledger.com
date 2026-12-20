import argon2 from "argon2";
import { createHash, randomFillSync, randomInt, randomUUID } from "crypto";

/** Şifreyi Argon2id ile güvenli bir şekilde hash'ler. */
export async function hashPassword(password: string): Promise<string> {
  return argon2.hash(password, { type: argon2.argon2id, memoryCost: 65536, timeCost: 3, parallelism: 4 });
}

/** Girilen şifreyi veritabanındaki hash ile karşılaştırır. */
export async function verifyPassword(password: string, hash: string): Promise<boolean> {
  try {
    return await argon2.verify(hash, password);
  } catch {
    return false;
  }
}

/**
 * 6 haneli rastgele kurtarma PIN'i üretir.
 * Kriptografik güvenli rastgele sayı üreteci kullanılır (Math.random DEĞİL).
 */
export function generateRecoveryPin(): string {
  let pin = "";
  for (let i = 0; i < 6; i++) pin += randomInt(0, 10).toString();
  return pin;
}

/**
 * Yönetici kurtarma kodu üretir: kullanıcı tarafından kolayca yazılabilecek,
 * karıştırılabilecek karakterler (I, L, O, U, 0, 1) çıkarılmış 12 karakter.
 * Örnek: "K7M3-XR8P-Q2VN" (gösterim için tireli, saklarken tiresiz normalize edilir).
 */
const KOD_ALFABESI = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
export function generateRecoveryCode(): string {
  const chars: string[] = [];
  for (let i = 0; i < 12; i++) chars.push(KOD_ALFABESI[randomInt(0, KOD_ALFABESI.length)]);
  const flat = chars.join("");
  return `${flat.slice(0, 4)}-${flat.slice(4, 8)}-${flat.slice(8, 12)}`;
}

/** Kurtarma kodunu normalize eder: büyük harf, sadece alfanümerik (tire/boşluk yok). */
export function normalizeRecoveryCode(code: string): string {
  return String(code || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
}

/** Güvenli rastgele token üretir (url-safe base64). E-posta doğrulama ve sıfırlama bağlantıları için. */
export function generateToken(length = 32): string {
  const bytes = new Uint8Array(length);
  randomFillSync(bytes);
  return Buffer.from(bytes).toString("base64url");
}

/** Hassas token'ları (oturum, doğrulama, sıfırlama, kurtarma kodu) DB'de saklarken SHA-256 ile hash'ler. */
export function hashToken(token: string): string {
  return createHash("sha256").update(token).digest("hex");
}

/** Oturum token'ını veritabanında saklamak için SHA-256 hash'ler (token sızıntısında oturum çalınmasın). */
export const hashSessionToken = hashToken;

/** Tahmin edilemeyen oturum token'ı üretir (48 bayt, kriptografik güvenli). */
export function generateSessionToken(): string {
  return randomUUID().replace(/-/g, "") + randomUUID().replace(/-/g, "");
}