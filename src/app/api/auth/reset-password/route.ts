import { NextResponse } from "next/server";
import { hashPassword, hashToken } from "@/lib/auth/crypto";
import { authDb } from "@/lib/auth/db";
import { authUnavailable, originAllowed, clientIp } from "@/lib/auth/guard";

export const dynamic = "force-dynamic";

/**
 * Şifre sıfırlama (e-posta bağlantısı veya yönetici kurtarma kodu ile üretilen token).
 * Başarılıysa:
 * - Yeni şifre Argon2id ile kaydedilir
 * - Token tek kullanımlık olarak tüketilir
 * - Yönetici kurtarma kodundan türedise ilgili kod da tüketilir (talimat §8.D)
 * - TÜM eski oturumlar sonlandırılır (DB kayıtları silinir — JWT değil, DB tabanlı)
 * - Hesap kilidi ve başarısız giriş sayacı sıfırlanır
 *
 * Rate limit: IP başına 15 dakikada 10 deneme (rl:resetPw). Token 32 bayt
 * rastgele olduğundan brute force pratikte imkânsızdır; limit, otomatik/yoğun
 * isteklerle tabloyu şişirmeyi ve token deneme anomalilerini de engeller.
 */
export async function POST(req: Request) {
  const unavailable = authUnavailable();
  if (unavailable) return unavailable;
  if (!originAllowed(req)) {
    return NextResponse.json({ error: "invalid_origin" }, { status: 403 });
  }

  try {
    const rl = await authDb.rateLimitHit(`ip:${clientIp(req)}`, "resetPw", 15);
    if (rl.limited) {
      return NextResponse.json({ error: "rate_limited" }, { status: 429 });
    }

    const { token, password, passwordConfirm } = await req.json();
    if (!token || !password || !passwordConfirm) {
      return NextResponse.json({ error: "all_fields_required" }, { status: 400 });
    }
    if (password !== passwordConfirm) {
      return NextResponse.json({ error: "passwords_do_not_match" }, { status: 400 });
    }
    if (password.length < 8 || password.length > 128) {
      return NextResponse.json({ error: "password_too_short" }, { status: 400 });
    }

    const tokenHash = hashToken(String(token));
    const reset = await authDb.getPasswordResetToken(tokenHash);
    if (!reset || reset.used || new Date(reset.expiresAt).getTime() < Date.now()) {
      return NextResponse.json({ error: "invalid_token" }, { status: 400 });
    }

    const user = await authDb.getUserById(reset.userId);
    if (!user) {
      return NextResponse.json({ error: "invalid_token" }, { status: 400 });
    }

    const passwordHash = await hashPassword(password);
    await authDb.updateUser(user.id, { passwordHash });
    await authDb.markPasswordResetTokenUsed(tokenHash);

    // Yönetici kurtarma kodundan türemişse: kodu da tüket (yeniden kullanılamaz)
    if (reset.sourceAdminRecoveryTokenId) {
      const adminTokens = await authDb.getAdminRecoveryTokenById(reset.sourceAdminRecoveryTokenId);
      if (adminTokens) await authDb.markAdminRecoveryTokenUsed(adminTokens.token);
    }

    // Güvenlik: eski tüm oturumları sonlandır + kilidi/sayaacı sıfırla
    await authDb.deleteAllSessionsForUser(user.id);
    await authDb.unlockAccount(user.id, false);
    await authDb.writeAuditLog(user.id, "password_reset_completed", "all sessions revoked", clientIp(req));

    return NextResponse.json({ ok: true, message: "Şifreniz güncellendi. Eski oturumlarınız sonlandırıldı." }, { status: 200 });
  } catch (err) {
    console.error("[auth/reset-password] error:", err);
    return NextResponse.json({ error: "server_error" }, { status: 500 });
  }
}