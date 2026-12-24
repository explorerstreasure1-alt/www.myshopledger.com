import { billingConfigured, createCheckoutUrl } from "@/lib/billing";
import { createPolarCheckout, polarConfigured, polarDefaultPlan, POLAR_PLANS, PolarValidationError, type PolarPlanKey } from "@/lib/polar";
import { getSession } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

/**
 * ÖDEME CHECKOUT — Polar birincil, LemonSqueezy yedek.
 * =====================================================
 * - POLAR_ACCESS_TOKEN tanımlıysa Polar Checkout Session üretilir ve dönülür.
 *   Session, kullanıcının Polar kaydına external_customer_id (uygulama userId)
 *   ile bağlanır → webhook olaylarında hesap çözümü kesin olur.
 * - Token yoksa / Polar hatarsa MEVCUT LemonSqueezy akışı aynen çalışır (yedek).
 * - İstemci gövdesindeki email/userId YALNIZCA anonim yedek olarak kullanılır;
 *   geçerli oturum varsa atıf oturumdan güvenilir biçimde alınır.
 *
 * Gövde (opsiyonel): { email?, userId?, plan?: "monthly" | "tr" | "naija" }
 * plan verilmezse POLAR_DEFAULT_PLAN (varsayılan: "tr") kullanılır.
 */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as {
    email?: string;
    userId?: string;
    plan?: string;
  };

  // Oturum varsa atıf oturumdan (istemci iddiasına güvenilmez)
  let sessionUserId: string | undefined;
  let sessionEmail: string | undefined;
  try {
    const s = await getSession();
    if (s) {
      sessionUserId = s.userId;
      sessionEmail = s.email;
    }
  } catch {
    /* oturum çözülemezse anonim akış */
  }
  const email = sessionEmail || body.email;
  const userId = sessionUserId || body.userId;

  const planReq = String(body.plan || "").trim().toLowerCase();
  const plan: PolarPlanKey = (POLAR_PLANS as readonly string[]).includes(planReq)
    ? (planReq as PolarPlanKey)
    : polarDefaultPlan();

  // ---- Polar (birincil) ----
  if (polarConfigured()) {
    try {
      const url = await createPolarCheckout({ plan, email, userId });
      return Response.json({ ok: true, url, provider: "polar" });
    } catch (e) {
      if (e instanceof PolarValidationError) {
        // İstek doğrulama hatası (örn. e-posta domain'i Polar tarafından reddedildi):
        // YEDEĞE DÜŞÜLMEZ — veri kaynaklı hata yedekte de aynı sorunları doğurur.
        console.error("[billing/checkout] polar doğrulama hatası:", e.message);
        return Response.json({ ok: false, error: "invalid_checkout_data" }, { status: 400 });
      }
      console.error("[billing/checkout] polar başarısız, yedeğe düşülüyor:", (e as Error)?.message);
      // Ağ/5xx hatası → LemonSqueezy yedeği denenir
    }
  }

  // ---- LemonSqueezy (yedek — mevcut davranış) ----
  if (!billingConfigured()) {
    return Response.json({ ok: false, error: "Billing not configured" }, { status: 500 });
  }
  try {
    const url = await createCheckoutUrl({ email, userId });
    return Response.json({ ok: true, url, provider: "lemonsqueezy" });
  } catch (e) {
    return Response.json({ ok: false, error: (e as Error)?.message || "checkout failed" }, { status: 500 });
  }
}
