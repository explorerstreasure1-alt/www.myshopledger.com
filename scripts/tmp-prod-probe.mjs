// GEÇİCİ: Canlı ortam tam akış doğrulaması — test hesabı aç, dola, SİL.
const BASE = process.argv[2] || "https://www.myshopledger.com";
const ts = Date.now();
const email = `qcprobe${ts}@gmail.com`;
const sifre = "QcProbe!2026x";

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

console.log("BASE:", BASE);
const reg = await call("POST", "/api/auth/register", {
  body: { ad: "Qc", soyad: "Probe", telefon: "05550001122", email, password: sifre, passwordConfirm: sifre, gizliIconId: "kedi" },
});
console.log("register:", reg.res.status);

const login = await call("POST", "/api/auth/login", { body: { email, password: sifre } });
const cookie = cookieOf(login.sc);
console.log("login:", login.res.status, cookie ? "cookie var" : "COOKIE YOK");

const sec = await call("POST", "/api/sector", { body: { sector: "terzi" }, cookie });
console.log("sector:", sec.res.status, JSON.stringify(sec.json)?.slice(0, 80));

// /app — KRİTİK: "Veriler yüklenemedi" gitmemeli
const app = await call("GET", "/app", { cookie });
const hata = app.text.includes("Veriler yüklenemedi") || app.text.includes("Veritabanı gerekli");
console.log("/app:", app.res.status, hata ? "HATA SAYFASI! " + (app.text.match(/<h1[^>]*>([^<]+)<\/h1>/)?.[1] ?? "") : "200 ve panel render", "| len:", app.text.length);

// Veri API'leri
for (const p of ["/api/musteriler", "/api/kayitlar", "/api/ayarlar", "/api/sohbet", "/api/hafiza", "/api/sector"]) {
  const r = await call("GET", p, { cookie });
  console.log(`GET ${p}:`, r.res.status, r.res.status >= 400 ? (r.text.slice(0, 120)) : "OK");
}

// Yazma turu: müşteri + kayıt + ziyaret
const m = await call("POST", "/api/musteriler", { cookie, body: { ad: "Prod", soyad: "Probe", telefon: "05559998877" } });
console.log("POST musteriler:", m.res.status);
const k = await call("POST", "/api/kayitlar", { cookie, body: { tarih: "2026-12-28", aciklama: "Prod probe", kategori: "Service", gelir: 10, gider: 0, odemeTipi: "Nakit" } });
console.log("POST kayitlar:", k.res.status);
const z = m.json?.musteri?.id
  ? await call("POST", "/api/ziyaretler", { cookie, body: { musteriId: m.json.musteri.id, hizmet: "Test", tutar: 50, tarih: "2026-12-28" } })
  : { res: { status: 0 } };
console.log("POST ziyaretler:", z.res.status);

// Temizlik
const del = await call("POST", "/api/auth/delete-account", { body: { password: sifre }, cookie });
console.log("delete-account:", del.res.status);
