import { NextResponse } from "next/server";
import { parseSayi } from "@/lib/format";
import { resolveDb } from "@/lib/tenant";

export const dynamic = "force-dynamic";

type RouteContext = { params: Promise<{ id: string }> };

/** Tek iş kaydı — YALNIZCA oturum sahibinin kaydı (başkasının id'si 404). */
export async function GET(_request: Request, ctx: RouteContext) {
  const { db, gate } = await resolveDb();
  if (gate) return gate;
  const { id } = await ctx.params;
  const is = await db!.getAyakkabi(id);
  if (!is) return NextResponse.json({ error: "not_found" }, { status: 404 });
  return NextResponse.json({ is });
}

export async function PATCH(request: Request, ctx: RouteContext) {
  const { db, gate } = await resolveDb();
  if (gate) return gate;
  const { id } = await ctx.params;
  try {
    const body = (await request.json()) as Record<string, unknown>;
    // GLOBAL: ondalık virgül/binlik ayraç/Arap rakamları desteği (parseSayi)
    const sayi = (v: unknown) =>
      v == null || v === "" ? undefined : (parseSayi(v as string | number | null | undefined) ?? 0);
    const is = await db!.updateAyakkabi(id, {
      ayakkabiTur: body.ayakkabiTur as string | undefined,
      marka: body.marka as string | undefined,
      islem: body.islem as string | undefined,
      aciklama: body.aciklama as string | undefined,
      iscilikUcreti: sayi(body.iscilikUcreti),
      malzemeUcreti: sayi(body.malzemeUcreti),
      odenen: sayi(body.odenen),
      durum: body.durum as never,
      not: body.not as string | undefined,
      teslimTarihi: body.teslimTarihi === null ? null : (body.teslimTarihi as string | undefined),
    });
    if (!is) return NextResponse.json({ error: "not_found" }, { status: 404 });
    return NextResponse.json({ ok: true, is });
  } catch (e) {
    console.error("[api/ayakkabi/id] PATCH:", e);
    return NextResponse.json({ error: "server_error" }, { status: 500 });
  }
}

export async function DELETE(_request: Request, ctx: RouteContext) {
  const { db, gate } = await resolveDb();
  if (gate) return gate;
  const { id } = await ctx.params;
  const ok = await db!.deleteAyakkabi(id);
  if (!ok) return NextResponse.json({ error: "not_found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
