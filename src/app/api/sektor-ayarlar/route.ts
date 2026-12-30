import { NextResponse } from "next/server";
import { resolveSectorDb, SectorMigrationGerekli } from "@/lib/sector-data";

export const dynamic = "force-dynamic";

/** İşletmeye özel sektör ayarları: WhatsApp şablonları vb. (mevcut ayarlar akışına dokunmaz). */
export async function GET() {
  const { sector, gate } = await resolveSectorDb();
  if (gate) return gate;
  try {
    const waSablonler = await sector.getWaSablonler();
    return NextResponse.json({ waSablonler });
  } catch (e) {
    if (e instanceof SectorMigrationGerekli) {
      return NextResponse.json({ error: "migration-gerekli", tablo: e.message.split(":")[1] || "" }, { status: 503 });
    }
    return NextResponse.json({ waSablonler: {} });
  }
}

/** Şablon haritasını kaydet: { waSablonler: { servis_kabul: "...", ... } } */
export async function PUT(request: Request) {
  const { sector, gate } = await resolveSectorDb();
  if (gate) return gate;
  try {
    const body = (await request.json()) as Record<string, unknown>;
    const ham = (body.waSablonler && typeof body.waSablonler === "object" ? body.waSablonler : {}) as Record<string, unknown>;
    const temiz: Record<string, string> = {};
    for (const [k, v] of Object.entries(ham)) {
      const s = String(v ?? "").slice(0, 500);
      if (s.trim()) temiz[String(k).slice(0, 40)] = s;
    }
    const sonuc = await sector.setWaSablonler(temiz);
    return NextResponse.json({ waSablonler: sonuc });
  } catch (e) {
    if (e instanceof SectorMigrationGerekli) {
      return NextResponse.json({ error: "migration-gerekli", tablo: e.message.split(":")[1] || "" }, { status: 503 });
    }
    const msg = String((e as { message?: string })?.message || e);
    return NextResponse.json({ error: msg.slice(0, 300) }, { status: 500 });
  }
}
