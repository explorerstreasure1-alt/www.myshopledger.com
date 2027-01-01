import { NextResponse } from "next/server";
import { generateToken, hashToken, verifyPassword } from "@/lib/auth/crypto";
import { authDb } from "@/lib/auth/db";
import { authUnavailable, originAllowed, clientIp } from "@/lib/auth/guard";
import { normalizeEmail } from "@/lib/auth/normalize";

export const dynamic = "force-dynamic";

/** Yapılandırılabilir PIN deneme limitleri. */
const MAX_PIN_ATTEMPTS = Number(process.env.AUTH_PIN_MAX_ATTEMPTS) > 0 ? Number(process.env.AUTH_PIN_MAX_ATTEMPTS) : 5;
const PIN_LOCKOUT_MINUTES = Number(process.env.AUTH_PIN_LOCKOUT_MINUTES) > 0 ? Number(process.env.AUTH_PIN_LOCKOUT_MINUTES) : 15;

/**
 * Şifremi unuttum / hesap kurtarma (talimat §5)
 * =============================================
 * Doğrulama bilgileri (DÖRTLÜ, TAMAMI sunucuda karşılaştırılır):
 *   1. Kayıtlı e-posta adresi
 *   2. Gizli simge seçimi (katalogdan seçilen icon_id — users.gizli_icon_id ile eşleşmeli)
 *   3. Telefon numarasının SON 4 HANESİ (kayıtlı E.164 numaradan türetilir)
 *   4. Kayıt sırasında verilen 6 haneli PIN (Argon2id hash karşılaştırması)
 *
 * E-posta doğrulama/sıfırlama E-POSTASI GÖNDERİLMEZ: tüm bilgiler doğruysa
 * kısa ömürlü (30 dk) TEK KULLANIMLIK sıfırlama token'ı yanıtta döner ve
 * arayüz kullanıcıyı doğrudan yeni şifre belirleme ekranına (/sifre-sifirla) yönlendirir.
 *
 * Güvenlik ilkeleri (talimat §6):
 * - Yanlış e-posta / yanlış simge / yanlış telefon sonu / yanlış PIN → aynı GENEL hata
 *   (hangisinin yanlış olduğu dışarıya sızmaz; hesap varlığı ifşa edilmez).
 * - Rate limit: e-posta + IP başına (rl:forgot / rl:forgotIp).
 * - PIN deneme sayacı + geçici kilit: ART ARDA başarısız denemede hesap kurtarma kilitlenir.
 * - Her deneme security_audit_logs'a kaydedilir; PIN/hassas veri loglara YAZILMAZ
 *   (telefon son 4 de loglanmaz — yalnızca "eşleşmedi" işareti yazılır).
 * - PIN doğrulaması Argon2id verify (sabit zamanlı, güvenli karşılaştırma).
 * - 6 haneli PIN tek başına yeterli güvenlik değildir (1M kombinasyon): rate limit +
 *   kilit + dördlü doğrulama birlikte zorunludur.
 * - Eski (telefonyuz) hesaplarda telefon faktörü ATLANIR (kaynak numara yok);
 *   simge + PIN güvenliği aynen devam eder — kilitlenme yaratılmaz.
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
    const { email, gizliIconId, recoveryPin, telefonSonDort } = body || {};

    if (!email || !gizliIconId || !recoveryPin || !telefonSonDort) {
      return NextResponse.json({ error: "all_fields_required" }, { status: 400 });
    }
    if (!/^\d{6}$/.test(String(recoveryPin).trim())) {
      return NextResponse.json({ error: "all_fields_required" }, { status: 400 });
    }
    if (!/^\d{4}$/.test(String(telefonSonDort).trim())) {
      return NextResponse.json({ error: "all_fields_required" }, { status: 400 });
    }

    // Normalizasyon: trim → NFC → lowercase (register/login ile BIREBİR aynı hat)
    const emailLower = normalizeEmail(email);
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

    // ---- 1) Gizli simge (icon_id) ----
    // Kullanıcının kayıt sırasında seçtiği simgenin kimliğiyle birebir eşleşmeli.
    // Eski kullanıcıların simge kimliği göç ile doldurulmuştur (bkz. migration SQL);
    // eşlenemeyen ("Diğer") hesaplarda gizliIconId boştur → genel hata + yönetici akışı.
    const girilenSimge = String(gizliIconId).trim();
    if (!user.gizliIconId || girilenSimge !== user.gizliIconId) {
      await authDb.writeAuditLog(user.id, "recovery_failed", "gizli_simge_eslesmedi", ip);
      return genelHata();
    }

    // ---- 2) Telefonun SON 4 HANESİ ----
    // Kaynak: telefonE164 (standardize numara); eski kayıtlarda telefon alanına düşer.
    // Yalnızca rakamlar karşılaştırılır (biçim farkları "+90552..." / "0552..." yansımasın).
    const kayitliTel = `${user.telefonE164 || user.telefon || ""}`.replace(/\D/g, "");
    const kayitliSonDort = kayitliTel.length >= 4 ? kayitliTel.slice(-4) : "";
    if (kayitliSonDort) {
      if (String(telefonSonDort).trim() !== kayitliSonDort) {
        // Hangi faktörün yanlış olduğu sızmaz; numaranın kendisi loglanmaz.
        await authDb.writeAuditLog(user.id, "recovery_failed", "telefon_son_dort_eslesmedi", ip);
        return genelHata();
      }
    } else {
      // Eski hesap: telefonyuz → bu faktör doğrulanamaz; ATLA (simge + PIN geçerli).
      // Kilitlenme yaratılmamalı: yeni zorunluluk eski kullanıcıları dışarıda bırakmaz.
      await authDb.writeAuditLog(user.id, "recovery_factor_skipped", "kayitli telefon yok — son-4 dogrulama atlandi", ip);
    }

    // ---- 3) 6 haneli PIN (Argon2id hash karşılaştırması — güvenli) ----
    const pinRecord = await authDb.getRecoveryPin(user.id);
    if (!pinRecord) {
      await authDb.writeAuditLog(user.id, "recovery_failed", "pin_kaydi_yok", ip);
      return genelHata();
    }
    if (pinRecord.lockedUntil && new Date(pinRecord.lockedUntil).getTime() > Date.now()) {
      await authDb.recordLoginAttempt(emailLower, ip, "", false, "forgot_pin_locked");
      return genelHata();
    }

    const girilenPin = String(recoveryPin).trim();
    const pinOk = await verifyPassword(girilenPin, pinRecord.pinHash);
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

    // PIN doğru: sayaç sıfırla + göç öncesi kayıtlarda benzersizlik anahtarını geriye dönük ekle
    await authDb.resetPinAttempts(user.id);
    await authDb.backfillPinUniqueKey(user.id, girilenPin);

    // ---- 4) Şifre sıfırlama token'ı üret (DB'ye hash'i yazılır, 30 dk, tek kullanımlık) ----
    // E-posta GÖNDERİLMEZ: token yanıtta döner, arayüz doğrudan yeni şifre ekranına gider.
    const resetToken = generateToken(32);
    const resetExpires = new Date(Date.now() + 30 * 60 * 1000);
    await authDb.createPasswordResetToken(user.id, hashToken(resetToken), resetExpires);

    await authDb.writeAuditLog(user.id, "password_reset_verified", "gizli simge + telefon son 4 + PIN doğrulandı, sıfırlama token'ı verildi", ip);

    return NextResponse.json({
      ok: true,
      resetToken,
      message: "Doğrulama başarılı. Yeni şifrenizi belirleyebilirsiniz.",
    }, { status: 200 });
  } catch (err) {
    console.error("[auth/forgot-password] error:", err);
    return NextResponse.json({ error: "server_error" }, { status: 500 });
  }
}
