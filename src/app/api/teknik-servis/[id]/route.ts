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
  const is = await db!.getTeknikServis(id);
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
    const is = await db!.updateTeknikServis(id, {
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
      teslimTarihi: body.teslimTarihi === null ? null : (body.teslimTarihi as string | undefined),
    });
    if (!is) return NextResponse.json({ error: "not_found" }, { status: 404 });
    return NextResponse.json({ ok: true, is });
  } catch (e) {
    console.error("[api/teknik-servis/id] PATCH:", e);
    return NextResponse.json({ error: "server_error" }, { status: 500 });
  }
}

export async function DELETE(_request: Request, ctx: RouteContext) {
  const { db, gate } = await resolveDb();
  if (gate) return gate;
  const { id } = await ctx.params;
  const ok = await db!.deleteTeknikServis(id);
  if (!ok) return NextResponse.json({ error: "not_found" }, { status: 404 });
  return NextResponse.json({ ok: true });
}
