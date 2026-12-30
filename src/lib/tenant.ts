import { NextResponse } from "next/server";
import { hasDatabase } from "@/db";
import { getSession } from "@/lib/auth/session";
import { authDb } from "@/lib/auth/db";
import { createScopedDb, type ScopedDb } from "@/lib/user-data";
import { abonelikKilitli } from "@/lib/abonelik";
import type { TenantDb } from "@/lib/data-tenant";

export type Business = {
  id: string;
  owner_id: string;
  name: string;
  locale: string;
  currency: string;
  plan: "free" | "pro";
  status: string;
  trial_ends_at: string;
  /** Eski Lemon Squeezy alanları — Polar'a geçildiği için her zaman null (geriye uyumluluk). */
  lemon_customer_id: string | null;
  lemon_subscription_id: string | null;
};

export type ResolveOk = {
  db: ScopedDb;
  business: Business;
  userId: string;
  sector: string | null;
  gate?: undefined;
};

export type ResolveFail = {
  db?: undefined;
  business?: undefined;
  userId?: undefined;
  sector?: undefined;
  gate: Response;
};

export type ResolveResult = ResolveOk | ResolveFail;

/**
 * KİRACI ÇÖZÜMLEME — TÜM veri rotalarının tek geçiş noktası.
 * ==========================================================
 * Sunucu tarafı izolasyonun UYGULAMA anahtarı:
 *  1. Oturum çerezi DB ile doğrulanır (getSession). Oturum yoksa → 401 gate.
 *  2. Kullanıcı DB'den taze okunur (pasif/kilitli hesap → 401 gate).
 *  3. Dönen ScopedDb her sorguda `user_id = <oturum userId>` filtresi uygular;
 *     bir kullanıcı başka bir kullanıcının müşteri/gelir/gider/iş kaydına
 *     VERİTABANI SEVİYESİNDE erişemez (arayüz filtresine güvenilmez).
 *
 * Eski davranış (DATABASE_URL'siz "yerel mod", ortak dosya verisi) kaldırıldı:
 * çok kullanıcılı SaaS modelinde oturumsuz veri erişimi yoktur.
 */
export async function resolveDb(): Promise<ResolveResult> {
  const session = await getSession().catch(() => null);
  if (!session) {
    return { gate: NextResponse.json({ error: "unauthorized" }, { status: 401 }) };
  }
  if (!hasDatabase) {
    return {
      gate: NextResponse.json(
        { error: "db_not_configured", message: "Veritabanı yapılandırılmamış (DATABASE_URL eksik)." },
        { status: 503 }
      ),
    };
  }

  const user = await authDb.getUserById(session.userId).catch(() => null);
  if (!user || user.status !== "active") {
    return { gate: NextResponse.json({ error: "unauthorized" }, { status: 401 }) };
  }

  // Abonelik kilidi: ücretsiz deneme bitti ve plan pro değilse veri API'leri kapanır (402).
  // /hesabim ve /api/billing/* AÇIK kalır — yükseltme/iptal akışı kilitli kullanıcıya da çalışır.
  if (abonelikKilitli(user)) {
    return {
      gate: NextResponse.json(
        { error: "subscription_required", message: "Ücretsiz deneme süreniz doldu. Devam etmek için Pro'ya geçin." },
        { status: 402 }
      ),
    };
  }

  const sector = user.sector ?? null;
  let db: ScopedDb;
  try {
    db = await createScopedDb(user.id, sector);
  } catch (err) {
    // DB'ye ulaşılamıyorsa (Neon kesintisi, tablo eksikleri) rota ÇÖKMEZ:
    // 503 gate döner → istemci "tekrar deneyin" der; Server Component hatası olmaz.
    console.error("[resolveDb] createScopedDb başarısız:", (err as Error)?.message);
    return {
      gate: NextResponse.json(
        { error: "db_error", message: "Veritabanına şu an ulaşılamıyor. Lütfen biraz sonra tekrar deneyin." },
        { status: 503 }
      ),
    };
  }
  const business: Business = {
    id: user.id,
    owner_id: user.id,
    name: `${user.ad} ${user.soyad}`.trim() || "My Shop",
    locale: "tr",
    currency: "USD",
    plan: user.plan === "pro" ? "pro" : "free",
    status: user.status,
    trial_ends_at: user.trialEndsAt ? new Date(user.trialEndsAt).toISOString() : "",
    lemon_customer_id: null,
    lemon_subscription_id: null,
  };
  return { db, business, userId: user.id, sector };
}

/**
 * Sadece oturum doğruluğu gereken rotalar için (ör. sektör seçimi):
 * veri katmanı yerine hafif kullanıcı çözümü.
 */
export async function resolveUser(): Promise<
  | { user: NonNullable<Awaited<ReturnType<typeof authDb.getUserById>>>; gate?: undefined }
  | { user?: undefined; gate: Response }
> {
  const session = await getSession().catch(() => null);
  if (!session) {
    return { gate: NextResponse.json({ error: "unauthorized" }, { status: 401 }) };
  }
  const user = await authDb.getUserById(session.userId).catch(() => null);
  if (!user || user.status !== "active") {
    return { gate: NextResponse.json({ error: "unauthorized" }, { status: 401 }) };
  }
  return { user };
}

export type { TenantDb };
