import { polarConfigured, polarDefaultPlan, createPolarCheckout, polarPublicLink, POLAR_PLANS, PolarValidationError, type PolarPlanKey } from "@/lib/polar";
import { getSession } from "@/lib/auth/session";

export const dynamic = "force-dynamic";

/**
 * ÖDEME CHECKOUT — POLAR BİRİNCİL (dil-farkındalıklı)
 * =====================================================
 * Plan seçimi (talimat: "Türkiye dilinde TR olana, yabancılar global olana"):
 *   1. İstemci açıkça `plan` gönderdiyse o (monthly | tr | naija)
 *   2. Değilse `locale` gönderildiye: "tr" → Türkiye Özel Tarife ($3/ay),
 *      diğer diller → TailorLedger Monthly global ($5/ay)
 *   3. locale da yoksa POLAR_DEFAULT_PLAN env (varsayılan: tr)
 *
 * Sağlayıcı davranışı:
 *   - POLAR_ACCESS_TOKEN tanımlıysa Polar Checkout Session üretilir
 *     (external_customer_id = oturum userId → sipariş hesapla kesin eşlenir).
 *   - Token YOKSA veya Polar ağ/5xx hatasındaysa: HERKESZE AÇIK Polar
 *     checkout linki döner (locale'e göre) — sunucu yapılandırması gerektirmez.
 *     LemonSqueezy'ye YÖNLENDİRME YAPILMAZ (kullanıcı talebi: abone ol → Polar).
 *     LemonSqueezy kodu (src/lib/billing.ts) olduğu gibi durur; yalnızca
 *     mevcut LS aboneliği iptali (cancel) için kullanılır.
 *   - Polar 422 (örn. geçersiz email domain) → veri hatası: 400 dön, link YOK.
 *
 * Güvenlik: OTURUM ZORUNLUDUR — Pro aboneliği bir hesaba işlenir; oturumsuz ödeme
 * hiçbir kullanıcıya eşlenemez (401 auth_required döner). Atıf (userId/email) her
 * zaman OTURUMDAN alınır; istemci gövdesindeki email/userId'e güvenilmez (yalnızca
 * oturum e-postası boşsa yedek). Anonim "para ver, Pro'yu kaybetti" durumu kapalı.
 */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as {
    email?: string;
    userId?: string;
    plan?: string;
    locale?: string;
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

  // GÜVENLİK + BÜTÜNLÜK: Pro aboneliği bir HESABA işlenir. Ödeme ancak oturumun
  // userId+e-postasıyla eşlenirse Polar webhook'u Pro'yu o hesaba verebilir.
  // OTURUM YOKSA ÖDEME BAŞLAMAZ: anonim ödeme hiçbir hesaba bağlanamaz → kullanıcı
  // para verir, Pro'yu alamaz (webhook kullanıcıyı çözemez). İstemci (Pricing.goPro)
  // anonimse önce /giris'e yönlendirir; bu kontrol alttaki kesin güvencedir.
  if (!sessionUserId) {
    return Response.json({ ok: false, error: "auth_required" }, { status: 401 });
  }

  const email = sessionEmail || body.email;
  const userId = sessionUserId || body.userId;

  // ---- Plan seçimi: açık plan > locale (tr→TR, diğer→global) > env varsayılanı ----
  const planReq = String(body.plan || "").trim().toLowerCase();
  const locale = String(body.locale || "").trim().toLowerCase();
  let plan: PolarPlanKey;
  if ((POLAR_PLANS as readonly string[]).includes(planReq)) {
    plan = planReq as PolarPlanKey;
  } else if (locale.startsWith("tr")) {
    plan = "tr"; // Türkiye'de / Türkçe arayüzda → Türkiye Özel Tarife
  } else if (locale) {
    plan = "monthly"; // Diğer tüm diller → global tarife
  } else {
    plan = polarDefaultPlan();
  }

  // ---- Polar session (token tanımlıysa; kullanıcı atıflı) ----
  if (polarConfigured()) {
    try {
      const url = await createPolarCheckout({ plan, email, userId });
      return Response.json({ ok: true, url, provider: "polar", plan });
    } catch (e) {
      if (e instanceof PolarValidationError) {
        // Veri kaynaklı hata (örn. e-posta domain'i reddedildi): sessizce farklı
        // sağlayıcıya düşürme — istemeye açık hata döndür.
        console.error("[billing/checkout] polar doğrulama hatası:", e.message);
        return Response.json({ ok: false, error: "invalid_checkout_data" }, { status: 400 });
      }
      // Ağ/5xx → herkese açık Polar linkine düş (Polar'a yönlendirme sürekliliği)
      console.error("[billing/checkout] polar başarısız, açık Polar linkine düşülüyor:", (e as Error)?.message);
    }
  }

  // ---- Herkese açık Polar checkout linki (sunucu yapılandırması gerektirmez) ----
  return Response.json({ ok: true, url: polarPublicLink(plan), provider: "polar-link", plan });
}
