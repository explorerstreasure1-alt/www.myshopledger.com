import { NextResponse } from "next/server";
import { KATEGORILER, KATEGORI_ESKI, type Kategori, type OdemeTipi } from "@/lib/types";
import { toISODate } from "@/lib/format";
import { resolveDb } from "@/lib/tenant";

export const dynamic = "force-dynamic";

export async function GET() {
  const { db, gate } = await resolveDb();
  if (gate) return gate;
  const kayitlar = await db.listKayitlar();
  return NextResponse.json({ kayitlar });
}

/** Açıklama uzunluk tavanı: meşru kullanımda aşmaz; şişkin payload/depocu engeli. */
const MAKS_ACIKLAMA = 500;
/** Tutar tavanı: numeric(14,2) kolonunun taşıyabileceği üst sınır (+1 kuruş pay). */
const MAKS_TUTAR = 999_999_999_999.99;

export async function POST(request: Request) {
  const { db, gate } = await resolveDb();
  if (gate) return gate;
  const body = (await request.json()) as Record<string, unknown>;
  const kategoriRaw = String(body.kategori || "Other");
  const kategori = (KATEGORILER as readonly string[]).includes(kategoriRaw)
    ? (kategoriRaw as Kategori)
    : ((KATEGORI_ESKI[kategoriRaw] ?? "Other") as Kategori);
  // FIX #5 (BUG-005): Clamp negatives to 0 at API boundary instead of passing raw Number() through.
  // createKayit clamps downstream, but API should reject invalid input early.
  const gelirRaw = Number(body.gelir);
  const giderRaw = Number(body.gider);
  const gelir = Number.isFinite(gelirRaw) ? Math.min(Math.max(0, gelirRaw), MAKS_TUTAR) : 0;
  const gider = Number.isFinite(giderRaw) ? Math.min(Math.max(0, giderRaw), MAKS_TUTAR) : 0;
  // Tarih: ISO biçimi zorunlu (verilmezse bugün). Geçersiz biçim reddedilir —
  // veri katmanındaki gecerliTarih (2000–2100) korumasına ek erken sınır.
  const tarihHam = body.tarih ? String(body.tarih) : toISODate();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(tarihHam)) {
    return NextResponse.json({ error: "invalid-date" }, { status: 400 });
  }
  const kayit = await db.createKayit({
    tarih: tarihHam,
    aciklama: String(body.aciklama || "").slice(0, MAKS_ACIKLAMA),
    kategori,
    gelir,
    gider,
    odemeTipi: body.odemeTipi === "Kart" ? "Kart" : body.odemeTipi === "Havale" ? "Havale" : ("Nakit" as OdemeTipi),
  });
  return NextResponse.json({ kayit });
}
