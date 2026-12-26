import { NextResponse } from "next/server";
import type { Ayarlar, Kayit, SohbetMesaji } from "@/lib/types";
import { resolveDb } from "@/lib/tenant";

export const dynamic = "force-dynamic";

/**
 * HAFIZA / YEDEK — kullanıcı başına (kiracılı).
 * GET  ?indir=1 → oturum sahibinin TAM verisini JSON olarak indirir
 * GET            → hafıza durumu özeti
 * POST           → { kayitlar, ayarlar, mesajlar } ile geri yükleme (yalnızca kendi alanı)
 *
 * Eski dosya (file-store) yedek akışı kaldırıldı: çok kullanıcılı modelde
 * paylaşılan dosya yedeği kiracıları karıştırırdı. Yedek = kullanıcının
 * indirdiği JSON; geri yükleme yalnızca kendi kullanıcı alanına yazar.
 */
export async function GET(request: Request) {
  const { db, gate } = await resolveDb();
  if (gate) return gate;
  const url = new URL(request.url);

  if (url.searchParams.get("indir") === "1") {
    const data = await db.getInitData();
    const body = JSON.stringify(
      { uygulama: "Tailor Ledger", tarih: new Date().toISOString(), ...data },
      null,
      2
    );
    return new NextResponse(body, {
      headers: {
        "Content-Type": "application/json; charset=utf-8",
        "Content-Disposition": `attachment; filename="tailor-ledger-backup-${new Date().toISOString().slice(0, 10)}.json"`,
      },
    });
  }

  const ayarlar = await db.getAyarlar();
  const stats = await db.istatistik();
  return NextResponse.json({
    mod: "bulut",
    kayitSayisi: stats.kayitSayisi,
    musteriSayisi: stats.musteriSayisi,
    mesajSayisi: stats.mesajSayisi,
    isletmeAdi: ayarlar.isletmeAdi,
  });
}

export async function POST(request: Request) {
  const { db, gate } = await resolveDb();
  if (gate) return gate;
  try {
    const body = (await request.json()) as {
      kayitlar?: unknown;
      ayarlar?: unknown;
      mesajlar?: unknown;
    };
    if (!Array.isArray(body.kayitlar) || typeof body.ayarlar !== "object" || !body.ayarlar) {
      return NextResponse.json({ error: "Invalid backup file" }, { status: 400 });
    }
    const data = await db.restoreSnapshot({
      kayitlar: body.kayitlar as Kayit[],
      ayarlar: body.ayarlar as Ayarlar,
      mesajlar: Array.isArray(body.mesajlar) ? (body.mesajlar as SohbetMesaji[]) : [],
    });
    return NextResponse.json({ ok: true, kayitSayisi: data.kayitlar.length });
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 500 });
  }
}
