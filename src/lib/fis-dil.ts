/**
 * FİŞ (KABUL FİŞİ) YERELLEŞTİRME — GLOBAL
 * =======================================
 * Yazdırılan kabul fişi, işletme sahibinin TARAYICI DİLİNE (Accept-Language)
 * göre basılır: Türkçe tarayıcı → Türkçe fiş, diğer diller → İngilizce fiş
 * (uluslararası ticari belge standardı). TR/EN eksiksiz; başka dil istenirse
 * bu haritaya eklenir (fisDiliCoz "tr" dışını "en"'e düşürür).
 */

export type FisDil = "tr" | "en";

/** Accept-Language başlığından fiş dilini çözer (tr → tr, aksi halde en). */
export function fisDiliCoz(acceptLanguage: string | null | undefined): FisDil {
  const al = String(acceptLanguage || "").toLowerCase();
  const diller = al
    .split(",")
    .map((parca) => parca.split(";")[0].trim().split("-")[0])
    .filter(Boolean);
  return diller.includes("tr") ? "tr" : "en";
}

export const FIS: Record<FisDil, Record<string, string>> = {
  tr: {
    servis_title: "Servis Kabul Fişi",
    is_title: "İş Kabul Fişi",
    musteri: "Müşteri",
    cihaz: "Cihaz",
    ayakkabi: "Ayakkabı",
    seri: "IMEI / Seri numarası",
    ariza_bildirim: "Müşterinin Bildirdiği Arıza",
    ariza_tespit: "Arıza Tespiti",
    yapilacak_islem: "Yapılacak İşlem",
    parcalar: "Kullanılan Yedek Parçalar",
    parca: "Parça",
    maliyet: "Maliyet",
    iscilik: "İşçilik ücreti",
    malzeme: "Malzeme / parça",
    malzeme_ay: "Malzeme",
    toplam: "Toplam",
    kapora: "Kapora",
    kalan: "Kalan",
    odenen: "Ödenen",
    durum: "Durum",
    garanti: "Garanti",
    gun: "gün",
    not: "Not",
    kabul: "Kabul",
    teslim: "Teslim",
    tur: "Tür",
    marka: "Marka",
    islem: "İşlem",
    aciklama: "Açıklama / Not",
    imza_musteri: "Müşteri imzası",
    imza_teslim: "Teslim imzası / tarih",
    footer_ts: "Bu fiş, cihazın servise kabul edildiğini ve yukarıdaki koşullarla işleme alındığını belgeler.",
    footer_ay: "Bu fiş, işin yukarıdaki koşullarla kabul edildiğini belgeler.",
    app: "Shop Ledger",
  },
  en: {
    servis_title: "Service Intake Slip",
    is_title: "Job Intake Slip",
    musteri: "Customer",
    cihaz: "Device",
    ayakkabi: "Shoe",
    seri: "IMEI / Serial number",
    ariza_bildirim: "Reported Fault",
    ariza_tespit: "Fault Diagnosis",
    yapilacak_islem: "Work to Be Done",
    parcalar: "Spare Parts Used",
    parca: "Part",
    maliyet: "Cost",
    iscilik: "Labor fee",
    malzeme: "Materials / parts",
    malzeme_ay: "Materials",
    toplam: "Total",
    kapora: "Deposit",
    kalan: "Balance",
    odenen: "Paid",
    durum: "Status",
    garanti: "Warranty",
    gun: "days",
    not: "Note",
    kabul: "Intake",
    teslim: "Delivery",
    tur: "Type",
    marka: "Brand",
    islem: "Work",
    aciklama: "Description / Note",
    imza_musteri: "Customer signature",
    imza_teslim: "Delivery signature / date",
    footer_ts: "This slip certifies that the device was accepted for service and is being processed under the conditions above.",
    footer_ay: "This slip certifies that the job was accepted under the conditions above.",
    app: "Shop Ledger",
  },
};

/** Teknik servis durumları — fiş etiketleri. */
export const TS_DURUM_FIS: Record<FisDil, Record<string, string>> = {
  tr: {
    alindi: "Servise alındı",
    incelemede: "İncelemede",
    parca_bekliyor: "Parça bekliyor",
    tamir_ediliyor: "Tamir ediliyor",
    tamir_tamamlandi: "Tamir tamamlandı",
    teslime_hazir: "Teslime hazır",
    teslim_edildi: "Teslim edildi",
  },
  en: {
    alindi: "Received",
    incelemede: "In inspection",
    parca_bekliyor: "Waiting for part",
    tamir_ediliyor: "Under repair",
    tamir_tamamlandi: "Repair completed",
    teslime_hazir: "Ready for delivery",
    teslim_edildi: "Delivered",
  },
};

/** Ayakkabı tamiri durumları — fiş etiketleri. */
export const AY_DURUM_FIS: Record<FisDil, Record<string, string>> = {
  tr: {
    kabul: "Kabul edildi",
    islemde: "İşlemde",
    tamamlandi: "Tamamlandı",
    teslime_hazir: "Teslime hazır",
    teslim_edildi: "Teslim edildi",
  },
  en: {
    kabul: "Accepted",
    islemde: "In progress",
    tamamlandi: "Completed",
    teslime_hazir: "Ready for delivery",
    teslim_edildi: "Delivered",
  },
};

/** Ayakkabı tamir işlemleri — fiş etiketleri (bilinen anahtarlar; serbest metin aynen). */
export const AY_ISLEM_FIS: Record<FisDil, Record<string, string>> = {
  tr: {
    taban_degisimi: "Taban değişimi",
    dikis: "Dikiş",
    yapistirma: "Yapıştırma",
    boyama: "Boyama",
    bakim: "Bakım",
  },
  en: {
    taban_degisimi: "Sole replacement",
    dikis: "Stitching",
    yapistirma: "Gluing",
    boyama: "Dyeing",
    bakim: "Care",
  },
};
