import { NextResponse } from "next/server";
import { resolveSectorDb, SectorMigrationGerekli } from "@/lib/sector-data";
import { KT_PARCA_DURUMLARI, KT_SIPARIS_DURUMLARI, type KtParcaDurum, type KtSiparisDurum } from "@/lib/sector";

export const dynamic = "force-dynamic";

function hataCevap(e: unknown): NextResponse {
  if (e instanceof SectorMigrationGerekli) {
    return NextResponse.json({ error: "migration-gerekli", tablo: e.message.split(":")[1] || "" }, { status: 503 });
  }
  const msg = String((e as { message?: string })?.message || e);
  return NextResponse.json({ error: msg.slice(0, 300) }, { status: 500 });
}

/** Sipariş detayı (parçalar + toplam). */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { sector, gate } = await resolveSectorDb();
  if (gate) return gate;
  const { id } = await params;
  try {
    const siparis = await sector.getKtSiparis(id);
    if (!siparis) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json({ siparis });
  } catch (e) {
    return hataCevap(e);
  }
}

/**
 * Sipariş güncelle: genel alanlar + durum.
 * Body: { alanlar..., durum?, parcaDurum?: { parcaId, durum } }
 */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { sector, gate } = await resolveSectorDb();
  if (gate) return gate;
  const { id } = await params;
  try {
    const body = (await request.json()) as Record<string, unknown>;

    // Parça durumu (her parçanın durumu ayrı takip edilir).
    const pd = body.parcaDurum as Record<string, unknown> | undefined;
    if (pd && typeof pd.parcaId === "string") {
      const durum = String(pd.durum || "");
      if (!(KT_PARCA_DURUMLARI as string[]).includes(durum)) {
        return NextResponse.json({ error: "gecersiz-parca-durumu" }, { status: 400 });
      }
      const ok = await sector.updateKtParcaDurum(id, pd.parcaId, durum as KtParcaDurum);
      if (!ok) return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    const patch: Partial<{ musteriAd: string; musteriTelefon: string; teslimTarihi: string | null; not: string; durum: KtSiparisDurum }> = {};
    if (typeof body.musteriAd === "string") patch.musteriAd = body.musteriAd.slice(0, 60);
    if (typeof body.musteriTelefon === "string") patch.musteriTelefon = body.musteriTelefon.slice(0, 30);
    if (typeof body.teslimTarihi === "string") patch.teslimTarihi = body.teslimTarihi;
    if (typeof body.not === "string") patch.not = body.not.slice(0, 500);
    if (typeof body.durum === "string" && (KT_SIPARIS_DURUMLARI as string[]).includes(body.durum)) {
      patch.durum = body.durum as KtSiparisDurum;
    }
    if (Object.keys(patch).length) {
      const guncel = await sector.updateKtSiparis(id, patch);
      if (!guncel && !pd) return NextResponse.json({ error: "Not found" }, { status: 404 });
    }

    const siparis = await sector.getKtSiparis(id);
    if (!siparis) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json({ siparis });
  } catch (e) {
    return hataCevap(e);
  }
}

/** Siparişi sil (parçalarıyla birlikte). */
export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { sector, gate } = await resolveSectorDb();
  if (gate) return gate;
  const { id } = await params;
  try {
    const ok = await sector.deleteKtSiparis(id);
    if (!ok) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return hataCevap(e);
  }
}
