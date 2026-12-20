import { NextResponse } from "next/server";
import { requireAdmin, authUnavailable } from "@/lib/auth/guard";
import { authDb } from "@/lib/auth/db";

export const dynamic = "force-dynamic";

/**
 * Yönetici: güvenlik denetim kayıtlarını okur.
 * userId verilmezse tüm kayıtlar, verilirse o kullanıcının kayıtları.
 * Not: denetim kayıtlarına şifre/PIN/token ASLA yazılmaz (yazım noktalarında uygulanır).
 */
export async function GET(req: Request) {
  const unavailable = authUnavailable();
  if (unavailable) return NextResponse.json({ error: "auth_not_configured" }, { status: 503 });

  const admin = await requireAdmin(req);
  if (admin instanceof NextResponse) return admin;

  try {
    const { searchParams } = new URL(req.url);
    const userId = searchParams.get("userId");
    const limit = Math.min(Number(searchParams.get("limit")) || 50, 200);

    const logs = await authDb.getRecentAuditLogs(userId, limit);
    return NextResponse.json({
      ok: true,
      logs: logs.map((l) => ({
        id: l.id,
        userId: l.userId,
        action: l.action,
        details: l.details,
        ipAddress: l.ipAddress,
        createdAt: l.createdAt,
      })),
    }, { status: 200 });
  } catch (err) {
    console.error("[admin/audit] error:", err);
    return NextResponse.json({ error: "server_error" }, { status: 500 });
  }
}