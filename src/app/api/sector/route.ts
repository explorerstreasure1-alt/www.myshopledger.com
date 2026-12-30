import { NextResponse } from "next/server";
import { resolveSectorDb } from "@/lib/sector-data";
import { sektorMu } from "@/lib/sector";

export const dynamic = "force-dynamic";

/** Mevcut sektör (yoksa null → ilk girişte seçim ekranı). */
export async function GET() {
  const { sector, gate } = await resolveSectorDb();
  if (gate) return gate;
  const sektor = await sector.getSektor();
  return NextResponse.json({ sektor });
}

/** Sektör seçimini kaydet (bir kez seçilir; sonraki girişlerde sorulmaz). */
export async function POST(request: Request) {
  const { sector, gate } = await resolveSectorDb();
  if (gate) return gate;
  try {
    const body = (await request.json()) as Record<string, unknown>;
    const istenen = String(body.sektor || "");
    if (!sektorMu(istenen)) {
      return NextResponse.json({ error: "gecersiz-sektor" }, { status: 400 });
    }
    const sektor = await sector.setSektor(istenen);
    return NextResponse.json({ sektor });
  } catch (e) {
    const msg = String((e as Error)?.message || e);
    return NextResponse.json({ error: msg.slice(0, 200) }, { status: 500 });
  }
}
