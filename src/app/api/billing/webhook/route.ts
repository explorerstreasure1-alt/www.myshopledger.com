export const dynamic = "force-dynamic";

/**
 * Lemon Squeezy webhook — DEVRE DIŞI (410 Gone).
 * ==============================================
 * Ödeme sağlayıcısı POLAR'a taşındı (§3). Abonelik yaşam döngüsü artık
 * /api/billing/polar-webhook üzerinden işleniyor (imza doğrulamalı).
 * Bu uç nokta bilinçli olarak kalıcı olarak kapatılmıştır; eski LS entegrasyonu
 * yeniden etkinleştirilmez.
 */
export async function POST() {
  return Response.json(
    { ok: false, error: "provider_deprecated", message: "Lemon Squeezy entegrasyonu devre dışı. Ödeme sağlayıcısı: Polar." },
    { status: 410 }
  );
}
