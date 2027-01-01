import { and, desc, eq, gt, isNull, like, lt, ne, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  users,
  userSessions,
  recoveryPins,
  passwordResetTokens,
  adminRecoveryTokens,
  loginAttempts,
  accountLockouts,
  securityAuditLogs,
} from "@/db/schema";
import { ensureAuthTables } from "./ensure-tables";
import { generateRecoveryPin, hashPassword, pinUniqueKey } from "./crypto";
import { normalizeEmail, nfdVariantOf } from "./normalize";
import { denemeBitisi } from "@/lib/abonelik";

/** Veritabanı yoksa (DATABASE_URL tanımlanmamış) hata fırlatır. Neon gerekli. */
async function requireDb() {
  if (!db) {
    throw new Error("DATABASE_URL is not configured. Neon PostgreSQL is required for auth.");
  }
  // Tablolar yoksa idempotent oluştur (ilk kullanımda bir kez)
  await ensureAuthTables();
  return db;
}

/**
 * PostgreSQL unique ihlali mi (kod 23505)? İhlal edilen kısıt/indeks adını döner.
 * ÖNEMLİ: drizzle (0.45+) ham pg hatasını DrizzleQueryError ile sarar; orijinal
 * `.code`/`.constraint` alanları `.cause` zincirindededir. Bu yüzden zincir
 * boyunca ilerlenir (err → err.cause → …).
 */
function uniqueViolationConstraint(err: unknown): string | null {
  const seen = new Set<unknown>();
  let cur: unknown = err;
  for (let i = 0; i < 6 && cur && typeof cur === "object" && !seen.has(cur); i++) {
    seen.add(cur);
    const e = cur as { code?: string; constraint?: string; cause?: unknown };
    if (e.code === "23505") return e.constraint ?? null;
    cur = e.cause;
  }
  return null;
}

/** recovery_pins.pin_unique_key üzerindeki UNIQUE indeks adı (bkz. ensure-tables.ts). */
const PIN_UNIQUE_INDEX = "recovery_pins_pin_unique_key_uq";
/** users.email üzerindeki unique kısıt adı (DDL: "email text not null unique"). */
const USERS_EMAIL_CONSTRAINT = "users_email_key";

/** PIN üretiminde çakışma deneme sayısı (1M kombinasyonda pratikte tek deneme yeter). */
const PIN_MAX_DENEME = 12;

export const authDb = {
  // ---------- Users ----------
  /**
   * E-posta ile kullanıcı bulma — TEK doğrulama noktası (login/register/forgot).
   * Normalizasyon: trim → NFC → lowercase (bkz. src/lib/auth/normalize.ts).
   * NFC eşleşemezse NFD varyantını da dener: düzeltme öncesinden NFD formatta
   * kalmış eski satırlar bulunur ve NFC'ye YÜKSELTİLİR (self-heal) — böylece
   * eski hesaplar kırılmadan tek forma geçilir. ASCII e-postalarda NFD==NFC
   * olduğundan ikinci sorgu hiç çalışmaz.
   */
  async getUserByEmail(email: string) {
    await requireDb();
    const normalized = normalizeEmail(email);
    const rows = await db!.select().from(users).where(eq(users.email, normalized)).limit(1);
    if (rows[0]) return rows[0];

    const nfd = nfdVariantOf(normalized);
    if (nfd === normalized) return null; // ASCII: varyant yok
    const legacy = await db!.select().from(users).where(eq(users.email, nfd)).limit(1);
    if (!legacy[0]) return null;
    await this.upgradeEmailToNormalized(legacy[0].id, normalized);
    return legacy[0];
  },

  /**
   * Eski NFD formattaki e-postayı NFC'ye yükseltir (self-heal).
   * NFC forma çakışan BAŞKA satır varsa yükseltme ATLANIR (unique koruma);
   * hata halinde giriş akışı asla bozulmaz.
   */
  async upgradeEmailToNormalized(userId: string, normalizedEmail: string) {
    try {
      const conflict = await db!
        .select({ id: users.id })
        .from(users)
        .where(and(eq(users.email, normalizedEmail)))
        .limit(1);
      if (conflict[0]) return;
      await db!
        .update(users)
        .set({ email: normalizedEmail, updatedAt: new Date() })
        .where(eq(users.id, userId));
    } catch {
      /* yükseltme başarısız olsa bile login akışı devam eder (NFD fallback her zaman çalışır) */
    }
  },

  async getUserById(id: string) {
    await requireDb();
    const rows = await db!.select().from(users).where(eq(users.id, id)).limit(1);
    return rows[0] ?? null;
  },

  /**
   * KULLANICI + BENZERSİZ 6 HANELİ PIN — TEK TRANSACTION (talimat §3).
   * ==================================================================
   * - Kullanıcı ve PIN kaydı AYNI transaction içinde yazılır: PIN üretimi
   *   başarısız olursa hesabsız/PIN'siz kullanıcı KALMAZ (rollback).
   * - PIN benzersizliği DB seviyesindedir: pin_unique_key (HMAC) üzerindeki
   *   UNIQUE indeks, eşzamanlı kayıtlarda bile aynı PIN'in iki hesaba atanmasını
   *   kesin olarak engeller (yarış koşulu korumalı).
   * - Çakışma (23505) oluşursa YENİ PIN üretilip yeniden denenir; her deneme
   *   taze bir transaction'dır. MAX deneme sonra hata fırlatılır (fail-closed).
   * - E-posta çakışması → { emailExists: true } döner (çağıran rota bunu
   *   mevcut hesapla AYNI şablon yanıta çevirir; hesap varlığı sızmaz).
   *
   * NOT: E-posta doğrulama sistemi kaldırıldığı için hesap doğrudan aktif
   * oluşturulur (emailVerified: true) — kullanıcı kayıt sonrası hemen giriş yapabilir.
   */
  async createUserWithPin(input: {
    ad: string;
    soyad: string;
    telefon: string;
    /** E.164 normalize numara ("+90...") — TEK numara = TEK hesap anahtarı (PHASE 12 §1). */
    telefonE164?: string;
    email: string;
    passwordHash: string;
    gizliIconId: string;
    role?: string;
  }): Promise<{ user: typeof users.$inferSelect; pin: string } | { emailExists: true } | { phoneExists: true }> {
    await requireDb();

    // Önce açık varlık kontrolü (NFD fallback'li): düzeltme öncesinden NFD formatta
    // kalmış eski satırla NFC yeni satırı ÇAKIŞMAZ (byte farklı) — kontrol olmazsa
    // aynı posta kutusu için iki kimlik oluşabilir. Yarışlar UNIQUE kısıtıyla korunur.
    const mevcut = await this.getUserByEmail(input.email);
    if (mevcut) return { emailExists: true };

    // TELEFON benzersizliği (PHASE 12 §1) — app-katmanı ön kontrol: aynı E.164
    // numara başka bir hesapta varsa ikinci hesap YARATILMAZ. DB'deki kısmi
    // unique indeks yarış koşullarını da kapatır (23505 → phoneExists).
    const telE164 = String(input.telefonE164 ?? "").trim();
    if (telE164) {
      const telVar = await db!
        .select({ id: users.id })
        .from(users)
        .where(eq(users.telefonE164, telE164))
        .limit(1);
      if (telVar[0]) return { phoneExists: true };
    }

    const emailNormalized = normalizeEmail(input.email);
    for (let deneme = 0; deneme < PIN_MAX_DENEME; deneme++) {
      const pin = generateRecoveryPin();
      const pinHash = await hashPassword(pin);
      const uniqueKey = pinUniqueKey(pin); // AUTH_SECRET/PIN_HMAC_SECRET yoksa throw (fail-closed)
      try {
        const user = await db!.transaction(async (tx) => {
          const [u] = await tx
            .insert(users)
            .values({
              ad: input.ad,
              soyad: input.soyad,
              telefon: input.telefon,
              telefonE164: telE164,
              email: emailNormalized,
              passwordHash: input.passwordHash,
              gizliIconId: input.gizliIconId,
              emailVerified: true,
              role: input.role ?? "user",
              plan: "free",
              status: "active",
              // Ücretsiz deneme: kayıt anı + 7 gün (bkz. src/lib/abonelik.ts).
              trialEndsAt: denemeBitisi(),
            })
            .returning();
          await tx.insert(recoveryPins).values({
            userId: u.id,
            pinHash,
            pinUniqueKey: uniqueKey,
          });
          return u;
        });
        return { user, pin };
      } catch (err) {
        const constraint = uniqueViolationConstraint(err);
        if (constraint === PIN_UNIQUE_INDEX) {
          // PIN başka bir hesapta zaten var → YENİ PIN üret ve tekrar dene (eşzamanlılık güvenliği)
          continue;
        }
        if (constraint === USERS_EMAIL_CONSTRAINT) {
          // Eşzamanlı kayıtta e-posta çakışması → mevcut hesap şablonu
          return { emailExists: true };
        }
        if (constraint === "users_telefon_e164_uidx") {
          // Eşzamanlı kayıtta TELEFON çakışması (yarış koşulu korumalı) →
          // ikinci hesap YARATILMAZ; çağıran genel şablonu çevirir.
          return { phoneExists: true };
        }
        throw err;
      }
    }
    // 12 denemede bile benzersiz PIN üretilemedi (pratikte imkânsız) — PIN'siz hesap YARATMA
    throw new Error("pin_generation_failed");
  },

  /**
   * TELEFON DEĞİŞTİRME (talimat PHASE 12 §5) — oturumlu + şifre doğrulamalı akış
   * için tek geçiş noktası. Güvenlik kuralları:
   *  - Yeni numara E.164 olmalı ve BAŞKA bir hesaba ait OLMAMALI (yarış dahil:
   *    partial unique indeks + ön kontrol; 23505 → "phone_exists").
   *  - Hesap geçmişi/abonelik kayıtları AYNEN korunur (yalnızca telefon alanları).
   *  - Başkasının numarasınıgirerek hesap ELE GEÇİRİLEMEZ: rota önce mevcut
   *    şifreyi doğrular (bkz. /api/auth/change-phone).
   */
  async updateTelefon(id: string, telefon: string, telefonE164: string): Promise<{ ok: true } | { phoneExists: true }> {
    await requireDb();
    const mevcut = await db!
      .select({ id: users.id })
      .from(users)
      .where(and(eq(users.telefonE164, telefonE164), ne(users.id, id)))
      .limit(1);
    if (mevcut[0]) return { phoneExists: true };
    try {
      await db!
        .update(users)
        .set({ telefon, telefonE164, updatedAt: new Date() })
        .where(eq(users.id, id));
      return { ok: true };
    } catch (err) {
      const constraint = uniqueViolationConstraint(err);
      if (constraint === "users_telefon_e164_uidx") return { phoneExists: true };
      throw err;
    }
  },

  async updateUser(id: string, patch: Partial<{
    emailVerified: boolean;
    role: string;
    status: string;
    plan: string;
    /** İşletme faaliyet alanı (sektör): terzi | kuru_temizleme | teknik_servis | ayakkabi */
    sector: string | null;
    lockedUntil: Date | null;
    failedLoginAttempts: number;
    lastLoginAt: Date | null;
    passwordHash: string;
  }>) {
    await requireDb();
    const rows = await db!
      .update(users)
      .set({ ...patch, updatedAt: new Date() })
      .where(eq(users.id, id))
      .returning();
    return rows[0] ?? null;
  },

  /**
   * KULLANICIYI KALICI SİL (GDPR "unutmama/silme hakkı").
   * ÖNEMLI: önce iş verisi ve oturum vb. temizlenmelidir (bkz. deleteAllUserData
   * + delete-account rotası). users.id üzerindeki FK'ler (user_sessions,
   * recovery_pins, password_reset_tokens, admin_recovery_tokens, account_lockouts)
   * ON DELETE CASCADE ile otomatik silinir; security_audit_logs SET NULL olur.
   */
  async deleteUser(id: string): Promise<boolean> {
    await requireDb();
    const r = await db!.delete(users).where(eq(users.id, id)).returning({ id: users.id });
    return r.length > 0;
  },

  async incrementFailedLogin(id: string) {
    await requireDb();
    const rows = await db!
      .update(users)
      .set({ failedLoginAttempts: sql`${users.failedLoginAttempts} + 1` })
      .where(eq(users.id, id))
      .returning({ failedLoginAttempts: users.failedLoginAttempts });
    return rows[0]?.failedLoginAttempts ?? 0;
  },

  async resetFailedLogin(id: string) {
    await requireDb();
    await db!.update(users).set({ failedLoginAttempts: 0, lockedUntil: null }).where(eq(users.id, id));
  },

  // ---------- Sessions (DB tabanlı, geri alınabilir) ----------
  /** token = ham oturum token'ının SHA-256 hash'i. */
  async createSession(userId: string, tokenHash: string, expiresAt: Date, userAgent: string, ipAddress: string) {
    await requireDb();
    const rows = await db!
      .insert(userSessions)
      .values({ userId, token: tokenHash, expiresAt, userAgent, ipAddress })
      .returning();
    return rows[0];
  },

  /** Oturum + kullanıcı bilgisini birlikte döner (rol kontrolü için). */
  async getSessionWithUser(tokenHash: string) {
    await requireDb();
    const rows = await db!
      .select({ session: userSessions, user: users })
      .from(userSessions)
      .innerJoin(users, eq(userSessions.userId, users.id))
      .where(eq(userSessions.token, tokenHash))
      .limit(1);
    return rows[0] ?? null;
  },

  async listUserSessions(userId: string) {
    await requireDb();
    return db!
      .select({
        id: userSessions.id,
        expiresAt: userSessions.expiresAt,
        createdAt: userSessions.createdAt,
        userAgent: userSessions.userAgent,
        ipAddress: userSessions.ipAddress,
      })
      .from(userSessions)
      .where(and(eq(userSessions.userId, userId), gt(userSessions.expiresAt, new Date())))
      .orderBy(desc(userSessions.createdAt));
  },

  async deleteSession(tokenHash: string) {
    await requireDb();
    await db!.delete(userSessions).where(eq(userSessions.token, tokenHash));
  },

  async deleteAllSessionsForUser(userId: string) {
    await requireDb();
    await db!.delete(userSessions).where(eq(userSessions.userId, userId));
  },

  async deleteExpiredSessions() {
    await requireDb();
    await db!.delete(userSessions).where(lt(userSessions.expiresAt, new Date()));
  },

  // ---------- Recovery PIN ----------
  // (E-posta doğrulama yardımcıları kaldırıldı — sistem tamamen iptal edildi.)

  async getRecoveryPin(userId: string) {
    await requireDb();
    const rows = await db!
      .select()
      .from(recoveryPins)
      .where(eq(recoveryPins.userId, userId))
      .limit(1);
    return rows[0] ?? null;
  },

  /**
   * Yeni BENZERSİZ kurtarma PIN'i üretir ve kullanıcıya atar (eski PIN geçersiz olur).
   * Yönetici PIN yenileme akışı için. Çakışma (23505) oluşursa yeni PIN denenir
   * (UNIQUE indeks DB seviyesinde garanti). Başarılı PIN YALNIZCA dönüş değeridir;
   * DB'de Argon2id hash + HMAC benzersizlik anahtarı saklanır.
   */
  async rotateRecoveryPin(userId: string): Promise<string> {
    await requireDb();
    for (let deneme = 0; deneme < PIN_MAX_DENEME; deneme++) {
      const pin = generateRecoveryPin();
      const pinHash = await hashPassword(pin);
      const uniqueKey = pinUniqueKey(pin);
      try {
        const existing = await this.getRecoveryPin(userId);
        if (existing) {
          await db!
            .update(recoveryPins)
            .set({ pinHash, pinUniqueKey: uniqueKey, attempts: 0, lockedUntil: null, updatedAt: new Date() })
            .where(eq(recoveryPins.userId, userId));
        } else {
          await db!
            .insert(recoveryPins)
            .values({ userId, pinHash, pinUniqueKey: uniqueKey });
        }
        return pin;
      } catch (err) {
        if (uniqueViolationConstraint(err) === PIN_UNIQUE_INDEX) continue; // çakışma → yeni PIN
        throw err;
      }
    }
    throw new Error("pin_generation_failed");
  },

  /**
   * Göç öncesi (pin_unique_key NULL olan) eski PIN kaydına benzersizlik anahtarını
   * GERİYE DÖNÜK ekler. Kullanıcı PIN'i kurtarma akışında doğruladığında çağrılır —
   * o anda ham PIN bellekte olduğu için HMAC anahtarı üretilebilir.
   * Çakışma varsa sessizce atlanır (kurtarma akışını ASLA engellemez).
   */
  async backfillPinUniqueKey(userId: string, pin: string) {
    await requireDb();
    try {
      await db!
        .update(recoveryPins)
        .set({ pinUniqueKey: pinUniqueKey(pin), updatedAt: new Date() })
        .where(and(eq(recoveryPins.userId, userId), isNull(recoveryPins.pinUniqueKey)));
    } catch {
      /* benzersizlik çakışması vb. — anahtar boş kalır, akış devam eder */
    }
  },

  async incrementPinAttempts(userId: string) {
    await requireDb();
    const rows = await db!
      .update(recoveryPins)
      .set({ attempts: sql`${recoveryPins.attempts} + 1`, updatedAt: new Date() })
      .where(eq(recoveryPins.userId, userId))
      .returning({ attempts: recoveryPins.attempts });
    return rows[0]?.attempts ?? 0;
  },

  async resetPinAttempts(userId: string) {
    await requireDb();
    await db!.update(recoveryPins).set({ attempts: 0, lockedUntil: null }).where(eq(recoveryPins.userId, userId));
  },

  async lockPinUntil(userId: string, until: Date) {
    await requireDb();
    await db!.update(recoveryPins).set({ lockedUntil: until }).where(eq(recoveryPins.userId, userId));
  },

  // ---------- Password Reset (token'lar hash'li saklanır) ----------
  async createPasswordResetToken(userId: string, tokenHash: string, expiresAt: Date, sourceAdminRecoveryTokenId?: string) {
    await requireDb();
    const rows = await db!
      .insert(passwordResetTokens)
      .values({ userId, token: tokenHash, expiresAt, sourceAdminRecoveryTokenId: sourceAdminRecoveryTokenId ?? null })
      .returning();
    return rows[0];
  },

  async getPasswordResetToken(tokenHash: string) {
    await requireDb();
    const rows = await db!
      .select()
      .from(passwordResetTokens)
      .where(eq(passwordResetTokens.token, tokenHash))
      .limit(1);
    return rows[0] ?? null;
  },

  async markPasswordResetTokenUsed(tokenHash: string) {
    await requireDb();
    await db!.update(passwordResetTokens).set({ used: true }).where(eq(passwordResetTokens.token, tokenHash));
  },

  // ---------- Admin Recovery (kod'lar hash'li saklanır) ----------
  async createAdminRecoveryToken(userId: string, tokenHash: string, expiresAt: Date) {
    await requireDb();
    const rows = await db!
      .insert(adminRecoveryTokens)
      .values({ userId, token: tokenHash, expiresAt, createdByAdmin: true })
      .returning();
    return rows[0];
  },

  async getAdminRecoveryToken(tokenHash: string) {
    await requireDb();
    const rows = await db!
      .select()
      .from(adminRecoveryTokens)
      .where(eq(adminRecoveryTokens.token, tokenHash))
      .limit(1);
    return rows[0] ?? null;
  },

  async getAdminRecoveryTokenById(id: string) {
    await requireDb();
    const rows = await db!
      .select()
      .from(adminRecoveryTokens)
      .where(eq(adminRecoveryTokens.id, id))
      .limit(1);
    return rows[0] ?? null;
  },

  async markAdminRecoveryTokenUsed(tokenHash: string) {
    await requireDb();
    await db!.update(adminRecoveryTokens).set({ used: true }).where(eq(adminRecoveryTokens.token, tokenHash));
  },

  // ---------- Login Attempts + Rate Limiting ----------
  async recordLoginAttempt(email: string, ipAddress: string, userAgent: string, success: boolean, reason: string) {
    await requireDb();
    await db!.insert(loginAttempts).values({ email, ipAddress, userAgent, success, reason });
  },

  /**
   * Basit DB tabanlı rate limit: login_attempts tablosunda pencere içindeki
   * kayıt sayısını kontrol eder. key = e-posta veya "ip:<adres>".
   * reason alanı "rl:<scope>:" önekiyle işaretlenir; gerçek giriş denemeleriyle karışmaz.
   */
  async rateLimitHit(key: string, scope: string, windowMinutes: number) {
    await requireDb();
    const prefix = `rl:${scope}:`;
    const since = new Date(Date.now() - windowMinutes * 60 * 1000);
    const rows = await db!
      .select({ id: loginAttempts.id })
      .from(loginAttempts)
      .where(and(eq(loginAttempts.email, key), like(loginAttempts.reason, `${prefix}%`), gt(loginAttempts.createdAt, since)));
    await db!.insert(loginAttempts).values({ email: key, ipAddress: "", userAgent: "", success: false, reason: `${prefix}hit` });
    return { count: rows.length + 1, limited: rows.length + 1 > this.rateLimitMax(scope) };
  },

  rateLimitMax(scope: string): number {
    const limits: Record<string, number> = {
      login: Number(process.env.AUTH_RATE_LOGIN) || 20,       // 15 dk'da e-posta başına
      loginIp: Number(process.env.AUTH_RATE_LOGIN_IP) || 40,  // 15 dk'da IP başına
      register: Number(process.env.AUTH_RATE_REGISTER) || 5,  // 60 dk'da e-posta/IP başına
      forgot: Number(process.env.AUTH_RATE_FORGOT) || 5,      // 15 dk'da e-posta başına
      forgotIp: Number(process.env.AUTH_RATE_FORGOT_IP) || 15, // 60 dk'da IP başına
      recovery: 10,                                            // 15 dk'da IP başına (admin kurtarma kodu)
      resend: 3,                                               // 15 dk'da e-posta başına (doğrulama yeniden gönder)
      resetPw: 10,                                             // 15 dk'da IP başına (şifre sıfırlama token'ı tüketimi)
    };
    return limits[scope] ?? 10;
  },

  // ---------- Account Lockouts ----------
  async createLockout(userId: string, reason: string, lockedUntil: Date) {
    await requireDb();
    const rows = await db!
      .insert(accountLockouts)
      .values({ userId, reason, lockedUntil })
      .returning();
    return rows[0];
  },

  async getActiveLockout(userId: string) {
    await requireDb();
    const rows = await db!
      .select()
      .from(accountLockouts)
      .where(and(eq(accountLockouts.userId, userId), gt(accountLockouts.lockedUntil, new Date())))
      .limit(1);
    return rows[0] ?? null;
  },

  async unlockAccount(userId: string, byAdmin: boolean) {
    await requireDb();
    await db!
      .update(accountLockouts)
      .set({ unlockedAt: new Date(), unlockedByAdmin: byAdmin })
      .where(and(eq(accountLockouts.userId, userId), isNull(accountLockouts.unlockedAt)));
    await db!.update(users).set({ lockedUntil: null, failedLoginAttempts: 0, updatedAt: new Date() }).where(eq(users.id, userId));
  },

  // ---------- Audit Log ----------
  async writeAuditLog(userId: string | null, action: string, details: string, ipAddress: string) {
    await requireDb();
    await db!.insert(securityAuditLogs).values({ userId, action, details, ipAddress });
  },

  async getRecentAuditLogs(userId: string | null, limit = 50) {
    await requireDb();
    const where = userId ? eq(securityAuditLogs.userId, userId) : undefined;
    return db!
      .select()
      .from(securityAuditLogs)
      .where(where)
      .orderBy(desc(securityAuditLogs.createdAt))
      .limit(limit);
  },

  // ---------- Admin: kullanıcı listesi (zenginleştirilmiş) ----------
  async listUsers() {
    await requireDb();
    const allUsers = await db!
      .select({
        id: users.id,
        ad: users.ad,
        soyad: users.soyad,
        telefon: users.telefon,
        email: users.email,
        emailVerified: users.emailVerified,
        role: users.role,
        plan: users.plan,
        sector: users.sector,
        trialEndsAt: users.trialEndsAt,
        status: users.status,
        lockedUntil: users.lockedUntil,
        failedLoginAttempts: users.failedLoginAttempts,
        lastLoginAt: users.lastLoginAt,
        createdAt: users.createdAt,
      })
      .from(users)
      .orderBy(users.createdAt);

    // PIN durumu ve aktif oturum sayılarını ekle
    const pins = await db!.select({ userId: recoveryPins.userId }).from(recoveryPins);
    const pinSet = new Set(pins.map((p) => p.userId));
    const activeSessions = await db!
      .select({ userId: userSessions.userId })
      .from(userSessions)
      .where(gt(userSessions.expiresAt, new Date()));
    const sessionCounts = new Map<string, number>();
    for (const s of activeSessions) sessionCounts.set(s.userId, (sessionCounts.get(s.userId) ?? 0) + 1);

    return allUsers.map((u) => ({
      ...u,
      hasRecoveryPin: pinSet.has(u.id),
      activeSessions: sessionCounts.get(u.id) ?? 0,
    }));
  },
};