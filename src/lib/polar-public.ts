/**
 * POLAR — İSTEMCİ GÜVENLİ PAYLAŞIM BİLGİLERİ
 * ===========================================
 * Bu modül SADECE NEXT_PUBLIC_* env'lerini ve herkese açık varsayılanları içerir;
 * sunucu sırları (POLAR_ACCESS_TOKEN, POLAR_WEBHOOK_SECRET) ASLA buraya konmaz.
 * Bileşenler (Pricing, KilitEkrani) bunu güvenle içe aktarabilir.
 *
 * Doğrudan checkout linkleri: Polar "Checkout Link"leri herkese açık paylaşılabilir
 * URL'lerdir (kullanıcı oturumu gerektirmez). Ana buton ise /api/billing/checkout
 * üzerinden session üretir (kullanıcı atıflı: external_customer_id + email prefill).
 */

export type PolarPlanKey = "monthly" | "tr" | "naija";

/** Herkese açık doğrudan ödeme linkleri (env ile değiştirilebilir). */
export const POLAR_DIRECT_LINKS: Record<PolarPlanKey, string> = {
  monthly:
    process.env.NEXT_PUBLIC_POLAR_LINK_MONTHLY ||
    "https://buy.polar.sh/polar_cl_Lb6C7NUnrIP1u43szym4EELlESEb0nReJcAeh3x3QmM",
  tr:
    process.env.NEXT_PUBLIC_POLAR_LINK_TR ||
    "https://buy.polar.sh/polar_cl_vJj2d3ZtZmHpQN03Iloc23jWTD6yDc5tIgPAr2xnXiN",
  naija:
    process.env.NEXT_PUBLIC_POLAR_LINK_NAIJA ||
    "https://buy.polar.sh/polar_cl_xU8Cw3YKSPO24tWpsbH2v5p4MFYVfiyfA83H912CPp0",
};

/** Gösterim fiyatları (USD) — Polar kataloğuyla birebir (env ile değiştirilebilir). */
export const POLAR_PRICES: Record<PolarPlanKey, number> = {
  monthly: Number(process.env.NEXT_PUBLIC_POLAR_PRICE_MONTHLY) || 5,
  tr: Number(process.env.NEXT_PUBLIC_POLAR_PRICE_TR) || 3,
  naija: Number(process.env.NEXT_PUBLIC_POLAR_PRICE_NAIJA) || 2,
};

/** Plan etiketleri (görsel metinler — ödeme sembolü değil, bilgilendirme). */
export const POLAR_PLAN_LABELS: Record<PolarPlanKey, { tr: string; en: string; oneTime: boolean }> = {
  monthly: { tr: "TailorLedger Monthly", en: "TailorLedger Monthly", oneTime: false },
  tr: { tr: "Türkiye Özel Tarife", en: "Türkiye Özel Tarife", oneTime: false },
  naija: { tr: "Naija Özel Plan", en: "Special plan for our Naija brothers", oneTime: true },
};
