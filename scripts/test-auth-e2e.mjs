/**
 * Kimlik doğrulama sistemi — uçtan uca test betiği (YENİ akış)
 * =============================================================
 * Kapsanan talimat testleri:
 *   T1  E-posta doğrulaması OLMADAN yeni hesap oluşturulabiliyor mu? (kayıt → hemen giriş)
 *   T2  Her yeni hesaba 6 haneli PIN atanıyor mu?
 *   T3  İki farklı hesap aynı PIN'i alabiliyor mu? (ALAMAMALI — DB UNIQUE garantili)
 *   T5  Gizli simge (icon_id) doğru kaydediliyor mu?
 *   T6  Yanlış simgeyle hesap kurtarma engelleniyor mu?
 *   T7  Yanlış PIN ile hesap kurtarma engelleniyor mu? (+ deneme kilidi)
 *   T8  Doğru bilgilerle şifre değiştirilebiliyor mu?
 *   T9  Yeni şifreyle giriş yapılabiliyor mu? (eski şifre geçersiz)
 *   T10 Eski kullanıcıların hesapları ve abonelikleri korunuyor mu?
 *   (T4 — 100 eşzamanlı kayıt — ayrı betik: scripts/test-pin-eszamanlilik.mjs)
 *
 * Ek regresyonlar: hesap varlığı sızmama, kayıt rate limit, yanlış şifre kilidi,
 * yönetici unlock/kurtarma kodu, PIN rotasyonu, oturum yönetimi, denetim kayıtlarında
 * PIN sızmadığı, sayfa korumaları, logout.
 *
 * KULLANIM:
 *   1) Temiz test DB + legacy tohum:
 *        node scripts/reset-auth-testdb.mjs
 *        (sunucuyu bir kez başlatıp http://localhost:3002/api/auth/me adresine istek at → tablolar)
 *        node scripts/seed-legacy-test-user.mjs
 *   2) Test sunucusu (port 3002, AUTH_RATE_REGISTER=3):
 *        cmd /c scripts/dev-auth-server.cmd
 *   3) node scripts/test-auth-e2e.mjs [BASE_URL]
 *
 * Rate limit bütçesi (AUTH_RATE_REGISTER=3, forgot=5/e-posta, forgotIp=15/IP):
 *   kayıt: 3 izinli + 429 testi | USER forgot: 6 deneme + 1×429 | LEGACY: 2 | ADMIN: 2 (toplam 11 < 15)
 */
import pg from "pg";

const BASE = (process.argv[2] || "http://localhost:3002").replace(/\/$/, "");
const ADMIN_EMAIL = "tanergulbass5@gmail.com"; // .env.local ADMIN_EMAIL ile aynı olmalı
const ADMIN_PASS = "AdminSifre!2026";
const ADMIN_PASS_YENI = "AdminSifreYeni!2026";
const ADMIN_ICON = "anahtar";
const USER_EMAIL = "testkullanici@example.com";
const USER_PASS = "KullaniciSifre!2026";
const USER_PASS_YENI = "YeniSifreKod!2026";
const USER_PASS_SON = "YeniSifreKod2!2026";
const USER_ICON = "balik";
const LEGACY_EMAIL = "eski.kullanici@example.com"; // seed-legacy-test-user.mjs
const LEGACY_PASS_ESKI = "EskiSifre!2026";
const LEGACY_PASS_YENI = "LegacyYeniSifre!2026";
const LEGACY_PIN = "654321";
const LEGACY_ICON = "saat"; // göç: 'Saat' → 'saat'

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

function section(title) {
  console.log(`\n=== ${title} ===`);
}

/** Basit çerez kavanozu olan fetch istemcisi. */
function makeClient(name) {
  const jar = new Map();
  return {
    name,
    jar,
    async fetch(path, options = {}) {
      const headers = new Headers(options.headers || {});
      if (jar.size > 0) {
        headers.set("Cookie", [...jar.entries()].map(([k, v]) => `${k}=${v}`).join("; "));
      }
      const res = await fetch(`${BASE}${path}`, { ...options, headers, redirect: "manual" });
      const setCookies = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
      for (const sc of setCookies) {
        const [pair] = sc.split(";");
        const idx = pair.indexOf("=");
        const k = pair.slice(0, idx).trim();
        const v = pair.slice(idx + 1).trim();
        if (v === "" || /max-age=0/i.test(sc)) jar.delete(k);
        else jar.set(k, v);
      }
      return res;
    },
    async json(path, options = {}) {
      const res = await this.fetch(path, {
        method: options.method || "GET",
        headers: { "Content-Type": "application/json", ...(options.headers || {}) },
        body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      });
      let data = null;
      try { data = await res.json(); } catch { /* gövde yok */ }
      return { status: res.status, data, res };
    },
  };
}

const db = new pg.Pool({
  connectionString: "postgresql://postgres:postgres@127.0.0.1:5432/tailor_ledger_dev",
  connectionTimeoutMillis: 5000,
});

async function main() {
  console.log(`Test sunucusu: ${BASE}`);
  console.log(`Zaman: ${new Date().toISOString()}\n`);

  // Sunucu ayakta mı?
  try {
    const r = await fetch(`${BASE}/`, { redirect: "manual" });
    if (!r.ok && r.status >= 500) throw new Error("sunucu 5xx");
  } catch (e) {
    console.error(`Sunucuya ulaşılamadı: ${e.message}. Test sunucusunu başlatın: cmd /c scripts\\dev-auth-server.cmd`);
    process.exit(2);
  }

  const admin = makeClient("admin");
  const user = makeClient("user");

  // ---------------------------------------------------------------
  section("A) T1+T2: Kayıt (e-posta doğrulamasız) + 6 haneli PIN");
  let r = await admin.json("/api/auth/register", {
    method: "POST",
    body: {
      ad: "Taner", soyad: "Gülbaş", telefon: "+90 552 267 81 92", email: ADMIN_EMAIL,
      password: ADMIN_PASS, passwordConfirm: ADMIN_PASS, gizliIconId: ADMIN_ICON,
    },
  });
  check("Yönetici kaydı 200 döner (doğrulama e-postası BEKLENMEZ)", r.status === 200, `status=${r.status} ${JSON.stringify(r.data)}`);
  const adminPin = r.data?.recoveryPin;
  check("T2: Kayıt yanıtında 6 haneli PIN var", typeof adminPin === "string" && /^\d{6}$/.test(adminPin), JSON.stringify(adminPin));
  check("Kayıt sonrası oturum çerezi YOK (kullanıcı sonra giriş yapar)", !admin.jar.has("tailor_session"));

  r = await user.json("/api/auth/register", {
    method: "POST",
    body: {
      ad: "Test", soyad: "Kullanıcı", telefon: "+90 555 111 22 33", email: USER_EMAIL,
      password: USER_PASS, passwordConfirm: USER_PASS, gizliIconId: USER_ICON,
    },
  });
  check("Kullanıcı kaydı 200 döner", r.status === 200, `status=${r.status}`);
  const userPin = r.data?.recoveryPin;
  check("T2: Kullanıcı PIN'i 6 haneli", typeof userPin === "string" && /^\d{6}$/.test(userPin || ""));

  // --- Hesap varlığı ifşa etme: aynı e-posta ile tekrar kayıt (AYNI yanıt şekli) ---
  r = await makeClient("x").json("/api/auth/register", {
    method: "POST",
    body: {
      ad: "Taner", soyad: "Gülbaş", telefon: "+90 552 267 81 92", email: ADMIN_EMAIL,
      password: ADMIN_PASS, passwordConfirm: ADMIN_PASS, gizliIconId: ADMIN_ICON,
    },
  });
  check("Mevcut e-posta: aynı şablon yanıt, PIN boş (varlık sızmaz)",
    r.status === 200 && r.data?.ok === true && r.data?.recoveryPin === null, JSON.stringify(r.data));

  // --- Rate limit: AUTH_RATE_REGISTER=3 → 4. istek 429 ---
  r = await makeClient("y").json("/api/auth/register", {
    method: "POST",
    body: {
      ad: "Deneme", soyad: "Dördüncü", telefon: "+90 555 444 55 66", email: "dokuz.dort@example.com",
      password: "DenemeSifre!2026", passwordConfirm: "DenemeSifre!2026", gizliIconId: "ucgen",
    },
  });
  check("Kayıt rate limit: 4. istek 429", r.status === 429, `status=${r.status}`);

  // --- Geçersiz simge reddi (katalog dışı değer) — yeni e-posta ile denenemez (limit),
  //     mevcut e-posta ile denenir: validasyon kayıt'dan ÖNCE çalıştığı için e-posta yaratmaz ---
  r = await makeClient("z").json("/api/auth/register", {
    method: "POST",
    body: {
      ad: "Sahte", soyad: "Simge", telefon: "+90 555 777 88 99", email: "sahte.simge@example.com",
      password: "SahteSifre!2026", passwordConfirm: "SahteSifre!2026", gizliIconId: "METİN_emoji_123",
    },
  });
  check("Katalog dışı gizli simge reddedilir (400 invalid_secret_icon)", r.status === 400 && r.data?.error === "invalid_secret_icon", `status=${r.status} ${JSON.stringify(r.data)}`);

  // ---------------------------------------------------------------
  section("B) T1: Doğrulama OLMADAN hemen giriş + T10: eski kullanıcı girişi");
  r = await user.json("/api/auth/login", { method: "POST", body: { email: USER_EMAIL, password: USER_PASS, rememberMe: true } });
  check("T1: Kayıt sonrası HEMEN giriş başarılı (doğrulama e-postası/adıımı YOK)", r.status === 200 && r.data?.ok === true, `status=${r.status} ${JSON.stringify(r.data)}`);
  check("Oturum çerezi ayarlandı", user.jar.has("tailor_session"));

  r = await admin.json("/api/auth/login", { method: "POST", body: { email: ADMIN_EMAIL, password: ADMIN_PASS } });
  check("Yönetici giriş yapabilir", r.status === 200 && r.data?.ok === true, `status=${r.status}`);
  check("Yönetici yanıtında rol=admin", r.data?.user?.role === "admin", JSON.stringify(r.data?.user));

  r = await makeClient("legacy").json("/api/auth/login", { method: "POST", body: { email: LEGACY_EMAIL, password: LEGACY_PASS_ESKI } });
  check("T10: Eski kullanıcı MEVCUT şifresiyle giriş yapabilir (hesabı silinmemiş/doğrulanmamış engel yok)", r.status === 200 && r.data?.ok === true, `status=${r.status} ${JSON.stringify(r.data)}`);

  // userId'leri al (admin işlemleri için)
  r = await admin.json("/api/auth/me");
  const adminUserId = r.data?.user?.id;
  check("Admin /me → userId alındı", Boolean(adminUserId));
  r = await user.json("/api/auth/me");
  const userUserId = r.data?.user?.id;
  check("Kullanıcı /me → userId alındı", Boolean(userUserId));

  // ---------------------------------------------------------------
  section("C) T2+T3+T5: DB kontrolleri — PIN benzersizliği, simge kaydı, hash");
  const pinRows = await db.query(
    `select u.email, p.pin_hash, p.pin_unique_key
       from users u join recovery_pins p on p.user_id = u.id
      where u.email = any($1)`,
    [[ADMIN_EMAIL, USER_EMAIL]]
  );
  check("Her yeni hesaba recovery_pins satırı var (T2)", pinRows.rowCount === 2, `satır=${pinRows.rowCount}`);
  const anahtarlar = pinRows.rows.map((x) => x.pin_unique_key);
  check("T3: pin_unique_key değerleri benzersiz (DB seviyesi UNIQUE)",
    anahtarlar.every((k) => typeof k === "string" && k.length === 64) && new Set(anahtarlar).size === anahtarlar.length,
    JSON.stringify(anahtarlar));
  const pinHashlerDüz = pinRows.rows.some((x) => x.pin_hash === adminPin || x.pin_hash === userPin);
  check("PIN düz metin DEĞİL: pin_hash Argon2id hash (T-güvenlik)",
    pinRows.rows.every((x) => x.pin_hash.startsWith("$argon2id$")) && !pinHashlerDüz);
  const idxVar = await db.query(
    `select 1 from pg_indexes where indexname = 'recovery_pins_pin_unique_key_uq'`
  );
  check("UNIQUE indeks mevcut: recovery_pins_pin_unique_key_uq", idxVar.rowCount === 1);

  const simgeler = await db.query(
    `select email, gizli_icon_id from users where email = any($1)`,
    [[ADMIN_EMAIL, USER_EMAIL]]
  );
  const adminIconDb = simgeler.rows.find((x) => x.email === ADMIN_EMAIL)?.gizli_icon_id;
  const userIconDb = simgeler.rows.find((x) => x.email === USER_EMAIL)?.gizli_icon_id;
  check(`T5: Gizli simge icon_id doğru kaydedildi (admin=${ADMIN_ICON})`, adminIconDb === ADMIN_ICON, `db=${adminIconDb}`);
  check(`T5: Gizli simge icon_id doğru kaydedildi (user=${USER_ICON})`, userIconDb === USER_ICON, `db=${userIconDb}`);

  // ---------------------------------------------------------------
  section("D) Yanlış şifre → otomatik kilit (5 deneme)");
  let lockStatus = 0;
  for (let i = 1; i <= 5; i++) {
    r = await user.json("/api/auth/login", { method: "POST", body: { email: USER_EMAIL, password: "YanlisSifre!" + i } });
    lockStatus = r.status;
  }
  check("5. hatalı denemede hesap kilitlendi (403 account_locked)", lockStatus === 403, `status=${lockStatus}`);
  r = await user.json("/api/auth/login", { method: "POST", body: { email: USER_EMAIL, password: USER_PASS } });
  check("Kilitliyken doğru şifre bile girilemez", r.status === 403 && r.data?.error === "account_locked", `status=${r.status}`);

  // ---------------------------------------------------------------
  section("E) Yönetici unlock + tek kullanımlık kurtarma kodu + T9");
  r = await admin.json("/api/admin/unlock", { method: "POST", body: { userId: userUserId } });
  check("Admin unlock → 200", r.status === 200, `status=${r.status} ${JSON.stringify(r.data)}`);
  const recCode = r.data?.recoveryCode;
  check("Tek kullanımlık kurtarma kodu üretildi (XXXX-XXXX-XXXX)", typeof recCode === "string" && /^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(recCode || ""), recCode);

  r = await user.json("/api/auth/login", { method: "POST", body: { email: USER_EMAIL, password: USER_PASS } });
  check("Unlock sonrası doğru şifreyle giriş başarılı", r.status === 200 && r.data?.ok === true, `status=${r.status}`);

  r = await user.json("/api/auth/admin-recovery-verify", { method: "POST", body: { email: USER_EMAIL, code: recCode } });
  check("Kurtarma kodu doğrulandı → resetToken", r.status === 200 && Boolean(r.data?.resetToken), `status=${r.status}`);
  const resetToken1 = r.data?.resetToken;

  r = await user.json("/api/auth/reset-password", {
    method: "POST",
    body: { token: resetToken1, password: USER_PASS_YENI, passwordConfirm: USER_PASS_YENI },
  });
  check("T8: Kurtarma kodu akışıyla yeni şifre kaydedildi (200)", r.status === 200 && r.data?.ok === true, `status=${r.status}`);

  r = await user.json("/api/auth/reset-password", {
    method: "POST",
    body: { token: resetToken1, password: USER_PASS_SON, passwordConfirm: USER_PASS_SON },
  });
  check("Aynı sıfırlama token'ı ikinci kez kullanılamaz", r.status === 400, `status=${r.status}`);

  r = await user.json("/api/auth/me");
  check("Şifre değişince eski oturum sonlandı (/me → 401)", r.status === 401, `status=${r.status}`);

  r = await user.json("/api/auth/login", { method: "POST", body: { email: USER_EMAIL, password: USER_PASS_YENI } });
  check("T9: Yeni şifreyle giriş başarılı", r.status === 200 && r.data?.ok === true, `status=${r.status}`);
  r = await makeClient("q").json("/api/auth/login", { method: "POST", body: { email: USER_EMAIL, password: USER_PASS } });
  check("T9: Eski şifre artık GEÇERSİZ (401)", r.status === 401, `status=${r.status}`);

  r = await user.json("/api/auth/admin-recovery-verify", { method: "POST", body: { email: USER_EMAIL, code: recCode } });
  check("Kod tüketildi: ikinci kullanım reddedilir", r.status === 400 && r.data?.error === "verification_failed", `status=${r.status}`);

  // ---------------------------------------------------------------
  section("F) T6+T7: Yanlış simge / yanlış PIN ile kurtarma engellenir");
  // Yanlış simge (farklı bir katalog ikonu) → genel hata
  r = await user.json("/api/auth/forgot-password", {
    method: "POST",
    body: { email: USER_EMAIL, gizliIconId: "gunes", recoveryPin: userPin },
  });
  check("T6: Yanlış simge → genel verification_failed (400)", r.status === 400 && r.data?.error === "verification_failed", `status=${r.status} ${JSON.stringify(r.data)}`);

  // Yanlış PIN ×5 → her biri genel hata; 5.'den sonra PIN kilidi (DB)
  let sonPinStatus = 0;
  for (let i = 0; i < 5; i++) {
    r = await user.json("/api/auth/forgot-password", {
      method: "POST",
      body: { email: USER_EMAIL, gizliIconId: USER_ICON, recoveryPin: "00000" + (i + 1) },
    });
    sonPinStatus = r.status;
  }
  check("T7: Yanlış PIN → genel verification_failed (400)", sonPinStatus === 400, `status=${sonPinStatus}`);
  // Kilit kontrolü DB tarafında yapılır: node-postgres, timestamp (tz'siz) kolonlara
  // UTC bileşenleri YAZAR ama okurken YEREL saate yorumlar (UTC+3 makinede -3s kayma).
  // Bu yüzden "gelecek mi?" karşılaştırması DB içinde (now() AT TIME ZONE 'UTC') yapılır.
  const kilitVar = await db.query(
    `select attempts,
            (locked_until is not null) as kilit_var,
            (locked_until > (now() AT TIME ZONE 'UTC')) as kilit_gelekte
       from recovery_pins where user_id = $1`,
    [userUserId]
  );
  const kilitli = kilitVar.rows[0];
  check("T7: 5 yanlış PIN sonrası geçici kilit DB'de (attempts=5, locked_until gelecekte)",
    kilitli && kilitli.attempts === 5 && kilitli.kilit_var === true && kilitli.kilit_gelekte === true,
    JSON.stringify(kilitli));

  // Rate limit: USER_EMAIL forgot penceresi doldu → doğru PIN bile 429
  r = await user.json("/api/auth/forgot-password", {
    method: "POST",
    body: { email: USER_EMAIL, gizliIconId: USER_ICON, recoveryPin: userPin },
  });
  check("Forgot rate limit: pencere dolunca 429 (PIN doğru olsa bile)", r.status === 429, `status=${r.status}`);

  // ---------------------------------------------------------------
  section("G) T8+T10: Eski (legacy) kullanıcı kurtarması + abonelik korundu");
  const legacyClient = makeClient("legacy2");
  r = await legacyClient.json("/api/auth/forgot-password", {
    method: "POST",
    body: { email: LEGACY_EMAIL, gizliIconId: "yildiz", recoveryPin: LEGACY_PIN },
  });
  check("T6: Legacy kullanıcı yanlış simgeyle kurtarılamaz", r.status === 400 && r.data?.error === "verification_failed", `status=${r.status}`);

  r = await legacyClient.json("/api/auth/forgot-password", {
    method: "POST",
    body: { email: LEGACY_EMAIL, gizliIconId: LEGACY_ICON, recoveryPin: LEGACY_PIN },
  });
  check("T8: Legacy doğru simge+PIN → resetToken döndü (e-posta BEKLENMEDİ)", r.status === 200 && Boolean(r.data?.resetToken), `status=${r.status} ${JSON.stringify(r.data)}`);
  const legacyToken = r.data?.resetToken;

  r = await legacyClient.json("/api/auth/reset-password", {
    method: "POST",
    body: { token: legacyToken, password: LEGACY_PASS_YENI, passwordConfirm: LEGACY_PASS_YENI },
  });
  check("T8: Legacy kullanıcının yeni şifresi kaydedildi", r.status === 200 && r.data?.ok === true, `status=${r.status}`);

  r = await legacyClient.json("/api/auth/login", { method: "POST", body: { email: LEGACY_EMAIL, password: LEGACY_PASS_YENI } });
  check("T9: Legacy yeni şifreyle giriş başarılı", r.status === 200 && r.data?.ok === true, `status=${r.status}`);

  const legacyDb = await db.query(
    `select u.email, u.plan, u.status, u.email_verified, p.pin_unique_key, p.attempts, p.locked_until
       from users u left join recovery_pins p on p.user_id = u.id
      where u.email = $1`,
    [LEGACY_EMAIL]
  );
  const ld = legacyDb.rows[0];
  check("T10: Abonelik korundu (plan='pro', status='active')", ld?.plan === "pro" && ld?.status === "active", JSON.stringify(ld));
  check("T10: E-posta adresi değişmedi", ld?.email === LEGACY_EMAIL);
  check("Backfill: legacy PIN anahtarı ilk kurtarmada eklendi (pin_unique_key NOT NULL)", typeof ld?.pin_unique_key === "string" && ld.pin_unique_key.length === 64, String(ld?.pin_unique_key));
  check("Backfill: PIN deneme kilidi sıfırlandı", (ld?.attempts ?? 1) === 0 && !ld?.locked_until);

  // ---------------------------------------------------------------
  section("H) Admin kendi kurtarma akışı (e-posta+simge+PIN → yeni şifre)");
  r = await admin.json("/api/auth/forgot-password", {
    method: "POST",
    body: { email: ADMIN_EMAIL, gizliIconId: ADMIN_ICON, recoveryPin: "111111" },
  });
  check("Yanlış PIN → genel hata (admin akışı)", r.status === 400 && r.data?.error === "verification_failed", `status=${r.status}`);
  r = await admin.json("/api/auth/forgot-password", {
    method: "POST",
    body: { email: ADMIN_EMAIL, gizliIconId: ADMIN_ICON, recoveryPin: adminPin },
  });
  check("Admin doğru bilgiler → resetToken", r.status === 200 && Boolean(r.data?.resetToken), `status=${r.status} ${JSON.stringify(r.data)}`);
  const adminToken = r.data?.resetToken;
  r = await admin.json("/api/auth/reset-password", {
    method: "POST",
    body: { token: adminToken, password: ADMIN_PASS_YENI, passwordConfirm: ADMIN_PASS_YENI },
  });
  check("Admin yeni şifresi kaydedildi", r.status === 200, `status=${r.status}`);
  r = await admin.json("/api/auth/login", { method: "POST", body: { email: ADMIN_EMAIL, password: ADMIN_PASS_YENI } });
  check("Admin yeni şifreyle yeniden giriş yaptı (devam işlemleri için)", r.status === 200, `status=${r.status}`);

  // ---------------------------------------------------------------
  section("I) Yönetici PIN rotasyonu (benzersizlik korunur)");
  r = await admin.json("/api/admin/recovery-pin", { method: "POST", body: { userId: userUserId } });
  check("Yeni PIN oluşturuldu (6 hane)", r.status === 200 && /^\d{6}$/.test(r.data?.recoveryPin || ""), `status=${r.status}`);
  const yeniPin = r.data?.recoveryPin;
  check("Yeni PIN eskiden farklı", yeniPin && yeniPin !== userPin);
  const rotDb = await db.query(
    `select p.pin_unique_key, p.attempts, p.locked_until,
            (select count(*)::int from recovery_pins p2 where p2.pin_unique_key = p.pin_unique_key) as ayniAnahtar
       from recovery_pins p where p.user_id = $1`,
    [userUserId]
  );
  const rd = rotDb.rows[0];
  // NOT: Postgres tırnaksız alias'ları küçük harfe çevirir (ayniAnahtar → aynianahtar)
  check("Rotasyon sonrası anahtar güncel ve TÜM PINler arasında benzersiz", rd?.aynianahtar === 1 && typeof rd?.pin_unique_key === "string", JSON.stringify(rd));
  check("Rotasyon PIN kilidini/sayaçını sıfırladı", rd?.attempts === 0 && !rd?.locked_until);

  // ---------------------------------------------------------------
  section("J) Denetim kayıtları + oturum yönetimi");
  r = await admin.json(`/api/admin/audit?userId=${userUserId}`);
  check("Denetim kayıtları listelenebilir", r.status === 200 && Array.isArray(r.data?.logs) && r.data.logs.length > 0, `adet=${r.data?.logs?.length}`);
  const logMetni = JSON.stringify(r.data?.logs || []);
  const sizinti = [adminPin, userPin, yeniPin, LEGACY_PIN, ADMIN_PASS_YENI, USER_PASS_YENI]
    .filter((p) => p && logMetni.includes(String(p)));
  check("Loglarda PIN/şifre düz metin YOK", sizinti.length === 0, `sızan=${sizinti.length}`);
  check("Kurtarma denemeleri loglandı (recovery_failed)", logMetni.includes("recovery_failed"));

  r = await admin.json(`/api/admin/sessions?userId=${userUserId}`);
  check("Admin oturumları listeleyebilir", r.status === 200 && Array.isArray(r.data?.sessions) && r.data.sessions.length >= 1, `adet=${r.data?.sessions?.length}`);
  check("Oturum listesinde token YOK", r.data?.sessions?.every((s) => s.token === undefined) === true);

  r = await admin.json("/api/admin/sessions", { method: "POST", body: { userId: userUserId } });
  check("Admin tüm oturumları sonlandırabilir", r.status === 200, `status=${r.status}`);
  r = await user.json("/api/auth/me");
  check("Sonlandırma sonrası kullanıcı oturumu geçersiz (401)", r.status === 401, `status=${r.status}`);

  // ---------------------------------------------------------------
  section("K) Sayfa korumaları");
  r = await user.json("/api/auth/login", { method: "POST", body: { email: USER_EMAIL, password: USER_PASS_YENI } });
  check("Sayfa testi için kullanıcı yeniden giriş yaptı", r.status === 200, `status=${r.status}`);
  const userCookie = [...user.jar.entries()].map(([k, v]) => `${k}=${v}`).join("; ");

  let pr = await fetch(`${BASE}/admin`, { redirect: "manual", headers: { Cookie: userCookie } });
  check("Normal kullanıcı /admin'e erişemez (yönlendirme)",
    pr.status >= 300 && pr.status < 400 && (pr.headers.get("location") || "").includes("/giris"),
    `status=${pr.status} loc=${pr.headers.get("location")}`);

  pr = await fetch(`${BASE}/admin`, { redirect: "manual", headers: { Cookie: `tailor_session=${admin.jar.get("tailor_session")}` } });
  check("Yönetici /admin'e erişebilir (200)", pr.status === 200, `status=${pr.status}`);

  // Çok kullanıcılı SaaS: sectorsuz kullanıcı /app'e giremez → /secim (sektör seçim ekranı)
  pr = await fetch(`${BASE}/app`, { redirect: "manual", headers: { Cookie: userCookie } });
  check("Sektörsüz giriş yapmış kullanıcı /app → /secim yönlendirmesi",
    pr.status >= 300 && pr.status < 400 && (pr.headers.get("location") || "").includes("/secim"),
    `status=${pr.status} loc=${pr.headers.get("location")}`);

  r = await user.json("/api/sector", { method: "POST", body: { sector: "terzi" } });
  check("Sektör seçimi (POST /api/sector)", r.status === 200 && r.data?.ok === true, `status=${r.status} data=${JSON.stringify(r.data)}`);

  pr = await fetch(`${BASE}/app`, { redirect: "manual", headers: { Cookie: userCookie } });
  check("Sektörünü seçmiş giriş yapmış kullanıcı /app'i görebilir (200)", pr.status === 200, `status=${pr.status}`);

  pr = await fetch(`${BASE}/app`, { redirect: "manual" });
  check("Oturumu olmayan /app → /giris yönlendirme", pr.status >= 300 && pr.status < 400 && (pr.headers.get("location") || "").includes("/giris"));

  for (const sayfa of ["/kayit", "/sifre-unuttum", "/kurtarma", "/giris"]) {
    pr = await fetch(`${BASE}${sayfa}`, { redirect: "manual" });
    check(`Sayfa açılır: ${sayfa} (200)`, pr.status === 200, `status=${pr.status}`);
  }

  // ---------------------------------------------------------------
  section("L) Çıkış");
  r = await admin.json("/api/auth/logout", { method: "POST" });
  check("Logout 200 döner", r.status === 200);
  r = await admin.json("/api/auth/me");
  check("Logout sonrası /me → 401", r.status === 401, `status=${r.status}`);

  // ---------------------------------------------------------------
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
