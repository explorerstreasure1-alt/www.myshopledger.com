import { NextResponse } from "next/server";
import { sql } from "drizzle-orm";
import { db, hasDatabase } from "@/db";
import { getSession } from "@/lib/auth/session";
import { isAdmin } from "@/lib/auth/admin";
import { ensureBusinessTables, businessTablesDurum } from "@/db/ensure-business-tables";

export const dynamic = "force-dynamic";

/**
 * ÇALIŞMA ALANI TEŞHİSİ (yalnızca YÖNETİCİ; şema/kolon adları information_schema'dan gelir).
 * ==========================================================================================
 * Production'da "Veriler yüklenemedi" / 500 kök nedenini uzaktan tespit için:
 * iş tablolarının GERÇEK şemasını (information_schema) ve ensureWorkspace
 * adımlarını tek tek dener, hangi adımda hangi PG hatasının alındığını döner.
 * Hassas veri döndürmez (yalnızca kolon adları/tipleri + kendi sayaçları) ama
 * şema haritası değerlidir → erişim requireAdmin ile YÖNETİCİ'ye kilitlidir.
 * Yerel/masaüstü modda (DB yok, auth yok) rota zaten 503 döner.
 */
export async function GET() {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  }
  if (!(session.role === "admin" && isAdmin(session.email))) {
    return NextResponse.json({ error: "forbidden" }, { status: 403 });
  }
  if (!hasDatabase || !db) {
    return NextResponse.json({ error: "db_not_configured" }, { status: 503 });
  }
  const d = db as NonNullable<typeof db>;

  const adimlar: Array<{ adim: string; ok: boolean; detay?: string; hata?: string }> = [];
  const dene = async (adim: string, fn: () => Promise<string | undefined>) => {
    try {
      const detay = await fn();
      adimlar.push({ adim, ok: true, detay });
      return true;
    } catch (e) {
      // drizzle hatayı sarar: gerçek PG hatası `cause` zincirindedir — onu ÖNE al
      const err = e as { message?: string; code?: string; cause?: { message?: string; code?: string } };
      const ozet = [
        err?.code ?? "",
        err?.cause?.code ? `cause:${err.cause.code}` : "",
        String(err?.cause?.message ?? err?.message ?? e),
      ]
        .filter(Boolean)
        .join(" | ");
      adimlar.push({ adim, ok: false, hata: ozet.slice(0, 600) });
      return false;
    }
  };

  // 1) DDL (adım adım)
  const ddlOk = await dene("ensureBusinessTables", async () => {
    await ensureBusinessTables();
    return businessTablesDurum().durum;
  });

  // 2) Gerçek şema: iş tablolarının kolonları (eski/uyumsuz şema teşhisi)
  await dene("information_schema", async () => {
    const r = await d.execute(sql`
      select table_name, column_name, data_type, is_nullable
      from information_schema.columns
      where table_schema = 'public'
        and table_name in ('kayitlar','musteriler','ziyaretler','sohbet_mesajlari','kullanici_ayarlar','teknik_servis_isleri','ayakkabi_isleri','ayarlar')
      order by table_name, ordinal_position
    `);
    const rows = (r as unknown as { rows: Array<Record<string, string>> }).rows ?? [];
    const tablo: Record<string, string[]> = {};
    for (const row of rows) {
      const t = String(row.table_name);
      (tablo[t] ??= []).push(`${row.column_name}:${row.data_type}${row.is_nullable === "NO" ? "!" : ""}`);
    }
    return JSON.stringify(tablo);
  });

  // 3) Kullanıcının kendi satırları (select'ler)
  await dene("select kullanici_ayarlar (kendi userId)", async () => {
    const r = await d.execute(
      sql`select count(*)::int as n from kullanici_ayarlar where user_id = ${session.userId}`
    );
    return `n=${(r as unknown as { rows: Array<{ n: number }> }).rows?.[0]?.n}`;
  });
  await dene("select kayitlar (kendi userId)", async () => {
    const r = await d.execute(
      sql`select count(*)::int as n from kayitlar where user_id = ${session.userId}`
    );
    return `n=${(r as unknown as { rows: Array<{ n: number }> }).rows?.[0]?.n}`;
  });
  await dene("select musteriler (kendi userId)", async () => {
    const r = await d.execute(
      sql`select count(*)::int as n from musteriler where user_id = ${session.userId}`
    );
    return `n=${(r as unknown as { rows: Array<{ n: number }> }).rows?.[0]?.n}`;
  });
  await dene("select ziyaretler (kendi userId)", async () => {
    const r = await d.execute(
      sql`select count(*)::int as n from ziyaretler where user_id = ${session.userId}`
    );
    return `n=${(r as unknown as { rows: Array<{ n: number }> }).rows?.[0]?.n}`;
  });

  // 4) Seed insert şema uyum testi — TEK transaction içinde (aynı bağlantı) ve
  //    sentinel hata ile GERİ ALINIR; kalıcı yazım YAPILMAZ.
  if (ddlOk) {
    await dene("seed insert (transaction+rollback ile test)", async () => {
      const SENTINEL = "__diag_rollback__";
      try {
        await d.transaction(async (tx) => {
          await tx.execute(sql`
            insert into kullanici_ayarlar (user_id, isletme_adi, kira_tutari, kira_periyodu, aylik_kira_karsiligi, para_birimi, acilis_bakiyesi, guncelleme_zamani)
            values (${session.userId}, '__diag__', '0', 6, '0', 'USD', '0', now())
            on conflict (user_id) do nothing
          `);
          await tx.execute(sql`
            insert into kayitlar (id, user_id, tarih, aciklama, kategori, gelir, gider, odeme_tipi, kasa_etkisi, olusturma_zamani)
            values (gen_random_uuid(), ${session.userId}, '2026-01-01', '__diag__', 'Other', '0', '0', 'Nakit', '0', now())
          `);
          throw new Error(SENTINEL);
        });
        return "insert OK (geri alındı)";
      } catch (e) {
        if ((e as Error)?.message === SENTINEL) return "insert OK (geri alındı)";
        throw e; // gerçek şema/kısıt hatası → dene() yakalar ve rapora yazar
      }
    });
  }

  return NextResponse.json({ ok: true, adimlar });
}
