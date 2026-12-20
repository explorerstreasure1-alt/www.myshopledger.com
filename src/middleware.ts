import { NextResponse, type NextRequest } from "next/server";

/**
 * Hafif edge kontrolü: yalnızca oturum ÇEREZİNİN VARLIĞINA bakar (DB sorgusu edge'de çalışmaz).
 * Asıl yetki doğrulaması sayfa/route'larda DB ile yapılır (src/app/app/page.tsx, src/app/admin/page.tsx,
 * src/lib/auth/guard.ts). Buradaki kontrol, oturumu olmayanları hızlıca girişe yönlendirir.
 *
 * ÖNEMLİ: DATABASE_URL yapılandırılmamışsa (yerel masaüstü modu) kontrol ATLANIR —
 * mevcut çalışan uygulama bozulmaz. Auth yalnızca Neon yapılandırıldığında devreye girer.
 */
export async function middleware(req: NextRequest) {
  if (!process.env.DATABASE_URL) return NextResponse.next();

  const hasSession = Boolean(req.cookies.get("tailor_session")?.value);
  if (hasSession) return NextResponse.next();

  const { pathname } = req.nextUrl;
  const loginUrl = new URL("/giris", req.url);
  loginUrl.searchParams.set("next", pathname);
  return NextResponse.redirect(loginUrl);
}

export const config = {
  matcher: ["/app", "/app/:path*", "/admin", "/admin/:path*"],
};