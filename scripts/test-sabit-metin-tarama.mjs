// PHASE 4 denetimi: t() dışına çıkmış sabit Türkçe arayüz metni var mı?
// Yorum/JSX-comment satırları ayıklanır; yalnızca render edilen metinler raporlanır.
// Çalıştırma: node scripts/test-sabit-metin-tarama.mjs
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";

const trChars = /[şğıöüçŞĞİÖÜÇ]/;
const kokler = ["src/app", "src/components"];
const sonuclar = [];

function yuru(dizin) {
  for (const e of readdirSync(dizin, { withFileTypes: true })) {
    const p = join(dizin, e.name);
    if (e.isDirectory()) yuru(p);
    else if (/\.(tsx|ts)$/.test(e.name)) {
      const kaynak = readFileSync(p, "utf8");
      const satirlar = kaynak.split("\n");
      let blokIcinde = false;
      satirlar.forEach((l, i) => {
        const t = l.trim();
        if (blokIcinde) { if (t.includes("*/")) blokIcinde = false; return; }
        if (t.startsWith("/*")) { if (!t.includes("*/")) blokIcinde = true; return; }
        if (t.startsWith("//") || t.startsWith("*")) return;
        const temiz = l.replace(/\{\/\*.*?\*\/\}/g, "");
        if (!trChars.test(temiz)) return;
        // t() / sunucuT() / hata-eşleme tabloları üzerinden geçen metiller serbest
        if (/\bt\(|sunucuT\(|_METINLERI|HATA_METINLERI/.test(temiz)) return;
        sonuclar.push(`${p}:${i + 1}: ${t.slice(0, 170)}`);
      });
    }
  }
}

kokler.forEach(yuru);
console.log(`Toplam ${sonuclar.length} aday satır`);
console.log(sonuclar.slice(0, 100).join("\n"));
process.exit(0);
