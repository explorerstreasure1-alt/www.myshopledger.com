import { NextResponse, type NextRequest } from "next/server";

/**
 * Hafif edge kontrolü: yalnızca oturum ÇEREZİNİN VARLIĞINA bakar (DB sorgusu edge'de çalışmaz).
 * Asıl yetki doğrulaması sayfa/route'larda DB ile yapılır (src/app/app/page.tsx, src/app/admin/page.tsx,
 * src/lib/auth/guard.ts, src/lib/tenant.ts). Buradaki kontrol, oturumu olmayanları hızlıca girişe yönlendirir.
 *
 * ÇOK KULLANICILI SaaS: çok kullanıcılı akışta oturum ZORUNLUDUR — eski "DATABASE_URL yoksa
 * kontrolü atla (yerel masaüstü modu)" muafiyeti KALDIRILDI. Oturumu olmayan hiçbir kullanıcı
 * /app, /admin, /hesabim veya /secim'e giremez (Canva gibi: önce hesap, sonra panel).
 */
export async function middleware(req: NextRequest) {
  const hasSession = Boolean(req.cookies.get("tailor_session")?.value);
  if (hasSession) return NextResponse.next();

  const { pathname } = req.nextUrl;
  const loginUrl = new URL("/giris", req.url);
  loginUrl.searchParams.set("next", pathname);
  return NextResponse.redirect(loginUrl);
}

export const config = {
  matcher: ["/app", "/app/:path*", "/admin", "/admin/:path*", "/hesabim", "/secim"],
};
