import { webhooks } from "@polar-sh/sdk/2026-10";
import { POLAR_DIRECT_LINKS } from "./polar-public";

/**
 * POLAR BILLING (sunucu tarafı) — abonelik ödeme entegrasyonu
 * ============================================================
 * LemonSqueezy YEDEK olarak korunur: POLAR_ACCESS_TOKEN tanımlıysa Polar birincil
 * ödeme sağlayıcısıdır; değilse mevcut LemonSqueezy akışı aynen çalışır.
 *
 * Ürün kataloğu (Polar org: a169d7e7-46a6-44f2-85a9-602f73ac9be8):
 *   - monthly : "TailorLedger Monthly"                  — 5,00 USD/ay (abonelik)
 *   - tr      : "Türkiye Özel Tarife"                   — 3,00 USD/ay (abonelik)
 *   - naija   : "Special plan for our Naija brothers"   — 2,00 USD (TEK SEFERLİK)
 *
 * NOT: Üretim API'si (2026-10) checkout gövdesinde TEKİL `product_id` bekler
 * (SDK'ın TS tipi `products: string[]` der — canlı API ile uyumsuz; bu yüzden
 * checkout/müşteri çağrıları açık `Polar-Version: 2026-10` başlıklı ham fetch ile
 * yapılır. Webhook imza doğrulaması SDK'nın test edilmiş validateEvent'i ile).
 *
 * Güvenlik:
 *   - POLAR_ACCESS_TOKEN (OAT) YALNIZCA sunucuda kullanılır; istemciye asla gitmez.
 *   - Webhook'lar imza ile doğrulanır (POLAR_WEBHOOK_SECRET); anahtar yoksa/imza
 *     geçersizse fail-closed (403).
 */

export type PolarPlanKey = "monthly" | "tr" | "naija";

export const POLAR_PLANS: readonly PolarPlanKey[] = ["monthly", "tr", "naija"];

/** Ürün kimlikleri — env ile değiştirilebilir, yoksa katalog varsayılanları. */
export const POLAR_PRODUCTS: Record<PolarPlanKey, string> = {
  monthly: (process.env.POLAR_PRODUCT_ID_MONTHLY || "").trim() || "431c4056-4b42-4660-a102-517dbf89e21d",
  tr: (process.env.POLAR_PRODUCT_ID_TR || "").trim() || "2d1215f3-65a0-4b2f-a6d8-ef082c58ade7",
  naija: (process.env.POLAR_PRODUCT_ID_NAIJA || "").trim() || "519846a3-36f0-4b21-8254-d6dd35f5232c",
};

/** Ana "Pro'ya geç" butonunun sattığı plan (env ile değiştirilebilir; varsayılan: tr — mevcut $3 metinleriyle uyumlu). */
export function polarDefaultPlan(): PolarPlanKey {
  const p = (process.env.POLAR_DEFAULT_PLAN || "").trim().toLowerCase();
  return (POLAR_PLANS as readonly string[]).includes(p) ? (p as PolarPlanKey) : "tr";
}

/** Polar yapılandırılmış mı? (OAT token tanımlıysa Polar birincil sağlayıcıdır.) */
export function polarConfigured(): boolean {
  return Boolean((process.env.POLAR_ACCESS_TOKEN || "").trim());
}

/**
 * Herkese açık Polar checkout linki (sunucu token'i GEREKTİRMEZ).
 * Token tanımlı değilse / Polar hatasında bunlara düşülür — abone ol akışı
 * HER ZAMAN Polar'a gider (LemonSqueezy'ye asla), locale/plan'a göre.
 */
export function polarPublicLink(plan: PolarPlanKey): string {
  return POLAR_DIRECT_LINKS[plan];
}

function polarApiBase(): string {
  const explicit = (process.env.POLAR_API_BASE || "").trim();
  if (explicit) return explicit.replace(/\/$/, "");
  return (process.env.POLAR_ENV || "").trim() === "sandbox"
    ? "https://sandbox-api.polar.sh"
    : "https://api.polar.sh";
}

function polarHeaders(): Record<string, string> {
  return {
    Authorization: `Bearer ${(process.env.POLAR_ACCESS_TOKEN || "").trim()}`,
    "Content-Type": "application/json",
    "Polar-Version": "2026-10",
  };
}

export class PolarValidationError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "PolarValidationError";
  }
}

/**
 * Checkout Session oluşturur ve ödeme URL'ini döner.
 * external_customer_id = uygulamanın userId'si: Polar siparişi müşteriye bu
 * kimlikle bağlar; webhook olaylarında kullanıcı çözümü bununla yapılır.
 * (Oturumdan çözülemeyen anonim isteklerde email prefill amaçlı kullanılır.)
 *
 * Hatalar:
 *   - PolarValidationError (422): istek doğrulama hatası — örn. customer_email
 *     alanı Polar tarafından gerçek bir domain olarak doğrulanır. Bu durumda
 *     YEDEĞE DÜŞMEK YERİNE hataya neden olan veri istemciye bildirilmelidir.
 *   - Diğer hatalar (ağ/5xx): çağıran LemonSqueezy yedeğine düşebilir.
 */
export async function createPolarCheckout(opts: {
  plan?: PolarPlanKey;
  email?: string;
  userId?: string;
  name?: string;
}): Promise<string> {
  const plan = opts.plan ?? polarDefaultPlan();
  const res = await fetch(`${polarApiBase()}/v1/checkouts/`, {
    method: "POST",
    headers: polarHeaders(),
    body: JSON.stringify({
      product_id: POLAR_PRODUCTS[plan],
      ...(opts.email?.trim() ? { customer_email: opts.email.trim() } : {}),
      ...(opts.userId?.trim() ? { external_customer_id: opts.userId.trim() } : {}),
      ...(opts.name?.trim() ? { customer_name: opts.name.trim() } : {}),
      allow_discount_codes: true,
      ...(opts.userId?.trim() ? { metadata: { app_user_id: opts.userId.trim() } } : {}),
    }),
  });
  const text = await res.text().catch(() => "");
  if (!res.ok) {
    if (res.status === 422) {
      throw new PolarValidationError(`Polar checkout validation: ${text.slice(0, 300)}`);
    }
    throw new Error(`Polar checkout failed: ${res.status} ${text.slice(0, 200)}`);
  }
  const json = JSON.parse(text || "{}") as { url?: string };
  if (!json.url) throw new Error("Polar checkout URL missing");
  return json.url;
}

/**
 * Webhook olayını imza ile doğrular ve çözümlenmiş olayı döner.
 * POLAR_WEBHOOK_SECRET yoksa veya imza geçersizse null (çağıran 403 döner — fail-closed).
 * Ham body (JSON.parse edilmeden ÖNCEKİ metin) birebir geçmelidir.
 */
export async function verifyPolarWebhook(
  rawBody: string,
  headers: Headers
): Promise<{ type: string; data: Record<string, unknown> } | null> {
  const secret = (process.env.POLAR_WEBHOOK_SECRET || "").trim();
  if (!secret) return null;
  try {
    const event = await webhooks.validateEvent(
      rawBody,
      {
        "webhook-id": headers.get("webhook-id") ?? "",
        "webhook-timestamp": headers.get("webhook-timestamp") ?? "",
        "webhook-signature": headers.get("webhook-signature") ?? "",
      },
      secret
    );
    const ev = event as { type?: string; data?: unknown };
    if (!ev?.type) return null;
    return { type: ev.type, data: (ev.data ?? {}) as Record<string, unknown> };
  } catch {
    return null; // imza geçersiz / süresi dolmuş / bilinmeyen olay türü
  }
}

/**
 * POLAR MÜŞTERİ PORTALI — abonelik YÖNETİMİ/İPTAL (resmi akış).
 * ==============================================================
 * `POST /v1/customer-sessions/` ile kullanıcıya özel portal oturumu açılır ve
 * `customer_portal_url` döner. Kullanıcı portalinda aboneliğini yönetir/iptal
 * eder; Polar iptali webhook (subscription.revoked) ile uygulamaya işler.
 * external_customer_id = uygulamanın userId'si (checkout'ta biz yazar).
 *
 * Hatalar:
 *   - Kullanıcının Polar'da müşterisi yoksa (henüz satın almadı) Polar 404/422 döner
 *     → çağıran bunu "abonelik yok" olarak yorumlamalı.
 */
export async function createPolarPortalUrl(opts: { userId: string; returnUrl: string }): Promise<string> {
  const res = await fetch(`${polarApiBase()}/v1/customer-sessions/`, {
    method: "POST",
    headers: polarHeaders(),
    body: JSON.stringify({
      external_customer_id: opts.userId,
      return_url: opts.returnUrl,
    }),
  });
  const text = await res.text().catch(() => "");
  if (!res.ok) {
    throw new Error(`Polar customer session failed: ${res.status} ${text.slice(0, 200)}`);
  }
  const json = JSON.parse(text || "{}") as { customer_portal_url?: string };
  if (!json.customer_portal_url) throw new Error("Polar portal URL missing");
  return json.customer_portal_url;
}

/** Polar müşterisini kimlikten çeker (webhook olayları yalnızca customer_id içeriyse yedek çözüm). */
export async function fetchPolarCustomer(
  customerId: string
): Promise<{ external_id?: string | null; email?: string | null } | null> {
  if (!polarConfigured()) return null;
  try {
    const res = await fetch(`${polarApiBase()}/v1/customers/${encodeURIComponent(customerId)}`, {
      headers: polarHeaders(),
    });
    if (!res.ok) return null;
    const c = (await res.json()) as { external_id?: string | null; email?: string | null };
    return { external_id: c.external_id ?? null, email: c.email ?? null };
  } catch {
    return null;
  }
}
