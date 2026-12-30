import { NextResponse } from "next/server";
import { resolveDb } from "@/lib/tenant";
import { resolveSectorDb, SectorMigrationGerekli } from "@/lib/sector-data";
import { toISODate } from "@/lib/format";
import type { ServisGirdi, ServisOdemeTipi } from "@/lib/sector";

export const dynamic = "force-dynamic";

/** Migration çalıştırılmamışsa düzgün 503 mesajı. */
function hataCevap(e: unknown): NextResponse {
  if (e instanceof SectorMigrationGerekli) {
    return NextResponse.json(
      { error: "migration-gerekli", tablo: e.message.split(":")[1] || "" },
      { status: 503 },
    );
  }
  const msg = String((e as { message?: string })?.message || e);
  return NextResponse.json({ error: msg.slice(0, 300) }, { status: 500 });
}

/** Servis listesi (en yeni üstte) + marka/model önerileri. */
export async function GET() {
  const { sector, gate } = await resolveSectorDb();
  if (gate) return gate;
  try {
    const servisler = await sector.listServis();
    const markalar = new Set<string>();
    const modeller = new Set<string>();
    for (const k of servisler) {
      if (k.marka) markalar.add(k.marka);
      if (k.model) modeller.add(k.model);
    }
    return NextResponse.json({
      servisler,
      oneriler: {
        markalar: [...markalar].sort((a, b) => a.localeCompare(b, "tr")).slice(0, 200),
        modeller: [...modeller].sort((a, b) => a.localeCompare(b, "tr")).slice(0, 300),
      },
    });
  } catch (e) {
    return hataCevap(e);
  }
}

/**
 * Yeni cihaz kabulü. Müşteri telefon/adı eşleşirse mevcut müşteri kartına
 * bağlanır, yoksa yeni müşteri kartı açılır (muhasebe müşteri sistemiyle ortak).
 */
export async function POST(request: Request) {
  const { db, gate: gateDb } = await resolveDb();
  const { sector, gate: gateSector } = await resolveSectorDb();
  if (gateDb || gateSector) return (gateDb || gateSector)!;
  try {
    const body = (await request.json()) as Record<string, unknown>;
    const ad = String(body.ad || body.musteriAd || "").trim().slice(0, 60);
    const soyad = String(body.soyad || body.musteriSoyad || "").trim().slice(0, 60);
    const telefon = String(body.telefon || body.musteriTelefon || "").trim().slice(0, 30);
    if (!ad && !soyad) {
      return NextResponse.json({ error: "musteri-gerekli" }, { status: 400 });
    }

    // Müşteri kartı eşleştirme (POST /api/musteriler deseniyle aynı).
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
      // Müşteri kartı açılamazsa servis kaydı yine de oluşturulur (adsız devam).
    }

    const girdi: ServisGirdi = {
      musteriId,
      musteriAd: ad,
      musteriSoyad: soyad,
      musteriTelefon: telefon,
      cihazTuru: String(body.cihazTuru || ""),
      marka: String(body.marka || ""),
      model: String(body.model || ""),
      imei: String(body.imei || ""),
      seriNo: String(body.seriNo || ""),
      renk: String(body.renk || ""),
      arizaBildirim: String(body.arizaBildirim || ""),
      arizaAciklama: String(body.arizaAciklama || ""),
      incelemeSonucu: String(body.incelemeSonucu || ""),
      yapilacakIslem: String(body.yapilacakIslem || ""),
      yedekParcalar: String(body.yedekParcalar || ""),
      iscilikUcreti: Number(body.iscilikUcreti) || 0,
      parcaMaliyeti: Number(body.parcaMaliyeti) || 0,
      tahminiTeslim: body.tahminiTeslim ? String(body.tahminiTeslim) : null,
      kapora: Number(body.kapora) || 0,
      ekranDurumu: String(body.ekranDurumu || ""),
      kasaDurumu: String(body.kasaDurumu || ""),
      aciliyorMu: body.aciliyorMu !== false && body.aciliyorMu !== "false",
      hasarAciklama: String(body.hasarAciklama || ""),
      aksesuarlar: String(body.aksesuarlar || ""),
      odemeTipi: body.odemeTipi === "Kart" ? "Kart" : body.odemeTipi === "Havale" ? "Havale" : ("Nakit" as ServisOdemeTipi),
      garantiAy: Number(body.garantiAy) || 0,
    };
    const kayit = await sector.createServis(girdi);
    return NextResponse.json({ servis: kayit, tarih: toISODate() }, { status: 201 });
  } catch (e) {
    return hataCevap(e);
  }
}
