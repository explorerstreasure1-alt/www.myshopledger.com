/**
 * TANI + DOĞRULAMA: Unicode NFC/NFD e-posta senaryoları
 * ======================================================
 * D1 NFC kayıt → NFD giriş: DÜZELTME SONRASI 200 beklenir
 *    (getUserByEmail NFD fallback'i satırı NFC'ye yükseltir — self-heal)
 * D2 Doğrudan NFD satırı (düzeltme öncesi kayıt simülasyonu) → NFC giriş: 200 + satır NFC'ye döner
 * D3 NFD eski satır varken NFC ile yeniden kayıt: YENİ KIMLIK OLUŞMAZ (emailExists şablonu), satır sayısı 1 kalır
 * D4 NFC kayıt → NFC giriş (norm akış regresyonu): 200
 *
 * KULLANIM: node scripts/diag-nfc-nfd.mjs [BASE_URL]
 */
import pg from "pg";
import argon2 from "argon2";

const BASE = (process.argv[2] || "http://localhost:3002").replace(/\/$/, "");
const pool = new pg.Pool({
  connectionString: "postgresql://postgres:postgres@127.0.0.1:5432/tailor_ledger_dev",
  connectionTimeoutMillis: 5000,
});

const SIFRE = "TestSifre!2026";
const nfcEmail = "umit\u0308-test@example.com".normalize("NFC"); // ü = U+00FC (tek kod noktası)
const nfdEmail = "umit\u0308-test@example.com".normalize("NFD"); // u + U+0308 (ayrı kod noktaları)

let passed = 0;
let failed = 0;
function check(name, cond, detay = "") {
  if (cond) { passed++; console.log(`  PASS  ${name}`); }
  else { failed++; console.log(`  FAIL  ${name}${detay ? ` — ${detay}` : ""}`); }
}

async function kayit(email, password = SIFRE) {
  const res = await fetch(`${BASE}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ad: "Ümit", soyad: "Test", telefon: "+905551112233", email, password, passwordConfirm: password, gizliIconId: "kedi" }),
  });
  return { status: res.status, json: await res.json().catch(() => null) };
}

async function giris(email, password = SIFRE) {
  const res = await fetch(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  return { status: res.status, json: await res.json().catch(() => null) };
}

async function satirlar() {
  const r = await pool.query(
    "select id, email, length(email) as len from users where email like '%-test@example.com' order by created_at"
  );
  return r.rows;
}

async function temizle() {
  await pool.query("delete from users where email like '%-test@example.com'");
}

async function main() {
  console.log(`NFC: ${JSON.stringify(nfcEmail)} (len ${nfcEmail.length})`);
  console.log(`NFD: ${JSON.stringify(nfdEmail)} (len ${nfdEmail.length})`);
  console.log(`Görsel olarak aynı: ${nfcEmail.normalize("NFC") === nfdEmail.normalize("NFC")}\n`);

  try { await fetch(`${BASE}/`, { redirect: "manual" }); } catch (e) {
    console.error("Sunucu ayakta değil:", e.message); process.exit(2);
  }

  // ---- D1: NFC kayıt → NFD giriş (düzeltme sonrası 200 beklenir) ----
  console.log("D1) NFC kayıt → NFD giriş");
  await temizle();
  let r = await kayit(nfcEmail);
  check("D1 NFC kayıt 200 + PIN", r.status === 200 && Boolean(r.json?.recoveryPin), `status=${r.status}`);
  r = await giris(nfdEmail);
  check("D1 NFD giriş → 200 (NFD fallback çalıştı)", r.status === 200, `status=${r.status} ${JSON.stringify(r.json)?.slice(0, 60)}`);
  let sat = await satirlar();
  check("D1 satır NFC'ye yükseltildi (self-heal)", sat.length === 1 && sat[0].email === nfcEmail, JSON.stringify(sat.map((s) => s.email)));

  // ---- D2: Doğrudan NFD satırı (eski kayıt simülasyonu) → NFC giriş ----
  console.log("\nD2) Legacy NFD satırı → NFC giriş");
  await temizle();
  const hash = await argon2.hash(SIFRE, { type: argon2.argon2id, memoryCost: 65536, timeCost: 3, parallelism: 4 });
  await pool.query(
    `insert into users (ad, soyad, telefon, email, password_hash, gizli_icon_id, email_verified, role, plan, status)
     values ('Ümit', 'Legacy', '+905551112233', $1, $2, 'kedi', true, 'user', 'free', 'active')`,
    [nfdEmail, hash]
  );
  r = await giris(nfcEmail);
  check("D2 NFC giriş → 200 (legacy NFD satır fallback ile bulundu)", r.status === 200, `status=${r.status}`);
  sat = await satirlar();
  check("D2 satır NFC'ye yükseltildi", sat.length === 1 && sat[0].email === nfcEmail, JSON.stringify(sat.map((s) => s.email)));
  r = await giris(nfcEmail);
  check("D2 ikinci NFC giriş → 200 (doğrudan eşleşme)", r.status === 200, `status=${r.status}`);

  // ---- D3: NFD eski satır varken NFC yeniden kayıt → çift kimlik OLUŞMAZ ----
  console.log("\nD3) Legacy NFD satır varken yeniden kayıt");
  await temizle();
  await pool.query(
    `insert into users (ad, soyad, telefon, email, password_hash, gizli_icon_id, email_verified, role, plan, status)
     values ('Ümit', 'Legacy2', '+905551112233', $1, $2, 'kedi', true, 'user', 'free', 'active')`,
    [nfdEmail, hash]
  );
  r = await kayit(nfcEmail);
  check("D3 yeniden kayıt → 200 + PIN YOK (varlık şablonu, çift kimlik yok)", r.status === 200 && r.json?.recoveryPin === null, `status=${r.status} ${JSON.stringify(r.json)?.slice(0, 60)}`);
  sat = await satirlar();
  check("D3 satır sayısı 1 (NFC kimliği oluşmadı)", sat.length === 1, `adet=${sat.length} ${JSON.stringify(sat.map((s) => s.email))}`);

  // ---- D4: Norm akış regresyonu ----
  console.log("\nD4) Norm akış: NFC kayıt → NFC giriş");
  await temizle();
  r = await kayit(nfcEmail);
  check("D4 kayıt 200", r.status === 200, `status=${r.status}`);
  r = await giris(nfcEmail);
  check("D4 giriş 200", r.status === 200, `status=${r.status}`);
  r = await giris(nfcEmail.toUpperCase().replace("Ü", "\u00DC")); // büyük harfli varyant
  check("D4 büyük harfli giriş 200 (lowercase normalizasyonu)", r.status === 200, `status=${r.status}`);

  await temizle();
  console.log(`\n${"=".repeat(50)}`);
  console.log(`SONUÇ: ${passed} başarılı, ${failed} başarısız`);
  await pool.end();
  process.exit(failed > 0 ? 1 : 0);
}

main().catch(async (e) => {
  console.error("HATA:", e);
  await pool.end().catch(() => undefined);
  process.exit(2);
});
