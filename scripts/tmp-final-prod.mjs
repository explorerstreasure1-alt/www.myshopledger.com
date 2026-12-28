// GEÇİCİ: Production NİHAİ doğrulama — tam kullanıcı akışı (tek kayıt hakkı ile).
const BASE = process.argv[2] || "https://www.myshopledger.com";
const ts = Date.now();
const email = `qcfinal${ts}@gmail.com`;
const sifre = "QcFinal!2026x";

let pass = 0, fail = 0;
const failures = [];
function ok(name, cond, detay = "") {
  if (cond) { pass++; console.log(`  PASS  ${name}`); }
  else { fail++; failures.push(`${name}${detay ? " — " + detay : ""}`); console.log(`  FAIL  ${name}${detay ? " — " + detay : ""}`); }
}

async function call(method, path, { body, cookie } = {}) {
  const h = {};
  if (body !== undefined) h["Content-Type"] = "application/json";
  if (cookie) h.Cookie = cookie;
  const res = await fetch(BASE + path, {
    method,
    headers: h,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    redirect: "manual",
  });
  const sc = res.headers.getSetCookie?.() ?? [];
  const text = await res.text().catch(() => "");
  let json = null;
  try { json = text ? JSON.parse(text) : null; } catch { /* html */ }
  return { res, json, text, sc };
}

function cookieOf(sc) {
  for (const c of sc) {
    const [pair] = c.split(";");
    if (pair.startsWith("tailor_session=")) return pair;
  }
  return null;
}

console.log("BASE:", BASE, "\n");

// 1) Kayıt + giriş + sektör
const reg = await call("POST", "/api/auth/register", {
  body: { ad: "Qc", soyad: "Final", telefon: "05550001122", email, password: sifre, passwordConfirm: sifre, gizliIconId: "kedi" },
});
ok("register 200", reg.res.status === 200, `status=${reg.res.status} ${reg.text.slice(0, 100)}`);
const login = await call("POST", "/api/auth/login", { body: { email, password: sifre } });
const cookie = cookieOf(login.sc);
ok("login 200 + cookie", login.res.status === 200 && Boolean(cookie), `status=${login.res.status}`);
const sec = await call("POST", "/api/sector", { body: { sector: "terzi" }, cookie });
ok("sector terzi", sec.res.status === 200, `status=${sec.res.status}`);

// 2) /app — KRİTİK düzeltme
const app = await call("GET", "/app", { cookie });
const hataSayfasi = app.text.includes("Veriler yüklenemedi") || app.text.includes("Veritabanı gerekli");
ok("/app 200 ve panel render (hata sayfası YOK)", app.res.status === 200 && !hataSayfasi, `status=${app.res.status} len=${app.text.length}`);

// 3) Veri API'leri
for (const p of ["/api/musteriler", "/api/kayitlar", "/api/ayarlar", "/api/sohbet", "/api/hafiza"]) {
  const r = await call("GET", p, { cookie });
  ok(`GET ${p} 200`, r.res.status === 200, `status=${r.res.status} ${r.res.status >= 400 ? r.text.slice(0, 120) : ""}`);
}

// 4) Yazma turu
const m = await call("POST", "/api/musteriler", { cookie, body: { ad: "Final", soyad: "Probe", telefon: "05559998877" } });
ok("POST musteri 201", m.res.status === 201, `status=${m.res.status}`);
const k = await call("POST", "/api/kayitlar", { cookie, body: { tarih: "2026-12-28", aciklama: "Final probe", kategori: "Service", gelir: 10, gider: 0, odemeTipi: "Nakit" } });
ok("POST kayit 200/201", k.res.status === 200 || k.res.status === 201, `status=${k.res.status}`);
if (m.json?.musteri?.id) {
  const z = await call("POST", "/api/ziyaretler", { cookie, body: { musteriId: m.json.musteri.id, hizmet: "Test", tutar: 50, tarih: "2026-12-28" } });
  ok("POST ziyaret 201", z.res.status === 201, `status=${z.res.status}`);
}

// 5) /app tekrar (demo seed + kendi verisiyle)
const app2 = await call("GET", "/app", { cookie });
ok("/app tekrar 200", app2.res.status === 200 && !app2.text.includes("Veriler yüklenemedi"), `status=${app2.res.status}`);

// 6) Temizlik
const del = await call("POST", "/api/auth/delete-account", { body: { password: sifre }, cookie });
ok("delete-account 200", del.res.status === 200, `status=${del.res.status}`);

console.log(`\n=== NİHAİ PROD DOĞRULAMA: ${pass} PASS / ${fail} FAIL ===`);
if (failures.length) { console.log("Başarısız:"); for (const f of failures) console.log("  - " + f); }
process.exit(fail > 0 ? 1 : 0);
