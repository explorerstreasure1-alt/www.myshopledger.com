/**
 * POLAR WEBHOOK UÇTAN UCA TEST — imzalı olay → users.plan eşitleme
 * =================================================================
 * Gerçek POLAR_WEBHOOK_SECRET (.env.local) ile Polar SDK'sının imza algoritmasını
 * (HMAC-SHA256 over "${webhook-id}.${timestamp}.${body}" → "v1,<base64>") TAKLIT EDEREK
 * imzalı olaylar üretir ve /api/billing/polar-webhook rotasına gönderir.
 *
 * Doğrulananlar:
 *   1. Geçerli imza + order.paid (external_customer_id) → plan='pro'
 *   2. Geçerli imza + order.paid (yalnızca customer_email) → e-posta çözümlemesi → plan='pro'
 *   3. Geçerli imza + subscription.revoked → plan='free'
 *   4. Bilinmeyen olay türü (product.created) → 200 handled:false (plan değişmez)
 *   5. BOZUK imza → 403 (fail-closed, plan değişmez)
 *   6. İmzasız istek → 403
 *
 * ÖNKOŞUL: test sunucusu çalışıyor (port 3002, tailor_ledger_dev, .env.local yüklü):
 *   cmd /c scripts\dev-auth-server.cmd
 * KULLANIM: node scripts/test-polar-webhook.mjs [BASE_URL]
 */
import pg from "pg";
import crypto from "node:crypto";
import { config as loadEnv } from "dotenv";

loadEnv({ path: ".env.local", quiet: true });

const BASE = (process.argv[2] || "http://localhost:3002").replace(/\/$/, "");
const SECRET = (process.env.POLAR_WEBHOOK_SECRET || "").trim();
const TEST_EMAIL = "webhooktest@example.com";

let passed = 0;
let failed = 0;
const failures = [];

function check(name, cond, detay = "") {
  if (cond) {
    passed++;
    console.log(`  PASS  ${name}`);
  } else {
    failed++;
    failures.push(name + (detay ? ` — ${detay}` : ""));
    console.log(`  FAIL  ${name}${detay ? ` — ${detay}` : ""}`);
  }
}

const db = new pg.Pool({
  connectionString: "postgresql://postgres:postgres@127.0.0.1:5432/tailor_ledger_dev",
  connectionTimeoutMillis: 5000,
});

/** Polar SDK imza algoritmasının taklidi: v1,<base64(HMAC-SHA256(secret, id.ts.body))> */
function signEvent(body, id, timestampSec) {
  const signed = `${id}.${timestampSec}.${body}`;
  const sig = crypto.createHmac("sha256", SECRET).update(signed).digest("base64");
  return `v1,${sig}`;
}

async function gonder(data, { imza = true, tip = "order.paid", id } = {}) {
  const body = JSON.stringify({
    type: tip,
    timestamp: new Date().toISOString(),
    api_version: "2026-10",
    data,
  });
  const ts = Math.floor(Date.now() / 1000);
  const webhookId = id || crypto.randomUUID();
  const headers = {
    "Content-Type": "application/json",
    "webhook-id": webhookId,
    "webhook-timestamp": String(ts),
  };
  if (imza) headers["webhook-signature"] = signEvent(body, webhookId, ts);
  const res = await fetch(`${BASE}/api/billing/polar-webhook`, { method: "POST", headers, body });
  let json = null;
  try { json = await res.json(); } catch { /* gövde yok */ }
  return { status: res.status, json };
}

async function planAl(email) {
  const r = await db.query(`select plan from users where email = $1`, [email]);
  return r.rows[0]?.plan ?? null;
}

async function main() {
  console.log(`Polar webhook testi: ${BASE}\n`);
  if (!SECRET) {
    console.error("POLAR_WEBHOOK_SECRET .env.local'da yok — test edilemez.");
    process.exit(2);
  }

  // Sunucu ayakta mı?
  try {
    await fetch(`${BASE}/`, { redirect: "manual" });
  } catch (e) {
    console.error(`Sunucuya ulaşılamadı: ${e.message}`);
    process.exit(2);
  }

  // Test kullanıcısı hazırla (plan=free)
  await db.query(
    `insert into users (ad, soyad, telefon, email, password_hash, email_verified, role, plan, status)
     values ('Webhook', 'Test', '+90 555 000 11 22', $1, 'x', true, 'user', 'free', 'active')
     on conflict (email) do update set plan = 'free', updated_at = now()`,
    [TEST_EMAIL]
  );
  const uidR = await db.query(`select id from users where email = $1`, [TEST_EMAIL]);
  const userId = uidR.rows[0].id;
  check("Test kullanıcısı hazır (plan=free)", (await planAl(TEST_EMAIL)) === "free");

  // 1) order.paid + external_customer_id → pro
  let r = await gonder({ customer_id: "polar-cust-test-1", external_customer_id: userId });
  check("order.paid (external_customer_id) → 200 handled", r.status === 200 && r.json?.handled === true, `status=${r.status} ${JSON.stringify(r.json)}`);
  check("1) external_customer_id çözümlemesi → plan='pro'", (await planAl(TEST_EMAIL)) === "pro");

  // planı free'e al, e-posta çözümlemesini test et
  await db.query(`update users set plan = 'free' where email = $1`, [TEST_EMAIL]);

  // 2) order.paid + yalnızca customer_email → pro (e-posta yolu)
  r = await gonder({ customer_id: "polar-cust-test-2", customer_email: TEST_EMAIL.toUpperCase() });
  check("order.paid (customer_email, büyük harf) → 200 handled", r.status === 200 && r.json?.handled === true, `status=${r.status}`);
  check("2) E-posta çözümlemesi (case-insensitive) → plan='pro'", (await planAl(TEST_EMAIL)) === "pro");

  await db.query(`update users set plan = 'pro' where email = $1`, [TEST_EMAIL]);

  // 3) subscription.revoked → free
  r = await gonder({ customer_id: "polar-cust-test-3", external_customer_id: userId }, { tip: "subscription.revoked" });
  check("subscription.revoked → 200 handled", r.status === 200 && r.json?.handled === true, `status=${r.status}`);
  check("3) Revoked → plan='free'", (await planAl(TEST_EMAIL)) === "free");

  // 4) subscription.canceled → YOK SAY (erişim dönem sonuna kadar sürer)
  await db.query(`update users set plan = 'pro' where email = $1`, [TEST_EMAIL]);
  r = await gonder({ customer_id: "polar-cust-test-4", external_customer_id: userId }, { tip: "subscription.canceled" });
  check("subscription.canceled → 200 handled:false (bilinçli yok sayılır)", r.status === 200 && r.json?.handled === false, `status=${r.status}`);
  check("4) Canceled sonrası plan='pro' KORUNDU", (await planAl(TEST_EMAIL)) === "pro");

  // 5) Bilinmeyen olay türü → 200, plan değişmez
  r = await gonder({ id: "x" }, { tip: "product.created" });
  check("Bilinmeyen olay (product.created) → 200 handled:false", r.status === 200 && r.json?.handled === false, `status=${r.status}`);

  // 6) BOZUK imza → 403, plan değişmez
  const bozukBody = JSON.stringify({ type: "order.paid", timestamp: new Date().toISOString(), api_version: "2026-10", data: { external_customer_id: userId } });
  const ts = Math.floor(Date.now() / 1000);
  const wid = crypto.randomUUID();
  const res6 = await fetch(`${BASE}/api/billing/polar-webhook`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "webhook-id": wid,
      "webhook-timestamp": String(ts),
      "webhook-signature": "v1,YmFuZG9rc2luYXR1cmE=", // uydurma imza
    },
    body: bozukBody,
  });
  check("5) Bozuk imza → 403 (fail-closed)", res6.status === 403, `status=${res6.status}`);
  check("5b) Bozuk imzalı olay planı DEĞİŞTİRMEDİ", (await planAl(TEST_EMAIL)) === "pro");

  // 7) İmzasız istek → 403
  const res7 = await fetch(`${BASE}/api/billing/polar-webhook`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "webhook-id": crypto.randomUUID(), "webhook-timestamp": String(ts) },
    body: bozukBody,
  });
  check("6) İmzasız istek → 403", res7.status === 403, `status=${res7.status}`);

  console.log(`\n${"=".repeat(50)}`);
  console.log(`SONUÇ: ${passed} başarılı, ${failed} başarısız`);
  if (failures.length) {
    console.log("\nBaşarısız testler:");
    for (const f of failures) console.log("  - " + f);
  }
  await db.end();
  process.exit(failed > 0 ? 1 : 0);
}

main().catch(async (e) => {
  console.error("Test betiği hata verdi:", e);
  await db.end().catch(() => undefined);
  process.exit(2);
});
