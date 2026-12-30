import { NextResponse } from "next/server";
import { resolveDb } from "@/lib/tenant";
import { resolveSectorDb, SectorMigrationGerekli } from "@/lib/sector-data";
import { toISODate } from "@/lib/format";
import type { ServisOdemeTipi } from "@/lib/sector";

export const dynamic = "force-dynamic";

/**
 * Teknik servis → muhasebe gelir kaydı.
 *
 * Çift kayıt koruması (iki katman):
 *  1) setServisMuhasebe(...) yalnızca ilgili bayrak HENÜZ false ise true yapar
 *     (Supabase'de UPDATE ... WHERE bayrak=false — atomik).
 *  2) Bayrak zaten true ise rota hiç kayıt oluşturmaz, "zaten-islendi" döner.
 *
 * tip="kapora": kabuldeki kapora gelire işlenir (kapora > 0 ve işlenmemişse).
 * tip="tam":   iş tamamlanınca gelir işlenir. Kapora işlendiyse kalan tutar,
 *              işlenmediyse toplam tutar yazılır.
 * Kategori daima "Service"; ödeme tipi servise kayıtlı odedemeTipi kullanılır.
 * Böylece gelirler mevcut günlük/aylık/yıllık raporlara ve Z raporuna doğrudan yansır.
 */
export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const { db, gate: gateDb } = await resolveDb();
  const { sector, gate: gateSector } = await resolveSectorDb();
  if (gateDb || gateSector) return (gateDb || gateSector)!;
  const { id } = await params;
  try {
    const body = (await request.json().catch(() => ({}))) as Record<string, unknown>;
    const tip = String(body.tip || "tam");
    if (tip !== "kapora" && tip !== "tam") {
      return NextResponse.json({ error: "gecersiz-tip" }, { status: 400 });
    }

    const servis = await sector.getServis(id);
    if (!servis) return NextResponse.json({ error: "Not found" }, { status: 404 });

    if (tip === "kapora") {
      if (servis.kaporaIslendi) {
        return NextResponse.json({ error: "zaten-islendi", alan: "kapora" }, { status: 409 });
      }
      if (servis.kapora <= 0) {
        return NextResponse.json({ error: "kapora-yok" }, { status: 400 });
      }
      const kazanildi = await sector.setServisMuhasebe(id, "kaporaIslendi");
      if (!kazanildi) {
        return NextResponse.json({ error: "zaten-islendi", alan: "kapora" }, { status: 409 });
      }
      try {
        const kayit = await db.createKayit({
          tarih: toISODate(),
          aciklama: `Servis ${servis.servisNo} kapora — ${[servis.musteriAd, servis.musteriSoyad].filter(Boolean).join(" ")} (${[servis.marka, servis.model].filter(Boolean).join(" ")})`.trim(),
          kategori: "Service",
          gelir: servis.kapora,
          gider: 0,
          odemeTipi: servis.odemeTipi as ServisOdemeTipi,
        });
        return NextResponse.json({ kayit, islenen: servis.kapora });
      } catch (e) {
        await sector.muhasebeGeriAl(id, "kaporaIslendi");
        throw e;
      }
    }

    // tip === "tam"
    if (servis.gelirIslendi) {
      return NextResponse.json({ error: "zaten-islendi", alan: "gelir" }, { status: 409 });
    }
    if (servis.durum === "iptal") {
      return NextResponse.json({ error: "iptal-edilmis-servis" }, { status: 400 });
    }
    const tutar = servis.kaporaIslendi ? servis.kalan : servis.toplamUcret;
    if (tutar <= 0) {
      return NextResponse.json({ error: "tutar-yok" }, { status: 400 });
    }
    const kazanildi = await sector.setServisMuhasebe(id, "gelirIslendi");
    if (!kazanildi) {
      return NextResponse.json({ error: "zaten-islendi", alan: "gelir" }, { status: 409 });
    }
    try {
      const kayit = await db.createKayit({
        tarih: toISODate(),
        aciklama: `Servis ${servis.servisNo} — ${[servis.musteriAd, servis.musteriSoyad].filter(Boolean).join(" ")} (${[servis.marka, servis.model].filter(Boolean).join(" ")})`.trim(),
        kategori: "Service",
        gelir: tutar,
        gider: 0,
        odemeTipi: servis.odemeTipi as ServisOdemeTipi,
      });
      return NextResponse.json({ kayit, islenen: tutar });
    } catch (e) {
      await sector.muhasebeGeriAl(id, "gelirIslendi");
      throw e;
    }
  } catch (e) {
    if (e instanceof SectorMigrationGerekli) {
      return NextResponse.json({ error: "migration-gerekli", tablo: e.message.split(":")[1] || "" }, { status: 503 });
    }
    const msg = String((e as { message?: string })?.message || e);
    return NextResponse.json({ error: msg.slice(0, 300) }, { status: 500 });
  }
}
