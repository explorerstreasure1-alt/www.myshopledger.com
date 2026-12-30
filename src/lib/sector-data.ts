import type { SupabaseClient } from "@supabase/supabase-js";
import { promises as nodeFs } from "node:fs";
import path from "node:path";
import { getDataDir } from "./file-store";
import { num, toISODate } from "./format";
import { getAuthContext } from "./tenant";
import { createClient } from "./supabase/server";
import {
  garantiHesapla,
  round2,
  sayacNo,
  servisKalan,
  type AyakkabiDurum,
  type AyakkabiGirdi,
  type AyakkabiIsi,
  type KtParca,
  type KtParcaDurum,
  type KtSiparis,
  type KtSiparisDurum,
  type KtSiparisGirdi,
  type OlcuGirdi,
  type OlcuKaydi,
  type ServisDurum,
  type ServisGirdi,
  type ServisKaydi,
} from "./sector";

/**
 * Sektör modüllerinin veri katmanı — mevcut TenantDb deseninin aynısı:
 *  - sectorTenantDb: Supabase (RLS + business_id izolasyonu)
 *  - sectorFileDb:   yerel dosya modu (VERILER_DIZIN / %APPDATA%)
 * Çekirdek defter/müşteri/ayarlar katmanlarına DOKUNMAZ; yalnızca yeni
 * tabloları (servis, ölçü, ayakkabı, kt sipariş, sektor_ayarlar) yönetir.
 * Tüm sorgular business_id ile sınırlıdır (dosya modunda tek kiracı vardır).
 */

type Row = Record<string, unknown>;

/* ============================== ORTAK ============================== */

function gecerliTarih(t: unknown): string {
  const s = String(t || "");
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) {
    const y = Number(s.slice(0, 4));
    const mo = Number(s.slice(5, 7));
    const d = Number(s.slice(8, 10));
    const dt = new Date(y, mo - 1, d);
    if (dt.getFullYear() === y && dt.getMonth() === mo - 1 && dt.getDate() === d && y >= 2000 && y <= 2100) return s;
  }
  return toISODate();
}

function tarihOrNull(t: unknown): string | null {
  const s = String(t || "");
  return /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : null;
}

function metin(v: unknown, max: number): string {
  return String(v ?? "").trim().slice(0, max);
}

function sayi(v: unknown): number {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(0, n) : 0;
}

function strArr(v: unknown): string[] {
  if (Array.isArray(v)) return v.map((x) => String(x).trim()).filter(Boolean).slice(0, 12);
  return [];
}

/* ============================ TİPLER ============================ */

export type SectorDb = {
  // Sektör kimliği (SaaS: businesses.sektor — dosya: sektor.json)
  getSektor(): Promise<string | null>;
  setSektor(sektor: string): Promise<string>;
  // Teknik servis
  listServis(): Promise<ServisKaydi[]>;
  getServis(id: string): Promise<(ServisKaydi & { gecmis: { id: string; durum: ServisDurum; tarih: string }[] }) | null>;
  createServis(input: ServisGirdi): Promise<ServisKaydi>;
  updateServis(id: string, patch: Partial<ServisGirdi>): Promise<ServisKaydi | null>;
  updateServisDurum(id: string, durum: ServisDurum): Promise<ServisKaydi | null>;
  deleteServis(id: string): Promise<boolean>;
  /** Çift kayıt koruması: false→true yalnızca henüz işlenmemişse geçer (atomik). */
  setServisMuhasebe(id: string, alan: "kaporaIslendi" | "gelirIslendi"): Promise<boolean>;
  muhasebeGeriAl(id: string, alan: "kaporaIslendi" | "gelirIslendi"): Promise<void>;
  listServisOnerileri(): Promise<{ markalar: string[]; modeller: string[] }>;
  // Terzi ölçü defteri
  listOlcu(musteriId?: string): Promise<OlcuKaydi[]>;
  createOlcu(input: OlcuGirdi): Promise<OlcuKaydi>;
  // Ayakkabı tamircisi
  listAyakkabi(): Promise<AyakkabiIsi[]>;
  createAyakkabi(input: AyakkabiGirdi): Promise<AyakkabiIsi>;
  updateAyakkabi(id: string, patch: Partial<AyakkabiGirdi>): Promise<AyakkabiIsi | null>;
  deleteAyakkabi(id: string): Promise<boolean>;
  listAyakkabiOnerileri(): Promise<{ markalar: string[]; modeller: string[] }>;
  // Kuru temizleme toplu sipariş
  listKtSiparis(): Promise<KtSiparis[]>;
  getKtSiparis(id: string): Promise<KtSiparis | null>;
  createKtSiparis(input: KtSiparisGirdi): Promise<KtSiparis>;
  updateKtSiparis(id: string, patch: Partial<Omit<KtSiparisGirdi, "parcalar">> & { durum?: KtSiparisDurum }): Promise<KtSiparis | null>;
  updateKtParcaDurum(siparisId: string, parcaId: string, durum: KtParcaDurum): Promise<boolean>;
  deleteKtSiparis(id: string): Promise<boolean>;
  // Sektör ayarları (işletmeye özel WA şablonları)
  getWaSablonler(): Promise<Record<string, string>>;
  setWaSablonler(v: Record<string, string>): Promise<Record<string, string>>;
};

/** Migration çalıştırılmamışsa API'nin düzgün 503 döndürmesi için işaretilen hata. */
export class SectorMigrationGerekli extends Error {
  constructor(tablo: string) {
    super(`sektor-tablosu-eksik:${tablo}`);
    this.name = "SectorMigrationGerekli";
  }
}

function migrationHatasi(e: unknown, tablo: string): never {
  const msg = String((e as { message?: string; code?: string })?.message ?? e);
  if (msg.includes("does not exist") || msg.includes("PGRST205") || msg.includes("schema cache")) {
    throw new SectorMigrationGerekli(tablo);
  }
  throw e instanceof Error ? e : new Error(msg);
}

/* ========================= SUPABASE BACKEND ========================= */

function mapServis(row: Row): ServisKaydi {
  const iscilik = num(row.iscilik_ucreti as string | number | null);
  const parca = num(row.parca_maliyeti as string | number | null);
  const toplam = row.toplam_ucret !== undefined && row.toplam_ucret !== null
    ? num(row.toplam_ucret as string | number)
    : round2(iscilik + parca);
  const kapora = num(row.kapora as string | number | null);
  const gb = (row.garanti_baslangic ?? null) as string | null;
  const ga = Number(row.garanti_ay ?? 0);
  return {
    id: String(row.id),
    servisNo: String(row.servis_no ?? ""),
    musteriId: row.musteri_id ? String(row.musteri_id) : null,
    musteriAd: String(row.musteri_ad ?? ""),
    musteriSoyad: String(row.musteri_soyad ?? ""),
    musteriTelefon: String(row.musteri_telefon ?? ""),
    cihazTuru: String(row.cihaz_turu ?? ""),
    marka: String(row.marka ?? ""),
    model: String(row.model ?? ""),
    imei: String(row.imei ?? ""),
    seriNo: String(row.seri_no ?? ""),
    renk: String(row.renk ?? ""),
    arizaBildirim: String(row.ariza_bildirim ?? ""),
    arizaAciklama: String(row.ariza_aciklama ?? ""),
    incelemeSonucu: String(row.inceleme_sonucu ?? ""),
    yapilacakIslem: String(row.yapilacak_islem ?? ""),
    yedekParcalar: String(row.yedek_parcalar ?? ""),
    iscilikUcreti: iscilik,
    parcaMaliyeti: parca,
    toplamUcret: toplam,
    tahminiTeslim: tarihOrNull(row.tahmini_teslim),
    kapora,
    kalan: row.kalan !== undefined && row.kalan !== null ? num(row.kalan as string | number) : servisKalan(toplam, kapora),
    ekranDurumu: String(row.ekran_durumu ?? ""),
    kasaDurumu: String(row.kasa_durumu ?? ""),
    aciliyorMu: row.aciliyor_mu !== false,
    hasarAciklama: String(row.hasar_aciklama ?? ""),
    aksesuarlar: String(row.aksesuarlar ?? ""),
    durum: (String(row.durum ?? "teslim_alindi")) as ServisDurum,
    odemeTipi: row.odeme_tipi === "Kart" ? "Kart" : row.odeme_tipi === "Havale" ? "Havale" : "Nakit",
    garantiBaslangic: gb ? String(gb) : "",
    garantiAy: Number.isFinite(ga) ? ga : 0,
    garantiBitis: row.garanti_bitis ? String(row.garanti_bitis) : (gb && ga > 0 ? garantiHesapla(String(gb), ga) : ""),
    teslimTarihi: tarihOrNull(row.teslim_tarihi),
    kaporaIslendi: row.kapora_islendi === true,
    gelirIslendi: row.gelir_islendi === true,
    olusturmaZamani: row.olusturma_zamani ? new Date(String(row.olusturma_zamani)).toISOString() : new Date().toISOString(),
    guncellemeZamani: row.guncelleme_zamani ? new Date(String(row.guncelleme_zamani)).toISOString() : new Date().toISOString(),
  };
}

function servisSatiri(businessId: string, input: Partial<ServisGirdi>, servisNo: string, mevcut?: ServisKaydi): Row {
  const bugun = toISODate();
  const iscilik = round2(sayi(input.iscilikUcreti ?? mevcut?.iscilikUcreti));
  const parca = round2(sayi(input.parcaMaliyeti ?? mevcut?.parcaMaliyeti));
  const toplam = round2(iscilik + parca);
  const kapora = round2(Math.min(sayi(input.kapora ?? mevcut?.kapora), toplam));
  const garantiAy = Math.max(0, Math.min(120, Math.round(Number(input.garantiAy ?? mevcut?.garantiAy ?? 0))));
  const kabul = mevcut ? mevcut.garantiBaslangic || String(mevcut.olusturmaZamani).slice(0, 10) : bugun;
  return {
    servis_no: servisNo,
    musteri_id: input.musteriId !== undefined ? input.musteriId : (mevcut?.musteriId ?? null),
    musteri_ad: metin(input.musteriAd ?? mevcut?.musteriAd, 60),
    musteri_soyad: metin(input.musteriSoyad ?? mevcut?.musteriSoyad, 60),
    musteri_telefon: metin(input.musteriTelefon ?? mevcut?.musteriTelefon, 30),
    cihaz_turu: metin(input.cihazTuru ?? mevcut?.cihazTuru, 40),
    marka: metin(input.marka ?? mevcut?.marka, 60),
    model: metin(input.model ?? mevcut?.model, 80),
    imei: metin(input.imei ?? mevcut?.imei, 40),
    seri_no: metin(input.seriNo ?? mevcut?.seriNo, 60),
    renk: metin(input.renk ?? mevcut?.renk, 40),
    ariza_bildirim: metin(input.arizaBildirim ?? mevcut?.arizaBildirim, 500),
    ariza_aciklama: metin(input.arizaAciklama ?? mevcut?.arizaAciklama, 1000),
    inceleme_sonucu: metin(input.incelemeSonucu ?? mevcut?.incelemeSonucu, 1000),
    yapilacak_islem: metin(input.yapilacakIslem ?? mevcut?.yapilacakIslem, 500),
    yedek_parcalar: metin(input.yedekParcalar ?? mevcut?.yedekParcalar, 500),
    iscilik_ucreti: iscilik,
    parca_maliyeti: parca,
    toplam_ucret: toplam,
    tahmini_teslim: input.tahminiTeslim !== undefined ? tarihOrNull(input.tahminiTeslim) : (mevcut?.tahminiTeslim ?? null),
    kapora,
    kalan: servisKalan(toplam, kapora),
    ekran_durumu: metin(input.ekranDurumu ?? mevcut?.ekranDurumu, 200),
    kasa_durumu: metin(input.kasaDurumu ?? mevcut?.kasaDurumu, 200),
    aciliyor_mu: input.aciliyorMu ?? mevcut?.aciliyorMu ?? true,
    hasar_aciklama: metin(input.hasarAciklama ?? mevcut?.hasarAciklama, 500),
    aksesuarlar: metin(input.aksesuarlar ?? mevcut?.aksesuarlar, 300),
    odeme_tipi: input.odemeTipi ?? mevcut?.odemeTipi ?? "Nakit",
    garanti_baslangic: input.garantiAy !== undefined ? (garantiAy > 0 ? kabul : null) : (mevcut?.garantiBaslangic || null),
    garanti_ay: garantiAy,
    garanti_bitis: garantiAy > 0 ? garantiHesapla(kabul, garantiAy) : null,
    guncelleme_zamani: new Date(),
    business_id: businessId,
  };
}

function mapOlcu(row: Row): OlcuKaydi {
  const n = (v: unknown) => (v === null || v === undefined || v === "" ? null : num(v as string | number));
  return {
    id: String(row.id),
    musteriId: String(row.musteri_id ?? ""),
    tarih: String(row.tarih ?? toISODate()),
    boy: n(row.boy),
    bel: n(row.bel),
    gogus: n(row.gogus),
    omuz: n(row.omuz),
    kol: n(row.kol),
    paca: n(row.paca),
    digerOlculer: String(row.diger_olculer ?? ""),
    kiyafetTuru: String(row.kiyafet_turu ?? ""),
    yapilacakIslem: String(row.yapilacak_islem ?? ""),
    provaTarihi: tarihOrNull(row.prova_tarihi),
    teslimTarihi: tarihOrNull(row.teslim_tarihi),
    iscilikUcreti: num(row.iscilik_ucreti as string | number | null),
    malzemeMaliyeti: num(row.malzeme_maliyeti as string | number | null),
    olusturmaZamani: row.olusturma_zamani ? new Date(String(row.olusturma_zamani)).toISOString() : new Date().toISOString(),
  };
}

function mapAyakkabi(row: Row): AyakkabiIsi {
  return {
    id: String(row.id),
    isNo: String(row.is_no ?? ""),
    musteriId: row.musteri_id ? String(row.musteri_id) : null,
    musteriAd: String(row.musteri_ad ?? ""),
    musteriTelefon: String(row.musteri_telefon ?? ""),
    marka: String(row.marka ?? ""),
    model: String(row.model ?? ""),
    tur: String(row.tur ?? ""),
    islemler: strArr(row.islemler),
    malzeme: String(row.malzeme ?? ""),
    malzemeMaliyeti: num(row.malzeme_maliyeti as string | number | null),
    iscilikUcreti: num(row.iscilik_ucreti as string | number | null),
    teslimTarihi: tarihOrNull(row.teslim_tarihi),
    durum: (String(row.durum ?? "alindi")) as AyakkabiDurum,
    not: String(row["not"] ?? ""),
    olusturmaZamani: row.olusturma_zamani ? new Date(String(row.olusturma_zamani)).toISOString() : new Date().toISOString(),
    guncellemeZamani: row.guncelleme_zamani ? new Date(String(row.guncelleme_zamani)).toISOString() : new Date().toISOString(),
  };
}

function mapKtParca(row: Row): KtParca {
  return {
    id: String(row.id),
    siparisId: String(row.siparis_id ?? ""),
    kiyafetTuru: String(row.kiyafet_turu ?? ""),
    marka: String(row.marka ?? ""),
    model: String(row.model ?? ""),
    renk: String(row.renk ?? ""),
    kumas: String(row.kumas ?? ""),
    lekeBilgisi: String(row.leke_bilgisi ?? ""),
    hasarBilgisi: String(row.hasar_bilgisi ?? ""),
    temizlikIslemi: String(row.temizlik_islemi ?? ""),
    parcaFiyati: num(row.parca_fiyati as string | number | null),
    durum: (String(row.durum ?? "alindi")) as KtParcaDurum,
  };
}

export function sectorTenantDb(supa: SupabaseClient, businessId: string): SectorDb {
  async function getSektor(): Promise<string | null> {
    const { data, error } = await supa.from("businesses").select("sektor").eq("id", businessId).limit(1).maybeSingle();
    if (error || !data) return null;
    const s = (data as { sektor?: unknown }).sektor;
    return typeof s === "string" && s ? s : null;
  }

  async function setSektor(sektor: string): Promise<string> {
    const { error } = await supa.from("businesses").update({ sektor }).eq("id", businessId);
    if (error) throw error;
    return sektor;
  }

  async function sonrakiNo(prefix: "TS" | "KT" | "AT"): Promise<string> {
    const yil = new Date().getFullYear();
    try {
      const { data, error } = await supa.rpc("sonraki_sayac", { b: businessId, p: prefix });
      if (error) throw error;
      const no = String(data || "");
      if (no && no !== "yetkisiz") return no;
    } catch (e) {
      migrationHatasi(e, "servis_sayac");
    }
    // RPC yoksa (migration öncesi) yedek: sayacı doğrudan oku/yaz (nadır).
    return sayacNo(prefix, yil, Math.floor(Math.random() * 9000) + 1000);
  }

  async function listServis(): Promise<ServisKaydi[]> {
    const { data, error } = await supa
      .from("servis_kayitlari")
      .select("*")
      .eq("business_id", businessId)
      .order("olusturma_zamani", { ascending: false });
    if (error) migrationHatasi(error, "servis_kayitlari");
    return ((data ?? []) as Row[]).map(mapServis);
  }

  async function getServis(id: string) {
    const cur = await supa.from("servis_kayitlari").select("*").eq("id", id).eq("business_id", businessId).limit(1).maybeSingle();
    if (cur.error) migrationHatasi(cur.error, "servis_kayitlari");
    if (!cur.data) return null;
    const g = await supa
      .from("servis_durum_gecmisi")
      .select("*")
      .eq("servis_id", id)
      .eq("business_id", businessId)
      .order("tarih", { ascending: true });
    if (g.error) migrationHatasi(g.error, "servis_durum_gecmisi");
    const gecmis = ((g.data ?? []) as Row[]).map((r) => ({
      id: String(r.id),
      durum: String(r.durum ?? "") as ServisDurum,
      tarih: r.tarih ? new Date(String(r.tarih)).toISOString() : new Date().toISOString(),
    }));
    return { ...mapServis(cur.data as Row), gecmis };
  }

  async function createServis(input: ServisGirdi): Promise<ServisKaydi> {
    const no = await sonrakiNo("TS");
    const satir = servisSatiri(businessId, input, no);
    satir.durum = "teslim_alindi";
    satir.olusturma_zamani = new Date();
    satir.garanti_baslangic = satir.garanti_baslangic || toISODate();
    const ins = await supa.from("servis_kayitlari").insert(satir).select("*").single();
    if (ins.error) migrationHatasi(ins.error, "servis_kayitlari");
    const kayit = mapServis(ins.data as Row);
    await supa.from("servis_durum_gecmisi").insert({
      business_id: businessId,
      servis_id: kayit.id,
      durum: "teslim_alindi",
      tarih: new Date(),
    });
    return kayit;
  }

  async function updateServis(id: string, patch: Partial<ServisGirdi>): Promise<ServisKaydi | null> {
    const cur = await supa.from("servis_kayitlari").select("*").eq("id", id).eq("business_id", businessId).limit(1).maybeSingle();
    if (cur.error) migrationHatasi(cur.error, "servis_kayitlari");
    if (!cur.data) return null;
    const mevcut = mapServis(cur.data as Row);
    const next = servisSatiri(businessId, patch, mevcut.servisNo, mevcut);
    delete next.business_id;
    delete next.servis_no;
    delete next.olusturma_zamani;
    const { data, error } = await supa
      .from("servis_kayitlari")
      .update(next)
      .eq("id", id)
      .eq("business_id", businessId)
      .select("*");
    if (error) migrationHatasi(error, "servis_kayitlari");
    const rows = (data ?? []) as Row[];
    if (!rows.length) return null;
    return mapServis(rows[0]);
  }

  async function updateServisDurum(id: string, durum: ServisDurum): Promise<ServisKaydi | null> {
    const now = new Date();
    const patch: Row = { durum, guncelleme_zamani: now };
    if (durum === "teslim_edildi") patch.teslim_tarihi = toISODate();
    const { data, error } = await supa
      .from("servis_kayitlari")
      .update(patch)
      .eq("id", id)
      .eq("business_id", businessId)
      .select("*");
    if (error) migrationHatasi(error, "servis_kayitlari");
    const rows = (data ?? []) as Row[];
    if (!rows.length) return null;
    await supa.from("servis_durum_gecmisi").insert({ business_id: businessId, servis_id: id, durum, tarih: now });
    return mapServis(rows[0]);
  }

  async function deleteServis(id: string): Promise<boolean> {
    const { error, count } = await supa.from("servis_kayitlari").delete({ count: "exact" }).eq("id", id).eq("business_id", businessId);
    if (error) migrationHatasi(error, "servis_kayitlari");
    return (count ?? 0) > 0;
  }

  async function setServisMuhasebe(id: string, alan: "kaporaIslendi" | "gelirIslendi"): Promise<boolean> {
    const kolon = alan === "kaporaIslendi" ? "kapora_islendi" : "gelir_islendi";
    // Yalnızca henüz işlenmemişse false→true (atomik çift kayıt koruması).
    const { data, error } = await supa
      .from("servis_kayitlari")
      .update({ [kolon]: true, guncelleme_zamani: new Date() })
      .eq("id", id)
      .eq("business_id", businessId)
      .eq(kolon, false)
      .select("id");
    if (error) migrationHatasi(error, "servis_kayitlari");
    return ((data ?? []) as Row[]).length > 0;
  }

  async function muhasebeGeriAl(id: string, alan: "kaporaIslendi" | "gelirIslendi"): Promise<void> {
    const kolon = alan === "kaporaIslendi" ? "kapora_islendi" : "gelir_islendi";
    await supa.from("servis_kayitlari").update({ [kolon]: false }).eq("id", id).eq("business_id", businessId);
  }

  async function listServisOnerileri() {
    const kayitlar = await listServis().catch(() => [] as ServisKaydi[]);
    const markalar = new Set<string>();
    const modeller = new Set<string>();
    for (const k of kayitlar) {
      if (k.marka) markalar.add(k.marka);
      if (k.model) modeller.add(`${k.marka ? k.marka + " " : ""}${k.model}`.trim());
    }
    return { markalar: [...markalaArr(markalar)].slice(0, 200), modeller: [...modeller].slice(0, 300) };
  }

  async function listOlcu(musteriId?: string): Promise<OlcuKaydi[]> {
    let q = supa.from("olcu_kayitlari").select("*").eq("business_id", businessId);
    if (musteriId) q = q.eq("musteri_id", musteriId);
    const { data, error } = await q.order("tarih", { ascending: false }).limit(500);
    if (error) migrationHatasi(error, "olcu_kayitlari");
    return ((data ?? []) as Row[]).map(mapOlcu);
  }

  async function createOlcu(input: OlcuGirdi): Promise<OlcuKaydi> {
    const n = (v: number | null | undefined) => (v === null || v === undefined || !Number.isFinite(Number(v)) ? null : round2(Number(v)));
    const satir = {
      business_id: businessId,
      musteri_id: input.musteriId,
      tarih: gecerliTarih(input.tarih),
      boy: n(input.boy),
      bel: n(input.bel),
      gogus: n(input.gogus),
      omuz: n(input.omuz),
      kol: n(input.kol),
      paca: n(input.paca),
      diger_olculer: metin(input.digerOlculer, 300),
      kiyafet_turu: metin(input.kiyafetTuru, 60),
      yapilacak_islem: metin(input.yapilacakIslem, 300),
      prova_tarihi: tarihOrNull(input.provaTarihi),
      teslim_tarihi: tarihOrNull(input.teslimTarihi),
      iscilik_ucreti: round2(sayi(input.iscilikUcreti)),
      malzeme_maliyeti: round2(sayi(input.malzemeMaliyeti)),
      olusturma_zamani: new Date(),
    };
    const ins = await supa.from("olcu_kayitlari").insert(satir).select("*").single();
    if (ins.error) migrationHatasi(ins.error, "olcu_kayitlari");
    return mapOlcu(ins.data as Row);
  }

  async function listAyakkabi(): Promise<AyakkabiIsi[]> {
    const { data, error } = await supa
      .from("ayakkabi_isleri")
      .select("*")
      .eq("business_id", businessId)
      .order("olusturma_zamani", { ascending: false });
    if (error) migrationHatasi(error, "ayakkabi_isleri");
    return ((data ?? []) as Row[]).map(mapAyakkabi);
  }

  async function createAyakkabi(input: AyakkabiGirdi): Promise<AyakkabiIsi> {
    const no = await sonrakiNo("AT");
    const malzeme = round2(sayi(input.malzemeMaliyeti));
    const iscilik = round2(sayi(input.iscilikUcreti));
    const satir = {
      business_id: businessId,
      is_no: no,
      musteri_id: input.musteriId ?? null,
      musteri_ad: metin(input.musteriAd, 60),
      musteri_telefon: metin(input.musteriTelefon, 30),
      marka: metin(input.marka, 60),
      model: metin(input.model, 80),
      tur: metin(input.tur, 40),
      islemler: strArr(input.islemler),
      malzeme: metin(input.malzeme, 300),
      malzeme_maliyeti: malzeme,
      iscilik_ucreti: iscilik,
      teslim_tarihi: tarihOrNull(input.teslimTarihi),
      durum: (input.durum ?? "alindi") as string,
      "not": metin(input.not, 500),
      olusturma_zamani: new Date(),
      guncelleme_zamani: new Date(),
    };
    const ins = await supa.from("ayakkabi_isleri").insert(satir).select("*").single();
    if (ins.error) migrationHatasi(ins.error, "ayakkabi_isleri");
    return mapAyakkabi(ins.data as Row);
  }

  async function updateAyakkabi(id: string, patch: Partial<AyakkabiGirdi>): Promise<AyakkabiIsi | null> {
    const cur = await supa.from("ayakkabi_isleri").select("*").eq("id", id).eq("business_id", businessId).limit(1).maybeSingle();
    if (cur.error) migrationHatasi(cur.error, "ayakkabi_isleri");
    if (!cur.data) return null;
    const m = mapAyakkabi(cur.data as Row);
    const next: Row = {
      musteri_id: patch.musteriId !== undefined ? patch.musteriId : m.musteriId,
      musteri_ad: patch.musteriAd !== undefined ? metin(patch.musteriAd, 60) : m.musteriAd,
      musteri_telefon: patch.musteriTelefon !== undefined ? metin(patch.musteriTelefon, 30) : m.musteriTelefon,
      marka: patch.marka !== undefined ? metin(patch.marka, 60) : m.marka,
      model: patch.model !== undefined ? metin(patch.model, 80) : m.model,
      tur: patch.tur !== undefined ? metin(patch.tur, 40) : m.tur,
      islemler: patch.islemler !== undefined ? strArr(patch.islemler) : m.islemler,
      malzeme: patch.malzeme !== undefined ? metin(patch.malzeme, 300) : m.malzeme,
      malzeme_maliyeti: patch.malzemeMaliyeti !== undefined ? round2(sayi(patch.malzemeMaliyeti)) : m.malzemeMaliyeti,
      iscilik_ucreti: patch.iscilikUcreti !== undefined ? round2(sayi(patch.iscilikUcreti)) : m.iscilikUcreti,
      teslim_tarihi: patch.teslimTarihi !== undefined ? tarihOrNull(patch.teslimTarihi) : m.teslimTarihi,
      durum: patch.durum !== undefined ? (patch.durum as string) : m.durum,
      "not": patch.not !== undefined ? metin(patch.not, 500) : m.not,
      guncelleme_zamani: new Date(),
    };
    const { data, error } = await supa.from("ayakkabi_isleri").update(next).eq("id", id).eq("business_id", businessId).select("*");
    if (error) migrationHatasi(error, "ayakkabi_isleri");
    const rows = (data ?? []) as Row[];
    if (!rows.length) return null;
    return mapAyakkabi(rows[0]);
  }

  async function deleteAyakkabi(id: string): Promise<boolean> {
    const { error, count } = await supa.from("ayakkabi_isleri").delete({ count: "exact" }).eq("id", id).eq("business_id", businessId);
    if (error) migrationHatasi(error, "ayakkabi_isleri");
    return (count ?? 0) > 0;
  }

  async function listAyakkabiOnerileri() {
    const isler = await listAyakkabi().catch(() => [] as AyakkabiIsi[]);
    const markalar = new Set<string>();
    const modeller = new Set<string>();
    for (const i of isler) {
      if (i.marka) markalar.add(i.marka);
      if (i.model) modeller.add(i.model);
    }
    return { markalar: [...markalar].slice(0, 200), modeller: [...modeller].slice(0, 300) };
  }

  async function ktSiparisTam(siparisRow: Row, parcalar: KtParca[]): Promise<KtSiparis> {
    return {
      id: String(siparisRow.id),
      siparisNo: String(siparisRow.siparis_no ?? ""),
      musteriId: siparisRow.musteri_id ? String(siparisRow.musteri_id) : null,
      musteriAd: String(siparisRow.musteri_ad ?? ""),
      musteriTelefon: String(siparisRow.musteri_telefon ?? ""),
      durum: (String(siparisRow.durum ?? "alindi")) as KtSiparisDurum,
      teslimTarihi: tarihOrNull(siparisRow.teslim_tarihi),
      not: String(siparisRow["not"] ?? ""),
      olusturmaZamani: siparisRow.olusturma_zamani ? new Date(String(siparisRow.olusturma_zamani)).toISOString() : new Date().toISOString(),
      guncellemeZamani: siparisRow.guncelleme_zamani ? new Date(String(siparisRow.guncelleme_zamani)).toISOString() : new Date().toISOString(),
      parcalar,
      toplamTutar: round2(parcalar.reduce((s, p) => s + p.parcaFiyati, 0)),
    };
  }

  async function listKtSiparis(): Promise<KtSiparis[]> {
    const { data, error } = await supa
      .from("kt_siparisler")
      .select("*")
      .eq("business_id", businessId)
      .order("olusturma_zamani", { ascending: false });
    if (error) migrationHatasi(error, "kt_siparisler");
    const siparisler = ((data ?? []) as Row[]);
    if (!siparisler.length) return [];
    const p = await supa
      .from("kt_siparis_parcalari")
      .select("*")
      .eq("business_id", businessId)
      .order("id", { ascending: true });
    if (p.error) migrationHatasi(p.error, "kt_siparis_parcalari");
    const parcalar = ((p.data ?? []) as Row[]).map(mapKtParca);
    const out: KtSiparis[] = [];
    for (const s of siparisler) {
      out.push(await ktSiparisTam(s, parcalar.filter((x) => x.siparisId === String(s.id))));
    }
    return out;
  }

  async function getKtSiparis(id: string): Promise<KtSiparis | null> {
    const cur = await supa.from("kt_siparisler").select("*").eq("id", id).eq("business_id", businessId).limit(1).maybeSingle();
    if (cur.error) migrationHatasi(cur.error, "kt_siparisler");
    if (!cur.data) return null;
    const p = await supa.from("kt_siparis_parcalari").select("*").eq("siparis_id", id).eq("business_id", businessId).order("id", { ascending: true });
    if (p.error) migrationHatasi(p.error, "kt_siparis_parcalari");
    return ktSiparisTam(cur.data as Row, ((p.data ?? []) as Row[]).map(mapKtParca));
  }

  async function createKtSiparis(input: KtSiparisGirdi): Promise<KtSiparis> {
    const parcalarGirdi = (input.parcalar || []).slice(0, 60);
    if (!parcalarGirdi.length) throw new Error("en-az-bir-kiyafet");
    const no = await sonrakiNo("KT");
    const ins = await supa
      .from("kt_siparisler")
      .insert({
        business_id: businessId,
        siparis_no: no,
        musteri_id: input.musteriId ?? null,
        musteri_ad: metin(input.musteriAd, 60),
        musteri_telefon: metin(input.musteriTelefon, 30),
        durum: "alindi",
        teslim_tarihi: tarihOrNull(input.teslimTarihi),
        "not": metin(input.not, 500),
        olusturma_zamani: new Date(),
        guncelleme_zamani: new Date(),
      })
      .select("*")
      .single();
    if (ins.error) migrationHatasi(ins.error, "kt_siparisler");
    const siparis = ins.data as Row;
    const parcaSatirlari = parcalarGirdi.map((p) => ({
      business_id: businessId,
      siparis_id: String(siparis.id),
      kiyafet_turu: metin(p.kiyafetTuru, 60),
      marka: metin(p.marka, 60),
      model: metin(p.model, 80),
      renk: metin(p.renk, 40),
      kumas: metin(p.kumas, 60),
      leke_bilgisi: metin(p.lekeBilgisi, 300),
      hasar_bilgisi: metin(p.hasarBilgisi, 300),
      temizlik_islemi: metin(p.temizlikIslemi, 120),
      parca_fiyati: round2(sayi(p.parcaFiyati)),
      durum: (p.durum ?? "alindi") as string,
    }));
    const pIns = await supa.from("kt_siparis_parcalari").insert(parcaSatirlari).select("*");
    if (pIns.error) {
      // Parçalar yazılamadıysa yarım sipariş kalmasın.
      await supa.from("kt_siparisler").delete().eq("id", siparis.id).eq("business_id", businessId);
      migrationHatasi(pIns.error, "kt_siparis_parcalari");
    }
    return ktSiparisTam(siparis, ((pIns.data ?? []) as Row[]).map(mapKtParca));
  }

  async function updateKtSiparis(id: string, patch: Partial<Omit<KtSiparisGirdi, "parcalar">> & { durum?: KtSiparisDurum }): Promise<KtSiparis | null> {
    const cur = await supa.from("kt_siparisler").select("*").eq("id", id).eq("business_id", businessId).limit(1).maybeSingle();
    if (cur.error) migrationHatasi(cur.error, "kt_siparisler");
    if (!cur.data) return null;
    const m = mapKtSiparisRow(cur.data as Row, []);
    const next: Row = {
      musteri_id: patch.musteriId !== undefined ? patch.musteriId : m.musteriId,
      musteri_ad: patch.musteriAd !== undefined ? metin(patch.musteriAd, 60) : m.musteriAd,
      musteri_telefon: patch.musteriTelefon !== undefined ? metin(patch.musteriTelefon, 30) : m.musteriTelefon,
      durum: patch.durum !== undefined ? (patch.durum as string) : undefined,
      teslim_tarihi: patch.teslimTarihi !== undefined ? tarihOrNull(patch.teslimTarihi) : m.teslimTarihi,
      "not": patch.not !== undefined ? metin(patch.not, 500) : m.not,
      guncelleme_zamani: new Date(),
    };
    for (const k of Object.keys(next)) if (next[k] === undefined) delete next[k];
    const { data, error } = await supa.from("kt_siparisler").update(next).eq("id", id).eq("business_id", businessId).select("*");
    if (error) migrationHatasi(error, "kt_siparisler");
    const rows = (data ?? []) as Row[];
    if (!rows.length) return null;
    return getKtSiparis(id);
  }

  function mapKtSiparisRow(row: Row, parcalar: KtParca[]): KtSiparis {
    // ktSiparisTam ile aynı; tip uyumu için ayrı satır.
    return {
      id: String(row.id),
      siparisNo: String(row.siparis_no ?? ""),
      musteriId: row.musteri_id ? String(row.musteri_id) : null,
      musteriAd: String(row.musteri_ad ?? ""),
      musteriTelefon: String(row.musteri_telefon ?? ""),
      durum: (String(row.durum ?? "alindi")) as KtSiparisDurum,
      teslimTarihi: tarihOrNull(row.teslim_tarihi),
      not: String(row["not"] ?? ""),
      olusturmaZamani: row.olusturma_zamani ? new Date(String(row.olusturma_zamani)).toISOString() : new Date().toISOString(),
      guncellemeZamani: row.guncelleme_zamani ? new Date(String(row.guncelleme_zamani)).toISOString() : new Date().toISOString(),
      parcalar,
      toplamTutar: round2(parcalar.reduce((s, p) => s + p.parcaFiyati, 0)),
    };
  }

  async function updateKtParcaDurum(siparisId: string, parcaId: string, durum: KtParcaDurum): Promise<boolean> {
    const { data, error } = await supa
      .from("kt_siparis_parcalari")
      .update({ durum: durum as string })
      .eq("id", parcaId)
      .eq("siparis_id", siparisId)
      .eq("business_id", businessId)
      .select("id");
    if (error) migrationHatasi(error, "kt_siparis_parcalari");
    const updated = ((data ?? []) as Row[]).length > 0;
    if (updated) {
      // Sipariş geneli: tüm parçalar teslim/iptal ise sipariş de kapanır.
      const kalan = await supa
        .from("kt_siparis_parcalari")
        .select("id")
        .eq("siparis_id", siparisId)
        .eq("business_id", businessId)
        .not("durum", "in", '("teslim","iptal")');
      if (!kalan.error && ((kalan.data ?? []) as Row[]).length === 0) {
        await supa.from("kt_siparisler").update({ durum: "teslim", guncelleme_zamani: new Date() }).eq("id", siparisId).eq("business_id", businessId);
      }
    }
    return updated;
  }

  async function deleteKtSiparis(id: string): Promise<boolean> {
    const { error, count } = await supa.from("kt_siparisler").delete({ count: "exact" }).eq("id", id).eq("business_id", businessId);
    if (error) migrationHatasi(error, "kt_siparisler");
    return (count ?? 0) > 0;
  }

  async function getWaSablonler(): Promise<Record<string, string>> {
    const { data, error } = await supa.from("sektor_ayarlar").select("wa_sablonler").eq("business_id", businessId).limit(1).maybeSingle();
    if (error) migrationHatasi(error, "sektor_ayarlar");
    const v = (data as { wa_sablonler?: unknown } | null)?.wa_sablonler;
    if (!v || typeof v !== "object" || Array.isArray(v)) return {};
    const out: Record<string, string> = {};
    for (const [k, val] of Object.entries(v as Record<string, unknown>)) {
      if (typeof val === "string") out[k] = val.slice(0, 500);
    }
    return out;
  }

  async function setWaSablonler(v: Record<string, string>): Promise<Record<string, string>> {
    const temiz: Record<string, string> = {};
    for (const [k, val] of Object.entries(v)) {
      const s = String(val ?? "").slice(0, 500);
      if (s.trim()) temiz[k] = s;
    }
    const { error } = await supa
      .from("sektor_ayarlar")
      .upsert({ business_id: businessId, wa_sablonler: temiz }, { onConflict: "business_id" });
    if (error) migrationHatasi(error, "sektor_ayarlar");
    return temiz;
  }

  return {
    getSektor, setSektor,
    listServis, getServis, createServis, updateServis, updateServisDurum, deleteServis,
    setServisMuhasebe, muhasebeGeriAl, listServisOnerileri,
    listOlcu, createOlcu,
    listAyakkabi, createAyakkabi, updateAyakkabi, deleteAyakkabi, listAyakkabiOnerileri,
    listKtSiparis, getKtSiparis, createKtSiparis, updateKtSiparis, updateKtParcaDurum, deleteKtSiparis,
    getWaSablonler, setWaSablonler,
  };
}

function markalaArr(s: Set<string>): string[] {
  return [...s].sort((a, b) => a.localeCompare(b, "tr"));
}

/* ============================ DOSYA BACKEND ============================ */

type ServisDosya = { kayitlar: ServisKaydi[]; gecmis: { id: string; servisId: string; durum: ServisDurum; tarih: string }[]; sayac: Record<string, number> };
type OlcuDosya = { kayitlar: OlcuKaydi[] };
type AyakkabiDosya = { kayitlar: AyakkabiIsi[]; sayac: Record<string, number> };
type KtDosya = { siparisler: KtSiparis[]; parcalar: KtParca[]; sayac: Record<string, number> };
type SektorAyarDosya = { waSablonler: Record<string, string> };

async function dosyaOku<T>(ad: string, bos: T): Promise<T> {
  try {
    const raw = await nodeFs.readFile(path.join(getDataDir(), ad), "utf-8");
    return { ...bos, ...(JSON.parse(raw) as Partial<T>) };
  } catch {
    return bos;
  }
}

async function dosyaYaz(ad: string, v: unknown): Promise<void> {
  await nodeFs.mkdir(getDataDir(), { recursive: true });
  const tmp = path.join(getDataDir(), `${ad}.${process.pid}.${Date.now()}.tmp`);
  await nodeFs.writeFile(tmp, JSON.stringify(v), "utf-8");
  try {
    await nodeFs.rename(tmp, path.join(getDataDir(), ad));
  } catch {
    await nodeFs.writeFile(path.join(getDataDir(), ad), JSON.stringify(v), "utf-8");
    await nodeFs.unlink(tmp).catch(() => undefined);
  }
}

/** Dosya modunda eşzamanlı yazıları sıraya al (sayaç çakışmasın). */
let kuyruk: Promise<unknown> = Promise.resolve();
function kilitle<T>(fn: () => Promise<T>): Promise<T> {
  const son = kuyruk.then(fn, fn);
  kuyruk = son.catch(() => undefined);
  return son;
}

/** Dosya modunda sayaç: oku+1+yaz (kuyruk içinde çağrılır). */
function sirala(prefix: string, sayac: Record<string, number>): string {
  const v = Number(sayac?.[prefix]);
  const n = (Number.isFinite(v) ? v : 0) + 1;
  sayac[prefix] = n;
  return sayacNo(prefix, new Date().getFullYear(), n);
}

export async function sectorFileDb(): Promise<SectorDb> {
  type SektorDosya = { sektor: string | null };

  async function getSektor(): Promise<string | null> {
    const d = await dosyaOku<SektorDosya>("sektor.json", { sektor: null });
    return d.sektor;
  }

  async function setSektor(sektor: string): Promise<string> {
    await dosyaYaz("sektor.json", { sektor });
    return sektor;
  }

  const SERVIS_BOS: ServisDosya = { kayitlar: [], gecmis: [], sayac: {} };
  const OLCU_BOS: OlcuDosya = { kayitlar: [] };
  const AYAKKABI_BOS: AyakkabiDosya = { kayitlar: [], sayac: {} };
  const KT_BOS: KtDosya = { siparisler: [], parcalar: [], sayac: {} };
  const SEKTOR_BOS: SektorAyarDosya = { waSablonler: {} };

  async function listServis(): Promise<ServisKaydi[]> {
    const d = await dosyaOku("servis.json", SERVIS_BOS);
    return [...d.kayitlar].sort((a, b) => b.olusturmaZamani.localeCompare(a.olusturmaZamani));
  }

  async function getServis(id: string) {
    const d = await dosyaOku("servis.json", SERVIS_BOS);
    const k = d.kayitlar.find((x) => x.id === id);
    if (!k) return null;
    const gecmis = d.gecmis.filter((g) => g.servisId === id).sort((a, b) => a.tarih.localeCompare(b.tarih));
    return { ...k, gecmis };
  }

  async function createServis(input: ServisGirdi): Promise<ServisKaydi> {
    return kilitle(async () => {
      const d = await dosyaOku("servis.json", SERVIS_BOS);
      const no = sirala("TS", d.sayac);
      const bugun = toISODate();
      const now = new Date().toISOString();
      const iscilik = round2(sayi(input.iscilikUcreti));
      const parca = round2(sayi(input.parcaMaliyeti));
      const toplam = round2(iscilik + parca);
      const kapora = round2(Math.min(sayi(input.kapora), toplam));
      const garantiAy = Math.max(0, Math.min(120, Math.round(Number(input.garantiAy ?? 0))));
      const kayit: ServisKaydi = {
        id: crypto.randomUUID(),
        servisNo: no,
        musteriId: input.musteriId ?? null,
        musteriAd: metin(input.musteriAd, 60),
        musteriSoyad: metin(input.musteriSoyad, 60),
        musteriTelefon: metin(input.musteriTelefon, 30),
        cihazTuru: metin(input.cihazTuru, 40),
        marka: metin(input.marka, 60),
        model: metin(input.model, 80),
        imei: metin(input.imei, 40),
        seriNo: metin(input.seriNo, 60),
        renk: metin(input.renk, 40),
        arizaBildirim: metin(input.arizaBildirim, 500),
        arizaAciklama: metin(input.arizaAciklama, 1000),
        incelemeSonucu: metin(input.incelemeSonucu, 1000),
        yapilacakIslem: metin(input.yapilacakIslem, 500),
        yedekParcalar: metin(input.yedekParcalar, 500),
        iscilikUcreti: iscilik,
        parcaMaliyeti: parca,
        toplamUcret: toplam,
        tahminiTeslim: tarihOrNull(input.tahminiTeslim),
        kapora,
        kalan: servisKalan(toplam, kapora),
        ekranDurumu: metin(input.ekranDurumu, 200),
        kasaDurumu: metin(input.kasaDurumu, 200),
        aciliyorMu: input.aciliyorMu ?? true,
        hasarAciklama: metin(input.hasarAciklama, 500),
        aksesuarlar: metin(input.aksesuarlar, 300),
        durum: "teslim_alindi",
        odemeTipi: input.odemeTipi ?? "Nakit",
        garantiBaslangic: garantiAy > 0 ? bugun : "",
        garantiAy,
        garantiBitis: garantiAy > 0 ? garantiHesapla(bugun, garantiAy) : "",
        teslimTarihi: null,
        kaporaIslendi: false,
        gelirIslendi: false,
        olusturmaZamani: now,
        guncellemeZamani: now,
      };
      d.kayitlar.push(kayit);
      d.gecmis.push({ id: crypto.randomUUID(), servisId: kayit.id, durum: "teslim_alindi", tarih: now });
      await dosyaYaz("servis.json", d);
      return kayit;
    }) as Promise<ServisKaydi>;
  }

  async function updateServis(id: string, patch: Partial<ServisGirdi>): Promise<ServisKaydi | null> {
    const d = await dosyaOku("servis.json", SERVIS_BOS);
    const m = d.kayitlar.find((x) => x.id === id);
    if (!m) return null;
    const iscilik = patch.iscilikUcreti !== undefined ? round2(sayi(patch.iscilikUcreti)) : m.iscilikUcreti;
    const parca = patch.parcaMaliyeti !== undefined ? round2(sayi(patch.parcaMaliyeti)) : m.parcaMaliyeti;
    const toplam = round2(iscilik + parca);
    const kapora = patch.kapora !== undefined ? round2(Math.min(sayi(patch.kapora), toplam)) : m.kapora;
    const garantiAy = patch.garantiAy !== undefined ? Math.max(0, Math.min(120, Math.round(Number(patch.garantiAy ?? 0)))) : m.garantiAy;
    const yeni: ServisKaydi = {
      ...m,
      musteriId: patch.musteriId !== undefined ? patch.musteriId : m.musteriId,
      musteriAd: patch.musteriAd !== undefined ? metin(patch.musteriAd, 60) : m.musteriAd,
      musteriSoyad: patch.musteriSoyad !== undefined ? metin(patch.musteriSoyad, 60) : m.musteriSoyad,
      musteriTelefon: patch.musteriTelefon !== undefined ? metin(patch.musteriTelefon, 30) : m.musteriTelefon,
      cihazTuru: patch.cihazTuru !== undefined ? metin(patch.cihazTuru, 40) : m.cihazTuru,
      marka: patch.marka !== undefined ? metin(patch.marka, 60) : m.marka,
      model: patch.model !== undefined ? metin(patch.model, 80) : m.model,
      imei: patch.imei !== undefined ? metin(patch.imei, 40) : m.imei,
      seriNo: patch.seriNo !== undefined ? metin(patch.seriNo, 60) : m.seriNo,
      renk: patch.renk !== undefined ? metin(patch.renk, 40) : m.renk,
      arizaBildirim: patch.arizaBildirim !== undefined ? metin(patch.arizaBildirim, 500) : m.arizaBildirim,
      arizaAciklama: patch.arizaAciklama !== undefined ? metin(patch.arizaAciklama, 1000) : m.arizaAciklama,
      incelemeSonucu: patch.incelemeSonucu !== undefined ? metin(patch.incelemeSonucu, 1000) : m.incelemeSonucu,
      yapilacakIslem: patch.yapilacakIslem !== undefined ? metin(patch.yapilacakIslem, 500) : m.yapilacakIslem,
      yedekParcalar: patch.yedekParcalar !== undefined ? metin(patch.yedekParcalar, 500) : m.yedekParcalar,
      iscilikUcreti: iscilik,
      parcaMaliyeti: parca,
      toplamUcret: toplam,
      tahminiTeslim: patch.tahminiTeslim !== undefined ? tarihOrNull(patch.tahminiTeslim) : m.tahminiTeslim,
      kapora,
      kalan: servisKalan(toplam, kapora),
      ekranDurumu: patch.ekranDurumu !== undefined ? metin(patch.ekranDurumu, 200) : m.ekranDurumu,
      kasaDurumu: patch.kasaDurumu !== undefined ? metin(patch.kasaDurumu, 200) : m.kasaDurumu,
      aciliyorMu: patch.aciliyorMu ?? m.aciliyorMu,
      hasarAciklama: patch.hasarAciklama !== undefined ? metin(patch.hasarAciklama, 500) : m.hasarAciklama,
      aksesuarlar: patch.aksesuarlar !== undefined ? metin(patch.aksesuarlar, 300) : m.aksesuarlar,
      odemeTipi: patch.odemeTipi ?? m.odemeTipi,
      garantiAy,
      garantiBitis: garantiAy > 0 ? garantiHesapla(m.garantiBaslangic || toISODate(), garantiAy) : "",
      guncellemeZamani: new Date().toISOString(),
    };
    d.kayitlar = d.kayitlar.map((x) => (x.id === id ? yeni : x));
    await dosyaYaz("servis.json", d);
    return yeni;
  }

  async function updateServisDurum(id: string, durum: ServisDurum): Promise<ServisKaydi | null> {
    const d = await dosyaOku("servis.json", SERVIS_BOS);
    const m = d.kayitlar.find((x) => x.id === id);
    if (!m) return null;
    const now = new Date().toISOString();
    m.durum = durum;
    m.guncellemeZamani = now;
    if (durum === "teslim_edildi") m.teslimTarihi = toISODate();
    d.gecmis.push({ id: crypto.randomUUID(), servisId: id, durum, tarih: now });
    await dosyaYaz("servis.json", d);
    return m;
  }

  async function deleteServis(id: string): Promise<boolean> {
    const d = await dosyaOku("servis.json", SERVIS_BOS);
    const once = d.kayitlar.length;
    d.kayitlar = d.kayitlar.filter((x) => x.id !== id);
    d.gecmis = d.gecmis.filter((g) => g.servisId !== id);
    if (d.kayitlar.length === once) return false;
    await dosyaYaz("servis.json", d);
    return true;
  }

  async function setServisMuhasebe(id: string, alan: "kaporaIslendi" | "gelirIslendi"): Promise<boolean> {
    const d = await dosyaOku("servis.json", SERVIS_BOS);
    const m = d.kayitlar.find((x) => x.id === id);
    if (!m || m[alan]) return false;
    m[alan] = true;
    m.guncellemeZamani = new Date().toISOString();
    await dosyaYaz("servis.json", d);
    return true;
  }

  async function muhasebeGeriAl(id: string, alan: "kaporaIslendi" | "gelirIslendi"): Promise<void> {
    const d = await dosyaOku("servis.json", SERVIS_BOS);
    const m = d.kayitlar.find((x) => x.id === id);
    if (!m) return;
    m[alan] = false;
    await dosyaYaz("servis.json", d);
  }

  async function listServisOnerileri() {
    const d = await dosyaOku("servis.json", SERVIS_BOS);
    const markalar = new Set<string>();
    const modeller = new Set<string>();
    for (const k of d.kayitlar) {
      if (k.marka) markalar.add(k.marka);
      if (k.model) modeller.add(k.model);
    }
    return { markalar: markalaArr(markalar).slice(0, 200), modeller: markalaArr(modeller).slice(0, 300) };
  }

  async function listOlcu(musteriId?: string): Promise<OlcuKaydi[]> {
    const d = await dosyaOku("olculer.json", OLCU_BOS);
    const liste = musteriId ? d.kayitlar.filter((x) => x.musteriId === musteriId) : d.kayitlar;
    return [...liste].sort((a, b) => b.tarih.localeCompare(a.tarih));
  }

  async function createOlcu(input: OlcuGirdi): Promise<OlcuKaydi> {
    const d = await dosyaOku("olculer.json", OLCU_BOS);
    const n = (v: number | null | undefined) => (v === null || v === undefined || !Number.isFinite(Number(v)) ? null : round2(Number(v)));
    const kayit: OlcuKaydi = {
      id: crypto.randomUUID(),
      musteriId: input.musteriId,
      tarih: gecerliTarih(input.tarih),
      boy: n(input.boy),
      bel: n(input.bel),
      gogus: n(input.gogus),
      omuz: n(input.omuz),
      kol: n(input.kol),
      paca: n(input.paca),
      digerOlculer: metin(input.digerOlculer, 300),
      kiyafetTuru: metin(input.kiyafetTuru, 60),
      yapilacakIslem: metin(input.yapilacakIslem, 300),
      provaTarihi: tarihOrNull(input.provaTarihi),
      teslimTarihi: tarihOrNull(input.teslimTarihi),
      iscilikUcreti: round2(sayi(input.iscilikUcreti)),
      malzemeMaliyeti: round2(sayi(input.malzemeMaliyeti)),
      olusturmaZamani: new Date().toISOString(),
    };
    d.kayitlar.push(kayit);
    await dosyaYaz("olculer.json", d);
    return kayit;
  }

  async function listAyakkabi(): Promise<AyakkabiIsi[]> {
    const d = await dosyaOku("ayakkabi.json", AYAKKABI_BOS);
    return [...d.kayitlar].sort((a, b) => b.olusturmaZamani.localeCompare(a.olusturmaZamani));
  }

  async function createAyakkabi(input: AyakkabiGirdi): Promise<AyakkabiIsi> {
    return kilitle(async () => {
      const d = await dosyaOku("ayakkabi.json", AYAKKABI_BOS);
      const no = sirala("AT", d.sayac);
      const now = new Date().toISOString();
      const kayit: AyakkabiIsi = {
        id: crypto.randomUUID(),
        isNo: no,
        musteriId: input.musteriId ?? null,
        musteriAd: metin(input.musteriAd, 60),
        musteriTelefon: metin(input.musteriTelefon, 30),
        marka: metin(input.marka, 60),
        model: metin(input.model, 80),
        tur: metin(input.tur, 40),
        islemler: strArr(input.islemler),
        malzeme: metin(input.malzeme, 300),
        malzemeMaliyeti: round2(sayi(input.malzemeMaliyeti)),
        iscilikUcreti: round2(sayi(input.iscilikUcreti)),
        teslimTarihi: tarihOrNull(input.teslimTarihi),
        durum: (input.durum ?? "alindi") as AyakkabiDurum,
        not: metin(input.not, 500),
        olusturmaZamani: now,
        guncellemeZamani: now,
      };
      d.kayitlar.push(kayit);
      await dosyaYaz("ayakkabi.json", d);
      return kayit;
    }) as Promise<AyakkabiIsi>;
  }

  async function updateAyakkabi(id: string, patch: Partial<AyakkabiGirdi>): Promise<AyakkabiIsi | null> {
    const d = await dosyaOku("ayakkabi.json", AYAKKABI_BOS);
    const m = d.kayitlar.find((x) => x.id === id);
    if (!m) return null;
    const yeni: AyakkabiIsi = {
      ...m,
      musteriId: patch.musteriId !== undefined ? patch.musteriId : m.musteriId,
      musteriAd: patch.musteriAd !== undefined ? metin(patch.musteriAd, 60) : m.musteriAd,
      musteriTelefon: patch.musteriTelefon !== undefined ? metin(patch.musteriTelefon, 30) : m.musteriTelefon,
      marka: patch.marka !== undefined ? metin(patch.marka, 60) : m.marka,
      model: patch.model !== undefined ? metin(patch.model, 80) : m.model,
      tur: patch.tur !== undefined ? metin(patch.tur, 40) : m.tur,
      islemler: patch.islemler !== undefined ? strArr(patch.islemler) : m.islemler,
      malzeme: patch.malzeme !== undefined ? metin(patch.malzeme, 300) : m.malzeme,
      malzemeMaliyeti: patch.malzemeMaliyeti !== undefined ? round2(sayi(patch.malzemeMaliyeti)) : m.malzemeMaliyeti,
      iscilikUcreti: patch.iscilikUcreti !== undefined ? round2(sayi(patch.iscilikUcreti)) : m.iscilikUcreti,
      teslimTarihi: patch.teslimTarihi !== undefined ? tarihOrNull(patch.teslimTarihi) : m.teslimTarihi,
      durum: patch.durum !== undefined ? (patch.durum as AyakkabiDurum) : m.durum,
      not: patch.not !== undefined ? metin(patch.not, 500) : m.not,
      guncellemeZamani: new Date().toISOString(),
    };
    d.kayitlar = d.kayitlar.map((x) => (x.id === id ? yeni : x));
    await dosyaYaz("ayakkabi.json", d);
    return yeni;
  }

  async function deleteAyakkabi(id: string): Promise<boolean> {
    const d = await dosyaOku("ayakkabi.json", AYAKKABI_BOS);
    const once = d.kayitlar.length;
    d.kayitlar = d.kayitlar.filter((x) => x.id !== id);
    if (d.kayitlar.length === once) return false;
    await dosyaYaz("ayakkabi.json", d);
    return true;
  }

  async function listAyakkabiOnerileri() {
    const d = await dosyaOku("ayakkabi.json", AYAKKABI_BOS);
    const markalar = new Set<string>();
    const modeller = new Set<string>();
    for (const i of d.kayitlar) {
      if (i.marka) markalar.add(i.marka);
      if (i.model) modeller.add(i.model);
    }
    return { markalar: markalaArr(markalar).slice(0, 200), modeller: markalaArr(modeller).slice(0, 300) };
  }

  async function listKtSiparis(): Promise<KtSiparis[]> {
    const d = await dosyaOku("kt-siparisler.json", KT_BOS);
    return [...d.siparisler]
      .map((s) => {
        const parcalar = d.parcalar.filter((p) => p.siparisId === s.id);
        return { ...s, parcalar, toplamTutar: round2(parcalar.reduce((t, p) => t + p.parcaFiyati, 0)) };
      })
      .sort((a, b) => b.olusturmaZamani.localeCompare(a.olusturmaZamani));
  }

  async function getKtSiparis(id: string): Promise<KtSiparis | null> {
    const d = await dosyaOku("kt-siparisler.json", KT_BOS);
    const s = d.siparisler.find((x) => x.id === id);
    if (!s) return null;
    const parcalar = d.parcalar.filter((p) => p.siparisId === id);
    return { ...s, parcalar, toplamTutar: round2(parcalar.reduce((t, p) => t + p.parcaFiyati, 0)) };
  }

  async function createKtSiparis(input: KtSiparisGirdi): Promise<KtSiparis> {
    return kilitle(async () => {
      const d = await dosyaOku("kt-siparisler.json", KT_BOS);
      const parcalarGirdi = (input.parcalar || []).slice(0, 60);
      if (!parcalarGirdi.length) throw new Error("en-az-bir-kiyafet");
      const no = sirala("KT", d.sayac);
      const now = new Date().toISOString();
      const siparis: KtSiparis = {
        id: crypto.randomUUID(),
        siparisNo: no,
        musteriId: input.musteriId ?? null,
        musteriAd: metin(input.musteriAd, 60),
        musteriTelefon: metin(input.musteriTelefon, 30),
        durum: "alindi",
        teslimTarihi: tarihOrNull(input.teslimTarihi),
        not: metin(input.not, 500),
        olusturmaZamani: now,
        guncellemeZamani: now,
        parcalar: [],
        toplamTutar: 0,
      };
      const parcalar: KtParca[] = parcalarGirdi.map((p) => ({
        id: crypto.randomUUID(),
        siparisId: siparis.id,
        kiyafetTuru: metin(p.kiyafetTuru, 60),
        marka: metin(p.marka, 60),
        model: metin(p.model, 80),
        renk: metin(p.renk, 40),
        kumas: metin(p.kumas, 60),
        lekeBilgisi: metin(p.lekeBilgisi, 300),
        hasarBilgisi: metin(p.hasarBilgisi, 300),
        temizlikIslemi: metin(p.temizlikIslemi, 120),
        parcaFiyati: round2(sayi(p.parcaFiyati)),
        durum: (p.durum ?? "alindi") as KtParcaDurum,
      }));
      d.siparisler.push({ ...siparis, parcalar });
      d.parcalar.push(...parcalar);
      await dosyaYaz("kt-siparisler.json", d);
      return { ...siparis, parcalar, toplamTutar: round2(parcalar.reduce((t, p) => t + p.parcaFiyati, 0)) };
    }) as Promise<KtSiparis>;
  }

  async function updateKtSiparis(id: string, patch: Partial<Omit<KtSiparisGirdi, "parcalar">> & { durum?: KtSiparisDurum }): Promise<KtSiparis | null> {
    const d = await dosyaOku("kt-siparisler.json", KT_BOS);
    const m = d.siparisler.find((x) => x.id === id);
    if (!m) return null;
    m.musteriId = patch.musteriId !== undefined ? patch.musteriId : m.musteriId;
    m.musteriAd = patch.musteriAd !== undefined ? metin(patch.musteriAd, 60) : m.musteriAd;
    m.musteriTelefon = patch.musteriTelefon !== undefined ? metin(patch.musteriTelefon, 30) : m.musteriTelefon;
    if (patch.durum !== undefined) m.durum = patch.durum as KtSiparisDurum;
    m.teslimTarihi = patch.teslimTarihi !== undefined ? tarihOrNull(patch.teslimTarihi) : m.teslimTarihi;
    m.not = patch.not !== undefined ? metin(patch.not, 500) : m.not;
    m.guncellemeZamani = new Date().toISOString();
    await dosyaYaz("kt-siparisler.json", d);
    return getKtSiparis(id);
  }

  async function updateKtParcaDurum(siparisId: string, parcaId: string, durum: KtParcaDurum): Promise<boolean> {
    const d = await dosyaOku("kt-siparisler.json", KT_BOS);
    const p = d.parcalar.find((x) => x.id === parcaId && x.siparisId === siparisId);
    if (!p) return false;
    p.durum = durum;
    // Sipariş geneli: tüm parçalar teslim/iptal ise sipariş de kapanır.
    const kardeş = d.parcalar.filter((x) => x.siparisId === siparisId);
    const s = d.siparisler.find((x) => x.id === siparisId);
    if (s && kardeş.length && kardeş.every((x) => x.durum === "teslim" || x.durum === "iptal")) {
      s.durum = "teslim";
      s.guncellemeZamani = new Date().toISOString();
    }
    await dosyaYaz("kt-siparisler.json", d);
    return true;
  }

  async function deleteKtSiparis(id: string): Promise<boolean> {
    const d = await dosyaOku("kt-siparisler.json", KT_BOS);
    const once = d.siparisler.length;
    d.siparisler = d.siparisler.filter((x) => x.id !== id);
    d.parcalar = d.parcalar.filter((x) => x.siparisId !== id);
    if (d.siparisler.length === once) return false;
    await dosyaYaz("kt-siparisler.json", d);
    return true;
  }

  async function getWaSablonler(): Promise<Record<string, string>> {
    const d = await dosyaOku("sektor-ayarlar.json", SEKTOR_BOS);
    return d.waSablonler || {};
  }

  async function setWaSablonler(v: Record<string, string>): Promise<Record<string, string>> {
    const temiz: Record<string, string> = {};
    for (const [k, val] of Object.entries(v)) {
      const s = String(val ?? "").slice(0, 500);
      if (s.trim()) temiz[k] = s;
    }
    await dosyaYaz("sektor-ayarlar.json", { waSablonler: temiz });
    return temiz;
  }

  return {
    getSektor, setSektor,
    listServis, getServis, createServis, updateServis, updateServisDurum, deleteServis,
    setServisMuhasebe, muhasebeGeriAl, listServisOnerileri,
    listOlcu, createOlcu,
    listAyakkabi, createAyakkabi, updateAyakkabi, deleteAyakkabi, listAyakkabiOnerileri,
    listKtSiparis, getKtSiparis, createKtSiparis, updateKtSiparis, updateKtParcaDurum, deleteKtSiparis,
    getWaSablonler, setWaSablonler,
  };
}

/* ========================= ÇÖZÜMLEYİCİ (resolveDb deseni) ========================= */

/**
 * API route helper: oturumu çözer, sektör DB'sini verir.
 * local modda dosya DB; girişsiz 401, kilitli 403 döner (resolveDb ile aynı).
 */
export async function resolveSectorDb(): Promise<{ sector: SectorDb; gate?: Response }> {
  const ctx = await getAuthContext();
  if (ctx.mode === "local") return { sector: await sectorFileDb() };
  if (ctx.mode === "saas" && (!ctx.user || !ctx.business)) {
    return { sector: await sectorFileDb(), gate: Response.json({ error: "login-required" }, { status: 401 }) };
  }
  if (ctx.mode === "saas" && !ctx.canUse) {
    return { sector: await sectorFileDb(), gate: Response.json({ error: "trial-expired" }, { status: 403 }) };
  }
  const supa = await createClient();
  const b = ctx.business!;
  return { sector: sectorTenantDb(supa, b.id) };
}
