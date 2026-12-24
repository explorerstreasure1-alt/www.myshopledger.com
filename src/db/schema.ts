import {
  boolean,
  date,
  integer,
  numeric,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";

export const kayitlar = pgTable("kayitlar", {
  id: uuid("id").primaryKey(),
  tarih: date("tarih", { mode: "string" }).notNull(),
  aciklama: text("aciklama").notNull(),
  kategori: varchar("kategori", { length: 50 }).notNull(),
  gelir: numeric("gelir", { precision: 14, scale: 2 }).notNull().default("0"),
  gider: numeric("gider", { precision: 14, scale: 2 }).notNull().default("0"),
  odemeTipi: varchar("odeme_tipi", { length: 20 }).notNull(),
  kasaEtkisi: numeric("kasa_etkisi", { precision: 14, scale: 2 }).notNull(),
  olusturmaZamani: timestamp("olusturma_zamani", { mode: "date" }).notNull(),
});

export const ayarlar = pgTable("ayarlar", {
  id: integer("id").primaryKey(),
  isletmeAdi: varchar("isletme_adi", { length: 200 }).notNull(),
  kiraTutari: numeric("kira_tutari", { precision: 14, scale: 2 }).notNull(),
  kiraPeriyodu: integer("kira_periyodu").notNull(),
  aylikKiraKarsiligi: numeric("aylik_kira_karsiligi", { precision: 14, scale: 2 }).notNull(),
  paraBirimi: varchar("para_birimi", { length: 10 }).notNull().default("TL"),
  kiraSonrakiTarih: date("kira_sonraki_tarih", { mode: "string" }),
  acilisBakiyesi: numeric("acilis_bakiyesi", { precision: 14, scale: 2 }).notNull().default("0"),
  aiMotor: varchar("ai_motor", { length: 20 }).notNull().default("otomatik"),
  ollamaModel: varchar("ollama_model", { length: 100 }).notNull().default("gemma3:4b"),
  whatsappAlici: varchar("whatsapp_alici", { length: 30 }).notNull().default(""),
  whatsappIsletme: varchar("whatsapp_isletme", { length: 30 }).notNull().default(""),
  waSablonAlindi: text("wa_sablon_alindi").notNull().default(""),
  waSablonHazir: text("wa_sablon_hazir").notNull().default(""),
  googleYorumLink: text("google_yorum_link").notNull().default(""),
});

export const sohbetMesajlari = pgTable("sohbet_mesajlari", {
  id: uuid("id").primaryKey(),
  rol: varchar("rol", { length: 20 }).notNull(),
  icerik: text("icerik").notNull(),
  olusturmaZamani: timestamp("olusturma_zamani", { mode: "date" }).notNull(),
});

/** Müşteri kartı (EGZEL ARYA'dan taşındı, tek kiracılı yerelde business yok). */
export const musteriler = pgTable("musteriler", {
  id: uuid("id").primaryKey(),
  ad: text("ad").notNull(),
  soyad: text("soyad").notNull().default(""),
  telefon: text("telefon").notNull().default(""),
  not: text("not").notNull().default(""),
  silindiAt: timestamp("silindi_at", { mode: "date" }),
  olusturmaZamani: timestamp("olusturma_zamani", { mode: "date" }).notNull(),
});

/** Ziyaret/sipariş satırı — müşterinin her gelişi. */
export const ziyaretler = pgTable("ziyaretler", {
  id: uuid("id").primaryKey(),
  musteriId: uuid("musteri_id").notNull(),
  hizmet: text("hizmet").notNull().default(""),
  tutar: numeric("tutar", { precision: 14, scale: 2 }).notNull().default("0"),
  tarih: date("tarih", { mode: "string" }).notNull(),
  not: text("not").notNull().default(""),
  durum: varchar("durum", { length: 20 }).notNull().default("hazirlaniyor"),
  odenen: numeric("odenen", { precision: 14, scale: 2 }),
  olusturmaZamani: timestamp("olusturma_zamani", { mode: "date" }).notNull(),
});

// ============================================================
// KULLANICI KİMLİK DOĞRULAMA TABLOLARI (Neon PostgreSQL)
// Supabase kullanılmıyor — kendi auth altyapısı.
// ============================================================

export const users = pgTable("users", {
  id: uuid("id").primaryKey().defaultRandom(),
  ad: text("ad").notNull(),
  soyad: text("soyad").notNull(),
  telefon: text("telefon").notNull().default(""),
  email: text("email").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  /** Eski (metin tabanlı) gizli nesne — yalnızca geriye uyumluluk için durur; yeni kayıtlarda boş. */
  gizliNesne: text("gizli_nesne").notNull().default(""),
  /** Yeni gizli simge kimliği (icon_id) — bkz. src/lib/gizli-simgeler.ts. Görünen görsel değil, sabit kimlik. */
  gizliIconId: text("gizli_icon_id").notNull().default(""),
  anneAdiSonIki: text("anne_adi_son_iki").notNull().default(""),
  telefonSonDort: text("telefon_son_dort").notNull().default(""),
  emailVerified: boolean("email_verified").notNull().default(false),
  /** Sunucu tarafı rol kontrolü: "user" | "admin". Yönetici yetkisi hem bu alandan hem ADMIN_EMAIL'den doğrulanır. */
  role: varchar("role", { length: 20 }).notNull().default("user"),
  plan: varchar("plan", { length: 20 }).notNull().default("free"),
  status: varchar("status", { length: 20 }).notNull().default("active"),
  lockedUntil: timestamp("locked_until", { mode: "date" }),
  failedLoginAttempts: integer("failed_login_attempts").notNull().default(0),
  lastLoginAt: timestamp("last_login_at", { mode: "date" }),
  createdAt: timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { mode: "date" }).notNull().defaultNow(),
});

export const userSessions = pgTable("user_sessions", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  token: text("token").notNull().unique(),
  expiresAt: timestamp("expires_at", { mode: "date" }).notNull(),
  createdAt: timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
  userAgent: text("user_agent").notNull().default(""),
  ipAddress: text("ip_address").notNull().default(""),
});

// NOT: emailVerifications şeması kaldırıldı — e-posta doğrulama sistemi tamamen iptal edildi.
// Eski veritabanlarındaki fiziksel tabloya dokunulmaz; hiçbir kod artık kullanmaz.

export const recoveryPins = pgTable("recovery_pins", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  /** PIN'in Argon2id hash'i — doğrulama için. Düz metin ASLA saklanmaz. */
  pinHash: text("pin_hash").notNull(),
  /**
   * Benzersizlik anahtarı: HMAC-SHA256(secret, "recovery-pin:<pin>"). Deterministik olduğundan
   * aynı PIN her zaman aynı anahtarı üretir; UNIQUE indeks aynı PIN'in iki hesaba atanmasını
   * VERİTABANI SEVİYESİNDE engeller. Eski (göç öncesi) kayıtlarda NULL'dur (indeks NULL'ları
   * benzersiz saymaz); kullanıcı PIN'i ilk kurtarmada doğrulayınca geriye dönük eklenir.
   */
  pinUniqueKey: text("pin_unique_key"),
  attempts: integer("attempts").notNull().default(0),
  lockedUntil: timestamp("locked_until", { mode: "date" }),
  createdAt: timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
  updatedAt: timestamp("updated_at", { mode: "date" }).notNull().defaultNow(),
});

export const passwordResetTokens = pgTable("password_reset_tokens", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  token: text("token").notNull().unique(),
  expiresAt: timestamp("expires_at", { mode: "date" }).notNull(),
  used: boolean("used").notNull().default(false),
  createdAt: timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
  /** Yönetici kurtarma kodundan türediyse ilgili admin_recovery_tokens satırı (şifre kaydedilince kod tüketilir). */
  sourceAdminRecoveryTokenId: uuid("source_admin_recovery_token_id"),
});

export const adminRecoveryTokens = pgTable("admin_recovery_tokens", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  token: text("token").notNull().unique(),
  expiresAt: timestamp("expires_at", { mode: "date" }).notNull(),
  used: boolean("used").notNull().default(false),
  createdByAdmin: boolean("created_by_admin").notNull().default(false),
  createdAt: timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
});

export const loginAttempts = pgTable("login_attempts", {
  id: uuid("id").primaryKey().defaultRandom(),
  email: text("email").notNull(),
  ipAddress: text("ip_address").notNull().default(""),
  userAgent: text("user_agent").notNull().default(""),
  success: boolean("success").notNull(),
  reason: text("reason").notNull().default(""),
  createdAt: timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
});

export const accountLockouts = pgTable("account_lockouts", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  reason: text("reason").notNull(),
  lockedAt: timestamp("locked_at", { mode: "date" }).notNull().defaultNow(),
  lockedUntil: timestamp("locked_until", { mode: "date" }).notNull(),
  unlockedAt: timestamp("unlocked_at", { mode: "date" }),
  unlockedByAdmin: boolean("unlocked_by_admin").notNull().default(false),
});

export const securityAuditLogs = pgTable("security_audit_logs", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
  action: text("action").notNull(),
  details: text("details").notNull().default(""),
  ipAddress: text("ip_address").notNull().default(""),
  createdAt: timestamp("created_at", { mode: "date" }).notNull().defaultNow(),
});
