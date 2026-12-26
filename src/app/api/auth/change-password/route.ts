import { NextResponse } from "next/server";
import { hashPassword, verifyPassword } from "@/lib/auth/crypto";
import { authDb } from "@/lib/auth/db";
import { getSession } from "@/lib/auth/session";
import { authUnavailable, originAllowed, clientIp } from "@/lib/auth/guard";

export const dynamic = "force-dynamic";

/**
 * ŞİFRE DEĞİŞTİR (oturumdayken) — /hesabim → "Şifre değiştir".
 * =============================================================
 * - Oturum ZORUNLUDUR; kullanıcının MEVCUT şifresi Argon2id ile doğrulanır.
 * - Yeni şifre: en az 8, en az 128 karakter; mevcut şifreden farklı olmalı.
 * - Başarısız deneme denetim kaydına (audit log) yazılır; hafif rate limit vardır.
 * - Oturumlar KORUNUR (kullanıcı çıktığı gibi kalmaz); diğer cihazlar için
 *   gerekirse yönetici panelinden oturum sonlandırılabilir.
 *
 * Not: Şifre sıfırlama (şifre HATIRLANMIYOR) akışı ayrıdır: /sifre-unuttum
 * (e-posta + gizli simge + 6 haneli PIN). Bu uç nokta yalnızca AKTİF oturum
 * için mevcut şifreyi bilinen kullanıcı içindir.
 */
export async function POST(req: Request) {
  const unavailable = authUnavailable();
  if (unavailable) return unavailable;
  if (!originAllowed(req)) {
    return NextResponse.json({ error: "invalid_origin" }, { status: 403 });
  }

  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }

  try {
    const { currentPassword, newPassword } = (await req.json()) as {
      currentPassword?: string;
      newPassword?: string;
    };
    if (!currentPassword || !newPassword) {
      return NextResponse.json({ error: "all_fields_required" }, { status: 400 });
    }
    if (String(newPassword).length > 128) {
      return NextResponse.json({ error: "password_too_long" }, { status: 400 });
    }
    if (String(newPassword).length < 8) {
      return NextResponse.json({ error: "password_too_short" }, { status: 400 });
    }
    if (String(currentPassword) === String(newPassword)) {
      return NextResponse.json({ error: "same_password" }, { status: 400 });
    }

    // Hafif rate limit: kullanıcı başına 15 dakikada 10 deneme
    const rl = await authDb.rateLimitHit(`pwd:${session.userId}`, "changePwd", 15);
    if (rl.limited) {
      return NextResponse.json({ error: "rate_limited" }, { status: 429 });
    }

    const user = await authDb.getUserById(session.userId);
    if (!user || user.status !== "active") {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }

    const ok = await verifyPassword(String(currentPassword), user.passwordHash);
    if (!ok) {
      await authDb.writeAuditLog(user.id, "change_password_failed", "wrong_current_password", clientIp(req));
      return NextResponse.json({ error: "invalid_credentials" }, { status: 401 });
    }

    await authDb.updateUser(user.id, { passwordHash: await hashPassword(String(newPassword)) });
    await authDb.writeAuditLog(user.id, "password_changed", "user-initiated change from /hesabim", clientIp(req));
    return NextResponse.json({ ok: true });
  } catch (err) {
    console.error("[auth/change-password] error:", err);
    return NextResponse.json({ error: "server_error" }, { status: 500 });
  }
}
