import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { authDb } from "./db";
import { generateSessionToken, hashSessionToken } from "./crypto";

export const SESSION_COOKIE = "tailor_session";

/** Varsayılan oturum süresi (gün) — "Beni hatırla" işaretliyse uzatılır. */
const SESSION_DAYS = Number(process.env.AUTH_SESSION_DAYS) > 0 ? Number(process.env.AUTH_SESSION_DAYS) : 7;
const REMEMBER_DAYS = Number(process.env.AUTH_REMEMBER_DAYS) > 0 ? Number(process.env.AUTH_REMEMBER_DAYS) : 30;

export type SessionInfo = {
  sessionId: string;
  userId: string;
  email: string;
  role: string;
  /** Çerezdeki ham token — logout'ta DB kaydını silmek için. */
  token: string;
};

/**
 * Yeni oturum açar: kriptografik rastgele token üretir, DB'ye yalnızca SHA-256
 * hash'ini yazar (DB sızıntısında oturum çalınamaz), çereze ham token'ı koyar.
 */
export async function createSession(
  userId: string,
  opts: { rememberMe?: boolean; userAgent?: string; ipAddress?: string } = {}
): Promise<string> {
  const rawToken = generateSessionToken();
  const days = opts.rememberMe ? REMEMBER_DAYS : SESSION_DAYS;
  const expiresAt = new Date(Date.now() + days * 24 * 60 * 60 * 1000);
  await authDb.createSession(userId, hashSessionToken(rawToken), expiresAt, opts.userAgent ?? "", opts.ipAddress ?? "");
  return rawToken;
}

/** Oturum çerezini DB ile doğrular. Geçersiz/süresi dolmuş/silinmişse null. */
export async function getSession(): Promise<SessionInfo | null> {
  try {
    const store = await cookies();
    const token = store.get(SESSION_COOKIE)?.value;
    if (!token) return null;
    const row = await authDb.getSessionWithUser(hashSessionToken(token));
    if (!row) return null;
    if (new Date(row.session.expiresAt).getTime() < Date.now()) {
      // Süresi dolmuş oturumu hemen temizle
      await authDb.deleteSession(hashSessionToken(token));
      return null;
    }
    if (row.user.status !== "active") return null;
    return {
      sessionId: row.session.id,
      userId: row.user.id,
      email: row.user.email,
      role: row.user.role,
      token,
    };
  } catch {
    // DB'ye ulaşılamıyorsa oturum doğrulanamaz — güvenle reddet
    return null;
  }
}

/** Oturumu sonlandırır: DB kaydını siler + çerezi temizler. */
export async function endSession(res: NextResponse): Promise<void> {
  try {
    const store = await cookies();
    const token = store.get(SESSION_COOKIE)?.value;
    if (token) await authDb.deleteSession(hashSessionToken(token));
  } catch {
    /* DB hatası logout'u engellemesin */
  }
  clearSessionCookie(res);
}

/**
 * Yanıta oturum çerezini ekler (HttpOnly, SameSite=Lax).
 * `secure` BAĞIMA GÖRE BELİRLENİR (login rotası gerçek istek şemasını geçirir):
 *  - HTTPS (Vercel production): Secure=true → çerez yalnızca HTTPS over gider.
 *  - Düz HTTP (yerel geliştirme / LAN test, ör. http://192.168.x.x:3001):
 *    Secure=false → tarayıcı çerezi KABUL EDER. (Düzeltme öncesi NODE_ENV'e
 *    bakılıyordu: LAN'da production modunda çereze Secure basılıyordu ve
 *    tarayıcı HTTP'de Secure çerezi reddetti → "giriş yaptım ama oturum
 *    açılmıyor / uygulama açılmıyor" durumu.)
 *  - Parametre verilmezse eski davranış (NODE_ENV=production → Secure).
 */
export function setSessionCookie(res: NextResponse, token: string, rememberMe = false, secure?: boolean): void {
  const days = rememberMe ? REMEMBER_DAYS : SESSION_DAYS;
  const useSecure = secure ?? process.env.NODE_ENV === "production";
  res.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: useSecure,
    sameSite: "lax",
    path: "/",
    maxAge: days * 24 * 60 * 60,
  });
}

/** Oturum çerezini siler. */
export function clearSessionCookie(res: NextResponse): void {
  res.cookies.set(SESSION_COOKIE, "", {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
}