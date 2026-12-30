// Abonelik/deneme yardımcısı birim testleri: node scripts/test-abonelik.mjs
// abonelik.ts saf mantıktır (bağımlılık yok); tsc ile geçici klasöre derlenir.
import { execFileSync } from "node:child_process";
import { rmSync, mkdirSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { join } from "node:path";

const GECICI = ".tmp-abonelik-test";
rmSync(GECICI, { recursive: true, force: true });
mkdirSync(GECICI, { recursive: true });

execFileSync(
  process.platform === "win32" ? "npx.cmd" : "npx",
  [
    "tsc",
    "src/lib/abonelik.ts",
    "--outDir", GECICI,
    "--module", "esnext",
    "--target", "es2020",
    "--moduleResolution", "bundler",
    "--skipLibCheck",
    "--rootDir", "src/lib",
  ],
  { stdio: "inherit", shell: process.platform === "win32" },
);

const ab = await import(pathToFileURL(join(GECICI, "abonelik.js")).href);
rmSync(GECICI, { recursive: true, force: true });

let gecti = 0;
let kaldi = 0;
function test(ad, dogru, detay = "") {
  if (dogru) gecti++;
  else kaldi++;
  console.log(`${dogru ? "OK  " : "FAIL"} ${ad}${detay ? ` — ${detay}` : ""}`);
}
function esit(ad, gercek, beklenen) {
  const ok = gercek === beklenen;
  test(ad, ok, ok ? "" : `bulunan=${JSON.stringify(gercek)} beklenen=${JSON.stringify(beklenen)}`);
}

const simdi = new Date("2026-01-10T12:00:00Z");
const gun = 24 * 60 * 60 * 1000;

console.log("== denemeBitisi ==");
esit("kayıt + 7 gün", ab.denemeBitisi(simdi).getTime(), simdi.getTime() + 7 * gun);

console.log("\n== trialGunKalan ==");
esit("yeni kullanıcı → 7", ab.trialGunKalan({ plan: "free", trialEndsAt: new Date(simdi.getTime() + 7 * gun) }, simdi), 7);
esit("3,5 gün geçmiş → 4 (yukarı yuvarla)", ab.trialGunKalan({ plan: "free", trialEndsAt: new Date(simdi.getTime() + 3.5 * gun) }, simdi), 4);
esit("deneme tam bugün bitiyor → 0", ab.trialGunKalan({ plan: "free", trialEndsAt: new Date(simdi.getTime()) }, simdi), 0);
esit("8 gün geçmiş → -1", ab.trialGunKalan({ plan: "free", trialEndsAt: new Date(simdi.getTime() - gun) }, simdi), -1);
esit("pro → MAX_SAFE_INTEGER", ab.trialGunKalan({ plan: "pro", trialEndsAt: new Date(simdi.getTime() - 100 * gun) }, simdi), Number.MAX_SAFE_INTEGER);
esit("trialEndsAt yok → cömert 7", ab.trialGunKalan({ plan: "free" }, simdi), 7);
esit("trialEndsAt null → cömert 7", ab.trialGunKalan({ plan: "free", trialEndsAt: null }, simdi), 7);

console.log("\n== abonelikKilitli ==");
test("deneme sürüyor → kilit YOK", ab.abonelikKilitli({ plan: "free", trialEndsAt: new Date(simdi.getTime() + gun) }, simdi) === false);
test("deneme bitti + free → KİLİTLİ", ab.abonelikKilitli({ plan: "free", trialEndsAt: new Date(simdi.getTime() - gun) }, simdi) === true);
test("pro (süresi geçmiş olsa bile) → kilit YOK", ab.abonelikKilitli({ plan: "pro", trialEndsAt: new Date(simdi.getTime() - 100 * gun) }, simdi) === false);
test("admin → kilit YOK (muaf)", ab.abonelikKilitli({ plan: "free", role: "admin", trialEndsAt: new Date(simdi.getTime() - 100 * gun) }, simdi) === false);
test("trialEndsAt yok → kilit YOK (fail-safe)", ab.abonelikKilitli({ plan: "free" }, simdi) === false);
test("trialEndsAt null → kilit YOK (fail-safe)", ab.abonelikKilitli({ plan: "free", trialEndsAt: null }, simdi) === false);
test("bozuk tarih → kilit YOK (fail-safe)", ab.abonelikKilitli({ plan: "free", trialEndsAt: "bozuk" }, simdi) === false);
test("tam sınır anı (==) → henüz kilit YOK", ab.abonelikKilitli({ plan: "free", trialEndsAt: new Date(simdi.getTime()) }, simdi) === false);
test("sınır + 1 ms → KİLİTLİ", ab.abonelikKilitli({ plan: "free", trialEndsAt: new Date(simdi.getTime()) }, new Date(simdi.getTime() + 1)) === true);

console.log(`\n${gecti} geçti, ${kaldi} kaldı`);
process.exit(kaldi ? 1 : 0);