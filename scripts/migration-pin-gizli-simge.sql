-- ============================================================
-- GÖÇ: GİZLİ SİMGE + BENZERSİZ 6 HANELİ PIN + E-POSTA DOĞRULAMA KALDIRMA
-- ============================================================
-- Bu dosya IDEMPOTENTtir: tekrar tekrar çalıştırılabilir.
-- Neon SQL Editor'ünde (veya psql ile) çalıştırın.
--
-- KORUNAN VERİLER (bu göç onlara DOKUNMAZ):
--   - Mevcut kullanıcı hesapları, e-posta adresleri, şifre hash'leri
--   - Abonelik kayıtları (users.plan, users.status) ve LemonSqueezy/Polar entegrasyonu
--   - İş tabloları (kayitlar, ayarlar, musteriler, ziyaretler, sohbet_mesajlari)
--   - Tenant/iskonto ilişkileri
--
-- YAPILANLAR:
--   1. users.gizli_icon_id kolonu (yeni gizli simge kimliği — icon_id)
--   2. recovery_pins.pin_unique_key kolonu + UNIQUE indeks
--      (aynı 6 haneli PIN iki hesaba atanamaz — DB seviyesi garanti)
--   3. Eski metin tabanlı "gizli nesne" değerlerinin ikon kimliklerine taşınması
--   4. email_verified bayrağının true yapılması (doğrulama sistemi kaldırıldı;
--      giriş artık bu bayrakla kilitlenmiyor — mevcut şifreler ETKİLENMEZ)
-- ============================================================

-- 1) Yeni gizli simge kimliği kolonu
ALTER TABLE users ADD COLUMN IF NOT EXISTS gizli_icon_id TEXT NOT NULL DEFAULT '';

-- 2) PIN benzersizlik anahtarı (HMAC-SHA256, deterministik) + UNIQUE indeks.
--    NULL'a izin verilir: göç öncesi eski PIN kayıtları anahtarsızdır; kullanıcı
--    PIN'i ilk kurtarmada doğrulayınca uygulama tarafından geriye dönük eklenir.
ALTER TABLE recovery_pins ADD COLUMN IF NOT EXISTS pin_unique_key TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS recovery_pins_pin_unique_key_uq
  ON recovery_pins(pin_unique_key);

-- 3) Eski metin tabanlı gizli nesne → ikon kimliği göçü.
--    Yalnızca gizli_icon_id boş olan satırları etkiler (idempotent).
--    "Diğer" eşlenmez: bu kullanıcılar yönetici kurtarma kodu akışını kullanır.
UPDATE users SET gizli_icon_id = 'saat'     WHERE gizli_icon_id = '' AND gizli_nesne = 'Saat';
UPDATE users SET gizli_icon_id = 'yuzuk'    WHERE gizli_icon_id = '' AND gizli_nesne = 'Yüzük';
UPDATE users SET gizli_icon_id = 'anahtar'  WHERE gizli_icon_id = '' AND gizli_nesne = 'Anahtar';
UPDATE users SET gizli_icon_id = 'kalem'    WHERE gizli_icon_id = '' AND gizli_nesne = 'Kalem';
UPDATE users SET gizli_icon_id = 'kitap'    WHERE gizli_icon_id = '' AND gizli_nesne = 'Kitap';
UPDATE users SET gizli_icon_id = 'bileklik' WHERE gizli_icon_id = '' AND gizli_nesne = 'Bileklik';

-- 4) E-posta doğrulama kaldırıldı: tüm hesaplar doğrulanmış sayılır.
--    (Yalnızca bayrak değişir; şifre/e-posta/abonelik verilerine dokunulmaz.)
UPDATE users SET email_verified = TRUE WHERE email_verified = FALSE;

-- ============================================================
-- DOĞRULAMA (isteğe bağlı — migration sonrası çalıştırın):
--   SELECT count(*) FROM users WHERE gizli_icon_id = '';                -- eşlenemeyen ("Diğer") kullanıcılar
--   SELECT count(*) FROM recovery_pins WHERE pin_unique_key IS NULL;    -- henüz backfill edilmemiş eski PIN'ler
--   SELECT indexname FROM pg_indexes WHERE indexname = 'recovery_pins_pin_unique_key_uq';
-- ============================================================
