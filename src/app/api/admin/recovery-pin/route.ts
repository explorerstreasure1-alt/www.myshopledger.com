import { NextResponse } from "next/server";
import { requireAdmin, authUnavailable, clientIp } from "@/lib/auth/guard";
import { authDb } from "@/lib/auth/db";
import { hashPassword, generateRecoveryPin } from "@/lib/auth/crypto";

export const dynamic = "force-dynamic";

/**
 * Yönetici: kullanıcının kurtarma PIN'ini yeniler (eski PIN geçersiz kılınır).
 * Yeni PIN yalnızca bu yanıtta bir kez açık metin döner; DB'de Argon2id hash'i saklanır.
 * Mevcut PIN'in açık metni hiçbir zaman gösterilemez/saklanamaz (talimat §8.C).
 */
export async function POST(req: Request) {
  const unavailable = authUnavailable();
  if (unavailable) return NextResponse.json({ error: "auth_not_configured" }, { status: 503 });

  const admin = await requireAdmin(req);
  if (admin instanceof NextResponse) return admin;

  try {
    const { userId } = await req.json();
    if (!userId) return NextResponse.json({ error: "user_id_required" }, { status: 400 });

    const user = await authDb.getUserById(userId);
    if (!user) return NextResponse.json({ error: "user_not_found" }, { status: 404 });

    const newPin = generateRecoveryPin();
    const pinHash = await hashPassword(newPin);
    await authDb.createOrUpdateRecoveryPin(userId, pinHash);

    await authDb.writeAuditLog(user.id, "admin_recovery_pin_rotated", "Admin created new recovery PIN (old PIN invalidated)", clientIp(req));

    // PIN sadece bu yanıtta açık metin olarak döner, daha sonra hash'li saklanır.
    return NextResponse.json({
      ok: true,
      recoveryPin: newPin,
      user: { id: user.id, email: user.email, ad: user.ad, soyad: user.soyad },
    }, { status: 200 });
  } catch (err) {
    console.error("[admin/recovery-pin] error:", err);
    return NextResponse.json({ error: "server_error" }, { status: 500 });
  }
}