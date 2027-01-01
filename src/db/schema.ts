import {
  boolean,
  date,
  integer,
  jsonb,
  numeric,
  pgTable,
  text,
  timestamp,
  uuid,
  varchar,
} from "drizzle-orm/pg-core";
import type { ServisParca } from "@/lib/types";

export const kayitlar = pgTable("kayitlar", {
  id: uuid("id").primaryKey(),
  /**
   * Kiracı (tenant) kimliği — her satır bir kullanıcıya aittir.
   * TİP nullable bırakıldı (eski data.ts kodu patlamasın diye); UYGULAMA katmanı
   * (src/lib/user-data.ts) tüm sorgularda user_id = oturum userId filtresi uygular
   * ve tüm yazımlarda user_id doldurur. İzolasyon sunucu tarafında bu katmandadır.
   */
  userId: uuid("user_id"),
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
  userId: uuid("user_id"),
  rol: varchar("rol", { length: 20 }).notNull(),
  icerik: text("icerik").notNull(),
  olusturmaZamani: timestamp("olusturma_zamani", { mode: "date" }).notNull(),
});

/** Müşteri kartı — kullanıcı başına izole (user_id), sektörler arasıORTAK müşteri listesi. */
export const musteriler = pgTable("musteriler", {
  id: uuid("id").primaryKey(),
  userId: uuid("user_id"),
  ad: text("ad").notNull(),
  soyad: text("soyad").notNull().default(""),
  telefon: text("telefon").notNull().default(""),
  not: text("not").notNull().default(""),
  silindiAt: timestamp("silindi_at", { mode: "date" }),
  olusturmaZamani: timestamp("olusturma_zamani", { mode: "date" }).notNull(),
});

/** Ziyaret/sipariş satırı — müşterinin her gelişi (terzi + kuru temizleme iş akışı). */
export const ziyaretler = pgTable("ziyaretler", {
  id: uuid("id").primaryKey(),
  userId: uuid("user_id"),
  musteriId: uuid("musteri_id").notNull(),
  hizmet: text("hizmet").notNull().default(""),
  tutar: numeric("tutar", { precision: 14, scale: 2 }).notNull().default("0"),
  tarih: date("tarih", { mode: "string" }).notNull(),
  not: text("not").notNull().default(""),
  durum: varchar("durum", { length: 20 }).notNull().default("hazirlaniyor"),
  odenen: numeric("odenen", { precision: 14, scale: 2 }),
  /** Bu ziyaretin ait olduğu sektör (terzi | kuru_temizleme). */
  sector: varchar("sector", { length: 24 }).notNull().default("terzi"),
  olusturmaZamani: timestamp("olusturma_zamani", { mode: "date" }).notNull(),
});

/**
 * KULLANICI BAŞINA AYARLAR — çok kiracılı modelde ayarlar kullanıcıya özeldir.
 * (Eski tek satırlık `ayarlar` tablosu geriye uyumluluk için durur; yeni katman
 * yalnızca bu tabloyu kullanır. user_id birincil anahtardır.)
 */
export const kullaniciAyarlar = pgTable("kullanici_ayarlar", {
  userId: uuid("user_id").primaryKey(),
  isletmeAdi: varchar("isletme_adi", { length: 200 }).notNull().default("My Shop"),
  kiraTutari: numeric("kira_tutari", { precision: 14, scale: 2 }).notNull().default("0"),
  kiraPeriyodu: integer("kira_periyodu").notNull().default(6),
  aylikKiraKarsiligi: numeric("aylik_kira_karsiligi", { precision: 14, scale: 2 }).notNull().default("0"),
  paraBirimi: varchar("para_birimi", { length: 10 }).notNull().default("USD"),
  kiraSonrakiTarih: date("kira_sonraki_tarih", { mode: "string" }),
  acilisBakiyesi: numeric("acilis_bakiyesi", { precision: 14, scale: 2 }).notNull().default("0"),
  aiMotor: varchar("ai_motor", { length: 20 }).notNull().default("otomatik"),
  ollamaModel: varchar("ollama_model", { length: 100 }).notNull().default("gemma3:4b"),
  whatsappAlici: varchar("whatsapp_alici", { length: 30 }).notNull().default(""),
  whatsappIsletme: varchar("whatsapp_isletme", { length: 30 }).notNull().default(""),
  waSablonAlindi: text("wa_sablon_alindi").notNull().default(""),
  waSablonHazir: text("wa_sablon_hazir").notNull().default(""),
  googleYorumLink: text("google_yorum_link").notNull().default(""),
  guncellemeZamani: timestamp("guncelleme_zamani", { mode: "date" }).notNull().defaultNow(),
});

/**
 * TEKNİK SERVİS İŞ KAYDI — telefon/tablet/elektronik cihaz kabul-teslim takibi.
 * Yalnızca teknik_servis sektörü kullanır; user_id NOT NULL (yeni tablo, geriye uyum yok).
 */
export const teknikServisIsleri = pgTable("teknik_servis_isleri", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull(),
  musteriId: uuid("musteri_id").notNull(),
  cihazMarka: varchar("cihaz_marka", { length: 80 }).notNull().default(""),
  cihazModel: varchar("cihaz_model", { length: 80 }).notNull().default(""),
  /** Cihazın rengi (etiket modülünde de gösterilir). */
  cihazRengi: varchar("cihaz_rengi", { length: 60 }).notNull().default(""),
  /** IMEI veya seri numarası. */
  seriNo: varchar("seri_no", { length: 60 }).notNull().default(""),
  /** Cihazla birlikte verilen aksesuarlar (şarj aleti, kılıf, hafıza kartı...). */
  aksesuar: text("aksesuar").notNull().default(""),
  /** Müşterinin bildirdiği arıza. */
  arizaBildirim: text("ariza_bildirim").notNull().default(""),
  /** Teknik servisin arıza tespiti. */
  arizaTespit: text("ariza_tespit").notNull().default(""),
  /** Yapılacak işlem. */
  yapilacakIslem: text("yapilacak_islem").notNull().default(""),
  /** Kullanılan yedek parçalar: [{ ad, maliyet }] — JSON olarak saklanır. */
  parcalar: jsonb("parcalar").$type<ServisParca[]>().notNull().default([]),
  iscilikUcreti: numeric("iscilik_ucreti", { precision: 14, scale: 2 }).notNull().default("0"),
  malzemeUcreti: numeric("malzeme_ucreti", { precision: 14, scale: 2 }).notNull().default("0"),
  toplamUcret: numeric("toplam_ucret", { precision: 14, scale: 2 }).notNull().default("0"),
  /** Kapora (alınan ön ödeme); kalan = toplam - kapora. */
  kapora: numeric("kapora", { precision: 14, scale: 2 }).notNull().default("0"),
  durum: varchar("durum", { length: 30 }).notNull().default("alindi"),
  /** Garanti bilgisi: gün sayısı (0 = garanti yok). */
  garantiGun: integer("garanti_gun").notNull().default(0),
  garantiNot: text("garanti_not").notNull().default(""),
  not: text("not").notNull().default(""),
  kabulTarihi: date("kabul_tarihi", { mode: "string" }).notNull(),
  teslimTarihi: date("teslim_tarihi", { mode: "string" }),
  olusturmaZamani: timestamp("olusturma_zamani", { mode: "date" }).notNull().defaultNow(),
  guncellemeZamani: timestamp("guncelleme_zamani", { mode: "date" }).notNull().defaultNow(),
});

/**
 * AYAKKABI TAMİRİ İŞ KAYDI — ayakkabı kabul, tamir işlemi, ödeme ve teslimat takibi.
 * Yalnızca ayakkabı sektörü kullanır; user_id NOT NULL.
 */
export const ayakkabiIsleri = pgTable("ayakkabi_isleri", {
  id: uuid("id").primaryKey().defaultRandom(),
  userId: uuid("user_id").notNull(),
  musteriId: uuid("musteri_id").notNull(),
  /** Ayakkabı türü (ör. erkek ayakkabı, çizme, sneaker). */
  ayakkabiTur: varchar("ayakkabi_tur", { length: 80 }).notNull().default(""),
  marka: varchar("marka", { length: 80 }).notNull().default(""),
  /** Yapılacak tamir işlemi (taban değişimi, dikiş, yapıştırma, boyama, bakım...). */
  islem: varchar("islem", { length: 80 }).notNull().default(""),
  aciklama: text("aciklama").notNull().default(""),
  iscilikUcreti: numeric("iscilik_ucreti", { precision: 14, scale: 2 }).notNull().default("0"),
  malzemeUcreti: numeric("malzeme_ucreti", { precision: 14, scale: 2 }).notNull().default("0"),
  toplamUcret: numeric("toplam_ucret", { precision: 14, scale: 2 }).notNull().default("0"),
  /** Ödenen; kalan = toplam - odenen. */
  odenen: numeric("odenen", { precision: 14, scale: 2 }).notNull().default("0"),
  durum: varchar("durum", { length: 30 }).notNull().default("kabul"),
  not: text("not").notNull().default(""),
  kabulTarihi: date("kabul_tarihi", { mode: "string" }).notNull(),
  teslimTarihi: date("teslim_tarihi", { mode: "string" }),
  olusturmaZamani: timestamp("olusturma_zamani", { mode: "date" }).notNull().defaultNow(),
  guncellemeZamani: timestamp("guncelleme_zamani", { mode: "date" }).notNull().defaultNow(),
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
  /**
   * Telefonun E.164 standardı hâli ("+905521234567") — TEK numara = TEK hesap
   * kuralının anahtarı (talimat PHASE 12 §1). Partial UNIQUE indeks bu kolonu
   * korur (yalnızca boş olmayanlar); eski kayıtlar migration adımlarında
   * libphonenumber ile geriye doldurulur. Boş = çözülemedi → indeks dışında.
   */
  telefonE164: text("telefon_e164").notNull().default(""),
  /** Eski (metin tabanlı) gizli nesne — yalnızca geriye uyumluluk için durur; yeni kayıtlarda boş. */
  gizliNesne: text("gizli_nesne").notNull().default(""),
  /** Yeni gizli simge kimliği (icon_id) — bkz. src/lib/gizli-simgeler.ts. Görünen görsel değil, sabit kimlik. */
  gizliIconId: text("gizli_icon_id").notNull().default(""),
  anneAdiSonIki: text("anne_adi_son_iki").notNull().default(""),
  telefonSonDort: text("telefon_son_dort").notNull().default(""),
  emailVerified: boolean("email_verified").notNull().default(false),
  /** Sunucu tarafı rol kontrolü: "user" | "admin". Yönetici yetkisi hem bu alandan hem ADMIN_EMAIL'den doğrulanır. */
  role: varchar("role", { length: 20 }).notNull().default("user"),
  /**
   * İşletme faaliyet alanı (sektör): "terzi" | "kuru_temizleme" | "teknik_servis" | "ayakkabi".
   * NULL = kullanıcı sektörünü henüz seçmedi → /secim ekranı gösterilir, /app'e erişim yoktur.
   * Değiştirilebilir; eski veriler korunur (bkz. /hesabim → İşletme faaliyet alanı).
   */
  sector: varchar("sector", { length: 24 }),
  plan: varchar("plan", { length: 20 }).notNull().default("free"),
  /**
   * Ücretsiz deneme bitişi (kayıt + 7 gün). plan='pro' olmadan bu tarih geçince
   * hesap kilitlenir (bkz. src/lib/abonelik.ts + KilitEkrani). NULL = kolon
   * migration öncesi → kilitleme YAPILMAZ (fail-safe).
   */
  trialEndsAt: timestamp("trial_ends_at", { mode: "date" }),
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
