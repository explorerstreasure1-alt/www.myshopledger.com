import { db, hasDatabase } from "@/db";
import { sql } from "drizzle-orm";
import { hafizaDurumu } from "@/lib/file-store";
import { authConfigured } from "@/lib/auth/guard";
import { getSession } from "@/lib/auth/session";
import { isAdmin } from "@/lib/auth/admin";
import { polarConfigured, polarDefaultPlan } from "@/lib/polar";
import { businessTablesDurum, ensureBusinessTables } from "@/db/ensure-business-tables";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  let dbOk = false;
  if (hasDatabase && db) {
    try {
      await db.execute(sql`select 1`);
      dbOk = true;
    } catch {
      dbOk = false;
    }
  }

  // GÜVENLİK KAPISI: yapılandırma detayları (auth/polar/groq/ollama/hafiza) yalnızca
  // OTURUMLU kullanıcılara döner. Production'da (DB VAR) anonim isteklere YALNIZCA
  // temel durum { ok, db, mod } döner — entegrasyon varlığı sızmaz. Yerel/masaüstü
  // modda (DB YOK) çok kiracilik yoktur: tam çıktı herkese açık kalır (eski davranış).
  const oturumlu = hasDatabase ? await getSession().catch(() => null) : { userId: "", role: "admin" as const, email: "", sessionId: "", token: "" };
  const detayIzni = !hasDatabase || Boolean(oturumlu);

  // TEŞHİS (?diag=1): iş tabloları katmanı canlı prob edilir. Yalnızca YÖNETİCİYE
  // döner (şema/hata detayı sızıntısını engeller); normal çıktıda da yok.
  // Yerel/masaüstü modda (DB yok) auth yoktur → teşhis herkese açık kalır.
  let business: { ok: boolean; durum?: string; hata?: unknown } = { ok: false };
  const adminMi = !hasDatabase || (Boolean(oturumlu) && oturumlu!.role === "admin" && isAdmin(oturumlu!.email));
  const diag = adminMi && new URL(request.url).searchParams.get("diag") === "1";
  if (diag && hasDatabase && db) {
    try {
      await ensureBusinessTables();
      await db.execute(sql`select count(*) from kullanici_ayarlar`);
      business = { ok: true, durum: "hazir" };
    } catch (e) {
      business = { ok: false, durum: businessTablesDurum().durum, hata: businessTablesDurum() };
    }
  }
  // Temel durum: HERKES için (istemci yalnızca `mod` alanını kullanır).
  const temel = {
    ok: true,
    db: dbOk,
    mod: hasDatabase && dbOk ? "postgres" : "dosya",
  };

  if (!detayIzni) {
    // Anonim istek (production): yapılandırma detayı YOK.
    return Response.json(temel);
  }

  const hafiza = await hafizaDurumu().catch(() => null);
  let ollama: { acik: boolean; model: string } = { acik: false, model: process.env.OLLAMA_MODEL || "gemma3:4b" };
  if (process.env.OLLAMA_ANLATIM !== "0") {
    try {
      const ctrl = new AbortController();
      const timer = setTimeout(() => ctrl.abort(), 2500);
      const res = await fetch(`${process.env.OLLAMA_URL || "http://localhost:11434"}/api/tags`, { signal: ctrl.signal });
      clearTimeout(timer);
      if (res.ok) {
        const j = (await res.json()) as { models?: { name?: string }[] };
        const isimler = (j.models || []).map((m) => m.name || "");
        ollama = { acik: isimler.some((n) => n === ollama.model || n.startsWith(`${ollama.model}:`)), model: ollama.model };
      }
    } catch {
      ollama = { acik: false, model: ollama.model };
    }
  }
  return Response.json({
    ...temel,
    // ?diag=1 isteğinde iş tablosu teşhisi (hata detayı dahil); normal çıktıda yok
    ...(diag ? { business } : {}),
    // YAPILANDIRMA TEŞHİSİ (yalnızca oturumlu): production'da "auth": false ise
    // kullanıcı kaydı/girişi ÇALIŞMAZ. "polar": false ise abone akışı herkese açık
    // Polar linkine düşer. Beklenen production değerleri: db:true, auth:true, polar:true
    auth: authConfigured(),
    polar: polarConfigured(),
    polarDefaultPlan: polarDefaultPlan(),
    groq: Boolean(process.env.GROQ_API_KEY),
    ollama,
    hafiza,
  });
}
