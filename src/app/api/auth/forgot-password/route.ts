import { NextResponse } from "next/server";
import { verifyPassword, generateToken, hashToken } from "@/lib/auth/crypto";
import { authDb } from "@/lib/auth/db";
import { sendEmail, emailHtml, escapeHtml } from "@/lib/auth/email";
import { authUnavailable, originAllowed, clientIp } from "@/lib/auth/guard";

export const dynamic = "force-dynamic";

/** Yapılandırılabilir PIN deneme limitleri. */
const MAX_PIN_ATTEMPTS = Number(process.env.AUTH_PIN_MAX_ATTEMPTS) > 0 ? Number(process.env.AUTH_PIN_MAX_ATTEMPTS) : 5;
const PIN_LOCKOUT_MINUTES = Number(process.env.AUTH_PIN_LOCKOUT_MINUTES) > 0 ? Number(process.env.AUTH_PIN_LOCKOUT_MINUTES) : 15;

/**
 * Şifremi unuttum — 5 alanın TAMAMI sunucuda doğrulanır:
 * e-posta + anne adı son 2 harf + telefon son 4 hane + gizli nesne + 6 haneli kurtarma PIN'i.
 *
 * Güvenlik ilkeleri (talimat §6):
 * - Anne adı, telefon veya gizli nesne TEK BAŞINA kurtarma yetkisi vermez; hepsi birlikte doğrulanır.
 * - Hesap varlığını ifşa eden hata mesajları YOKTUR: tüm hatalı sonuçlar aynı genel yanıtı döner.
 * - Başarısız denemeler sınırlıdır (e-posta + IP rate limit, PIN deneme sayacı + geçici kilit).
 * - Her deneme security_audit_logs'a (hassas veri YAZMADAN) kaydedilir.
 */
export async function POST(req: Request) {
  const unavailable = authUnavailable();
  if (unavailable) return unavailable;
  if (!originAllowed(req)) {
    return NextResponse.json({ error: "invalid_origin" }, { status: 403 });
  }

  // Tüm hatalar için tek ve genel yanıt — hangisinin yanlış olduğu dışarıya sızmaz
  const genelHata = () => NextResponse.json({ error: "verification_failed" }, { status: 400 });

  try {
    const body = await req.json();
    const { email, anneAdi, telefonSonDort: telSonDort, gizliNesne, recoveryPin } = body || {};

    if (!email || !anneAdi || !telSonDort || !gizliNesne || !recoveryPin) {
      return NextResponse.json({ error: "all_fields_required" }, { status: 400 });
    }
    if (!/^\d{6}$/.test(String(recoveryPin).trim())) {
      return NextResponse.json({ error: "all_fields_required" }, { status: 400 });
    }

    const emailLower = String(email).toLowerCase().trim();
    const ip = clientIp(req);

    // ---- Rate limit: e-posta + IP başına ----
    const emailLimit = await authDb.rateLimitHit(emailLower, "forgot", 15);
    if (emailLimit.limited) {
      return NextResponse.json({ error: "rate_limited" }, { status: 429 });
    }
    const ipLimit = await authDb.rateLimitHit(`ip:${ip}`, "forgotIp", 60);
    if (ipLimit.limited) {
      return NextResponse.json({ error: "rate_limited" }, { status: 429 });
    }

    const user = await authDb.getUserByEmail(emailLower);

    // Kullanıcı yok: PIN doğrulaması yapılmadan aynı genel hatayı dön (varlık ifşa etmez)
    if (!user) {
      await authDb.recordLoginAttempt(emailLower, ip, "", false, "forgot_user_not_found");
      return genelHata();
    }

    // Hesap kilitliyse kurtarma akışını da kilitle (şüpheli etkinlik koruması)
    if (user.lockedUntil && new Date(user.lockedUntil).getTime() > Date.now()) {
      await authDb.recordLoginAttempt(emailLower, ip, "", false, "forgot_account_locked");
      return genelHata();
    }

    // ---- 1) Anne adının son 2 harfi ----
    const anneAdiSonIki = String(anneAdi).trim().slice(-2).toLowerCase();
    if (anneAdiSonIki !== user.anneAdiSonIki) {
      await authDb.writeAuditLog(user.id, "recovery_failed", "anne_adi_eslesmedi", ip);
      return genelHata();
    }

    // ---- 2) Telefonun son 4 hanesi ----
    if (String(telSonDort).trim() !== user.telefonSonDort) {
      await authDb.writeAuditLog(user.id, "recovery_failed", "telefon_eslesmedi", ip);
      return genelHata();
    }

    // ---- 3) Gizli nesne ----
    if (String(gizliNesne) !== user.gizliNesne) {
      await authDb.writeAuditLog(user.id, "recovery_failed", "gizli_nesne_eslesmedi", ip);
      return genelHata();
    }

    // ---- 4) 6 haneli kurtarma PIN'i (Argon2id hash karşılaştırması) ----
    const pinRecord = await authDb.getRecoveryPin(user.id);
    if (!pinRecord) {
      await authDb.writeAuditLog(user.id, "recovery_failed", "pin_kaydi_yok", ip);
      return genelHata();
    }
    if (pinRecord.lockedUntil && new Date(pinRecord.lockedUntil).getTime() > Date.now()) {
      await authDb.recordLoginAttempt(emailLower, ip, "", false, "forgot_pin_locked");
      return genelHata();
    }

    const pinOk = await verifyPassword(String(recoveryPin).trim(), pinRecord.pinHash);
    if (!pinOk) {
      const attempts = await authDb.incrementPinAttempts(user.id);
      await authDb.writeAuditLog(user.id, "recovery_failed", `recovery_pin_yanlis (${attempts}/${MAX_PIN_ATTEMPTS})`, ip);
      if (attempts >= MAX_PIN_ATTEMPTS) {
        const lockedUntil = new Date(Date.now() + PIN_LOCKOUT_MINUTES * 60 * 1000);
        await authDb.lockPinUntil(user.id, lockedUntil);
        await authDb.writeAuditLog(user.id, "pin_locked", `${MAX_PIN_ATTEMPTS} wrong PIN attempts, locked ${PIN_LOCKOUT_MINUTES} min`, ip);
      }
      return genelHata();
    }

    // PIN doğru: sayaç sıfırla
    await authDb.resetPinAttempts(user.id);

    // ---- Şifre sıfırlama token'ı oluştur (DB'ye hash'i yazılır, 30 dk) ----
    const resetToken = generateToken(32);
    const resetExpires = new Date(Date.now() + 30 * 60 * 1000);
    await authDb.createPasswordResetToken(user.id, hashToken(resetToken), resetExpires);

    // E-posta gönder
    const baseUrl = process.env.NEXT_PUBLIC_APP_URL || new URL(req.url).origin;
    const resetUrl = `${baseUrl}/sifre-sifirla?token=${resetToken}`;
    const mailSonuc = await sendEmail(
      emailLower,
      "Şifre Sıfırlama — Shop Ledger",
      emailHtml(`
        <h2>Merhaba ${escapeHtml(user.ad)},</h2>
        <p>Şifrenizi sıfırlamak için aşağıdaki bağlantıyı tıklayın:</p>
        <p><a href="${resetUrl}" style="background:#0f766e;color:#fff;padding:10px 20px;text-decoration:none;border-radius:6px;">Yeni şifre belirle</a></p>
        <p>Bu bağlantı 30 dakika geçerlidir ve yalnızca bir kez kullanılabilir.</p>
        <p>Eğer bu işlemi siz yapmadıysanız bu e-postayı yoksayabilirsiniz.</p>
      `)
    );

    await authDb.writeAuditLog(user.id, "password_reset_requested", "recovery verified, reset link sent", ip);

    // E-posta gerçekten gönderilmediyse (SMTP yok/hata) production'da sahte başarı DÖNMEYİZ (talimat §2)
    if (!mailSonuc.sent) {
      if (process.env.NODE_ENV === "production") {
        await authDb.writeAuditLog(user.id, "password_reset_email_failed", mailSonuc.reason, ip);
        return NextResponse.json(
          { error: mailSonuc.reason === "not_configured" ? "email_not_configured" : "email_send_failed" },
          { status: 503 }
        );
      }
      // Yalnızca geliştirici modu: SMTP yoksa bağlantıyı arayüzde açıkça "test" olarak göster
      return NextResponse.json({
        ok: true,
        devMode: true,
        devResetUrl: resetUrl,
        message: "Geliştirici modu: SMTP yapılandırılmamış. Sıfırlama bağlantısı aşağıda (gerçek e-posta gönderilmedi).",
      }, { status: 200 });
    }

    return NextResponse.json({
      ok: true,
      message: "Doğrulama başarılı. E-posta adresinize sıfırlama bağlantısı gönderildi.",
    }, { status: 200 });
  } catch (err) {
    console.error("[auth/forgot-password] error:", err);
    return NextResponse.json({ error: "server_error" }, { status: 500 });
  }
}