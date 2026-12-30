import { NextResponse } from "next/server";
import { resolveSectorDb, SectorMigrationGerekli } from "@/lib/sector-data";
import { SERVIS_DURUMLARI, type ServisGirdi, type ServisOdemeTipi } from "@/lib/sector";

export const dynamic = "force-dynamic";

function hataCevap(e: unknown): NextResponse {
  if (e instanceof SectorMigrationGerekli) {
    return NextResponse.json({ error: "migration-gerekli", tablo: e.message.split(":")[1] || "" }, { status: 503 });
  }
  const msg = String((e as { message?: string })?.message || e);
  return NextResponse.json({ error: msg.slice(0, 300) }, { status: 500 });
}

/** Servis detayı + durum geçmişi. */
export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { sector, gate } = await resolveSectorDb();
  if (gate) return gate;
  const { id } = await params;
  try {
    const servis = await sector.getServis(id);
    if (!servis) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json({ servis });
  } catch (e) {
    return hataCevap(e);
  }
}

/** Servis alanlarını güncelle (durum burada DEĞİŞTİRİLMEZ — /durum rotası kullanılır). */
export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { sector, gate } = await resolveSectorDb();
  if (gate) return gate;
  const { id } = await params;
  try {
    const body = (await request.json()) as Record<string, unknown>;
    const patch: Partial<ServisGirdi> = {};
    const metinAlanlari: Array<[keyof typeof body, keyof ServisGirdi, number]> = [
      ["arizaBildirim", "arizaBildirim", 500],
      ["arizaAciklama", "arizaAciklama", 1000],
      ["incelemeSonucu", "incelemeSonucu", 1000],
      ["yapilacakIslem", "yapilacakIslem", 500],
      ["yedekParcalar", "yedekParcalar", 500],
      ["ekranDurumu", "ekranDurumu", 200],
      ["kasaDurumu", "kasaDurumu", 200],
      ["hasarAciklama", "hasarAciklama", 500],
      ["aksesuarlar", "aksesuarlar", 300],
      ["marka", "marka", 60],
      ["model", "model", 80],
      ["renk", "renk", 40],
      ["imei", "imei", 40],
      ["seriNo", "seriNo", 60],
      ["cihazTuru", "cihazTuru", 40],
      ["musteriAd", "musteriAd", 60],
      ["musteriSoyad", "musteriSoyad", 60],
      ["musteriTelefon", "musteriTelefon", 30],
    ];
    for (const [kaynak, hedef, max] of metinAlanlari) {
      if (typeof body[kaynak] === "string") patch[hedef] = String(body[kaynak]).slice(0, max) as never;
    }
    if (body.iscilikUcreti != null) patch.iscilikUcreti = Math.max(0, Number(body.iscilikUcreti) || 0);
    if (body.parcaMaliyeti != null) patch.parcaMaliyeti = Math.max(0, Number(body.parcaMaliyeti) || 0);
    if (body.kapora != null) patch.kapora = Math.max(0, Number(body.kapora) || 0);
    if (body.garantiAy != null) patch.garantiAy = Math.max(0, Math.min(120, Math.round(Number(body.garantiAy) || 0)));
    if (typeof body.tahminiTeslim === "string" && /^\d{4}-\d{2}-\d{2}$/.test(body.tahminiTeslim)) patch.tahminiTeslim = body.tahminiTeslim;
    if (body.aciliyorMu !== undefined) patch.aciliyorMu = body.aciliyorMu === true || body.aciliyorMu === "true";
    if (body.odemeTipi === "Kart" || body.odemeTipi === "Nakit" || body.odemeTipi === "Havale") patch.odemeTipi = body.odemeTipi as ServisOdemeTipi;
    // Durum yalnızca /durim rotasından (tarihçeli) değişir; burada yok sayılır.
    void SERVIS_DURUMLARI;
    const servis = await sector.updateServis(id, patch);
    if (!servis) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json({ servis });
  } catch (e) {
    return hataCevap(e);
  }
}

/** Servis kaydını sil (durum geçmişiyle birlikte). */
export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { sector, gate } = await resolveSectorDb();
  if (gate) return gate;
  const { id } = await params;
  try {
    const ok = await sector.deleteServis(id);
    if (!ok) return NextResponse.json({ error: "Not found" }, { status: 404 });
    return NextResponse.json({ ok: true });
  } catch (e) {
    return hataCevap(e);
  }
}
