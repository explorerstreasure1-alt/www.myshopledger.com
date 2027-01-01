// Telefon E.164 normalizasyonu + ülke/dil haritası birim testleri.
// Çalıştırma: node scripts/test-telefon.mjs
// (desen: test-sayi.mjs / test-abonelik.mjs — tsc ile geçici derleme, ESM import)
import { execFileSync } from "node:child_process";
import { rmSync, mkdirSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { join } from "node:path";

const GECICI = ".tmp-telefon-test";
rmSync(GECICI, { recursive: true, force: true });
mkdirSync(GECICI, { recursive: true });

execFileSync(
  process.platform === "win32" ? "npx.cmd" : "npx",
  [
    "tsc",
    "src/lib/telefon.ts",
    "src/lib/ulkeler.ts",
    "--outDir", GECICI,
    "--module", "esnext",
    "--target", "es2020",
    "--moduleResolution", "bundler",
    "--skipLibCheck",
    "--rootDir", "src/lib",
  ],
  { stdio: "inherit", shell: process.platform === "win32" },
);

const { normalizeTelefonE164, telefonE164GecerliMi } = await import(pathToFileURL(join(GECICI, "telefon.js")).href);
const { ULKELER, ulkeDili, ulkeKodBul } = await import(pathToFileURL(join(GECICI, "ulkeler.js")).href);
rmSync(GECICI, { recursive: true, force: true });

let pass = 0;
let fail = 0;
function check(ad, gercek, beklenen) {
  const ok = gercek === beklenen;
  if (ok) pass++;
  else fail++;
  console.log(`${ok ? "OK " : "FAIL"} ${ad}${ok ? "" : ` — bulunan: ${JSON.stringify(gercek)}, beklenen: ${JSON.stringify(beklenen)}`}`);
}

console.log("== normalizeTelefonE164 ==");
// TR yerel formatlar (ülke varsayılanı TR) → aynı E.164 anahtarı
check("TR 0552 boşluklu", normalizeTelefonE164("0552 123 45 67", "TR"), "+905521234567");
check("TR 0552 bitişik", normalizeTelefonE164("05521234567", "TR"), "+905521234567");
check("TR 0090 önekli", normalizeTelefonE164("00905521234567", "TR"), "+905521234567");
check("TR +90 international", normalizeTelefonE164("+905521234567"), "+905521234567");
check("TR +90 boşluklu", normalizeTelefonE164("+90 552 123 45 67"), "+905521234567");
// Farklı biçimler AYNI anahtara düşer (PHASE 12 §1: biçim tutarsızlığı = çift hesap)
check("biçim bağımsız eşitlik", normalizeTelefonE164("0552 123 45 67", "TR"), normalizeTelefonE164("+905521234567"));
// Uluslararası
check("DE mobil", normalizeTelefonE164("+49 151 23456789"), "+4915123456789");
check("US", normalizeTelefonE164("+1 415 555 2671"), "+14155552671");
check("GB", normalizeTelefonE164("+44 7911 123456"), "+447911123456");
check("FR", normalizeTelefonE164("+33 6 12 34 56 78"), "+33612345678");
// Ülke seçimi yerel formatı belirler
check("DE yerel (ülke=DE)", normalizeTelefonE164("015123456789", "DE"), "+4915123456789");
// Geçersiz/garip girdiler → "" (hesaba yazılmaz, indeks dışı)
check("boş", normalizeTelefonE164(""), "");
check("null", normalizeTelefonE164(null), "");
check("undefined", normalizeTelefonE164(undefined), "");
check("metin", normalizeTelefonE164("abc"), "");
check("çok kısa", normalizeTelefonE164("123"), "");
check("geçersiz uzunluk", normalizeTelefonE164("+99999999999999999"), "");
check("TR yerel ama geçersiz", normalizeTelefonE164("0552123", "TR"), "");

console.log("\n== telefonE164GecerliMi ==");
check("geçerli +90", telefonE164GecerliMi("+905521234567"), true);
check("geçerli +1", telefonE164GecerliMi("+14155552671"), true);
check("kısa", telefonE164GecerliMi("+9055212"), false);
check("boş", telefonE164GecerliMi(""), false);
check("harf", telefonE164GecerliMi("abc"), false);
check("+0 ile başlar", telefonE164GecerliMi("+05521234567"), false);

console.log("\n== ULKELER / ulkeDili (PHASE 2/3 merkezi eşleme) ==");
const desteklenen = new Set(["en", "tr", "ru", "de", "fr", "es", "ar"]);
check("TR→tr", ulkeDili("TR"), "tr");
check("tr küçük harf→tr", ulkeDili("tr"), "tr");
check("DE→de", ulkeDili("DE"), "de");
check("AT→de", ulkeDili("AT"), "de");
check("FR→fr", ulkeDili("FR"), "fr");
check("ES→es", ulkeDili("ES"), "es");
check("RU→ru", ulkeDili("RU"), "ru");
check("BY→ru", ulkeDili("BY"), "ru");
check("SA→ar", ulkeDili("SA"), "ar");
check("AE→ar", ulkeDili("AE"), "ar");
check("EG→ar", ulkeDili("EG"), "ar");
check("GB→en", ulkeDili("GB"), "en");
check("US→en", ulkeDili("US"), "en");
check("NG→en", ulkeDili("NG"), "en");
check("desteklenmeyen dil (IT)→null", ulkeDili("IT"), null);
check("çok dilli (CH)→null (tarayıcı sinyali kazanır)", ulkeDili("CH"), null);
check("bilinmeyen ülke→null", ulkeDili("XX"), null);
check("boş→null", ulkeDili(""), null);
// Liste bütünlüğü
const kodlar = ULKELER.map((u) => u.kod);
check("ülke kodları benzersiz", new Set(kodlar).size, kodlar.length);
check("tüm dial '+' ile başlar", ULKELER.every((u) => u.dial.startsWith("+")), true);
check("tüm dil değerleri destekli veya null", ULKELER.every((u) => u.dil === null || desteklenen.has(u.dil)), true);
check("TR listede", ulkeKodBul("TR") !== null, true);
check("bilinmeyen kod→null", ulkeKodBul("ZZ"), null);

console.log(`\nSonuç: ${pass} geçti, ${fail} kaldı`);
process.exit(fail > 0 ? 1 : 0);