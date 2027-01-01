import { NextResponse } from "next/server";
import { KATEGORILER, type Kategori, type KayitGirdi } from "@/lib/types";
import { resolveDb } from "@/lib/tenant";

export const dynamic = "force-dynamic";

/** POST rotasıyla aynı sınırlar (bkz. src/app/api/kayitlar/route.ts). */
const MAKS_ACIKLAMA = 500;
const MAKS_TUTAR = 999_999_999_999.99;

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { db, gate } = await resolveDb();
  if (gate) return gate;
  const { id } = await params;
  const body = (await request.json()) as Record<string, unknown>;
  const patch: Partial<KayitGirdi> = {};
  // FIX #26 (BUG-026): Validate date format before passing to patch — invalid dates were silently accepted.
  if (typeof body.tarih === "string") {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(body.tarih)) {
      return NextResponse.json({ error: "invalid-date" }, { status: 400 });
    }
    patch.tarih = body.tarih;
  }
  if (typeof body.aciklama === "string") patch.aciklama = body.aciklama.slice(0, MAKS_ACIKLAMA);
  if (typeof body.kategori === "string" && (KATEGORILER as readonly string[]).includes(body.kategori)) {
    patch.kategori = body.kategori as Kategori;
  }
  // FIX #5 (BUG-005): Clamp negatives to 0 at API boundary.
  if (body.gelir != null) {
    const v = Number(body.gelir);
    patch.gelir = Number.isFinite(v) ? Math.min(Math.max(0, v), MAKS_TUTAR) : 0;
  }
  if (body.gider != null) {
    const v = Number(body.gider);
    patch.gider = Number.isFinite(v) ? Math.min(Math.max(0, v), MAKS_TUTAR) : 0;
  }
  if (body.odemeTipi === "Kart" || body.odemeTipi === "Nakit" || body.odemeTipi === "Havale") patch.odemeTipi = body.odemeTipi;
  const kayit = await db.updateKayit(id, patch);
  if (!kayit) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ kayit });
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { db, gate } = await resolveDb();
  if (gate) return gate;
  const { id } = await params;
  const ok = await db.deleteKayit(id);
  if (!ok) return NextResponse.json({ error: "Not found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
