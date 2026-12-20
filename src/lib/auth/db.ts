import { and, desc, eq, gt, isNull, like, lt, sql } from "drizzle-orm";
import { db } from "@/db";
import {
  users,
  userSessions,
  emailVerifications,
  recoveryPins,
  passwordResetTokens,
  adminRecoveryTokens,
  loginAttempts,
  accountLockouts,
  securityAuditLogs,
} from "@/db/schema";
import { ensureAuthTables } from "./ensure-tables";

/** Veritabanı yoksa (DATABASE_URL tanımlanmamış) hata fırlatır. Neon gerekli. */
async function requireDb() {
  if (!db) {
    throw new Error("DATABASE_URL is not configured. Neon PostgreSQL is required for auth.");
  }
  // Tablolar yoksa idempotent oluştur (ilk kullanımda bir kez)
  await ensureAuthTables();
  return db;
}

export const authDb = {
  // ---------- Users ----------
  async getUserByEmail(email: string) {
    await requireDb();
    const rows = await db!.select().from(users).where(eq(users.email, email.toLowerCase())).limit(1);
    return rows[0] ?? null;
  },

  async getUserById(id: string) {
    await requireDb();
    const rows = await db!.select().from(users).where(eq(users.id, id)).limit(1);
    return rows[0] ?? null;
  },

  async createUser(input: {
    ad: string;
    soyad: string;
    telefon: string;
    email: string;
    passwordHash: string;
    gizliNesne: string;
    anneAdiSonIki: string;
    telefonSonDort: string;
    role?: string;
  }) {
    await requireDb();
    const rows = await db!
      .insert(users)
      .values({
        ad: input.ad,
        soyad: input.soyad,
        telefon: input.telefon,
        email: input.email.toLowerCase(),
        passwordHash: input.passwordHash,
        gizliNesne: input.gizliNesne,
        anneAdiSonIki: input.anneAdiSonIki,
        telefonSonDort: input.telefonSonDort,
        emailVerified: false,
        role: input.role ?? "user",
        plan: "free",
        status: "active",
      })
      .returning();
    return rows[0];
  },

  async updateUser(id: string, patch: Partial<{
    emailVerified: boolean;
    role: string;
    status: string;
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

  // ---------- Email Verification (token'lar hash'li saklanır) ----------
  async createEmailVerification(userId: string, tokenHash: string, expiresAt: Date) {
    await requireDb();
    const rows = await db!
      .insert(emailVerifications)
      .values({ userId, token: tokenHash, expiresAt })
      .returning();
    return rows[0];
  },

  async getEmailVerification(tokenHash: string) {
    await requireDb();
    const rows = await db!
      .select()
      .from(emailVerifications)
      .where(eq(emailVerifications.token, tokenHash))
      .limit(1);
    return rows[0] ?? null;
  },

  async markEmailVerified(tokenHash: string) {
    await requireDb();
    const row = await db!
      .update(emailVerifications)
      .set({ verifiedAt: new Date() })
      .where(eq(emailVerifications.token, tokenHash))
      .returning({ userId: emailVerifications.userId });
    return row[0]?.userId ?? null;
  },

  // ---------- Recovery PIN ----------
  async getRecoveryPin(userId: string) {
    await requireDb();
    const rows = await db!
      .select()
      .from(recoveryPins)
      .where(eq(recoveryPins.userId, userId))
      .limit(1);
    return rows[0] ?? null;
  },

  async createOrUpdateRecoveryPin(userId: string, pinHash: string) {
    await requireDb();
    const existing = await this.getRecoveryPin(userId);
    if (existing) {
      const rows = await db!
        .update(recoveryPins)
        .set({ pinHash, attempts: 0, lockedUntil: null, updatedAt: new Date() })
        .where(eq(recoveryPins.userId, userId))
        .returning();
      return rows[0];
    }
    const rows = await db!
      .insert(recoveryPins)
      .values({ userId, pinHash })
      .returning();
    return rows[0];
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