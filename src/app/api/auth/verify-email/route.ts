import { NextResponse } from "next/server";
import { hashToken } from "@/lib/auth/crypto";
import { authDb } from "@/lib/auth/db";
import { authUnavailable, clientIp } from "@/lib/auth/guard";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const unavailable = authUnavailable();
  if (unavailable) {
    return NextResponse.redirect(new URL("/giris?error=auth_not_configured", req.url));
  }

  try {
    const { searchParams } = new URL(req.url);
    const token = searchParams.get("token");
    if (!token) {
      return NextResponse.redirect(new URL("/giris?error=verification_failed", req.url));
    }

    const tokenHash = hashToken(token);
    const ev = await authDb.getEmailVerification(tokenHash);
    if (!ev || ev.verifiedAt || new Date(ev.expiresAt).getTime() < Date.now()) {
      // Geçersiz/süresi dolmuş/zaten doğrulanmış — kullanıcı varlığını ifşa etme
      return NextResponse.redirect(new URL("/giris?error=verification_failed", req.url));
    }

    const userId = await authDb.markEmailVerified(tokenHash);
    if (!userId) {
      return NextResponse.redirect(new URL("/giris?error=verification_failed", req.url));
    }

    await authDb.updateUser(userId, { emailVerified: true });
    await authDb.writeAuditLog(userId, "email_verified", "verification token consumed", clientIp(req));

    // Başarılı doğrulama sonrası giriş sayfasına yönlendir
    return NextResponse.redirect(new URL("/giris?verified=1", req.url));
  } catch (err) {
    console.error("[auth/verify-email] error:", err);
    return NextResponse.redirect(new URL("/giris?error=verification_failed", req.url));
  }
}