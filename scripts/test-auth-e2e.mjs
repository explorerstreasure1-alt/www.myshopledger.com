/**
 * Kimlik doğrulama sistemi — uçtan uca test betiği (talimat §13)
 * ================================================================
 * Kullanım:
 *   1) Test sunucusunu başlat (scripts/dev-auth-server.cmd → port 3002,
 *      yalnızca yerel tailor_ledger_dev DB, AUTH_RATE_REGISTER=3):
 *        cmd /c scripts/dev-auth-server.cmd
 *      NOT: Next.js aynı proje için tek dev sunucusuna izin verir;
 *      3001'deki ana sunucu çalışıyorsa önce onu durdurun.
 *   2) Bu betiği çalıştır:
 *        node scripts/test-auth-e2e.mjs [BASE_URL]
 *      Varsayılan BASE_URL: http://localhost:3002
 *
 * Kapsanan senaryolar:
 *   1  Yeni kullanıcı kayıt olabilir mi?
 *   2  E-posta doğrulama gerçekten çalışıyor mu? (doğrulamasız giriş reddedilir)
 *   3  6 haneli kurtarma PIN'i oluşturuluyor mu?
 *   4  Kullanıcı giriş yapabiliyor mu?
 *   5  Yanlış şifre denemelerinde hesap korunuyor mu? (otomatik kilit)
 *   6  Şifremi unuttum sistemi çalışıyor mu? (5 alanın tamamı)
 *   7  Kurtarma PIN'i doğru şekilde doğrulanıyor mu? (eski PIN geçersiz)
 *   8  Yeni şifre kaydedilebiliyor mu? (eski oturumlar sonlanıyor)
 *   9  Otomatik kilitleme çalışıyor mu?
 *   10 Yönetici kilitli hesabı kurtarabiliyor mu? (unlock → kod → yeni şifre)
 *   11 Yönetici yeni kurtarma kodu/PIN'i oluşturabiliyor mu?
 *   12 Kurtarma kodu yalnızca bir kez kullanılabiliyor mu?
 *   13 Normal kullanıcı yönetici paneline erişemiyor mu?
 *   14 Kullanıcılar birbirlerinin hesaplarına erişemiyor mu?
 *   15 Rate limiting + loglarda hassas veri olmadığını doğrulama
 *   (+ middleware /app koruması, kayıtta hesap varlığı sızdırmama)
 *
 * NOT: Betik yalnızca HTTP API kullanır (karaboks test), DB'ye doğrudan erişmez.
 * Temiz test için her çalıştırmadan önce tailor_ledger_dev DB'sini sıfırlayın:
 *   node scripts/reset-auth-testdb.mjs
 */

const BASE = (process.argv[2] || "http://localhost:3002").replace(/\/$/, "");
const ADMIN_EMAIL = "tanergulbass5@gmail.com"; // .env.local ADMIN_EMAIL ile aynı olmalı
const ADMIN_PASS = "AdminSifre!2026";
const USER_EMAIL = "testkullanici@example.com";
const USER_PASS = "KullaniciSifre!2026";
const USER_PASS_YENI = "YeniSifre!2026";
const USER_PASS_SON = "SonSifre!2026";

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

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  console.log(`Test sunucusu: ${BASE}`);
  console.log(`Zaman: ${new Date().toISOString()}\n`);

  // Sunucu ayakta mı?
  try {
    const r = await fetch(`${BASE}/`, { redirect: "manual" });
    if (!r.ok && r.status >= 500) throw new Error("sunucu 5xx");
  } catch (e) {
    console.error(`Sunucuya ulaşılamadı: ${e.message}. Test sunucusunu başlatın: cmd /c scripts\\tmp-test-server.cmd`);
    process.exit(2);
  }

  const admin = makeClient("admin");
  const user = makeClient("user");

  // ---------------------------------------------------------------
  section("1) Kayıt + 3) Kurtarma PIN + e-posta doğrulama akışı");
  // --- Yönetici kaydı ---
  let r = await admin.json("/api/auth/register", {
    method: "POST",
    body: {
      ad: "Taner", soyad: "Gülbaş", telefon: "+90 552 267 81 92", email: ADMIN_EMAIL,
      password: ADMIN_PASS, passwordConfirm: ADMIN_PASS,
      gizliNesne: "Anahtar", anneAdi: "Han", telefonSonDort: "8192",
    },
  });
  check("Yönetici kaydı 200 döner", r.status === 200, `status=${r.status} ${JSON.stringify(r.data)}`);
  check("Kayıt yanıtında 6 haneli PIN var", typeof r.data?.recoveryPin === "string" && /^\d{6}$/.test(r.data.recoveryPin), JSON.stringify(r.data?.recoveryPin));
  check("Kayıt sonrası oturum çerezi YOK (doğrulama zorunlu)", !admin.jar.has("tailor_session"));
  const adminVerifyUrl = r.data?.devVerificationUrl;
  check("Dev mode doğrulama bağlantısı döndü", Boolean(adminVerifyUrl));
  const adminPin = r.data?.recoveryPin;

  // --- Normal kullanıcı kaydı ---
  r = await user.json("/api/auth/register", {
    method: "POST",
    body: {
      ad: "Test", soyad: "Kullanıcı", telefon: "+90 555 111 22 33", email: USER_EMAIL,
      password: USER_PASS, passwordConfirm: USER_PASS,
      gizliNesne: "Kitap", anneAdi: "Ayşe", telefonSonDort: "2233",
    },
  });
  check("Kullanıcı kaydı 200 döner", r.status === 200, `status=${r.status}`);
  const userPin = r.data?.recoveryPin;
  check("Kullanıcı PIN'i 6 haneli", typeof userPin === "string" && /^\d{6}$/.test(userPin || ""));
  const userVerifyUrl = r.data?.devVerificationUrl;

  // --- Hesap varlığı ifşa etme: aynı e-posta ile tekrar kayıt ---
  r = await user.json("/api/auth/register", {
    method: "POST",
    body: {
      ad: "Test", soyad: "Kullanıcı", telefon: "+90 555 111 22 33", email: ADMIN_EMAIL,
      password: ADMIN_PASS, passwordConfirm: ADMIN_PASS,
      gizliNesne: "Anahtar", anneAdi: "Han", telefonSonDort: "8192",
    },
  });
  check("Mevcut e-posta: aynı şablon yanıt (varlık sızmaz)", r.status === 200 && r.data?.ok === true && !r.data?.recoveryPin, JSON.stringify(r.data));

  // --- Rate limit: AUTH_RATE_REGISTER=3 olduğundan 4. kayıt denemesi 429 ---
  r = await makeClient("x").json("/api/auth/register", {
    method: "POST",
    body: {
      ad: "Deneme", soyad: "Dördüncü", telefon: "+90 555 444 55 66", email: "dokuz.dort@example.com",
      password: "DenemeSifre!2026", passwordConfirm: "DenemeSifre!2026",
      gizliNesne: "Saat", anneAdi: "Fat", telefonSonDort: "5566",
    },
  });
  check("Kayıt rate limit: 4. istek 429", r.status === 429, `status=${r.status}`);

  // ---------------------------------------------------------------
  section("2) E-posta doğrulama zorunluluğu + 4) Giriş");
  r = await user.json("/api/auth/login", { method: "POST", body: { email: USER_EMAIL, password: USER_PASS } });
  check("Doğrulamasız giriş reddedilir (403 email_not_verified)", r.status === 403 && r.data?.error === "email_not_verified", `status=${r.status} ${JSON.stringify(r.data)}`);

  // Doğrulama e-postasını yeniden gönder (rate limit içinde)
  r = await user.json("/api/auth/resend-verification", { method: "POST", body: { email: USER_EMAIL } });
  check("Doğrulama e-postası yeniden gönderilebilir", r.status === 200 && r.data?.ok === true);

  // E-posta doğrulama bağlantısını kullan (yönlendirmeyi takip etme)
  let vr = await fetch(userVerifyUrl, { redirect: "manual" });
  check("Doğrulama bağlantısı geçerli (302 → /giris?verified=1)", vr.status >= 300 && vr.status < 400 && (vr.headers.get("location") || "").includes("verified=1"), `status=${vr.status} loc=${vr.headers.get("location")}`);

  // Doğrulama sonrası giriş
  r = await user.json("/api/auth/login", { method: "POST", body: { email: USER_EMAIL, password: USER_PASS, rememberMe: true } });
  check("Doğrulanmış kullanıcı giriş yapabilir", r.status === 200 && r.data?.ok === true, `status=${r.status} ${JSON.stringify(r.data)}`);
  check("Oturum çerezi ayarlandı", user.jar.has("tailor_session"));
  const userSessionBeforeReset = user.jar.get("tailor_session");

  // ---------------------------------------------------------------
  section("Yönetici girişi + 13) Normal kullanıcı admin'e erişemez");
  vr = await fetch(adminVerifyUrl, { redirect: "manual" });
  check("Yönetici e-posta doğrulandı", vr.status >= 300 && vr.status < 400);
  r = await admin.json("/api/auth/login", { method: "POST", body: { email: ADMIN_EMAIL, password: ADMIN_PASS } });
  check("Yönetici giriş yapabilir", r.status === 200 && r.data?.ok === true, `status=${r.status} ${JSON.stringify(r.data)}`);
  check("Yönetici yanıtında rol=admin", r.data?.user?.role === "admin", JSON.stringify(r.data?.user));

  r = await user.json("/api/admin/users");
  check("Normal kullanıcı /api/admin/users → 403", r.status === 403, `status=${r.status}`);
  r = await user.json("/api/admin/unlock", { method: "POST", body: { userId: "x" } });
  check("Normal kullanıcı /api/admin/unlock → 403", r.status === 403, `status=${r.status}`);

  // ---------------------------------------------------------------
  section("14) Kullanıcılar birbirinin verisine erişemez");
  r = await user.json("/api/auth/me");
  const meUser = r.data?.user;
  check("/api/auth/me yalnızca kendi hesabını döner", r.status === 200 && meUser?.email === USER_EMAIL, JSON.stringify(meUser));
  // Başka kullanıcıya özel endpoint yok; admin dışı hiçbir rota başka kullanıcının verisini döner
  r = await user.json("/api/admin/sessions?userId=" + meUser.id);
  check("Normal kullanıcı oturum listesini göremez (403)", r.status === 403, `status=${r.status}`);

  // ---------------------------------------------------------------
  section("5) + 9) Yanlış şifre → otomatik kilit (5 deneme / 15 dk)");
  let lockStatus = 0;
  for (let i = 1; i <= 5; i++) {
    r = await user.json("/api/auth/login", { method: "POST", body: { email: USER_EMAIL, password: "YanlisSifre!" + i } });
    lockStatus = r.status;
  }
  check("5. hatalı denemede hesap kilitlendi (403 account_locked)", lockStatus === 403, `status=${lockStatus}`);
  r = await user.json("/api/auth/login", { method: "POST", body: { email: USER_EMAIL, password: USER_PASS } });
  check("Kilitliyken doğru şifre bile girilemez", r.status === 403 && r.data?.error === "account_locked", `status=${r.status} ${JSON.stringify(r.data)}`);

  // ---------------------------------------------------------------
  section("10) Yönetici kilitli hesabı kurtarır (unlock → kod → yeni şifre)");
  const userId = meUser.id;
  r = await admin.json("/api/admin/unlock", { method: "POST", body: { userId } });
  check("Admin unlock → 200", r.status === 200, `status=${r.status} ${JSON.stringify(r.data)}`);
  const recCode = r.data?.recoveryCode;
  check("Tek kullanımlık kurtarma kodu üretildi (XXXX-XXXX-XXXX)", typeof recCode === "string" && /^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/.test(recCode || ""), recCode);
  check("Kod süresi döndü", Boolean(r.data?.expiresAt));

  // Kilit açıldıktan sonra doğru şifreyle giriş
  r = await user.json("/api/auth/login", { method: "POST", body: { email: USER_EMAIL, password: USER_PASS } });
  check("Unlock sonrası doğru şifreyle giriş başarılı", r.status === 200 && r.data?.ok === true, `status=${r.status} ${JSON.stringify(r.data)}`);

  // ---------------------------------------------------------------
  section("6) + 7) + 8) Şifremi unuttum (5 alan) + PIN + yeni şifre");
  // Yanlış PIN → genel hata (hangisinin yanlış olduğu sızmaz)
  r = await user.json("/api/auth/forgot-password", {
    method: "POST",
    body: { email: USER_EMAIL, anneAdi: "Ayşe", telefonSonDort: "2233", gizliNesne: "Kitap", recoveryPin: "000000" },
  });
  check("Yanlış PIN → genel verification_failed (400)", r.status === 400 && r.data?.error === "verification_failed", `status=${r.status} ${JSON.stringify(r.data)}`);

  // Yanlış anne adı → aynı genel hata
  r = await user.json("/api/auth/forgot-password", {
    method: "POST",
    body: { email: USER_EMAIL, anneAdi: "Zeynep", telefonSonDort: "2233", gizliNesne: "Kitap", recoveryPin: userPin },
  });
  check("Yanlış anne adı → aynı genel hata", r.status === 400 && r.data?.error === "verification_failed", `status=${r.status}`);

  // Olmayan hesap → aynı genel hata (varlık ifşa etmez)
  r = await makeClient("y").json("/api/auth/forgot-password", {
    method: "POST",
    body: { email: "yok.boyle.birisi@example.com", anneAdi: "Xy", telefonSonDort: "0000", gizliNesne: "Saat", recoveryPin: "111111" },
  });
  check("Olmayan hesap → aynı genel hata (enumeration yok)", r.status === 400 && r.data?.error === "verification_failed", `status=${r.status}`);

  // Tüm bilgiler doğru → sıfırlama bağlantısı
  r = await user.json("/api/auth/forgot-password", {
    method: "POST",
    body: { email: USER_EMAIL, anneAdi: "Ayşe", telefonSonDort: "2233", gizliNesne: "Kitap", recoveryPin: userPin },
  });
  check("Doğru bilgiler → 200 + dev sıfırlama bağlantısı", r.status === 200 && r.data?.ok === true && Boolean(r.data?.devResetUrl), `status=${r.status} ${JSON.stringify(r.data)}`);
  const resetUrl1 = r.data?.devResetUrl;
  const resetToken1 = new URL(resetUrl1).searchParams.get("token");

  // Yeni şifre belirle
  r = await user.json("/api/auth/reset-password", {
    method: "POST",
    body: { token: resetToken1, password: USER_PASS_YENI, passwordConfirm: USER_PASS_YENI },
  });
  check("Yeni şifre kaydedildi (200)", r.status === 200 && r.data?.ok === true, `status=${r.status} ${JSON.stringify(r.data)}`);

  // Token tek kullanımlık
  r = await user.json("/api/auth/reset-password", {
    method: "POST",
    body: { token: resetToken1, password: USER_PASS_SON, passwordConfirm: USER_PASS_SON },
  });
  check("Aynı sıfırlama token'ı ikinci kez kullanılamaz", r.status === 400, `status=${r.status}`);

  // Eski oturum sonlandı mı?
  r = await user.json("/api/auth/me");
  check("Şifre değişince eski oturum sonlandı (/me → 401)", r.status === 401, `status=${r.status}`);

  // Yeni şifreyle giriş
  r = await user.json("/api/auth/login", { method: "POST", body: { email: USER_EMAIL, password: USER_PASS_YENI } });
  check("Yeni şifreyle giriş başarılı", r.status === 200, `status=${r.status}`);
  const sessionAfterReset = user.jar.get("tailor_session");
  check("Yeni oturum farklı token", sessionAfterReset && sessionAfterReset !== userSessionBeforeReset);

  // ---------------------------------------------------------------
  section("12) Yönetici kurtarma kodu yalnızca bir kez kullanılır");
  r = await admin.json("/api/admin/unlock", { method: "POST", body: { userId } });
  const recCode2 = r.data?.recoveryCode;
  check("2. unlock → yeni kod üretildi", r.status === 200 && Boolean(recCode2) && recCode2 !== recCode);

  r = await user.json("/api/auth/admin-recovery-verify", { method: "POST", body: { email: USER_EMAIL, code: recCode2 } });
  check("Kurtarma kodu doğrulandı → resetToken", r.status === 200 && Boolean(r.data?.resetToken), `status=${r.status} ${JSON.stringify(r.data)}`);
  const resetToken2 = r.data?.resetToken;

  r = await user.json("/api/auth/reset-password", {
    method: "POST",
    body: { token: resetToken2, password: USER_PASS_SON, passwordConfirm: USER_PASS_SON },
  });
  check("Kurtarma kodu akışıyla yeni şifre kaydedildi", r.status === 200, `status=${r.status}`);

  // Kod artık kullanılamaz
  r = await user.json("/api/auth/admin-recovery-verify", { method: "POST", body: { email: USER_EMAIL, code: recCode2 } });
  check("Kod tüketildi: ikinci kullanım reddedilir", r.status === 400 && r.data?.error === "verification_failed", `status=${r.status}`);

  // Yanlış e-posta ile kod denemesi
  r = await user.json("/api/auth/admin-recovery-verify", { method: "POST", body: { email: "baska@example.com", code: recCode2 } });
  check("Kod + yanlış e-posta → genel hata", r.status === 400 && r.data?.error === "verification_failed", `status=${r.status}`);

  // ---------------------------------------------------------------
  section("7) Yönetici yeni kurtarma PIN'i (eski PIN geçersiz olur)");
  r = await admin.json("/api/admin/recovery-pin", { method: "POST", body: { userId } });
  check("Yeni PIN oluşturuldu (6 hane)", r.status === 200 && /^\d{6}$/.test(r.data?.recoveryPin || ""), `status=${r.status}`);
  const yeniPin = r.data?.recoveryPin;
  check("Yeni PIN eskiden farklı", yeniPin !== userPin);

  // Eski PIN artık geçersiz — forgot rate limit'i 5/15dk: bu 4. ve 5. çağrılar
  r = await user.json("/api/auth/forgot-password", {
    method: "POST",
    body: { email: USER_EMAIL, anneAdi: "Ayşe", telefonSonDort: "2233", gizliNesne: "Kitap", recoveryPin: userPin },
  });
  check("Eski PIN ile kurtarma reddedilir", r.status === 400 && r.data?.error === "verification_failed", `status=${r.status} ${JSON.stringify(r.data)}`);

  r = await user.json("/api/auth/forgot-password", {
    method: "POST",
    body: { email: USER_EMAIL, anneAdi: "Ayşe", telefonSonDort: "2233", gizliNesne: "Kitap", recoveryPin: yeniPin },
  });
  check("Yeni PIN ile kurtarma başarılı", r.status === 200 && r.data?.ok === true, `status=${r.status} ${JSON.stringify(r.data)}`);

  // ---------------------------------------------------------------
  section("11) + B) Oturum yönetimi + denetim kayıtları");
  // Kullanıcı yeni oturum açmalı (şifre sıfırlamaları oturumları sonlandırdı)
  r = await user.json("/api/auth/login", { method: "POST", body: { email: USER_EMAIL, password: USER_PASS_SON } });
  check("Son şifreyle giriş (test oturumu)", r.status === 200, `status=${r.status}`);

  r = await admin.json(`/api/admin/sessions?userId=${userId}`);
  check("Admin oturumları listeleyebilir", r.status === 200 && Array.isArray(r.data?.sessions) && r.data.sessions.length >= 1, `status=${r.status} adet=${r.data?.sessions?.length}`);
  check("Oturum listesinde token YOK", r.data?.sessions?.every((s) => s.token === undefined) === true);

  r = await admin.json("/api/admin/sessions", { method: "POST", body: { userId } });
  check("Admin tüm oturumları sonlandırabilir", r.status === 200, `status=${r.status}`);
  r = await user.json("/api/auth/me");
  check("Sonlandırma sonrası kullanıcı oturumu geçersiz (401)", r.status === 401, `status=${r.status}`);

  r = await admin.json(`/api/admin/audit?userId=${userId}`);
  check("Denetim kayıtları listelenebilir", r.status === 200 && Array.isArray(r.data?.logs) && r.data.logs.length > 0, `status=${r.status} adet=${r.data?.logs?.length}`);
  const logMetni = JSON.stringify(r.data?.logs || []);
  const hassasSizinti =
    (adminPin && logMetni.includes(adminPin)) ||
    (userPin && logMetni.includes(userPin)) ||
    (yeniPin && logMetni.includes(yeniPin)) ||
    (recCode && logMetni.includes(recCode)) ||
    (recCode2 && logMetni.includes(recCode2));
  check("Loglarda PIN/kod düz metin YOK", !hassasSizinti);

  // ---------------------------------------------------------------
  section("13) + middleware) Sayfa korumaları");
  // Normal kullanıcı geçerli oturumla /admin'e girmeye çalışsın
  r = await user.json("/api/auth/login", { method: "POST", body: { email: USER_EMAIL, password: USER_PASS_SON } });
  check("Sayfa testi için kullanıcı yeniden giriş yaptı", r.status === 200, `status=${r.status}`);
  const userCookie = [...user.jar.entries()].map(([k, v]) => `${k}=${v}`).join("; ");

  let pr = await fetch(`${BASE}/admin`, { redirect: "manual", headers: { Cookie: userCookie } });
  check("Geçerli oturumu olan NORMAL kullanıcı /admin'e erişemez (yönlendirme)",
    pr.status >= 300 && pr.status < 400 && (pr.headers.get("location") || "").includes("/giris"),
    `status=${pr.status} loc=${pr.headers.get("location")}`);

  pr = await fetch(`${BASE}/admin`, { redirect: "manual", headers: { Cookie: `tailor_session=${admin.jar.get("tailor_session")}` } });
  check("Yönetici /admin'e erişebilir (200)", pr.status === 200, `status=${pr.status}`);

  pr = await fetch(`${BASE}/app`, { redirect: "manual", headers: { Cookie: userCookie } });
  check("Giriş yapmış kullanıcı /app'i görebilir (200)", pr.status === 200, `status=${pr.status}`);

  pr = await fetch(`${BASE}/app`, { redirect: "manual" });
  check("Oturumu olmayan /app → /giris yönlendirme", pr.status >= 300 && pr.status < 400 && (pr.headers.get("location") || "").includes("/giris"), `status=${pr.status} loc=${pr.headers.get("location")}`);

  pr = await fetch(`${BASE}/kurtarma`, { redirect: "manual" });
  check("/kurtarma sayfası açılır (200)", pr.status === 200, `status=${pr.status}`);

  // ---------------------------------------------------------------
  section("Çıkış");
  // Yönetici oturumuyla logout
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
  process.exit(failed > 0 ? 1 : 0);
}

main().catch((e) => {
  console.error("Test betiği hata verdi:", e);
  process.exit(2);
});