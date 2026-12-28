import { NextResponse } from "next/server";
import { verifyPassword } from "@/lib/auth/crypto";
import { authDb } from "@/lib/auth/db";
import { getSession, clearSessionCookie } from "@/lib/auth/session";
import { authUnavailable, originAllowed, clientIp } from "@/lib/auth/guard";
import { deleteAllUserData } from "@/lib/user-data";

export const dynamic = "force-dynamic";

/**
 * HESAP SİLME — GDPR/KVKK "silme (unutmama) hakkı" (talimat: /guven sayfası
 * "hesabını silerek tamamen kaldırabilirsin" diye VAAT EDER; bu uç nokta o sözü
 * gerçeğe dönüştürür).
 * =============================================================================
 * - Oturum ZORUNLUDUR + kimlik doğrulaması için MEVCUT ŞİFRE istenir.
 * - Kalıcı olarak silinir: tüm iş verisi (defter, müşteriler, ziyaretler,
 *   sohbet, teknik servis/ayakkabı işleri, ayarlar) + oturumlar + kurtarma
 *   PIN'leri + sıfırlama token'ları + kilit kayıtları + deneme kayıtları.
 * - security_audit_logs satırları SET NULL ile kalır (kimlik kalmaz, olay izi kalır).
 * - İŞLEM GERİ ALINAMAZ. Yanıtta çerez temizlenir; kullanıcı girişe yönlendirilir.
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
    const { password } = (await req.json().catch(() => ({}))) as { password?: string };
    if (!password) {
      return NextResponse.json({ error: "password_required" }, { status: 400 });
    }

    const user = await authDb.getUserById(session.userId);
    if (!user || user.status !== "active") {
      return NextResponse.json({ error: "unauthorized" }, { status: 401 });
    }

    // Şifre doğrulanmazsa silme YAPILMAZ (fail-closed) + denetim kaydı
    const ok = await verifyPassword(String(password), user.passwordHash);
    if (!ok) {
      await authDb.writeAuditLog(user.id, "account_deletion_failed", "wrong_password", clientIp(req));
      return NextResponse.json({ error: "invalid_credentials" }, { status: 401 });
    }

    // Önce denetim izine yaz (satır user_id'si silinince SET NULL olur)
    await authDb.writeAuditLog(user.id, "account_deletion_requested", "user-initiated permanent deletion", clientIp(req));

    // 1) Tüm iş verisi  2) users satırı (FK cascade: oturum/PIN/token/lockout)  3) çerez
    await deleteAllUserData(user.id, user.email);
    await authDb.deleteUser(user.id);

    const res = NextResponse.json({ ok: true });
    clearSessionCookie(res);
    return res;
  } catch (err) {
    console.error("[auth/delete-account] error:", err);
    return NextResponse.json({ error: "server_error" }, { status: 500 });
  }
}
