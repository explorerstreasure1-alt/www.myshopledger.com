import { NextResponse } from "next/server";
import { hasDatabase } from "@/db";
import { getSession, type SessionInfo } from "./session";
import { isAdmin } from "./admin";

export type AuthedUser = SessionInfo & { isAdmin: boolean };

/** Auth altyapısı yapılandırılmış mı? (DATABASE_URL yoksa auth devre dışı — yerel mod) */
export function authConfigured(): boolean {
  return hasDatabase;
}

/** Auth yapılandırılmamışsa 503 döner, yapılandırılmışsa null. Rotaların başında kullanılır. */
export function authUnavailable(): NextResponse | null {
  if (authConfigured()) return null;
  return NextResponse.json(
    { error: "auth_not_configured", message: "Kimlik doğrulama yapılandırılmamış (DATABASE_URL eksik)." },
    { status: 503 }
  );
}

/**
 * Basit CSRF koruması: Origin başlığı varsa ve istek hedefiyle (Host) eşleşmiyorsa reddet.
 * Tarayıcılar same-origin POST/PUT/PATCH/DELETE isteklerinde Origin gönderir;
 * olmayan istekler (curl, sunucu çağrıları) Origin taşımaz — onlar SameSite=Lax ile korunur.
 */
export function originAllowed(req: Request): boolean {
  const origin = req.headers.get("origin");
  if (!origin || origin === "null") return true; // Origin yoksa SameSite koruyor
  try {
    const host = req.headers.get("host");
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

/** Oturumu doğrular; geçersizse 401 yanıt döner. Kullanım: const g = await requireAuth(req); if (g instanceof NextResponse) return g; */
export async function requireAuth(req: Request): Promise<AuthedUser | NextResponse> {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  return { ...session, isAdmin: session.role === "admin" && isAdmin(session.email) };
}

/** Yönetici yetkisi: DB rolü 'admin' VE e-posta ADMIN_EMAIL ile eşleşmeli (çift kontrol). */
export async function requireAdmin(req: Request): Promise<AuthedUser | NextResponse> {
  const user = await requireAuth(req);
  if (user instanceof NextResponse) return user;
  if (!(user.role === "admin" && isAdmin(user.email))) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  return user;
}

/** İstekten IP adresi (Vercel/proxy arkasında x-forwarded-for). */
export function clientIp(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for");
  if (fwd) return fwd.split(",")[0].trim();
  return req.headers.get("x-real-ip") || "unknown";
}

/** İstekten user-agent. */
export function clientUa(req: Request): string {
  return req.headers.get("user-agent") || "unknown";
}