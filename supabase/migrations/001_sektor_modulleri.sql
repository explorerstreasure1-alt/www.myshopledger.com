-- ============================================================
-- MyShopLedger — Sektör modülleri migration'ı (001)
-- Proje: lwujklmjjoaubjbxaukn
--
-- GÜVENLİK:
--  * Tamamı idempotent (create ... if not exists / add column if not exists
--    / drop policy if exists + create policy). İkinci kez çalıştırılabilir.
--  * HİÇBİR mevcut veri silinmez/güncellenmez (tek istisna: aşağıda açıkça
--    belirtilen "mevcut işletmelere terzi sektörü mühürleme" UPDATE'i —
--    sadece NULL olan sectors kolonunu doldurur, satır silmez/değiştirmez).
--  * Supabase SQL Editor'e yapıştırarak çalıştırılır.
--
-- DEPLOY NOTU: Bu SQL, yeni kod (sektör modülleri) Vercel'e çıkkadan
-- HEMEN ÖNCE veya aynı anda çalıştırılmalı. Çalıştırılmazsa yeni API
-- rotaları "table ... does not exist" hatası verir (çekirdek defter
-- çalışmaya devam eder; sector-data katmanı hatayı düzgün bildirir).
-- ============================================================

-- ------------------------------------------------------------
-- 1) businesses.sektor kolonu (ilk girişte sektör seçimi)
--    NULL = henüz seçim yapmadı → seçim ekranı açılır.
-- ------------------------------------------------------------
alter table businesses
  add column if not exists sektor varchar(30);

-- GERİYE DÖNÜK UYUM: Bu migration'dan ÖNCE açılmış tüm işletmeler
-- mevcut davranışlarını korur (uygulama terzi mirasıdır) → 'terzi' mührü.
-- Yeni kayıtlar NULL kalır ve ilk girişte sektör seçimini görür.
-- Yalnızca NULL satırları etkiler; mevcut veri asla değişmez/silinmez.
update businesses set sektor = 'terzi' where sektor is null;

-- ------------------------------------------------------------
-- 2) YENİ TABLOLAR (hepsi business_id kiracılı + RLS)
-- ------------------------------------------------------------

-- 2a) Teknik servis kayıtları
create table if not exists servis_kayitlari (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  servis_no varchar(30) not null,
  musteri_id uuid references musteriler(id) on delete set null,
  musteri_ad text not null default '',
  musteri_soyad text not null default '',
  musteri_telefon text not null default '',
  cihaz_turu varchar(40) not null default '',
  marka varchar(60) not null default '',
  model varchar(80) not null default '',
  imei varchar(40) not null default '',
  seri_no varchar(60) not null default '',
  renk varchar(40) not null default '',
  ariza_bildirim text not null default '',
  ariza_aciklama text not null default '',
  inceleme_sonucu text not null default '',
  yapilacak_islem text not null default '',
  yedek_parcalar text not null default '',
  iscilik_ucreti numeric(14,2) not null default 0,
  parca_maliyeti numeric(14,2) not null default 0,
  toplam_ucret numeric(14,2) not null default 0,
  tahmini_teslim date,
  kapora numeric(14,2) not null default 0,
  kalan numeric(14,2) not null default 0,
  ekran_durumu text not null default '',
  kasa_durumu text not null default '',
  aciliyor_mu boolean not null default true,
  hasar_aciklama text not null default '',
  aksesuarlar text not null default '',
  durum varchar(30) not null default 'teslim_alindi',
  odeme_tipi varchar(20) not null default 'Nakit',
  garanti_baslangic date,
  garanti_ay integer not null default 0,
  garanti_bitis date,
  teslim_tarihi date,
  kapora_islendi boolean not null default false,
  gelir_islendi boolean not null default false,
  olusturma_zamani timestamptz not null default now(),
  guncelleme_zamani timestamptz not null default now()
);
create index if not exists servis_business_idx on servis_kayitlari(business_id);
create index if not exists servis_no_uidx on servis_kayitlari(business_id, servis_no);
create index if not exists servis_durum_idx on servis_kayitlari(business_id, durum);
create index if not exists servis_musteri_idx on servis_kayitlari(musteri_id);

-- 2b) Servis durum geçmişi (her durum değişikliği tarih/saat ile)
create table if not exists servis_durum_gecmisi (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  servis_id uuid not null references servis_kayitlari(id) on delete cascade,
  durum varchar(30) not null,
  tarih timestamptz not null default now()
);
create index if not exists servis_gecmis_idx on servis_durum_gecmisi(business_id, servis_id);

-- 2c) Servis numarası sayacı (işletme başına atomik artış)
create table if not exists servis_sayac (
  business_id uuid not null references businesses(id) on delete cascade,
  prefix varchar(10) not null,
  sir integer not null default 0,
  primary key (business_id, prefix)
);

-- 2d) Terzi ölçü defteri (append-only: geçmiş korunur, satır güncellenmez)
create table if not exists olcu_kayitlari (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  musteri_id uuid not null references musteriler(id) on delete cascade,
  tarih date not null default CURRENT_DATE,
  boy numeric(6,2),
  bel numeric(6,2),
  gogus numeric(6,2),
  omuz numeric(6,2),
  kol numeric(6,2),
  paca numeric(6,2),
  diger_olculer text not null default '',
  kiyafet_turu varchar(60) not null default '',
  yapilacak_islem text not null default '',
  prova_tarihi date,
  teslim_tarihi date,
  iscilik_ucreti numeric(14,2) not null default 0,
  malzeme_maliyeti numeric(14,2) not null default 0,
  olusturma_zamani timestamptz not null default now()
);
create index if not exists olcu_business_idx on olcu_kayitlari(business_id);
create index if not exists olcu_musteri_idx on olcu_kayitlari(musteri_id);

-- 2e) Ayakkabı tamircisi işleri
create table if not exists ayakkabi_isleri (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  is_no varchar(30) not null,
  musteri_id uuid references musteriler(id) on delete set null,
  musteri_ad text not null default '',
  musteri_telefon text not null default '',
  marka varchar(60) not null default '',
  model varchar(80) not null default '',
  tur varchar(40) not null default '',
  islemler text[] not null default '{}',
  malzeme text not null default '',
  malzeme_maliyeti numeric(14,2) not null default 0,
  iscilik_ucreti numeric(14,2) not null default 0,
  teslim_tarihi date,
  durum varchar(20) not null default 'alindi',
  "not" text not null default '',
  olusturma_zamani timestamptz not null default now(),
  guncelleme_zamani timestamptz not null default now()
);
create index if not exists ayakkabi_business_idx on ayakkabi_isleri(business_id);
create index if not exists ayakkabi_musteri_idx on ayakkabi_isleri(musteri_id);

-- 2f) Kuru temizleme toplu siparişleri (tek müşteri + çok kıyafet)
create table if not exists kt_siparisler (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  siparis_no varchar(30) not null,
  musteri_id uuid references musteriler(id) on delete set null,
  musteri_ad text not null default '',
  musteri_telefon text not null default '',
  durum varchar(20) not null default 'alindi',
  teslim_tarihi date,
  "not" text not null default '',
  olusturma_zamani timestamptz not null default now(),
  guncelleme_zamani timestamptz not null default now()
);
create index if not exists kt_business_idx on kt_siparisler(business_id);
create index if not exists kt_musteri_idx on kt_siparisler(musteri_id);

create table if not exists kt_siparis_parcalari (
  id uuid primary key default gen_random_uuid(),
  business_id uuid not null references businesses(id) on delete cascade,
  siparis_id uuid not null references kt_siparisler(id) on delete cascade,
  kiyafet_turu varchar(60) not null default '',
  marka varchar(60) not null default '',
  model varchar(80) not null default '',
  renk varchar(40) not null default '',
  kumas varchar(60) not null default '',
  leke_bilgisi text not null default '',
  hasar_bilgisi text not null default '',
  temizlik_islemi varchar(120) not null default '',
  parca_fiyati numeric(14,2) not null default 0,
  durum varchar(20) not null default 'alindi'
);
create index if not exists kt_parca_idx on kt_siparis_parcalari(business_id, siparis_id);

-- 2g) Sektör ayarları (işletmeye özel WhatsApp şablonları vb.)
create table if not exists sektor_ayarlar (
  business_id uuid primary key references businesses(id) on delete cascade,
  wa_sablonler jsonb not null default '{}'::jsonb
);

-- 2h) Şifre kurtarma bilgileri (auth kullanıcısına bağlı; PIN hash'li)
create table if not exists kurtarma_bilgileri (
  user_id uuid primary key references auth.users(id) on delete cascade,
  anne_ad_hash text not null default '',
  telefon_son4 varchar(4) not null default '',
  gizli_nesne varchar(40) not null default '',
  pin_hash text not null default '',
  deneme integer not null default 0,
  kilitliye_kadar timestamptz,
  reset_token_hash text,
  reset_token_expires timestamptz,
  guncelleme_zamani timestamptz not null default now()
);

-- ------------------------------------------------------------
-- 3) RLS: herkes SADECE kendi işletmesinin satırlarını görür
--    (mevcut "own <tablo>" deseninin aynısı)
-- ------------------------------------------------------------
alter table servis_kayitlari enable row level security;
alter table servis_durum_gecmisi enable row level security;
alter table servis_sayac enable row level security;
alter table olcu_kayitlari enable row level security;
alter table ayakkabi_isleri enable row level security;
alter table kt_siparisler enable row level security;
alter table kt_siparis_parcalari enable row level security;
alter table sektor_ayarlar enable row level security;

drop policy if exists "own servis_kayitlari" on servis_kayitlari;
create policy "own servis_kayitlari" on servis_kayitlari
  for all using (business_id in (select id from businesses where owner_id = auth.uid()))
  with check (business_id in (select id from businesses where owner_id = auth.uid()));

drop policy if exists "own servis_durum_gecmisi" on servis_durum_gecmisi;
create policy "own servis_durum_gecmisi" on servis_durum_gecmisi
  for all using (business_id in (select id from businesses where owner_id = auth.uid()))
  with check (business_id in (select id from businesses where owner_id = auth.uid()));

drop policy if exists "own servis_sayac" on servis_sayac;
create policy "own servis_sayac" on servis_sayac
  for all using (business_id in (select id from businesses where owner_id = auth.uid()))
  with check (business_id in (select id from businesses where owner_id = auth.uid()));

drop policy if exists "own olcu_kayitlari" on olcu_kayitlari;
create policy "own olcu_kayitlari" on olcu_kayitlari
  for all using (business_id in (select id from businesses where owner_id = auth.uid()))
  with check (business_id in (select id from businesses where owner_id = auth.uid()));

drop policy if exists "own ayakkabi_isleri" on ayakkabi_isleri;
create policy "own ayakkabi_isleri" on ayakkabi_isleri
  for all using (business_id in (select id from businesses where owner_id = auth.uid()))
  with check (business_id in (select id from businesses where owner_id = auth.uid()));

drop policy if exists "own kt_siparisler" on kt_siparisler;
create policy "own kt_siparisler" on kt_siparisler
  for all using (business_id in (select id from businesses where owner_id = auth.uid()))
  with check (business_id in (select id from businesses where owner_id = auth.uid()));

drop policy if exists "own kt_siparis_parcalari" on kt_siparis_parcalari;
create policy "own kt_siparis_parcalari" on kt_siparis_parcalari
  for all using (business_id in (select id from businesses where owner_id = auth.uid()))
  with check (business_id in (select id from businesses where owner_id = auth.uid()));

drop policy if exists "own sektor_ayarlar" on sektor_ayarlar;
create policy "own sektor_ayarlar" on sektor_ayarlar
  for all using (business_id in (select id from businesses where owner_id = auth.uid()))
  with check (business_id in (select id from businesses where owner_id = auth.uid()));

-- kurtarma_bilgileri: yalnızca sahibi okur/yazar (API service-role ile de çalışır)
alter table kurtarma_bilgileri enable row level security;
drop policy if exists "own kurtarma" on kurtarma_bilgileri;
create policy "own kurtarma" on kurtarma_bilgileri
  for all using (user_id = auth.uid()) with check (user_id = auth.uid());

-- ------------------------------------------------------------
-- 4) Atomik sayaç fonksiyonu (servis no: TS-2026-0001 biçimi)
--    Sahiplik kontrolü fonksiyon içinde yapılır (security definer + RLS
--    fonksiyonlara işlemez; bu yüzden auth.uid() kontrolü şart).
-- ------------------------------------------------------------
create or replace function sonraki_sayac(b uuid, p text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  n integer;
begin
  if auth.uid() is null or not exists (
    select 1 from businesses where id = b and owner_id = auth.uid()
  ) then
    raise exception 'yetkisiz';
  end if;
  insert into servis_sayac(business_id, prefix, sir)
  values (b, p, 1)
  on conflict (business_id, prefix)
  do update set sir = servis_sayac.sir + 1
  returning sir into n;
  return p || '-' || to_char(now(), 'YYYY') || '-' || lpad(n::text, 4, '0');
end;
$$;

-- ------------------------------------------------------------
-- 5) YENİ ÜYE TETİKLEYİCİSİ — boş hesapla başlatma
--    Eski davranış: kira 1500 / aylık 250 / açılış bakiyesi 125 tohumluyordu.
--    Yeni davranış: tüm başlangıç değerleri 0 (gelir/gider/net/nakit/kart/
--    havale/müşteri/sipariş/işlem = 0). Sadece YENİ kullanıcıları etkiler;
--    mevcut kullanıcıların ayarlar satırlarına DOKUNULMAZ.
-- ------------------------------------------------------------
create or replace function handle_new_user()
returns trigger
language plpgsql
security definer
as $$
declare
  b_id uuid;
begin
  insert into profiles(id, email)
  values (new.id, new.email)
  on conflict (id) do update set email = excluded.email;

  insert into businesses(owner_id, name, trial_ends_at)
  values (new.id, 'My Shop', now() + interval '7 days')
  returning id into b_id;

  -- Boş hesap: kira 0, aylık karşılık 0, açılış bakiyesi 0.
  insert into ayarlar(isletme_adi, kira_tutari, kira_periyodu, aylik_kira_karsiligi, para_birimi, kira_sonraki_tarih, acilis_bakiyesi, ai_motor, ollama_model, whatsapp_alici, whatsapp_isletme, wa_sablon_alindi, wa_sablon_hazir, google_yorum_link, business_id)
  values ('My Shop', 0, 1, 0, 'USD', null, 0, 'otomatik', 'gemma3:4b', '', '', '', '', '', b_id);

  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function handle_new_user();

-- ------------------------------------------------------------
-- 6) businesses.sektor için RLS zaten "own businesses" policy'siyle
--    korunuyor (kolon ekleme policy'yi etkilemez). Ek işlemsiz.
-- ------------------------------------------------------------
