// GEÇİCİ QC duman testi: tüm sayfalar + tüm API rotaları + şifre değiştirme + dışa aktarımlar
const BASE = "http://localhost:3001";
const email = `smokeqc${Date.now()}@gmail.com`;
const sifre = "SmokeQc123!";
const yeniSifre = "SmokeQc456!";

let pass = 0, fail = 0;
const failures = [];
function ok(name, cond, detay = "") {
  if (cond) { pass++; console.log(`  PASS  ${name}`); }
  else { fail++; failures.push(`${name}${detay ? " — " + detay : ""}`); console.log(`  FAIL  ${name}${detay ? " — " + detay : ""}`); }
}

async function call(method, path, { body, cookie, raw = false } = {}) {
  const headers = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  if (cookie) headers.Cookie = cookie;
  const res = await fetch(BASE + path, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    redirect: "manual",
  });
  const setCookie = res.headers.getSetCookie?.() ?? [];
  if (raw) return { res, setCookie, buf: Buffer.from(await res.arrayBuffer()) };
  return { res, setCookie, json: await res.json().catch(() => null) };
}

// ---- Kayıt + giriş + sektör ----
await call("POST", "/api/auth/register", {
  body: { ad: "Smoke", soyad: "QC", telefon: "05550001122", email, password: sifre, passwordConfirm: sifre, gizliIconId: "kedi" },
});
const login = await call("POST", "/api/auth/login", { body: { email, password: sifre } });
const cookie = (login.setCookie[0] || "").split(";")[0];
ok("kayıt+giriş", login.res.status === 200 && Boolean(cookie));
await call("POST", "/api/sector", { body: { sector: "terzi" }, cookie });

// ---- SAYFALAR (oturumlu) ----
for (const p of ["/app", "/app/musteriler", "/app/etiket", "/hesabim"]) {
  const r = await call("GET", p, { cookie });
  ok(`sayfa ${p}`, r.res.status === 200, `status=${r.res.status}`);
}
// Sector: /secim artık /app'e yönlendirmeli (sektör seçilmiş)
const secim = await call("GET", "/secim", { cookie });
ok("sayfa /secim (seçili user → /app redirect)", secim.res.status === 307 && (secim.res.headers.get("location") || "").includes("/app"), `status=${secim.res.status}`);
// Yanlış sektör sayfası
const tsPage = await call("GET", "/app/teknik-servis", { cookie });
ok("sayfa /app/teknik-servis (terzi → /app redirect)", tsPage.res.status === 307 && (tsPage.res.headers.get("location") || "").includes("/app"), `status=${tsPage.res.status}`);

// ---- SAYFALAR (anonim) ----
for (const p of ["/", "/giris", "/kayit", "/guven", "/sifre-unuttum", "/kurtarma"]) {
  const r = await call("GET", p);
  ok(`anonim sayfa ${p}`, r.res.status === 200, `status=${r.res.status}`);
}

// ---- API: ayarlar / sohbet / rapor / defter ----
const ay = await call("GET", "/api/ayarlar", { cookie });
ok("GET /api/ayarlar", ay.res.status === 200 && ay.json?.ayarlar?.isletmeAdi, `status=${ay.res.status}`);
const ayPut = await call("PUT", "/api/ayarlar", { cookie, body: { isletmeAdi: "QC Dükkânı", whatsappIsletme: "05550001122" } });
ok("PUT /api/ayarlar", ayPut.res.status === 200 && ayPut.json?.ayarlar?.isletmeAdi === "QC Dükkânı", `status=${ayPut.res.status}`);
const sob = await call("GET", "/api/sohbet", { cookie });
ok("GET /api/sohbet", sob.res.status === 200 && Array.isArray(sob.json?.kayitlar), `status=${sob.res.status}`);
const rap = await call("GET", "/api/rapor?baslangic=2026-12-01&bitis=2026-12-31&locale=tr", { cookie });
ok("GET /api/rapor", rap.res.status === 200 && rap.json?.rapor, `status=${rap.res.status}`);
const kay = await call("POST", "/api/kayitlar", { cookie, body: { tarih: "2026-12-25", aciklama: "QC geliri", kategori: "Service", gelir: 99.9, gider: 0, odemeTipi: "Nakit" } });
ok("POST /api/kayitlar", (kay.res.status === 200 || kay.res.status === 201) && kay.json?.kayit, `status=${kay.res.status}`);

// ---- API: telefon / hafiza ----
const tel = await call("GET", "/api/telefon", { cookie });
ok("GET /api/telefon", tel.res.status === 200, `status=${tel.res.status}`);
const haf = await call("GET", "/api/hafiza", { cookie });
ok("GET /api/hafiza (bulut stats)", haf.res.status === 200 && haf.json?.mod === "bulut" && typeof haf.json?.kayitSayisi === "number" && typeof haf.json?.mesajSayisi === "number", JSON.stringify(haf.json).slice(0, 120));
const hafIndir = await call("GET", "/api/hafiza?indir=1", { cookie, raw: true });
ok("GET /api/hafiza?indir=1 (JSON yedek)", hafIndir.res.status === 200 && hafIndir.buf.length > 50 && (hafIndir.res.headers.get("content-type") || "").includes("json"), `status=${hafIndir.res.status} len=${hafIndir.buf.length}`);

// ---- API: dışa aktarımlar ----
const xls = await call("GET", "/api/export?tip=defter&baslangic=2026-12-01&bitis=2026-12-31&locale=tr&currency=USD", { cookie, raw: true });
ok("GET /api/export (xlsx)", xls.res.status === 200 && xls.buf.length > 500 && (xls.res.headers.get("content-type") || "").includes("spreadsheet"), `status=${xls.res.status} ct=${xls.res.headers.get("content-type")}`);
const doc = await call("GET", "/api/word?tip=defter&baslangic=2026-12-01&bitis=2026-12-31&locale=tr&currency=USD", { cookie, raw: true });
ok("GET /api/word (docx)", doc.res.status === 200 && doc.buf.length > 500, `status=${doc.res.status} ct=${doc.res.headers.get("content-type")}`);
const pdf = await call("GET", "/api/pdf?tip=z&baslangic=2026-12-01&bitis=2026-12-31&locale=tr&currency=USD", { cookie, raw: true });
ok("GET /api/pdf", pdf.res.status === 200 && pdf.buf.length > 500 && (pdf.res.headers.get("content-type") || "").includes("pdf"), `status=${pdf.res.status} ct=${pdf.res.headers.get("content-type")}`);

// ---- API: kira-bol / toplu-sil ----
// kira-bol bölünecek bir kira GİDERİ bekler (yoksa 404 = doğru davranış). Önce kira kaydı ekle.
await call("POST", "/api/kayitlar", { cookie, body: { tarih: "2026-12-01", aciklama: "Aralık kirası", kategori: "Rent", gelir: 0, gider: 600, odemeTipi: "Havale" } });
const kb = await call("POST", "/api/kira-bol", { cookie, body: { ay: 6 } });
ok("POST /api/kira-bol (6 aya böl)", kb.res.status === 200 && kb.json?.ok === true && Math.abs((kb.json?.parca ?? 0) - 100) < 0.01, `status=${kb.res.status} parca=${kb.json?.parca}`);
// Not: bölünecek kira gideri olmayan kullanıcıya rota 404 "splittable-rent-not-found" döner (doğru davranış).
const ts1 = await call("POST", "/api/toplu-sil", { cookie, body: { baslangic: "2026-12-01", bitis: "2026-12-31" } });
ok("POST /api/toplu-sil (preview)", ts1.res.status === 200 && ts1.json?.preview === true, `status=${ts1.res.status}`);

// ---- API: admin (yetkisiz → 403) ----
const adm = await call("GET", "/api/admin/users", { cookie });
ok("GET /api/admin/users (normal user → 403)", adm.res.status === 403, `status=${adm.res.status}`);

// ---- API: şifre değiştirme ----
const pwWrong = await call("POST", "/api/auth/change-password", { cookie, body: { currentPassword: "YanlisSifre123!", newPassword: yeniSifre } });
ok("change-password (yanlış mevcut şifre → 401)", pwWrong.res.status === 401 && pwWrong.json?.error === "invalid_credentials", `status=${pwWrong.res.status}`);
const pwSame = await call("POST", "/api/auth/change-password", { cookie, body: { currentPassword: sifre, newPassword: sifre } });
ok("change-password (aynı şifre → 400)", pwSame.res.status === 400 && pwSame.json?.error === "same_password", `status=${pwSame.res.status}`);
const pwShort = await call("POST", "/api/auth/change-password", { cookie, body: { currentPassword: sifre, newPassword: "kisa" } });
ok("change-password (kısa şifre → 400)", pwShort.res.status === 400 && pwShort.json?.error === "password_too_short", `status=${pwShort.res.status}`);
const pwOk = await call("POST", "/api/auth/change-password", { cookie, body: { currentPassword: sifre, newPassword: yeniSifre } });
ok("change-password (başarılı)", pwOk.res.status === 200 && pwOk.json?.ok === true, `status=${pwOk.res.status} ${JSON.stringify(pwOk.json)}`);
// Eski şifre artık geçersiz, yenisi çalışıyor (oturum KORUNUYOR)
const oldLogin = await call("POST", "/api/auth/login", { body: { email, password: sifre } });
ok("eski şifre ile giriş reddedilir", oldLogin.res.status === 401, `status=${oldLogin.res.status}`);
const newLogin = await call("POST", "/api/auth/login", { body: { email, password: yeniSifre } });
ok("yeni şifre ile giriş yapılır", newLogin.res.status === 200, `status=${newLogin.res.status}`);
const meAfter = await call("GET", "/api/auth/me", { cookie });
ok("şifre değişimi sonrası mevcut oturum korunur", meAfter.res.status === 200 && meAfter.json?.authenticated === true, `status=${meAfter.res.status}`);
const cookieYeni = (newLogin.setCookie[0] || "").split(";")[0];

// ---- API: sifirla (EN SONA — veriyi siler) ----
const sif = await call("POST", "/api/sifirla", { cookie: cookieYeni });
ok("POST /api/sifirla", sif.res.status === 200 && Array.isArray(sif.json?.kayitlar), `status=${sif.res.status}`);

// ---- Temizlik ----
import pg from "pg";
const c = new pg.Client({ connectionString: "postgresql://postgres:postgres@127.0.0.1:5432/tailor_ledger_dev" });
await c.connect();
const ids = (await c.query(`select id from users where email = $1`, [email])).rows.map((x) => x.id);
if (ids.length) {
  for (const t of ["kayitlar", "musteriler", "ziyaretler", "sohbet_mesajlari", "teknik_servis_isleri", "ayakkabi_isleri"]) {
    await c.query(`delete from ${t} where user_id = any($1::uuid[])`, [ids]);
  }
  await c.query(`delete from kullanici_ayarlar where user_id = any($1::uuid[])`, [ids]);
}
await c.query(`delete from login_attempts where email like 'smokeqc%' or email like 'ip:%' or email like 'pwd:%'`);
await c.query(`delete from security_audit_logs where user_id = any($1::uuid[])`, [ids]);
await c.query(`delete from users where email = $1`, [email]);
await c.end();
console.log("temizlendi");

console.log(`\n=== QC SMOKE: ${pass} PASS / ${fail} FAIL ===`);
if (failures.length) { console.log("Başarısız:"); for (const f of failures) console.log("  - " + f); }
process.exit(fail > 0 ? 1 : 0);
