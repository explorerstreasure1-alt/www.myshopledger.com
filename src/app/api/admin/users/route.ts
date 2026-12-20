import { NextResponse } from "next/server";
import { requireAdmin, authUnavailable } from "@/lib/auth/guard";
import { authDb } from "@/lib/auth/db";

export const dynamic = "force-dynamic";

/** Yönetici: kayıtlı kullanıcıların zenginleştirilmiş listesi (rol + e-posta çift kontrolüyle korunur). */
export async function GET(req: Request) {
  const unavailable = authUnavailable();
  if (unavailable) return NextResponse.json({ error: "auth_not_configured" }, { status: 503 });

  const admin = await requireAdmin(req);
  if (admin instanceof NextResponse) return admin;

  try {
    const users = await authDb.listUsers();
    return NextResponse.json({ ok: true, users }, { status: 200 });
  } catch (err) {
    console.error("[admin/users] error:", err);
    return NextResponse.json({ error: "server_error" }, { status: 500 });
  }
}