/**
 * ESKİ (GÖÇ ÖNCESİ) KULLANICI TOHUMLAMA — test amaçlı
 * ====================================================
 * tailor_ledger_dev test DB'sesine "eski formatta" bir kullanıcı ekler:
 *   - metin tabanlı gizli nesne ('Saat'), gizli_icon_id boş
 *   - email_verified = false (eski akışta doğrulama bekleyen kullanıcı)
 *   - plan = 'pro' (abonelik kaydı — göçte KORUNMALI)
 *   - 6 haneli PIN (hash'li), pin_unique_key NULL (göç öncesi kayıt)
 *
 * Ardından GERÇEK migration dosyasını (scripts/migration-pin-gizli-simge.sql)
 * çalıştırır ve sonuçları doğrular. Böylece:
 *   - migration SQL'inin sözdizimi ve etkisi test edilmiş olur
 *   - eski kullanıcı verilerinin (şifre, e-posta, abonelik) korunduğu görünür
 *
 * KULLANIM (sıra önemli):
 *   1) node scripts/reset-auth-testdb.mjs          (temiz DB)
 *   2) Test sunucusunu bir kez başlatıp herhangi bir auth endpoint'ine istek at
 *      (tabloları oluşturur):  Invoke-WebRequest http://localhost:3002/api/auth/me
 *   3) node scripts/seed-legacy-test-user.mjs
 *
 * YALNIZCA yerel tailor_ledger_dev DB'isine yazar; app_db/nocta'ya DOKUNMAZ.
 */
import pg from "pg";
import argon2 from "argon2";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import path from "node:path";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const pool = new pg.Pool({
  connectionString: "postgresql://postgres:postgres@127.0.0.1:5432/tailor_ledger_dev",
  connectionTimeoutMillis: 5000,
});

const LEGACY_EMAIL = "eski.kullanici@example.com";
const LEGACY_PASS = "EskiSifre!2026";
const LEGACY_PIN = "654321";
const LEGACY_ICON_ESKI = "Saat"; // metin tabanlı eski seçim

const argonOpts = { type: argon2.argon2id, memoryCost: 65536, timeCost: 3, parallelism: 4 };

async function main() {
  const client = await pool.connect();
  try {
    // Tablolar var mı? (sunucu bir kez başlatılıp auth endpoint'ine istek atılmalı)
    const tabloVar = await client.query(
      `select count(*)::int as n from information_schema.tables where table_name = 'users'`
    );
    if (tabloVar.rows[0].n === 0) {
      throw new Error(
        "users tablosu yok. Önce test sunucusunu başlatıp http://localhost:3002/api/auth/me adresine bir istek gönderin (tabloları oluşturur)."
      );
    }

    // Mevcut şifre hash'ini AL (korunum doğrulaması için)
    const onceki = await client.query(
      `select id, password_hash, email, plan from users where email = $1`,
      [LEGACY_EMAIL]
    );
    const sifreHashOnce = onceki.rows[0]?.password_hash ?? null;

    const passwordHash = await argon2.hash(LEGACY_PASS, argonOpts);
    const pinHash = await argon2.hash(LEGACY_PIN, argonOpts);

    await client.query("BEGIN");
    try {
      // 1) Eski formatta kullanıcı (gizli_icon_id bilinçli olarak BOŞ bırakılır — göç dolduracak)
      const ins = await client.query(
        `insert into users (ad, soyad, telefon, email, password_hash, gizli_nesne, anne_adi_son_iki, telefon_son_dort,
                            email_verified, role, plan, status)
         values ('Eski', 'Kullanıcı', '+90 555 999 88 77', $1, $2, $3, 'ce', '8877',
                 false, 'user', 'pro', 'active')
         on conflict (email) do update
           set password_hash = excluded.password_hash,
               gizli_nesne = excluded.gizli_nesne,
               email_verified = false,
               plan = 'pro',
               updated_at = now()
         returning id, (xmax = 0) as newly_inserted`,
        [LEGACY_EMAIL, passwordHash, LEGACY_ICON_ESKI]
      );
      const userId = ins.rows[0].id;

      // 2) PIN kaydı (göç öncesi gibi: pin_unique_key NULL)
      await client.query(
        `insert into recovery_pins (user_id, pin_hash)
         select $1, $2
         where not exists (select 1 from recovery_pins where user_id = $1)`,
        [userId, pinHash]
      );
      await client.query("COMMIT");
    } catch (e) {
      await client.query("ROLLBACK");
      throw e;
    }

    // 3) GERÇEK migration dosyasını çalıştır (idempotent — ensure-tables ile aynı ifadeler)
    const migrationSql = readFileSync(path.join(__dirname, "migration-pin-gizli-simge.sql"), "utf8");
    await pool.query(migrationSql);

    // 4) Doğrula
    const dogr = await client.query(
      `select u.email, u.gizli_icon_id, u.email_verified, u.plan, u.password_hash,
              (p.pin_unique_key is null) as pin_anahtarsiz
         from users u left join recovery_pins p on p.user_id = u.id
        where u.email = $1`,
      [LEGACY_EMAIL]
    );
    const r = dogr.rows[0];
    console.log("Legacy kullanıcı tohumlandı + migration çalıştırıldı:");
    console.log("  email          :", r.email);
    console.log("  gizli_icon_id  :", r.gizli_icon_id, r.gizli_icon_id === "saat" ? "(Saat → saat ✓)" : "(BEKLENEN: saat ✗)");
    console.log("  email_verified :", r.email_verified, "(true olmalı — doğrulama kaldırıldı)");
    console.log("  plan           :", r.plan, "(pro olmalı — abonelik korundu)");
    console.log("  şifre hash değişti mi:", sifreHashOnce && sifreHashOnce !== r.password_hash ? "EVTET (tohum yenilendi)" : "HAYIR");
    console.log("  PIN anahtarsız (NULL):", r.pin_anahtarsiz, "(göç öncesi kayıt — backfill ilk kurtarmada olacak)");

    const basarili =
      r.gizli_icon_id === "saat" && r.email_verified === true && r.plan === "pro";
    if (!basarili) {
      console.error("MIGRATION DOĞRULAMASI BAŞARISIZ");
      process.exit(1);
    }
    console.log("Migration doğrulaması BAŞARILI.");
  } finally {
    client.release();
    await pool.end();
  }
}

main().catch((e) => {
  console.error("Seed hatası:", e.message);
  process.exit(1);
});
