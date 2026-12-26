/**
 * SaaS UÇTAN UCA KABUL TESTLERİ
 * =============================
 * Talimat TEST 1-8 + sektör/izolasyon/Polar senaryolarını otomatik doğrular.
 *
 * Kullanım:  node scripts/test-saas-e2e.mjs
 * Ön koşul:  dev sunucusu çalışıyor (http://localhost:3001) + yerel Postgres açık.
 *
 * Betik her çalıştırmada önce KENDİ test kullanıcılarını (test-saas-* e-postaları)
 * veritabanından temizler → tekrar çalıştırılabilir (rate limit birikmez).
 */
import pg from "pg";

const BASE = process.env.TEST_BASE_URL || "http://localhost:3001";
const DB_URL = process.env.DATABASE_URL || "postgresql://postgres:postgres@127.0.0.1:5432/tailor_ledger_dev";

let pass = 0;
let fail = 0;
const failures = [];

function ok(name, cond, detay = "") {
  if (cond) {
    pass += 1;
    console.log(`  PASS  ${name}`);
  } else {
    fail += 1;
    failures.push(name + (detay ? ` — ${detay}` : ""));
    console.log(`  FAIL  ${name}${detay ? ` — ${detay}` : ""}`);
  }
}

/* ------------------------- HTTP yardımcıları ------------------------- */

function cookieJar() {
  const jar = new Map();
  return {
    header: () => [...jar.entries()].map(([k, v]) => `${k}=${v}`).join("; "),
    absorb(res) {
      const sc = res.headers.getSetCookie?.() ?? [];
      for (const c of sc) {
        const [pair] = c.split(";");
        const idx = pair.indexOf("=");
        const name = pair.slice(0, idx).trim();
        const value = pair.slice(idx + 1).trim();
        if (!value) jar.delete(name);
        else jar.set(name, value);
      }
    },
    get(name) {
      return jar.get(name);
    },
  };
}

async function req(method, path, { body, jar, redirect = "manual" } = {}) {
  const headers = {};
  if (body !== undefined) headers["Content-Type"] = "application/json";
  const h = jar?.header();
  if (h) headers.Cookie = h;
  const res = await fetch(`${BASE}${path}`, {
    method,
    headers,
    body: body !== undefined ? JSON.stringify(body) : undefined,
    redirect,
  });
  jar?.absorb(res);
  let json = null;
  const ct = res.headers.get("content-type") || "";
  if (ct.includes("application/json")) json = await res.json().catch(() => null);
  return { status: res.status, json, res, url: res.url, text: ct.includes("json") ? null : await res.text().catch(() => "") };
}

/* ------------------------- DB temizliği ------------------------- */

async function temizle() {
  const c = new pg.Client({ connectionString: DB_URL });
  await c.connect();
  try {
    // Tablolar henüz yoksa (ilk çalıştırma) temizlenecek bir şey de yoktur
    const v = await c.query(
      `select table_name from information_schema.tables where table_schema='public'`
    );
    const mevcut = new Set(v.rows.map((x) => x.table_name));
    if (!mevcut.has("users")) return;

    const r = await c.query(`select id from users where email like 'testsaasatest%'`);
    const ids = r.rows.map((x) => x.id);
    if (ids.length) {
      for (const t of ["kayitlar", "musteriler", "ziyaretler", "sohbet_mesajlari", "teknik_servis_isleri", "ayakkabi_isleri"]) {
        if (mevcut.has(t)) await c.query(`delete from ${t} where user_id = any($1::uuid[])`, [ids]);
      }
      if (mevcut.has("kullanici_ayarlar")) await c.query(`delete from kullanici_ayarlar where user_id = any($1::uuid[])`, [ids]);
    }
    if (mevcut.has("login_attempts")) await c.query(`delete from login_attempts where email like 'testsaasatest%' or email like 'ip:%'`);
    if (mevcut.has("account_lockouts")) await c.query(`delete from account_lockouts where user_id = any($1::uuid[])`, [ids]);
    await c.query(`delete from users where email like 'testsaasatest%'`); // oturum/PIN/token cascade silinir
  } finally {
    await c.end();
  }
}

/* ------------------------- TESTLER ------------------------- */

const ts = Date.now();
// NOT: Polar customer_email alanını gerçek domain olarak doğrular (example.com reddedilir) —
// checkout testinin de gerçek entegrasyonu kapsaması için gerçekçi domain kullanılır.
const A = { email: `testsaasatest${ts}a@gmail.com`, sifre: "TestSifre123!", ad: "Test", soyad: "KullaniciA" };
const B = { email: `testsaasatest${ts}b@gmail.com`, sifre: "TestSifre456!", ad: "Test", soyad: "KullaniciB" };
const SIMGE = "kedi";

async function kayitOl(u) {
  return req("POST", "/api/auth/register", {
    body: { ad: u.ad, soyad: u.soyad, telefon: "05551112233", email: u.email, password: u.sifre, passwordConfirm: u.sifre, gizliIconId: SIMGE },
  });
}

async function girisYap(u, jar) {
  return req("POST", "/api/auth/login", { body: { email: u.email, password: u.sifre }, jar });
}

async function main() {
  console.log(`\n=== SaaS E2E — ${BASE} ===\n`);
  await temizle();

  // ---- TEST 1 & 7: oturumsuz /app erişimi engellenir ----
  {
    const r = await req("GET", "/app", { redirect: "follow" });
    ok("TEST 1/7: Oturumsuz /app → /giris yönlendirmesi", r.status === 200 && r.url.includes("/giris"), `status=${r.status} url=${r.url}`);
  }
  {
    const r = await req("GET", "/hesabim", { redirect: "follow" });
    ok("TEST 7b: Oturumsuz /hesabim → /giris yönlendirmesi", r.status === 200 && r.url.includes("/giris"), `url=${r.url}`);
  }
  {
    const r = await req("GET", "/api/musteriler");
    ok("TEST 7c: Oturumsuz veri API'si → 401", r.status === 401, `status=${r.status}`);
  }

  // ---- TEST 2: yeni kullanıcı kaydı ----
  const jarA = cookieJar();
  const regA = await kayitOl(A);
  ok("TEST 2: Kullanıcı A kaydı (PIN döner)", regA.status === 200 && typeof regA.json?.recoveryPin === "string" && regA.json.recoveryPin.length === 6, `status=${regA.status}`);

  const regB = await kayitOl(B);
  ok("TEST 2b: Kullanıcı B kaydı", regB.status === 200 && typeof regB.json?.recoveryPin === "string", `status=${regB.status}`);

  // ---- TEST 3: giriş + oturum çerezi ----
  const loginA = await girisYap(A, jarA);
  ok("TEST 3: Kullanıcı A girişi (oturum çerezi)", loginA.status === 200 && loginA.json?.ok === true && Boolean(jarA.get("tailor_session")), `status=${loginA.status}`);

  const jarB = cookieJar();
  const loginB = await girisYap(B, jarB);
  ok("TEST 3b: Kullanıcı B girişi", loginB.status === 200 && loginB.json?.ok === true && Boolean(jarB.get("tailor_session")), `status=${loginB.status}`);

  // ---- TEST 4: e-posta hesap alanında görünür (/api/auth/me) ----
  const meA = await req("GET", "/api/auth/me", { jar: jarA });
  ok("TEST 4: Oturum e-postası döner (GlobalBar rozeti)", meA.status === 200 && meA.json?.authenticated === true && meA.json?.user?.email === A.email, `status=${meA.status}`);

  // ---- TEST 6: sayfa yenilenmede oturum korunur (aynı çerezele tekrar istek) ----
  const meA2 = await req("GET", "/api/auth/me", { jar: jarA });
  ok("TEST 6: Oturum kalıcı (yenileme)", meA2.status === 200 && meA2.json?.authenticated === true, `status=${meA2.status}`);

  // ---- Sektör kapısı: yeni kullanıcı /app → /secim ----
  {
    const r = await req("GET", "/app", { jar: jarA, redirect: "follow" });
    ok("Sektör: sectorsuz /app → /secim yönlendirmesi", r.status === 200 && r.url.includes("/secim"), `url=${r.url}`);
  }
  {
    const r = await req("GET", "/api/sector", { jar: jarA });
    ok("Sektör: başlangıçta null", r.status === 200 && r.json?.sector === null, JSON.stringify(r.json));
  }

  // ---- Sektör seçimi + kalıcılık ----
  const secTR = await req("POST", "/api/sector", { jar: jarA, body: { sector: "terzi" } });
  ok("Sektör: A 'terzi' seçti", secTR.status === 200 && secTR.json?.ok === true, JSON.stringify(secTR.json));

  const secBad = await req("POST", "/api/sector", { jar: jarA, body: { sector: "ucak_uresimi" } });
  ok("Sektör: geçersiz değer → 400", secBad.status === 400, `status=${secBad.status}`);

  {
    const r = await req("GET", "/app", { jar: jarA, redirect: "follow" });
    ok("Sektör: seçim sonrası /app açılır (200)", r.status === 200 && !r.url.includes("/secim") && !r.url.includes("/giris"), `url=${r.url}`);
  }

  const secB = await req("POST", "/api/sector", { jar: jarB, body: { sector: "teknik_servis" } });
  ok("Sektör: B 'teknik_servis' seçti", secB.status === 200 && secB.json?.ok === true, JSON.stringify(secB.json));

  // ---- TEST 8: kiracı izolasyonu (müşteri + defter) ----
  let musteriAId = null;
  {
    const r = await req("POST", "/api/musteriler", {
      jar: jarA,
      body: { ad: "İzolasyonTest", soyad: "MusteriA", telefon: "05559998877", hizmet: "", tutar: 0 },
    });
    musteriAId = r.json?.musteri?.id ?? null;
    ok("İzolasyon: A müşteri oluşturdu", r.status === 201 && Boolean(musteriAId), `status=${r.status}`);
  }
  {
    const r = await req("GET", "/api/musteriler", { jar: jarB });
    const listede = (r.json?.musteriler ?? []).some((m) => m.id === musteriAId);
    ok("TEST 8: A'nın müşterisi B'nin listesinde YOK", r.status === 200 && !listede, `status=${r.status}`);
  }
  {
    const r = await req("GET", `/api/musteriler/${musteriAId}`, { jar: jarB });
    ok("TEST 8b: B, A'nın müşteri kartına erişemez (404)", r.status === 404, `status=${r.status}`);
  }
  {
    const r = await req("POST", "/api/kayitlar", { jar: jarA, body: { tarih: "2026-01-15", aciklama: "İzolasyon testi geliri", kategori: "Service", gelir: 123.45, gider: 0, odemeTipi: "Nakit" } });
    // Not: /api/kayitlar POST mevcut davranışıyla 200 döner (201 değil)
    ok("İzolasyon: A defter kaydı ekledi", (r.status === 200 || r.status === 201) && r.json?.kayit?.aciklama === "İzolasyon testi geliri", `status=${r.status}`);
  }
  {
    const r = await req("GET", "/api/kayitlar", { jar: jarB });
    const sizdi = (r.json?.kayitlar ?? []).some((k) => k.aciklama === "İzolasyon testi geliri");
    ok("TEST 8c: A'nın defter kaydı B'ye SIZMIYOR", r.status === 200 && !sizdi, `status=${r.status}`);
  }

  // ---- Sektör-özel modül izolasyonu (teknik servis) ----
  let tsIsId = null;
  {
    // B kendi müşterisini oluşturur
    const m = await req("POST", "/api/musteriler", { jar: jarB, body: { ad: "ServisTest", soyad: "MusteriB", telefon: "05551234567" } });
    const musteriBId = m.json?.musteri?.id;
    ok("Modül: B müşteri oluşturdu", r201(m), `status=${m.status}`);
    const j = await req("POST", "/api/teknik-servis", {
      jar: jarB,
      body: { musteriId: musteriBId, cihazMarka: "Samsung", cihazModel: "S23", seriNo: "356938035643809", arizaBildirim: "Ekran kırık", iscilikUcreti: 500, parcalar: [{ ad: "AMOLED panel", maliyet: 4200 }], kapora: 1000 },
    });
    tsIsId = j.json?.is?.id ?? null;
    ok("Modül: B teknik servis kaydı oluşturdu", j.status === 201 && Boolean(tsIsId) && j.json?.is?.toplamUcret === 4700 && j.json?.is?.kalan === 3700, `status=${j.status} toplam=${j.json?.is?.toplamUcret}`);
  }
  {
    const r = await req("GET", "/api/teknik-servis", { jar: jarA });
    const sizdi = (r.json?.isler ?? []).some((x) => x.id === tsIsId);
    ok("TEST 8d: B'nin servis kaydı A'ya SIZMIYOR", r.status === 200 && !sizdi, `status=${r.status}`);
  }
  {
    const r = await req("GET", `/api/teknik-servis/${tsIsId}`, { jar: jarA });
    ok("TEST 8e: A, B'nin servis kaydını okuyamaz (404)", r.status === 404, `status=${r.status}`);
  }
  {
    // Durum ilerletme (B kendi kaydı)
    const r = await req("PATCH", `/api/teknik-servis/${tsIsId}`, { jar: jarB, body: { durum: "incelemede", arizaTespit: "Panel değişimi gerekli" } });
    ok("Modül: B durum ilerletti (incelemede)", r.status === 200 && r.json?.is?.durum === "incelemede", `status=${r.status}`);
  }
  {
    // A'nın kendi sektörü dışında: A (terzi) teknik servis paneline giremez
    const r = await req("GET", "/app/teknik-servis", { jar: jarA, redirect: "follow" });
    ok("Sektör: A (terzi) teknik servis sayfasına giremez", r.status === 200 && !r.url.includes("/teknik-servis"), `url=${r.url}`);
    const rB = await req("GET", "/app/teknik-servis", { jar: jarB, redirect: "follow" });
    ok("Sektör: B (teknik_servis) panele erişir", rB.status === 200 && rB.url.includes("/teknik-servis"), `url=${rB.url}`);
  }

  // ---- Ayakkabı modülü (B değil, ayrı kullanıcı gerekli — A sektörü terzi; A'yı ayakkabıya çevirelim) ----
  {
    await req("POST", "/api/sector", { jar: jarA, body: { sector: "ayakkabi" } });
    const m = await req("POST", "/api/musteriler", { jar: jarA, body: { ad: "AyakkabıTest", soyad: "MusteriA2", telefon: "05557776655" } });
    const j = await req("POST", "/api/ayakkabi", {
      jar: jarA,
      body: { musteriId: m.json?.musteri?.id, ayakkabiTur: "Erkek ayakkabı", marka: "Clarks", islem: "taban_degisimi", iscilikUcreti: 300, malzemeUcreti: 450, odenen: 200 },
    });
    ok("Modül: A ayakkabı kaydı oluşturdu", j.status === 201 && j.json?.is?.toplamUcret === 750 && j.json?.is?.kalan === 550, `status=${j.status}`);
    const l = await req("GET", "/api/ayakkabi", { jar: jarA });
    ok("Modül: A ayakkabı listesi", l.status === 200 && (l.json?.isler ?? []).length >= 1, `status=${l.status}`);
    const lB = await req("GET", "/api/ayakkabi", { jar: jarB });
    const sizdi = (lB.json?.isler ?? []).some((x) => x.id === j.json?.is?.id);
    ok("TEST 8f: A'nın ayakkabı kaydı B'ye SIZMIYOR", lB.status === 200 && !sizdi, `status=${lB.status}`);
    // Sektör değişimi verileri SİLMEZ: A'yı tekrar terziye alınca ayakkabı kaydı korunmalı (geri dönünce görünür)
    await req("POST", "/api/sector", { jar: jarA, body: { sector: "terzi" } });
    const l2 = await req("GET", "/api/ayakkabi", { jar: jarA });
    ok("Sektör değişimi: eski veriler korundu (ayakkabı kaydı duruyor)", l2.status === 200 && (l2.json?.isler ?? []).some((x) => x.id === j.json?.is?.id), `status=${l2.status}`);
  }

  // ---- Ziyaret (terzi/kuru iş akışı) sektör filtreli ----
  {
    const m = await req("POST", "/api/musteriler", { jar: jarA, body: { ad: "ZiyaretTest", soyad: "MusteriA3", telefon: "05553332211" } });
    const musteriId = m.json?.musteri?.id;
    const z = await req("POST", "/api/ziyaretler", { jar: jarA, body: { musteriId, hizmet: "Pantolon kısaltma", tutar: 150, tarih: "2026-01-20" } });
    ok("Ziyaret: A (terzi) ziyaret ekledi", z.status === 201 && Boolean(z.json?.ziyaret?.id), `status=${z.status}`);
    const aktif = await req("GET", "/api/ziyaretler", { jar: jarA });
    ok("Ziyaret: A'nın aktif listesinde görünüyor", (aktif.json?.aktif ?? []).some((x) => x.id === z.json?.ziyaret?.id), `status=${aktif.status}`);
    // A'yı kuru temizlemeye al → terzi işi görünmez (sektör ayrımı)
    await req("POST", "/api/sector", { jar: jarA, body: { sector: "kuru_temizleme" } });
    const aktif2 = await req("GET", "/api/ziyaretler", { jar: jarA });
    ok("Ziyaret: başka sektörün işi ekrana gelmez", !(aktif2.json?.aktif ?? []).some((x) => x.id === z.json?.ziyaret?.id), `status=${aktif2.status}`);
    // Tekrar terziye dön → kayıt geri gelir (veri SİLİNMEDİ)
    await req("POST", "/api/sector", { jar: jarA, body: { sector: "terzi" } });
    const aktif3 = await req("GET", "/api/ziyaretler", { jar: jarA });
    ok("Ziyaret: eski sektöre dönünce kayıt geri geldi (veri korundu)", (aktif3.json?.aktif ?? []).some((x) => x.id === z.json?.ziyaret?.id), `status=${aktif3.status}`);
  }

  // ---- Polar ödeme yönlendirmesi (dil-farkındalıklı) ----
  {
    const tr = await req("POST", "/api/billing/checkout", { jar: jarA, body: { locale: "tr" } });
    ok("Polar: locale=tr → plan 'tr'", tr.status === 200 && tr.json?.ok === true && tr.json?.plan === "tr" && Boolean(tr.json?.url), JSON.stringify({ status: tr.status, plan: tr.json?.plan, provider: tr.json?.provider }));
    const en = await req("POST", "/api/billing/checkout", { jar: jarB, body: { locale: "en" } });
    ok("Polar: locale=en → plan 'monthly' (global)", en.status === 200 && en.json?.ok === true && en.json?.plan === "monthly" && Boolean(en.json?.url), JSON.stringify({ status: en.status, plan: en.json?.plan, provider: en.json?.provider }));
    ok("Polar: checkout URL'si polar.sh", String(tr.json?.url || "").includes("polar.sh"), tr.json?.url);
  }

  // ---- Lemon Squeezy webhook devre dışı ----
  {
    const r = await req("POST", "/api/billing/webhook", { body: { test: 1 } });
    ok("LS: webhook devre dışı (410)", r.status === 410, `status=${r.status}`);
  }

  // ---- TEST 5: çıkış ----
  {
    // redirect:"manual" — Set-Cookie silme başlığı 307 yanıtında gelir (follow edilirse kaybolur)
    const r = await req("GET", "/cikis", { jar: jarB, redirect: "manual" });
    ok("TEST 5: Çıkış → /giris + çerez temiz", r.status >= 300 && r.status < 400 && !jarB.get("tailor_session"), `status=${r.status} cookie=${jarB.get("tailor_session")}`);
    const after = await req("GET", "/api/auth/me", { jar: jarB });
    ok("TEST 5b: Çıkış sonrası oturum geçersiz (401)", after.status === 401, `status=${after.status}`);
    const app = await req("GET", "/app", { jar: jarB, redirect: "follow" });
    ok("TEST 5c: Çıkış sonrası /app kilitli", app.url.includes("/giris"), `url=${app.url}`);
  }

  // ---- Sektör kalıcılığı: B tekrar giriş yapınca sektörü hatırlanmalı ----
  {
    const jarB2 = cookieJar();
    await girisYap(B, jarB2);
    const r = await req("GET", "/api/sector", { jar: jarB2 });
    ok("Sektör: B yeniden girişte sektörünü hatırlıyor (teknik_servis)", r.status === 200 && r.json?.sector === "teknik_servis", JSON.stringify(r.json));
    const app = await req("GET", "/app", { jar: jarB2, redirect: "follow" });
    ok("Sektör: B için /app doğrudan açılır (/secim'e düşmez)", app.status === 200 && !app.url.includes("/secim"), `url=${app.url}`);
  }

  // ---- Panel: /app HTML'i çizilir ----
  {
    const r = await req("GET", "/app", { jar: jarA, redirect: "follow" });
    ok("Panel: /app 200 döner (HTML çizildi)", r.status === 200 && (r.text || "").length > 500, `status=${r.status}`);
  }

  console.log(`\n=== SONUÇ: ${pass} PASS / ${fail} FAIL ===`);
  if (failures.length) {
    console.log("Başarısız testler:");
    for (const f of failures) console.log("  - " + f);
  }
  await temizle().catch(() => undefined);
  process.exit(fail > 0 ? 1 : 0);
}

function r201(r) {
  return r.status === 201;
}

main().catch(async (e) => {
  console.error("Test betiği hata verdi:", e);
  process.exit(2);
});
