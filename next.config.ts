import type { NextConfig } from "next";

/**
 * GÜVENLİK BAŞLIKLARI (tüm rotalara uygulanır):
 * - X-Content-Type-Options: tarayıcının MIME tahminini kapatır (drive-by download/sniff engeli).
 * - X-Frame-Options + Content-Security-Policy frame-ancestors: tıklama katmanı (clickjacking)
 *   engeli — uygulama hiçbir yerde iframe olarak gömülmez.
 * - Referrer-Policy: üçüncü taraflara yalnızca origin sızar (token/URL detayı sızmaz).
 * - Permissions-Policy: uygulama kullanmayan yetkileri (kamera/konum/ödeme/usb) kapatır.
 *   MİKROFON bilinçli olarak kapalı DEĞİL — sesli giriş (Web Speech) için varsayılan serbest.
 * - Strict-Transport-Security: HTTPS'te bağlamayı kilitler (düz HTTP'de tarayıcı yok sayar).
 * NOT: Tam CSP (script-src nonce'lu) bilinçli olarak EKLENMEDİ — Next.js runtime inline
 * script'leri + Google Fonts mevcut kurulumu kırar; React varsayılan kaçışları +
 * dangerouslySetInnerHTML kullanılmaması XSS yüzeyini zaten kapatır.
 */
const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), geolocation=(), payment=(), usb=()" },
  { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
] as const;

const nextConfig: NextConfig = {
  serverExternalPackages: ["exceljs", "pg"],
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          ...securityHeaders.map((h) => ({ key: h.key, value: h.value })),
          // frame-ancestors X-Frame-Options'ın modern karşılığı (ikisi birlikte)
          { key: "Content-Security-Policy", value: "frame-ancestors 'self'" },
        ],
      },
    ];
  },
};

export default nextConfig;
