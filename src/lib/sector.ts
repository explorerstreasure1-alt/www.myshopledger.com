/**
 * Sektör modülleri — ortak tipler, sabitler ve yardımcılar.
 * Bu dosya saf mantık içerir (Supabase/DOM bağımlılığı yok); hem sunucu
 * hem istemci hem de test betikleri tarafından kullanılabilir.
 *
 * Modüller: teknik-servis, terzi, ayakkabi, kuru-temizleme.
 * Ortak muhasebe/müşteri/WhatsApp/rapor altyapısı değişmeden kullanılır;
 * buradaki varlıklar yalnızca ilgili sektörde görünür.
 */

export const SEKTORLER = ["teknik-servis", "terzi", "ayakkabi", "kuru-temizleme"] as const;
export type Sektor = (typeof SEKTORLER)[number];

export const SEKTOR_ETIKET: Record<Sektor, string> = {
  "teknik-servis": "Teknik Servis",
  terzi: "Terzi",
  ayakkabi: "Ayakkabı Tamircisi",
  "kuru-temizleme": "Kuru Temizleme",
};

export function sektorMu(s: unknown): s is Sektor {
  return typeof s === "string" && (SEKTORLER as readonly string[]).includes(s);
}

/** Eski/boş sektör değerleri → terzi (geriye dönük uyum: mevcut hesaplar bozulmaz). */
export function sektorVeyaTerzi(s: unknown): Sektor {
  return sektorMu(s) ? s : "terzi";
}

/* ============================= TEKNİK SERVİS ============================= */

export const SERVIS_DURUMLARI = [
  "teslim_alindi",
  "inceleme_bekliyor",
  "ariza_tespit",
  "musteri_onayi",
  "tamir_ediliyor",
  "parca_bekliyor",
  "tamir_tamamlandi",
  "teslime_hazir",
  "teslim_edildi",
  "iptal",
] as const;
export type ServisDurum = (typeof SERVIS_DURUMLARI)[number];

/** Teslim edilmiş/iptal dışındaki tüm durumlar "açık iş" sayılır. */
export const SERVIS_ACIK_DURUMLAR: ServisDurum[] = [
  "teslim_alindi",
  "inceleme_bekliyor",
  "ariza_tespit",
  "musteri_onayi",
  "tamir_ediliyor",
  "parca_bekliyor",
  "tamir_tamamlandi",
  "teslime_hazir",
];

export const CIHAZ_TURLERI = [
  "Telefon",
  "Tablet",
  "Bilgisayar",
  "Dizüstü bilgisayar",
  "Televizyon",
  "Oyun konsolu",
  "Diğer",
] as const;

export type ServisOdemeTipi = "Nakit" | "Kart" | "Havale";

export type ServisKaydi = {
  id: string;
  servisNo: string;
  /** musteriler tablosuna bağlılık (telefon/ad eşleşmesiyle kurulur; opsiyonel). */
  musteriId: string | null;
  musteriAd: string;
  musteriSoyad: string;
  musteriTelefon: string;
  cihazTuru: string;
  marka: string;
  model: string;
  imei: string;
  seriNo: string;
  renk: string;
  /** Müşterinin bildirdiği arıza (kabul anındaki ifade). */
  arizaBildirim: string;
  arizaAciklama: string;
  incelemeSonucu: string;
  yapilacakIslem: string;
  yedekParcalar: string;
  iscilikUcreti: number;
  parcaMaliyeti: number;
  toplamUcret: number;
  tahminiTeslim: string | null;
  kapora: number;
  /** toplamUcret - kapora (negatif değil). */
  kalan: number;
  ekranDurumu: string;
  kasaDurumu: string;
  aciliyorMu: boolean;
  hasarAciklama: string;
  aksesuarlar: string;
  durum: ServisDurum;
  odemeTipi: ServisOdemeTipi;
  garantiBaslangic: string;
  garantiAy: number;
  garantiBitis: string;
  teslimTarihi: string | null;
  /** Kapora gelire işlendi mi (çift kayıt koruması). */
  kaporaIslendi: boolean;
  /** Tam gelir (kalan veya toplam) işlendi mi (çift kayıt koruması). */
  gelirIslendi: boolean;
  olusturmaZamani: string;
  guncellemeZamani: string;
};

export type ServisDurumGecmisi = {
  id: string;
  servisId: string;
  durum: ServisDurum;
  tarih: string;
};

export type ServisGirdi = {
  musteriId?: string | null;
  musteriAd: string;
  musteriSoyad?: string;
  musteriTelefon?: string;
  cihazTuru?: string;
  marka?: string;
  model?: string;
  imei?: string;
  seriNo?: string;
  renk?: string;
  arizaBildirim?: string;
  arizaAciklama?: string;
  incelemeSonucu?: string;
  yapilacakIslem?: string;
  yedekParcalar?: string;
  iscilikUcreti?: number;
  parcaMaliyeti?: number;
  tahminiTeslim?: string | null;
  kapora?: number;
  ekranDurumu?: string;
  kasaDurumu?: string;
  aciliyorMu?: boolean;
  hasarAciklama?: string;
  aksesuarlar?: string;
  odemeTipi?: ServisOdemeTipi;
  garantiAy?: number;
};

/** Garanti bitiş: başlangıç + N ay (ayın aynı günü; aydaysa son gün). */
export function garantiHesapla(baslangic: string, ay: number): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(baslangic) || !Number.isFinite(ay) || ay <= 0) return baslangic;
  const [y, m, d] = baslangic.split("-").map(Number);
  const toplam = (m - 1 + Math.round(ay));
  const ny = y + Math.floor(toplam / 12);
  const nm = (toplam % 12) + 1;
  const sonGun = new Date(ny, nm, 0).getDate();
  const nd = Math.min(d, sonGun);
  return `${ny}-${String(nm).padStart(2, "0")}-${String(nd).padStart(2, "0")}`;
}

/** Kalan borç: toplam - kapora, asla negatif değil. */
export function servisKalan(toplamUcret: number, kapora: number): number {
  return Math.max(0, round2((Number(toplamUcret) || 0) - (Number(kapora) || 0)));
}

/* ================================ TERZİ ================================= */

export const KIYAFET_TURLERI = [
  "Pantolon",
  "Ceket",
  "Gömlek",
  "Elbise",
  "Takım Elbise",
  "Kaban",
  "Mont",
  "Bluz",
  "Yelek",
  "Diğer",
] as const;

export type OlcuKaydi = {
  id: string;
  musteriId: string;
  /** Ölçü alma tarihi (geçmiş kaydı korumak için her satır sabit kalır). */
  tarih: string;
  boy: number | null;
  bel: number | null;
  gogus: number | null;
  omuz: number | null;
  kol: number | null;
  paca: number | null;
  digerOlculer: string;
  kiyafetTuru: string;
  yapilacakIslem: string;
  provaTarihi: string | null;
  teslimTarihi: string | null;
  iscilikUcreti: number;
  malzemeMaliyeti: number;
  olusturmaZamani: string;
};

export type OlcuGirdi = {
  musteriId: string;
  tarih?: string;
  boy?: number | null;
  bel?: number | null;
  gogus?: number | null;
  omuz?: number | null;
  kol?: number | null;
  paca?: number | null;
  digerOlculer?: string;
  kiyafetTuru?: string;
  yapilacakIslem?: string;
  provaTarihi?: string | null;
  teslimTarihi?: string | null;
  iscilikUcreti?: number;
  malzemeMaliyeti?: number;
};

/* =========================== AYAKKABI TAMİRCİSİ ========================== */

export const AYAKKABI_TURLERI = [
  "Bot",
  "Çizme",
  "Spor Ayakkabı",
  "Klasik Ayakkabı",
  "Sandalet",
  "Terlik",
  "Ev Ayakkabısı",
  "Diğer",
] as const;

export const AYAKKABI_ISLEMLERI = [
  "Taban Değişimi",
  "Topuk Değişimi",
  "Dikiş",
  "Boya",
  "Bakım",
] as const;

export type AyakkabiDurum = "alindi" | "hazirlaniyor" | "tamamlandi" | "teslim" | "iptal";

export const AYAKKABI_DURUMLARI: AyakkabiDurum[] = ["alindi", "hazirlaniyor", "tamamlandi", "teslim", "iptal"];

export type AyakkabiIsi = {
  id: string;
  isNo: string;
  musteriId: string | null;
  musteriAd: string;
  musteriTelefon: string;
  marka: string;
  model: string;
  tur: string;
  islemler: string[];
  malzeme: string;
  malzemeMaliyeti: number;
  iscilikUcreti: number;
  teslimTarihi: string | null;
  durum: AyakkabiDurum;
  not: string;
  olusturmaZamani: string;
  guncellemeZamani: string;
};

export type AyakkabiGirdi = {
  musteriId?: string | null;
  musteriAd?: string;
  musteriTelefon?: string;
  marka?: string;
  model?: string;
  tur?: string;
  islemler?: string[];
  malzeme?: string;
  malzemeMaliyeti?: number;
  iscilikUcreti?: number;
  teslimTarihi?: string | null;
  durum?: AyakkabiDurum;
  not?: string;
};

/* ============================= KURU TEMİZLEME ============================ */

export type KtParcaDurum = "alindi" | "yikaniyor" | "hazir" | "teslim" | "iptal";

export const KT_PARCA_DURUMLARI: KtParcaDurum[] = ["alindi", "yikaniyor", "hazir", "teslim", "iptal"];

export type KtSiparisDurum = "alindi" | "hazirlaniyor" | "hazir" | "teslim" | "iptal";

export const KT_SIPARIS_DURUMLARI: KtSiparisDurum[] = ["alindi", "hazirlaniyor", "hazir", "teslim", "iptal"];

export type KtParca = {
  id: string;
  siparisId: string;
  kiyafetTuru: string;
  marka: string;
  model: string;
  renk: string;
  kumas: string;
  lekeBilgisi: string;
  hasarBilgisi: string;
  temizlikIslemi: string;
  parcaFiyati: number;
  durum: KtParcaDurum;
};

/** Bir müşteri + tek sipariş + birden fazla kıyafet (toplu sipariş). */
export type KtSiparis = {
  id: string;
  siparisNo: string;
  musteriId: string | null;
  musteriAd: string;
  musteriTelefon: string;
  durum: KtSiparisDurum;
  teslimTarihi: string | null;
  not: string;
  olusturmaZamani: string;
  guncellemeZamani: string;
  parcalar: KtParca[];
  /** parcalar toplamı (sunucuda hesaplanır). */
  toplamTutar: number;
};

export type KtParcaGirdi = {
  kiyafetTuru?: string;
  marka?: string;
  model?: string;
  renk?: string;
  kumas?: string;
  lekeBilgisi?: string;
  hasarBilgisi?: string;
  temizlikIslemi?: string;
  parcaFiyati?: number;
  durum?: KtParcaDurum;
};

export type KtSiparisGirdi = {
  musteriId?: string | null;
  musteriAd?: string;
  musteriTelefon?: string;
  teslimTarihi?: string | null;
  not?: string;
  parcalar: KtParcaGirdi[];
};

/* ============================ SHİFRE KURTARMA ============================ */

/** Kurtarma doğrulamasında seçilebilen gizli nesne/sembol listesi. */
export const GIZLI_NESNELER = [
  "Güneş",
  "Ay",
  "Yıldız",
  "Deniz",
  "Çiçek",
  "Ağaç",
  "Kuş",
  "Balık",
  "Anahtar",
  "Kitap",
  "Masa",
  "Müzik Notası",
] as const;

export type GizliNesne = (typeof GIZLI_NESNELER)[number];

/** Kurtarma deneme sınırı: 5 başarısız deneme → 15 dakika kilit. */
export const KURTARMA_DENEME_LIMITI = 5;
export const KURTARMA_KILIT_DK = 15;
/** Doğrulama sonrası geçerli tek kullanımlık sıfırlama jetonu (dk). */
export const KURTARMA_JETON_DK = 15;

/* ================================ YARDIMCI =============================== */

export function round2(n: number): number {
  return Math.round((Number(n) || 0) * 100) / 100;
}

/** IMEI / seri numarası maskesi: ilk 4 + yıldızlar + son 2 (etiket ve listede). */
export function maskeleSeri(v: string): string {
  const s = String(v || "").trim();
  if (!s) return "";
  if (s.length <= 6) return s[0] + "*".repeat(Math.max(1, s.length - 2)) + s.slice(-1);
  return `${s.slice(0, 4)}${"*".repeat(Math.min(8, s.length - 6))}${s.slice(-2)}`;
}

/** Servis/iş/sipariş numarası biçimi: ÖN-YYYY-NNNN. */
export function sayacNo(prefix: string, yil: number, sira: number): string {
  return `${prefix}-${yil}-${String(sira).padStart(4, "0")}`;
}
