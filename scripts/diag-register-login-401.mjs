/**
 * TANI: "Kayıt başarılı ama giriş 401" kök neden analizi
 * =========================================================
 * Senaryolar (HTTP + DB düzeyinde):
 *   S1 Temel: kayıt (küçük harf) → aynı bilgilerle giriş → 200 beklenir
 *   S2 Büyük harfli e-posta ile kayıt → küçük harfle giriş → 200 beklenir
 *   S3 Baştan/sondan boşluklu e-posta → temiz giriş → 200 beklenir
 *   S4 VAR olan e-posta ile YENİ şifre denemesi: kayıt "ok:true, PIN yok" döner;
 *      ardından YENİ şifreyle giriş → 401 beklenir (ESKİ hesap, ESKİ şifre)
 *   S5 Unicode NFC vs NFD: NFC kayıt → NFD giriş → ? (401 ise gizli normalize hatası)
 *   S6 DB doğrudan: her kayıt sonrası satır var mı, email byte'ları nasıl,
 *      argon2.verify(password_hash, kayıtŞifresi) DOĞRUDAN başarılı mı?
 *
 * KULLANIM: node scripts/diag-register-login-401.mjs [BASE_URL]
 * (Sunucu AUTH_RATE_REGISTER>=20 ile başlatılmalı)
 */
import pg from "pg";
import argon2 from "argon2";

const BASE = (process.argv[2] || "http://localhost:3002").replace(/\/$/, "");
const db = new pg.Pool({
  connectionString: "postgresql://postgres:postgres@127.0.0.1:5432/tailor_ledger_dev",
  connectionTimeoutMillis: 5000,
});

const results = [];
function log(senet, beklenti, gercek, not = "") {
  results.push({ senet, beklenti, gercek, not });
  console.log(`  [${gercek === beklenti ? "OK " : "!!!"}] ${senet} | beklenen: ${beklenti} | gerçek: ${gercek}${not ? ` | ${not}` : ""}`);
}

async function kayit(email, password) {
  const res = await fetch(`${BASE}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      ad: "Taner", soyad: "Test", telefon: "+90 555 111 22 33",
      email, password, passwordConfirm: password, gizliIconId: "kedi",
    }),
  });
  const json = await res.json().catch(() => null);
  return { status: res.status, json };
}

async function giris(email, password) {
  const res = await fetch(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  const json = await res.json().catch(() => null);
  return { status: res.status, json };
}

async function dbKontrol(email, sifre) {
  const r = await db.query(
    `select id, email, length(email) as uzunluk, email_verified, password_hash, created_at
       from users where email = $1 or lower(email) = lower($1)`,
    [email]
  );
  if (r.rowCount === 0) return { var: false };
  const row = r.rows[0];
  let hashDogru = null;
  if (sifre && row.password_hash) {
    try { hashDogru = await argon2.verify(row.password_hash, sifre); } catch (e) { hashDogru = `HATA: ${e.message}`; }
  }
  return {
    var: true,
    dbEmail: row.email,
    uzunluk: row.uzunluk,
    emailVerified: row.email_verified,
    hashDogru,
    hashOnek: String(row.password_hash || "").slice(0, 30),
  };
}

async function main() {
  console.log(`Tanı sunucusu: ${BASE}\n`);
  try { await fetch(`${BASE}/`, { redirect: "manual" }); } catch (e) {
    console.error("Sunucu ayakta değil:", e.message); process.exit(2);
  }

  const SIFRE = "TestSifre!2026";

  // ---- S1: Temel akış ----
  console.log("S1) Temel: kayıt → giriş");
  let r = await kayit("tan1@example.com", SIFRE);
  log("S1 kayıt", 200, r.status, JSON.stringify(r.json)?.slice(0, 80));
  let dk = await dbKontrol("tan1@example.com", SIFRE);
  log("S1 DB satırı", true, dk.var, `hashDogru=${dk.hashDogru} verified=${dk.emailVerified} hashOnek=${dk.hashOnek}`);
  r = await giris("tan1@example.com", SIFRE);
  log("S1 giriş (aynı bilgiler)", 200, r.status, JSON.stringify(r.json)?.slice(0, 60));

  // ---- S2: Büyük harfli e-posta ----
  console.log("\nS2) Büyük harfli e-posta ile kayıt → küçük harfle giriş");
  r = await kayit("Tan2@Test.COM", SIFRE);
  log("S2 kayıt", 200, r.status, `PIN: ${Boolean(r.json?.recoveryPin)}`);
  dk = await dbKontrol("tan2@test.com", SIFRE);
  log("S2 DB email", "tan2@test.com", dk.dbEmail, `hashDogru=${dk.hashDogru}`);
  r = await giris("tan2@test.com", SIFRE);
  log("S2 giriş (küçük harf)", 200, r.status);
  r = await giris("Tan2@Test.COM", SIFRE);
  log("S2 giriş (orijinal büyük harf)", 200, r.status);

  // ---- S3: Boşluklu e-posta ----
  console.log("\nS3) Baştan/sondan boşluklu e-posta");
  r = await kayit("  tan3@example.com  ", SIFRE);
  log("S3 kayıt", 200, r.status);
  dk = await dbKontrol("tan3@example.com", SIFRE);
  log("S3 DB email (trim?)", "tan3@example.com", dk.dbEmail, `uzunluk=${dk.uzunluk}`);
  r = await giris("tan3@example.com", SIFRE);
  log("S3 giriş (temiz)", 200, r.status);
  r = await giris("  tan3@example.com  ", SIFRE);
  log("S3 giriş (boşluklu)", 200, r.status);

  // ---- S4: VAR olan e-posta + YENİ şifre (en olası kök neden senaryosu) ----
  console.log("\nS4) E-posta zaten kayıtlı → 'kayıt' yanıtı → yeni şifreyle giriş");
  r = await kayit("tan1@example.com", "YeniSifre!999");
  log("S4 kayıt yanıtı (varlık sızmaz şablonu)", "200+PIN yok", r.status === 200 && !r.json?.recoveryPin ? "200+PIN yok" : `200+PIN var! status=${r.status}`, JSON.stringify(r.json)?.slice(0, 60));
  r = await giris("tan1@example.com", "YeniSifre!999");
  log("S4 YENİ şifreyle giriş", 401, r.status, "← kullanıcı 'kayıt oldum' sanıp yeni şifreyle denerse 401!");
  r = await giris("tan1@example.com", SIFRE);
  log("S4 ESKİ (orijinal) şifreyle giriş", 200, r.status, "← eski hesabın gerçek şifresi hâlâ çalışıyor");

  // ---- S5: Unicode NFC vs NFD (AYNI yerel kısım — doğru kurgu) ----
  console.log("\nS5) Unicode e-posta: NFC kayıt → NFD giriş (aynı görünen, farklı byte)");
  const nfc = "umit\u0308-s5@test.com".normalize("NFC"); // ü = U+00FC
  const nfd = "umit\u0308-s5@test.com".normalize("NFD"); // u + U+0308
  r = await kayit(nfc, SIFRE);
  log("S5 NFC kayıt", 200, r.status, `PIN: ${Boolean(r.json?.recoveryPin)}`);
  dk = await dbKontrol(nfc, SIFRE);
  log("S5 DB email", "NFC form", dk.dbEmail === nfc ? "NFC (eşleşti)" : `FARKLI: ${JSON.stringify(dk.dbEmail)}`, `uzunluk=${dk.uzunluk} hashDogru=${dk.hashDogru}`);
  r = await giris(nfd, SIFRE);
  log("S5 NFD giriş", 200, r.status, r.status === 200 ? "← NFD fallback + self-heal çalıştı (düzeltme sonrası beklenen)" : "← HÂLÂ 401: normalize düzeltmesi eksik");
  // NFD girişten sonra satır NFC'ye yükseldi mi?
  dk = await dbKontrol(nfc, SIFRE);
  log("S5 self-heal: satır NFC'de", true, dk.dbEmail === nfc, JSON.stringify(dk.dbEmail));
  // Temizle
  await db.query("delete from users where email = any($1)", [[nfc, nfd]]);

  // ---- S6: Özet ----
  console.log("\nS6) DB özeti (tan test kullanıcıları):");
  const ozet = await db.query(
    `select email, length(email) as len, email_verified, created_at
       from users where email like 'tan%@example.com' or email like '%nfc@test.com' or email like '%nfd@test.com'
      order by created_at`
  );
  for (const row of ozet.rows) {
    console.log(`  - ${JSON.stringify(row.email)} (len=${row.len}, verified=${row.email_verified})`);
  }

  const anomali = results.filter((x) => x.gercek !== x.beklenti && !x.beklenti.includes("olsaydı"));
  console.log(`\n=== ÖZET: ${results.length - anomali.length}/${results.length} beklenti karşılandı ===`);
  if (anomali.length) {
    console.log("Anomaliler (beklenti dışı):");
    for (const a of anomali) console.log(`  - ${a.senet}: beklenen=${a.beklenti} gerçek=${a.gercek} ${a.not}`);
  }
  await db.end();
}

main().catch(async (e) => {
  console.error("Tanı hatası:", e);
  await db.end().catch(() => undefined);
  process.exit(2);
});
