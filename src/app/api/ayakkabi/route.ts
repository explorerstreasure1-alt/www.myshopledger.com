import { NextResponse } from "next/server";
import { parseSayi } from "@/lib/format";
import { resolveDb } from "@/lib/tenant";

export const dynamic = "force-dynamic";

/**
 * AYAKKABI TAMİRİ İŞ KAYITLARI — kullanıcı başına izole (resolveDb gate + user_id filtresi).
 * GET ?q=...&durum=...  → liste
 * POST { musteriId, ayakkabiTur, ... } → yeni iş kaydı
 */
export async function GET(request: Request) {
  const { db, gate } = await resolveDb();
  if (gate) return gate;
  const { searchParams } = new URL(request.url);
  const q = searchParams.get("q") ?? undefined;
  const durum = searchParams.get("durum") ?? undefined;
  const liste = await db!.listAyakkabi({ q, durum });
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
    const is = await db!.createAyakkabi({
      musteriId,
      ayakkabiTur: body.ayakkabiTur as string | undefined,
      marka: body.marka as string | undefined,
      islem: body.islem as string | undefined,
      aciklama: body.aciklama as string | undefined,
      iscilikUcreti: sayi(body.iscilikUcreti),
      malzemeUcreti: sayi(body.malzemeUcreti),
      odenen: sayi(body.odenen),
      durum: body.durum as never,
      not: body.not as string | undefined,
      kabulTarihi: body.kabulTarihi as string | undefined,
      teslimTarihi: (body.teslimTarihi as string | null | undefined) ?? undefined,
    });
    return NextResponse.json({ ok: true, is }, { status: 201 });
  } catch (e) {
    if ((e as Error)?.message === "musteri_not_found") {
      return NextResponse.json({ error: "musteri_not_found" }, { status: 400 });
    }
    console.error("[api/ayakkabi] POST:", e);
    return NextResponse.json({ error: "server_error" }, { status: 500 });
  }
}
