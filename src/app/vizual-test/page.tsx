import type { Ayarlar, InitData, Kayit } from "@/lib/types";
import { LedgerApp } from "@/components/LedgerApp";

export const dynamic = "force-dynamic";

/**
 * GEÇİÇİ GÖRSEL TEST SAYFASI — responsive düzen denetimi için.
 * Gerçek LedgerApp bileşenini sahte veriyle render eder (auth'suz).
 * Denetim bitince SİLİNECEKTİR; prod akışına dokunmaz.
 */

const now = new Date();
const yil = now.getFullYear();
const ay = String(now.getMonth() + 1).padStart(2, "0");
const gün = String(now.getDate()).padStart(2, "0");
const iso = (d: string) => `${yil}-${ay}-${d}`;

let n = 0;
const k = (tarih: string, aciklama: string, kategori: Kayit["kategori"], gelir: number, gider: number, odemeTipi: Kayit["odemeTipi"]): Kayit => ({
  id: `viz-${n++}`,
  tarih,
  aciklama,
  kategori,
  gelir,
  gider,
  odemeTipi,
  kasaEtkisi: odemeTipi === "Nakit" ? gelir - gider : 0,
  olusturmaZamani: new Date().toISOString(),
});

const kayitlar: Kayit[] = [
  k(iso(gün), "Terzi hizmeti — takım elbise dikimi", "Service", 4500, 0, "Kart"),
  k(iso(gün), "Pantolon kısaltma", "Service", 350, 0, "Nakit"),
  k(iso("05"), "Kumaş alımı — toptan", "Groceries", 0, 12750.5, "Havale"),
  k(iso("08"), "Düğme + astar değişimi", "Service", 275.25, 0, "Nakit"),
  k(iso("12"), "Aydınlık — elektrık faturası", "Utilities", 0, 1890, "Havale"),
  k(iso("14"), "Gelinlik bakımı — özel temizlik", "Service", 8900, 0, "Kart"),
  k(iso("15"), "Makya yağı", "Workshop", 0, 640, "Nakit"),
  k(iso("18"), "Kol fix — ceket onarımı", "Service", 520, 0, "Nakit"),
  k(iso("20"), "İpo işi — ipek kumaş 3 metre", "Groceries", 0, 2380, "Kart"),
  k(iso("22"), "Eldiven dikimi — deri", "Service", 1750, 0, "Havale"),
  k(iso("25"), "Su faturası", "Water", 0, 410, "Nakit"),
  k(iso("26"), "Perde dikişi — tül + stor", "Home", 3200, 0, "Kart"),
];

const ayarlar: Ayarlar = {
  id: 1,
  isletmeAdi: "Terzi & Kuru Temizleme Atölyesi",
  kiraTutari: 18500,
  kiraPeriyodu: 12,
  aylikKiraKarsiligi: 1541.66,
  paraBirimi: "TRY",
  kiraSonrakiTarih: iso("28"),
  acilisBakiyesi: 12500,
  aiMotor: "otomatik",
  ollamaModel: "gemma3:4b",
  whatsappAlici: "",
  whatsappIsletme: "",
  waSablonAlindi: "",
  waSablonHazir: "",
  googleYorumLink: "",
};

const initial: InitData = { kayitlar, ayarlar, mesajlar: [] };

export default function VizualTestPage() {
  return <LedgerApp initial={initial} />;
}