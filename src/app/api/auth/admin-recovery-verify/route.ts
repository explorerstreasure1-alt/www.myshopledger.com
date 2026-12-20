import { NextResponse } from "next/server";
import { generateToken, hashToken, normalizeRecoveryCode } from "@/lib/auth/crypto";
import { authDb } from "@/lib/auth/db";
import { authUnavailable, originAllowed, clientIp } from "@/lib/auth/guard";

export const dynamic = "force-dynamic";

/**
 * Yönetici kurtarma kodu akışı — adım 1 (talimat §8.D):
 * Kullanıcı, yöneticinden aldığı tek kullanımlık kurtarma kodunu + e-postasını girer.
 * Doğruysa kısa ömürlü (15 dk) bir şifre sıfırlama token'ı döner; kullanıcı
 * /sifre-sifirla?token=... ekranına yönlenir. Kod, yeni şifre KAYDEDİLDİĞİNDE
 * (reset-password rotasında) tüketilir.
 *
 * Güvenlik: e-posta eşleşmezse/kod geçersizse aynı genel hata; IP başına rate limit.
 */
export async function POST(req: Request) {
  const unavailable = authUnavailable();
  if (unavailable) return unavailable;
  if (!originAllowed(req)) {
    return NextResponse.json({ error: "invalid_origin" }, { status: 403 });
  }

  const genelHata = () => NextResponse.json({ error: "verification_failed" }, { status: 400 });

  try {
    const { email, code } = await req.json();
    if (!email || !code) {
      return NextResponse.json({ error: "email_and_code_required" }, { status: 400 });
    }

    const emailLower = String(email).toLowerCase().trim();
    const normalizedCode = normalizeRecoveryCode(String(code));
    if (normalizedCode.length !== 12) return genelHata();

    const ip = clientIp(req);

    // Rate limit: IP başına 15 dk'da 10 deneme
    const limit = await authDb.rateLimitHit(`ip:${ip}`, "recovery", 15);
    if (limit.limited) {
      return NextResponse.json({ error: "rate_limited" }, { status: 429 });
    }

    const tokenHash = hashToken(normalizedCode);
    const adminToken = await authDb.getAdminRecoveryToken(tokenHash);

    if (!adminToken || adminToken.used || new Date(adminToken.expiresAt).getTime() < Date.now()) {
      await authDb.writeAuditLog(null, "admin_recovery_failed", "gecersiz veya süresi dolmuş kod", ip);
      return genelHata();
    }

    const user = await authDb.getUserById(adminToken.userId);
    // Kod, kullanıcının kendi e-postasıyla eşleşmeli (hesap sahipliği kontrolü)
    if (!user || user.email !== emailLower) {
      await authDb.writeAuditLog(adminToken.userId, "admin_recovery_failed", "e-posta eslesmedi", ip);
      return genelHata();
    }

    // Kısa ömürlü sıfırlama token'ı üret; kaynak kod bağlantısını sakla
    // (yeni şifre kaydedilince admin kodu da tüketilsin)
    const resetToken = generateToken(32);
    const resetExpires = new Date(Date.now() + 15 * 60 * 1000); // 15 dk
    await authDb.createPasswordResetToken(user.id, hashToken(resetToken), resetExpires, adminToken.id);

    await authDb.writeAuditLog(user.id, "admin_recovery_verified", "admin recovery code accepted, reset token issued", ip);

    return NextResponse.json({ ok: true, resetToken }, { status: 200 });
  } catch (err) {
    console.error("[auth/admin-recovery-verify] error:", err);
    return NextResponse.json({ error: "server_error" }, { status: 500 });
  }
}