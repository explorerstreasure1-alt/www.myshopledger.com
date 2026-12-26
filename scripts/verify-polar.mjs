/**
 * POLAR YAPILANDIRMA DOĞRULAMA
 * ============================
 * .env.local'daki POLAR_ACCESS_TOKEN ile Polar API'sine bağlanır ve
 * polar.ts'de tanımlı ürün kimliklerinin org'da GERÇEKTEN var olduğunu doğrular.
 * (Uydurma/ölen ürün ID'leri production'da checkout 404/422 üretir.)
 *
 * Kullanım: node scripts/verify-polar.mjs
 */
import { config as loadEnv } from "dotenv";

loadEnv({ path: ".env.local", quiet: true });

const TOKEN = (process.env.POLAR_ACCESS_TOKEN || "").trim();
const BASE = (process.env.POLAR_ENV || "").trim() === "sandbox"
  ? "https://sandbox-api.polar.sh"
  : "https://api.polar.sh";

const PRODUCTS = {
  monthly: (process.env.POLAR_PRODUCT_ID_MONTHLY || "").trim() || "431c4056-4b42-4660-a102-517dbf89e21d",
  tr: (process.env.POLAR_PRODUCT_ID_TR || "").trim() || "2d1215f3-65a0-4b2f-a6d8-ef082c58ade7",
  naija: (process.env.POLAR_PRODUCT_ID_NAIJA || "").trim() || "519846a3-36f0-4b21-8254-d6dd35f5232c",
};

if (!TOKEN) {
  console.error("POLAR_ACCESS_TOKEN .env.local'da yok.");
  process.exit(2);
}

const headers = { Authorization: `Bearer ${TOKEN}`, "Polar-Version": "2026-10" };

// Her ürün kimliğini TEK TEK doğrula (GET /v1/products/{id})
let sorun = 0;
for (const [ad, id] of Object.entries(PRODUCTS)) {
  try {
    const r = await fetch(`${BASE}/v1/products/${encodeURIComponent(id)}`, { headers });
    if (r.ok) {
      const p = await r.json();
      console.log(`OK  ${ad}: ${p.name} (${p.priceCurrency ?? "?"} ${p.priceAmount ?? "?"})`);
    } else {
      console.log(`YOK ${ad}: ${id} → HTTP ${r.status}`);
      sorun++;
    }
  } catch (e) {
    console.log(`HATA ${ad}: ${e.message}`);
    sorun++;
  }
}
process.exit(sorun > 0 ? 1 : 0);
