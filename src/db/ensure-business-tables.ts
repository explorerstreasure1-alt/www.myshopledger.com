import { db, pool } from "@/db";
import { ensureAuthTables } from "@/lib/auth/ensure-tables";

/**
 * İŞ TABLOLARI + ÇOK KİRACILI GENİŞLETME (idempotent)
 * ====================================================
 * Auth tablolarından (ensureAuthTables) SONRA çalışır; users tablosuna referans verir.
 *
 * İki görevi vardır:
 *  1) Yeni kurulum: kayitlar / musteriler / ziyaretler / sohbet_mesajlari tablolarını
 *     user_id kolonuyla OLUŞTURUR (drizzle-kit gerektirmez; mevcut desen).
 *  2) Eski kurulum: tablolar varsa user_id / sector kolonlarını EKLER (add column if not exists).
 *
 * AYRICA YENİ TABLOLAR:
 *  - kullanici_ayarlar   : kullanıcı başına özel ayarlar (user_id birincil anahtar)
 *  - teknik_servis_isleri: teknik servis sektörü iş kayıtları
 *  - ayakkabi_isleri     : ayakkabı tamiri sektörü iş kayıtları
 *
 * GERİYE DÖNÜK GÜVENLİ GEÇİŞ (tek sahipli veritabanları):
 * Veritabanında SADECE BİR kullanıcı varsa ve iş tablolarında user_id'i NULL olan
 * (sahipsiz, eski tek-kullanıcı modundan kalma) satırlar varsa, bu satırlar o
 * kullanıcıya atanır. Böylece mevcut veriler kaybolmaz ve başka bir kullanıcıya
 * YANLIŞLIKLA atanmaz. Kullanıcı sayısı 1'den fazlaysa atama YAPILMAZ (güvenli
 * tarafta kalınır: satırlar DB'de kalır, hiçbir panele karışmaz, loglanır).
 */

const BUSINESS_DDL = `
-- users.sector: işletme faaliyet alanı (terzi | kuru_temizleme | teknik_servis | ayakkabi)
alter table users add column if not exists sector varchar(24);
-- NOT: users.trial_ends_at (abonelik deneme bitişi) AUTH_DDL'de eklenir —
-- bkz. src/lib/auth/ensure-tables.ts (kayıt INSERT'inden önce garanti edilmeli).

-- ---- Kayıt (gelir/gider) defteri ----
create table if not exists kayitlar (
  id uuid primary key,
  user_id uuid,
  tarih date not null,
  aciklama text not null,
  kategori varchar(50) not null,
  gelir numeric(14,2) not null default '0',
  gider numeric(14,2) not null default '0',
  odeme_tipi varchar(20) not null,
  kasa_etkisi numeric(14,2) not null,
  olusturma_zamani timestamp not null
);
alter table kayitlar add column if not exists user_id uuid;
create index if not exists kayitlar_user_id_idx on kayitlar (user_id);
create index if not exists kayitlar_tarih_idx on kayitlar (tarih);

-- ---- Müşteriler (kullanıcı başına; sektörler arası ortak liste) ----
create table if not exists musteriler (
  id uuid primary key,
  user_id uuid,
  ad text not null,
  soyad text not null default '',
  telefon text not null default '',
  "not" text not null default '',
  silindi_at timestamp,
  olusturma_zamani timestamp not null
);
alter table musteriler add column if not exists user_id uuid;
create index if not exists musteriler_user_id_idx on musteriler (user_id);
create index if not exists musteriler_telefon_idx on musteriler (telefon);

-- ---- Ziyaretler (terzi + kuru temizleme iş akışı) ----
create table if not exists ziyaretler (
  id uuid primary key,
  user_id uuid,
  musteri_id uuid not null,
  hizmet text not null default '',
  tutar numeric(14,2) not null default '0',
  tarih date not null,
  "not" text not null default '',
  durum varchar(20) not null default 'hazirlaniyor',
  odenen numeric(14,2),
  sector varchar(24) not null default 'terzi',
  olusturma_zamani timestamp not null
);
alter table ziyaretler add column if not exists user_id uuid;
alter table ziyaretler add column if not exists sector varchar(24) not null default 'terzi';
create index if not exists ziyaretler_user_id_idx on ziyaretler (user_id);
create index if not exists ziyaretler_musteri_idx on ziyaretler (musteri_id);
create index if not exists ziyaretler_sector_idx on ziyaretler (sector);

-- ---- Sohbet mesajları ----
create table if not exists sohbet_mesajlari (
  id uuid primary key,
  user_id uuid,
  rol varchar(20) not null,
  icerik text not null,
  olusturma_zamani timestamp not null
);
alter table sohbet_mesajlari add column if not exists user_id uuid;
create index if not exists sohbet_mesajlari_user_id_idx on sohbet_mesajlari (user_id);

-- ---- Kullanıcı başına ayarlar ----
create table if not exists kullanici_ayarlar (
  user_id uuid primary key references users(id) on delete cascade,
  isletme_adi varchar(200) not null default 'My Shop',
  kira_tutari numeric(14,2) not null default '0',
  kira_periyodu integer not null default 6,
  aylik_kira_karsiligi numeric(14,2) not null default '0',
  para_birimi varchar(10) not null default 'USD',
  kira_sonraki_tarih date,
  acilis_bakiyesi numeric(14,2) not null default '0',
  ai_motor varchar(20) not null default 'otomatik',
  ollama_model varchar(100) not null default 'gemma3:4b',
  whatsapp_alici varchar(30) not null default '',
  whatsapp_isletme varchar(30) not null default '',
  wa_sablon_alindi text not null default '',
  wa_sablon_hazir text not null default '',
  google_yorum_link text not null default '',
  guncelleme_zamani timestamp not null default now()
);

-- ---- Teknik servis iş kayıtları ----
create table if not exists teknik_servis_isleri (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  musteri_id uuid not null,
  cihaz_marka varchar(80) not null default '',
  cihaz_model varchar(80) not null default '',
  seri_no varchar(60) not null default '',
  ariza_bildirim text not null default '',
  ariza_tespit text not null default '',
  yapilacak_islem text not null default '',
  parcalar jsonb not null default '[]'::jsonb,
  iscilik_ucreti numeric(14,2) not null default '0',
  malzeme_ucreti numeric(14,2) not null default '0',
  toplam_ucret numeric(14,2) not null default '0',
  kapora numeric(14,2) not null default '0',
  durum varchar(30) not null default 'alindi',
  garanti_gun integer not null default 0,
  garanti_not text not null default '',
  "not" text not null default '',
  kabul_tarihi date not null,
  teslim_tarihi date,
  olusturma_zamani timestamp not null default now(),
  guncelleme_zamani timestamp not null default now()
);
create index if not exists teknik_servis_user_idx on teknik_servis_isleri (user_id);
create index if not exists teknik_servis_musteri_idx on teknik_servis_isleri (musteri_id);
create index if not exists teknik_servis_durum_idx on teknik_servis_isleri (durum);
-- Etiket entegrasyonu: cihaz rengi + aksesuar (eski kurulumlara EKLENİR; idempotent)
alter table teknik_servis_isleri add column if not exists cihaz_rengi varchar(60) not null default '';
alter table teknik_servis_isleri add column if not exists aksesuar text not null default '';

-- ---- Ayakkabı tamiri iş kayıtları ----
create table if not exists ayakkabi_isleri (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references users(id) on delete cascade,
  musteri_id uuid not null,
  ayakkabi_tur varchar(80) not null default '',
  marka varchar(80) not null default '',
  islem varchar(80) not null default '',
  aciklama text not null default '',
  iscilik_ucreti numeric(14,2) not null default '0',
  malzeme_ucreti numeric(14,2) not null default '0',
  toplam_ucret numeric(14,2) not null default '0',
  odenen numeric(14,2) not null default '0',
  durum varchar(30) not null default 'kabul',
  "not" text not null default '',
  kabul_tarihi date not null,
  teslim_tarihi date,
  olusturma_zamani timestamp not null default now(),
  guncelleme_zamani timestamp not null default now()
);
create index if not exists ayakkabi_user_idx on ayakkabi_isleri (user_id);
create index if not exists ayakkabi_musteri_idx on ayakkabi_isleri (musteri_id);
create index if not exists ayakkabi_durum_idx on ayakkabi_isleri (durum);
`;

let ensured: Promise<void> | null = null;

/**
 * TEŞHİS: son ensureBusinessTables denemesinin sonucu.
 * Production'da (ör. Neon/permission/ownership hataları) kök nedenin PANELLERDE
 * görünmesini sağlar — /api/health?diag=1 burayı döndürür.
 */
export type BusinessTablesDurum =
  | { durum: "bekleniyor" }
  | { durum: "hazir" }
  | { durum: "hata"; adim: number; ifade: string; mesaj: string; kod?: string; zaman: string };

let sonDurum: BusinessTablesDurum = { durum: "bekleniyor" };

export function businessTablesDurum(): BusinessTablesDurum {
  return sonDurum;
}

/**
 * DDL'i TEK TEK ifadeler halinde çalıştırır.
 * Neden tek tek: (a) çok ifadeli basit sorgu bazı pooler/ortamlarda (ör. Neon
 * pgbouncer transaction modu, bazı proxy'ler) sorun çıkarabilir; (b) hangi
 * ifadenin patladığı TAM olarak bilinir (teşhis). `--` yorum satırları ayıklanır.
 */
function ddlsAyir(ddl: string): string[] {
  return ddl
    .split("\n")
    .filter((satir) => !satir.trim().startsWith("--"))
    .join("\n")
    .split(";")
    .map((s) => s.trim())
    .filter(Boolean);
}

/** İş tablolarını + çok kiracılı kolonları güvence altına alır (süreç başına bir kez). */
export function ensureBusinessTables(): Promise<void> {
  if (!pool || !db) return Promise.resolve();
  ensured ??= ensureAuthTables()
    .then(async () => {
      const ifadeler = ddlsAyir(BUSINESS_DDL);
      for (let i = 0; i < ifadeler.length; i++) {
        try {
          await pool!.query(ifadeler[i]);
        } catch (err) {
          const e = err as { message?: string; code?: string };
          sonDurum = {
            durum: "hata",
            adim: i + 1,
            ifade: ifadeler[i].replace(/\s+/g, " ").slice(0, 160),
            mesaj: String(e?.message ?? err).slice(0, 300),
            kod: e?.code,
            zaman: new Date().toISOString(),
          };
          console.error(
            `[business-tables] DDL adım ${i + 1}/${ifadeler.length} başarısız:`,
            sonDurum.ifade, "->", sonDurum.mesaj, sonDurum.kod ?? ""
          );
          throw err;
        }
      }
      sonDurum = { durum: "hazir" };
    })
    .then(() => fixLegacyBusinessNotNull())
    .then(() => backfillSingleOwner())
    .then(() => undefined)
    .catch((err) => {
      // Sonraki denemede tekrar çalışsın
      ensured = null;
      if (sonDurum.durum !== "hata") {
        sonDurum = {
          durum: "hata",
          adim: 0,
          ifade: "(ddl-oncesi)",
          mesaj: String((err as Error)?.message ?? err).slice(0, 300),
          zaman: new Date().toISOString(),
        };
      }
      throw err;
    });
  return ensured;
}

/**
 * LEGACY ŞEMA UYUMU (eski çok-işletmeli template veritabanları):
 * ================================================================
 * Eski sürümlerde `kayitlar` ve `sohbet_mesajlari` tabloları
 * `business_id uuid NOT NULL` kolonuyla kurulmuştu (Supabase/çok-işletme
 * template dönemi). Yeni çok-kiracılı katman business_id YAZMAZ → PostgreSQL
 * 23502 "null value in column business_id violates not-null constraint" →
 * tüm veri rotaları 500 / "/app: Veriler yüklenemedi".
 *
 * Çözüm (VERİ KORUMALI): kolon NULLABLE yapılır; eski satırların business_id
 * değerleri AYNEN korunur, yeni satırlar user_id ile yazılır. Yalnızca kolon
 * var ve NOT NULL ise çalışır (temiz/yeni DB'lerde no-op; idempotent).
 * `alter table ... drop not null` sahiplik gerektirir — aynı bağlantı user_id
 * kolonunu başarıyla ekleyebiliyorsa bu da çalışır (aynı yetki kümesi).
 */
async function fixLegacyBusinessNotNull(): Promise<void> {
  if (!pool) return;
  for (const t of ["kayitlar", "sohbet_mesajlari"]) {
    try {
      const col = await pool.query(
        `select 1 from information_schema.columns
          where table_schema = 'public' and table_name = $1
            and column_name = 'business_id' and is_nullable = 'NO'
          limit 1`,
        [t]
      );
      if ((col.rowCount ?? 0) > 0) {
        await pool.query(`alter table ${t} alter column business_id drop not null`);
        console.log(`[business-tables] ${t}.business_id NOT NULL kaldırıldı (legacy template uyumu — veriler korundu).`);
      }
    } catch (err) {
      console.warn(`[business-tables] ${t}.business_id ayarı atlandı:`, (err as Error)?.message);
    }
  }
}

/**
 * TEK SAHİPLİ GERİYE DÖNÜK ATAMA: veritabanında yalnızca 1 kullanıcı varsa ve
 * iş tablolarında user_id'i NULL satır varsa, o satırları sahibine ata.
 * Birden fazla kullanıcı varsa ATAMA YAPILMAZ (veriler korunur, kimseye yanlış
 * atanmaz); teşhis için log basılır.
 */
async function backfillSingleOwner(): Promise<void> {
  if (!pool) return;
  try {
    const u = await pool.query(`select count(*)::int as n from users`);
    const n = Number(u.rows[0]?.n ?? 0);
    if (n !== 1) {
      // Sahipsiz satır var mı? (sadece 1'den fazla kullanıcı varsa bilgi amaçlı)
      const orphan = await pool.query(
        `select
           (select count(*) from kayitlar where user_id is null)::int +
           (select count(*) from musteriler where user_id is null)::int +
           (select count(*) from ziyaretler where user_id is null)::int +
           (select count(*) from sohbet_mesajlari where user_id is null)::int as n`
      );
      const orphans = Number(orphan.rows[0]?.n ?? 0);
      if (orphans > 0) {
        console.warn(
          `[business-tables] ${orphans} sahipsiz (user_id NULL) eski satır bulundu; ` +
            `veritabanında birden fazla kullanıcı olduğundan OTOMATİK ATAMA YAPILMADI (veriler korunuyor).`
        );
      }
      return;
    }
    const owner = await pool.query(`select id from users limit 1`);
    const userId = owner.rows[0]?.id as string | undefined;
    if (!userId) return;
    const tables = ["kayitlar", "musteriler", "ziyaretler", "sohbet_mesajlari"] as const;
    let toplam = 0;
    for (const t of tables) {
      // t sabit listeden gelir (kullanıcı girdisi değil) — interpolasyon güvenlidir
      const r = await pool.query(`update ${t} set user_id = $1 where user_id is null`, [userId]);
      toplam += Number(r.rowCount ?? 0);
    }
    if (toplam > 0) {
      console.log(`[business-tables] Tek sahipli geçiş: ${toplam} eski satır kullanıcıya atandı (${userId}).`);
    }
  } catch (err) {
    // Geriye dönük atama başarısız olsa bile akış devam etsin (tablolar kurulmuş sayılır)
    console.warn("[business-tables] Sahipsiz satır atlaması atlandı:", (err as Error)?.message);
  }
}
