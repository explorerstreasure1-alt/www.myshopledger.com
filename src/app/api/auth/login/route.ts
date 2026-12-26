import { NextResponse } from "next/server";
import { verifyPassword } from "@/lib/auth/crypto";
import { authDb } from "@/lib/auth/db";
import { createSession, setSessionCookie } from "@/lib/auth/session";
import { authUnavailable, originAllowed, clientIp, clientUa } from "@/lib/auth/guard";
import { normalizeEmail } from "@/lib/auth/normalize";

export const dynamic = "force-dynamic";

/** Yapılandırılabilir kilit limitleri (env ile değiştirilebilir). */
const MAX_FAILED_LOGINS = Number(process.env.AUTH_MAX_FAILED_LOGINS) > 0 ? Number(process.env.AUTH_MAX_FAILED_LOGINS) : 5;
const LOCKOUT_MINUTES = Number(process.env.AUTH_LOCKOUT_MINUTES) > 0 ? Number(process.env.AUTH_LOCKOUT_MINUTES) : 15;

/**
 * İstek gerçek HTTPS üzerinden mi geldi? (Vercel/proxy arkasında x-forwarded-proto)
 * Oturum çerezinin Secure bayrağı buna göre ayarlanır: HTTPS → Secure (güvenli),
 * düz HTTP (LAN/yerel test) → Secure YOK (tarayıcı çerezi kabul etsin; aksi halde
 * giriş "başarılı" olur ama oturum çerezi kaybolur → uygulama açılmaz).
 */
function requestIsHttps(req: Request): boolean {
  const fwd = req.headers.get("x-forwarded-proto");
  if (fwd) return fwd.split(",")[0].trim().toLowerCase() === "https";
  try {
    return new URL(req.url).protocol === "https:";
  } catch {
    return false;
  }
}

export async function POST(req: Request) {
  const unavailable = authUnavailable();
  if (unavailable) return unavailable;
  if (!originAllowed(req)) {
    return NextResponse.json({ error: "invalid_origin" }, { status: 403 });
  }

  try {
    const { email, password, rememberMe } = await req.json();
    if (!email || !password) {
      return NextResponse.json({ error: "email_and_password_required" }, { status: 400 });
    }

    // Normalizasyon: trim → NFC → lowercase (register/forgot ile BIREBİR aynı hat).
    // getUserByEmail ayrıca eski NFD kayıtlar için fallback + self-heal yapar.
    const emailLower = normalizeEmail(email);
    const ip = clientIp(req);
    const ua = clientUa(req);

    // ---- Rate limit: e-posta + IP başına 15 dakikada sınırlı deneme ----
    const emailLimit = await authDb.rateLimitHit(emailLower, "login", 15);
    if (emailLimit.limited) {
      return NextResponse.json({ error: "rate_limited" }, { status: 429 });
    }
    const ipLimit = await authDb.rateLimitHit(`ip:${ip}`, "loginIp", 15);
    if (ipLimit.limited) {
      return NextResponse.json({ error: "rate_limited" }, { status: 429 });
    }

    const user = await authDb.getUserByEmail(emailLower);

    // Kullanıcı yoksa varlığını ifşa etme: genel hata dön.
    if (!user) {
      await authDb.recordLoginAttempt(emailLower, ip, ua, false, "user_not_found");
      return NextResponse.json({ error: "invalid_credentials" }, { status: 401 });
    }

    // Hesap kilitli mi?
    if (user.lockedUntil && new Date(user.lockedUntil).getTime() > Date.now()) {
      await authDb.recordLoginAttempt(emailLower, ip, ua, false, "account_locked");
      return NextResponse.json(
        { error: "account_locked", lockedUntil: new Date(user.lockedUntil).toISOString() },
        { status: 403 }
      );
    }

    // NOT: E-posta doğrulama kilidi KALDIRILDI — sistem tamamen iptal edildi.
    // Kayıt sonrası kullanıcı doğrulama e-postası beklemeden hemen giriş yapabilir.
    // (Mevcut kullanıcıların şifreleri ve hesap verileri etkilenmez.)

    // Şifre doğrula (Argon2id)
    const ok = await verifyPassword(String(password), user.passwordHash);
    if (!ok) {
      const attempts = await authDb.incrementFailedLogin(user.id);
      await authDb.recordLoginAttempt(emailLower, ip, ua, false, "wrong_password");
      await authDb.writeAuditLog(user.id, "login_failed", `wrong_password (${attempts}/${MAX_FAILED_LOGINS})`, ip);
      if (attempts >= MAX_FAILED_LOGINS) {
        const lockedUntil = new Date(Date.now() + LOCKOUT_MINUTES * 60 * 1000);
        await authDb.updateUser(user.id, { lockedUntil });
        await authDb.createLockout(user.id, "too_many_failed_logins", lockedUntil);
        await authDb.writeAuditLog(user.id, "account_locked", `${MAX_FAILED_LOGINS} failed login attempts, locked ${LOCKOUT_MINUTES} min`, ip);
        return NextResponse.json(
          { error: "account_locked", lockedUntil: lockedUntil.toISOString() },
          { status: 403 }
        );
      }
      return NextResponse.json({ error: "invalid_credentials", remaining: MAX_FAILED_LOGINS - attempts }, { status: 401 });
    }

    // ---- Başarılı giriş: sayaç sıfırla, oturum oluştur (DB tabanlı, geri alınabilir) ----
    await authDb.resetFailedLogin(user.id);
    await authDb.updateUser(user.id, { lastLoginAt: new Date() });
    await authDb.recordLoginAttempt(emailLower, ip, ua, true, "success");
    // Süresi dolmuş oturumları arka planda temizle
    void authDb.deleteExpiredSessions().catch(() => undefined);

    const sessionToken = await createSession(user.id, {
      rememberMe: Boolean(rememberMe),
      userAgent: ua.slice(0, 300),
      ipAddress: ip,
    });

    const res = NextResponse.json({
      ok: true,
      user: {
        id: user.id,
        ad: user.ad,
        soyad: user.soyad,
        email: user.email,
        emailVerified: user.emailVerified,
        role: user.role,
        plan: user.plan,
        status: user.status,
      },
    });
    setSessionCookie(res, sessionToken, Boolean(rememberMe), requestIsHttps(req));
    return res;
  } catch (err) {
    console.error("[auth/login] error:", err);
    return NextResponse.json({ error: "server_error" }, { status: 500 });
  }
}