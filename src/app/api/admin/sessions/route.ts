import { NextResponse } from "next/server";
import { requireAdmin, authUnavailable, clientIp } from "@/lib/auth/guard";
import { authDb } from "@/lib/auth/db";

export const dynamic = "force-dynamic";

/** Yönetici: bir kullanıcının aktif oturumlarını listeler (token'lar ASLA döndürülmez). */
export async function GET(req: Request) {
  const unavailable = authUnavailable();
  if (unavailable) return NextResponse.json({ error: "auth_not_configured" }, { status: 503 });

  const admin = await requireAdmin(req);
  if (admin instanceof NextResponse) return admin;

  try {
    const { searchParams } = new URL(req.url);
    const userId = searchParams.get("userId");
    if (!userId) return NextResponse.json({ error: "user_id_required" }, { status: 400 });

    const user = await authDb.getUserById(userId);
    if (!user) return NextResponse.json({ error: "user_not_found" }, { status: 404 });

    const sessions = await authDb.listUserSessions(userId);
    return NextResponse.json({
      ok: true,
      sessions: sessions.map((s) => ({
        id: s.id,
        createdAt: s.createdAt,
        expiresAt: s.expiresAt,
        userAgent: s.userAgent,
        ipAddress: s.ipAddress,
      })),
    }, { status: 200 });
  } catch (err) {
    console.error("[admin/sessions] error:", err);
    return NextResponse.json({ error: "server_error" }, { status: 500 });
  }
}

/** Yönetici: bir kullanıcının TÜM oturumlarını sonlandırır. */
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

    await authDb.deleteAllSessionsForUser(userId);
    await authDb.writeAuditLog(userId, "admin_sessions_revoked", "Admin terminated all user sessions", clientIp(req));

    return NextResponse.json({ ok: true }, { status: 200 });
  } catch (err) {
    console.error("[admin/sessions] error:", err);
    return NextResponse.json({ error: "server_error" }, { status: 500 });
  }
}