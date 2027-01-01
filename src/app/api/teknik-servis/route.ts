import { NextResponse } from "next/server";
import { parseSayi } from "@/lib/format";
import { resolveDb } from "@/lib/tenant";

export const dynamic = "force-dynamic";

/**
 * TEKNİK SERVİS İŞ KAYITLARI — kullanıcı başına izole (resolveDb gate + user_id filtresi).
 * GET ?q=...&durum=...  → liste
 * POST { musteriId, cihazMarka, ... } → yeni iş kaydı
 */
export async function GET(request: Request) {
  const { db, gate } = await resolveDb();
  if (gate) return gate;
  const { searchParams } = new URL(request.url);
  const q = searchParams.get("q") ?? undefined;
  const durum = searchParams.get("durum") ?? undefined;
  const liste = await db!.listTeknikServis({ q, durum });
  return NextResponse.json({ isler: liste });
}

export async function POST(request: Request) {
  const { db, gate } = await resolveDb();
  if (gate) return gate;
  try {
    const body = (await request.json()) as Record<string, unknown>;
    const musteriId = String(body.musteriId || "").trim();
    if (!musteriId) {
      return NextResponse.json({ error: "musteri_required" }, { status: 400 });
    }
    // GLOBAL: "500,50" (tr/de ondalık virgül), "1.250,75", Arap rakamları — parseSayi çözer
    const sayi = (v: unknown) =>
      v == null || v === "" ? undefined : (parseSayi(v as string | number | null | undefined) ?? 0);
    const is = await db!.createTeknikServis({
      musteriId,
      cihazMarka: body.cihazMarka as string | undefined,
      cihazModel: body.cihazModel as string | undefined,
      cihazRengi: body.cihazRengi as string | undefined,
      aksesuar: body.aksesuar as string | undefined,
      seriNo: body.seriNo as string | undefined,
      arizaBildirim: body.arizaBildirim as string | undefined,
      arizaTespit: body.arizaTespit as string | undefined,
      yapilacakIslem: body.yapilacakIslem as string | undefined,
      parcalar: Array.isArray(body.parcalar) ? (body.parcalar as never[]) : undefined,
      iscilikUcreti: sayi(body.iscilikUcreti),
      malzemeUcreti: sayi(body.malzemeUcreti),
      kapora: sayi(body.kapora),
      durum: body.durum as never,
      garantiGun: sayi(body.garantiGun),
      garantiNot: body.garantiNot as string | undefined,
      not: body.not as string | undefined,
      kabulTarihi: body.kabulTarihi as string | undefined,
      teslimTarihi: (body.teslimTarihi as string | null | undefined) ?? undefined,
    });
    return NextResponse.json({ ok: true, is }, { status: 201 });
  } catch (e) {
    if ((e as Error)?.message === "musteri_not_found") {
      return NextResponse.json({ error: "musteri_not_found" }, { status: 400 });
    }
    console.error("[api/teknik-servis] POST:", e);
    return NextResponse.json({ error: "server_error" }, { status: 500 });
  }
}
