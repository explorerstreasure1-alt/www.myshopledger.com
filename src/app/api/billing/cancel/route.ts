import { NextResponse } from "next/server";
import { getSession } from "@/lib/auth/session";
import { createPolarPortalUrl, polarConfigured } from "@/lib/polar";

export const dynamic = "force-dynamic";

/**
 * ABONELİK YÖNETİMİ (Polar) — eski Lemon Squeezy iptali KALDIRILDI.
 * ==================================================================
 * POST /api/billing/cancel → Polar müşteri portalı oturumu açar ve { url } döner.
 * Kullanıcı portalda aboneliğini YÖNETİR/İPTAL EDER (Polar'ın resmi akışı);
 * iptal Polar webhook'u (subscription.revoked) üzerinden users.plan'e işlenir.
 *
 * Neden doğrudan "DELETE subscription" yok: Polar abonelik kimliği uygulamada
 * saklanmaz; müşteri eşlemesi external_customer_id (userId) üzerindendir ve
 * portal bu eşlemeyi sunucu tarafında çözer. Ödeme sağlayıcısı POLAR'dır (§3).
 */
export async function POST(req: Request) {
  const session = await getSession();
  if (!session) {
    return NextResponse.json({ ok: false, error: "unauthorized" }, { status: 401 });
  }
  if (!polarConfigured()) {
    return NextResponse.json({ ok: false, error: "billing_not_configured" }, { status: 503 });
  }
  try {
    const url = new URL(req.url);
    const origin = url.origin;
    const returnUrl = `${origin}/hesabim#abonelik`;
    const portalUrl = await createPolarPortalUrl({ userId: session.userId, returnUrl });
    return NextResponse.json({ ok: true, url: portalUrl });
  } catch (e) {
    const msg = (e as Error)?.message || "";
    // Müşteri bulunamadı = henüz Polar'da kaydı yok (satın almadı)
    if (/404|422|not found/i.test(msg)) {
      return NextResponse.json({ ok: false, error: "no_subscription" }, { status: 404 });
    }
    console.error("[billing/cancel] portal hatası:", msg);
    return NextResponse.json({ ok: false, error: "portal_failed" }, { status: 502 });
  }
}
