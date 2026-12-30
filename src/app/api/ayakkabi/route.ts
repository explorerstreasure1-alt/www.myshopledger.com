import { NextResponse } from "next/server";
import { resolveDb } from "@/lib/tenant";
import { resolveSectorDb, SectorMigrationGerekli } from "@/lib/sector-data";
import { AYAKKABI_ISLEMLERI, type AyakkabiGirdi } from "@/lib/sector";

export const dynamic = "force-dynamic";

function hataCevap(e: unknown): NextResponse {
  if (e instanceof SectorMigrationGerekli) {
    return NextResponse.json({ error: "migration-gerekli", tablo: e.message.split(":")[1] || "" }, { status: 503 });
  }
  const msg = String((e as { message?: string })?.message || e);
  return NextResponse.json({ error: msg.slice(0, 300) }, { status: 500 });
}

/** Ayakkabı işleri listesi + marka/model önerileri. */
export async function GET() {
  const { sector, gate } = await resolveSectorDb();
  if (gate) return gate;
  try {
    const isler = await sector.listAyakkabi();
    const markalar = new Set<string>();
    const modeller = new Set<string>();
    for (const i of isler) {
      if (i.marka) markalar.add(i.marka);
      if (i.model) modeller.add(i.model);
    }
    return NextResponse.json({
      isler,
      oneriler: {
        markalar: [...markalar].sort((a, b) => a.localeCompare(b, "tr")).slice(0, 200),
        modeller: [...modeller].sort((a, b) => a.localeCompare(b, "tr")).slice(0, 300),
      },
    });
  } catch (e) {
    return hataCevap(e);
  }
}

/** Yeni ayakkabı işi. Müşteri telefon/adı eşleşirse mevcut müşteri kartına bağlanır. */
export async function POST(request: Request) {
  const { db, gate: gateDb } = await resolveDb();
  const { sector, gate: gateSector } = await resolveSectorDb();
  if (gateDb || gateSector) return (gateDb || gateSector)!;
  try {
    const body = (await request.json()) as Record<string, unknown>;
    const ad = String(body.ad || body.musteriAd || "").trim().slice(0, 60);
    const soyad = String(body.soyad || "").trim().slice(0, 60);
    const telefon = String(body.telefon || body.musteriTelefon || "").trim().slice(0, 30);
    if (!ad && !telefon) {
      return NextResponse.json({ error: "musteri-gerekli" }, { status: 400 });
    }

    let musteriId: string | null = null;
    try {
      const tum = await db.listMusteriler(undefined, true);
      const telRakam = telefon.replace(/\D/g, "");
      let m = tum.find((x) => !x.silindi && telRakam && x.telefon.replace(/\D/g, "") === telRakam);
      if (!m && ad) {
        const a = ad.toLocaleLowerCase("tr");
        const s = soyad.toLocaleLowerCase("tr");
        m = tum.find((x) => !x.silindi && x.ad.toLocaleLowerCase("tr") === a && x.soyad.toLocaleLowerCase("tr") === s);
      }
      if (m) musteriId = m.id;
      else {
        const yeni = await db.createMusteri({ ad: ad || "İsimsiz", soyad, telefon, not: "" });
        musteriId = yeni.id;
      }
    } catch {
      /* müşteri kartı açılamasa da iş kaydedilir */
    }

    const islemlerHam = Array.isArray(body.islemler) ? body.islemler : [];
    const islemler = islemlerHam
      .map((x) => String(x))
      .filter((x) => (AYAKKABI_ISLEMLERI as readonly string[]).includes(x));
    // Tür serbest metindir (kullanıcı yeni tür ekleyebilir): Bot, Çizme, ... + özel.
    const tur = String(body.tur || "").slice(0, 40);

    const girdi: AyakkabiGirdi = {
      musteriId,
      musteriAd: ad,
      musteriTelefon: telefon,
      marka: String(body.marka || "").slice(0, 60),
      model: String(body.model || "").slice(0, 80),
      tur,
      islemler,
      malzeme: String(body.malzeme || "").slice(0, 300),
      malzemeMaliyeti: Math.max(0, Number(body.malzemeMaliyeti) || 0),
      iscilikUcreti: Math.max(0, Number(body.iscilikUcreti) || 0),
      teslimTarihi: typeof body.teslimTarihi === "string" ? body.teslimTarihi : null,
      not: String(body.not || "").slice(0, 500),
    };
    const kayit = await sector.createAyakkabi(girdi);
    return NextResponse.json({ is: kayit }, { status: 201 });
  } catch (e) {
    return hataCevap(e);
  }
}
