import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { authDb } from "@/lib/auth/db";
import { hashToken } from "@/lib/auth/crypto";
import { SESSION_COOKIE, clearSessionCookie } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

/**
 * Çıkış: oturum DB kaydını siler + çerezi temizler, ardından giriş sayfasına yönlendirir.
 * (Eski sürüm yalnızca redirect ediyordu — çerez ve oturum hayatta kalıyordu.)
 */
export async function GET(req: Request) {
  try {
    const store = await cookies();
    const token = store.get(SESSION_COOKIE)?.value;
    if (token) await authDb.deleteSession(hashToken(token));
  } catch {
    /* DB hatası çıkışı engellemesin */
  }
  const res = NextResponse.redirect(new URL("/giris", req.url));
  clearSessionCookie(res);
  return res;
}