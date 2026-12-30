/**
 * ABONELİK / ÜCRETSİZ DENEME — SAF MANTIK (DB/DOM bağımlılığı yok).
 * ==================================================================
 * Model:
 *  - Her hesap kayıt anından DENEME_GUN gün ÜCRETSİZ DENER (tam erişim).
 *  - Süre bitince plan='pro' değilse hesap KİLİTLENİR:
 *      · Sunucu: resolveDb → 402 gate (tüm veri API'leri), requireAppUser → /app
 *      · Arayüz: /app → KilitEkrani (Polar ödeme), /hesabim AÇIK kalır (yükseltme/iptal)
 *  - Polar webhook'u (order.paid / subscription.active / subscription.uncanceled)
 *    plan='pro' yazar; subscription.revoked / order.refunded plan='free' döner.
 *  - Yöneticiler (role='admin') kilitten MUAFtır.
 *
 * GÜVENLİ TARAF (fail-safe): trialEndsAt kolonu henüz yoksa/bozuksa KİLİTLEME
 * YAPILMAZ — şema geçişinde hiçbir kullanıcı yanlışlıkla dışarıda kalmaz.
 */

/** Ücretsiz deneme süresi (gün). */
export const DENEME_GUN = 7;

const GUN_MS = 24 * 60 * 60 * 1000;

export type AbonelikUser = {
  plan: string;
  role?: string;
  /** Deneme bitişi (users.trial_ends_at). Yok/null = kolon migration öncesi → kilit yok. */
  trialEndsAt?: Date | string | null;
};

/** Yeni kayıt için deneme bitişi tarihi (kayıt anı + 7 gün). */
export function denemeBitisi(now: Date = new Date()): Date {
  return new Date(now.getTime() + DENEME_GUN * GUN_MS);
}

/**
 * Kalan deneme günü (yukarı yuvarlanır; bitmişse NEGATİF).
 * Pro → çok büyük sayı (KilitEkrani/ProBanner eşikleri bunu görmez).
 * trialEndsAt yoksa cömert varsayılan: DENEME_GUN.
 */
export function trialGunKalan(user: AbonelikUser, now: Date = new Date()): number {
  if (user.plan === "pro") return Number.MAX_SAFE_INTEGER;
  const t = user.trialEndsAt ? new Date(user.trialEndsAt).getTime() : 0;
  if (!Number.isFinite(t) || t <= 0) return DENEME_GUN;
  return Math.ceil((t - now.getTime()) / GUN_MS);
}

/**
 * Hesap kilitli mi? (deneme bitişi geçti VE plan pro değil VE yönetici değil).
 * Veri eksikse (kolon yok/bozuk) ASLA kilitleme — fail-safe.
 */
export function abonelikKilitli(user: AbonelikUser, now: Date = new Date()): boolean {
  if (user.plan === "pro") return false;
  if (user.role === "admin") return false;
  const t = user.trialEndsAt ? new Date(user.trialEndsAt).getTime() : 0;
  if (!Number.isFinite(t) || t <= 0) return false;
  return now.getTime() > t;
}