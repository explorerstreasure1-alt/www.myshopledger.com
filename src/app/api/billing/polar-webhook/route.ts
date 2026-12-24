import { NextResponse } from "next/server";
import { verifyPolarWebhook, fetchPolarCustomer } from "@/lib/polar";
import { authDb } from "@/lib/auth/db";

export const dynamic = "force-dynamic";

/**
 * POLAR WEBHOOK — abonelik yaşam döngüsü → users.plan eşitleme
 * =============================================================
 * Endpoint: POST /api/billing/polar-webhook (Polar dashboard/API: format=raw, api_version=2026-10)
 *
 * GÜVENLİK:
 * - Her istek imza ile doğrulanır (webhook-id/timestamp/signature başlıkları,
 *   POLAR_WEBHOOK_SECRET). İmza geçersiz veya secret tanımsızsa 403 (fail-closed).
 * - Ham body birebir kullanılır (JSON.parse öncesi) — yeniden serileştirme imzayı bozar.
 *
 * OLAY STRATEJİSİ (Polar dokümantasyonuna uygun):
 *   YÜKSELT (plan='pro'):
 *     - order.paid              → ödeme alındı (abonelik ilk ödeme + TEK SEFERLİK Naija planı da burada)
 *     - subscription.active     → abonelik aktifleşti (yeniden ödeme kurtarması dahil)
 *     - subscription.uncanceled → iptal geri alındı
 *   DÜŞÜR (plan='free'):
 *     - subscription.revoked    → erişim gerçekten bitti (doküm.: canceled erişimi bitirmez, revoked bitirir)
 *     - order.refunded          → para iadesi → Pro geri alınır
 *   YOK SAY (bilinçli):
 *     - subscription.canceled   → müşteri dönem sonuna kadar erişimini KORUR (revoked gelene kadar düşürmeyiz)
 *     - customer.state_changed  → tek seferlik (Naija) alıcılar aktif abonelik taşımaz;
 *                                  bu olayla düşürme yapmak onları yanlışlıkla free yapardı
 *     - Diğer/bilinmeyen türler → 200 (Polar yeniden denemesini önle)
 *
 * KULLANICI ÇÖZÜMÜ (sirasiyla):
 *   1. Olay yükündeki external_customer_id / customer.external_id (checkout'ta biz yazdık = userId)
 *   2. customer_email / email eşleşmesi (doğrudan link üzerinden satın alanlar)
 *   3. customer_id → Polar API'den müşteri çek → external_id/email (yedek)
 *
 * IDEMPOTENT: aynı olay iki kez gelirse plan aynı değere set edilir — yan etkisi yoktur.
 * İşlenen/bilinmeyen olaylar 200 döner; beklenmeyen iç hata 500 (Polar yeniden dener).
 */

const UPGRADE_EVENTS = new Set(["order.paid", "subscription.active", "subscription.uncanceled"]);
const DOWNGRADE_EVENTS = new Set(["subscription.revoked", "order.refunded"]);

function pickString(v: unknown): string | null {
  return typeof v === "string" && v.trim() ? v.trim() : null;
}

/** Olay yükünden uygulamamızın userId'sini çözer. */
async function resolveUserId(data: Record<string, unknown>): Promise<string | null> {
  const customer = (data.customer ?? null) as Record<string, unknown> | null;

  let externalId =
    pickString(data.external_customer_id) ??
    pickString(data.customer_external_id) ??
    pickString(customer?.external_id);
  let email =
    pickString(data.customer_email) ??
    pickString(data.email) ??
    pickString(customer?.email);

  // Doğrudan belirteç yoksa Polar'dan müşteriyi çek (yedek yol)
  const customerId = pickString(data.customer_id) ?? pickString(customer?.id);
  if ((!externalId || !email) && customerId) {
    const c = await fetchPolarCustomer(customerId);
    if (c) {
      externalId = externalId ?? pickString(c.external_id);
      email = email ?? pickString(c.email);
    }
  }

  if (externalId) {
    const u = await authDb.getUserById(externalId);
    if (u) return u.id;
  }
  if (email) {
    const u = await authDb.getUserByEmail(email.toLowerCase());
    if (u) return u.id;
  }
  return null;
}

export async function POST(req: Request) {
  const raw = await req.text().catch(() => "");

  const event = await verifyPolarWebhook(raw, req.headers);
  if (!event) {
    // Secret tanımsız veya imza geçersiz — içeriği ASLA yorumlama
    console.error("[polar-webhook] imza doğrulanamadı veya POLAR_WEBHOOK_SECRET tanımsız");
    return NextResponse.json({ ok: false }, { status: 403 });
  }

  if (!UPGRADE_EVENTS.has(event.type) && !DOWNGRADE_EVENTS.has(event.type)) {
    // Bu stratejide ilgi duymadığımız olaylar (ör. subscription.canceled, checkout.*)
    return NextResponse.json({ ok: true, handled: false, event: event.type });
  }

  try {
    const userId = await resolveUserId(event.data);
    if (!userId) {
      // Uygulamamızda karşılığı yok (muhtemelen demo/ilgisiz hesap) — kalıcı hata değil
      console.log("[polar-webhook] kullanıcı çözülemedi:", event.type);
      return NextResponse.json({ ok: true, handled: false, event: event.type });
    }

    const user = await authDb.getUserById(userId);
    if (!user) {
      return NextResponse.json({ ok: true, handled: false, event: event.type });
    }

    const newPlan = UPGRADE_EVENTS.has(event.type) ? "pro" : "free";
    if (user.plan !== newPlan) {
      await authDb.updateUser(userId, { plan: newPlan });
    }
    console.log("[polar-webhook]", event.type, "→ plan =", newPlan, "(user:", userId + ")");
    return NextResponse.json({ ok: true, handled: true, event: event.type });
  } catch (err) {
    console.error("[polar-webhook] iç hata:", err);
    return NextResponse.json({ ok: false }, { status: 500 }); // Polar yeniden dener
  }
}
