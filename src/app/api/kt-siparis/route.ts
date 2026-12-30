import { NextResponse } from "next/server";
import { resolveDb } from "@/lib/tenant";
import { resolveSectorDb, SectorMigrationGerekli } from "@/lib/sector-data";
import type { KtParcaGirdi, KtSiparisGirdi } from "@/lib/sector";

export const dynamic = "force-dynamic";

function hataCevap(e: unknown): NextResponse {
  if (e instanceof SectorMigrationGerekli) {
    return NextResponse.json({ error: "migration-gerekli", tablo: e.message.split(":")[1] || "" }, { status: 503 });
  }
  const msg = String((e as { message?: string })?.message || e);
  return NextResponse.json({ error: msg.slice(0, 300) }, { status: 500 });
}

/** Toplu sipariş listesi (parçalar + otomatik toplam dahil). */
export async function GET() {
  const { sector, gate } = await resolveSectorDb();
  if (gate) return gate;
  try {
    const siparisler = await sector.listKtSiparis();
    return NextResponse.json({ siparisler });
  } catch (e) {
    return hataCevap(e);
  }
}

/**
 * Yeni toplu sipariş: TEK müşteri + TEK sipariş + Birden çok kıyafet.
 * Beş kıyafet gelirse beş ayrı müşteri/sipariş değil, tek sipariş altında
 * beş parça kaydı oluşur; toplam fiyat parçalardan otomatik hesaplanır.
 */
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
    const parcalarHam = Array.isArray(body.parcalar) ? body.parcalar : [];
    if (!parcalarHam.length) {
      return NextResponse.json({ error: "en-az-bir-kiyafet" }, { status: 400 });
    }
    if (parcalarHam.length > 60) {
      return NextResponse.json({ error: "cok-fazla-kiyafet" }, { status: 400 });
    }

    // Müşteri kartı eşleştirme (mevcut desen).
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
      /* müşteri kartı açılamasa da sipariş kaydedilir */
    }

    const parcalar: KtParcaGirdi[] = parcalarHam.slice(0, 60).map((p) => {
      const o = (p || {}) as Record<string, unknown>;
      return {
        kiyafetTuru: String(o.kiyafetTuru || "").slice(0, 60),
        marka: String(o.marka || "").slice(0, 60),
        model: String(o.model || "").slice(0, 80),
        renk: String(o.renk || "").slice(0, 40),
        kumas: String(o.kumas || "").slice(0, 60),
        lekeBilgisi: String(o.lekeBilgisi || "").slice(0, 300),
        hasarBilgisi: String(o.hasarBilgisi || "").slice(0, 300),
        temizlikIslemi: String(o.temizlikIslemi || "").slice(0, 120),
        parcaFiyati: Math.max(0, Number(o.parcaFiyati) || 0),
      };
    });

    const girdi: KtSiparisGirdi = {
      musteriId,
      musteriAd: ad,
      musteriTelefon: telefon,
      teslimTarihi: typeof body.teslimTarihi === "string" ? body.teslimTarihi : null,
      not: String(body.not || "").slice(0, 500),
      parcalar,
    };
    const siparis = await sector.createKtSiparis(girdi);
    return NextResponse.json({ siparis }, { status: 201 });
  } catch (e) {
    return hataCevap(e);
  }
}
