// Sektör modülleri + kurtarma + WA birim testleri: node scripts/test-sektor.mjs
// sector.ts / kurtarma.ts / wa-mesaj.ts TypeScript ile geçici klasöre derlenip
// ESM olarak içe aktarılır (test-sayi.mjs deseniyle aynı).
import { execFileSync } from "node:child_process";
import { rmSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { join } from "node:path";

const GECICI = ".tmp-sektor-test";
rmSync(GECICI, { recursive: true, force: true });
mkdirSync(GECICI, { recursive: true });

execFileSync(
  process.platform === "win32" ? "npx.cmd" : "npx",
  [
    "tsc",
    "src/lib/sector.ts",
    "src/lib/kurtarma.ts",
    "src/lib/wa-mesaj.ts",
    "--outDir", GECICI,
    "--module", "esnext",
    "--target", "es2020",
    "--moduleResolution", "bundler",
    "--skipLibCheck",
    "--rootDir", "src/lib",
  ],
  { stdio: "inherit", shell: process.platform === "win32" },
);

// Node ESM göreli içe aktarımlarda uzantı ister: "./sector" → "./sector.js".
const kurtarmaYol = join(GECICI, "kurtarma.js");
const kurtarmaIc = readFileSync(kurtarmaYol, "utf-8");
writeFileSync(kurtarmaYol, kurtarmaIc.replaceAll('"./sector"', '"./sector.js"'), "utf-8");

const sector = await import(pathToFileURL(join(GECICI, "sector.js")).href);
const kurtarma = await import(pathToFileURL(kurtarmaYol).href);
const wa = await import(pathToFileURL(join(GECICI, "wa-mesaj.js")).href);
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

console.log("== sector.ts ==");
// Garanti: ay gün sınırı, yıl geçişi, artık yıl
esit("garanti 31 Oca + 1 ay (Şub sonuna kırpar)", sector.garantiHesapla("2026-01-31", 1), "2026-02-28");
esit("garanti 15 Oca + 12 ay", sector.garantiHesapla("2026-01-15", 12), "2027-01-15");
esit("garanti 29 Şub 2024 (artık) + 12 ay", sector.garantiHesapla("2024-02-29", 12), "2025-02-28");
esit("garanti geçersiz tarih → aynen", sector.garantiHesapla("", 3), "");
esit("garanti ay<=0 → aynen", sector.garantiHesapla("2026-05-10", 0), "2026-05-10");

// Kalan borç
esit("kalan 100-30", sector.servisKalan(100, 30), 70);
esit("kalan negatif olmaz (50-100)", sector.servisKalan(50, 100), 0);
esit("kalan NaN güvenliği", sector.servisKalan(NaN, NaN), 0);

// Sayaç no + maskeleme
esit("sayacNo TS", sector.sayacNo("TS", 2026, 1), "TS-2026-0001");
esit("sayacNo KT 42", sector.sayacNo("KT", 2026, 42), "KT-2026-0042");
esit("maskeleSeri kısa", sector.maskeleSeri("123456"), "1****6");
esit("maskeleSeri uzun IMEI", sector.maskeleSeri("356938035643809"), "3569********09");
esit("maskeleSeri boş", sector.maskeleSeri(""), "");

// Sektör yardımcıları
test("sektorMu('terzi')", sector.sektorMu("terzi") === true);
test("sektorMu('abc') false", sector.sektorMu("abc") === false);
test("sektorMu(null) false", sector.sektorMu(null) === false);
esit("sektorVeyaTerzi(null) → terzi", sector.sektorVeyaTerzi(null), "terzi");
esit("sektorVeyaTerzi('ayakkabi') → ayakkabi", sector.sektorVeyaTerzi("ayakkabi"), "ayakkabi");
esit("SEKTORLER sayısı", sector.SEKTORLER.length, 4);
esit("SERVIS_DURUMLARI sayısı", sector.SERVIS_DURUMLARI.length, 10);
test("GIZLI_NESNELER dolu", sector.GIZLI_NESNELER.length >= 8);
esit("KURTARMA_DENEME_LIMITI", sector.KURTARMA_DENEME_LIMITI, 5);
esit("KURTARMA_KILIT_DK", sector.KURTARMA_KILIT_DK, 15);

// round2
esit("round2(1.239)", sector.round2(1.239), 1.24);
esit("round2(-3.456)", sector.round2(-3.456), -3.46);
esit("round2(NaN) → 0", sector.round2(NaN), 0);

console.log("\n== kurtarma.ts ==");
esit("normalizeAnneAdi boşluk+TR küçük", kurtarma.normalizeAnneAdi("  Meryem  "), "me");
esit("telefonSon4 boşluklu", kurtarma.telefonSon4("0552 123 45 67"), "4567");
esit("telefonSon4 kısa", kurtarma.telefonSon4("12"), "12");
test("pinGecerliMi('123456')", kurtarma.pinGecerliMi("123456") === true);
test("pinGecerliMi('12345') false", kurtarma.pinGecerliMi("12345") === false);
test("pinGecerliMi('1234567') false", kurtarma.pinGecerliMi("1234567") === false);
test("pinGecerliMi('abcdef') false", kurtarma.pinGecerliMi("abcdef") === false);

const userId = "test-user-1";
const kayit = {
  anne_ad_hash: kurtarma.hashAnneAdi(userId, "Meryem"),
  telefon_son4: kurtarma.telefonSon4("0552 123 45 67"),
  gizli_nesne: "Ay",
  pin_hash: kurtarma.hashPin(userId, "123456"),
  deneme: 0,
  kilitliye_kadar: null,
};
// Kurtarma ekranında kullanıcı anne adının SADECE ilk iki harfini girer.
const girdi = { anneAdi: "me", telefon: "05521234567", gizliNesne: "Ay", pin: "123456" };

test("hashAnneAdi deterministik", kurtarma.hashAnneAdi(userId, "Meryem") === kurtarma.hashAnneAdi(userId, "Meryem"));
test("hashAnneAdi kullanıcı salalı", kurtarma.hashAnneAdi(userId, "Meryem") !== kurtarma.hashAnneAdi("baska-user", "Meryem"));
test("hashPin kullanıcı salalı", kurtarma.hashPin(userId, "123456") !== kurtarma.hashPin("baska-user", "123456"));

const dogru = kurtarma.dogrula(kayit, girdi, userId);
test("doğru bilgiler → ok", dogru.ok === true);
test("doğru bilgiler → sayaç sıfır", dogru.yeniDeneme === 0);

const yanlisPin = kurtarma.dogrula(kayit, { ...girdi, pin: "654321" }, userId);
test("yanlış PIN → ok:false", yanlisPin.ok === false);
esit("yanlış PIN → kalan 4", yanlisPin.kalanDeneme, 4);
test("yanlış PIN → kilit yok", yanlisPin.kilitli === false);

const yanlisNesne = kurtarma.dogrula(kayit, { ...girdi, gizliNesne: "Güneş" }, userId);
test("yanlış gizli nesne → ok:false", yanlisNesne.ok === false);

// 5. başarısız deneme → kilit (yanlış PIN ile, deneme sayacı 4'ten başlar)
const sonDeneme = kurtarma.dogrula({ ...kayit, deneme: 4 }, { ...girdi, pin: "654321" }, userId);
test("5. deneme → kilit", sonDeneme.kilitli === true);
test("kilit → kilitliye_kadar dolu", typeof sonDeneme.yeniKilitliyeKadar === "string");

// Kilit sırasında doğru bilgi bile reddedilir
const kilitli = { ...kayit, deneme: 5, kilitliye_kadar: new Date(Date.now() + 60_000).toISOString() };
const kilitDeneme = kurtarma.dogrula(kilitli, girdi, userId);
test("kilitliyken ok:false", kilitDeneme.ok === false);
test("kilitliyken kilit:true", kilitDeneme.kilitli === true);

// Kilit süresi dolunca sayaç sıfırlanır ve işlem başarılı olur
const gecmisKilit = { ...kayit, deneme: 5, kilitliye_kadar: new Date(Date.now() - 60_000).toISOString() };
const cozulme = kurtarma.dogrula(gecmisKilit, girdi, userId);
test("süresi dolan kilit → tekrar deneyebilir", cozulme.ok === true);
test("süresi dolan kilit → sayaç sıfırlandı", cozulme.yeniDeneme === 0);

// Kayıt yok → genel mesaj (hesap varlığı sızmasın)
const yokSonuc = kurtarma.dogrula(null, girdi, userId);
test("kayıt yok → ok:false", yokSonuc.ok === false);
test("kayıt yok → genel mesaj", yokSonuc.mesaj.includes("eşleşmedi"));

// Jeton
const jeton = kurtarma.yeniJeton();
test("jeton uzunluğu (48 hex)", /^[0-9a-f]{48}$/.test(jeton));
test("jeton hash deterministik", kurtarma.hashJeton(jeton) === kurtarma.hashJeton(jeton));
test("farklı jeton → farklı hash", kurtarma.hashJeton(jeton) !== kurtarma.hashJeton(jeton + "x"));

console.log("\n== wa-mesaj.ts ==");
const vars = { ad: "Ayşe", hizmet: "Telefon", dukkan: "Test Dükkan", kod: "TS-2026-0001", tarih: "2026.01.10" };
const trMesaj = wa.waMesajKur("servis_kabul", vars, "tr");
test("TR servis_kabul → ad geçer", trMesaj.includes("Ayşe"));
test("TR servis_kabul → servis no geçer", trMesaj.includes("TS-2026-0001"));
const enMesaj = wa.waMesajKur("servis_kabul", vars, "en");
test("EN servis_kabul → İngilizce", enMesaj.includes("Hello"));
const deMesaj = wa.waMesajKur("servis_kabul", vars, "de");
test("DE servis_kabul → Almanca genel şablon (İngilizce karışmaz)", deMesaj.includes("Hallo") && !deMesaj.includes("Hello"));
const ozelMesaj = wa.waMesajKur("servis_kabul", vars, "tr", { servis_kabul: "Özel mesaj {ad}" });
esit("işletme özel şablon öncelikli", ozelMesaj, "Özel mesaj Ayşe");
const eskiMesaj = wa.waMesajKur("alindi", vars, "tr", "Eski {ad} metni");
esit("eski tip özel metin (alindi)", eskiMesaj, "Eski Ayşe metni");
const ktMesaj = wa.waMesajKur("kt_alindi", vars, "tr");
test("TR kt_alindi → sipariş no geçer", ktMesaj.includes("TS-2026-0001") || ktMesaj.includes("kod"));

esit("waDoldur tüm değişkenler", wa.waDoldur("{ad}-{hizmet}-{dukkan}-{kod}-{tarih}-{link}", { ...vars, link: "L" }), "Ayşe-Telefon-Test Dükkan-TS-2026-0001-2026.01.10-L");
esit("waNormalize TR yerel", wa.waNormalize("0552 123 45 67"), "905521234567");
esit("waNormalize 00 öneki", wa.waNormalize("00905521234567"), "905521234567");
esit("waNormalize boş", wa.waNormalize(""), "");
esit("waNormalize harf", wa.waNormalize("abc"), "");
const link = wa.waLink("05521234567", "merhaba dünya");
test("waLink wa.me biçimi", typeof link === "string" && link.startsWith("https://wa.me/905521234567?text="));
test("waLink kısa numara → null", wa.waLink("123", "x") === null);
test("ziyaretKodu biçimi", /^TZ-[0-9A-F]{4}-\d{2}$/.test(wa.ziyaretKodu("abcdef1234567890", 1)));

console.log(`\n${gecti} geçti, ${kaldi} kaldı`);
process.exit(kaldi ? 1 : 0);