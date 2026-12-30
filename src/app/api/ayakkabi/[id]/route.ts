import { NextResponse } from "next/server";
import { resolveSectorDb, SectorMigrationGerekli } from "@/lib/sector-data";
import { AYAKKABI_DURUMLARI, type AyakkabiDurum, type AyakkabiGirdi } from "@/lib/sector";

export const dynamic = "force-dynamic";

function hataCevap(e: unknown): NextResponse {
  if (e instanceof SectorMigrationGerekli) {
    return NextResponse.json({ error: "migration-gerekli", tablo: e.message.split(":")[1] || "" }, { status: 503 });
  }
  const msg = String((e as { message?: string })?.message || e);
  return NextResponse.json({ error: msg.slice(0, 300) }, { status: 500 });
}

/** Ayakkabı işini güncelle (alanlar + durum). */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { sector, gate } = await resolveSectorDb();
  if (gate) return gate;
  const { id } = await params;
  try {
    const body = (await request.json()) as Record<string, unknown>;
    const patch: Partial<AyakkabiGirdi> = {};
    if (typeof body.marka === "string") patch.marka = body.marka.slice(0, 60);
    if (typeof body.model === "string") patch.model = body.model.slice(0, 80);
    if (typeof body.tur === "string") patch.tur = body.tur.slice(0, 40);
    if (Array.isArray(body.islemler)) {
      patch.islemler = body.islemler.map((x) => String(x)).slice(0, 12);
    }
    if (typeof body.malzeme === "string") patch.malzeme = body.malzeme.slice(0, 300);
    if (body.malzemeMaliyeti != null) patch.malzemeMaliyeti = Math.max(0, Number(body.malzemeMaliyeti) || 0);
    if (body.iscilikUcreti != null) patch.iscilikUcreti = Math.max(0, Number(body.iscilikUcreti) || 0);
    if (typeof body.teslimTarihi === "string") patch.teslimTarihi = body.teslimTarihi;
    if (typeof body.not === "string") patch.not = body.not.slice(0, 500);
    if (typeof body.durum === "string" && (AYAKKABI_DURUMLARI as string[]).includes(body.durum)) {
      patch.durum = body.durum as AyakkabiDurum;
    }
    if (typeof body.musteriAd === "string") patch.musteriAd = body.musteriAd.slice(0, 60);
    if (typeof body.musteriTelefon === "string") patch.musteriTelefon = body.musteriTelefon.slice(0, 30);
    const is = await sector.updateAyakkabi(id, patch);
    if (!is) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json({ is });
  } catch (e) {
    return hataCevap(e);
  }
}

/** Ayakkabı işini sil. */
export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { sector, gate } = await resolveSectorDb();
  if (gate) return gate;
  const { id } = await params;
  try {
    const ok = await sector.deleteAyakkabi(id);
    if (!ok) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return hataCevap(e);
  }
}
