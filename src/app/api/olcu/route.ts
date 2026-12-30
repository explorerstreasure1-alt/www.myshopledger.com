import { NextResponse } from "next/server";
import { resolveSectorDb, SectorMigrationGerekli } from "@/lib/sector-data";

export const dynamic = "force-dynamic";

function hataCevap(e: unknown): NextResponse {
  if (e instanceof SectorMigrationGerekli) {
    return NextResponse.json({ error: "migration-gerekli", tablo: e.message.split(":")[1] || "" }, { status: 503 });
  }
  const msg = String((e as { message?: string })?.message || e);
  return NextResponse.json({ error: msg.slice(0, 300) }, { status: 500 });
}

/** Ölçü geçmişi (musteriId verilirse o müşterinin; append-only — eski kayıtlar korunur). */
export async function GET(request: Request) {
  const { sector, gate } = await resolveSectorDb();
  if (gate) return gate;
  const { searchParams } = new URL(request.url);
  const musteriId = searchParams.get("musteriId") || undefined;
  try {
    const olculer = await sector.listOlcu(musteriId);
    return NextResponse.json({ olculer });
  } catch (e) {
    return hataCevap(e);
  }
}

/** Yeni ölçü kaydı (geçmiş asla ezilmez; her kayıt kendi tarihiyle saklanır). */
export async function POST(request: Request) {
  const { sector, gate } = await resolveSectorDb();
  if (gate) return gate;
  try {
    const body = (await request.json()) as Record<string, unknown>;
    const musteriId = String(body.musteriId || "").trim();
    if (!musteriId) return NextResponse.json({ error: "musteri-gerekli" }, { status: 400 });
    const n = (v: unknown) => (v === null || v === undefined || v === "" ? null : Math.max(0, Number(v) || 0));
    const kayit = await sector.createOlcu({
      musteriId,
      tarih: typeof body.tarih === "string" ? body.tarih : undefined,
      boy: n(body.boy),
      bel: n(body.bel),
      gogus: n(body.gogus),
      omuz: n(body.omuz),
      kol: n(body.kol),
      paca: n(body.paca),
      digerOlculer: String(body.digerOlculer || ""),
      kiyafetTuru: String(body.kiyafetTuru || ""),
      yapilacakIslem: String(body.yapilacakIslem || ""),
      provaTarihi: typeof body.provaTarihi === "string" ? body.provaTarihi : null,
      teslimTarihi: typeof body.teslimTarihi === "string" ? body.teslimTarihi : null,
      iscilikUcreti: Number(body.iscilikUcreti) || 0,
      malzemeMaliyeti: Number(body.malzemeMaliyeti) || 0,
    });
    return NextResponse.json({ olcu: kayit }, { status: 201 });
  } catch (e) {
    return hataCevap(e);
  }
}
