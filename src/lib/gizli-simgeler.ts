/**
 * GİZLİ SİMGE KATALOĞU
 * ====================
 * Kayıt ve hesap kurtarma sırasında kullanıcının seçtiği gizli simge.
 *
 * KURALLAR (talimat §2):
 * - Seçenekler YALNIZCA çizim/ikon/grafik sembollerdir. Metin, emoji, harf ve rakam KULLANILMAZ.
 * - Her simgenin sabit ve benzersiz bir `id` (icon_id) değeri vardır. Veritabanına
 *   görünen görsel değil, BU KİMLİK kaydedilir (users.gizli_icon_id).
 * - Görsel çizimler src/components/gizli-simge.tsx içinde SVG olarak render edilir.
 *
 * Göç (migration) notları:
 * - Eski metin tabanlı "gizli nesne" değerleri sabit ikon kimliklerine eşlenir
 *   (bkz. ESKI_GIZLI_NESNE_HARITASI + scripts/migration-pin-gizli-simge.sql).
 * - "Diğer" seçimi eşlenemez (belirli bir simgeyi temsil etmez); bu kullanıcılar
 *   yönetici kurtarma kodu akışını (/kurtarma) kullanır.
 */

export type GizliSimgeKategori =
  | "hayvan"
  | "geometri"
  | "doga"
  | "nesne"
  | "astronomi"
  | "soyut";

export type GizliSimge = {
  /** Sabit, benzersiz kimlik — veritabanına (users.gizli_icon_id) bu yazılır. */
  id: string;
  kategori: GizliSimgeKategori;
};

export const GIZLI_SIMGELER: readonly GizliSimge[] = [
  // Hayvan çizimleri
  { id: "kedi", kategori: "hayvan" },
  { id: "balik", kategori: "hayvan" },
  { id: "kus", kategori: "hayvan" },
  { id: "kelebek", kategori: "hayvan" },
  { id: "kaplumbaga", kategori: "hayvan" },
  { id: "baykus", kategori: "hayvan" },

  // Geometrik şekiller
  { id: "ucgen", kategori: "geometri" },
  { id: "kare", kategori: "geometri" },
  { id: "daire", kategori: "geometri" },
  { id: "altigen", kategori: "geometri" },
  { id: "besgen", kategori: "geometri" },
  { id: "elmas", kategori: "geometri" },

  // Doğa sembolleri
  { id: "agac", kategori: "doga" },
  { id: "cicek", kategori: "doga" },
  { id: "yaprak", kategori: "doga" },
  { id: "dag", kategori: "doga" },
  { id: "damla", kategori: "doga" },
  { id: "bulut", kategori: "doga" },

  // Nesne çizimleri (ilk 6'sı eski "gizli nesne" seçenekleriyle birebir eşleşir)
  { id: "anahtar", kategori: "nesne" },
  { id: "saat", kategori: "nesne" },
  { id: "kalem", kategori: "nesne" },
  { id: "kitap", kategori: "nesne" },
  { id: "yuzuk", kategori: "nesne" },
  { id: "bileklik", kategori: "nesne" },

  // Astronomik semboller
  { id: "gunes", kategori: "astronomi" },
  { id: "ay", kategori: "astronomi" },
  { id: "yildiz", kategori: "astronomi" },
  { id: "gezegen", kategori: "astronomi" },
  { id: "kuyruklu_yildiz", kategori: "astronomi" },
  { id: "roket", kategori: "astronomi" },

  // Soyut grafik semboller
  { id: "spiral", kategori: "soyut" },
  { id: "dalga", kategori: "soyut" },
  { id: "zigzag", kategori: "soyut" },
  { id: "halka", kategori: "soyut" },
  { id: "simsek", kategori: "soyut" },
  { id: "nokta_izgara", kategori: "soyut" },
];

/** Geçerli icon_id kümesi — sunucu tarafı doğrulama için (register/forgot-password). */
export const GIZLI_SIMGE_IDLERI: ReadonlySet<string> = new Set(
  GIZLI_SIMGELER.map((s) => s.id)
);

/**
 * Eski (metin tabanlı) gizli nesne → yeni ikon kimliği eşlemesi.
 * Yönetici kurtarma/PIN yenileme senkronu için referans; asıl göç SQL'i
 * scripts/migration-pin-gizli-simge.sql ve ensure-tables.ts içindedir.
 */
export const ESKI_GIZLI_NESNE_HARITASI: Readonly<Record<string, string>> = {
  Saat: "saat",
  "Yüzük": "yuzuk",
  Anahtar: "anahtar",
  Kalem: "kalem",
  Kitap: "kitap",
  Bileklik: "bileklik",
  // "Diğer" bilinçli olarak eşlenmez — belirli bir simgeyi temsil etmez.
};
