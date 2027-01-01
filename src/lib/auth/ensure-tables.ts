import { pool } from "@/db";

/**
 * Kimlik doğrulama tablolarını idempotent kurar (drizzle-kit gerektirmez;
 * src/lib/data.ts içindeki ensureMusteriTables deseniyle aynı yaklaşım).
 * Neon veya yerel Postgres — ilk auth kullanımında tablolar yoksa oluşturulur,
 * varsa dokunulmaz. Mevcut iş tabloları (kayitlar, ayarlar, musteriler...) etkilenmez.
 */
const AUTH_DDL = `
create table if not exists users (
  id uuid primary key default gen_random_uuid(),
  ad text not null,
  soyad text not null,
  telefon text not null default '',
  email text not null unique,
  password_hash text not null,
  gizli_nesne text not null default '',
  anne_adi_son_iki text not null default '',
  telefon_son_dort text not null default '',
  email_verified boolean not null default false,
  role varchar(20) not null default 'user',
  sector varchar(24),
  plan varchar(20) not null default 'free',
  status varchar(20) not null default 'active',
  locked_until timestamp,
  failed_login_attempts integer not null default 0,
  last_login_at timestamp,
  created_at timestamp not null default now(),
  updated_at timestamp not null default now()
);

create table if not exists user_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  token text not null unique,
  expires_at timestamp not null,
  created_at timestamp not null default now(),
  user_agent text not null default '',
  ip_address text not null default ''
);

-- NOT: email_verifications tablosu kaldırıldı (e-posta doğrulama sistemi tamamen kaldırıldı).
-- Eski kurulumlardaki fiziksel tabloya DOKUNULMAZ; hiçbir kod artık kullanmaz.

create table if not exists recovery_pins (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  pin_hash text not null,
  attempts integer not null default 0,
  locked_until timestamp,
  created_at timestamp not null default now(),
  updated_at timestamp not null default now()
);

create table if not exists password_reset_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  token text not null unique,
  expires_at timestamp not null,
  used boolean not null default false,
  created_at timestamp not null default now(),
  source_admin_recovery_token_id uuid
);

create table if not exists admin_recovery_tokens (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  token text not null unique,
  expires_at timestamp not null,
  used boolean not null default false,
  created_by_admin boolean not null default false,
  created_at timestamp not null default now()
);

create table if not exists login_attempts (
  id uuid primary key default gen_random_uuid(),
  email text not null,
  ip_address text not null default '',
  user_agent text not null default '',
  success boolean not null,
  reason text not null default '',
  created_at timestamp not null default now()
);

create table if not exists account_lockouts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  reason text not null,
  locked_at timestamp not null default now(),
  locked_until timestamp not null,
  unlocked_at timestamp,
  unlocked_by_admin boolean not null default false
);

create table if not exists security_audit_logs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references users(id) on delete set null,
  action text not null,
  details text not null default '',
  ip_address text not null default '',
  created_at timestamp not null default now()
);

-- Performans indeksleri
create index if not exists users_email_idx on users(email);
create index if not exists user_sessions_user_id_idx on user_sessions(user_id);
create index if not exists user_sessions_token_idx on user_sessions(token);
create index if not exists user_sessions_expires_at_idx on user_sessions(expires_at);
create index if not exists recovery_pins_user_id_idx on recovery_pins(user_id);
create index if not exists password_reset_tokens_user_id_idx on password_reset_tokens(user_id);
create index if not exists admin_recovery_tokens_user_id_idx on admin_recovery_tokens(user_id);
create index if not exists login_attempts_email_idx on login_attempts(email);
create index if not exists login_attempts_created_at_idx on login_attempts(created_at);
create index if not exists account_lockouts_user_id_idx on account_lockouts(user_id);
create index if not exists security_audit_logs_user_id_idx on security_audit_logs(user_id);

-- Eski kurulumları yeni kolonlarla eşitle (idempotent)
alter table users add column if not exists role varchar(20) not null default 'user';
alter table users add column if not exists last_login_at timestamp;
-- İşletme faaliyet alanı (sektör): terzi | kuru_temizleme | teknik_servis | ayakkabi
alter table users add column if not exists sector varchar(24);
alter table password_reset_tokens add column if not exists source_admin_recovery_token_id uuid;

-- Ücretsiz deneme bitişi (7 gün) — ABONELİK:
--  (a) MEVCUT satırlar: dağıtım anı + 7 gün (caprazlık; yayında kimse anında kilitlenmez),
--  (b) YENİ kayıtlar: createUserWithPin aynı değeri ayrıca yazar.
-- KAYIT ÖNCESİ ŞART: bu ALTER AUTH_DDL'de olmalı — requireDb() her auth işleminde
-- ensureAuthTables'i koşar; böylece trial_ends_at'e yazan hiçbir INSERT kolonsuz DB'de patlamaz.
alter table users add column if not exists trial_ends_at timestamp default (now() + interval '7 days');

-- ============================================================
-- GÖÇ: GİZLİ SİMGE + BENZERSİZ 6 HANELİ PIN (idempotent)
-- Mevcut kullanıcılar, e-postalar, şifreler, abonelikler ve
-- iş verileri KORUNUR; yalnızca yeni kolonlar eklenir.
-- ============================================================

-- Yeni gizli simge kimliği (icon_id). Eski gizli_nesne kolonu durur (geriye uyumluluk).
alter table users add column if not exists gizli_icon_id text not null default '';

-- PIN benzersizlik anahtarı (HMAC-SHA256). UNIQUE indeks: aynı PIN iki hesaba atanamaz.
-- NULL'a izin verilir: göç öncesi eski PIN kayıtları anahtarsızdır ve kullanıcı
-- PIN'i ilk kurtarmada doğrulayınca geriye dönük eklenir (backfill).
alter table recovery_pins add column if not exists pin_unique_key text;
create unique index if not exists recovery_pins_pin_unique_key_uq on recovery_pins(pin_unique_key);

-- Eski (metin tabanlı) gizli nesne seçimlerini ikon kimliklerine taşı.
-- Yalnızca gizli_icon_id boş olan satırları etkiler; tekrar çalıştırılması güvenlidir.
-- "Diğer" bilinçli olarak eşlenmez (belirli bir simgeyi temsil etmez) — bu kullanıcılar
-- yönetici kurtarma kodu akışını (/kurtarma) kullanır.
update users set gizli_icon_id = 'saat'     where gizli_icon_id = '' and gizli_nesne = 'Saat';
update users set gizli_icon_id = 'yuzuk'    where gizli_icon_id = '' and gizli_nesne = 'Yüzük';
update users set gizli_icon_id = 'anahtar'  where gizli_icon_id = '' and gizli_nesne = 'Anahtar';
update users set gizli_icon_id = 'kalem'    where gizli_icon_id = '' and gizli_nesne = 'Kalem';
update users set gizli_icon_id = 'kitap'    where gizli_icon_id = '' and gizli_nesne = 'Kitap';
update users set gizli_icon_id = 'bileklik' where gizli_icon_id = '' and gizli_nesne = 'Bileklik';

-- E-posta doğrulama sistemi kaldırıldı: giriş artık doğrulama bayrağıyla
-- kilitlenmez. Mevcut kullanıcıların bayrağını tutarlı olsun diye true yapılır.
-- (Şifreler, e-postalar ve hesap verilerine DOKUNULMAZ.)
update users set email_verified = true where email_verified = false;
`;

let ensured: Promise<void> | null = null;

/* ============================================================================
   TELEFON BENZERSİZLİĞİ MIGRATION'I (talimat PHASE 12 §1/§6/§7 + PHASE 5)
   ============================================================================
   Amaç: TEK doğrulanmış numara = TEK hesap. Eşsizlik E.164 anahtarı
   (users.telefon_e164) ÜZERİNDEN, kısmi UNIQUE indeksle DB seviyesinde
   zorlanır; yarış koşulları indeks + transaction ile yakalanır.

   Adımlar (hepsi idempotent, mevcut kullanıcılar SİLINMEZ/BERABER EDİLMEZ):
   1) kolon yoksa ekle (telefon_e164 text not null default '')
   2) BACKFILL: telefonu dolu ama e164'ü boş satırları libphonenumber ile
      E.164'e çevirip doldur (eski TR hesapları korunur; çözülemeyen numara
      boş kalır → indeksin DIŞINDA, app-katmanı kontrolü yine de çalışır)
   3) Kısmi unique indeks: `where telefon_e164 <> ''`
      · İndeks temiz oluşur → DB garantisi AÇIK.
      · Eski kayıtlarda ÇAKIŞMA varsa indeks OLUŞMAZ (Postgres izin vermez);
        çakışan gruplar KONSOLA + /api/health teşhisine RAPOR edilir,
        otomatik silme/birleştirme YAPILMAZ (talimat §7: önce rapor, sonra
        güvenli geçiş önerisi). App-katmanı kontrolü yeni kayıtları korur.
   Hata durumunda auth akışı ASLA kırılmaz (fail-safe: uyarı + devam).
   ========================================================================== */

const TELEFON_INDEX = "users_telefon_e164_uidx";

async function telefonBenzersizligiGuvenceAl(): Promise<void> {
  if (!pool) return;
  try {
    await pool.query(
      `alter table users add column if not exists telefon_e164 text not null default ''`
    );

    // ---- Backfill: eski satırları E.164'e çevir (tek tek; satır sayısı küçük) ----
    const bos = await pool.query(
      `select id, telefon from users where telefon_e164 = '' and telefon <> '' limit 5000`
    );
    const { normalizeTelefonE164 } = await import("@/lib/telefon");
    for (const row of bos.rows as Array<{ id: string; telefon: string }>) {
      const e164 = normalizeTelefonE164(row.telefon, "TR");
      if (e164) {
        await pool.query(`update users set telefon_e164 = $1 where id = $2 and telefon_e164 = ''`, [e164, row.id]);
      }
    }

    // ---- Kısmi unique indeks (best-effort: eski çakışma varsa raporla, kırma) ----
    try {
      await pool.query(
        `create unique index if not exists ${TELEFON_INDEX} on users (telefon_e164) where telefon_e164 <> ''`
      );
    } catch {
      const cakismalar = await pool.query(
        `select telefon_e164, count(*)::int as adet, array_agg(email) as mailler
           from users
          where telefon_e164 <> ''
          group by telefon_e164
         having count(*) > 1
          limit 50`
      );
      console.warn(
        "[auth] Telefon benzersizlik indeksi OLUŞTURULAMADI — eski kayıtlarda çakışma var (otomatik silme/birleştirme YAPILMADI). " +
          "Rapor: " + JSON.stringify(cakismalar.rows)
      );
    }
  } catch (err) {
    // Migration başarısız olsa bile auth çalışmaya devam eder (app-katmanı kontrolü durur).
    console.warn("[auth] Telefon benzersizlik migration'ı atlandı:", (err as Error)?.message);
  }
}

/** Tabloları güvence altına alır. Aynı süreçte yalnızca bir kez çalışır. */
export function ensureAuthTables(): Promise<void> {
  if (!pool) return Promise.resolve();
  ensured ??= pool
    .query(AUTH_DDL)
    .then(() => telefonBenzersizligiGuvenceAl())
    .then(() => undefined)
    .catch((err) => {
      // Hata durumunda bir sonraki denemede tekrar çalışsın
      ensured = null;
      throw err;
    });
  return ensured;
}