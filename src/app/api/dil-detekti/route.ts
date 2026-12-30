import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/**
 * AKILLI DIL TESPİTİ — IP ÜLKE SINYALİ (talimat PHASE 2/3/8)
 * ============================================================
 * Kaynak: VERCEL'İN YERİŞEK HEADER'I (`x-vercel-ip-country`) — ücretsiz,
 * anahtar gerektirmez, harici servis/üçüncü taraf API YOKTUR (PHASE 8:
 * "Prefer an appropriate existing infrastructure if available").
 *
 * İlkeler (PHASE 8/9):
 *  - Kesinlikle ZORUNLU değildir: header yoksa (yerel geliştirme, başka host,
 *    VPN/bilinmeyen IP) null döner → zincir tarayıcı diline/English'e düşer.
 *  - Hassas konum DEĞİL, yalnızca ülke kodu (ISO 3166-1 alpha-2) döner;
 *    sunucu tarafında SAKLANMAZ, kullanıcı kimliğine işlenmez.
 *  - İstemci yalnızca kayıtlı dil tercihi YOKSA ve tarayıcı dili desteklenmiyorsa
 *    çağrılır (gereksiz istek yok; sonuç istemcide kalıcılaştırılır).
 *  - Cache: yanıt `no-store` değil — kısa ömürlü cache header'ı ile CDN/istemci
 *    tarafında tekrar istek yükünü azaltır.
 */
export async function GET(req: Request) {
  const kod = String(req.headers.get("x-vercel-ip-country") || "").trim().toUpperCase();
  const gecerli = /^[A-Z]{2}$/.test(kod) ? kod : null;
  return NextResponse.json(
    { country: gecerli },
    { headers: { "Cache-Control": "public, max-age=3600, stale-while-revalidate=86400" } }
  );
}