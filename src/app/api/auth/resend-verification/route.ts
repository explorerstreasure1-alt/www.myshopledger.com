import { NextResponse } from "next/server";
import { generateToken, hashToken } from "@/lib/auth/crypto";
import { authDb } from "@/lib/auth/db";
import { sendEmail, emailHtml, escapeHtml } from "@/lib/auth/email";
import { authUnavailable, originAllowed, clientIp } from "@/lib/auth/guard";

export const dynamic = "force-dynamic";

/**
 * Doğrulama e-postasını yeniden gönderir.
 * Güvenlik: hesap varlığı ifşa edilmez — kullanıcı yoksa da, zaten doğrulamışsa da
 * aynı {ok:true} yanıtı döner. E-posta başına 15 dakikada 3 istekle sınırlıdır.
 */
export async function POST(req: Request) {
  const unavailable = authUnavailable();
  if (unavailable) return unavailable;
  if (!originAllowed(req)) {
    return NextResponse.json({ error: "invalid_origin" }, { status: 403 });
  }

  try {
    const { email } = await req.json();
    if (!email) {
      return NextResponse.json({ error: "email_required" }, { status: 400 });
    }
    const emailLower = String(email).toLowerCase().trim();
    const ip = clientIp(req);

    const limit = await authDb.rateLimitHit(emailLower, "resend", 15);
    if (limit.limited) {
      return NextResponse.json({ error: "rate_limited" }, { status: 429 });
    }

    const user = await authDb.getUserByEmail(emailLower);
    if (user && !user.emailVerified) {
      const verifyToken = generateToken(32);
      const verifyExpires = new Date(Date.now() + 60 * 60 * 1000);
      await authDb.createEmailVerification(user.id, hashToken(verifyToken), verifyExpires);

      const baseUrl = process.env.NEXT_PUBLIC_APP_URL || new URL(req.url).origin;
      const verifyUrl = `${baseUrl}/api/auth/verify-email?token=${verifyToken}`;
      const mailSonuc = await sendEmail(
        emailLower,
        "Hesap Doğrulama — Shop Ledger",
        emailHtml(`
          <h2>Merhaba ${escapeHtml(user.ad)},</h2>
          <p>Hesabınızı etkinleştirmek için aşağıdaki bağlantıyı tıklayın:</p>
          <p><a href="${verifyUrl}" style="background:#0f766e;color:#fff;padding:10px 20px;text-decoration:none;border-radius:6px;">E-postayı doğrula</a></p>
          <p>Bu bağlantı 1 saat geçerlidir.</p>
        `)
      );
      if (!mailSonuc.sent) {
        await authDb.writeAuditLog(user.id, "verification_resend_failed", mailSonuc.reason, ip);
      }
    }

    // Her durumda aynı yanıt (hesap varlığı ifşa edilmez)
    return NextResponse.json({ ok: true }, { status: 200 });
  } catch (err) {
    console.error("[auth/resend-verification] error:", err);
    return NextResponse.json({ error: "server_error" }, { status: 500 });
  }
}