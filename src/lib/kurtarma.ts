import { createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { KURTARMA_DENEME_LIMITI, KURTARMA_KILIT_DK } from "./sector";

/**
 * Şifre kurtarma — SAF mantık (DB/DOM bağımlılığı yok).
 * API rotası bunu kullanır; scripts/test-sektor.mjs birim testlerini burada koşar.
 *
 * Akış: kullanıcı e-posta verir → route (service role) auth.users'tan user_id'yi
 * bulur → kurtarma_bilgileri satırını okur → dogrula(kayit, girdi, userId) ile
 * dört bilgiyi doğrular (anne adının ilk iki harfi, telefonun son dört hanesi,
 * gizli nesne, altı haneli PIN) → başarılıysa tek kullanımlık jeton üretir →
 * jetonla yeni şifre belirlenir (admin.updateUserById).
 *
 * Güvenlik ilkeleri:
 *  - Anne adı TAM olarak saklanmaz: yalnızca ilk iki harfin hash'i tutulur.
 *  - PIN asla düz metin saklanmaz: SHA-256(userId + pepper + pin).
 *  - Hash'ler kullanıcı kimliğiyle salalanır (çapraz kullanıcı rainbow tablosu engeli).
 *  - Pepper için KURTARMA_SALT env'i önerilir (yoksa yerleşik varsayılan).
 *  - Telefonun yalnızca son 4 hanesi tutulur (düşük hassasiyet).
 *  - 5 başarısız deneme → 15 dakika kilit; başarıda sayaç sıfırlanır.
 */

function pepper(): string {
  return (process.env.KURTARMA_SALT || "").trim() || "myshopledger-kurtarma-v1";
}

/** Anne adı normalizasyonu: boşlukları kısalt, TR küçük harf, ilk iki harf. */
export function normalizeAnneAdi(anneAdi: string): string {
  const s = String(anneAdi || "").trim().replace(/\s+/g, " ").toLocaleLowerCase("tr");
  return s.slice(0, 2);
}

/** Telefonun rakamsal son dört hanesi. */
export function telefonSon4(telefon: string): string {
  const d = String(telefon || "").replace(/\D/g, "");
  return d.slice(-4);
}

/** Altı haneli PIN mi? (yalnızca rakam, tam 6) */
export function pinGecerliMi(pin: string): boolean {
  return /^\d{6}$/.test(String(pin || ""));
}

export function hashPin(userId: string, pin: string): string {
  return createHash("sha256").update(`${userId}:${pepper()}:${pin}`).digest("hex");
}

export function hashAnneAdi(userId: string, anneAdi: string): string {
  return createHash("sha256").update(`${userId}:${pepper()}:anne:${normalizeAnneAdi(anneAdi)}`).digest("hex");
}

export function hashJeton(jeton: string): string {
  return createHash("sha256").update(`${pepper()}:jeton:${jeton}`).digest("hex");
}

/** Tek kullanımlık, kriptografik rastgele sıfırlama jetonu (hex). */
export function yeniJeton(): string {
  return randomBytes(24).toString("hex");
}

export type KurtarmaKayit = {
  anne_ad_hash: string;
  telefon_son4: string;
  gizli_nesne: string;
  pin_hash: string;
  deneme: number;
  kilitliye_kadar: string | null;
};

export type DogrulaGirdi = {
  anneAdi: string;
  telefon: string;
  gizliNesne: string;
  pin: string;
};

export type DogrulaSonuc = {
  ok: boolean;
  /** true = kilit aktif, deneme hakkı yok. */
  kilitli: boolean;
  /** Kalan deneme hakkı. */
  kalanDeneme: number;
  /** Kalıcılaştırılması gereken yeni sayaç durumu. */
  yeniDeneme: number;
  yeniKilitliyeKadar: string | null;
  /** Kullanıcıya gösterilecek mesaj (hesap varlığı sızdırmaz). */
  mesaj: string;
};

const SABIT_MESAJ = "Bilgiler eşleşmedi. Lütfen kontrol edip tekrar deneyin.";

function esitMi(a: string, b: string): boolean {
  const ba = Buffer.from(String(a || ""), "hex");
  const bb = Buffer.from(String(b || ""), "hex");
  if (ba.length === 0 || bb.length === 0 || ba.length !== bb.length) return false;
  try {
    return timingSafeEqual(ba, bb);
  } catch {
    return false;
  }
}

/**
 * Kurtarma doğrulama durum makinesi (saf).
 * Anne adının İLK İKİ HARFİ + telefonun SON DÖRT HANESİ + gizli nesne + PIN
 * dördü birden eşleşirse başarılı; her başarısızlıkta sayaç artar, limitte kilit.
 * userId, saklanan hash'lerle aynı salama için(route'dan) verilir.
 */
export function dogrula(kayit: KurtarmaKayit | null, girdi: DogrulaGirdi, userId: string, now: Date = new Date()): DogrulaSonuc {
  const simdi = now.getTime();

  // Kilit aktif mi? (süresi dolmuşsa sayacı sıfırla)
  let deneme = kayit?.deneme || 0;
  let kilitliye = kayit?.kilitliye_kadar || null;
  if (kayit && kilitliye && new Date(kilitliye).getTime() <= simdi) {
    deneme = 0;
    kilitliye = null;
  }
  if (kayit && kilitliye && new Date(kilitliye).getTime() > simdi) {
    return {
      ok: false,
      kilitli: true,
      kalanDeneme: 0,
      yeniDeneme: deneme,
      yeniKilitliyeKadar: kilitliye,
      mesaj: `Çok fazla deneme. Güvenlik kilidi ${new Date(kilitliye).toLocaleTimeString("tr-TR")} saatine kadar sürecek.`,
    };
  }

  if (!kayit || !kayit.anne_ad_hash || !kayit.pin_hash) {
    // Kayıt yok / kurtarma bilgisi eksik — aynı genel mesaj (hesap varlığı sızmasın).
    return { ok: false, kilitli: false, kalanDeneme: KURTARMA_DENEME_LIMITI, yeniDeneme: 0, yeniKilitliyeKadar: null, mesaj: SABIT_MESAJ };
  }

  const anneOk = esitMi(hashAnneAdi(userId, girdi.anneAdi), kayit.anne_ad_hash);
  const s4 = telefonSon4(girdi.telefon);
  const telOk = s4.length === 4 && s4 === kayit.telefon_son4;
  const nesneOk = String(girdi.gizliNesne || "").trim() === kayit.gizli_nesne;
  const pinOk = pinGecerliMi(girdi.pin) && esitMi(hashPin(userId, girdi.pin), kayit.pin_hash);

  if (anneOk && telOk && nesneOk && pinOk) {
    return { ok: true, kilitli: false, kalanDeneme: KURTARMA_DENEME_LIMITI, yeniDeneme: 0, yeniKilitliyeKadar: null, mesaj: "ok" };
  }

  const yeniDeneme = deneme + 1;
  if (yeniDeneme >= KURTARMA_DENEME_LIMITI) {
    const kilit = new Date(simdi + KURTARMA_KILIT_DK * 60_000);
    return {
      ok: false,
      kilitli: true,
      kalanDeneme: 0,
      yeniDeneme: 0,
      yeniKilitliyeKadar: kilit.toISOString(),
      mesaj: `Çok fazla başarısız deneme. Güvenlik için ${KURTARMA_KILIT_DK} dakika beklemelisiniz.`,
    };
  }
  return {
    ok: false,
    kilitli: false,
    kalanDeneme: KURTARMA_DENEME_LIMITI - yeniDeneme,
    yeniDeneme,
    yeniKilitliyeKadar: null,
    mesaj: `${SABIT_MESAJ} (Kalan deneme: ${KURTARMA_DENEME_LIMITI - yeniDeneme})`,
  };
}
