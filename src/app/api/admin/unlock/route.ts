import { NextResponse } from "next/server";
import { requireAdmin, authUnavailable, clientIp } from "@/lib/auth/guard";
import { authDb } from "@/lib/auth/db";
import { generateRecoveryCode, hashToken, normalizeRecoveryCode } from "@/lib/auth/crypto";

export const dynamic = "force-dynamic";

/**
 * Yönetici: HESAP KİLİDİNİ AÇ (talimat §8.D — sistemin en önemli özelliği).
 *
 * İşlem sırası:
 * 1. Hesap kilidi kaldırılır (account_lockouts + users.lockedUntil).
 * 2. Eski oturumların TÜMÜ sonlandırılır.
 * 3. Kullanıcıya özel, TEK KULLANIMLIK ve SÜRELİ kurtarma kodu üretilir
 *    (12 karakter, karıştırılamayacak alfabe; DB'ye hash'i yazılır).
 * 4. Kod yalnızca bu yanıtta bir kez görünür; yönetici kopyalayıp kullanıcıya iletir.
 * 5. Kullanıcı /kurtarma sayfasında e-posta + kodla yeni şifre belirler.
 *    Yeni şifre kaydedildiğinde kod tüketilir.
 *
 * Buton, hesap kilitli olmasa da açıktır: PIN kayıbı / doğrulama sorularında
 * başarısızlık gibi durumlarda da kontrollü kurtarma yolu sağlar.
 */
export async function POST(req: Request) {
  const unavailable = authUnavailable();
  if (unavailable) return unavailable;

  const admin = await requireAdmin(req);
  if (admin instanceof NextResponse) return admin;

  try {
    const { userId } = await req.json();
    if (!userId) return NextResponse.json({ error: "user_id_required" }, { status: 400 });

    const user = await authDb.getUserById(userId);
    if (!user) return NextResponse.json({ error: "user_not_found" }, { status: 404 });

    // 1) Hesap kilidini kaldır
    await authDb.unlockAccount(userId, true);

    // 2) Eski oturumları sonlandır
    await authDb.deleteAllSessionsForUser(userId);

    // 3) Tek kullanımlık, süreli kurtarma kodu üret (süre env ile ayarlanır, varsayılan 24 saat)
    // ÖNEMLİ: DB'ye tiresiz NORMALIZE edilmiş kodun hash'i yazılır — /kurtarma doğrulaması
    // da aynı normalizasyonu uygular (kullanıcı tireli/tiresiz her iki formda girebilir).
    const codeHours = Number(process.env.AUTH_RECOVERY_CODE_HOURS) > 0 ? Number(process.env.AUTH_RECOVERY_CODE_HOURS) : 24;
    const recoveryCode = generateRecoveryCode();
    const expiresAt = new Date(Date.now() + codeHours * 60 * 60 * 1000);
    await authDb.createAdminRecoveryToken(userId, hashToken(normalizeRecoveryCode(recoveryCode)), expiresAt);

    await authDb.writeAuditLog(user.id, "admin_unlock", "Admin unlocked account, revoked sessions, issued one-time recovery code", clientIp(req));

    // 4) Kod yalnızca bu yanıtta bir kez görünür
    return NextResponse.json({
      ok: true,
      recoveryCode,
      expiresAt: expiresAt.toISOString(),
      user: { id: user.id, email: user.email, ad: user.ad, soyad: user.soyad },
    }, { status: 200 });
  } catch (err) {
    console.error("[admin/unlock] error:", err);
    return NextResponse.json({ error: "server_error" }, { status: 500 });
  }
}