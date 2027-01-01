import { and, desc, eq, ne, sql } from "drizzle-orm";
import { promises as fs } from "node:fs";
import path from "node:path";
import { db } from "@/db";
import {
  ayakkabiIsleri,
  kullaniciAyarlar,
  kayitlar,
  loginAttempts,
  musteriler,
  sohbetMesajlari,
  teknikServisIsleri,
  ziyaretler,
} from "@/db/schema";
import { ensureBusinessTables } from "@/db/ensure-business-tables";
import type { TenantDb } from "./data-tenant";
import type {
  AktifZiyaret,
  AyakkabiGirdi,
  AyakkabiIsi,
  Ayarlar,
  AyDurum,
  InitData,
  Kayit,
  KayitGirdi,
  Kategori,
  Musteri,
  MusteriGirdi,
  ServisParca,
  SohbetMesaji,
  TeknikServisGirdi,
  TeknikServisIsi,
  TsDurum,
  Ziyaret,
  ZiyaretDurum,
  ZiyaretGirdi,
} from "./types";
import { AY_DURUMLARI, KATEGORILER, KATEGORI_ESKI, TS_DURUMLARI } from "./types";
import { num, round2, toISODate } from "./format";
import { getDataDir } from "./file-store";

/**
 * KİRACI-YALITIMLI VERİ KATMANI (multi-tenant)
 * ============================================
 * Çok kullanıcılı SaaS modelinde TÜM iş verisi kullanıcı başına izoledir:
 *  - Her sorgu `user_id = <oturum userId>` filtresiyle çalışır (sunucu tarafı).
 *  - Her yazım `user_id` ile işaretlenir.
 *  - Arayüzde kullanıcı ayırmak YETMEZ: bu katman olmadan hiçbir rota veriye
 *    erişemez (resolveDb oturumsuz isteklere 401 gate döner — bkz. tenant.ts).
 *
 * Eski dosya (file-store) katmanı artık ÇOK KULLANICILI akışta yedek değildir;
 * yalnızca ilk çalışmanın geriye dönük taşıması için okunur (bkz. ensureWorkspace).
 *
 * Sektörler:
 *  - ziyaretler (terzi + kuru temizleme iş akışı) kullanıcı sektörüne göre
 *    filtrelenir; başka sektörün iş kayıtları ekrana gelmez ama VERİTABANINDA
 *    korunur (sektör değiştirilince geri gelir).
 *  - teknik_servis_isleri / ayakkabi_isleri tamamen sektör-özel tablolardır.
 */

export type ScopedDb = TenantDb & {
  userId: string;
  /** Kullanıcının seçtiği sektör (null = henüz seçmemiş). */
  sector: string | null;
  /** Kullanıcı alanının hızlı istatistikleri (hafıza/backup ekranı için). */
  istatistik(): Promise<{ kayitSayisi: number; musteriSayisi: number; mesajSayisi: number }>;
  // ---- Teknik servis modülü ----
  listTeknikServis(filtre?: { q?: string; durum?: string }): Promise<TeknikServisIsi[]>;
  getTeknikServis(id: string): Promise<TeknikServisIsi | null>;
  createTeknikServis(input: TeknikServisGirdi): Promise<TeknikServisIsi>;
  updateTeknikServis(id: string, patch: Partial<TeknikServisGirdi>): Promise<TeknikServisIsi | null>;
  deleteTeknikServis(id: string): Promise<boolean>;
  // ---- Ayakkabı tamiri modülü ----
  listAyakkabi(filtre?: { q?: string; durum?: string }): Promise<AyakkabiIsi[]>;
  getAyakkabi(id: string): Promise<AyakkabiIsi | null>;
  createAyakkabi(input: AyakkabiGirdi): Promise<AyakkabiIsi>;
  updateAyakkabi(id: string, patch: Partial<AyakkabiGirdi>): Promise<AyakkabiIsi | null>;
  deleteAyakkabi(id: string): Promise<boolean>;
};

/* ============================ YARDIMCILAR ============================ */

/** ISO tarihi doğrula; bozuksa bugünü ver (deftere çöp tarih girmez). */
function gecerliTarih(t: unknown): string {
  const s = String(t || "");
  const m = s.match(/^(\d{4})-(\d{2})-(\d{2})$/);
  if (m) {
    const y = Number(m[1]);
    const mo = Number(m[2]);
    const d = Number(m[3]);
    if (mo >= 1 && mo <= 12 && d >= 1 && d <= 31 && y >= 2000 && y <= 2100) {
      const dt = new Date(y, mo - 1, d);
      if (dt.getFullYear() === y && dt.getMonth() === mo - 1 && dt.getDate() === d) return s;
    }
  }
  return toISODate();
}

function kisa(s: unknown, enFazla: number): string {
  return String(s ?? "").trim().slice(0, enFazla);
}

function kategoriOf(raw: unknown): Kategori {
  const s = String(raw ?? "Other");
  return (KATEGORILER as readonly string[]).includes(s)
    ? (s as Kategori)
    : ((KATEGORI_ESKI[s] ?? "Other") as Kategori);
}

function parcalarOf(v: unknown): ServisParca[] {
  if (!Array.isArray(v)) return [];
  return v
    .map((p) => {
      const o = (p ?? {}) as Record<string, unknown>;
      return { ad: kisa(o.ad, 80), maliyet: round2(Math.max(0, num(o.maliyet as string | number | null | undefined))) };
    })
    .filter((p) => p.ad || p.maliyet > 0);
}

const SELAMLAMA: Record<string, string> = {
  tr: "Sohbet temizlendi. Ben Defterdar, dijital muhasebeciniz. Nasıl yardımcı olayım?",
  en: "Chat cleared. I'm LedgerAI, your shop assistant. How can I help?",
  de: "Chat gelöscht. Ich bin LedgerAI, Ihr Assistent. Wie kann ich helfen?",
  fr: "Discussion effacée. Je suis LedgerAI, votre assistant. Comment aider ?",
  es: "Chat borrado. Soy LedgerAI, tu asistente. ¿En qué ayudo?",
  ar: "تم مسح المحادثة. أنا TailorAI، مساعدك. كيف أساعد؟",
  ru: "Чат очищен. Я TailorAI, ваш ассистент. Чем помочь?",
};

const SIFIRLAMA_SELAMI =
  "Ledger reset — fresh start.\n\nRecords cleared, opening balance and rent reset.\n\nExamples:\n• \"Today cash alteration $50\"\n• \"March 12 card alteration $20\"\n• \"Month close\" / \"Day close\"";

const HOS_GELDIN =
  "Hello, I'm LedgerAI — your shop assistant. Add entries in natural language, get day close and Z reports.\n\nExamples:\n• \"Today cash service $50\"\n• \"March 12 card service $20\"\n• \"Paid electricity $12.50 by card\"\n• \"This month's profit and loss?\"\n• \"Z report 1-15\"";

/* ========================= KULLANICI ÇALIŞMA ALANI ========================= */

/** Süreç başına: hangi kullanıcıların çalışma alanı hazır olduğunun önbelleği. */
const calisanKullanici = new Set<string>();

/**
 * VARSAYILAN AYARLAR — BOŞ BAŞLANGIÇ (talimat §2):
 * Yeni çalışma alanı tamamen SIFIRDAN açılır: gelir/gider/net/nakit/kart/havale
 * toplamları, müşteri/sipariş/işlem sayıları 0; kira ve açılış bakiyesi 0.
 * (Eski davranış: demo defter + kira 1500/açılış 125 tohumu — KALDIRILDI.
 *  Kullanıcı ilk kaydını kendi yazar; hesap hep kendi oturumuna özeldir.)
 */
function varsayilanAyarlar(_today: string): Ayarlar {
  return {
    id: 1,
    isletmeAdi: "My Shop",
    kiraTutari: 0,
    kiraPeriyodu: 6,
    aylikKiraKarsiligi: 0,
    paraBirimi: "USD",
    kiraSonrakiTarih: null,
    acilisBakiyesi: 0,
    aiMotor: "otomatik",
    ollamaModel: "gemma3:4b",
    whatsappAlici: "",
    whatsappIsletme: "",
    waSablonAlindi: "",
    waSablonHazir: "",
    googleYorumLink: "",
  };
}

function ayarlarSatiri(userId: string, a: Ayarlar) {
  return {
    userId,
    isletmeAdi: a.isletmeAdi,
    kiraTutari: a.kiraTutari.toFixed(2),
    kiraPeriyodu: a.kiraPeriyodu,
    aylikKiraKarsiligi: a.aylikKiraKarsiligi.toFixed(2),
    paraBirimi: a.paraBirimi,
    kiraSonrakiTarih: a.kiraSonrakiTarih || null,
    acilisBakiyesi: a.acilisBakiyesi.toFixed(2),
    aiMotor: a.aiMotor,
    ollamaModel: a.ollamaModel,
    whatsappAlici: a.whatsappAlici,
    whatsappIsletme: a.whatsappIsletme,
    waSablonAlindi: a.waSablonAlindi,
    waSablonHazir: a.waSablonHazir,
    googleYorumLink: a.googleYorumLink,
    guncellemeZamani: new Date(),
  };
}

/** Eski masaüstü (dosya) verisini oku — yalnızca geriye dönük taşıma için. */
async function legacyDosyaOku(): Promise<{
  kayitlar: Kayit[];
  ayarlar: Ayarlar | null;
  mesajlar: SohbetMesaji[];
  musteriler: Musteri[];
  ziyaretler: Ziyaret[];
} | null> {
  try {
    const dir = getDataDir();
    const rawKayit = await fs.readFile(path.join(dir, "kayitlar.json"), "utf-8");
    const k = JSON.parse(rawKayit) as Kayit[];
    if (!Array.isArray(k) || k.length === 0) return null; // eski veride gerçek kayıt yok
    let ayarlar: Ayarlar | null = null;
    try {
      const rawAyar = await fs.readFile(path.join(dir, "ayarlar.json"), "utf-8");
      const a = JSON.parse(rawAyar) as Ayarlar;
      if (a && typeof a === "object") ayarlar = a;
    } catch { /* ayarlar yok — varsayılanla devam */ }
    let mesajlar: SohbetMesaji[] = [];
    try {
      const rawMesaj = await fs.readFile(path.join(dir, "sohbet.json"), "utf-8");
      const m = JSON.parse(rawMesaj) as SohbetMesaji[];
      if (Array.isArray(m)) mesajlar = m.slice(-200);
    } catch { /* sohbet yok */ }
    // Müşteriler + ziyaretler (egzel arya modülü) — eski defterden taşınır
    let musteriler: Musteri[] = [];
    let ziyaretler: Ziyaret[] = [];
    try {
      const rawMusteri = await fs.readFile(path.join(dir, "musteriler.json"), "utf-8");
      const j = JSON.parse(rawMusteri) as { musteriler?: Musteri[]; ziyaretler?: Ziyaret[] };
      if (Array.isArray(j.musteriler)) musteriler = j.musteriler;
      if (Array.isArray(j.ziyaretler)) ziyaretler = j.ziyaretler;
    } catch { /* müşteri dosyası yok */ }
    return { kayitlar: k, ayarlar, mesajlar, musteriler, ziyaretler };
  } catch {
    return null;
  }
}

/* ================= DEMO HESAP TEMİZLİĞİ (tek seferlik, KATI koşullu) ================= */

/**
 * Eski demo tohumlamasındaki 17 kaydı tanımlayan 13 açıklama.
 * Yalnızca aşağıdaki temizlik sorgusu için kullanılır (kod dışına yazılmaz).
 */
const DEMO_ACIKLAMALAR = [
  "Opening cash alteration",
  "Card alteration",
  "Fabric store",
  "Daily alteration",
  "Water bill",
  "Electricity bill",
  "Weekend alteration",
  "Heating bill",
  "Shop cleaning supplies",
  "Home groceries",
  "Extra electricity",
  "Morning cash alteration",
  "Afternoon card alteration",
] as const;

let demoTemizligiBitti = false;
let demoTemizlikDeneme = 0;
const DEMO_TEMIZLIK_MAX_DENEME = 3;

/**
 * Tek seferlik demo hesap temizliği — "BAŞKASININ GİRDİĞİ GÖRÜR, SIFIRLANMIŞ OLUR".
 * ================================================================================
 * Eski sürüm her yeni hesabı 17 örnek (demo) kayıt + kira 1500/açılış 125 ile
 * tohumluyordu. Bu düzeltme KULLANILMIYOR artık (bkz. ensureWorkspace), ama
 * tohumlanmış ESKİ hesapların verisi DB'de durur. Bu süpürme onları temizler —
 * yalnızca ve yalnızca aşağıdklarının TAMAMI sağlanırsa (gerçek iş izi varsa
 * hesaba ASLA dokunulmaz):
 *   1) Ayarlar hâlâ demo tohum değerlerinde: "My Shop" + kira 1500 + aylık 250 + açılış 125
 *   2) Defterde demo açıklmalarından FARKLI tek kayıt bile yok
 *   3) Kayıt sayısı ≤ 17 (demo tohum sayısı)
 *   4) Müşteri/ziyaret YOK ve sohbet ≤ 1 mesaj (karşılama)
 * Uyan hesaplarda: demo kayıtlar silinir + ayarlar sıfırlanır → taze kayıtla
 * BİREBİR aynı durum (boş defter). İdempotent: temizlenince koşul bir daha
 * tutmaz; süreç/instance başına bir kez çalışır; hata uygulamayı ASLA engellemez.
 */
async function demoHesaplariniTemizle(): Promise<void> {
  if (demoTemizligiBitti || demoTemizlikDeneme >= DEMO_TEMIZLIK_MAX_DENEME) return;
  demoTemizlikDeneme += 1;
  const d = db!;
  try {
    const liste = DEMO_ACIKLAMALAR.map((a) => `'${a}'`).join(", ");
    const adayRes = await d.execute(sql`
      select ka.user_id
      from kullanici_ayarlar ka
      where ka.isletme_adi = 'My Shop'
        and ka.kira_tutari = 1500
        and ka.aylik_kira_karsiligi = 250
        and ka.acilis_bakiyesi = 125
        and not exists (
          select 1 from kayitlar k
          where k.user_id = ka.user_id
            and k.aciklama not in (${sql.raw(liste)})
        )
        and (select count(*) from kayitlar k2 where k2.user_id = ka.user_id) <= 17
        and not exists (select 1 from musteriler m where m.user_id = ka.user_id)
        and not exists (select 1 from ziyaretler z where z.user_id = ka.user_id)
        and (select count(*) from sohbet_mesajlari s where s.user_id = ka.user_id) <= 1
    `);
    const rows = (adayRes as unknown as { rows: Array<Record<string, unknown>> }).rows ?? [];
    for (const r of rows) {
      const uid = String(r.user_id ?? "");
      if (!uid) continue;
      await d.transaction(async (tx) => {
        await tx.delete(kayitlar).where(eq(kayitlar.userId, uid));
        await tx
          .update(kullaniciAyarlar)
          .set({
            kiraTutari: "0.00",
            aylikKiraKarsiligi: "0.00",
            acilisBakiyesi: "0.00",
            kiraSonrakiTarih: null,
            guncellemeZamani: new Date(),
          })
          .where(eq(kullaniciAyarlar.userId, uid));
      });
      console.log(`[user-data] Dokunulmamış demo hesap temizlendi (defter boşaldı, ayarlar sıfırlandı): ${uid}`);
    }
    demoTemizligiBitti = true;
  } catch (err) {
    // Temizlik başarısız olsa bile uygulama çalışmaya devam eder; sonraki
    // süreçte yeniden denenir (bayrak yalnızca başarıda kapanır).
    console.warn("[user-data] Demo temizliği atlandı:", (err as Error)?.message);
  }
}

/**
 * Kullanıcının çalışma alanını hazırlar (idempotent):
 *  1. Ayar satırı varsa → hazır.
 *  2. Yoksa ve DB'de HİÇBİR kullanıcıya ait iş verisi yoksa (ilk kurulum) →
 *     eski masaüstü dosya verisi varsa BİR KEZ bu hesaba taşınır (geriye dönük
 *     geçiş: mevcut veriler kaybolmaz, rastgele kullanıcıya atanmaz).
 *  3. Aksi halde → TAMAMEN BOŞ yeni çalışma alanı ekilir (demo kayıt YOK,
 *     kira/açılış bakiyesi 0 — herkes işlemini sıfırdan, kendi oturumunda yürütür).
 * Ayrıca süreç başına bir kez: dokunulmamış eski demo hesapları temizlenir
 * (bkz. demoHesaplariniTemizle — katı koşullu, gerçek işi olan hesaba dokunmaz).
 */
async function ensureWorkspace(userId: string): Promise<void> {
  if (calisanKullanici.has(userId)) return;
  // Süreç başına bir kez: eski tohumlanmış (dokunulmamış) demo hesapları boşalt.
  await demoHesaplariniTemizle();
  const d = db!;

  const benim = await d
    .select({ userId: kullaniciAyarlar.userId })
    .from(kullaniciAyarlar)
    .where(eq(kullaniciAyarlar.userId, userId))
    .limit(1);
  if (benim[0]) {
    calisanKullanici.add(userId);
    return;
  }

  // Başka hiçbir çalışması var mı? (ilk kurulum kontrolü)
  const sayimRes = await d.execute(
    sql`select (select count(*) from kullanici_ayarlar)::int as ayar,
               (select count(*) from kayitlar)::int as kayit,
               (select count(*) from musteriler)::int as musteri`
  );
  const s = (sayimRes as unknown as { rows: Array<Record<string, unknown>> }).rows?.[0];
  const boshami = Boolean(s) && Number(s!.ayar) === 0 && Number(s!.kayit) === 0 && Number(s!.musteri) === 0;

  if (boshami) {
    const legacy = await legacyDosyaOku().catch(() => null);
    if (legacy) {
      try {
        await d.transaction(async (tx) => {
          for (const item of legacy.kayitlar) {
            const tarih = gecerliTarih(item.tarih);
            const gelir = round2(Math.max(0, num(item.gelir as unknown as string | number | null | undefined)));
            const gider = round2(Math.max(0, num(item.gider as unknown as string | number | null | undefined)));
            await tx.insert(kayitlar).values({
              id: typeof item.id === "string" && item.id ? item.id : crypto.randomUUID(),
              userId,
              tarih,
              aciklama: kisa(item.aciklama, 300) || "Entry",
              kategori: kategoriOf(item.kategori),
              gelir: gelir.toFixed(2),
              gider: gider.toFixed(2),
              odemeTipi: item.odemeTipi === "Kart" ? "Kart" : item.odemeTipi === "Havale" ? "Havale" : "Nakit",
              kasaEtkisi: round2(gelir - gider).toFixed(2),
              olusturmaZamani: item.olusturmaZamani ? new Date(item.olusturmaZamani) : new Date(),
            });
          }
          const ayar = legacy.ayarlar ?? varsayilanAyarlar(toISODate());
          await tx
            .insert(kullaniciAyarlar)
            .values(ayarlarSatiri(userId, { ...varsayilanAyarlar(toISODate()), ...ayar, id: 1 }))
            .onConflictDoNothing();
          for (const m of legacy.mesajlar) {
            await tx.insert(sohbetMesajlari).values({
              id: typeof m.id === "string" && m.id ? m.id : crypto.randomUUID(),
              userId,
              rol: m.rol === "user" ? "user" : "assistant",
              icerik: kisa(m.icerik, 20000),
              olusturmaZamani: m.olusturmaZamani ? new Date(m.olusturmaZamani) : new Date(),
            });
          }
          // Müşteriler + ziyaretler (terzi iş akışı) — eski dosyadan
          for (const m of legacy.musteriler) {
            await tx.insert(musteriler).values({
              id: typeof m.id === "string" && m.id ? m.id : crypto.randomUUID(),
              userId,
              ad: kisa(m.ad, 60) || "İsimsiz",
              soyad: kisa(m.soyad, 60),
              telefon: kisa(m.telefon, 30),
              not: kisa(m.not, 500),
              silindiAt: m.silindi ? new Date() : null,
              olusturmaZamani: m.olusturmaZamani ? new Date(m.olusturmaZamani) : new Date(),
            });
          }
          for (const z of legacy.ziyaretler) {
            await tx.insert(ziyaretler).values({
              id: typeof z.id === "string" && z.id ? z.id : crypto.randomUUID(),
              userId,
              musteriId: z.musteriId,
              hizmet: kisa(z.hizmet, 80),
              tutar: round2(Math.max(0, num(z.tutar as unknown as string | number | null | undefined))).toFixed(2),
              tarih: gecerliTarih(z.tarih),
              not: kisa(z.not, 500),
              durum: (["hazirlaniyor", "hazir", "teslim"] as string[]).includes(z.durum) ? z.durum : "hazirlaniyor",
              odenen: round2(Math.max(0, num(z.odenen as unknown as string | number | null | undefined))).toFixed(2),
              sector: "terzi",
              olusturmaZamani: z.olusturmaZamani ? new Date(z.olusturmaZamani) : new Date(),
            });
          }
        });
        console.log(`[user-data] Eski dosya verisi ilk kullanıcıya taşındı (${userId}).`);
        calisanKullanici.add(userId);
        return;
      } catch (err) {
        console.warn("[user-data] Legacy taşıma başarısız — demo defterle devam:", (err as Error)?.message);
      }
    }
  }

  // Yeni çalışma alanı: TAMAMEN BOŞ açılır (talimat §2 + kullanıcı talebi):
  //  - HİÇBİR demo/örnek kayıt yazılmaz (defter boş gelir; herkes kendi
  //    işlemini kendi oturumunda sıfırdan yürütür).
  //  - Ayarlar sıfırdan (kira 0, açılış bakiyesi 0 — bkz. varsayilanAyarlar).
  //  - Yalnızca asistanın karşılama mesajı eklenir (iş verisi DEĞİLDİR;
  //    sohbet paneli boş açılırsa kullanıcı ne yapacağını bilemez).
  const today = toISODate();
  await d.transaction(async (tx) => {
    await tx
      .insert(kullaniciAyarlar)
      .values(ayarlarSatiri(userId, varsayilanAyarlar(today)))
      .onConflictDoNothing();
    await tx.insert(sohbetMesajlari).values({
      id: crypto.randomUUID(),
      userId,
      rol: "assistant",
      icerik: HOS_GELDIN,
      olusturmaZamani: new Date(),
    });
  });
  calisanKullanici.add(userId);
}

/* ========================= HESAP SILME (GDPR) ========================= */

/**
 * KULLANICININ TÜM İŞ VERİSİNİ kalıcı siler (hesap silme akışının parçası).
 * users satırı authDb.deleteUser ile ayrıca silinir (FK cascade oturum/PIN/token'ı
 * temizler). Bu fonksiyon FK'siz iş tablolarını + e-posta eşleşmeli deneme
 * kayıtlarını (login_attempts) tek transaction'da temizler.
 */
export async function deleteAllUserData(userId: string, email: string): Promise<void> {
  await ensureBusinessTables();
  const d = db;
  if (!d) throw new Error("DATABASE_URL is not configured");
  await d.transaction(async (tx) => {
    await tx.delete(kayitlar).where(eq(kayitlar.userId, userId));
    await tx.delete(musteriler).where(eq(musteriler.userId, userId));
    await tx.delete(ziyaretler).where(eq(ziyaretler.userId, userId));
    await tx.delete(sohbetMesajlari).where(eq(sohbetMesajlari.userId, userId));
    await tx.delete(teknikServisIsleri).where(eq(teknikServisIsleri.userId, userId));
    await tx.delete(ayakkabiIsleri).where(eq(ayakkabiIsleri.userId, userId));
    await tx.delete(kullaniciAyarlar).where(eq(kullaniciAyarlar.userId, userId));
    // login_attempts FK'sizdir (e-posta/metin anahtarlı) — kullanıcı e-postasıyla temizle
    await tx.delete(loginAttempts).where(eq(loginAttempts.email, email.toLowerCase()));
  });
  calisanKullanici.delete(userId);
}

/* ============================== FACTORY ============================== */

export async function createScopedDb(userId: string, sector: string | null): Promise<ScopedDb> {
  await ensureBusinessTables();
  if (!db) throw new Error("DATABASE_URL is not configured — kiracılı veri katmanı için veritabanı zorunludur.");
  // Açık assert: narrow'leme closure'lara (async method'lere) taşınmaz
  const d = db as NonNullable<typeof db>;

  const ziyaretSectorWhere = sector ? eq(ziyaretler.sector, sector) : undefined;

  /* ---- mapper'lar ---- */

  const mapKayit = (row: typeof kayitlar.$inferSelect): Kayit => ({
    id: row.id,
    tarih: row.tarih,
    aciklama: row.aciklama,
    kategori: kategoriOf(row.kategori),
    gelir: num(row.gelir),
    gider: num(row.gider),
    odemeTipi: row.odemeTipi === "Kart" ? "Kart" : row.odemeTipi === "Havale" ? "Havale" : "Nakit",
    kasaEtkisi: num(row.kasaEtkisi),
    olusturmaZamani: row.olusturmaZamani.toISOString(),
  });

  const mapAyar = (row: typeof kullaniciAyarlar.$inferSelect): Ayarlar => ({
    id: 1,
    isletmeAdi: row.isletmeAdi,
    kiraTutari: num(row.kiraTutari),
    kiraPeriyodu: row.kiraPeriyodu,
    aylikKiraKarsiligi: num(row.aylikKiraKarsiligi),
    paraBirimi: row.paraBirimi,
    kiraSonrakiTarih: row.kiraSonrakiTarih,
    acilisBakiyesi: num(row.acilisBakiyesi),
    aiMotor: row.aiMotor === "groq" || row.aiMotor === "ollama" ? row.aiMotor : "otomatik",
    ollamaModel: row.ollamaModel || "gemma3:4b",
    whatsappAlici: row.whatsappAlici || "",
    whatsappIsletme: row.whatsappIsletme || "",
    waSablonAlindi: row.waSablonAlindi || "",
    waSablonHazir: row.waSablonHazir || "",
    googleYorumLink: row.googleYorumLink || "",
  });

  const mapMesaj = (row: typeof sohbetMesajlari.$inferSelect): SohbetMesaji => ({
    id: row.id,
    rol: row.rol === "user" ? "user" : "assistant",
    icerik: row.icerik,
    olusturmaZamani: row.olusturmaZamani.toISOString(),
  });

  const mapZiyaret = (row: typeof ziyaretler.$inferSelect): Ziyaret => {
    const tutar = num(row.tutar);
    const ham = row.odenen;
    const odenen = ham == null ? tutar : Math.min(tutar, Math.max(0, num(ham)));
    return {
      id: row.id,
      musteriId: row.musteriId,
      hizmet: row.hizmet,
      tutar,
      tarih: row.tarih,
      not: row.not,
      durum: (["hazirlaniyor", "hazir", "teslim"] as string[]).includes(row.durum) ? (row.durum as ZiyaretDurum) : "hazirlaniyor",
      odenen,
      olusturmaZamani: row.olusturmaZamani.toISOString(),
    };
  };

  const mapMusteriOzet = (row: typeof musteriler.$inferSelect, zs: Ziyaret[]): Musteri => ({
    id: row.id,
    ad: row.ad,
    soyad: row.soyad,
    telefon: row.telefon,
    not: row.not,
    ziyaretSayisi: zs.length,
    toplamHarcama: round2(zs.reduce((s, z) => s + z.tutar, 0)),
    borc: round2(zs.reduce((s, z) => s + Math.max(0, z.tutar - z.odenen), 0)),
    sonZiyaret: zs.length ? zs[0].tarih : null,
    sonHizmet: zs.length ? zs[0].hizmet : null,
    sonTutar: zs.length ? zs[0].tutar : null,
    silindi: row.silindiAt !== null,
    olusturmaZamani: row.olusturmaZamani.toISOString(),
  });

  const musteriHaritasi = async (): Promise<Map<string, { ad: string; soyad: string; telefon: string }>> => {
    const rows = await d.select().from(musteriler).where(eq(musteriler.userId, userId));
    return new Map(rows.map((m) => [m.id, { ad: m.ad, soyad: m.soyad, telefon: m.telefon }]));
  };

  const musteriOwned = async (musteriId: string): Promise<boolean> => {
    const r = await d
      .select({ id: musteriler.id })
      .from(musteriler)
      .where(and(eq(musteriler.id, musteriId), eq(musteriler.userId, userId)))
      .limit(1);
    return r.length > 0;
  };

  const mapTs = (row: typeof teknikServisIsleri.$inferSelect, m?: { ad: string; soyad: string; telefon: string }): TeknikServisIsi => {
    const toplam = num(row.toplamUcret);
    const kapora = Math.min(toplam, Math.max(0, num(row.kapora)));
    return {
      id: row.id,
      musteriId: row.musteriId,
      musteriAd: m?.ad ?? "",
      musteriSoyad: m?.soyad ?? "",
      musteriTelefon: m?.telefon ?? "",
      cihazMarka: row.cihazMarka,
      cihazModel: row.cihazModel,
      cihazRengi: row.cihazRengi ?? "",
      seriNo: row.seriNo,
      aksesuar: row.aksesuar ?? "",
      arizaBildirim: row.arizaBildirim,
      arizaTespit: row.arizaTespit,
      yapilacakIslem: row.yapilacakIslem,
      parcalar: parcalarOf(row.parcalar),
      iscilikUcreti: num(row.iscilikUcreti),
      malzemeUcreti: num(row.malzemeUcreti),
      toplamUcret: toplam,
      kapora,
      kalan: round2(toplam - kapora),
      durum: (TS_DURUMLARI as readonly string[]).includes(row.durum) ? (row.durum as TsDurum) : "alindi",
      garantiGun: row.garantiGun,
      garantiNot: row.garantiNot,
      not: row.not,
      kabulTarihi: row.kabulTarihi,
      teslimTarihi: row.teslimTarihi,
      olusturmaZamani: row.olusturmaZamani.toISOString(),
      guncellemeZamani: row.guncellemeZamani.toISOString(),
    };
  };

  const mapAy = (row: typeof ayakkabiIsleri.$inferSelect, m?: { ad: string; soyad: string; telefon: string }): AyakkabiIsi => {
    const toplam = num(row.toplamUcret);
    const odenen = Math.min(toplam, Math.max(0, num(row.odenen)));
    return {
      id: row.id,
      musteriId: row.musteriId,
      musteriAd: m?.ad ?? "",
      musteriSoyad: m?.soyad ?? "",
      musteriTelefon: m?.telefon ?? "",
      ayakkabiTur: row.ayakkabiTur,
      marka: row.marka,
      islem: row.islem,
      aciklama: row.aciklama,
      iscilikUcreti: num(row.iscilikUcreti),
      malzemeUcreti: num(row.malzemeUcreti),
      toplamUcret: toplam,
      odenen,
      kalan: round2(toplam - odenen),
      durum: (AY_DURUMLARI as readonly string[]).includes(row.durum) ? (row.durum as AyDurum) : "kabul",
      not: row.not,
      kabulTarihi: row.kabulTarihi,
      teslimTarihi: row.teslimTarihi,
      olusturmaZamani: row.olusturmaZamani.toISOString(),
      guncellemeZamani: row.guncellemeZamani.toISOString(),
    };
  };

  /* ---- iç ayar okuma/yazma ---- */

  async function getAyarlarImpl(): Promise<Ayarlar> {
    await ensureWorkspace(userId);
    const rows = await d.select().from(kullaniciAyarlar).where(eq(kullaniciAyarlar.userId, userId)).limit(1);
    if (!rows[0]) return varsayilanAyarlar(toISODate());
    return mapAyar(rows[0]);
  }

  async function upsertAyarlar(a: Ayarlar): Promise<void> {
    const satir = ayarlarSatiri(userId, a);
    const { userId: _uid, ...set } = satir;
    void _uid;
    await d
      .insert(kullaniciAyarlar)
      .values(satir)
      .onConflictDoUpdate({ target: kullaniciAyarlar.userId, set });
  }

  /* ============================ TenantDb ============================ */

  const tenant: TenantDb = {
    async listKayitlar() {
      await ensureWorkspace(userId);
      const rows = await d.select().from(kayitlar).where(eq(kayitlar.userId, userId));
      return rows.map(mapKayit).sort((a, b) => a.tarih.localeCompare(b.tarih));
    },

    async getAyarlar() {
      return getAyarlarImpl();
    },

    async createKayit(input: KayitGirdi) {
      await ensureWorkspace(userId);
      const gelir = round2(Math.max(0, input.gelir || 0));
      const gider = round2(Math.max(0, input.gider || 0));
      const tarih = gecerliTarih(input.tarih);
      const row = {
        id: crypto.randomUUID(),
        userId,
        tarih,
        aciklama: input.aciklama.trim() || "Entry",
        kategori: input.kategori,
        gelir: gelir.toFixed(2),
        gider: gider.toFixed(2),
        odemeTipi: input.odemeTipi,
        kasaEtkisi: round2(gelir - gider).toFixed(2),
        olusturmaZamani: new Date(),
      };
      await d.insert(kayitlar).values(row);
      return mapKayit(row);
    },

    async updateKayit(id: string, patch: Partial<KayitGirdi>) {
      await ensureWorkspace(userId);
      const cur = await d.select().from(kayitlar).where(and(eq(kayitlar.id, id), eq(kayitlar.userId, userId))).limit(1);
      if (!cur.length) return null;
      const current = mapKayit(cur[0]);
      const next: KayitGirdi = {
        tarih: patch.tarih ? gecerliTarih(patch.tarih) : current.tarih,
        aciklama: patch.aciklama ?? current.aciklama,
        kategori: patch.kategori ?? current.kategori,
        gelir: patch.gelir != null ? round2(Math.max(0, patch.gelir)) : current.gelir,
        gider: patch.gider != null ? round2(Math.max(0, patch.gider)) : current.gider,
        odemeTipi: patch.odemeTipi ?? current.odemeTipi,
      };
      const kasaEtkisi = round2(next.gelir - next.gider);
      await d
        .update(kayitlar)
        .set({
          tarih: next.tarih,
          aciklama: next.aciklama,
          kategori: next.kategori,
          gelir: next.gelir.toFixed(2),
          gider: next.gider.toFixed(2),
          odemeTipi: next.odemeTipi,
          kasaEtkisi: kasaEtkisi.toFixed(2),
        })
        .where(and(eq(kayitlar.id, id), eq(kayitlar.userId, userId)));
      return { ...current, ...next, kasaEtkisi };
    },

    async deleteKayit(id: string) {
      await ensureWorkspace(userId);
      const r = await d
        .delete(kayitlar)
        .where(and(eq(kayitlar.id, id), eq(kayitlar.userId, userId)))
        .returning({ id: kayitlar.id });
      return r.length > 0;
    },

    async listMusteriler(q?: string, silinmis = false) {
      await ensureWorkspace(userId);
      const [mRows, zRows] = await Promise.all([
        d.select().from(musteriler).where(eq(musteriler.userId, userId)),
        d.select().from(ziyaretler).where(and(eq(ziyaretler.userId, userId), ziyaretSectorWhere)),
      ]);
      const zs = zRows.map(mapZiyaret);
      let liste = mRows.map((r) => mapMusteriOzet(r, zs));
      liste = silinmis ? liste : liste.filter((m) => !m.silindi);
      if (q) {
        const t = q.toLocaleLowerCase("tr");
        liste = liste.filter((m) => `${m.ad} ${m.soyad} ${m.telefon}`.toLocaleLowerCase("tr").includes(t));
      }
      return liste.sort((a, b) => `${a.ad} ${a.soyad}`.localeCompare(`${b.ad} ${b.soyad}`, "tr"));
    },

    async getMusteri(id: string) {
      await ensureWorkspace(userId);
      const mRows = await d
        .select()
        .from(musteriler)
        .where(and(eq(musteriler.id, id), eq(musteriler.userId, userId)))
        .limit(1);
      if (!mRows.length) return null;
      const zRows = await d
        .select()
        .from(ziyaretler)
        .where(and(eq(ziyaretler.musteriId, id), eq(ziyaretler.userId, userId), ziyaretSectorWhere))
        .orderBy(desc(ziyaretler.tarih));
      const zs = zRows.map(mapZiyaret);
      return { ...mapMusteriOzet(mRows[0], zs), ziyaretler: zs };
    },

    async createMusteri(input: MusteriGirdi) {
      await ensureWorkspace(userId);
      const row = {
        id: crypto.randomUUID(),
        userId,
        ad: kisa(input.ad, 60) || "İsimsiz",
        soyad: kisa(input.soyad, 60),
        telefon: kisa(input.telefon, 30),
        not: kisa(input.not, 500),
        silindiAt: null as Date | null,
        olusturmaZamani: new Date(),
      };
      await d.insert(musteriler).values(row);
      return mapMusteriOzet(row, []);
    },

    async updateMusteri(id: string, patch: Partial<MusteriGirdi>) {
      await ensureWorkspace(userId);
      const cur = await d
        .select()
        .from(musteriler)
        .where(and(eq(musteriler.id, id), eq(musteriler.userId, userId)))
        .limit(1);
      if (!cur.length) return null;
      const next = {
        ad: patch.ad !== undefined ? kisa(patch.ad, 60) || cur[0].ad : cur[0].ad,
        soyad: patch.soyad !== undefined ? kisa(patch.soyad, 60) : cur[0].soyad,
        telefon: patch.telefon !== undefined ? kisa(patch.telefon, 30) : cur[0].telefon,
        not: patch.not !== undefined ? kisa(patch.not, 500) : cur[0].not,
      };
      await d
        .update(musteriler)
        .set(next)
        .where(and(eq(musteriler.id, id), eq(musteriler.userId, userId)));
      const zRows = await d
        .select()
        .from(ziyaretler)
        .where(and(eq(ziyaretler.musteriId, id), eq(ziyaretler.userId, userId), ziyaretSectorWhere));
      return mapMusteriOzet({ ...cur[0], ...next }, zRows.map(mapZiyaret));
    },

    async deleteMusteri(id: string) {
      await ensureWorkspace(userId);
      const r = await d
        .update(musteriler)
        .set({ silindiAt: new Date() })
        .where(and(eq(musteriler.id, id), eq(musteriler.userId, userId)))
        .returning({ id: musteriler.id });
      return r.length > 0;
    },

    async restoreMusteri(id: string) {
      await ensureWorkspace(userId);
      const r = await d
        .update(musteriler)
        .set({ silindiAt: null })
        .where(and(eq(musteriler.id, id), eq(musteriler.userId, userId)))
        .returning({ id: musteriler.id });
      return r.length > 0;
    },

    async addZiyaret(input: ZiyaretGirdi) {
      await ensureWorkspace(userId);
      if (!(await musteriOwned(input.musteriId))) throw new Error("musteri_not_found");
      const tutar = round2(Math.max(0, num(input.tutar)));
      const row = {
        id: crypto.randomUUID(),
        userId,
        musteriId: input.musteriId,
        hizmet: kisa(input.hizmet, 80),
        tutar: tutar.toFixed(2),
        tarih: gecerliTarih(input.tarih),
        not: kisa(input.not, 500),
        durum: "hazirlaniyor",
        odenen: Math.min(tutar, round2(Math.max(0, num(input.odenen)))).toFixed(2),
        sector: sector ?? "terzi",
        olusturmaZamani: new Date(),
      };
      await d.insert(ziyaretler).values(row);
      return mapZiyaret(row);
    },

    async updateZiyaret(id: string, patch: Partial<Pick<ZiyaretGirdi, "hizmet" | "tutar" | "tarih" | "not">>) {
      await ensureWorkspace(userId);
      const cur = await d
        .select()
        .from(ziyaretler)
        .where(and(eq(ziyaretler.id, id), eq(ziyaretler.userId, userId)))
        .limit(1);
      if (!cur.length) return null;
      const mevcut = mapZiyaret(cur[0]);
      const next = {
        hizmet: patch.hizmet !== undefined ? kisa(patch.hizmet, 80) : mevcut.hizmet,
        tutar: patch.tutar !== undefined ? round2(Math.max(0, num(patch.tutar))) : mevcut.tutar,
        tarih: patch.tarih !== undefined ? gecerliTarih(patch.tarih) : mevcut.tarih,
        not: patch.not !== undefined ? kisa(patch.not, 500) : mevcut.not,
      };
      const set: Record<string, unknown> = { hizmet: next.hizmet, tarih: next.tarih, not: next.not };
      if (patch.tutar !== undefined) {
        set.tutar = next.tutar.toFixed(2);
        // Tutar düşerse ödenen taşmasın (borç negatife inmesin)
        if (mevcut.odenen > next.tutar) set.odenen = next.tutar.toFixed(2);
      }
      await d.update(ziyaretler).set(set).where(and(eq(ziyaretler.id, id), eq(ziyaretler.userId, userId)));
      return { ...mevcut, ...next };
    },

    async updateZiyaretDurum(id: string, durum: ZiyaretDurum) {
      await ensureWorkspace(userId);
      const r = await d
        .update(ziyaretler)
        .set({ durum })
        .where(and(eq(ziyaretler.id, id), eq(ziyaretler.userId, userId)))
        .returning();
      if (!r.length) return null;
      return mapZiyaret(r[0]);
    },

    async tahsilatEkle(id: string, tutar: number) {
      await ensureWorkspace(userId);
      const odeme = round2(Math.max(0, Number(tutar) || 0));
      if (odeme <= 0) return null;
      const cur = await d
        .select()
        .from(ziyaretler)
        .where(and(eq(ziyaretler.id, id), eq(ziyaretler.userId, userId)))
        .limit(1);
      if (!cur.length) return null;
      const z = mapZiyaret(cur[0]);
      const yeni = Math.min(z.tutar, round2(z.odenen + odeme));
      if (yeni <= z.odenen) return z;
      const r = await d
        .update(ziyaretler)
        .set({ odenen: yeni.toFixed(2) })
        .where(and(eq(ziyaretler.id, id), eq(ziyaretler.userId, userId)))
        .returning();
      if (!r.length) return null;
      return mapZiyaret(r[0]);
    },

    async deleteZiyaret(id: string) {
      await ensureWorkspace(userId);
      const r = await d
        .delete(ziyaretler)
        .where(and(eq(ziyaretler.id, id), eq(ziyaretler.userId, userId)))
        .returning({ id: ziyaretler.id });
      return r.length > 0;
    },

    async listAktifZiyaretler() {
      await ensureWorkspace(userId);
      const [zRows, mRows] = await Promise.all([
        d.select().from(ziyaretler).where(and(eq(ziyaretler.userId, userId), ziyaretSectorWhere)),
        d.select().from(musteriler).where(eq(musteriler.userId, userId)),
      ]);
      const adlar = new Map(mRows.map((m) => [m.id, m]));
      return zRows
        .map(mapZiyaret)
        .filter((z) => z.durum !== "teslim")
        .map((z) => {
          const m = adlar.get(z.musteriId);
          return { ...z, ad: m?.ad ?? "", soyad: m?.soyad ?? "", telefon: m?.telefon ?? "" };
        })
        .filter((z) => {
          const m = adlar.get(z.musteriId);
          return !m || m.silindiAt === null;
        })
        .sort((a, b) => a.tarih.localeCompare(b.tarih)) satisfies AktifZiyaret[];
    },

    async updateAyarlar(patch: Partial<Ayarlar>) {
      await ensureWorkspace(userId);
      const current = await getAyarlarImpl();
      const kiraTutari = patch.kiraTutari ?? current.kiraTutari;
      const kiraPeriyodu = patch.kiraPeriyodu ?? current.kiraPeriyodu;
      const aylik =
        patch.aylikKiraKarsiligi ??
        (kiraPeriyodu > 0 ? round2(kiraTutari / kiraPeriyodu) : current.aylikKiraKarsiligi);
      const next: Ayarlar = {
        ...current,
        isletmeAdi: patch.isletmeAdi ?? current.isletmeAdi,
        kiraTutari,
        kiraPeriyodu,
        aylikKiraKarsiligi: aylik,
        paraBirimi: patch.paraBirimi ?? current.paraBirimi,
        kiraSonrakiTarih: patch.kiraSonrakiTarih === undefined ? current.kiraSonrakiTarih : (patch.kiraSonrakiTarih || null),
        acilisBakiyesi: patch.acilisBakiyesi ?? current.acilisBakiyesi,
        aiMotor:
          patch.aiMotor === "groq" || patch.aiMotor === "ollama" || patch.aiMotor === "otomatik"
            ? patch.aiMotor
            : current.aiMotor,
        ollamaModel: patch.ollamaModel !== undefined ? patch.ollamaModel.trim() || "gemma3:4b" : current.ollamaModel,
        whatsappAlici: patch.whatsappAlici !== undefined ? patch.whatsappAlici.trim() || "" : current.whatsappAlici,
        whatsappIsletme:
          patch.whatsappIsletme !== undefined ? patch.whatsappIsletme.trim().slice(0, 30) : current.whatsappIsletme,
        waSablonAlindi: patch.waSablonAlindi !== undefined ? patch.waSablonAlindi.slice(0, 500) : current.waSablonAlindi,
        waSablonHazir: patch.waSablonHazir !== undefined ? patch.waSablonHazir.slice(0, 500) : current.waSablonHazir,
        googleYorumLink:
          patch.googleYorumLink !== undefined ? patch.googleYorumLink.trim().slice(0, 300) : current.googleYorumLink,
      };
      await upsertAyarlar(next);
      return next;
    },

    async addMesaj(rol: "user" | "assistant", icerik: string) {
      await ensureWorkspace(userId);
      const row = {
        id: crypto.randomUUID(),
        userId,
        rol,
        icerik,
        olusturmaZamani: new Date(),
      };
      await d.insert(sohbetMesajlari).values(row);
      return mapMesaj(row);
    },

    async temizleSohbet(locale = "en") {
      await ensureWorkspace(userId);
      const selamRow = {
        id: crypto.randomUUID(),
        userId,
        rol: "assistant" as const,
        icerik: SELAMLAMA[locale] ?? SELAMLAMA.en,
        olusturmaZamani: new Date(),
      };
      await d.insert(sohbetMesajlari).values(selamRow);
      // Karşılama mesajı HARİÇ tüm mesajları sil (asla kaybolmasın)
      await d
        .delete(sohbetMesajlari)
        .where(and(eq(sohbetMesajlari.userId, userId), ne(sohbetMesajlari.id, selamRow.id)));
      return [mapMesaj(selamRow)];
    },

    async sifirlaTumu() {
      await ensureWorkspace(userId);
      const mevcut = await getAyarlarImpl();
      const sifirAyar: Ayarlar = {
        ...mevcut,
        kiraTutari: 0,
        kiraPeriyodu: 1,
        aylikKiraKarsiligi: 0,
        kiraSonrakiTarih: null,
        acilisBakiyesi: 0,
      };
      const selamRow = {
        id: crypto.randomUUID(),
        userId,
        rol: "assistant" as const,
        icerik: SIFIRLAMA_SELAMI,
        olusturmaZamani: new Date(),
      };
      await d.transaction(async (tx) => {
        await tx.insert(sohbetMesajlari).values(selamRow);
        await tx.delete(kayitlar).where(eq(kayitlar.userId, userId));
        await tx
          .delete(sohbetMesajlari)
          .where(and(eq(sohbetMesajlari.userId, userId), ne(sohbetMesajlari.id, selamRow.id)));
        const satir = ayarlarSatiri(userId, sifirAyar);
        const { userId: _u, ...set } = satir;
        void _u;
        await tx
          .insert(kullaniciAyarlar)
          .values(satir)
          .onConflictDoUpdate({ target: kullaniciAyarlar.userId, set });
      });
      return { kayitlar: [], ayarlar: sifirAyar, mesajlar: [mapMesaj(selamRow)] };
    },

    async restoreSnapshot(snapshot: InitData) {
      await ensureWorkspace(userId);
      // Doğrula (bozuk yedek veriyi kabul etme)
      const restoredKayitlar = snapshot.kayitlar.map((item) => {
        const date = String(item.tarih || "");
        const parsedDate = new Date(`${date}T00:00:00Z`);
        if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || Number.isNaN(parsedDate.getTime()) || parsedDate.toISOString().slice(0, 10) !== date) {
          throw new Error("Backup has an invalid entry date.");
        }
        const gelir = Number(item.gelir);
        const gider = Number(item.gider);
        if (!Number.isFinite(gelir) || !Number.isFinite(gider)) throw new Error("Backup has an invalid amount.");
        return {
          id: typeof item.id === "string" && item.id ? item.id : crypto.randomUUID(),
          tarih: date,
          aciklama: String(item.aciklama || "Entry"),
          kategori: kategoriOf(item.kategori),
          gelir: round2(Math.max(0, gelir)),
          gider: round2(Math.max(0, gider)),
          odemeTipi: item.odemeTipi === "Kart" ? ("Kart" as const) : item.odemeTipi === "Havale" ? ("Havale" as const) : ("Nakit" as const),
          kasaEtkisi: round2(gelir - gider),
          olusturmaZamani: Number.isNaN(new Date(item.olusturmaZamani).getTime())
            ? new Date().toISOString()
            : new Date(item.olusturmaZamani).toISOString(),
        };
      });
      const restoredAyarlar = snapshot.ayarlar;
      if (!Number.isFinite(Number(restoredAyarlar.kiraTutari)) || !Number.isFinite(Number(restoredAyarlar.acilisBakiyesi))) {
        throw new Error("Backup has invalid settings.");
      }
      const restoredMesajlar = snapshot.mesajlar.map((item) => ({
        id: typeof item.id === "string" && item.id ? item.id : crypto.randomUUID(),
        rol: item.rol === "user" ? ("user" as const) : ("assistant" as const),
        icerik: String(item.icerik || ""),
        olusturmaZamani: Number.isNaN(new Date(item.olusturmaZamani).getTime())
          ? new Date().toISOString()
          : new Date(item.olusturmaZamani).toISOString(),
      }));

      await d.transaction(async (tx) => {
        await tx.delete(kayitlar).where(eq(kayitlar.userId, userId));
        if (restoredKayitlar.length) {
          await tx.insert(kayitlar).values(
            restoredKayitlar.map((item) => ({
              id: item.id,
              userId,
              tarih: item.tarih,
              aciklama: item.aciklama,
              kategori: item.kategori,
              gelir: item.gelir.toFixed(2),
              gider: item.gider.toFixed(2),
              odemeTipi: item.odemeTipi,
              kasaEtkisi: item.kasaEtkisi.toFixed(2),
              olusturmaZamani: new Date(item.olusturmaZamani),
            }))
          );
        }
        const satir = ayarlarSatiri(userId, { ...restoredAyarlar, id: 1 });
        const { userId: _u, ...set } = satir;
        void _u;
        await tx
          .insert(kullaniciAyarlar)
          .values(satir)
          .onConflictDoUpdate({ target: kullaniciAyarlar.userId, set });
        await tx.delete(sohbetMesajlari).where(eq(sohbetMesajlari.userId, userId));
        if (restoredMesajlar.length) {
          await tx.insert(sohbetMesajlari).values(
            restoredMesajlar.map((item) => ({
              id: item.id,
              userId,
              rol: item.rol,
              icerik: item.icerik,
              olusturmaZamani: new Date(item.olusturmaZamani),
            }))
          );
        }
      });

      return {
        kayitlar: restoredKayitlar.map((item) => ({
          ...item,
          gelir: item.gelir,
          gider: item.gider,
          olusturmaZamani: item.olusturmaZamani,
        })) as Kayit[],
        ayarlar: { ...restoredAyarlar, id: 1 },
        mesajlar: restoredMesajlar.map((m) => ({ ...m })) as SohbetMesaji[],
      };
    },

    async restoreLatestBackup() {
      // DB modunda kullanıcı başına dosya yedeği yoktur: kullanıcı yedeğini
      // /api/hafiza üzerinden (JSON dosyası) geri yükleyebilir.
      return null;
    },

    async getInitData() {
      await ensureWorkspace(userId);
      const [kayitRows, ayarRows, mesajRows] = await Promise.all([
        d.select().from(kayitlar).where(eq(kayitlar.userId, userId)),
        d.select().from(kullaniciAyarlar).where(eq(kullaniciAyarlar.userId, userId)).limit(1),
        d
          .select()
          .from(sohbetMesajlari)
          .where(eq(sohbetMesajlari.userId, userId))
          .orderBy(desc(sohbetMesajlari.olusturmaZamani))
          .limit(200),
      ]);
      return {
        kayitlar: kayitRows.map(mapKayit).sort((a, b) => a.tarih.localeCompare(b.tarih)),
        ayarlar: ayarRows[0] ? mapAyar(ayarRows[0]) : varsayilanAyarlar(toISODate()),
        mesajlar: mesajRows.map(mapMesaj).reverse(),
      };
    },
  };

  /* ======================= SEKTÖR-ÖZEL MODÜLLER ======================= */

  const scoped: ScopedDb = {
    ...tenant,
    userId,
    sector,

    async istatistik() {
      await ensureWorkspace(userId);
      const res = await d.execute(sql`
        select (select count(*) from kayitlar where user_id = ${userId})::int as kayit,
               (select count(*) from musteriler where user_id = ${userId})::int as musteri,
               (select count(*) from sohbet_mesajlari where user_id = ${userId})::int as mesaj
      `);
      const row = (res as unknown as { rows: Array<Record<string, unknown>> }).rows?.[0] ?? {};
      return {
        kayitSayisi: Number(row.kayit ?? 0),
        musteriSayisi: Number(row.musteri ?? 0),
        mesajSayisi: Number(row.mesaj ?? 0),
      };
    },

    /* ---- Teknik servis ---- */

    async listTeknikServis(filtre) {
      await ensureWorkspace(userId);
      const durum = filtre?.durum && (TS_DURUMLARI as readonly string[]).includes(filtre.durum) ? filtre.durum : undefined;
      const rows = await d
        .select()
        .from(teknikServisIsleri)
        .where(
          and(
            eq(teknikServisIsleri.userId, userId),
            durum ? eq(teknikServisIsleri.durum, durum) : undefined
          )
        )
        .orderBy(desc(teknikServisIsleri.kabulTarihi), desc(teknikServisIsleri.olusturmaZamani));
      const harita = await musteriHaritasi();
      let liste = rows.map((r) => mapTs(r, harita.get(r.musteriId)));
      const q = filtre?.q?.trim().toLocaleLowerCase("tr");
      if (q) {
        liste = liste.filter((x) =>
          `${x.musteriAd} ${x.musteriSoyad} ${x.musteriTelefon} ${x.cihazMarka} ${x.cihazModel} ${x.seriNo} ${x.yapilacakIslem}`
            .toLocaleLowerCase("tr")
            .includes(q)
        );
      }
      return liste;
    },

    async getTeknikServis(id: string) {
      await ensureWorkspace(userId);
      const rows = await d
        .select()
        .from(teknikServisIsleri)
        .where(and(eq(teknikServisIsleri.id, id), eq(teknikServisIsleri.userId, userId)))
        .limit(1);
      if (!rows.length) return null;
      const harita = await musteriHaritasi();
      return mapTs(rows[0], harita.get(rows[0].musteriId));
    },

    async createTeknikServis(input: TeknikServisGirdi) {
      await ensureWorkspace(userId);
      if (!(await musteriOwned(input.musteriId))) throw new Error("musteri_not_found");
      const parcalar = parcalarOf(input.parcalar ?? []);
      const iscilik = round2(Math.max(0, num(input.iscilikUcreti)));
      const malzeme =
        input.malzemeUcreti != null
          ? round2(Math.max(0, num(input.malzemeUcreti)))
          : round2(parcalar.reduce((s, p) => s + p.maliyet, 0));
      const toplam = round2(iscilik + malzeme);
      const kapora = Math.min(toplam, round2(Math.max(0, num(input.kapora))));
      const durum: TsDurum =
        input.durum && (TS_DURUMLARI as readonly string[]).includes(input.durum) ? input.durum : "alindi";
      const kabulTarihi = gecerliTarih(input.kabulTarihi || toISODate());
      const teslimTarihi =
        durum === "teslim_edildi"
          ? input.teslimTarihi
            ? gecerliTarih(input.teslimTarihi)
            : toISODate()
          : input.teslimTarihi
            ? gecerliTarih(input.teslimTarihi)
            : null;
      const row = {
        id: crypto.randomUUID(),
        userId,
        musteriId: input.musteriId,
        cihazMarka: kisa(input.cihazMarka, 80),
        cihazModel: kisa(input.cihazModel, 80),
        cihazRengi: kisa(input.cihazRengi, 60),
        seriNo: kisa(input.seriNo, 60),
        aksesuar: kisa(input.aksesuar, 500),
        arizaBildirim: kisa(input.arizaBildirim, 2000),
        arizaTespit: kisa(input.arizaTespit, 2000),
        yapilacakIslem: kisa(input.yapilacakIslem, 2000),
        parcalar,
        iscilikUcreti: iscilik.toFixed(2),
        malzemeUcreti: malzeme.toFixed(2),
        toplamUcret: toplam.toFixed(2),
        kapora: kapora.toFixed(2),
        durum,
        garantiGun: Math.max(0, Math.floor(num(input.garantiGun))),
        garantiNot: kisa(input.garantiNot, 500),
        not: kisa(input.not, 1000),
        kabulTarihi,
        teslimTarihi,
        olusturmaZamani: new Date(),
        guncellemeZamani: new Date(),
      };
      await d.insert(teknikServisIsleri).values(row);
      const harita = await musteriHaritasi();
      return mapTs(row, harita.get(row.musteriId));
    },

    async updateTeknikServis(id: string, patch: Partial<TeknikServisGirdi>) {
      await ensureWorkspace(userId);
      const cur = await d
        .select()
        .from(teknikServisIsleri)
        .where(and(eq(teknikServisIsleri.id, id), eq(teknikServisIsleri.userId, userId)))
        .limit(1);
      if (!cur.length) return null;
      const mevcut = mapTs(cur[0]);

      const set: Record<string, unknown> = {};
      if (patch.cihazMarka !== undefined) set.cihazMarka = kisa(patch.cihazMarka, 80);
      if (patch.cihazModel !== undefined) set.cihazModel = kisa(patch.cihazModel, 80);
      if (patch.cihazRengi !== undefined) set.cihazRengi = kisa(patch.cihazRengi, 60);
      if (patch.aksesuar !== undefined) set.aksesuar = kisa(patch.aksesuar, 500);
      if (patch.seriNo !== undefined) set.seriNo = kisa(patch.seriNo, 60);
      if (patch.arizaBildirim !== undefined) set.arizaBildirim = kisa(patch.arizaBildirim, 2000);
      if (patch.arizaTespit !== undefined) set.arizaTespit = kisa(patch.arizaTespit, 2000);
      if (patch.yapilacakIslem !== undefined) set.yapilacakIslem = kisa(patch.yapilacakIslem, 2000);
      if (patch.garantiNot !== undefined) set.garantiNot = kisa(patch.garantiNot, 500);
      if (patch.not !== undefined) set.not = kisa(patch.not, 1000);
      if (patch.garantiGun !== undefined) set.garantiGun = Math.max(0, Math.floor(num(patch.garantiGun)));
      if (patch.parcalar !== undefined) {
        const parcalar = parcalarOf(patch.parcalar);
        set.parcalar = parcalar;
        if (patch.malzemeUcreti == null) set.malzemeUcreti = round2(parcalar.reduce((s, p) => s + p.maliyet, 0)).toFixed(2);
      }
      if (patch.malzemeUcreti !== undefined) set.malzemeUcreti = round2(Math.max(0, num(patch.malzemeUcreti))).toFixed(2);
      if (patch.iscilikUcreti !== undefined) set.iscilikUcreti = round2(Math.max(0, num(patch.iscilikUcreti))).toFixed(2);
      if (patch.kapora !== undefined) set.kapora = round2(Math.max(0, num(patch.kapora))).toFixed(2);
      // Toplamı yeniden hesapla (değişen kalemler üzerinden)
      const iscilikYeni = set.iscilikUcreti !== undefined ? num(set.iscilikUcreti as string) : mevcut.iscilikUcreti;
      const malzemeYeni = set.malzemeUcreti !== undefined ? num(set.malzemeUcreti as string) : mevcut.malzemeUcreti;
      set.toplamUcret = round2(iscilikYeni + malzemeYeni).toFixed(2);
      const kaporaYeni = set.kapora !== undefined ? num(set.kapora as string) : mevcut.kapora;
      set.kapora = Math.min(num(set.toplamUcret as string), Math.max(0, kaporaYeni)).toFixed(2);

      if (patch.durum !== undefined && (TS_DURUMLARI as readonly string[]).includes(patch.durum)) {
        set.durum = patch.durum;
        if (patch.durum === "teslim_edildi" && !mevcut.teslimTarihi) set.teslimTarihi = toISODate();
        if (patch.durum !== "teslim_edildi" && mevcut.teslimTarihi) set.teslimTarihi = null;
      }
      if (patch.teslimTarihi !== undefined) set.teslimTarihi = patch.teslimTarihi ? gecerliTarih(patch.teslimTarihi) : null;
      set.guncellemeZamani = new Date();

      const r = await d
        .update(teknikServisIsleri)
        .set(set)
        .where(and(eq(teknikServisIsleri.id, id), eq(teknikServisIsleri.userId, userId)))
        .returning();
      if (!r.length) return null;
      const harita = await musteriHaritasi();
      return mapTs(r[0], harita.get(r[0].musteriId));
    },

    async deleteTeknikServis(id: string) {
      await ensureWorkspace(userId);
      const r = await d
        .delete(teknikServisIsleri)
        .where(and(eq(teknikServisIsleri.id, id), eq(teknikServisIsleri.userId, userId)))
        .returning({ id: teknikServisIsleri.id });
      return r.length > 0;
    },

    /* ---- Ayakkabı tamiri ---- */

    async listAyakkabi(filtre) {
      await ensureWorkspace(userId);
      const durum = filtre?.durum && (AY_DURUMLARI as readonly string[]).includes(filtre.durum) ? filtre.durum : undefined;
      const rows = await d
        .select()
        .from(ayakkabiIsleri)
        .where(and(eq(ayakkabiIsleri.userId, userId), durum ? eq(ayakkabiIsleri.durum, durum) : undefined))
        .orderBy(desc(ayakkabiIsleri.kabulTarihi), desc(ayakkabiIsleri.olusturmaZamani));
      const harita = await musteriHaritasi();
      let liste = rows.map((r) => mapAy(r, harita.get(r.musteriId)));
      const q = filtre?.q?.trim().toLocaleLowerCase("tr");
      if (q) {
        liste = liste.filter((x) =>
          `${x.musteriAd} ${x.musteriSoyad} ${x.musteriTelefon} ${x.ayakkabiTur} ${x.marka} ${x.islem}`
            .toLocaleLowerCase("tr")
            .includes(q)
        );
      }
      return liste;
    },

    async getAyakkabi(id: string) {
      await ensureWorkspace(userId);
      const rows = await d
        .select()
        .from(ayakkabiIsleri)
        .where(and(eq(ayakkabiIsleri.id, id), eq(ayakkabiIsleri.userId, userId)))
        .limit(1);
      if (!rows.length) return null;
      const harita = await musteriHaritasi();
      return mapAy(rows[0], harita.get(rows[0].musteriId));
    },

    async createAyakkabi(input: AyakkabiGirdi) {
      await ensureWorkspace(userId);
      if (!(await musteriOwned(input.musteriId))) throw new Error("musteri_not_found");
      const iscilik = round2(Math.max(0, num(input.iscilikUcreti)));
      const malzeme = round2(Math.max(0, num(input.malzemeUcreti)));
      const toplam = round2(iscilik + malzeme);
      const odenen = Math.min(toplam, round2(Math.max(0, num(input.odenen))));
      const durum: AyDurum =
        input.durum && (AY_DURUMLARI as readonly string[]).includes(input.durum) ? input.durum : "kabul";
      const kabulTarihi = gecerliTarih(input.kabulTarihi || toISODate());
      const teslimTarihi =
        durum === "teslim_edildi"
          ? input.teslimTarihi
            ? gecerliTarih(input.teslimTarihi)
            : toISODate()
          : input.teslimTarihi
            ? gecerliTarih(input.teslimTarihi)
            : null;
      const row = {
        id: crypto.randomUUID(),
        userId,
        musteriId: input.musteriId,
        ayakkabiTur: kisa(input.ayakkabiTur, 80),
        marka: kisa(input.marka, 80),
        islem: kisa(input.islem, 80),
        aciklama: kisa(input.aciklama, 2000),
        iscilikUcreti: iscilik.toFixed(2),
        malzemeUcreti: malzeme.toFixed(2),
        toplamUcret: toplam.toFixed(2),
        odenen: odenen.toFixed(2),
        durum,
        not: kisa(input.not, 1000),
        kabulTarihi,
        teslimTarihi,
        olusturmaZamani: new Date(),
        guncellemeZamani: new Date(),
      };
      await d.insert(ayakkabiIsleri).values(row);
      const harita = await musteriHaritasi();
      return mapAy(row, harita.get(row.musteriId));
    },

    async updateAyakkabi(id: string, patch: Partial<AyakkabiGirdi>) {
      await ensureWorkspace(userId);
      const cur = await d
        .select()
        .from(ayakkabiIsleri)
        .where(and(eq(ayakkabiIsleri.id, id), eq(ayakkabiIsleri.userId, userId)))
        .limit(1);
      if (!cur.length) return null;
      const mevcut = mapAy(cur[0]);

      const set: Record<string, unknown> = {};
      if (patch.ayakkabiTur !== undefined) set.ayakkabiTur = kisa(patch.ayakkabiTur, 80);
      if (patch.marka !== undefined) set.marka = kisa(patch.marka, 80);
      if (patch.islem !== undefined) set.islem = kisa(patch.islem, 80);
      if (patch.aciklama !== undefined) set.aciklama = kisa(patch.aciklama, 2000);
      if (patch.not !== undefined) set.not = kisa(patch.not, 1000);
      if (patch.iscilikUcreti !== undefined) set.iscilikUcreti = round2(Math.max(0, num(patch.iscilikUcreti))).toFixed(2);
      if (patch.malzemeUcreti !== undefined) set.malzemeUcreti = round2(Math.max(0, num(patch.malzemeUcreti))).toFixed(2);
      const iscilikYeni = set.iscilikUcreti !== undefined ? num(set.iscilikUcreti as string) : mevcut.iscilikUcreti;
      const malzemeYeni = set.malzemeUcreti !== undefined ? num(set.malzemeUcreti as string) : mevcut.malzemeUcreti;
      const toplamYeni = round2(iscilikYeni + malzemeYeni);
      set.toplamUcret = toplamYeni.toFixed(2);
      if (patch.odenen !== undefined) set.odenen = Math.min(toplamYeni, round2(Math.max(0, num(patch.odenen)))).toFixed(2);
      if (patch.durum !== undefined && (AY_DURUMLARI as readonly string[]).includes(patch.durum)) {
        set.durum = patch.durum;
        if (patch.durum === "teslim_edildi" && !mevcut.teslimTarihi) set.teslimTarihi = toISODate();
        if (patch.durum !== "teslim_edildi" && mevcut.teslimTarihi) set.teslimTarihi = null;
      }
      if (patch.teslimTarihi !== undefined) set.teslimTarihi = patch.teslimTarihi ? gecerliTarih(patch.teslimTarihi) : null;
      set.guncellemeZamani = new Date();

      const r = await d
        .update(ayakkabiIsleri)
        .set(set)
        .where(and(eq(ayakkabiIsleri.id, id), eq(ayakkabiIsleri.userId, userId)))
        .returning();
      if (!r.length) return null;
      const harita = await musteriHaritasi();
      return mapAy(r[0], harita.get(r[0].musteriId));
    },

    async deleteAyakkabi(id: string) {
      await ensureWorkspace(userId);
      const r = await d
        .delete(ayakkabiIsleri)
        .where(and(eq(ayakkabiIsleri.id, id), eq(ayakkabiIsleri.userId, userId)))
        .returning({ id: ayakkabiIsleri.id });
      return r.length > 0;
    },
  };

  return scoped;
}
