/**
 * T4: EŞZAMANLI KAYIT TESTİ — 100 paralel kayıt, PIN çakışması VAR OLMAMALI
 * ===========================================================================
 * Talimat §3: "Aynı anda birden fazla kullanıcı kayıt olduğunda da PIN çakışması
 * yaşanmamalı." — test, 100 kayıt isteğini AYNI ANDA gönderir ve şunları doğrular:
 *   1. 100 isteğin tümü 200 döner (hesaplar oluşur)
 *   2. Her yanıtta 6 haneli PIN vardır
 *   3. 100 PIN'in tamamı BİR BİRİNDEN FARKLIDIR (uygulama seviyesi)
 *   4. DB: 100 recovery_pins satırı, 100 farklı pin_unique_key, NULL yok (DB seviyesi)
 *   5. Her kullanıcının TAM 1 PIN kaydı vardır
 *
 * ÖNEMLİ: Sunucu YÜKSEK kayıt rate limit'i ile başlatılmalı (IP başına 100+ istek):
 *   PowerShell:
 *     $env:DATABASE_URL="postgresql://postgres:postgres@127.0.0.1:5432/tailor_ledger_dev"
 *     $env:AUTH_RATE_REGISTER="200"
 *     $env:NEXT_PUBLIC_APP_URL="http://localhost:3002"
 *     npx next dev -p 3002
 *
 * KULLANIM: node scripts/test-pin-eszamanlilik.mjs [BASE_URL]
 * (e2e betiğinden SONRA çalıştırılmalıdır; aynı DB'yi kullanır, e-postaları benzersizdir)
 */
import pg from "pg";

const BASE = (process.argv[2] || "http://localhost:3002").replace(/\/$/, "");
const KAYIT_ADEDI = 100;
const ICONLAR = ["kedi", "balik", "ucgen", "kare", "daire", "agac", "cicek", "anahtar", "saat", "gunes", "ay", "yildiz", "spiral", "dalga", "elmas", "roket"];

let passed = 0;
let failed = 0;
const failures = [];

function check(name, cond, detay = "") {
  if (cond) {
    passed++;
    console.log(`  PASS  ${name}`);
  } else {
    failed++;
    failures.push(name + (detay ? ` — ${detay}` : ""));
    console.log(`  FAIL  ${name}${detay ? ` — ${detay}` : ""}`);
  }
}

const db = new pg.Pool({
  connectionString: "postgresql://postgres:postgres@127.0.0.1:5432/tailor_ledger_dev",
  connectionTimeoutMillis: 5000,
});

async function kayit(index) {
  // Isınma isteği (999) farklı önekle yazılır: DB sayım deseni 'eszamanli%' olduğu için karışmaz
  const email = index === 999
    ? "isitma999@test.example"
    : `eszamanli${String(index).padStart(3, "0")}@test.example`;
  const password = "EszamanliSifre!2026";
  const res = await fetch(`${BASE}/api/auth/register`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      ad: "Eşzamanlı", soyad: `Kayıt${index}`, telefon: "+90 555 000 11 22", email,
      password, passwordConfirm: password,
      gizliIconId: ICONLAR[index % ICONLAR.length],
    }),
  });
  let data = null;
  try { data = await res.json(); } catch { /* gövde yok */ }
  return { index, email, status: res.status, pin: data?.recoveryPin };
}

async function main() {
  console.log(`Eşzamanlı kayıt testi: ${KAYIT_ADEDI} paralel istek → ${BASE}\n`);

  // Sunucu ayakta mı + rota derlemesini ısıt (ilk istek derlemeyle gecikmesin)
  try {
    await fetch(`${BASE}/`, { redirect: "manual" });
    const warm = await kayit(999); // ısınma: bu e-posta test sayımına dahil DEĞİL
    if (warm.status === 429) {
      console.error("Rate limit ısınma isteğinde bile devrede (429). Sunucuyu AUTH_RATE_REGISTER=200 ile başlatın.");
      process.exit(2);
    }
  } catch (e) {
    console.error(`Sunucuya ulaşılamadı: ${e.message}`);
    process.exit(2);
  }

  // ---- 100 paralel kayıt ----
  const t0 = Date.now();
  const sonuclar = await Promise.all(
    Array.from({ length: KAYIT_ADEDI }, (_, i) => kayit(i))
  );
  const sure = Date.now() - t0;
  console.log(`  (${sure} ms içinde tamamlandı)\n`);

  const hepsi200 = sonuclar.filter((s) => s.status === 200);
  check(`T4: ${KAYIT_ADEDI} eşzamanlı kaydın TÜMÜ 200 döndü`, hepsi200.length === KAYIT_ADEDI,
    `200 dönen=${hepsi200.length}, hatalar=${JSON.stringify(sonuclar.filter((s) => s.status !== 200).slice(0, 5))}`);

  const pinli = hepsi200.filter((s) => typeof s.pin === "string" && /^\d{6}$/.test(s.pin));
  check("T4: Her hesapta 6 haneli PIN var", pinli.length === KAYIT_ADEDI, `PIN'li=${pinli.length}`);

  const benzersizPinler = new Set(pinli.map((s) => s.pin));
  check(`T4: ${KAYIT_ADEDI} PIN'in TAMAMI birbirinden farklı (çakışma YOK)`,
    benzersizPinler.size === pinli.length, `farklı=${benzersizPinler.size}/${pinli.length}`);

  // ---- DB doğrulamaları ----
  const dbSonuc = await db.query(
    `select count(*)::int as kullanici,
            count(p.id)::int as pin_satir,
            count(p.pin_unique_key)::int as anahtarli,
            count(distinct p.pin_unique_key)::int as benzersiz_anahtar
       from users u
       left join recovery_pins p on p.user_id = u.id
      where u.email like 'eszamanli%@test.example'`
  );
  const d = dbSonuc.rows[0];
  check("DB: 100 kullanıcı oluştu", d.kullanici === KAYIT_ADEDI, `kullanici=${d.kullanici}`);
  check("DB: Her kullanıcının TAM 1 PIN kaydı var", d.pin_satir === KAYIT_ADEDI, `pin_satir=${d.pin_satir}`);
  check("DB: pin_unique_key'lerin TAMAMI dolu ve BİR BİRİNDEN FARKLI (UNIQUE indeks çalışıyor)",
    d.anahtarli === KAYIT_ADEDI && d.benzersiz_anahtar === KAYIT_ADEDI,
    `anahtarli=${d.anahtarli}, benzersiz=${d.benzersiz_anahtar}`);

  // Başında sıfır içeren PIN üretilebildi mi? (istatistiksel; 100 denemede ~%42 olasılık —
  // bilgi amaçlı, test başarısız sayılmaz)
  const sifirli = pinli.filter((s) => s.pin.startsWith("0")).length;
  console.log(`  Not: Başında sıfır olan PIN örnekleri: ${sifirli} (izin verilmeli idi)`);

  console.log(`\n${"=".repeat(50)}`);
  console.log(`SONUÇ: ${passed} başarılı, ${failed} başarısız`);
  if (failures.length) {
    console.log("\nBaşarısız testler:");
    for (const f of failures) console.log("  - " + f);
  }
  await db.end();
  process.exit(failed > 0 ? 1 : 0);
}

main().catch(async (e) => {
  console.error("Test betiği hata verdi:", e);
  await db.end().catch(() => undefined);
  process.exit(2);
});
