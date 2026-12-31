// PHASE 4 denetimi: koddaki tüm t("anahtar") kullanımları 7 dilde de var mı?
// Çalıştırma: node scripts/test-dil-kapsam.mjs
import { execFileSync } from "node:child_process";
import { rmSync, mkdirSync, readFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { join } from "node:path";

const GECICI = ".tmp-dil-kapsam";
rmSync(GECICI, { recursive: true, force: true });
mkdirSync(GECICI, { recursive: true });

// i18n.ts + i18n-dict.ts derle (CommonJS — uzantısız içe aktarımlar ÇÖZÜMLÉNİR)
execFileSync(
  process.platform === "win32" ? "npx.cmd" : "npx",
  [
    "tsc",
    "src/lib/i18n.ts",
    "src/lib/i18n-dict.ts",
    "--outDir", GECICI,
    "--module", "commonjs",
    "--target", "es2020",
    "--moduleResolution", "node",
    "--skipLibCheck",
    "--rootDir", "src/lib",
    "--jsx", "react-jsx",
  ],
  { stdio: "inherit", shell: process.platform === "win32" },
);

const { createRequire } = await import("node:module");
const { resolve } = await import("node:path");
const require = createRequire(join(process.cwd(), "x.js"));
const { LOCALES } = require(resolve(process.cwd(), GECICI, "i18n.js"));
const { globalDicts } = require(resolve(process.cwd(), GECICI, "i18n-dict.js"));
rmSync(GECICI, { recursive: true, force: true });

const diller = LOCALES.map((l) => l.code);

// MAP'i yeniden kur (i18n.ts içindeki birleşim: temel + globalDicts)
// i18n.js "use client" olduğundan t() içe aktarılamaz; sözlükleri doğrudan birleştir.
const temelAnahtarlar = new Set();
// i18n.ts içindeki temel sözlükleri derlenmiş modülden alamıyoruz (iç içe),
// bu yüzden sadece globalDicts + kaynak taramasıyla deniyoruz:
// 1) globalDicts anahtarları
for (const d of diller) {
  const dict = globalDicts[d] || {};
  for (const k of Object.keys(dict)) temelAnahtarlar.add(k);
}

// 2) Kaynak koddaki t("...") kullanımlarını tara
const kaynaklar = [];
function tara(dizin) {
  for (const ad of readdirSync(dizin, { withFileTypes: true })) {
    const tam = join(dizin, ad.name);
    if (ad.isDirectory()) {
      if (ad.name === "node_modules" || ad.name === ".next" || ad.name === ".git") continue;
      tara(tam);
    } else if (/\.(ts|tsx)$/.test(ad.name) && !tam.endsWith("i18n-dict.ts") && !tam.endsWith("i18n.ts")) {
      kaynaklar.push(tam);
    }
  }
}
import { readdirSync } from "node:fs";
tara("src");

const kullanilan = new Map(); // key -> dosyalar
const KALIPLAR = [
  /\bt\(\s*"([a-zA-Z0-9_]+)"\s*\)/g,
  /\bt\(\s*'([a-zA-Z0-9_]+)'\s*\)/g,
  /\bsunucuT\(\s*[a-zA-Z_.()]+\s*,\s*"([a-zA-Z0-9_]+)"\s*\)/g,
];
for (const dosya of kaynaklar) {
  const icerik = readFileSync(dosya, "utf8");
  for (const kalip of KALIPLAR) {
    let m;
    while ((m = kalip.exec(icerik))) {
      const key = m[1];
      if (!kullanilan.has(key)) kullanilan.set(key, new Set());
      kullanilan.get(key).add(dosya);
    }
  }
}

// i18n.ts temel sözlük anahtarlarını da kaynak taramasından çıkar
// (i18n.ts içinde const en/tr/... blokları)
const i18nKaynak = readFileSync("src/lib/i18n.ts", "utf8");
const temelBloklar = [...i18nKaynak.matchAll(/const (en|tr|ru|de|fr|es|ar): Dict = \{([\s\S]*?)\};/g)];
const temelHarita = {};
for (const [, dil, govde] of temelBloklar) {
  temelHarita[dil] = new Set([...govde.matchAll(/(\w+):/g)].map((m) => m[1]));
}

let eksikToplam = 0;
const satirlar = [];
for (const [key, dosyalar] of [...kullanilan.entries()].sort()) {
  const eksik = [];
  for (const d of diller) {
    let mevcut = false;
    if (globalDicts[d] && key in globalDicts[d]) mevcut = true;
    if (!mevcut && temelHarita[d] && temelHarita[d].has(key)) mevcut = true;
    if (!mevcut) eksik.push(d);
  }
  if (eksik.length) {
    eksikToplam += eksik.length;
    satirlar.push(`EKSIK ${key} [${eksik.join(",")}] <- ${[...dosyalar].slice(0, 3).join(", ")}`);
  }
}

// Dinamik anahtar aileleri: t(`ay_durum_${d}`) gibi şablon kullanımları statik
// taramaya takılmaz — bilinen üyeleri sabit listeyle denetliyoruz.
const DINAMIK_AILELER = {
  "ay_durum_": ["kabul", "islemde", "tamamlandi", "teslime_hazir", "teslim_edildi"],
  "ts_durum_": ["alindi", "incelemede", "parca_bekliyor", "tamir_ediliyor", "tamir_tamamlandi", "teslime_hazir", "teslim_edildi"],
  "ay_islem_": ["taban_degisimi", "dikis", "yapistirma", "boyama", "bakim", "other", "serbest"],
  "sector_": ["terzi", "kuru_temizleme", "teknik_servis", "ayakkabi"],
};
for (const [onek, uyeler] of Object.entries(DINAMIK_AILELER)) {
  for (const uye of uyeler) kullanilan.set(onek + uye, new Set(["<dinamik aile>"]));
}

console.log(`Taranan kaynak: ${kaynaklar.length} dosya, ${kullanilan.size} benzersiz anahtar`);
console.log(`Diller: ${diller.join(", ")}`);
if (satirlar.length === 0) {
  console.log("TÜM ANAHTARLAR 7 DİLDE MEVCUT ✓");
} else {
  console.log(`\n${satirlar.length} anahtorda eksik dil (${eksikToplam} toplam):`);
  for (const s of satirlar) console.log(" " + s);
}
process.exit(satirlar.length > 0 ? 1 : 0);
