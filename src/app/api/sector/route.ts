import { NextResponse } from "next/server";
import { resolveUser } from "@/lib/tenant";
import { authDb } from "@/lib/auth/db";
import { SECTORS, isSector } from "@/lib/types";

export const dynamic = "force-dynamic";

/**
 * SEKTÖR (işletme faaliyet alanı) API'si.
 * GET  → kullanıcının mevcut sektörü (null = henüz seçilmedi)
 * POST → { sector } ile sektörü kaydeder. Yalnızca kendi hesabına yazar
 *        (userId OTURUMDAN alınır; istemci iddiasına güvenilmez).
 *
 * Sektör değiştirmek verileri SİLMEZ: eski sektöre ait iş kayıtları veritabanında
 * korunur, kullanıcı geri döndüğünde kayıtları yeniden görünür (bkz. user-data.ts).
 */
export async function GET() {
  const { user, gate } = await resolveUser();
  if (gate) return gate;
  return NextResponse.json({ ok: true, sector: user!.sector ?? null });
}

export async function POST(req: Request) {
  const { user, gate } = await resolveUser();
  if (gate) return gate;
  try {
    const body = (await req.json().catch(() => ({}))) as { sector?: unknown };
    if (!isSector(body.sector)) {
      return NextResponse.json(
        { ok: false, error: "invalid_sector", valid: SECTORS },
        { status: 400 }
      );
    }
    await authDb.updateUser(user!.id, { sector: body.sector });
    return NextResponse.json({ ok: true, sector: body.sector });
  } catch (err) {
    console.error("[api/sector] hata:", err);
    return NextResponse.json({ ok: false, error: "server_error" }, { status: 500 });
  }
}
