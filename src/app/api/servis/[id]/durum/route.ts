import { NextResponse } from "next/server";
import { resolveSectorDb, SectorMigrationGerekli } from "@/lib/sector-data";
import { SERVIS_DURUMLARI, type ServisDurum } from "@/lib/sector";

export const dynamic = "force-dynamic";

/** Servis durumunu değiştir — her değişiklik tarih/saat ile geçmişe yazılır. */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { sector, gate } = await resolveSectorDb();
  if (gate) return gate;
  const { id } = await params;
  try {
    const body = (await request.json()) as Record<string, unknown>;
    const durum = String(body.durum || "");
    if (!(SERVIS_DURUMLARI as readonly string[]).includes(durum)) {
      return NextResponse.json({ error: "gecersiz-durum" }, { status: 400 });
    }
    const servis = await sector.updateServisDurum(id, durum as ServisDurum);
    if (!servis) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json({ servis });
  } catch (e) {
    if (e instanceof SectorMigrationGerekli) {
      return NextResponse.json({ error: "migration-gerekli", tablo: e.message.split(":")[1] || "" }, { status: 503 });
    }
    const msg = String((e as { message?: string })?.message || e);
    return NextResponse.json({ error: msg.slice(0, 300) }, { status: 500 });
  }
}
