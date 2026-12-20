import type { Ayarlar, AktifZiyaret, InitData, Kayit, KayitGirdi, Kategori, Musteri, MusteriGirdi, SohbetMesaji, Ziyaret, ZiyaretDurum, ZiyaretGirdi } from "./types";
import { KATEGORILER, KATEGORI_ESKI } from "./types";
import { addMonths, num, round2, toISODate } from "./format";

/**
 * Dosya/tek-kullanıcı modu için veri katmanı (Supabase yok).
 * Aynı TenantDb arayüzünü sağlar, veriler yerel dosyada (src/lib/data.ts) saklanır.
 */

type Row = Record<string, unknown>;

function mapKayit(row: Row): Kayit {
  const rawKat = String(row.kategori ?? "Other");
  const kategori = (KATEGORILER as readonly string[]).includes(rawKat)
    ? (rawKat as Kategori)
    : ((KATEGORI_ESKI[rawKat] ?? "Other") as Kategori);
  const odt = String(row.odeme_tipi ?? "Nakit");
  const oz = row.olusturma_zamani;
  return {
    id: String(row.id),
    tarih: String(row.tarih),
    aciklama: String(row.aciklama ?? ""),
    kategori,
    gelir: num(row.gelir as string | number | null | undefined),
    gider: num(row.gider as string | number | null | undefined),
    odemeTipi: odt === "Kart" ? "Kart" : odt === "Havale" ? "Havale" : "Nakit",
    kasaEtkisi: num(row.kasa_etkisi as string | number | null | undefined),
    olusturmaZamani: oz ? new Date(oz as string).toISOString() : new Date().toISOString(),
  };
}

function mapAyarlar(row: Row): Ayarlar {
  return {
    id: Number(row.id ?? 1),
    isletmeAdi: String(row.isletme_adi ?? "My Tailor Shop"),
    kiraTutari: num(row.kira_tutari as string | number | null | undefined),
    kiraPeriyodu: Number(row.kira_periyodu ?? 6),
    aylikKiraKarsiligi: num(row.aylik_kira_karsiligi as string | number | null | undefined),
    paraBirimi: String(row.para_birimi ?? "USD"),
    kiraSonrakiTarih: (row.kira_sonraki_tarih ?? null) as string | null,
    acilisBakiyesi: num(row.acilis_bakiyesi as string | number | null | undefined),
    aiMotor: row.ai_motor === "groq" || row.ai_motor === "ollama" ? (row.ai_motor as Ayarlar["aiMotor"]) : "otomatik",
    ollamaModel: String(row.ollama_model ?? "gemma3:4b"),
    whatsappAlici: String(row.whatsapp_alici ?? ""),
    whatsappIsletme: String(row.whatsapp_isletme ?? ""),
    waSablonAlindi: String(row.wa_sablon_alindi ?? ""),
    waSablonHazir: String(row.wa_sablon_hazir ?? ""),
    googleYorumLink: String(row.google_yorum_link ?? ""),
  };
}

function mapMesaj(row: Row): SohbetMesaji {
  const oz = row.olusturma_zamani;
  return {
    id: String(row.id),
    rol: row.rol === "user" ? "user" : "assistant",
    icerik: String(row.icerik ?? ""),
    olusturmaZamani: oz ? new Date(oz as string).toISOString() : new Date().toISOString(),
  };
}

const ZDURUM: ZiyaretDurum[] = ["hazirlaniyor", "hazir", "teslim"];

function mapZiyaret(row: Row): Ziyaret {
  const d = String(row.durum ?? "hazirlaniyor");
  const oz = row.olusturma_zamani;
  const tutar = num(row.tutar as string | number | null | undefined);
  // NULL = eski satır → ödenmiş say (sürpriz borç yok); sayıysa kalanı sınırla.
  const ham = row.odenen as string | number | null | undefined;
  const odenen = ham == null ? tutar : Math.min(tutar, Math.max(0, num(ham)));
  return {
    id: String(row.id),
    musteriId: String(row.musteri_id ?? ""),
    hizmet: String(row.hizmet ?? ""),
    tutar,
    tarih: String(row.tarih ?? ""),
    not: String(row.not ?? ""),
    durum: (ZDURUM as string[]).includes(d) ? (d as ZiyaretDurum) : "hazirlaniyor",
    odenen,
    olusturmaZamani: oz ? new Date(oz as string).toISOString() : new Date().toISOString(),
  };
}

function musteriOzet(row: Row, tum: Ziyaret[]): Musteri {
  const zs = tum
    .filter((z) => z.musteriId === String(row.id))
    .sort((a, b) => b.tarih.localeCompare(a.tarih));
  const oz = row.olusturma_zamani;
  return {
    id: String(row.id),
    ad: String(row.ad ?? ""),
    soyad: String(row.soyad ?? ""),
    telefon: String(row.telefon ?? ""),
    not: String(row.not ?? ""),
    ziyaretSayisi: zs.length,
    toplamHarcama: round2(zs.reduce((s, z) => s + z.tutar, 0)),
    borc: round2(zs.reduce((s, z) => s + Math.max(0, z.tutar - z.odenen), 0)),
    sonZiyaret: zs.length ? zs[0].tarih : null,
    sonHizmet: zs.length ? zs[0].hizmet : null,
    sonTutar: zs.length ? zs[0].tutar : null,
    silindi: row.silindi_at !== null && row.silindi_at !== undefined,
    olusturmaZamani: oz ? new Date(oz as string).toISOString() : new Date().toISOString(),
  };
}

export type TenantDb = {
  listKayitlar(): Promise<Kayit[]>;
  getAyarlar(): Promise<Ayarlar>;
  createKayit(input: KayitGirdi): Promise<Kayit>;
  updateKayit(id: string, patch: Partial<KayitGirdi>): Promise<Kayit | null>;
  deleteKayit(id: string): Promise<boolean>;
  listMusteriler(q?: string, silinmis?: boolean): Promise<Musteri[]>;
  getMusteri(id: string): Promise<(Musteri & { ziyaretler: Ziyaret[] }) | null>;
  createMusteri(input: MusteriGirdi): Promise<Musteri>;
  updateMusteri(id: string, patch: Partial<MusteriGirdi>): Promise<Musteri | null>;
  deleteMusteri(id: string): Promise<boolean>;
  restoreMusteri(id: string): Promise<boolean>;
  addZiyaret(input: ZiyaretGirdi): Promise<Ziyaret>;
  updateZiyaret(id: string, patch: Partial<Pick<ZiyaretGirdi, "hizmet" | "tutar" | "tarih" | "not">>): Promise<Ziyaret | null>;
  updateZiyaretDurum(id: string, durum: ZiyaretDurum): Promise<Ziyaret | null>;
  tahsilatEkle(id: string, tutar: number): Promise<Ziyaret | null>;
  deleteZiyaret(id: string): Promise<boolean>;
  listAktifZiyaretler(): Promise<AktifZiyaret[]>;
  updateAyarlar(patch: Partial<Ayarlar>): Promise<Ayarlar>;
  addMesaj(rol: "user" | "assistant", icerik: string): Promise<SohbetMesaji>;
  temizleSohbet(locale?: string): Promise<SohbetMesaji[]>;
  sifirlaTumu(): Promise<InitData>;
  restoreSnapshot(snap: InitData): Promise<InitData>;
  restoreLatestBackup(): Promise<InitData | null>;
  getInitData(): Promise<InitData>;
};

const SELAM: Record<string, string> = {
  tr: "Sohbet temizlendi. Ben Defterdar, dijital muhasebeciniz. Nasıl yardımcı olayım?",
  en: "Chat cleared. I'm TailorAI, your tailor shop assistant. How can I help?",
  de: "Chat gelöscht. Ich bin TailorAI, Ihr Assistent. Wie kann ich helfen?",
  fr: "Discussion effacée. Je suis TailorAI, votre assistant. Comment aider ?",
  es: "Chat borrado. Soy TailorAI, tu asistente. ¿En qué ayudo?",
  ar: "تم مسح المحادثة. أنا TailorAI، مساعدك. كيف أساعد؟",
  ru: "Чат очищен. Я TailorAI, ваш ассистент. Чем помочь?",
};

export async function fileDb(): Promise<TenantDb> {
  const d = await import("./data");
  return {
    listKayitlar: d.listKayitlar,
    getAyarlar: d.getAyarlar,
    createKayit: d.createKayit,
    updateKayit: d.updateKayit,
    deleteKayit: d.deleteKayit,
    updateAyarlar: d.updateAyarlar,
    addMesaj: d.addMesaj,
    temizleSohbet: (locale?: string) => d.temizleSohbet(locale),
    sifirlaTumu: d.sifirlaTumu,
    restoreSnapshot: d.restoreSnapshot,
    restoreLatestBackup: d.restoreLatestBackup,
    getInitData: d.getInitData,
    listMusteriler: d.listMusteriler,
    getMusteri: d.getMusteri,
    createMusteri: d.createMusteri,
    updateMusteri: d.updateMusteri,
    deleteMusteri: d.deleteMusteri,
    restoreMusteri: d.restoreMusteri,
    addZiyaret: d.addZiyaret,
    updateZiyaret: d.updateZiyaret,
    updateZiyaretDurum: d.updateZiyaretDurum,
    tahsilatEkle: d.tahsilatEkle,
    deleteZiyaret: d.deleteZiyaret,
    listAktifZiyaretler: d.listAktifZiyaretler,
  };
}
