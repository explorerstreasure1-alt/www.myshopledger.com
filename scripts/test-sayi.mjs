// Rakam çözümleyici testi: node scripts/test-sayi.mjs
// format.ts TypeScript ile geçici bir klasöre derlenip ESM olarak içe aktarılır.
import { execFileSync } from "node:child_process";
import { rmSync, mkdirSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { join } from "node:path";

const GECICI = ".tmp-sayi-test";
rmSync(GECICI, { recursive: true, force: true });
mkdirSync(GECICI, { recursive: true });

execFileSync(
  process.platform === "win32" ? "npx.cmd" : "npx",
  [
    "tsc",
    "src/lib/format.ts",
    "--outDir", GECICI,
    "--module", "esnext",
    "--target", "es2020",
    "--moduleResolution", "bundler",
    "--skipLibCheck",
    "--rootDir", "src/lib",
  ],
  { stdio: "inherit", shell: process.platform === "win32" },
);

const { parseSayi, toLatinDigits } = await import(pathToFileURL(join(GECICI, "format.js")).href);
rmSync(GECICI, { recursive: true, force: true });

const testler = [
  ["450", 450, "Latin"],
  ["450.75", 450.75, "Latin ondalik"],
  ["1.250,75", 1250.75, "TR binlik ayraci"],
  ["1,250.75", 1250.75, "EN binlik ayraci"],
  ["٤٥٠", 450, "ARAP-Hind rakamlari"],
  ["٤٥٠٫٥٠", 450.5, "ARAP ondalik ayraci (U+066B)"],
  ["١٬٢٥٠", 1250, "ARAP binlik ayraci (U+066C)"],
  ["۱۲۳", 123, "FARS rakamlari"],
  ["۴۵۰", 450, "FARS rakamlari 2"],
  ["९९", 99, "DEVANAGARI rakamlari"],
  ["٥٠٠ ر.س", 500, "ARAP para birimi eki"],
  ["₺1.250,75", 1250.75, "TL sembollu"],
  ["$1,250", 1250, "Dolar + binlik"],
  ["abc", null, "Gecersiz metin"],
  ["", null, "Bos"],
  ["0", 0, "Sifir"],
];

let gecti = 0;
let kaldi = 0;
for (const [girdi, beklenen, aciklama] of testler) {
  const sonuc = parseSayi(girdi);
  const ok = sonuc === beklenen;
  if (ok) gecti++;
  else kaldi++;
  console.log(`${ok ? "OK  " : "FAIL"} ${aciklama.padEnd(28)} "${girdi}" -> ${sonuc} (beklenen ${beklenen})`);
}

console.log("\nHarfler korunuyor mu:", JSON.stringify(toLatinDigits("Kesim ٤٥٠")));
console.log(`\n${gecti} gecti, ${kaldi} kaldi`);
process.exit(kaldi ? 1 : 0);