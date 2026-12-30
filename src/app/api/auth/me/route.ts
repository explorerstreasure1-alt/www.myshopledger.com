import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { authDb } from "@/lib/auth/db";
import { isAdmin } from "@/lib/auth/admin";
import { authUnavailable } from "@/lib/auth/guard";

export const dynamic = "force-dynamic";

export async function GET() {
  const unavailable = authUnavailable();
  if (unavailable) return NextResponse.json({ authenticated: false }, { status: 503 });

  try {
    const session = await getSession();
    if (!session) {
      return NextResponse.json({ authenticated: false }, { status: 401 });
    }
    const user = await authDb.getUserById(session.userId);
    if (!user || user.status !== "active") {
      return NextResponse.json({ authenticated: false }, { status: 401 });
    }
    return NextResponse.json({
      authenticated: true,
      user: {
        id: user.id,
        ad: user.ad,
        soyad: user.soyad,
        telefon: user.telefon,
        email: user.email,
        emailVerified: user.emailVerified,
        role: user.role,
        isAdmin: user.role === "admin" && isAdmin(user.email),
        plan: user.plan,
        trialEndsAt: user.trialEndsAt ? new Date(user.trialEndsAt).toISOString() : null,
        status: user.status,
        lockedUntil: user.lockedUntil,
        lastLoginAt: user.lastLoginAt,
        createdAt: user.createdAt,
      },
    });
  } catch {
    return NextResponse.json({ authenticated: false }, { status: 401 });
  }
}