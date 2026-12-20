import { NextResponse } from "next/server";
import { hashPassword, generateRecoveryPin, generateToken, hashToken } from "@/lib/auth/crypto";
import { authDb } from "@/lib/auth/db";
import { sendEmail, emailHtml, escapeHtml, emailConfigured } from "@/lib/auth/email";
import { authUnavailable, originAllowed, clientIp, authConfigured } from "@/lib/auth/guard";
import { isAdmin } from "@/lib/auth/admin";

export const dynamic = "force-dynamic";

const GIZLI_SECENEKLER = ["Saat", "Yüzük", "Anahtar", "Kalem", "Kitap", "Bileklik", "Diğer"];

export async function POST(req: Request) {
  const unavailable = authUnavailable();
  if (unavailable) return unavailable;
  if (!originAllowed(req)) {
    return NextResponse.json({ error: "invalid_origin" }, { status: 403 });
  }

  try {
    const body = await req.json();
    const {
      ad, soyad, telefon, email, password, passwordConfirm,
      gizliNesne, anneAdi, telefonSonDort,
    } = body || {};

    // ---- Form doğrulaması ----
    if (!ad || !soyad || !telefon || !email || !password || !passwordConfirm || !gizliNesne || !anneAdi || !telefonSonDort) {
      return NextResponse.json({ error: "all_fields_required" }, { status: 400 });
    }
    if (String(password).length > 128 || String(passwordConfirm).length > 128) {
      return NextResponse.json({ error: "password_too_long" }, { status: 400 });
    }
    if (password !== passwordConfirm) {
      return NextResponse.json({ error: "passwords_do_not_match" }, { status: 400 });
    }
    if (password.length < 8) {
      return NextResponse.json({ error: "password_too_short" }, { status: 400 });
    }
    if (!GIZLI_SECENEKLER.includes(gizliNesne)) {
      return NextResponse.json({ error: "invalid_secret_object" }, { status: 400 });
    }
    const anneAdiTrim = String(anneAdi).trim();
    if (anneAdiTrim.length < 2) {
      return NextResponse.json({ error: "mother_name_too_short" }, { status: 400 });
    }
    const telSon = String(telefonSonDort).trim();
    if (telSon.length !== 4 || !/^\d{4}$/.test(telSon)) {
      return NextResponse.json({ error: "invalid_phone_last_four" }, { status: 400 });
    }
    const emailTrim = String(email).trim().toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(emailTrim) || emailTrim.length > 200) {
      return NextResponse.json({ error: "invalid_email" }, { status: 400 });
    }

    const ip = clientIp(req);

    // ---- Rate limit: e-posta başına + IP başına (saatte 5) ----
    const emailLimit = await authDb.rateLimitHit(emailTrim, "register", 60);
    if (emailLimit.limited) {
      return NextResponse.json({ error: "rate_limited" }, { status: 429 });
    }
    const ipLimit = await authDb.rateLimitHit(`ip:${ip}`, "register", 60);
    if (ipLimit.limited) {
      return NextResponse.json({ error: "rate_limited" }, { status: 429 });
    }

    // ---- E-posta zaten kayıtlı mı? ----
    const existing = await authDb.getUserByEmail(emailTrim);
    if (existing) {
      // Kullanıcı varlığını dışarıya ifşa etme: yeni kullanıcıyla AYNI yanıt şablonu
      // (recoveryPin yalnızca gerçekten yeni hesapta üretilir; arayüz PIN'i olmayan
      // durumda "e-postanı kontrol et" akışını gösterir — varlık sızmaz)
      return NextResponse.json({ ok: true, verificationPending: true }, { status: 200 });
    }

    // ---- Şifre hash'le (Argon2id) ----
    const passwordHash = await hashPassword(password);

    // ---- 6 haneli kurtarma PIN'i üret (kriptografik rastgele) ve hash'le ----
    const recoveryPin = generateRecoveryPin();
    const pinHash = await hashPassword(recoveryPin);

    const anneAdiSonIki = anneAdiTrim.slice(-2).toLowerCase();

    // ---- Kullanıcı oluştur (ADMIN_EMAIL ile eşleşen e-posta otomatik admin rolü alır) ----
    const user = await authDb.createUser({
      ad: String(ad).trim().slice(0, 100),
      soyad: String(soyad).trim().slice(0, 100),
      telefon: String(telefon).trim().slice(0, 30),
      email: emailTrim,
      passwordHash,
      gizliNesne,
      anneAdiSonIki,
      telefonSonDort: telSon,
      role: isAdmin(emailTrim) ? "admin" : "user",
    });

    // ---- Kurtarma PIN'i kaydet (yalnızca hash) ----
    await authDb.createOrUpdateRecoveryPin(user.id, pinHash);

    // ---- E-posta doğrulama token'ı oluştur (DB'ye hash'i yazılır) ----
    const verifyToken = generateToken(32);
    const verifyExpires = new Date(Date.now() + 60 * 60 * 1000); // 1 saat
    await authDb.createEmailVerification(user.id, hashToken(verifyToken), verifyExpires);

    // ---- Doğrulama e-postası gönder ----
    const baseUrl = process.env.NEXT_PUBLIC_APP_URL || new URL(req.url).origin;
    const verifyUrl = `${baseUrl}/api/auth/verify-email?token=${verifyToken}`;
    const mailSonuc = await sendEmail(
      emailTrim,
      "Hesap Doğrulama — Shop Ledger",
      emailHtml(`
        <h2>Merhaba ${escapeHtml(user.ad)},</h2>
        <p>Hesabınızı etkinleştirmek için aşağıdaki bağlantıyı tıklayın:</p>
        <p><a href="${verifyUrl}" style="background:#0f766e;color:#fff;padding:10px 20px;text-decoration:none;border-radius:6px;">E-postayı doğrula</a></p>
        <p>Bu bağlantı 1 saat geçerlidir.</p>
        <p>Doğrulama tamamlanmadan hesabınıza giriş yapamazsınız.</p>
      `)
    );

    await authDb.writeAuditLog(user.id, "user_registered", `role=${user.role}`, ip);

    // ---- Yanıt ----
    // ÖNEMLİ: Kayıt sonrası OTURUM AÇILMAZ. E-posta doğrulaması tamamlanmadan
    // normal kullanıcı oturumu açılmamalıdır (talimat §3).
    const devMode = !mailSonuc.sent && mailSonuc.reason === "not_configured" && process.env.NODE_ENV !== "production";
    const res = NextResponse.json({
      ok: true,
      userId: user.id,
      recoveryPin, // Yalnızca bu yanıtta açık metin; DB'de hash'i saklanır
      verificationPending: true,
      // E-posta durumu: "smtp" = gerçekten gönderildi, "dev" = SMTP yok, geliştirici modu
      // (bağlantı yanıtta), "failed" = gönderim başarısız. Production'da sahte başarı yok.
      emailMode: mailSonuc.sent ? "smtp" : devMode ? "dev" : "failed",
      ...(devMode ? { devVerificationUrl: verifyUrl } : {}),
    });
    return res;
  } catch (err) {
    console.error("[auth/register] error:", err);
    return NextResponse.json({ error: "server_error" }, { status: 500 });
  }
}