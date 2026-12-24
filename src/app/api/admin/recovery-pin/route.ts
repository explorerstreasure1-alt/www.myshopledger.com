import { NextResponse } from "next/server";
import { requireAdmin, authUnavailable, clientIp } from "@/lib/auth/guard";
import { authDb } from "@/lib/auth/db";

export const dynamic = "force-dynamic";

/**
 * Yönetici: kullanıcının kurtarma PIN'ini yeniler (eski PIN geçersiz kılınır).
 * =============================================================================
 * Yeni PIN sunucuda üretilir ve BENZERSİZ garantisiyle atanır (pin_unique_key
 * UNIQUE indeks; çakışma varsa otomatik yeni PIN denenir — bkz. rotateRecoveryPin).
 * Yeni PIN yalnızca bu yanıtta bir kez açık metin döner; DB'de Argon2id hash +
 * HMAC benzersizlik anahtarı saklanır. Mevcut PIN'in açık metni hiçbir zaman
 * gösterilemez/saklanamaz.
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

    // Benzersiz yeni PIN üret ve ata (eski PIN + eski deneme sayacı/kilidi sıfırlanır)
    let yeniPin: string;
    try {
      yeniPin = await authDb.rotateRecoveryPin(userId);
    } catch (err) {
      // pin_generation_failed: PIN'siz/eksik durumda bırakma — genel hata dön
      console.error("[admin/recovery-pin] pin üretimi başarısız:", err);
      return NextResponse.json({ error: "pin_generation_failed" }, { status: 500 });
    }

    await authDb.writeAuditLog(user.id, "admin_recovery_pin_rotated", "Admin created new recovery PIN (old PIN invalidated)", clientIp(req));

    // PIN sadece bu yanıtta açık metin olarak döner, daha sonra hash'li saklanır.
    return NextResponse.json({
      ok: true,
      recoveryPin: yeniPin,
      user: { id: user.id, email: user.email, ad: user.ad, soyad: user.soyad },
    }, { status: 200 });
  } catch (err) {
    console.error("[admin/recovery-pin] error:", err);
    return NextResponse.json({ error: "server_error" }, { status: 500 });
  }
}
