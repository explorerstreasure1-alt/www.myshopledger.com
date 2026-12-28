// GEÇİCİ: Production teşhis probe — test hesabıyla /api/diag-workspace çıktısını al, hesabı sil.
const BASE = process.argv[2] || "https://www.myshopledger.com";
const ts = Date.now();
const email = `qcdiag${ts}@gmail.com`;
const sifre = "QcDiag!2026x";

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

// Deploy bekleyip bekleme: diag-workspace rotası yoksa 404 döner
let cookie = null;
for (let i = 0; i < 40; i++) {
  const reg = await call("POST", "/api/auth/register", {
    body: { ad: "Qc", soyad: "Diag", telefon: "05550001122", email, password: sifre, passwordConfirm: sifre, gizliIconId: "kedi" },
  });
  if (reg.res.status === 429) {
    // rate limit: bekle ve dene
    await new Promise((r) => setTimeout(r, 15000));
    continue;
  }
  const login = await call("POST", "/api/auth/login", { body: { email, password: sifre } });
  cookie = cookieOf(login.sc);
  console.log("register:", reg.res.status, "| login:", login.res.status);
  const diag = await call("GET", "/api/diag-workspace", { cookie });
  if (diag.res.status === 404) {
    console.log(`deploy bekleniyor... (${i})`);
    await new Promise((r) => setTimeout(r, 15000));
    continue;
  }
  console.log("\n=== /api/diag-workspace ===");
  if (diag.json?.adimlar) {
    for (const a of diag.json.adimlar) {
      console.log(`${a.ok ? "OK " : "HATA"} ${a.adim}`);
      if (a.detay) console.log("      detay:", String(a.detay));
      if (a.hata) console.log("      hata :", a.hata);
    }
  } else {
    console.log(diag.text.slice(0, 400));
  }
  break;
}

// Temizlik
if (cookie) {
  const del = await call("POST", "/api/auth/delete-account", { body: { password: sifre }, cookie });
  console.log("\ndelete-account:", del.res.status);
}
